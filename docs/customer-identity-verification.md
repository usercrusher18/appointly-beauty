# Customer identity verification — activation boundary

## Current state

The customer portal and customer-to-salon messaging remain disabled. Public booking does not issue portal tokens, and the portal access helper accepts only an unrevoked token with `verified_at = true`. Do not re-enable the portal by restoring the legacy phone-only bearer-link flow.

## Recommended verification architecture

Use Supabase Auth OTP as the first provider candidate, subject to a configured and verified email SMTP sender or SMS provider. The application must return the same generic request response whether or not a customer record exists. Provider errors must never be converted into a fake “code sent” success when provider configuration is absent.

Recommended controls:
- OTP lifetime: 5 minutes; maximum 5 verification attempts per challenge.
- Resend cooldown: 60 seconds; cap requests per verified identity and IP over rolling windows.
- Apply shared rate limits to both IP and a keyed hash of the normalized identity; never log raw OTPs or identity values.
- Verify the OTP before looking up or linking the customer record. Do not update a customer's name, phone, email, notes, or conversation assignment during request or verification.
- After verification, create a short-lived, scoped server session; store only a hash of the opaque session token, use an HttpOnly/Secure/SameSite cookie, and support server-side logout/revocation.
- Keep customer sessions scoped to one business and one customer. Do not expose customer IDs as bearer credentials.
- Never change `customer_conversations.assigned_staff_id` during booking or OTP login. A separate owner-authorized reassignment action is required.

## Provider and data decisions still required

- Provider: Supabase Auth OTP is the recommended starting point. Email requires SMTP/provider configuration; phone requires an enabled SMS provider and verified sender/account. No provider has been activated and no messages have been sent by this change.
- Environment: provider credentials must be configured as server-side Supabase Auth settings or protected deployment secrets. Do not add secrets to the repository or client bundle.
- Legacy phone normalization: do not bulk-convert existing customer phone values by guessing a country code. Before enabling phone recovery, choose an E.164 input policy, identify duplicate/colliding normalized values, and prepare an owner-reviewed reconciliation for legacy rows. Until then, unmatched records stay inaccessible through the portal.
- Email recovery: only allow verification against the address already stored for that customer, not an arbitrary email supplied during OTP login. A successful OTP proves mailbox control; it must not mutate the stored customer email automatically.

## Activation gate

Keep the portal fail-closed until provider configuration, identity normalization/reconciliation, OTP delivery and anti-enumeration tests, session revocation tests, and a disposable PostgreSQL integration suite have passed. No real customer data or production provider messages should be used for these tests.
