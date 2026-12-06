-- 0005_customer_portal_and_private_messaging.sql
-- Capability-token customer access; private messaging mediated by server routes.
CREATE TABLE IF NOT EXISTS public.customer_portal_tokens (
  token_hash TEXT PRIMARY KEY,
  business_id UUID NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  customer_id UUID NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  FOREIGN KEY (customer_id, business_id)
    REFERENCES public.customers(id, business_id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS customer_portal_tokens_customer_idx
  ON public.customer_portal_tokens(business_id, customer_id, expires_at)
  WHERE revoked_at IS NULL;

CREATE TABLE IF NOT EXISTS public.customer_conversations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID NOT NULL REFERENCES public.businesses(id) ON DELETE CASCADE,
  customer_id UUID NOT NULL,
  assigned_staff_id UUID,
  last_message_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (business_id, customer_id),
  FOREIGN KEY (customer_id, business_id)
    REFERENCES public.customers(id, business_id) ON DELETE CASCADE,
  FOREIGN KEY (assigned_staff_id, business_id)
    REFERENCES public.staff(id, business_id) ON DELETE SET NULL (assigned_staff_id)
);
CREATE INDEX IF NOT EXISTS customer_conversations_business_last_message_idx
  ON public.customer_conversations(business_id, last_message_at DESC);

CREATE TABLE IF NOT EXISTS public.customer_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id UUID NOT NULL REFERENCES public.customer_conversations(id) ON DELETE CASCADE,
  sender_role TEXT NOT NULL CHECK (sender_role IN ('customer', 'business')),
  sender_user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  body TEXT NOT NULL CHECK (char_length(body) BETWEEN 1 AND 2000),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  read_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS customer_messages_conversation_created_idx
  ON public.customer_messages(conversation_id, created_at);

ALTER TABLE public.customer_portal_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customer_conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customer_messages ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.customer_portal_tokens FROM anon, authenticated;
REVOKE ALL ON public.customer_conversations FROM anon, authenticated;
REVOKE ALL ON public.customer_messages FROM anon, authenticated;
GRANT ALL ON public.customer_portal_tokens TO service_role;
GRANT ALL ON public.customer_conversations TO service_role;
GRANT ALL ON public.customer_messages TO service_role;

-- Final least-privilege public staff profile state.
ALTER VIEW public.public_staff_profiles
  SET (security_invoker = true, security_barrier = true);
REVOKE SELECT ON public.staff FROM anon, authenticated;
GRANT SELECT (id, business_id, display_name, bio, avatar_url, display_order, is_active)
  ON public.staff TO anon, authenticated;
GRANT SELECT ON public.public_staff_profiles TO anon, authenticated;
-- Authenticated dashboard owners are constrained by the staff_owner_all RLS policy.
GRANT SELECT ON public.staff TO authenticated;
