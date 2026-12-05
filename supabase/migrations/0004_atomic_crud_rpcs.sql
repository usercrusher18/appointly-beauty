-- 0004_atomic_crud_rpcs.sql
-- Transaction-safe, atomic CRUD RPCs for staff and services with strict business-ownership ID validation.
-- Uses SECURITY INVOKER so Supabase RLS and auth.uid() are enforced natively.

CREATE OR REPLACE FUNCTION public.create_staff_atomic(
  p_business_id UUID,
  p_full_name TEXT,
  p_display_name TEXT,
  p_phone TEXT,
  p_email TEXT,
  p_bio TEXT,
  p_avatar_url TEXT,
  p_is_active BOOLEAN,
  p_display_order INTEGER,
  p_working_hours JSONB,
  p_service_ids UUID[]
)
RETURNS public.staff
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_staff public.staff%ROWTYPE;
  v_unique_service_ids UUID[];
  v_valid_count INTEGER;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.businesses b
    WHERE b.id = p_business_id AND b.owner_id = auth.uid()
  ) THEN
    RAISE EXCEPTION 'UNAUTHORIZED';
  END IF;

  -- Validate ALL service_ids belong to p_business_id (no silent filtering)
  IF p_service_ids IS NOT NULL AND array_length(p_service_ids, 1) > 0 THEN
    SELECT array_agg(DISTINCT x) INTO v_unique_service_ids
    FROM unnest(p_service_ids) AS x;

    SELECT COUNT(*) INTO v_valid_count
    FROM public.services s
    WHERE s.business_id = p_business_id
      AND s.id = ANY(v_unique_service_ids);

    IF v_valid_count <> array_length(v_unique_service_ids, 1) THEN
      RAISE EXCEPTION 'INVALID_SERVICE_IDS';
    END IF;
  END IF;

  INSERT INTO public.staff (
    business_id, full_name, display_name, phone, email, bio, avatar_url, is_active, display_order
  )
  VALUES (
    p_business_id, p_full_name, p_display_name, p_phone, p_email, p_bio, p_avatar_url, COALESCE(p_is_active, true), COALESCE(p_display_order, 0)
  )
  RETURNING * INTO v_staff;

  INSERT INTO public.staff_working_hours (
    business_id, staff_id, weekday, is_open, open_time, close_time, break_start, break_end
  )
  SELECT
    p_business_id,
    v_staff.id,
    (wh->>'weekday')::SMALLINT,
    (wh->>'is_open')::BOOLEAN,
    (wh->>'open_time')::TIME,
    (wh->>'close_time')::TIME,
    CASE WHEN (wh->>'is_open')::BOOLEAN AND NULLIF(wh->>'break_start', '') IS NOT NULL THEN (wh->>'break_start')::TIME ELSE NULL END,
    CASE WHEN (wh->>'is_open')::BOOLEAN AND NULLIF(wh->>'break_end', '') IS NOT NULL THEN (wh->>'break_end')::TIME ELSE NULL END
  FROM jsonb_array_elements(p_working_hours) AS wh;

  IF v_unique_service_ids IS NOT NULL AND array_length(v_unique_service_ids, 1) > 0 THEN
    INSERT INTO public.staff_services (business_id, staff_id, service_id)
    SELECT p_business_id, v_staff.id, sid
    FROM unnest(v_unique_service_ids) AS sid;
  END IF;

  RETURN v_staff;
END;
$$;

CREATE OR REPLACE FUNCTION public.update_staff_atomic(
  p_business_id UUID,
  p_staff_id UUID,
  p_patch JSONB,
  p_working_hours JSONB,
  p_replace_services BOOLEAN,
  p_service_ids UUID[]
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_unique_service_ids UUID[];
  v_valid_count INTEGER;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.businesses b
    WHERE b.id = p_business_id AND b.owner_id = auth.uid()
  ) THEN
    RAISE EXCEPTION 'UNAUTHORIZED';
  END IF;

  PERFORM 1 FROM public.staff s
  WHERE s.id = p_staff_id AND s.business_id = p_business_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'STAFF_NOT_FOUND';
  END IF;

  -- Validate ALL service_ids BEFORE modifying any relations
  IF p_replace_services AND p_service_ids IS NOT NULL AND array_length(p_service_ids, 1) > 0 THEN
    SELECT array_agg(DISTINCT x) INTO v_unique_service_ids
    FROM unnest(p_service_ids) AS x;

    SELECT COUNT(*) INTO v_valid_count
    FROM public.services s
    WHERE s.business_id = p_business_id
      AND s.id = ANY(v_unique_service_ids);

    IF v_valid_count <> array_length(v_unique_service_ids, 1) THEN
      RAISE EXCEPTION 'INVALID_SERVICE_IDS';
    END IF;
  END IF;

  IF p_patch IS NOT NULL AND p_patch <> '{}'::jsonb THEN
    UPDATE public.staff
    SET
      full_name = COALESCE(p_patch->>'full_name', full_name),
      display_name = COALESCE(p_patch->>'display_name', display_name),
      phone = CASE WHEN p_patch ? 'phone' THEN NULLIF(p_patch->>'phone', '') ELSE phone END,
      email = CASE WHEN p_patch ? 'email' THEN NULLIF(p_patch->>'email', '') ELSE email END,
      bio = CASE WHEN p_patch ? 'bio' THEN NULLIF(p_patch->>'bio', '') ELSE bio END,
      avatar_url = CASE WHEN p_patch ? 'avatar_url' THEN NULLIF(p_patch->>'avatar_url', '') ELSE avatar_url END,
      is_active = CASE WHEN p_patch ? 'is_active' THEN (p_patch->>'is_active')::BOOLEAN ELSE is_active END,
      display_order = CASE WHEN p_patch ? 'display_order' THEN (p_patch->>'display_order')::INTEGER ELSE display_order END
    WHERE id = p_staff_id AND business_id = p_business_id;
  END IF;

  IF p_working_hours IS NOT NULL THEN
    INSERT INTO public.staff_working_hours (
      business_id, staff_id, weekday, is_open, open_time, close_time, break_start, break_end
    )
    SELECT
      p_business_id,
      p_staff_id,
      (wh->>'weekday')::SMALLINT,
      (wh->>'is_open')::BOOLEAN,
      (wh->>'open_time')::TIME,
      (wh->>'close_time')::TIME,
      CASE WHEN (wh->>'is_open')::BOOLEAN AND NULLIF(wh->>'break_start', '') IS NOT NULL THEN (wh->>'break_start')::TIME ELSE NULL END,
      CASE WHEN (wh->>'is_open')::BOOLEAN AND NULLIF(wh->>'break_end', '') IS NOT NULL THEN (wh->>'break_end')::TIME ELSE NULL END
    FROM jsonb_array_elements(p_working_hours) AS wh
    ON CONFLICT (staff_id, weekday)
    DO UPDATE SET
      is_open = EXCLUDED.is_open,
      open_time = EXCLUDED.open_time,
      close_time = EXCLUDED.close_time,
      break_start = EXCLUDED.break_start,
      break_end = EXCLUDED.break_end;
  END IF;

  IF p_replace_services THEN
    DELETE FROM public.staff_services
    WHERE business_id = p_business_id AND staff_id = p_staff_id;

    IF v_unique_service_ids IS NOT NULL AND array_length(v_unique_service_ids, 1) > 0 THEN
      INSERT INTO public.staff_services (business_id, staff_id, service_id)
      SELECT p_business_id, p_staff_id, sid
      FROM unnest(v_unique_service_ids) AS sid;
    END IF;
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.create_service_atomic(
  p_business_id UUID,
  p_name TEXT,
  p_description TEXT,
  p_duration_minutes INTEGER,
  p_price_minor INTEGER,
  p_is_active BOOLEAN,
  p_staff_ids UUID[]
)
RETURNS public.services
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_service public.services%ROWTYPE;
  v_unique_staff_ids UUID[];
  v_valid_count INTEGER;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.businesses b
    WHERE b.id = p_business_id AND b.owner_id = auth.uid()
  ) THEN
    RAISE EXCEPTION 'UNAUTHORIZED';
  END IF;

  -- Validate ALL staff_ids belong to p_business_id (no silent filtering)
  IF p_staff_ids IS NOT NULL AND array_length(p_staff_ids, 1) > 0 THEN
    SELECT array_agg(DISTINCT x) INTO v_unique_staff_ids
    FROM unnest(p_staff_ids) AS x;

    SELECT COUNT(*) INTO v_valid_count
    FROM public.staff st
    WHERE st.business_id = p_business_id
      AND st.id = ANY(v_unique_staff_ids);

    IF v_valid_count <> array_length(v_unique_staff_ids, 1) THEN
      RAISE EXCEPTION 'INVALID_STAFF_IDS';
    END IF;
  END IF;

  INSERT INTO public.services (
    business_id, name, description, duration_minutes, price_minor, is_active
  )
  VALUES (
    p_business_id, p_name, p_description, p_duration_minutes, p_price_minor, COALESCE(p_is_active, true)
  )
  RETURNING * INTO v_service;

  IF v_unique_staff_ids IS NOT NULL AND array_length(v_unique_staff_ids, 1) > 0 THEN
    INSERT INTO public.staff_services (business_id, staff_id, service_id)
    SELECT p_business_id, sid, v_service.id
    FROM unnest(v_unique_staff_ids) AS sid;
  END IF;

  RETURN v_service;
END;
$$;

CREATE OR REPLACE FUNCTION public.update_service_atomic(
  p_business_id UUID,
  p_service_id UUID,
  p_patch JSONB,
  p_replace_staff BOOLEAN,
  p_staff_ids UUID[]
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_unique_staff_ids UUID[];
  v_valid_count INTEGER;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.businesses b
    WHERE b.id = p_business_id AND b.owner_id = auth.uid()
  ) THEN
    RAISE EXCEPTION 'UNAUTHORIZED';
  END IF;

  PERFORM 1 FROM public.services s
  WHERE s.id = p_service_id AND s.business_id = p_business_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'SERVICE_NOT_FOUND';
  END IF;

  -- Validate ALL staff_ids BEFORE modifying any relations
  IF p_replace_staff AND p_staff_ids IS NOT NULL AND array_length(p_staff_ids, 1) > 0 THEN
    SELECT array_agg(DISTINCT x) INTO v_unique_staff_ids
    FROM unnest(p_staff_ids) AS x;

    SELECT COUNT(*) INTO v_valid_count
    FROM public.staff st
    WHERE st.business_id = p_business_id
      AND st.id = ANY(v_unique_staff_ids);

    IF v_valid_count <> array_length(v_unique_staff_ids, 1) THEN
      RAISE EXCEPTION 'INVALID_STAFF_IDS';
    END IF;
  END IF;

  IF p_patch IS NOT NULL AND p_patch <> '{}'::jsonb THEN
    UPDATE public.services
    SET
      name = COALESCE(p_patch->>'name', name),
      description = CASE WHEN p_patch ? 'description' THEN NULLIF(p_patch->>'description', '') ELSE description END,
      duration_minutes = CASE WHEN p_patch ? 'duration_minutes' THEN (p_patch->>'duration_minutes')::INTEGER ELSE duration_minutes END,
      price_minor = CASE WHEN p_patch ? 'price_minor' THEN (p_patch->>'price_minor')::INTEGER ELSE price_minor END,
      is_active = CASE WHEN p_patch ? 'is_active' THEN (p_patch->>'is_active')::BOOLEAN ELSE is_active END,
      updated_at = now()
    WHERE id = p_service_id AND business_id = p_business_id;
  END IF;

  IF p_replace_staff THEN
    DELETE FROM public.staff_services
    WHERE business_id = p_business_id AND service_id = p_service_id;

    IF v_unique_staff_ids IS NOT NULL AND array_length(v_unique_staff_ids, 1) > 0 THEN
      INSERT INTO public.staff_services (business_id, staff_id, service_id)
      SELECT p_business_id, sid, p_service_id
      FROM unnest(v_unique_staff_ids) AS sid;
    END IF;
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.create_staff_atomic(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, BOOLEAN, INTEGER, JSONB, UUID[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_staff_atomic(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, BOOLEAN, INTEGER, JSONB, UUID[]) TO authenticated;

REVOKE ALL ON FUNCTION public.update_staff_atomic(UUID, UUID, JSONB, JSONB, BOOLEAN, UUID[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_staff_atomic(UUID, UUID, JSONB, JSONB, BOOLEAN, UUID[]) TO authenticated;

REVOKE ALL ON FUNCTION public.create_service_atomic(UUID, TEXT, TEXT, INTEGER, INTEGER, BOOLEAN, UUID[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_service_atomic(UUID, TEXT, TEXT, INTEGER, INTEGER, BOOLEAN, UUID[]) TO authenticated;

REVOKE ALL ON FUNCTION public.update_service_atomic(UUID, UUID, JSONB, BOOLEAN, UUID[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_service_atomic(UUID, UUID, JSONB, BOOLEAN, UUID[]) TO authenticated;
