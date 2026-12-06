-- 0015_revoke_anon_business_access.sql
-- The businesses table contains owner_id, email, phone and internal settings.
-- Public booking pages now read the explicitly selected public fields through
-- the server-only service-role client. Anonymous clients must not query or
-- mutate the businesses table directly.

REVOKE ALL PRIVILEGES ON TABLE public.businesses FROM anon;
