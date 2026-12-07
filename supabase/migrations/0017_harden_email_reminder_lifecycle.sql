-- 0017_harden_email_reminder_lifecycle.sql
-- Cancel queued reminders when a customer's email is removed. When reminder
-- settings are re-enabled, reset retry state so exhausted jobs can run again.
-- Replace functions directly instead of editing generated function-definition text: this
-- remains stable across PostgreSQL formatting/version differences.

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
    UPDATE public.appointment_email_reminders
    SET status = 'cancelled', updated_at = now()
    WHERE appointment_id IN (
      SELECT a.id
      FROM public.appointments a
      WHERE a.customer_id = NEW.id
        AND a.business_id = NEW.business_id
    )
      AND status IN ('queued', 'failed', 'sending');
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
    WHERE business_id = NEW.id
      AND status IN ('queued', 'failed', 'sending');
    RETURN NEW;
  END IF;

  FOR v_appointment IN
    SELECT a.id, a.start_at, c.email, c.full_name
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
