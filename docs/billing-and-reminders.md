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
- `EMAIL_REMINDERS_SCHEDULER_ENABLED=true`: set this only after an external scheduler is configured to call the worker at the required frequency and a test run succeeds. The application refuses to enable reminders without this explicit confirmation.

The repository does not currently contain a scheduled Cron job. Configure a scheduler that can call `GET /api/cron/email-reminders` at the required frequency with:
`Authorization: Bearer <CRON_SECRET>`

Do not enable or advertise reminders until the sender domain, secrets, schedule and a test delivery have all been verified. The worker processes a bounded batch, claims jobs atomically, uses Resend idempotency keys, retries transient failures, and recovers stale jobs. Do not expose these secrets to the browser.

## Billing foundation

The dashboard shows each salon's current plan and monthly usage. Migration 0012 adds a server-owned payment ledger and idempotent webhook-event storage. It does not mark a plan paid or upgrade a subscription from client input.

Live Payriff checkout/webhook activation is intentionally not enabled yet. The merchant API contract, callback authentication and settlement/reconciliation behavior must be verified against the actual merchant integration credentials before handling payments. Appointly must never collect or store raw card details. Any merchant agreement or payment account must be held and approved by an eligible adult/legal business representative; do not bypass provider eligibility or identity checks.

## Database migrations

Migrations through `0029_enforce_booking_limit_in_appointment_month.sql` are applied and recorded in the connected Production Supabase project. The remote history includes migration 0028 and version `20261207045153` for the appointment-month quota migration.

Migration `0028_remove_temporary_public_booking_anon_access.sql` removed the temporary anonymous column grants and policies after the server-side booking page was deployed and the public page/availability checks passed. Migration `0029_enforce_booking_limit_in_appointment_month.sql` enforces the monthly booking quota using the appointment's salon-local month.

The remote migration history still contains duplicate legacy `owner_notifications` entries and timestamp versions that do not match the repository's four-digit filenames. The remote migration records are authoritative for what has been applied. **Do not run `supabase db push` until that history has been reconciled in a controlled, reviewed change.**
