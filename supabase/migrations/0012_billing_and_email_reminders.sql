-- 0012 SaaS billing foundation and customer email reminders.
-- Payment state is server-owned. No plan is upgraded by browser input or an unverified callback.

ALTER TABLE public.businesses
  ADD COLUMN IF NOT EXISTS email_reminders_enabled BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS reminder_hours_before INTEGER NOT NULL DEFAULT 24
    CHECK (reminder_hours_before BETWEEN 1 AND 168);

CREATE TABLE IF NOT EXISTS public.billing_payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  provider TEXT NOT NULL CHECK (provider IN ('payriff')),
  provider_payment_id TEXT,
  idempotency_key TEXT NOT NULL UNIQUE,
  plan_id TEXT NOT NULL REFERENCES public.subscription_plans(id),
  amount_minor INTEGER NOT NULL CHECK (amount_minor > 0),
  currency TEXT NOT NULL DEFAULT 'AZN',
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'paid', 'failed', 'refunded', 'expired')),
  checkout_url TEXT,
  paid_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (provider, provider_payment_id)
);

CREATE INDEX IF NOT EXISTS billing_payments_business_created_idx
  ON public.billing_payments(business_id, created_at DESC);

ALTER TABLE public.billing_payments ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS billing_payments_owner_read ON public.billing_payments;
CREATE POLICY billing_payments_owner_read ON public.billing_payments
  FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.businesses b
    WHERE b.id = billing_payments.business_id
      AND b.owner_id = (SELECT auth.uid())
  ));

REVOKE ALL ON public.billing_payments FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.billing_payments TO authenticated;
GRANT ALL ON public.billing_payments TO service_role;

CREATE TABLE IF NOT EXISTS public.payment_webhook_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  provider TEXT NOT NULL CHECK (provider IN ('payriff')),
  provider_event_id TEXT NOT NULL,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  received_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  processed_at TIMESTAMPTZ,
  UNIQUE (provider, provider_event_id)
);
ALTER TABLE public.payment_webhook_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.payment_webhook_events FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.payment_webhook_events TO service_role;

CREATE TABLE IF NOT EXISTS public.appointment_email_reminders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  appointment_id UUID NOT NULL REFERENCES public.appointments(id) ON DELETE CASCADE,
  reminder_type TEXT NOT NULL DEFAULT 'before_appointment'
    CHECK (reminder_type = 'before_appointment'),
  recipient_email TEXT NOT NULL,
  customer_name TEXT NOT NULL,
  business_name TEXT NOT NULL,
  appointment_start_at TIMESTAMPTZ NOT NULL,
  timezone TEXT NOT NULL,
  due_at TIMESTAMPTZ NOT NULL,
  next_attempt_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  attempt_count INTEGER NOT NULL DEFAULT 0 CHECK (attempt_count BETWEEN 0 AND 10),
  status TEXT NOT NULL DEFAULT 'queued'
    CHECK (status IN ('queued', 'sending', 'sent', 'failed', 'cancelled')),
  provider_message_id TEXT,
  last_error TEXT,
  sent_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (appointment_id, reminder_type)
);

CREATE INDEX IF NOT EXISTS appointment_email_reminders_due_idx
  ON public.appointment_email_reminders(status, due_at, next_attempt_at)
  WHERE status IN ('queued', 'failed');

ALTER TABLE public.appointment_email_reminders ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.appointment_email_reminders FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.appointment_email_reminders TO service_role;

CREATE OR REPLACE FUNCTION public.queue_appointment_email_reminder()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_email TEXT;
  v_customer_name TEXT;
  v_business_name TEXT;
  v_timezone TEXT;
  v_enabled BOOLEAN;
  v_hours INTEGER;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    UPDATE public.appointment_email_reminders
    SET status = 'cancelled', updated_at = now()
    WHERE appointment_id = NEW.id AND status IN ('queued', 'failed', 'sending');
  END IF;

  IF NEW.status NOT IN ('pending', 'confirmed') OR NEW.start_at <= now() THEN
    RETURN NEW;
  END IF;

  SELECT c.email, c.full_name, b.name, b.timezone,
         b.email_reminders_enabled, b.reminder_hours_before
  INTO v_email, v_customer_name, v_business_name, v_timezone, v_enabled, v_hours
  FROM public.customers c
  JOIN public.businesses b ON b.id = NEW.business_id
  WHERE c.id = NEW.customer_id AND c.business_id = NEW.business_id;

  IF NOT COALESCE(v_enabled, false) OR NULLIF(trim(COALESCE(v_email, '')), '') IS NULL THEN
    RETURN NEW;
  END IF;

  INSERT INTO public.appointment_email_reminders (
    business_id, appointment_id, recipient_email, customer_name,
    business_name, appointment_start_at, timezone, due_at, next_attempt_at
  ) VALUES (
    NEW.business_id, NEW.id, trim(v_email), v_customer_name,
    v_business_name, NEW.start_at, v_timezone,
    GREATEST(now(), NEW.start_at - make_interval(hours => v_hours)), now()
  )
  ON CONFLICT (appointment_id, reminder_type) DO UPDATE
  SET recipient_email = EXCLUDED.recipient_email,
      customer_name = EXCLUDED.customer_name,
      business_name = EXCLUDED.business_name,
      appointment_start_at = EXCLUDED.appointment_start_at,
      timezone = EXCLUDED.timezone,
      due_at = EXCLUDED.due_at,
      next_attempt_at = now(),
      attempt_count = 0,
      status = 'queued',
      provider_message_id = NULL,
      last_error = NULL,
      sent_at = NULL,
      updated_at = now()
  WHERE public.appointment_email_reminders.status IN ('queued', 'failed', 'cancelled', 'sent');

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_queue_appointment_email_reminder ON public.appointments;
CREATE TRIGGER trg_queue_appointment_email_reminder
  AFTER INSERT OR UPDATE OF start_at, status ON public.appointments
  FOR EACH ROW EXECUTE FUNCTION public.queue_appointment_email_reminder();

CREATE OR REPLACE FUNCTION public.queue_reminders_after_customer_email_update()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_appointment RECORD;
  v_business RECORD;
BEGIN
  IF NULLIF(trim(COALESCE(NEW.email, '')), '') IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT b.name, b.timezone, b.email_reminders_enabled, b.reminder_hours_before
  INTO v_business
  FROM public.businesses b
  WHERE b.id = NEW.business_id;

  IF NOT COALESCE(v_business.email_reminders_enabled, false) THEN
    RETURN NEW;
  END IF;

  FOR v_appointment IN
    SELECT id, start_at
    FROM public.appointments
    WHERE customer_id = NEW.id
      AND business_id = NEW.business_id
      AND status IN ('pending', 'confirmed')
      AND start_at > now()
  LOOP
    INSERT INTO public.appointment_email_reminders (
      business_id, appointment_id, recipient_email, customer_name,
      business_name, appointment_start_at, timezone, due_at, next_attempt_at
    ) VALUES (
      NEW.business_id, v_appointment.id, trim(NEW.email), NEW.full_name,
      v_business.name, v_appointment.start_at, v_business.timezone,
      GREATEST(now(), v_appointment.start_at - make_interval(hours => v_business.reminder_hours_before)), now()
    )
    ON CONFLICT (appointment_id, reminder_type) DO UPDATE
    SET recipient_email = EXCLUDED.recipient_email,
        customer_name = EXCLUDED.customer_name,
        business_name = EXCLUDED.business_name,
        appointment_start_at = EXCLUDED.appointment_start_at,
        timezone = EXCLUDED.timezone,
        due_at = EXCLUDED.due_at,
        next_attempt_at = now(),
        attempt_count = 0,
        status = 'queued',
        provider_message_id = NULL,
        last_error = NULL,
        sent_at = NULL,
        updated_at = now()
    WHERE public.appointment_email_reminders.status IN ('queued', 'failed', 'cancelled');
  END LOOP;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_queue_reminders_after_customer_email_update ON public.customers;
CREATE TRIGGER trg_queue_reminders_after_customer_email_update
  AFTER INSERT OR UPDATE OF email ON public.customers
  FOR EACH ROW EXECUTE FUNCTION public.queue_reminders_after_customer_email_update();


CREATE OR REPLACE FUNCTION public.sync_business_email_reminders()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_appointment RECORD;
BEGIN
  IF NOT NEW.email_reminders_enabled THEN
    UPDATE public.appointment_email_reminders
    SET status = 'cancelled', updated_at = now()
    WHERE business_id = NEW.id AND status IN ('queued', 'failed', 'sending');
    RETURN NEW;
  END IF;

  FOR v_appointment IN
    SELECT a.id, a.customer_id, a.start_at,
           c.email, c.full_name
    FROM public.appointments a
    JOIN public.customers c ON c.id = a.customer_id AND c.business_id = a.business_id
    WHERE a.business_id = NEW.id
      AND a.status IN ('pending', 'confirmed')
      AND a.start_at > now()
      AND NULLIF(trim(COALESCE(c.email, '')), '') IS NOT NULL
  LOOP
    INSERT INTO public.appointment_email_reminders (
      business_id, appointment_id, recipient_email, customer_name,
      business_name, appointment_start_at, timezone, due_at, next_attempt_at
    ) VALUES (
      NEW.id, v_appointment.id, trim(v_appointment.email), v_appointment.full_name,
      NEW.name, v_appointment.start_at, NEW.timezone,
      GREATEST(now(), v_appointment.start_at - make_interval(hours => NEW.reminder_hours_before)), now()
    )
    ON CONFLICT (appointment_id, reminder_type) DO UPDATE
    SET recipient_email = EXCLUDED.recipient_email,
        customer_name = EXCLUDED.customer_name,
        business_name = EXCLUDED.business_name,
        appointment_start_at = EXCLUDED.appointment_start_at,
        timezone = EXCLUDED.timezone,
        due_at = EXCLUDED.due_at,
        next_attempt_at = now(),
        status = 'queued',
        updated_at = now()
    WHERE public.appointment_email_reminders.status IN ('queued', 'failed', 'cancelled');
  END LOOP;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_business_email_reminders ON public.businesses;
CREATE TRIGGER trg_sync_business_email_reminders
  AFTER UPDATE OF email_reminders_enabled, reminder_hours_before ON public.businesses
  FOR EACH ROW
  WHEN (OLD.email_reminders_enabled IS DISTINCT FROM NEW.email_reminders_enabled
     OR OLD.reminder_hours_before IS DISTINCT FROM NEW.reminder_hours_before)
  EXECUTE FUNCTION public.sync_business_email_reminders();

REVOKE ALL ON FUNCTION public.sync_business_email_reminders() FROM PUBLIC, anon, authenticated;

-- The worker runs with service_role only. Do not expose queue or webhook tables through client APIs.
REVOKE ALL ON FUNCTION public.queue_appointment_email_reminder() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.queue_reminders_after_customer_email_update() FROM PUBLIC, anon, authenticated;
