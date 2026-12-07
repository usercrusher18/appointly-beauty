-- 0006_customer_conversation_staff_fk_cleanup.sql
-- Ensure deleting a staff member only clears the assignment column.
ALTER TABLE public.customer_conversations
  DROP CONSTRAINT IF EXISTS customer_conversations_assigned_staff_id_business_id_fkey;
ALTER TABLE public.customer_conversations
  ADD CONSTRAINT customer_conversations_assigned_staff_id_business_id_fkey
  FOREIGN KEY (assigned_staff_id, business_id)
  REFERENCES public.staff(id, business_id)
  ON DELETE SET NULL (assigned_staff_id);
