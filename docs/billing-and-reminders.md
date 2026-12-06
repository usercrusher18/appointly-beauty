# Billing and email reminders setup

## Customer email reminders

The public booking form currently asks for the customer's name and phone number; it does **not** collect an email address. Email reminders can only be queued for customers whose email address has been entered by the salon owner in the dashboard.

The reminder queue is created by Supabase when:
- A salon owner enables email reminders in Dashboard → Appearance & Booking.
- A future appointment is created or rescheduled.
- A customer email address is present.

Configure these server-side environment variables in Vercel (never use a `NEXT_PUBLIC_` prefix):
- `CRON_SECRET`: a long random secret used to authenticate the worker.
- `RESEND_API_KEY`: API key from the Resend account.
- `RESEND_FROM_EMAIL`: sender address on a verified Resend domain.

The repository does not currently contain a scheduled Cron job. Configure a scheduler that can call `GET /api/cron/email-reminders` at the required frequency with:
`Authorization: Bearer <CRON_SECRET>`

Do not enable or advertise reminders until the sender domain, secrets, schedule and a test delivery have all been verified. The worker processes a bounded batch, claims jobs atomically, uses Resend idempotency keys, retries transient failures, and recovers stale jobs. Do not expose these secrets to the browser.

## Billing foundation

The dashboard shows each salon's current plan and monthly usage. Migration 0012 adds a server-owned payment ledger and idempotent webhook-event storage. It does not mark a plan paid or upgrade a subscription from client input.

Live Payriff checkout/webhook activation is intentionally not enabled yet. The merchant API contract, callback authentication and settlement/reconciliation behavior must be verified against the actual merchant integration credentials before handling payments. Appointly must never collect or store raw card details. Any merchant agreement or payment account must be held and approved by an eligible adult/legal business representative; do not bypass provider eligibility or identity checks.

## Database migrations

The production Supabase project has not yet received migrations 0012–0021. They must be reviewed and applied in order after reconciling the existing migration history. In particular:
- 0015 removes anonymous access to private salon, service and schedule tables.
- 0018 installs the shared rate limiter required by public booking, messaging and upload endpoints.
- 0019 enforces monthly appointment and active-staff plan limits at the database boundary.
- 0020 makes salon onboarding atomic.
- 0021 moves `btree_gist` out of the exposed `public` schema.

Do not run a blind `db push`: the live migration history contains duplicate `owner_notifications` entries that must be reconciled first.
