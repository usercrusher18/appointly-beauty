-- 0011_owner_notifications.sql
-- In-app owner notifications for new public bookings and incoming customer messages.

CREATE TABLE IF NOT EXISTS public.business_notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  recipient_user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  notification_type TEXT NOT NULL CHECK (notification_type IN ('booking_created', 'customer_message')),
  title TEXT NOT NULL CHECK (char_length(title) BETWEEN 1 AND 120),
  body TEXT NOT NULL CHECK (char_length(body) BETWEEN 1 AND 300),
  reference_id UUID,
  read_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS business_notifications_recipient_created_idx
  ON public.business_notifications(recipient_user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS business_notifications_unread_idx
  ON public.business_notifications(recipient_user_id, created_at DESC)
  WHERE read_at IS NULL;

ALTER TABLE public.business_notifications ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.business_notifications FROM anon, authenticated;
GRANT SELECT, UPDATE, DELETE ON public.business_notifications TO authenticated;
GRANT ALL ON public.business_notifications TO service_role;

DROP POLICY IF EXISTS business_notifications_owner_select ON public.business_notifications;
CREATE POLICY business_notifications_owner_select
ON public.business_notifications FOR SELECT
TO authenticated
USING (
  recipient_user_id = (SELECT auth.uid())
  AND EXISTS (
    SELECT 1 FROM public.businesses b
    WHERE b.id = business_notifications.business_id
      AND b.owner_id = (SELECT auth.uid())
  )
);

DROP POLICY IF EXISTS business_notifications_owner_update ON public.business_notifications;
CREATE POLICY business_notifications_owner_update
ON public.business_notifications FOR UPDATE
TO authenticated
USING (
  recipient_user_id = (SELECT auth.uid())
  AND EXISTS (
    SELECT 1 FROM public.businesses b
    WHERE b.id = business_notifications.business_id
      AND b.owner_id = (SELECT auth.uid())
  )
)
WITH CHECK (
  recipient_user_id = (SELECT auth.uid())
  AND EXISTS (
    SELECT 1 FROM public.businesses b
    WHERE b.id = business_notifications.business_id
      AND b.owner_id = (SELECT auth.uid())
  )
);

DROP POLICY IF EXISTS business_notifications_owner_delete ON public.business_notifications;
CREATE POLICY business_notifications_owner_delete
ON public.business_notifications FOR DELETE
TO authenticated
USING (
  recipient_user_id = (SELECT auth.uid())
  AND EXISTS (
    SELECT 1 FROM public.businesses b
    WHERE b.id = business_notifications.business_id
      AND b.owner_id = (SELECT auth.uid())
  )
);

CREATE OR REPLACE FUNCTION public.notify_owner_of_public_booking()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_owner_id UUID;
  v_service_name TEXT;
BEGIN
  IF NEW.source <> 'public_booking' THEN
    RETURN NEW;
  END IF;

  SELECT b.owner_id INTO v_owner_id
  FROM public.businesses b
  WHERE b.id = NEW.business_id;

  SELECT s.name INTO v_service_name
  FROM public.services s
  WHERE s.id = NEW.service_id AND s.business_id = NEW.business_id;

  IF v_owner_id IS NOT NULL THEN
    INSERT INTO public.business_notifications (
      business_id, recipient_user_id, notification_type, title, body, reference_id
    )
    VALUES (
      NEW.business_id,
      v_owner_id,
      'booking_created',
      'Yeni rezervasiya',
      COALESCE(v_service_name, 'Yeni xidmət') || ' üçün rezervasiya yaradıldı.',
      NEW.id
    );
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_notify_owner_of_public_booking ON public.appointments;
CREATE TRIGGER trg_notify_owner_of_public_booking
AFTER INSERT ON public.appointments
FOR EACH ROW
EXECUTE FUNCTION public.notify_owner_of_public_booking();

CREATE OR REPLACE FUNCTION public.notify_owner_of_customer_message()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_business_id UUID;
  v_owner_id UUID;
BEGIN
  IF NEW.sender_role <> 'customer' THEN
    RETURN NEW;
  END IF;

  SELECT c.business_id, b.owner_id
  INTO v_business_id, v_owner_id
  FROM public.customer_conversations c
  JOIN public.businesses b ON b.id = c.business_id
  WHERE c.id = NEW.conversation_id;

  IF v_owner_id IS NOT NULL THEN
    INSERT INTO public.business_notifications (
      business_id, recipient_user_id, notification_type, title, body, reference_id
    )
    VALUES (
      v_business_id,
      v_owner_id,
      'customer_message',
      'Yeni müştəri mesajı',
      'Müştəridən yeni mesaj daxil oldu.',
      NEW.conversation_id
    );
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_notify_owner_of_customer_message ON public.customer_messages;
CREATE TRIGGER trg_notify_owner_of_customer_message
AFTER INSERT ON public.customer_messages
FOR EACH ROW
EXECUTE FUNCTION public.notify_owner_of_customer_message();
