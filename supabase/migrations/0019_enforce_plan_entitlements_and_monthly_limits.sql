-- 0019_enforce_plan_entitlements_and_monthly_limits.sql
-- Keep displayed monthly usage and database enforcement on the same
-- business-local calendar month. Expired subscriptions fall back to Free.
-- Enforce staff and appointment quotas at the database boundary so API
-- alternatives cannot bypass plan entitlements.

CREATE OR REPLACE FUNCTION public.check_business_booking_limit(p_business_id UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_limit INTEGER;
  v_count INTEGER;
  v_tz TEXT;
  v_local_now TIMESTAMP;
  v_month_start TIMESTAMPTZ;
  v_next_month_start TIMESTAMPTZ;
BEGIN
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

  v_local_now := now() AT TIME ZONE v_tz;
  v_month_start := date_trunc('month', v_local_now) AT TIME ZONE v_tz;
  v_next_month_start := (date_trunc('month', v_local_now) + interval '1 month') AT TIME ZONE v_tz;

  SELECT COUNT(*) INTO v_count
  FROM public.appointments a
  WHERE a.business_id = p_business_id
    AND a.status <> 'cancelled'
    AND a.start_at >= v_month_start
    AND a.start_at < v_next_month_start;

  RETURN v_count < v_limit;
END;
$$;

REVOKE ALL ON FUNCTION public.check_business_booking_limit(UUID)
  FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.enforce_business_booking_limit()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_tz TEXT;
  v_local_now TIMESTAMP;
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

  v_local_now := now() AT TIME ZONE v_tz;
  v_month_start := date_trunc('month', v_local_now) AT TIME ZONE v_tz;
  v_next_month_start := (date_trunc('month', v_local_now) + interval '1 month') AT TIME ZONE v_tz;

  IF NEW.start_at < v_month_start OR NEW.start_at >= v_next_month_start THEN
    RETURN NEW;
  END IF;

  -- Updating an already-counted appointment within the same month does not
  -- consume a second slot. Re-activating a cancelled booking does.
  IF TG_OP = 'UPDATE'
     AND OLD.status <> 'cancelled'
     AND OLD.start_at >= v_month_start
     AND OLD.start_at < v_next_month_start THEN
    RETURN NEW;
  END IF;

  IF NOT public.check_business_booking_limit(NEW.business_id) THEN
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

CREATE OR REPLACE FUNCTION public.enforce_staff_plan_limit()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_max_staff INTEGER;
  v_active_staff_count INTEGER;
BEGIN
  IF NOT NEW.is_active THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' AND OLD.is_active AND OLD.business_id = NEW.business_id THEN
    RETURN NEW;
  END IF;

  -- Serialize simultaneous staff creation/activation for this business.
  PERFORM 1
  FROM public.businesses b
  WHERE b.id = NEW.business_id
  FOR UPDATE;

  SELECT sp.max_staff_members INTO v_max_staff
  FROM public.business_subscriptions bs
  JOIN public.subscription_plans sp ON sp.id = bs.plan_id
  WHERE bs.business_id = NEW.business_id
    AND bs.status = 'active'
    AND bs.current_period_start <= now()
    AND bs.current_period_end > now()
  LIMIT 1;

  IF NOT FOUND THEN
    SELECT max_staff_members INTO v_max_staff
    FROM public.subscription_plans
    WHERE id = 'free';
  END IF;

  IF v_max_staff IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT COUNT(*) INTO v_active_staff_count
  FROM public.staff s
  WHERE s.business_id = NEW.business_id
    AND s.is_active = true
    AND s.id <> NEW.id;

  IF v_active_staff_count >= v_max_staff THEN
    RAISE EXCEPTION 'STAFF_LIMIT_REACHED';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_staff_plan_limit ON public.staff;
CREATE TRIGGER trg_enforce_staff_plan_limit
  BEFORE INSERT OR UPDATE OF is_active, business_id ON public.staff
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_staff_plan_limit();

REVOKE ALL ON FUNCTION public.enforce_staff_plan_limit()
  FROM PUBLIC, anon, authenticated;
