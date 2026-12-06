-- 0008_restore_authenticated_owner_staff_read.sql
-- Restore owner dashboard reads while keeping anon limited to public profile columns.
-- The staff_owner_all RLS policy restricts authenticated reads to the caller's business.
GRANT SELECT ON public.staff TO authenticated;
