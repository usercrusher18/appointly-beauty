-- 0023_idempotent_public_booking.sql
-- Make retries safe when a booking commits but the HTTP response is lost.
-- The idempotency key and canonical payload hash are committed in the same
-- transaction as the appointment created by the existing booking RPC.

CREATE TABLE IF NOT EXISTS public.public_booking_idempotency (
  idempotency_key UUID PRIMARY KEY,
  payload_hash TEXT NOT NULL,
  response JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.public_booking_idempotency ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.public_booking_idempotency FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.public_booking_idempotency TO service_role;

CREATE OR REPLACE FUNCTION public.create_public_booking_idempotent(
  p_idempotency_key UUID,
  p_business_slug TEXT,
  p_service_id UUID,
  p_staff_id UUID,
  p_start_at TIMESTAMPTZ,
  p_customer_name TEXT,
  p_customer_phone TEXT,
  p_notes TEXT DEFAULT NULL
)
RETURNS TABLE(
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
  v_payload JSONB;
  v_payload_hash TEXT;
  v_existing_hash TEXT;
  v_existing_response JSONB;
  v_result RECORD;
  v_response JSONB;
BEGIN
  IF p_idempotency_key IS NULL THEN
    RAISE EXCEPTION 'IDEMPOTENCY_KEY_REQUIRED';
  END IF;

  v_payload := jsonb_build_object(
    'business_slug', p_business_slug,
    'service_id', p_service_id,
    'staff_id', p_staff_id,
    'start_at', p_start_at,
    'customer_name', trim(COALESCE(p_customer_name, '')),
    'customer_phone', trim(COALESCE(p_customer_phone, '')),
    'notes', NULLIF(trim(COALESCE(p_notes, '')), '')
  );
  v_payload_hash := encode(
    extensions.digest(convert_to(v_payload::TEXT, 'UTF8'), 'sha256'),
    'hex'
  );

  -- Serialize concurrent retries using the same key. The lock is transaction
  -- scoped, so a failed booking does not leave a permanent lock behind.
  PERFORM pg_advisory_xact_lock(hashtextextended(p_idempotency_key::TEXT, 0));

  SELECT payload_hash, response
  INTO v_existing_hash, v_existing_response
  FROM public.public_booking_idempotency
  WHERE idempotency_key = p_idempotency_key;

  IF FOUND THEN
    IF v_existing_hash <> v_payload_hash THEN
      RAISE EXCEPTION 'IDEMPOTENCY_KEY_REUSED';
    END IF;

    RETURN QUERY SELECT
      (v_existing_response->>'appointment_id')::UUID,
      NULLIF(v_existing_response->>'assigned_staff_id', '')::UUID,
      (v_existing_response->>'start_at')::TIMESTAMPTZ,
      (v_existing_response->>'end_at')::TIMESTAMPTZ,
      (v_existing_response->>'price_minor')::INTEGER,
      v_existing_response->>'status';
    RETURN;
  END IF;

  SELECT * INTO v_result
  FROM public.create_public_booking(
    p_business_slug,
    p_service_id,
    p_staff_id,
    p_start_at,
    p_customer_name,
    p_customer_phone,
    p_notes
  );

  v_response := jsonb_build_object(
    'appointment_id', v_result.appointment_id,
    'assigned_staff_id', v_result.assigned_staff_id,
    'start_at', v_result.start_at,
    'end_at', v_result.end_at,
    'price_minor', v_result.price_minor,
    'status', v_result.status
  );

  INSERT INTO public.public_booking_idempotency(idempotency_key, payload_hash, response)
  VALUES (p_idempotency_key, v_payload_hash, v_response);

  -- Keep the table bounded while preserving a generous retry window.
  IF random() < 0.01 THEN
    DELETE FROM public.public_booking_idempotency
    WHERE created_at < now() - INTERVAL '90 days';
  END IF;

  RETURN QUERY SELECT
    v_result.appointment_id,
    v_result.assigned_staff_id,
    v_result.start_at,
    v_result.end_at,
    v_result.price_minor,
    v_result.status;
END;
$$;

REVOKE ALL ON FUNCTION public.create_public_booking_idempotent(
  UUID, TEXT, UUID, UUID, TIMESTAMPTZ, TEXT, TEXT, TEXT
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_public_booking_idempotent(
  UUID, TEXT, UUID, UUID, TIMESTAMPTZ, TEXT, TEXT, TEXT
) TO service_role;
