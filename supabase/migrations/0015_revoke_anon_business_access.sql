-- 0015_revoke_anon_business_access.sql
-- The businesses table contains owner_id, email, phone and internal settings.
-- Public booking pages now read the explicitly selected public fields through
-- the server-only service-role client. Public clients must not query the
-- businesses table directly: its rows include owner contact and internal data.

-- Public booking pages and availability are served by server-side routes
-- using a narrowly scoped service-role client. Anonymous browser clients do
-- not need direct access to business, service, staff or schedule tables.
DROP POLICY IF EXISTS businesses_public_read_active ON public.businesses;
DROP POLICY IF EXISTS services_public_read_active ON public.services;
DROP POLICY IF EXISTS business_working_hours_public_read ON public.business_working_hours;
DROP POLICY IF EXISTS staff_working_hours_public_read ON public.staff_working_hours;
DROP POLICY IF EXISTS staff_services_public_read ON public.staff_services;
DROP POLICY IF EXISTS staff_public_read ON public.staff;

REVOKE ALL PRIVILEGES ON TABLE public.businesses FROM PUBLIC, anon;
REVOKE ALL PRIVILEGES ON TABLE public.services FROM PUBLIC, anon;
REVOKE ALL PRIVILEGES ON TABLE public.business_working_hours FROM PUBLIC, anon;
REVOKE ALL PRIVILEGES ON TABLE public.staff_working_hours FROM PUBLIC, anon;
REVOKE ALL PRIVILEGES ON TABLE public.staff_services FROM PUBLIC, anon;
REVOKE ALL PRIVILEGES ON TABLE public.appointments FROM PUBLIC, anon;
REVOKE ALL PRIVILEGES ON TABLE public.business_subscriptions FROM PUBLIC, anon;
REVOKE ALL PRIVILEGES ON TABLE public.commission_ledger FROM PUBLIC, anon;
REVOKE ALL PRIVILEGES ON TABLE public.customers FROM PUBLIC, anon;
REVOKE ALL PRIVILEGES ON TABLE public.profiles FROM PUBLIC, anon;
REVOKE ALL PRIVILEGES ON TABLE public.customer_conversations FROM PUBLIC, anon;
REVOKE ALL PRIVILEGES ON TABLE public.customer_messages FROM PUBLIC, anon;
REVOKE ALL PRIVILEGES ON TABLE public.customer_portal_tokens FROM PUBLIC, anon;
REVOKE ALL PRIVILEGES ON TABLE public.business_notifications FROM PUBLIC, anon;
REVOKE ALL PRIVILEGES ON TABLE public.staff FROM PUBLIC, anon;
REVOKE ALL PRIVILEGES ON TABLE public.subscription_plans FROM PUBLIC, anon;
GRANT SELECT ON TABLE public.subscription_plans TO anon;
REVOKE SELECT (id, business_id, display_name, bio, avatar_url, display_order, is_active)
  ON TABLE public.staff FROM PUBLIC, anon;
REVOKE ALL PRIVILEGES ON public.public_staff_profiles FROM PUBLIC, anon;
