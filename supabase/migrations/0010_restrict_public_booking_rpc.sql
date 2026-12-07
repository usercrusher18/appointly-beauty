-- 0010_restrict_public_booking_rpc.sql
-- The booking RPC is called only by the trusted server route using the service role.
-- Prevent browser roles from bypassing API-level booking controls.
REVOKE ALL ON FUNCTION public.create_public_booking(TEXT, UUID, UUID, TIMESTAMPTZ, TEXT, TEXT, TEXT)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.create_public_booking(TEXT, UUID, UUID, TIMESTAMPTZ, TEXT, TEXT, TEXT)
TO service_role;
