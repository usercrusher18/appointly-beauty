-- 0028_remove_temporary_public_booking_anon_access.sql
-- Apply ONLY after the server-side public booking page is deployed to Production
-- and its booking/availability smoke tests pass. Migration 0024 is a temporary
-- compatibility bridge for the older main-branch page; removing it earlier
-- would break that currently deployed page.

DROP POLICY IF EXISTS businesses_public_read_active ON public.businesses;
DROP POLICY IF EXISTS services_public_read_active ON public.services;
DROP POLICY IF EXISTS staff_public_read ON public.staff;
DROP POLICY IF EXISTS staff_services_public_read ON public.staff_services;

REVOKE SELECT (
  id, slug, name, description, logo_url, phone, address, timezone,
  currency, default_language, max_advance_days, is_active
) ON public.businesses FROM anon;

REVOKE SELECT (
  id, business_id, name, description, duration_minutes,
  price_minor, is_active, display_order
) ON public.services FROM anon;

REVOKE SELECT (
  id, business_id, display_name, bio, avatar_url, display_order, is_active
) ON public.staff FROM anon;

REVOKE SELECT (business_id, staff_id, service_id)
  ON public.staff_services FROM anon;

REVOKE ALL PRIVILEGES ON public.public_staff_profiles FROM PUBLIC, anon, authenticated;

-- The helper was created solely for the temporary anon-facing RLS policies.
-- Remove it after those policies are gone so it cannot become a stale RPC.
REVOKE ALL ON FUNCTION extensions.is_active_public_business(UUID)
  FROM PUBLIC, anon, authenticated;
DROP FUNCTION IF EXISTS extensions.is_active_public_business(UUID);

-- The temporary RLS helper was the only reason anon needed schema visibility.
REVOKE USAGE ON SCHEMA extensions FROM anon;
