-- 0029_enforce_booking_limit_in_appointment_month.sql
-- Enforce the monthly appointment quota against the salon-local calendar
-- month containing the appointment, including advance bookings.

CREATE OR REPLACE FUNCTION public.check_business_booking_limit(
  p_business_id UUID,
  p_appointment_start_at TIMESTAMPTZ
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_limit INTEGER;
  v_count INTEGER;
  v_tz TEXT;
  v_local_start TIMESTAMP;
  v_month_start TIMESTAMPTZ;
  v_next_month_start TIMESTAMPTZ;
BEGIN
  IF p_appointment_start_at IS NULL THEN
    RETURN false;
  END IF;

  SELECT b.timezone INTO v_tz
  FROM public.businesses b
  WHERE b.id = p_business_id
  FOR UPDATE;

  IF v_tz IS NULL THEN
    RETURN false;
  END IF;

  SELECT sp.monthly_appointment_limit INTO v_limit
  FROM public.business_subscriptions bs
  JOIN public.subscription_plans sp ON sp.id = bs.plan_id
  WHERE bs.business_id = p_business_id
    AND bs.status = 'active'
    AND bs.current_period_start <= now()
    AND bs.current_period_end > now()
  LIMIT 1;

  IF NOT FOUND THEN
    SELECT monthly_appointment_limit INTO v_limit
    FROM public.subscription_plans
    WHERE id = 'free';
  END IF;

  IF v_limit IS NULL THEN
    RETURN true;
  END IF;

  v_local_start := p_appointment_start_at AT TIME ZONE v_tz;
  v_month_start := date_trunc('month', v_local_start) AT TIME ZONE v_tz;
  v_next_month_start := (date_trunc('month', v_local_start) + interval '1 month') AT TIME ZONE v_tz;

  SELECT COUNT(*) INTO v_count
  FROM public.appointments a
  WHERE a.business_id = p_business_id
    AND a.status <> 'cancelled'
    AND a.start_at >= v_month_start
    AND a.start_at < v_next_month_start;

  RETURN v_count < v_limit;
END;
$$;

REVOKE ALL ON FUNCTION public.check_business_booking_limit(UUID, TIMESTAMPTZ)
  FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.enforce_business_booking_limit()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_tz TEXT;
  v_local_start TIMESTAMP;
  v_month_start TIMESTAMPTZ;
  v_next_month_start TIMESTAMPTZ;
BEGIN
  IF NEW.status = 'cancelled' THEN
    RETURN NEW;
  END IF;

  SELECT b.timezone INTO v_tz
  FROM public.businesses b
  WHERE b.id = NEW.business_id
  FOR UPDATE;

  IF v_tz IS NULL THEN
    RAISE EXCEPTION 'BUSINESS_NOT_FOUND';
  END IF;

  v_local_start := NEW.start_at AT TIME ZONE v_tz;
  v_month_start := date_trunc('month', v_local_start) AT TIME ZONE v_tz;
  v_next_month_start := (date_trunc('month', v_local_start) + interval '1 month') AT TIME ZONE v_tz;

  -- Moving or reactivating a booking within its already-counted month does
  -- not consume a second slot. Moving it across months does.
  IF TG_OP = 'UPDATE'
     AND OLD.status <> 'cancelled'
     AND OLD.start_at >= v_month_start
     AND OLD.start_at < v_next_month_start THEN
    RETURN NEW;
  END IF;

  IF NOT public.check_business_booking_limit(NEW.business_id, NEW.start_at) THEN
    RAISE EXCEPTION 'BOOKING_LIMIT_REACHED';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_business_booking_limit ON public.appointments;
CREATE TRIGGER trg_enforce_business_booking_limit
  BEFORE INSERT OR UPDATE OF start_at, status ON public.appointments
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_business_booking_limit();

REVOKE ALL ON FUNCTION public.enforce_business_booking_limit()
  FROM PUBLIC, anon, authenticated;

-- The booking RPC's legacy precheck has no appointment timestamp and can
-- reject a future-month booking merely because the current month is full.
-- Keep the RPC implementation intact while moving quota enforcement to the
-- trigger, which has NEW.start_at and checks the correct salon-local month.
DO $migration$
DECLARE
  v_definition TEXT;
  v_patched_definition TEXT;
BEGIN
  v_definition := pg_get_functiondef(
    'public.create_public_booking(text,uuid,uuid,timestamp with time zone,text,text,text)'::regprocedure
  );

  v_patched_definition := regexp_replace(
    v_definition,
    'IF NOT public\.check_business_booking_limit\(v_business\.id\) THEN\s+RAISE EXCEPTION ''BOOKING_LIMIT_REACHED'';\s+END IF;',
    '-- Appointment-month quota is enforced by trg_enforce_business_booking_limit using NEW.start_at.',
    'i'
  );

  IF v_patched_definition = v_definition THEN
    RAISE EXCEPTION 'BOOKING_LIMIT_PRECHECK_PATCH_FAILED';
  END IF;

  EXECUTE v_patched_definition;
END;
$migration$;
