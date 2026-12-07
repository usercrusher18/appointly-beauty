# Production readiness — 6 December 2026

## Current status

**Database hardening migrations 0012–0027 are applied to the connected Production Supabase project and verified. The application branch is not yet deployed. Do not run `supabase db push` until migration history is standardized.**

The Production Vercel deployment is still on the previous `main` commit `b6b77442e52d5635e257403426984b15844f2a49`. A small compatibility hotfix is committed on `main` at `a63cc18b37d06b6d4f45159438715b40a4570093`, but it has not been deployed. A read-only smoke test of the existing public booking page returned HTTP 200, and the availability endpoint returned HTTP 200 with slots for 7 December 2026. No real booking was created during testing. The Vercel deployment API rejected a new deployment because the team exceeded its 100-deployments-per-day quota; the response requires waiting 24 hours or resolving the plan limit. No Vercel CLI is installed in the available runtime, so the CLI fallback is unavailable.

## Verified Production database changes

- Migration 0012 created the billing ledger, webhook-event table, reminder queue, business reminder settings and queue triggers.
- Migration 0013 marked old customer portal tokens unverified and revoked every existing unrevoked token.
- Migration 0014 protected an existing customer's name from being overwritten by an unauthenticated public booking.
- Migration 0015 removed broad anonymous table access and public-read policies from salon internals.
- Migration 0016 added the minute-precision appointment constraint. Preflight found 0 violations across 5 existing appointments.
- Migration 0017 hardened reminder cancellation and retry-reset behavior. It now replaces functions directly rather than patching PostgreSQL's formatted function source.
- Migration 0018 installed the shared atomic rate limiter. A smoke test called the RPC and removed its temporary test bucket.
- Migration 0019 added database-level monthly booking and staff-plan limits.
- Migration 0020 added atomic business onboarding.
- Migration 0021 moved `btree_gist` to the `extensions` schema.
- Migration 0022 optimized 14 owner RLS predicates.
- Migration 0023 added database-level idempotency for public booking retries.
- Migration 0024 is a **temporary compatibility bridge** for the currently deployed older booking page. It grants only selected public columns, not table-wide SELECT access.
- Migration 0025 moved the active-business predicate behind a restricted helper.
- Migration 0026 scoped 14 owner-only RLS policies to `authenticated`, not `PUBLIC`.
- Migration 0027 moved the SECURITY DEFINER helper out of the exposed `public` API schema.

Post-migration checks confirmed:
- Anonymous users do not have table-wide SELECT on `businesses`, `customers`, `appointments`, or rate-limit storage.
- Anonymous users cannot read `businesses.email` or `businesses.owner_id`.
- Owner-only RLS policies are scoped to `authenticated`.
- The idempotent booking RPC, distributed rate-limit RPC, onboarding RPC and minute-precision constraint exist.
- `btree_gist` is in `extensions`.
- Supabase Performance Advisor no longer reports the earlier 14 RLS-initplan warnings or multiple permissive policy warnings.

## Migration history caveat

The remote migration history contains 25 records after these applications (9 original records plus 16 newly applied migrations 0012–0027). The original history still contains two entries named `owner_notifications`. The remote versions are timestamped, while repository migration files use four-digit prefixes. The SQL is now applied and recorded by Supabase, but this naming/history mismatch still needs a controlled standardization before anyone uses the Supabase CLI to push local migrations. Never run `supabase db push` blindly.

## Temporary compatibility cleanup

The deployed old booking page still reads public booking data directly, so migration 0024 temporarily allows only the exact public columns it needs. The new branch reads public booking data through a server-only service-role client and passes only service IDs/names to the browser. The current old deployed page still serializes service duration and price in its HTML/RSC payload even though the intended new UI does not display them. Migration `0028_remove_temporary_public_booking_anon_access.sql` has been added and covered by a regression test, but **it has not been applied**. Apply it only after the new application deployment is READY and the public booking and availability smoke tests pass. It revokes the 0024 column grants, removes the temporary public-read policies, revokes direct SELECT on `public_staff_profiles` from anon and authenticated, removes anon access to the `extensions` schema, and drops the helper function. Do not apply it before the new page is live.

## Remaining launch prerequisites

- **Vercel deployment:** the latest deployment attempt was rejected with HTTP 402 because the team exceeded its deployment quota. Current PR code is not live; no Preview smoke test has been completed. Do not assume the quota has reset until a new deployment is accepted.
- **Supabase Auth leaked-password protection:** disabled. Supabase's current documentation says this feature requires Pro or higher; the connected Supabase organization is on the Free plan. This cannot be enabled through the available connector, and no plan upgrade was made.
- **Email reminders:** Vercel currently has no `RESEND_API_KEY`, `RESEND_FROM_EMAIL`, or `CRON_SECRET`, and no scheduled worker is configured. The app requires all three secrets plus `EMAIL_REMINDERS_SCHEDULER_ENABLED=true` before an owner can enable reminders.
- **Payments:** no Payriff credentials or verified webhook deployment are configured. Do not represent paid plans as purchased until provider verification is active.
- **Customer portal/chat:** old unverified tokens have been revoked. Do not re-enable customer portal access until verified phone/email ownership checks are implemented.
- **Legal/support content:** publish accurate privacy, terms, cancellation/refund and support details for the actual business operator before public launch.

## Release gate

Run the full checklist in [`docs/RELEASE_SMOKE_TESTS.md`](./RELEASE_SMOKE_TESTS.md) against Preview and again against Production with dedicated test data.

1. Wait for the Vercel deployment quota to reset or have the team owner resolve the quota.
2. Deploy a Preview for the final PR head and test public booking, exact-minute availability, retry idempotency, owner dashboard, staff portal, uploads and tenant isolation.
3. Deploy the merged code to Production and verify the public booking page before removing the compatibility bridge.
4. Apply the already-created migration `0028_remove_temporary_public_booking_anon_access.sql` to remove migration 0024's temporary public column grants and read policies.
5. Re-run Supabase advisors and confirm no new warnings beyond the Free-plan leaked-password setting.
6. Configure and test Resend/Cron and Payriff separately before enabling those product features.
