-- 0027_move_public_booking_predicate_out_of_exposed_schema.sql
-- Keep the SECURITY DEFINER helper callable by RLS, but outside the exposed
-- public API schema so it cannot be invoked as a public RPC endpoint.

CREATE OR REPLACE FUNCTION extensions.is_active_public_business(p_business_id UUID)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.businesses b
    WHERE b.id = p_business_id AND b.is_active = true
  );
$$;

GRANT USAGE ON SCHEMA extensions TO anon;
REVOKE ALL ON FUNCTION extensions.is_active_public_business(UUID) FROM PUBLIC, authenticated;
GRANT EXECUTE ON FUNCTION extensions.is_active_public_business(UUID) TO anon;

DROP POLICY IF EXISTS services_public_read_active ON public.services;
CREATE POLICY services_public_read_active ON public.services
  FOR SELECT TO anon
  USING (is_active = true AND extensions.is_active_public_business(business_id));

DROP POLICY IF EXISTS staff_public_read ON public.staff;
CREATE POLICY staff_public_read ON public.staff
  FOR SELECT TO anon
  USING (is_active = true AND extensions.is_active_public_business(business_id));

REVOKE ALL ON FUNCTION public.is_active_public_business(UUID) FROM PUBLIC, anon, authenticated;
DROP FUNCTION public.is_active_public_business(UUID);
