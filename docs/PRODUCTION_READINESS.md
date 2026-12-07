# Production readiness — 7 December 2026

## Current deployment

**The merged application is deployed to Vercel Production.** PR #4 was squash-merged; Production is running commit `6ace04017e441fc04612488ba36e2fde434166ba` (`fix: address booking and tenant asset audit findings`). Vercel deployment `dpl_81DrK5bRbP5gv5noSWtxq6qbCDLy` is `READY` on `main`.

Production URLs:
- App: https://appointly-beauty.vercel.app
- Public booking page: https://appointly-beauty.vercel.app/book/nergiz-beauty-salon

### Latest verification — 7 December 2026

- The Production homepage, login page and public booking page loaded successfully. An unauthenticated request to `/dashboard` redirected to `/login`.
- Owner login succeeded. The dashboard loaded; read-only GET requests to the appointments, staff, services and business-settings APIs returned HTTP 200. No dashboard record was edited.
- A future availability request for 8 December 2026 at 10:00 returned the slot as available. No booking POST was sent and no appointment was created.
- The latest Vercel production deployment is `READY`. Aggregated runtime logs for the most recent 30 minutes showed 11 `info` events and no `error`/`fatal` groups.
- Production Supabase is `ACTIVE_HEALTHY`; its migration history includes version `20261207045153` (`enforce_booking_limit_in_appointment_month`).
- On the merged source tree, `npm test` passed 83/83 tests; `npm run typecheck`, `npm run lint` and `npm run build` also passed. The build retains the existing Next.js `middleware` → `proxy` deprecation warning.

No live booking transaction was created because the available salon is Production data rather than a confirmed disposable QA tenant.

## Database hardening and migration status

Migrations through `0029_enforce_booking_limit_in_appointment_month.sql` are present in the repository and the connected Production migration history. Migration `0028_remove_temporary_public_booking_anon_access.sql` is applied; migration `0029` is recorded remotely as `20261207045153`.

Post-0028 verification previously confirmed that anonymous users have no SELECT privilege on `businesses`, `services`, `staff`, `staff_services` or `public_staff_profiles`; the temporary public-read policies and helper are absent; and `anon` has no USAGE on `extensions`.

The remote migration history still contains duplicate legacy `owner_notifications` names and timestamp versions that differ from the repository's four-digit filenames. **Do not run `supabase db push` until the migration history has been reconciled in a controlled, reviewed change.**

Supabase advisors currently report:
- **Warning:** leaked-password protection is disabled. The connected Free plan does not expose this control; reassess if the project plan changes.
- **Info:** seven RLS-enabled internal tables have no client-facing policies. Their migrations revoke access from `PUBLIC`/`anon`/`authenticated` and grant it to `service_role`; this is intentional least-privilege behavior, not a reason to add public policies.
- **Info:** 17 foreign-key indexes are flagged as unindexed and nine indexes as unused. These are workload-dependent performance recommendations; no production DDL was applied during this audit.

## Verified application behavior

- Public booking data is fetched server-side; the public client receives service IDs/names rather than price/duration.
- Service-specific staff assignment is enforced in the UI and again by the availability API.
- Exact-minute availability (including minute-level times) is supported; the current live smoke request returned the requested 10:00 slot.
- Wrong service/staff combinations are rejected by the API, as verified in earlier release tests.
- The public booking page supports Azerbaijani and English; the language toggle worked during this audit.
- PR #4 fixes the `Book another` stale-time/slot state, validates salon ownership of branding assets, and enforces the monthly quota using the appointment's salon-local month.
- Owner dashboard read-only access and core dashboard API GETs passed. No staff account, second disposable tenant, upload write, cross-tenant mutation or live booking transaction was exercised in this audit.
- The existing test suite covers booking validation, idempotency-related logic, availability, timezone handling, API hardening, migration invariants, i18n and currency formatting. It is not a substitute for a full Production transaction E2E.

## Remaining launch blockers / optional integrations

- **Real customer booking E2E:** test successful booking, same-key retry, changed-payload idempotency rejection, overlapping concurrent booking and confirmation using a disposable salon/account. Do not use real salon/customer records for destructive tests.
- **Owner/staff E2E and tenant isolation:** use dedicated owner/staff test accounts and at least two test businesses to verify settings, service assignments, working hours, uploads, staff-only views and cross-business isolation. The owner read-only smoke above is partial coverage only.
- **Customer portal/chat:** remains intentionally unavailable until verified customer identity/phone or email ownership is implemented. Do not re-enable old unverified tokens.
- **Email reminders:** not configured. Production lacks `RESEND_API_KEY`, `RESEND_FROM_EMAIL`, `CRON_SECRET` and a verified scheduler. Keep reminders disabled until all are configured and tested.
- **Payments:** no Payriff merchant credentials or verified webhook deployment. Keep paid-plan activation disabled until payment initiation, signature verification, replay protection and reconciliation are tested end-to-end.
- **Legal/support:** publish accurate Privacy Policy, Terms, cancellation/refund policy and support contact for the actual product operator before accepting external customers. Do not invent legal identity or contact details.
- **Supabase Auth leaked-password protection:** warning remains because the current Free plan does not expose this control.
- **Custom domain:** not purchased or connected yet. The current `vercel.app` domain remains canonical until a domain is selected and configured. After purchase, add it to the Vercel project, configure DNS, verify TLS, then update Supabase Auth Site URL/redirect allow-list and any app URL environment variables before public marketing.

## Release decision

The core app is deployed and the public page, availability, owner login and read-only dashboard APIs have passed a limited Production smoke test. **Do not describe the whole SaaS as fully launch-ready yet.** The real booking transaction, full owner/staff workflows, tenant isolation, customer messaging, optional integrations and legal/support content still require completion.

Never run `supabase db push` blindly. Do not enable payments, reminders or customer portal/chat until their respective release gates are complete.
