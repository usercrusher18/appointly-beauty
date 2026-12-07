-- 0007_link_staff_accounts_to_chat.sql
-- Optional staff authentication identity for direct customer conversations.
ALTER TABLE public.staff
  ADD COLUMN IF NOT EXISTS auth_user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL;
CREATE UNIQUE INDEX IF NOT EXISTS staff_auth_user_id_unique
  ON public.staff(auth_user_id) WHERE auth_user_id IS NOT NULL;

ALTER TABLE public.customer_messages
  DROP CONSTRAINT IF EXISTS customer_messages_sender_role_check;
ALTER TABLE public.customer_messages
  ADD CONSTRAINT customer_messages_sender_role_check
  CHECK (sender_role IN ('customer', 'business', 'staff'));
