-- 0013_revoke_unverified_customer_portal_tokens.sql
-- Fail closed until customer identity ownership verification is implemented.
-- Existing portal capabilities were issued after phone-only matching and cannot
-- be trusted as proof that the bearer owns the phone number on the customer row.

ALTER TABLE public.customer_portal_tokens
  ADD COLUMN IF NOT EXISTS verified_at BOOLEAN NOT NULL DEFAULT false;

UPDATE public.customer_portal_tokens
SET revoked_at = COALESCE(revoked_at, now())
WHERE revoked_at IS NULL;
