-- 0019_remove_broad_authenticated_business_read.sql
-- The original public-read policy also applied to authenticated users and
-- exposed every column of active businesses, including owner/contact metadata.
-- Public booking now reads explicitly selected fields server-side.
DROP POLICY IF EXISTS "businesses_public_read_active" ON public.businesses;

-- Defense in depth: the public booking UI now uses server-only, field-limited reads.
REVOKE ALL PRIVILEGES ON TABLE public.businesses FROM anon;
