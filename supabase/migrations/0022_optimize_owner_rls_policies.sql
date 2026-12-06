-- 0022_optimize_owner_rls_policies.sql
-- Evaluate auth.uid() once per statement instead of once per row. This keeps
-- owner-scoped RLS policies efficient as appointment/customer tables grow.
-- Policy predicates and access semantics are otherwise unchanged.

ALTER POLICY appointments_owner_all ON public.appointments
  USING (EXISTS (
    SELECT 1 FROM public.businesses b
    WHERE b.id = appointments.business_id
      AND b.owner_id = (SELECT auth.uid())
  ))
  WITH CHECK (EXISTS (
    SELECT 1 FROM public.businesses b
    WHERE b.id = appointments.business_id
      AND b.owner_id = (SELECT auth.uid())
  ));

ALTER POLICY business_subscriptions_owner_insert_free ON public.business_subscriptions
  WITH CHECK (
    plan_id = 'free'
    AND status = 'active'
    AND EXISTS (
      SELECT 1 FROM public.businesses b
      WHERE b.id = business_subscriptions.business_id
        AND b.owner_id = (SELECT auth.uid())
    )
  );

ALTER POLICY business_subscriptions_owner_read ON public.business_subscriptions
  USING (EXISTS (
    SELECT 1 FROM public.businesses b
    WHERE b.id = business_subscriptions.business_id
      AND b.owner_id = (SELECT auth.uid())
  ));

ALTER POLICY business_working_hours_owner_all ON public.business_working_hours
  USING (EXISTS (
    SELECT 1 FROM public.businesses b
    WHERE b.id = business_working_hours.business_id
      AND b.owner_id = (SELECT auth.uid())
  ))
  WITH CHECK (EXISTS (
    SELECT 1 FROM public.businesses b
    WHERE b.id = business_working_hours.business_id
      AND b.owner_id = (SELECT auth.uid())
  ));

ALTER POLICY businesses_owner_all ON public.businesses
  USING ((SELECT auth.uid()) = owner_id)
  WITH CHECK ((SELECT auth.uid()) = owner_id);

ALTER POLICY commission_ledger_owner_read ON public.commission_ledger
  USING (EXISTS (
    SELECT 1 FROM public.businesses b
    WHERE b.id = commission_ledger.business_id
      AND b.owner_id = (SELECT auth.uid())
  ));

ALTER POLICY customers_owner_all ON public.customers
  USING (EXISTS (
    SELECT 1 FROM public.businesses b
    WHERE b.id = customers.business_id
      AND b.owner_id = (SELECT auth.uid())
  ))
  WITH CHECK (EXISTS (
    SELECT 1 FROM public.businesses b
    WHERE b.id = customers.business_id
      AND b.owner_id = (SELECT auth.uid())
  ));

ALTER POLICY profiles_insert_own ON public.profiles
  WITH CHECK ((SELECT auth.uid()) = id);

ALTER POLICY profiles_select_own ON public.profiles
  USING ((SELECT auth.uid()) = id);

ALTER POLICY profiles_update_own ON public.profiles
  USING ((SELECT auth.uid()) = id)
  WITH CHECK ((SELECT auth.uid()) = id);

ALTER POLICY services_owner_all ON public.services
  USING (EXISTS (
    SELECT 1 FROM public.businesses b
    WHERE b.id = services.business_id
      AND b.owner_id = (SELECT auth.uid())
  ))
  WITH CHECK (EXISTS (
    SELECT 1 FROM public.businesses b
    WHERE b.id = services.business_id
      AND b.owner_id = (SELECT auth.uid())
  ));

ALTER POLICY staff_services_owner_all ON public.staff_services
  USING (EXISTS (
    SELECT 1 FROM public.businesses b
    WHERE b.id = staff_services.business_id
      AND b.owner_id = (SELECT auth.uid())
  ))
  WITH CHECK (EXISTS (
    SELECT 1 FROM public.businesses b
    WHERE b.id = staff_services.business_id
      AND b.owner_id = (SELECT auth.uid())
  ));

ALTER POLICY staff_owner_all ON public.staff
  USING (EXISTS (
    SELECT 1 FROM public.businesses b
    WHERE b.id = staff.business_id
      AND b.owner_id = (SELECT auth.uid())
  ))
  WITH CHECK (EXISTS (
    SELECT 1 FROM public.businesses b
    WHERE b.id = staff.business_id
      AND b.owner_id = (SELECT auth.uid())
  ));

ALTER POLICY staff_working_hours_owner_all ON public.staff_working_hours
  USING (EXISTS (
    SELECT 1 FROM public.businesses b
    WHERE b.id = staff_working_hours.business_id
      AND b.owner_id = (SELECT auth.uid())
  ))
  WITH CHECK (EXISTS (
    SELECT 1 FROM public.businesses b
    WHERE b.id = staff_working_hours.business_id
      AND b.owner_id = (SELECT auth.uid())
  ));
