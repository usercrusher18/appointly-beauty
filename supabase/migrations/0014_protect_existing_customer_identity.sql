-- 0014_protect_existing_customer_identity.sql
-- A public booking is not proof of ownership of a phone number.
-- Keep an existing customer's name unchanged when the booking RPC encounters
-- the same business + phone pair. The new booking still belongs to that customer.
-- This migration patches the existing RPC definition without duplicating its
-- full implementation, and fails closed if the expected expression has drifted.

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
    $$full_name\s*=\s*COALESCE\(NULLIF\(trim\(EXCLUDED\.full_name\), ''\),\s*public\.customers\.full_name\)$$,
    'full_name = public.customers.full_name',
    'i'
  );

  IF v_patched_definition = v_definition THEN
    RAISE EXCEPTION 'CUSTOMER_IDENTITY_PROTECTION_PATCH_FAILED';
  END IF;

  EXECUTE v_patched_definition;
END;
$migration$;
