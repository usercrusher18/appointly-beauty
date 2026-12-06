-- 0020_enforce_unique_local_appointment_wall_times.sql
-- A UTC instant can map to an ambiguous salon-local wall time during the
-- autumn DST fold. Validate both appointment boundaries at the database edge
-- so RPCs and dashboard inserts cannot bypass the API's timezone checks.

CREATE OR REPLACE FUNCTION public.is_unique_local_wall_time(
  p_local_time TIMESTAMP WITHOUT TIME ZONE,
  p_timezone TEXT
)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
STRICT
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $function$
  WITH reference AS (
    SELECT p_local_time AT TIME ZONE 'UTC' AS reference_utc
  ),
  samples AS (
    SELECT generate_series(
      reference_utc - INTERVAL '36 hours',
      reference_utc + INTERVAL '36 hours',
      INTERVAL '6 hours'
    ) AS sample_utc
    FROM reference
  ),
  offsets AS (
    SELECT DISTINCT
      (sample_utc AT TIME ZONE p_timezone) - (sample_utc AT TIME ZONE 'UTC') AS utc_offset
    FROM samples
  ),
  candidates AS (
    SELECT DISTINCT
      (p_local_time - utc_offset) AT TIME ZONE 'UTC' AS candidate_utc
    FROM offsets
  )
  SELECT count(*) = 1
  FROM candidates
  WHERE candidate_utc AT TIME ZONE p_timezone = p_local_time;
$function$;

REVOKE ALL ON FUNCTION public.is_unique_local_wall_time(TIMESTAMP WITHOUT TIME ZONE, TEXT)
  FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.enforce_appointment_local_time_unambiguous()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $function$
DECLARE
  v_timezone TEXT;
  v_local_start TIMESTAMP WITHOUT TIME ZONE;
  v_local_end TIMESTAMP WITHOUT TIME ZONE;
  v_expected_local_end TIMESTAMP WITHOUT TIME ZONE;
  v_expected_end_at TIMESTAMPTZ;
  v_duration_minutes INTEGER;
BEGIN
  SELECT b.timezone
  INTO v_timezone
  FROM public.businesses b
  WHERE b.id = NEW.business_id;

  IF NOT FOUND OR v_timezone IS NULL THEN
    RAISE EXCEPTION 'BUSINESS_TIMEZONE_REQUIRED';
  END IF;

  SELECT s.duration_minutes
  INTO v_duration_minutes
  FROM public.services s
  WHERE s.id = NEW.service_id
    AND s.business_id = NEW.business_id;

  IF NOT FOUND OR v_duration_minutes IS NULL THEN
    RAISE EXCEPTION 'APPOINTMENT_SERVICE_REQUIRED';
  END IF;

  v_local_start := NEW.start_at AT TIME ZONE v_timezone;
  v_local_end := NEW.end_at AT TIME ZONE v_timezone;
  v_expected_local_end := v_local_start + make_interval(mins => v_duration_minutes);

  IF public.is_unique_local_wall_time(v_local_start, v_timezone) IS DISTINCT FROM TRUE THEN
    RAISE EXCEPTION 'APPOINTMENT_LOCAL_START_NOT_UNIQUE';
  END IF;

  IF public.is_unique_local_wall_time(v_expected_local_end, v_timezone) IS DISTINCT FROM TRUE THEN
    RAISE EXCEPTION 'APPOINTMENT_LOCAL_END_NOT_UNIQUE';
  END IF;

  IF public.is_unique_local_wall_time(v_local_end, v_timezone) IS DISTINCT FROM TRUE THEN
    RAISE EXCEPTION 'APPOINTMENT_LOCAL_END_NOT_UNIQUE';
  END IF;

  v_expected_end_at := v_expected_local_end AT TIME ZONE v_timezone;
  IF NEW.end_at <> v_expected_end_at THEN
    RAISE EXCEPTION 'APPOINTMENT_END_DURATION_MISMATCH';
  END IF;

  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.enforce_appointment_local_time_unambiguous()
  FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS appointments_local_time_unambiguous ON public.appointments;
CREATE TRIGGER appointments_local_time_unambiguous
  BEFORE INSERT OR UPDATE OF business_id, start_at, end_at
  ON public.appointments
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_appointment_local_time_unambiguous();
