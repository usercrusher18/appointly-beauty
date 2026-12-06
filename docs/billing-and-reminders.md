# Billing and email reminders setup

## Customer email reminders

The reminder queue is created by Supabase when:
- A salon owner enables email reminders in Dashboard → Appearance & Booking.
- A future appointment is created or rescheduled.
- A customer email address is present.

The public booking form now accepts an optional email address. Customers can leave it blank; booking still works.

Configure these server-side environment variables in Vercel (never use a `NEXT_PUBLIC_` prefix):
- `CRON_SECRET`: a long random secret used to authenticate the worker.
- `RESEND_API_KEY`: API key from the Resend account.
- `RESEND_FROM_EMAIL`: sender address on a verified Resend domain.

Call `GET /api/cron/email-reminders` from a scheduler every 5 minutes with:
`Authorization: Bearer <CRON_SECRET>`

The endpoint processes a bounded batch, claims jobs atomically, uses Resend idempotency keys, retries transient failures, and recovers stale jobs. It returns 503 until the email provider is configured. Do not expose these secrets to the browser.

Before enabling reminders for real customers, verify the sender domain and run a test with an address you control.

## Billing foundation

The dashboard now shows each salon's current plan and monthly usage. Migration 0012 adds a server-owned payment ledger and idempotent webhook-event storage. It does not mark a plan paid or upgrade a subscription from client input.

Live Payriff checkout/webhook activation is intentionally not enabled yet. The merchant API contract, callback authentication and settlement/reconciliation behavior must be verified against the actual merchant integration credentials before handling payments. Appointly must never collect or store raw card details. Any merchant agreement or payment account must be held and approved by an eligible adult/legal business representative; do not bypass provider eligibility or identity checks.

## Database migration

Apply `supabase/migrations/0012_billing_and_email_reminders.sql` only after reviewing PR #2 and confirming the connected Supabase migration history. This migration has not been applied to the live Supabase project by this change.
