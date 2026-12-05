-- 0003_beauty_salon.sql
-- Additive Beauty Salon SaaS Expansion for Azerbaijan
-- Preserves all existing businesses, services, customers, and appointments.

CREATE EXTENSION IF NOT EXISTS btree_gist;

-- 1. Business categories (extensible for future categories)
ALTER TABLE public.businesses
  ADD COLUMN IF NOT EXISTS category TEXT NOT NULL DEFAULT 'beauty_salon'
  CHECK (category IN ('beauty_salon', 'barbershop', 'nail_studio', 'makeup_studio', 'lash_brow_studio', 'clinic', 'fitness', 'restaurant', 'other'));

-- 2. Staff table
CREATE TABLE IF NOT EXISTS public.staff (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL,
  display_name TEXT NOT NULL,
  phone TEXT,
  email TEXT,
  bio TEXT,
  avatar_url TEXT,
  is_active BOOLEAN NOT NULL DEFAULT true,
  display_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (id, business_id)
);

CREATE INDEX IF NOT EXISTS idx_staff_business_active ON public.staff(business_id, is_active, display_order);

-- 3. Staff working hours
CREATE TABLE IF NOT EXISTS public.staff_working_hours (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  staff_id UUID NOT NULL,
  weekday SMALLINT NOT NULL CHECK (weekday BETWEEN 0 AND 6),
  is_open BOOLEAN NOT NULL DEFAULT true,
  open_time TIME NOT NULL DEFAULT '09:00',
  close_time TIME NOT NULL DEFAULT '19:00',
  break_start TIME,
  break_end TIME,
  UNIQUE (staff_id, weekday),
  FOREIGN KEY (staff_id, business_id) REFERENCES public.staff(id, business_id) ON DELETE CASCADE,
  CHECK (
    (NOT is_open) OR (close_time > open_time)
  ),
  CHECK (
    (break_start IS NULL AND break_end IS NULL)
    OR (break_start IS NOT NULL AND break_end IS NOT NULL AND break_end > break_start AND break_start >= open_time AND break_end <= close_time)
  )
);

CREATE INDEX IF NOT EXISTS idx_staff_working_hours_lookup ON public.staff_working_hours(business_id, staff_id, weekday);

-- 4. Staff <-> Services mapping (enforces same business_id on both sides)
CREATE TABLE IF NOT EXISTS public.staff_services (
  business_id UUID NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  staff_id UUID NOT NULL,
  service_id UUID NOT NULL,
  PRIMARY KEY (staff_id, service_id),
  FOREIGN KEY (staff_id, business_id) REFERENCES public.staff(id, business_id) ON DELETE CASCADE,
  FOREIGN KEY (service_id, business_id) REFERENCES public.services(id, business_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_staff_services_service ON public.staff_services(business_id, service_id);

-- 5. Extend appointments with nullable staff_id (preserves legacy single-calendar businesses)
ALTER TABLE public.appointments
  ADD COLUMN IF NOT EXISTS staff_id UUID;

-- Use ON DELETE NO ACTION on the composite FK and clear ONLY staff_id via BEFORE DELETE trigger
-- so deleting a staff row never attempts to NULL out appointments.business_id.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'appointments_staff_business_fkey'
  ) THEN
    ALTER TABLE public.appointments DROP CONSTRAINT appointments_staff_business_fkey;
  END IF;

  ALTER TABLE public.appointments
    ADD CONSTRAINT appointments_staff_business_fkey
    FOREIGN KEY (staff_id, business_id)
    REFERENCES public.staff(id, business_id)
    ON DELETE NO ACTION;
END $$;

CREATE OR REPLACE FUNCTION public.clear_appointment_staff_on_delete()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
BEGIN
  UPDATE public.appointments
  SET staff_id = NULL,
      updated_at = now()
  WHERE staff_id = OLD.id
    AND business_id = OLD.business_id;
  RETURN OLD;
END;
$$;

DROP TRIGGER IF EXISTS trg_clear_appointment_staff_on_delete ON public.staff;
CREATE TRIGGER trg_clear_appointment_staff_on_delete
  BEFORE DELETE ON public.staff
  FOR EACH ROW
  EXECUTE FUNCTION public.clear_appointment_staff_on_delete();

CREATE INDEX IF NOT EXISTS idx_appointments_staff_start
  ON public.appointments(staff_id, start_at)
  WHERE staff_id IS NOT NULL;

-- 6. Transaction-safe database-level conflict prevention
-- Rule A: One staff member cannot have overlapping active ('pending', 'confirmed') appointments.
-- Cancelled/completed/no_show appointments do not block availability.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'appointments_no_staff_overlap'
  ) THEN
    ALTER TABLE public.appointments
      ADD CONSTRAINT appointments_no_staff_overlap
      EXCLUDE USING gist (
        staff_id WITH =,
        tstzrange(start_at, end_at, '[)') WITH &&
      )
      WHERE (staff_id IS NOT NULL AND status IN ('pending', 'confirmed'));
  END IF;
END $$;

-- Rule B: Legacy non-staff single-calendar appointments cannot overlap for the same business.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'appointments_no_legacy_business_overlap'
  ) THEN
    ALTER TABLE public.appointments
      ADD CONSTRAINT appointments_no_legacy_business_overlap
      EXCLUDE USING gist (
        business_id WITH =,
        tstzrange(start_at, end_at, '[)') WITH &&
      )
      WHERE (staff_id IS NULL AND status IN ('pending', 'confirmed'));
  END IF;
END $$;

-- 7. Row Level Security for new tables
ALTER TABLE public.staff ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff_working_hours ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff_services ENABLE ROW LEVEL SECURITY;

-- Staff RLS: Business owner full CRUD
CREATE POLICY "staff_owner_all" ON public.staff
  FOR ALL USING (
    EXISTS (
      SELECT 1 FROM public.businesses b
      WHERE b.id = staff.business_id AND b.owner_id = auth.uid()
    )
  ) WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.businesses b
      WHERE b.id = staff.business_id AND b.owner_id = auth.uid()
    )
  );

-- Public view for active staff (exposes only non-sensitive fields: no phone/email)
CREATE OR REPLACE VIEW public.public_staff_profiles AS
SELECT
  s.id,
  s.business_id,
  s.display_name,
  s.bio,
  s.avatar_url,
  s.display_order
FROM public.staff s
JOIN public.businesses b ON b.id = s.business_id
WHERE s.is_active = true AND b.is_active = true;

GRANT SELECT ON public.public_staff_profiles TO anon, authenticated;

-- Staff working hours RLS
CREATE POLICY "staff_working_hours_owner_all" ON public.staff_working_hours
  FOR ALL USING (
    EXISTS (
      SELECT 1 FROM public.businesses b
      WHERE b.id = staff_working_hours.business_id AND b.owner_id = auth.uid()
    )
  ) WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.businesses b
      WHERE b.id = staff_working_hours.business_id AND b.owner_id = auth.uid()
    )
  );

CREATE POLICY "staff_working_hours_public_read" ON public.staff_working_hours
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM public.staff s
      JOIN public.businesses b ON b.id = s.business_id
      WHERE s.id = staff_working_hours.staff_id
        AND s.is_active = true
        AND b.is_active = true
    )
  );

-- Staff services RLS
CREATE POLICY "staff_services_owner_all" ON public.staff_services
  FOR ALL USING (
    EXISTS (
      SELECT 1 FROM public.businesses b
      WHERE b.id = staff_services.business_id AND b.owner_id = auth.uid()
    )
  ) WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.businesses b
      WHERE b.id = staff_services.business_id AND b.owner_id = auth.uid()
    )
  );

CREATE POLICY "staff_services_public_read" ON public.staff_services
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM public.staff s
      JOIN public.businesses b ON b.id = s.business_id
      WHERE s.id = staff_services.staff_id
        AND s.is_active = true
        AND b.is_active = true
    )
  );

-- 8. Atomic, transaction-safe public booking RPC
-- Supports specific staff_id, "Any available specialist" (p_staff_id IS NULL with staff assigned),
-- and legacy single-calendar businesses (no staff assigned).
CREATE OR REPLACE FUNCTION public.create_public_booking(
  p_business_slug TEXT,
  p_service_id UUID,
  p_staff_id UUID,
  p_start_at TIMESTAMPTZ,
  p_customer_name TEXT,
  p_customer_phone TEXT,
  p_notes TEXT DEFAULT NULL
)
RETURNS TABLE (
  appointment_id UUID,
  assigned_staff_id UUID,
  start_at TIMESTAMPTZ,
  end_at TIMESTAMPTZ,
  price_minor INTEGER,
  status TEXT
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_business public.businesses%ROWTYPE;
  v_service public.services%ROWTYPE;
  v_end_at TIMESTAMPTZ;
  v_local_start TIMESTAMP;
  v_local_end TIMESTAMP;
  v_today_local DATE;
  v_weekday SMALLINT;
  v_start_time TIME;
  v_end_time TIME;
  v_chosen_staff_id UUID;
  v_customer_id UUID;
  v_appointment_id UUID;
  v_has_assigned_staff BOOLEAN;
  v_wh RECORD;
BEGIN
  -- 0. Basic input validation (defense in depth for direct RPC callers)
  IF length(trim(COALESCE(p_customer_name, ''))) < 2 OR length(trim(COALESCE(p_customer_phone, ''))) < 6 THEN
    RAISE EXCEPTION 'VALIDATION';
  END IF;

  -- 1. Validate and lock business row to serialize monthly booking limit checks
  SELECT * INTO v_business
  FROM public.businesses
  WHERE slug = p_business_slug AND is_active = true
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'BUSINESS_NOT_FOUND';
  END IF;

  -- 2. Check monthly booking limit
  IF NOT public.check_business_booking_limit(v_business.id) THEN
    RAISE EXCEPTION 'BOOKING_LIMIT_REACHED';
  END IF;

  -- 3. Validate service
  SELECT * INTO v_service
  FROM public.services
  WHERE id = p_service_id
    AND business_id = v_business.id
    AND is_active = true;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'SERVICE_NOT_FOUND';
  END IF;

  -- 4. Compute time window in business timezone & enforce lead time + max_advance_days
  v_end_at := p_start_at + make_interval(mins => v_service.duration_minutes);
  IF p_start_at < now() + make_interval(mins => v_business.booking_lead_time_minutes) THEN
    RAISE EXCEPTION 'LEAD_TIME_VIOLATION';
  END IF;

  v_local_start := p_start_at AT TIME ZONE v_business.timezone;
  v_local_end := v_end_at AT TIME ZONE v_business.timezone;
  v_today_local := (now() AT TIME ZONE v_business.timezone)::date;

  IF v_local_start::date > (v_today_local + v_business.max_advance_days) THEN
    RAISE EXCEPTION 'MAX_ADVANCE_DAYS_EXCEEDED';
  END IF;

  IF v_local_start::date <> v_local_end::date THEN
    RAISE EXCEPTION 'CROSS_MIDNIGHT_NOT_SUPPORTED';
  END IF;

  v_weekday := EXTRACT(DOW FROM v_local_start)::SMALLINT;
  v_start_time := v_local_start::TIME;
  v_end_time := v_local_end::TIME;

  -- Check if this service has active staff assigned
  SELECT EXISTS (
    SELECT 1
    FROM public.staff_services ss
    JOIN public.staff s ON s.id = ss.staff_id
    WHERE ss.business_id = v_business.id
      AND ss.service_id = v_service.id
      AND s.is_active = true
  ) INTO v_has_assigned_staff;

  -- 5. Resolve staff assignment
  IF p_staff_id IS NOT NULL THEN
    -- Verify staff belongs to business, is active, and is assigned to this service
    PERFORM 1
    FROM public.staff s
    JOIN public.staff_services ss ON ss.staff_id = s.id AND ss.business_id = s.business_id
    WHERE s.id = p_staff_id
      AND s.business_id = v_business.id
      AND s.is_active = true
      AND ss.service_id = v_service.id
    FOR UPDATE OF s;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'STAFF_NOT_AVAILABLE_FOR_SERVICE';
    END IF;

    -- Verify staff working hours and breaks
    SELECT * INTO v_wh
    FROM public.staff_working_hours
    WHERE staff_id = p_staff_id
      AND business_id = v_business.id
      AND weekday = v_weekday;

    IF NOT FOUND OR NOT v_wh.is_open OR v_start_time < v_wh.open_time OR v_end_time > v_wh.close_time THEN
      RAISE EXCEPTION 'OUTSIDE_WORKING_HOURS';
    END IF;

    IF v_wh.break_start IS NOT NULL AND v_wh.break_end IS NOT NULL THEN
      IF v_start_time < v_wh.break_end AND v_end_time > v_wh.break_start THEN
        RAISE EXCEPTION 'DURING_BREAK_TIME';
      END IF;
    END IF;

    v_chosen_staff_id := p_staff_id;

  ELSIF v_has_assigned_staff THEN
    -- "Any available specialist": find first eligible staff ordered by display_order
    SELECT s.id INTO v_chosen_staff_id
    FROM public.staff s
    JOIN public.staff_services ss ON ss.staff_id = s.id AND ss.business_id = s.business_id
    JOIN public.staff_working_hours swh ON swh.staff_id = s.id AND swh.business_id = s.business_id AND swh.weekday = v_weekday
    WHERE s.business_id = v_business.id
      AND ss.service_id = v_service.id
      AND s.is_active = true
      AND swh.is_open = true
      AND v_start_time >= swh.open_time
      AND v_end_time <= swh.close_time
      AND (
        swh.break_start IS NULL OR swh.break_end IS NULL
        OR NOT (v_start_time < swh.break_end AND v_end_time > swh.break_start)
      )
      AND NOT EXISTS (
        SELECT 1
        FROM public.appointments a
        WHERE a.staff_id = s.id
          AND a.status IN ('pending', 'confirmed')
          AND tstzrange(a.start_at, a.end_at, '[)') && tstzrange(p_start_at, v_end_at, '[)')
      )
    ORDER BY s.display_order ASC, s.created_at ASC
    LIMIT 1
    FOR UPDATE OF s SKIP LOCKED;

    IF v_chosen_staff_id IS NULL THEN
      RAISE EXCEPTION 'NO_STAFF_AVAILABLE';
    END IF;

  ELSE
    -- Legacy single-calendar business (no staff assigned to service)
    SELECT * INTO v_wh
    FROM public.business_working_hours
    WHERE business_id = v_business.id AND weekday = v_weekday;

    IF NOT FOUND OR NOT v_wh.is_open OR v_start_time < v_wh.open_time OR v_end_time > v_wh.close_time THEN
      RAISE EXCEPTION 'OUTSIDE_WORKING_HOURS';
    END IF;

    IF v_wh.break_start IS NOT NULL AND v_wh.break_end IS NOT NULL THEN
      IF v_start_time < v_wh.break_end AND v_end_time > v_wh.break_start THEN
        RAISE EXCEPTION 'DURING_BREAK_TIME';
      END IF;
    END IF;

    v_chosen_staff_id := NULL;
  END IF;

  -- 6. Upsert customer (without returning customer PII)
  INSERT INTO public.customers (business_id, full_name, phone)
  VALUES (v_business.id, trim(p_customer_name), trim(p_customer_phone))
  ON CONFLICT (business_id, phone)
  DO UPDATE SET
    full_name = COALESCE(NULLIF(trim(EXCLUDED.full_name), ''), public.customers.full_name),
    updated_at = now()
  RETURNING id INTO v_customer_id;

  -- 7. Insert appointment (EXCLUDE constraints guarantee no race-condition double booking)
  INSERT INTO public.appointments (
    business_id, service_id, customer_id, staff_id,
    start_at, end_at, status, price_minor, notes, source
  )
  VALUES (
    v_business.id, v_service.id, v_customer_id, v_chosen_staff_id,
    p_start_at, v_end_at, 'confirmed', v_service.price_minor, NULLIF(trim(COALESCE(p_notes, '')), ''), 'public_booking'
  )
  RETURNING id INTO v_appointment_id;

  RETURN QUERY SELECT v_appointment_id, v_chosen_staff_id, p_start_at, v_end_at, v_service.price_minor, 'confirmed'::TEXT;
END;
$$;

REVOKE ALL ON FUNCTION public.create_public_booking(TEXT, UUID, UUID, TIMESTAMPTZ, TEXT, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_public_booking(TEXT, UUID, UUID, TIMESTAMPTZ, TEXT, TEXT, TEXT) TO anon, authenticated;
