-- 0015_revoke_anon_business_access.sql
-- The businesses table contains owner_id, email, phone and internal settings.
-- Public booking pages now read the explicitly selected public fields through
-- the server-only service-role client. Public clients must not query the
-- businesses table directly: its rows include owner contact and internal data.

DROP POLICY IF EXISTS businesses_public_read_active ON public.businesses;
REVOKE ALL PRIVILEGES ON TABLE public.businesses FROM anon;
