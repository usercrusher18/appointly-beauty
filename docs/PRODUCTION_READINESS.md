# Production readiness — 7 December 2026

## Current deployment

**The merged application is deployed to Vercel Production.** PR #2 was squash-merged; production is running commit `00b21c5be8daa0dd463a009b5c04ca52cb1b91f1`. Deployment `dpl_6vTJhGeeR4yesHJrjPqpFGZsdzBx` reached `READY`.

Production URLs:
- App: https://appointly-beauty.vercel.app
- Public test salon booking page: https://appointly-beauty.vercel.app/book/nergiz-beauty-salon

The merged commit's GitHub CI run completed successfully. Production smoke checks returned HTTP 200 for the home page, signup page and public booking page. The availability API returned HTTP 200 for a valid service and HTTP 409 when asked for a staff member not assigned to that service. An exact-minute request for 14:22 returned 14:22 in the result. The booking HTML/RSC payload was checked and does not contain service `price_minor` or `duration_minutes`, and it does not render the removed “any specialist” option. No real booking was submitted because the available salon record is production data.

## Database hardening and migration status

Migrations 0012–0028 are recorded on the connected Production Supabase project. Migration 0028 was applied only after the server-side booking page was live and the public page/availability smoke checks passed.

Post-0028 SQL verification confirmed:
- Anonymous users have no SELECT privilege on `businesses`, `services`, `staff`, `staff_services`, or `public_staff_profiles`.
- Anonymous users have no USAGE on the `extensions` schema.
- The temporary `extensions.is_active_public_business(uuid)` helper no longer exists.
- All four temporary public-read policies are absent.

The Supabase project is `ACTIVE_HEALTHY`. Security, performance and health checks completed. The only reported warning is Supabase Auth leaked-password protection being disabled; the connected organization is on the Free plan and the setting is not available on that plan.

### Migration history caution

The remote migration history contains duplicate legacy `owner_notifications` names and timestamp versions, while repository files use four-digit prefixes. The remote migration records are authoritative for what has been applied. Do not run `supabase db push` until migration history has been reconciled in a controlled, reviewed change.

## Verified application behavior

- Public booking data is fetched server-side; public clients receive service IDs/names rather than price/duration.
- Service-specific staff assignment is enforced in the UI and again by the availability API.
- Exact-minute availability (including 14:22) is supported.
- Wrong service/staff combinations are rejected by the API.
- Public page, signup page and home page respond successfully.
- Vercel security headers are present on the tested responses.
- Public availability responses are marked `no-store`.
- The current signup page performs a single Supabase Auth `signUp` request and shows a pending spinner. End-to-end signup latency was not benchmarked; provider/network latency cannot be claimed fixed without measurement.
- No test booking was created against the live salon, so the full booking commit, retry/idempotency and confirmation flow still needs a dedicated disposable test salon/account.

## Remaining launch blockers / optional integrations

- **Real customer booking E2E:** complete the successful booking, same-key retry, changed-payload idempotency rejection, overlapping concurrent booking and confirmation checks using a disposable test salon. Do not use real salon/customer records for destructive tests.
- **Owner/staff E2E and tenant isolation:** sign in with dedicated owner/staff test accounts and verify settings, service assignments, working hours, uploads, staff-only views and cross-business isolation.
- **Customer portal/chat:** remains intentionally unavailable until verified customer identity/phone or email ownership is implemented. Do not re-enable old unverified tokens.
- **Email reminders:** not configured. Production lacks `RESEND_API_KEY`, `RESEND_FROM_EMAIL`, `CRON_SECRET` and a verified scheduler. Keep reminders disabled until all are configured and tested.
- **Payments:** no Payriff merchant credentials or verified webhook deployment. Keep paid-plan activation disabled until payment initiation, signature verification, replay protection and reconciliation are tested end-to-end.
- **Legal/support:** publish accurate Privacy Policy, Terms, cancellation/refund policy and support contact for the actual product operator before accepting external customers. Do not invent legal identity or contact details.
- **Supabase Auth leaked-password protection:** warning remains because the current Free plan does not expose this control. Reassess if the project plan changes.
- **Custom domain:** not purchased or connected yet. The current `vercel.app` domain remains canonical until a domain is selected and configured. After purchase, add it to the Vercel project, configure DNS, verify TLS, then update Supabase Auth Site URL/redirect allow-list and any app URL environment variables before public marketing.

## Release decision

The core web app is deployed and the public read/availability path has passed a limited production smoke test. **Do not describe the whole SaaS as fully launch-ready yet.** The real booking transaction, authenticated owner/staff flows, tenant isolation, customer messaging, optional integrations and legal/support content still require the checks/configuration above.

Never run `supabase db push` blindly. Do not enable payments, reminders or customer portal/chat until their respective release gates are complete.
