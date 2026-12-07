# Release smoke-test checklist

Run this checklist against the final Vercel Preview before merging or applying migration 0028. Use a dedicated test salon and disposable customer/staff accounts. Do not create test bookings in a real salon.

## Production verification record — 7 December 2026

Verified against `https://appointly-beauty.vercel.app` after commit `00b21c5be8daa0dd463a009b5c04ca52cb1b91f1` and migration 0028:

- [x] Active test salon public booking page returns HTTP 200.
- [x] Home and signup pages return HTTP 200.
- [x] Service price/duration fields are absent from the public booking HTML/RSC payload.
- [x] Removed “any specialist” option is absent from the rendered page.
- [x] Exact-minute availability request for 14:22 returns the requested minute.
- [x] API rejects a staff ID not assigned to the selected service (HTTP 409).
- [x] Migration 0028 applied; anonymous SELECT grants, temporary public policies, helper function and anon `extensions` schema usage are absent.
- [x] Availability still works after migration 0028.
- [ ] Create and retry a real test booking using a dedicated disposable salon/account; no real booking was created against the current production salon.
- [ ] Complete owner/staff authentication, uploads, tenant-isolation and full browser interaction checks with disposable accounts.
- [ ] Complete the remaining optional integration and legal/support release gates in `docs/PRODUCTION_READINESS.md`.

## 1. Public booking page

- [ ] Open `/book/{slug}` for an active salon.
- [ ] Confirm the salon name, logo/cover, booking notice and cancellation policy render correctly.
- [ ] Confirm the public page does not display or serialize service prices or service durations in browser-visible page data.
- [ ] Confirm inactive salons return not-found and paused booking shows the paused message without offering a booking form.
- [ ] Confirm a salon with no active services or no eligible staff gives a clear empty state rather than a broken form.

## 2. Exact-minute availability and timezone

- [ ] Select a service, date and a time such as 14:22. Confirm the API returns only that exact minute when the full service duration fits the staff schedule.
- [ ] Confirm a time during a break, outside working hours, inside the lead-time window, or overlapping an existing pending/confirmed booking is unavailable.
- [ ] Change the selected specialist after a time has loaded. Confirm the old slot is cleared immediately and only availability for the new specialist can be selected.
- [ ] Change the service, date and time in succession. Confirm stale slots never remain selectable while a new request is loading.
- [ ] Test a salon timezone near local midnight and on a daylight-saving transition date where applicable. The selected local date/time must not drift because of UTC conversion.
- [ ] Confirm a date before today or beyond the salon's max-advance window returns no slots.

## 3. Booking commit and retry behavior

- [ ] Submit one valid booking and confirm exactly one appointment is created.
- [ ] Repeat the same request with the same idempotency key. Confirm the same appointment is returned and no second appointment is created.
- [ ] Reuse the same idempotency key with a changed payload. Confirm the request is rejected as an idempotency-key reuse.
- [ ] Simulate a lost client response after the database commit, then retry with the same key. Confirm no duplicate appointment is created.
- [ ] Attempt two different bookings for the same staff member and overlapping time concurrently. Confirm at most one succeeds.
- [ ] Confirm the confirmation screen shows the correct local date/time and assigned specialist.

## 4. Owner and staff workflows

- [ ] Update salon name/details, logo, cover, brand color, booking notice and cancellation policy; reload and confirm saved values persist.
- [ ] Change salon working hours, breaks, timezone, slot interval, lead time and max advance days; verify public availability reflects each saved setting.
- [ ] Create, edit, deactivate and reactivate a service. Confirm its assigned specialists and public visibility update correctly.
- [ ] Invite a staff member, assign services and working hours, and verify the staff member sees only their own assigned appointments/conversations.
- [ ] Verify one salon owner cannot read or change another salon's services, staff, appointments, customers, messages or settings.
- [ ] Upload valid logo/cover/staff images; reject oversized, wrong-format, malformed and cross-business asset URLs.

## 5. Messaging, notifications and optional integrations

- [ ] Verify dashboard and staff message inboxes are private, tenant-scoped and do not cache private responses.
- [ ] Confirm a customer cannot access the portal or chat until a verified customer identity flow is deployed. Do not bypass this release gate.
- [ ] Confirm email reminders remain disabled unless Resend credentials, CRON_SECRET and an explicitly configured scheduler are present and tested.
- [ ] Confirm payment plans cannot be marked paid or upgraded from client-controlled input. Keep live Payriff activation disabled until merchant callbacks are verified.

## 6. Post-deployment security cleanup

- [ ] Deploy the final branch to Production and verify the new server-side booking page is live.
- [ ] Repeat sections 1–3 against Production using only a dedicated test salon and safe test data.
- [ ] Only after those checks pass, apply `0028_remove_temporary_public_booking_anon_access.sql`.
- [ ] Verify anonymous and authenticated roles no longer have direct SELECT on `public_staff_profiles`, the temporary anonymous policies are gone, and anon no longer has USAGE on `extensions`.
- [ ] Re-test public booking and availability after migration 0028. The server-side service-role flow must continue to work.
- [ ] Re-run Supabase security/performance advisors and inspect Vercel runtime logs.

## Stop conditions

Stop the release and do not apply migration 0028 if any public booking, availability, tenant-isolation, duplicate-retry or post-deployment check fails. Do not use real customer data for test bookings. Record the failed step and fix it on the branch before retrying.
