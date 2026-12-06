-- 0017_harden_email_reminder_lifecycle.sql
-- Cancel queued reminders when a customer's email is removed. When reminder
-- settings are re-enabled, reset retry state so exhausted jobs can run again.

DO $migration$
DECLARE
  v_definition TEXT;
  v_patched_definition TEXT;
BEGIN
  v_definition := pg_get_functiondef(
    'public.queue_reminders_after_customer_email_update()'::regprocedure
  );
  v_patched_definition := replace(
    v_definition,
    $old$IF NULLIF(trim(COALESCE(NEW.email, '')), '') IS NULL THEN
    RETURN NEW;
  END IF;$old$,
    $new$IF NULLIF(trim(COALESCE(NEW.email, '')), '') IS NULL THEN
    UPDATE public.appointment_email_reminders
    SET status = 'cancelled', updated_at = now()
    WHERE appointment_id IN (
      SELECT a.id FROM public.appointments a
      WHERE a.customer_id = NEW.id AND a.business_id = NEW.business_id
    )
      AND status IN ('queued', 'failed', 'sending');
    RETURN NEW;
  END IF;$new$
  );
  IF v_patched_definition = v_definition THEN
    RAISE EXCEPTION 'CUSTOMER_EMAIL_REMINDER_PATCH_FAILED';
  END IF;
  EXECUTE v_patched_definition;

  v_definition := pg_get_functiondef(
    'public.sync_business_email_reminders()'::regprocedure
  );
  v_patched_definition := replace(
    v_definition,
    $old$due_at = EXCLUDED.due_at,
        next_attempt_at = now(),
        status = 'queued',
        updated_at = now()$old$,
    $new$due_at = EXCLUDED.due_at,
        next_attempt_at = now(),
        attempt_count = 0,
        status = 'queued',
        provider_message_id = NULL,
        last_error = NULL,
        sent_at = NULL,
        updated_at = now()$new$
  );
  IF v_patched_definition = v_definition THEN
    RAISE EXCEPTION 'CUSTOMER_EMAIL_REMINDER_PATCH_FAILED';
  END IF;
  EXECUTE v_patched_definition;
END;
$migration$;
