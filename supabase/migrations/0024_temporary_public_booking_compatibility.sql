-- 0024_temporary_public_booking_compatibility.sql
-- The currently deployed main-branch booking page still reads a narrow set of
-- public booking fields directly. Keep it working during the Vercel deployment
-- quota window without reopening owner/customer PII. Remove this bridge after
-- the server-only booking page is deployed and verified.

GRANT SELECT (
  id, slug, name, description, logo_url, phone, address, timezone,
  currency, default_language, max_advance_days, is_active
) ON public.businesses TO anon;

DROP POLICY IF EXISTS businesses_public_read_active ON public.businesses;
CREATE POLICY businesses_public_read_active ON public.businesses
  FOR SELECT TO anon
  USING (is_active = true);

GRANT SELECT (
  id, business_id, name, description, duration_minutes,
  price_minor, is_active, display_order
) ON public.services TO anon;

DROP POLICY IF EXISTS services_public_read_active ON public.services;
CREATE POLICY services_public_read_active ON public.services
  FOR SELECT TO anon
  USING (
    is_active = true
    AND EXISTS (
      SELECT 1 FROM public.businesses b
      WHERE b.id = services.business_id AND b.is_active = true
    )
  );

GRANT SELECT (
  id, business_id, display_name, bio, avatar_url, display_order, is_active
) ON public.staff TO anon;

DROP POLICY IF EXISTS staff_public_read ON public.staff;
CREATE POLICY staff_public_read ON public.staff
  FOR SELECT TO anon
  USING (
    is_active = true
    AND EXISTS (
      SELECT 1 FROM public.businesses b
      WHERE b.id = staff.business_id AND b.is_active = true
    )
  );

GRANT SELECT ON public.public_staff_profiles TO anon;

GRANT SELECT (business_id, staff_id, service_id)
  ON public.staff_services TO anon;
DROP POLICY IF EXISTS staff_services_public_read ON public.staff_services;
CREATE POLICY staff_services_public_read ON public.staff_services
  FOR SELECT TO anon
  USING (
    EXISTS (
      SELECT 1 FROM public.public_staff_profiles p
      WHERE p.id = staff_services.staff_id
        AND p.business_id = staff_services.business_id
    )
  );
