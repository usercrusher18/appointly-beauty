# Production readiness gate — 6 December 2026

## Current decision

**Do not merge or deploy this branch to Production yet.** Code changes and SQL migrations are prepared in the draft PR, but several live-service prerequisites remain open. This checklist is intentionally conservative: customer booking, contact details and salon schedules must not be exposed or silently fail.

## Critical live Supabase findings

- The connected Production database still grants the `anon` role broad table privileges, including access to `businesses`. The current public-read policy can expose owner and salon data. Migration 0015 revokes anonymous access to private business, customer, appointment, service, staff and schedule tables while retaining read-only access to public subscription plans.
- Migrations 0012–0021 have not been applied. In particular, migration 0018 is required for the shared rate limiter. The updated application fails closed with a temporary-unavailable response if the limiter cannot be reached; it must not be deployed ahead of that migration.
- The migration history contains two `owner_notifications` entries. Reconcile their versions and actual schema effects before applying pending migrations. Do not blindly run `supabase db push`.
- Supabase Auth leaked-password protection is currently disabled. Enable it in the Supabase Auth security settings before accepting real customer accounts.
- The `btree_gist` extension is installed in the `public` schema. Migration 0021 moves it into `extensions`.

## Features that must not be advertised as active yet

- **Customer portal/chat:** unverified portal tokens were revoked. There is not yet a complete verified phone/email OTP issuance and verification flow. Do not re-enable unverified bearer tokens.
- **Email reminders:** no Resend or Cron secrets are currently configured in Vercel, and no scheduled worker is committed. The public booking form does not collect email; salon owners must add a customer's email before that customer can receive reminders.
- **Payments:** billing and payment-ledger foundations exist, but live checkout and verified payment webhooks are not active. Do not show a paid subscription as purchased or paid without verified provider confirmation.

## Required before public launch

1. Reconcile the duplicate migration history and review the SQL for 0012–0021.
2. Apply the migrations to a staging project first; verify RLS, anonymous access, booking conflicts, plan limits, onboarding and rollback behavior.
3. Apply the reviewed migrations to Production in order, then re-run Supabase security and performance advisors.
4. Enable leaked-password protection and confirm Auth redirect URLs include the production `/reset-password` path.
5. Configure and test the email provider and a scheduler before enabling reminders.
6. Complete a verified OTP flow before enabling customer portal access or chat.
7. Publish accurate Privacy Policy, Terms, cancellation/refund information and a real support contact. These require the legal business identity, contact details and retention practices; do not invent them.
8. Run a Vercel Preview smoke test for public booking, owner dashboard, staff portal, upload, cancellation/rescheduling and customer data isolation.
9. Only then approve and merge the PR, followed by a monitored Production deployment.

## Deployment status

At the time of this review, no Production deployment or live database migration was performed by this audit. Vercel's deployment API reported the daily deployment quota had been reached, so a fresh Preview could not be created. CI results must be green on the final PR head before approval.
