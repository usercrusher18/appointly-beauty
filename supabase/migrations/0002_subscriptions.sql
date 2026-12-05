-- 0002_subscriptions.sql
-- Subscription plans (configurable prices), business subscriptions (no auto-activation of paid plans),
-- and extensible commission ledger architecture (inactive in current phase).

CREATE TABLE IF NOT EXISTS public.subscription_plans (
  id TEXT PRIMARY KEY CHECK (id IN ('free', 'pro')),
  name_az TEXT NOT NULL,
  name_en TEXT NOT NULL,
  price_minor INTEGER NOT NULL DEFAULT 0 CHECK (price_minor >= 0),
  currency TEXT NOT NULL DEFAULT 'AZN',
  monthly_appointment_limit INTEGER, -- NULL means unlimited
  max_staff_members INTEGER,         -- NULL means unlimited
  features JSONB NOT NULL DEFAULT '{}'::jsonb,
  is_active BOOLEAN NOT NULL DEFAULT true,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO public.subscription_plans (id, name_az, name_en, price_minor, currency, monthly_appointment_limit, max_staff_members, features)
VALUES
  ('free', 'Pulsuz', 'Free', 0, 'AZN', 20, 1, '{"basic_dashboard": true, "public_booking": true, "multi_staff": false, "advanced_stats": false}'::jsonb),
  ('pro', 'Pro', 'Pro', 1900, 'AZN', NULL, NULL, '{"basic_dashboard": true, "public_booking": true, "multi_staff": true, "advanced_stats": true, "reminders": true}'::jsonb)
ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.business_subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID NOT NULL UNIQUE REFERENCES public.businesses(id) ON DELETE CASCADE,
  plan_id TEXT NOT NULL DEFAULT 'free' REFERENCES public.subscription_plans(id),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'pending_payment', 'past_due', 'cancelled')),
  current_period_start TIMESTAMPTZ NOT NULL DEFAULT date_trunc('month', now()),
  current_period_end TIMESTAMPTZ NOT NULL DEFAULT (date_trunc('month', now()) + interval '1 month'),
  external_customer_id TEXT,
  external_subscription_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Extensible commission accounting architecture (placeholder for future phase, no active collection)
CREATE TABLE IF NOT EXISTS public.commission_ledger (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  appointment_id UUID REFERENCES public.appointments(id) ON DELETE SET NULL,
  gross_amount_minor INTEGER NOT NULL DEFAULT 0 CHECK (gross_amount_minor >= 0),
  commission_rate_bps INTEGER NOT NULL DEFAULT 0 CHECK (commission_rate_bps BETWEEN 0 AND 10000),
  commission_amount_minor INTEGER NOT NULL DEFAULT 0 CHECK (commission_amount_minor >= 0),
  currency TEXT NOT NULL DEFAULT 'AZN',
  status TEXT NOT NULL DEFAULT 'not_applicable' CHECK (status IN ('not_applicable', 'pending', 'settled', 'waived')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.subscription_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.business_subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.commission_ledger ENABLE ROW LEVEL SECURITY;

-- Plans are readable by anyone (for pricing page)
CREATE POLICY "subscription_plans_public_read" ON public.subscription_plans
  FOR SELECT USING (is_active = true);

-- Business subscriptions readable by business owner; updates to paid plans require server-side payment verification
CREATE POLICY "business_subscriptions_owner_read" ON public.business_subscriptions
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM public.businesses b
      WHERE b.id = business_subscriptions.business_id AND b.owner_id = auth.uid()
    )
  );

CREATE POLICY "business_subscriptions_owner_insert_free" ON public.business_subscriptions
  FOR INSERT WITH CHECK (
    plan_id = 'free'
    AND status = 'active'
    AND EXISTS (
      SELECT 1 FROM public.businesses b
      WHERE b.id = business_subscriptions.business_id AND b.owner_id = auth.uid()
    )
  );

-- Commission ledger strictly private to business owner
CREATE POLICY "commission_ledger_owner_read" ON public.commission_ledger
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM public.businesses b
      WHERE b.id = commission_ledger.business_id AND b.owner_id = auth.uid()
    )
  );

-- Helper: Check whether a business can accept another appointment in the current month
CREATE OR REPLACE FUNCTION public.check_business_booking_limit(p_business_id UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_limit INTEGER;
  v_count INTEGER;
  v_tz TEXT;
  v_month_start TIMESTAMPTZ;
BEGIN
  SELECT b.timezone INTO v_tz
  FROM public.businesses b
  WHERE b.id = p_business_id
  FOR UPDATE;

  IF v_tz IS NULL THEN
    RETURN false;
  END IF;

  SELECT sp.monthly_appointment_limit INTO v_limit
  FROM public.business_subscriptions bs
  JOIN public.subscription_plans sp ON sp.id = bs.plan_id
  WHERE bs.business_id = p_business_id
    AND bs.status = 'active';

  -- Default to free plan limit (20) if no subscription row exists
  IF NOT FOUND THEN
    SELECT monthly_appointment_limit INTO v_limit
    FROM public.subscription_plans
    WHERE id = 'free';
  END IF;

  IF v_limit IS NULL THEN
    RETURN true;
  END IF;

  v_month_start := date_trunc('month', now() AT TIME ZONE v_tz) AT TIME ZONE v_tz;

  SELECT COUNT(*) INTO v_count
  FROM public.appointments a
  WHERE a.business_id = p_business_id
    AND a.status <> 'cancelled'
    AND a.start_at >= v_month_start;

  RETURN v_count < v_limit;
END;
$$;

REVOKE ALL ON FUNCTION public.check_business_booking_limit(UUID) FROM PUBLIC, anon, authenticated;
