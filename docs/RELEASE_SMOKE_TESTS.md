# Release smoke-test checklist

Run this checklist against the final Vercel Preview before merging or applying a new production migration. Use a dedicated disposable test salon and customer/staff accounts for write-path tests. **Do not create test bookings in a real salon.**

## Latest Production verification — 7 December 2026

Verified against `https://appointly-beauty.vercel.app` after PR #4, commit `6ace04017e441fc04612488ba36e2fde434166ba`, and migration `0029_enforce_booking_limit_in_appointment_month`:

- [x] Vercel production deployment `dpl_81DrK5bRbP5gv5noSWtxq6qbCDLy` is `READY` on `main`.
- [x] Homepage, login and public booking page loaded successfully.
- [x] Public booking HTML/RSC did not contain `price_minor`, `duration_minutes` or the removed “any specialist” option.
- [x] Azerbaijani/English language switching worked on the public booking page.
- [x] A read-only availability check for 8 December 2026 at 10:00 returned the requested time as available.
- [x] No booking POST was sent; no appointment was created or changed.
- [x] An unauthenticated `/dashboard` visit redirected to `/login`. Owner login succeeded; the dashboard loaded, and GET requests to appointments, staff, services and business-settings APIs returned HTTP 200. No records were edited.
- [x] Supabase is `ACTIVE_HEALTHY`; the migration history includes `0028_remove_temporary_public_booking_anon_access` and version `20261207045153` (`enforce_booking_limit_in_appointment_month`).
- [x] Aggregated Vercel runtime logs for the most recent 30 minutes showed 11 `info` events and no `error`/`fatal` groups.
- [x] `npm test` passed 83/83; typecheck, lint and build passed. Build warning: Next.js `middleware` convention is deprecated in favor of `proxy`.
- [ ] Complete a successful booking, same-key retry, changed-payload rejection, concurrent-overlap check and confirmation flow using a disposable test salon/account.
- [ ] Complete owner/staff write workflows, uploads and cross-business tenant-isolation tests with dedicated test accounts and at least two test businesses.
- [ ] Complete remaining optional-integration and legal/support release gates in `docs/PRODUCTION_READINESS.md`.

## 1. Public booking page

- [x] Open `/book/{slug}` for the active salon and confirm the salon name, services and eligible specialist render.
- [x] Confirm the public page does not serialize service price/duration fields and does not show the removed “any specialist” option.
- [x] Switch between Azerbaijani and English.
- [ ] Confirm booking notice and cancellation policy render when configured.
- [ ] Confirm inactive salons return not-found and paused booking shows a clear paused message without offering a booking form.
- [ ] Confirm a salon with no active services or no eligible staff gives a clear empty state rather than a broken form.

## 2. Exact-minute availability and timezone

- [x] Select a service, future date and time (8 December 2026, 10:00). The live API returned the requested minute as available.
- [ ] Confirm a time during a break, outside working hours, inside the lead-time window, or overlapping an existing pending/confirmed booking is unavailable.
- [ ] Change the selected specialist after a time has loaded. Confirm the old slot is cleared immediately and only availability for the new specialist can be selected.
- [ ] Change service, date and time in succession. Confirm stale slots never remain selectable while a new request is loading.
- [ ] Test a salon timezone near local midnight and on a daylight-saving transition date where applicable. The selected local date/time must not drift because of UTC conversion.
- [ ] Confirm a date before today or beyond the salon's max-advance window returns no slots.

## 3. Booking commit and retry behavior

- [ ] Submit one valid booking in a disposable test salon and confirm exactly one appointment is created.
- [ ] Repeat the same request with the same idempotency key. Confirm the same appointment is returned and no second appointment is created.
- [ ] Reuse the same idempotency key with a changed payload. Confirm the request is rejected as an idempotency-key reuse.
- [ ] Simulate a lost client response after the database commit, then retry with the same key. Confirm no duplicate appointment is created.
- [ ] Attempt two different bookings for the same staff member and overlapping time concurrently. Confirm at most one succeeds.
- [ ] Confirm the confirmation screen shows the correct local date/time and assigned specialist.

## 4. Owner and staff workflows

- [x] Owner can sign in and view the dashboard; appointments, staff, services and business-settings GET APIs returned HTTP 200. This was read-only and did not verify write workflows.
- [ ] Update salon name/details, logo, cover, brand color, booking notice and cancellation policy in a disposable test salon; reload and confirm saved values persist.
- [ ] Change salon working hours, breaks, timezone, slot interval, lead time and max advance days; verify public availability reflects each saved setting.
- [ ] Create, edit, deactivate and reactivate a service. Confirm assigned specialists and public visibility update correctly.
- [ ] Invite a staff member, assign services and working hours, and verify that the staff member sees only their own assigned appointments/conversations.
- [ ] Verify one salon owner cannot read or change another salon's services, staff, appointments, customers, messages or settings.
- [ ] Upload valid logo/cover/staff images; reject oversized, wrong-format, malformed and cross-business asset URLs.

## 5. Messaging, notifications and optional integrations

- [ ] Verify dashboard and staff message inboxes are private, tenant-scoped and do not cache private responses.
- [ ] Confirm a customer cannot access the portal or chat until a verified customer identity flow is deployed. Do not bypass this release gate.
- [ ] Confirm email reminders remain disabled unless delivery credentials and an explicitly configured scheduler are present and a test delivery succeeds.
- [ ] Confirm payment plans cannot be marked paid or upgraded from client-controlled input. Keep live Payriff activation disabled until merchant callbacks are verified.

## 6. Post-deployment security cleanup

- [x] Deploy commit `6ace04017e441fc04612488ba36e2fde434166ba` to Production and verify the current deployment is `READY`.
- [x] Migration 0028 was applied after the server-side booking page was live and the earlier public-page/availability smoke checks passed.
- [x] Verify after migration 0028 that anonymous direct SELECT grants and temporary public policies are absent and `anon` has no USAGE on `extensions`.
- [x] Re-test public page and availability after migration 0028; the server-side booking/availability flow still works.
- [x] Migration 0029 is recorded in Production as version `20261207045153` and enforces monthly booking limits in the appointment's salon-local month.
- [x] Re-run Supabase security/performance/health advisors and inspect aggregated Vercel runtime logs. Current findings are recorded in `docs/PRODUCTION_READINESS.md`.
- [ ] Complete all remaining write-path and isolation checks above using disposable test data before declaring the SaaS fully launch-ready.

## Stop conditions

Do not run `supabase db push` blindly or apply a new production migration without a controlled, reviewed plan. Stop a release if public booking, availability, tenant isolation, duplicate-retry or post-deployment checks fail. Do not use real customer data for test bookings. Record the failed step and fix it on a branch before retrying.
