import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const migrationsDir = path.resolve("supabase/migrations");

test("all SQL migrations exist and preserve additive structure", () => {
  const files = fs.readdirSync(migrationsDir).sort();
  assert.deepEqual(files, [
    "0001_initial_schema.sql",
    "0002_subscriptions.sql",
    "0003_beauty_salon.sql",
    "0004_atomic_crud_rpcs.sql",
    "0005_customer_portal_and_private_messaging.sql",
    "0006_customer_conversation_staff_fk_cleanup.sql",
    "0007_link_staff_accounts_to_chat.sql",
    "0008_restore_authenticated_owner_staff_read.sql",
    "0009_business_branding_and_booking_controls.sql",
    "0010_restrict_public_booking_rpc.sql",
    "0011_owner_notifications.sql",
    "0012_billing_and_email_reminders.sql",
    "0013_revoke_unverified_customer_portal_tokens.sql",
    "0014_protect_existing_customer_identity.sql",
    "0015_revoke_anon_business_access.sql",
    "0016_enforce_minute_precision.sql",
    "0017_harden_email_reminder_lifecycle.sql",
    "0018_distributed_api_rate_limits.sql",
    "0019_remove_broad_authenticated_business_read.sql",
    "0020_enforce_unique_local_appointment_wall_times.sql",
  ]);
});

test("0003_beauty_salon.sql defines staff, schedules, RLS, exclusion constraints, and atomic booking RPC", () => {
  const sql = fs.readFileSync(path.join(migrationsDir, "0003_beauty_salon.sql"), "utf8");

  assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.staff\b/);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.staff_working_hours\b/);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.staff_services\b/);
  assert.match(sql, /ADD COLUMN IF NOT EXISTS staff_id UUID/);
  assert.match(sql, /appointments_no_staff_overlap/);
  assert.match(sql, /appointments_no_legacy_business_overlap/);
  assert.match(sql, /EXCLUDE USING gist/);
  assert.match(sql, /ALTER TABLE public\.staff ENABLE ROW LEVEL SECURITY/);
  assert.match(sql, /ALTER TABLE public\.staff_working_hours ENABLE ROW LEVEL SECURITY/);
  assert.match(sql, /ALTER TABLE public\.staff_services ENABLE ROW LEVEL SECURITY/);
  assert.match(sql, /CREATE OR REPLACE VIEW public\.public_staff_profiles/);
  assert.match(sql, /CREATE OR REPLACE FUNCTION public\.create_public_booking/);
});

test("0003_beauty_salon.sql prevents business_id nullification on staff delete and hardens search_path & max_advance_days", () => {
  const sql002 = fs.readFileSync(path.join(migrationsDir, "0002_subscriptions.sql"), "utf8");
  const sql003 = fs.readFileSync(path.join(migrationsDir, "0003_beauty_salon.sql"), "utf8");

  assert.doesNotMatch(sql003, /FOREIGN KEY \(staff_id, business_id\)[\s\S]*?ON DELETE SET NULL/);
  assert.match(sql003, /clear_appointment_staff_on_delete/);
  assert.match(sql003, /MAX_ADVANCE_DAYS_EXCEEDED/);
  assert.match(sql003, /SET search_path = pg_catalog, public/);
  assert.match(sql002, /SET search_path = pg_catalog, public/);
});

test("0002_subscriptions.sql revokes PUBLIC/anon/authenticated execute on check_business_booking_limit and locks business row", () => {
  const sql002 = fs.readFileSync(path.join(migrationsDir, "0002_subscriptions.sql"), "utf8");
  assert.match(sql002, /REVOKE ALL ON FUNCTION public\.check_business_booking_limit\(UUID\) FROM PUBLIC, anon, authenticated/);
  assert.match(sql002, /FROM public\.businesses b[\s\S]*?FOR UPDATE/);
});

test("0003_beauty_salon.sql locks business row FOR UPDATE in create_public_booking without breaking EXCLUDE constraints", () => {
  const sql003 = fs.readFileSync(path.join(migrationsDir, "0003_beauty_salon.sql"), "utf8");
  assert.match(sql003, /FROM public\.businesses[\s\S]*?FOR UPDATE/);
  assert.match(sql003, /appointments_no_staff_overlap/);
  assert.match(sql003, /appointments_no_legacy_business_overlap/);
});

test("0004_atomic_crud_rpcs.sql defines atomic staff/service RPCs with strict ID validation and SECURITY INVOKER", () => {
  const sql004 = fs.readFileSync(path.join(migrationsDir, "0004_atomic_crud_rpcs.sql"), "utf8");
  assert.match(sql004, /CREATE OR REPLACE FUNCTION public\.create_staff_atomic/);
  assert.match(sql004, /CREATE OR REPLACE FUNCTION public\.update_staff_atomic/);
  assert.match(sql004, /CREATE OR REPLACE FUNCTION public\.create_service_atomic/);
  assert.match(sql004, /CREATE OR REPLACE FUNCTION public\.update_service_atomic/);
  assert.match(sql004, /SECURITY INVOKER/);
  assert.match(sql004, /SET search_path = pg_catalog, public/);
  assert.match(sql004, /INVALID_SERVICE_IDS/);
  assert.match(sql004, /INVALID_STAFF_IDS/);
});

test("0004_atomic_crud_rpcs.sql revokes PUBLIC and anon before granting EXECUTE to authenticated on all 4 RPCs", () => {
  const sql004 = fs.readFileSync(path.join(migrationsDir, "0004_atomic_crud_rpcs.sql"), "utf8");
  const funcs = [
    "create_staff_atomic",
    "update_staff_atomic",
    "create_service_atomic",
    "update_service_atomic",
  ];
  for (const fn of funcs) {
    const revokeMatch = sql004.match(new RegExp(`REVOKE ALL ON FUNCTION public\.${fn}\\([^)]+\\) FROM PUBLIC, anon;`));
    const grantMatch = sql004.match(new RegExp(`GRANT EXECUTE ON FUNCTION public\.${fn}\\([^)]+\\) TO authenticated;`));
    assert.ok(revokeMatch, `Missing REVOKE for ${fn}`);
    assert.ok(grantMatch, `Missing GRANT for ${fn}`);
    assert.ok(revokeMatch.index < grantMatch.index, `REVOKE must precede GRANT for ${fn}`);
  }
});


test("0005 customer portal migration keeps customer credentials and messages private", () => {
  const sql = fs.readFileSync(path.join(migrationsDir, "0005_customer_portal_and_private_messaging.sql"), "utf8");
  assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.customer_portal_tokens/);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.customer_conversations/);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.customer_messages/);
  assert.match(sql, /REVOKE ALL ON public\.customer_messages FROM anon, authenticated/);
  assert.match(sql, /security_invoker = true, security_barrier = true/);
});

test("0006 only clears assigned_staff_id when staff is deleted", () => {
  const sql = fs.readFileSync(path.join(migrationsDir, "0006_customer_conversation_staff_fk_cleanup.sql"), "utf8");
  assert.match(sql, /ON DELETE SET NULL \(assigned_staff_id\)/);
});

test("0007 links staff to authenticated users and allows staff-authored chat messages", () => {
  const sql = fs.readFileSync(path.join(migrationsDir, "0007_link_staff_accounts_to_chat.sql"), "utf8");
  assert.match(sql, /auth_user_id UUID REFERENCES auth\.users\(id\)/);
  assert.match(sql, /staff_auth_user_id_unique/);
  assert.match(sql, /'customer', 'business', 'staff'/);
});

test("0008 restores authenticated staff reads while preserving anon column restrictions", () => {
  const sql = fs.readFileSync(path.join(migrationsDir, "0008_restore_authenticated_owner_staff_read.sql"), "utf8");
  assert.match(sql, /GRANT SELECT ON public\.staff TO authenticated/);
});

test("0009 adds isolated per-business branding, booking controls, and owner-scoped public assets", () => {
  const sql = fs.readFileSync(path.join(migrationsDir, "0009_business_branding_and_booking_controls.sql"), "utf8");
  assert.match(sql, /ADD COLUMN IF NOT EXISTS cover_image_url/);
  assert.match(sql, /ADD COLUMN IF NOT EXISTS brand_primary_color/);
  assert.match(sql, /ADD COLUMN IF NOT EXISTS booking_enabled BOOLEAN NOT NULL DEFAULT TRUE/);
  assert.match(sql, /ADD COLUMN IF NOT EXISTS allow_customer_notes BOOLEAN NOT NULL DEFAULT TRUE/);
  assert.match(sql, /salon_assets_owner_upload/);
  assert.match(sql, /storage\.foldername\(name\)/);
  assert.match(sql, /prevent_public_booking_when_paused/);
  assert.match(sql, /NEW\.source = 'public_booking'/);
});

test("0010 restricts direct public booking RPC execution to the trusted server role", () => {
  const sql = fs.readFileSync(path.join(migrationsDir, "0010_restrict_public_booking_rpc.sql"), "utf8");
  assert.match(sql, /REVOKE ALL ON FUNCTION public\.create_public_booking/);
  assert.match(sql, /FROM PUBLIC, anon, authenticated/);
  assert.match(sql, /TO service_role/);
});

test("0011 creates owner-only in-app notifications for public bookings and customer messages", () => {
  const sql = fs.readFileSync(path.join(migrationsDir, "0011_owner_notifications.sql"), "utf8");
  assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.business_notifications/);
  assert.match(sql, /ENABLE ROW LEVEL SECURITY/);
  assert.match(sql, /business_notifications_owner_select/);
  assert.match(sql, /recipient_user_id = \(SELECT auth\.uid\(\)\)/);
  assert.match(sql, /notify_owner_of_public_booking/);
  assert.match(sql, /notify_owner_of_customer_message/);
  assert.match(sql, /NEW\.source <> 'public_booking'/);
  assert.match(sql, /NEW\.sender_role <> 'customer'/);
});


test("0012 keeps payment state server-owned and queues customer email reminders privately", () => {
  const sql = fs.readFileSync(path.join(migrationsDir, "0012_billing_and_email_reminders.sql"), "utf8");
  assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.billing_payments/);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.payment_webhook_events/);
  assert.match(sql, /REVOKE ALL ON public\.payment_webhook_events FROM PUBLIC, anon, authenticated/);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.appointment_email_reminders/);
  assert.match(sql, /REVOKE ALL ON public\.appointment_email_reminders FROM PUBLIC, anon, authenticated/);
  assert.match(sql, /queue_appointment_email_reminder/);
  assert.match(sql, /queue_reminders_after_customer_email_update/);
  assert.match(sql, /email_reminders_enabled BOOLEAN NOT NULL DEFAULT false/);
});


test("0013 revokes legacy unverified portal tokens and defaults all tokens to unverified", () => {
  const sql = fs.readFileSync(path.join(migrationsDir, "0013_revoke_unverified_customer_portal_tokens.sql"), "utf8");
  assert.match(sql, /ADD COLUMN IF NOT EXISTS verified_at BOOLEAN NOT NULL DEFAULT false/);
  assert.match(sql, /UPDATE public\.customer_portal_tokens[\s\S]*?SET revoked_at = COALESCE\(revoked_at, now\(\)\)/);
});


test("0014 prevents public booking from changing an existing customer's name", () => {
  const sql = fs.readFileSync(path.join(migrationsDir, "0014_protect_existing_customer_identity.sql"), "utf8");
  assert.match(sql, /pg_get_functiondef/);
  assert.match(sql, /full_name = public\.customers\.full_name/);
  assert.match(sql, /CUSTOMER_IDENTITY_PROTECTION_PATCH_FAILED/);
});

test("0014 replacement pattern matches the current booking RPC's customer upsert expression", () => {
  const sql = fs.readFileSync(path.join(migrationsDir, "0014_protect_existing_customer_identity.sql"), "utf8");
  const patternSource = sql.match(/\$\$([\s\S]*?)\$\$/)?.[1];
  assert.ok(patternSource, "migration must define an explicit replacement pattern");
  const pattern = new RegExp(patternSource, "i");
  const currentRpcFragment = "full_name = COALESCE(NULLIF(trim(EXCLUDED.full_name), ''), public.customers.full_name)";
  assert.match(currentRpcFragment, pattern);
  assert.equal(
    currentRpcFragment.replace(pattern, "full_name = public.customers.full_name"),
    "full_name = public.customers.full_name"
  );
});



test("0015 revokes direct anonymous access to the businesses table", () => {
  const sql = fs.readFileSync(path.join(migrationsDir, "0015_revoke_anon_business_access.sql"), "utf8");
  assert.match(sql, /REVOKE ALL PRIVILEGES ON TABLE public\.businesses FROM anon/);
});


test("0016 enforces minute-precision appointment timestamps at the database layer", () => {
  const sql = fs.readFileSync(path.join(migrationsDir, "0016_enforce_minute_precision.sql"), "utf8");
  assert.match(sql, /date_trunc\('minute', start_at\) = start_at/);
  assert.match(sql, /date_trunc\('minute', end_at\) = end_at/);
});


test("0017 cancels reminders when customer email is removed and resets exhausted retries", () => {
  const sql = fs.readFileSync(path.join(migrationsDir, "0017_harden_email_reminder_lifecycle.sql"), "utf8");
  assert.match(sql, /status = 'cancelled'/);
  assert.match(sql, /attempt_count = 0/);
  assert.match(sql, /CUSTOMER_EMAIL_REMINDER_PATCH_FAILED/);
});


test("0018 stores shared atomic rate-limit counters and restricts the RPC to service_role", () => {
  const sql = fs.readFileSync(path.join(migrationsDir, "0018_distributed_api_rate_limits.sql"), "utf8");
  assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.api_rate_limit_buckets/);
  assert.match(sql, /ON CONFLICT \(key_hash\) DO UPDATE/);
  assert.match(sql, /REVOKE ALL ON FUNCTION public\.consume_api_rate_limit/);
  assert.match(sql, /TO service_role/);
});


test("0019 removes the broad active-business read policy while retaining owner-only access", () => {
  const sql = fs.readFileSync(path.join(migrationsDir, "0019_remove_broad_authenticated_business_read.sql"), "utf8");
  const initial = fs.readFileSync(path.join(migrationsDir, "0001_initial_schema.sql"), "utf8");
  assert.match(sql, /DROP POLICY IF EXISTS "businesses_public_read_active" ON public\.businesses/);
  assert.match(sql, /REVOKE ALL PRIVILEGES ON TABLE public\.businesses FROM anon/);
  assert.match(initial, /CREATE POLICY "businesses_owner_all" ON public\.businesses/);
});

test("0020 declares PostgreSQL guards for unique salon-local appointment boundaries (source-level check)", () => {
  const sql = fs.readFileSync(path.join(migrationsDir, "0020_enforce_unique_local_appointment_wall_times.sql"), "utf8");
  assert.match(sql, /CREATE OR REPLACE FUNCTION public\.is_unique_local_wall_time/);
  assert.match(sql, /generate_series/);
  assert.match(sql, /count\(\*\) = 1/);
  assert.match(sql, /CREATE OR REPLACE FUNCTION public\.enforce_appointment_local_time_unambiguous/);
  assert.match(sql, /BEFORE INSERT OR UPDATE OF business_id, start_at, end_at/);
  assert.match(sql, /APPOINTMENT_LOCAL_END_NOT_UNIQUE/);
});
