-- 0025_fix_public_booking_policy_checks.sql
-- RLS policy subqueries against businesses require table-level SELECT for anon,
-- which would expose private columns. Use a narrowly scoped SECURITY DEFINER
-- predicate instead, retaining column-only grants on businesses.

CREATE OR REPLACE FUNCTION public.is_active_public_business(p_business_id UUID)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.businesses b
    WHERE b.id = p_business_id
      AND b.is_active = true
  );
$$;

REVOKE ALL ON FUNCTION public.is_active_public_business(UUID) FROM PUBLIC, authenticated;
GRANT EXECUTE ON FUNCTION public.is_active_public_business(UUID) TO anon;

DROP POLICY IF EXISTS services_public_read_active ON public.services;
CREATE POLICY services_public_read_active ON public.services
  FOR SELECT TO anon
  USING (is_active = true AND public.is_active_public_business(business_id));

DROP POLICY IF EXISTS staff_public_read ON public.staff;
CREATE POLICY staff_public_read ON public.staff
  FOR SELECT TO anon
  USING (is_active = true AND public.is_active_public_business(business_id));
