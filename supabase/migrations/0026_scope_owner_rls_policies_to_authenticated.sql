-- 0026_scope_owner_rls_policies_to_authenticated.sql
-- Owner policies must not target PUBLIC: that includes anon, causing private
-- owner predicates to be evaluated for anonymous public-booking requests.
-- Public read access is handled only by explicit anon policies.

ALTER POLICY appointments_owner_all ON public.appointments TO authenticated;
ALTER POLICY business_subscriptions_owner_insert_free ON public.business_subscriptions TO authenticated;
ALTER POLICY business_subscriptions_owner_read ON public.business_subscriptions TO authenticated;
ALTER POLICY business_working_hours_owner_all ON public.business_working_hours TO authenticated;
ALTER POLICY businesses_owner_all ON public.businesses TO authenticated;
ALTER POLICY commission_ledger_owner_read ON public.commission_ledger TO authenticated;
ALTER POLICY customers_owner_all ON public.customers TO authenticated;
ALTER POLICY profiles_insert_own ON public.profiles TO authenticated;
ALTER POLICY profiles_select_own ON public.profiles TO authenticated;
ALTER POLICY profiles_update_own ON public.profiles TO authenticated;
ALTER POLICY services_owner_all ON public.services TO authenticated;
ALTER POLICY staff_services_owner_all ON public.staff_services TO authenticated;
ALTER POLICY staff_owner_all ON public.staff TO authenticated;
ALTER POLICY staff_working_hours_owner_all ON public.staff_working_hours TO authenticated;
