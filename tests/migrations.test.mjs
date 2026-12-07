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
    "0019_enforce_plan_entitlements_and_monthly_limits.sql",
    "0020_atomic_business_onboarding.sql",
    "0021_move_btree_gist_to_extensions.sql",
    "0022_optimize_owner_rls_policies.sql",
    "0023_idempotent_public_booking.sql",
    "0024_temporary_public_booking_compatibility.sql",
    "0025_fix_public_booking_policy_checks.sql",
    "0026_scope_owner_rls_policies_to_authenticated.sql",
    "0027_move_public_booking_predicate_out_of_exposed_schema.sql",
    "0028_remove_temporary_public_booking_anon_access.sql",
    "0029_enforce_booking_limit_in_appointment_month.sql",
    "0030_public_beta_feedback.sql",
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
  assert.match(sql, /ENABLE ROW LEVEL SECURITY/i);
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


test("0015 revokes direct anonymous access to the businesses table", () => {
  const sql = fs.readFileSync(path.join(migrationsDir, "0015_revoke_anon_business_access.sql"), "utf8");
  assert.match(sql, /REVOKE ALL PRIVILEGES ON TABLE public\.businesses FROM PUBLIC, anon/);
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
  assert.equal((sql.match(/CREATE OR REPLACE FUNCTION/g) || []).length, 2);
  assert.ok(sql.includes("appointment_id IN ("));
});


test("0018 stores shared atomic rate-limit counters and restricts the RPC to service_role", () => {
  const sql = fs.readFileSync(path.join(migrationsDir, "0018_distributed_api_rate_limits.sql"), "utf8");
  assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.api_rate_limit_buckets/);
  assert.match(sql, /ON CONFLICT \(key_hash\) DO UPDATE/);
  assert.match(sql, /REVOKE ALL ON FUNCTION public\.consume_api_rate_limit/);
  assert.match(sql, /TO service_role/);
  assert.match(sql, /expires_at <= v_now/);
  assert.match(sql, /LIMIT 500/);
});


test("0019 aligns monthly appointment quotas with billing usage and enforces staff limits atomically", () => {
  const sql = fs.readFileSync(path.join(migrationsDir, "0019_enforce_plan_entitlements_and_monthly_limits.sql"), "utf8");
  assert.match(sql, /current_period_start <= now\(\)/);
  assert.match(sql, /current_period_end > now\(\)/);
  assert.match(sql, /a\.start_at >= v_month_start/);
  assert.match(sql, /a\.start_at < v_next_month_start/);
  assert.match(sql, /CREATE TRIGGER trg_enforce_business_booking_limit/);
  assert.match(sql, /CREATE TRIGGER trg_enforce_staff_plan_limit/);
  assert.match(sql, /RAISE EXCEPTION 'BOOKING_LIMIT_REACHED'/);
  assert.match(sql, /RAISE EXCEPTION 'STAFF_LIMIT_REACHED'/);
  assert.match(sql, /FOR UPDATE/);
});


test("0020 creates business, default hours and Free subscription atomically", () => {
  const sql = fs.readFileSync(path.join(migrationsDir, "0020_atomic_business_onboarding.sql"), "utf8");
  assert.match(sql, /SECURITY INVOKER/);
  assert.match(sql, /pg_advisory_xact_lock/);
  assert.match(sql, /BUSINESS_ALREADY_EXISTS/);
  assert.match(sql, /generate_series\(0, 6\) AS d\(weekday\)/);
  assert.match(sql, /INSERT INTO public\.business_subscriptions/);
  assert.match(sql, /TO authenticated/);
  assert.match(sql, /REVOKE ALL ON FUNCTION public\.create_business_onboarding/);
});


test("0015 removes anonymous access to salon internals, including service and schedule data", () => {
  const sql = fs.readFileSync(path.join(migrationsDir, "0015_revoke_anon_business_access.sql"), "utf8");
  assert.ok(sql.includes("DROP POLICY IF EXISTS services_public_read_active"));
  assert.ok(sql.includes("DROP POLICY IF EXISTS business_working_hours_public_read"));
  assert.ok(sql.includes("DROP POLICY IF EXISTS staff_working_hours_public_read"));
  assert.ok(sql.includes("DROP POLICY IF EXISTS staff_services_public_read"));
  assert.ok(sql.includes("DROP POLICY IF EXISTS staff_public_read"));
  assert.ok(sql.includes("REVOKE ALL PRIVILEGES ON TABLE public.services FROM PUBLIC, anon"));
  assert.ok(sql.includes("REVOKE ALL PRIVILEGES ON TABLE public.staff_working_hours FROM PUBLIC, anon"));
  assert.ok(sql.includes("REVOKE ALL PRIVILEGES ON public.public_staff_profiles FROM PUBLIC, anon"));
});

test("0019 counts every non-cancelled appointment and checks staff activation and reassignment", () => {
  const sql = fs.readFileSync(path.join(migrationsDir, "0019_enforce_plan_entitlements_and_monthly_limits.sql"), "utf8");
  assert.ok(sql.includes("IF NEW.status = 'cancelled'"));
  assert.ok(sql.includes("UPDATE OF is_active, business_id"));
  assert.ok(sql.includes("OLD.business_id = NEW.business_id"));
});

test("0029 enforces monthly appointment quotas in the appointment's salon-local month", () => {
  const sql = fs.readFileSync(path.join(migrationsDir, "0029_enforce_booking_limit_in_appointment_month.sql"), "utf8");
  assert.match(sql, /p_appointment_start_at AT TIME ZONE v_tz/);
  assert.match(sql, /date_trunc\('month', v_local_start\)/);
  assert.match(sql, /check_business_booking_limit\(NEW\.business_id, NEW\.start_at\)/);
  assert.match(sql, /OLD\.status <> 'cancelled'[\s\S]*?OLD\.start_at >= v_month_start[\s\S]*?OLD\.start_at < v_next_month_start/);
  assert.match(sql, /REVOKE ALL ON FUNCTION public\.check_business_booking_limit\(UUID, TIMESTAMPTZ\)/);
  assert.doesNotMatch(sql, /IF NEW\.start_at < v_month_start OR NEW\.start_at >= v_next_month_start THEN/);
  assert.match(sql, /pg_get_functiondef\([\s\S]*?public\.create_public_booking/);
  assert.match(sql, /BOOKING_LIMIT_PRECHECK_PATCH_FAILED/);
  assert.match(sql, /Appointment-month quota is enforced by trg_enforce_business_booking_limit using NEW\.start_at/);
});


test("0021 relocates btree_gist from public to extensions without rebuilding constraints", () => {
  const sql = fs.readFileSync(path.join(migrationsDir, "0021_move_btree_gist_to_extensions.sql"), "utf8");
  assert.match(sql, /ALTER EXTENSION btree_gist SET SCHEMA extensions/);
  assert.match(sql, /n\.nspname = 'public'/);
  assert.match(sql, /CREATE SCHEMA IF NOT EXISTS extensions/);
});


test("0022 optimizes owner RLS predicates by evaluating auth.uid() once per statement", () => {
  const sql = fs.readFileSync(path.join(migrationsDir, "0022_optimize_owner_rls_policies.sql"), "utf8");
  assert.equal((sql.match(/ALTER POLICY/g) || []).length, 14);
  assert.ok(sql.includes("(SELECT auth.uid())"));
  const executableSql = sql.split("\n").filter((line) => !line.trim().startsWith("--")).join("\n");
  assert.ok(!executableSql.replaceAll("(SELECT auth.uid())", "").includes("auth.uid()"));
});


test("0023 makes booking retries atomic and limits execution to the service role", () => {
  const sql = fs.readFileSync(path.join(migrationsDir, "0023_idempotent_public_booking.sql"), "utf8");
  assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.public_booking_idempotency/);
  assert.match(sql, /pg_advisory_xact_lock/);
  assert.match(sql, /IDEMPOTENCY_KEY_REUSED/);
  assert.match(sql, /payload_hash/);
  assert.match(sql, /public\.create_public_booking\(/);
  assert.match(sql, /REVOKE ALL ON FUNCTION public\.create_public_booking_idempotent/);
  assert.match(sql, /TO service_role/);
});


test("0017 replaces reminder functions directly and handles removed emails safely", () => {
  const sql = fs.readFileSync(path.join(migrationsDir, "0017_harden_email_reminder_lifecycle.sql"), "utf8");
  assert.equal((sql.match(/CREATE OR REPLACE FUNCTION/g) || []).length, 2);
  assert.ok(sql.includes("status = 'cancelled'"));
  assert.ok(sql.includes("attempt_count = 0"));
  assert.ok(!sql.includes("pg_get_functiondef"));
});


test("0024 restores only column-scoped public booking compatibility, not table-wide business access", () => {
  const sql = fs.readFileSync(path.join(migrationsDir, "0024_temporary_public_booking_compatibility.sql"), "utf8");
  assert.match(sql, /GRANT SELECT \([\s\S]*?\) ON public\.businesses TO anon/);
  assert.match(sql, /GRANT SELECT \([\s\S]*?\) ON public\.services TO anon/);
  assert.doesNotMatch(sql, /GRANT SELECT ON public\.businesses TO anon/);
  assert.match(sql, /temporary/i);
});

test("0025 uses a restricted SECURITY DEFINER predicate for public business visibility", () => {
  const sql = fs.readFileSync(path.join(migrationsDir, "0025_fix_public_booking_policy_checks.sql"), "utf8");
  assert.match(sql, /FUNCTION public\.is_active_public_business/);
  assert.match(sql, /SECURITY DEFINER/);
  assert.match(sql, /REVOKE ALL ON FUNCTION/);
  assert.match(sql, /GRANT EXECUTE ON FUNCTION[\s\S]*TO anon/);
});

test("0026 scopes all owner-only RLS policies to authenticated, not PUBLIC", () => {
  const sql = fs.readFileSync(path.join(migrationsDir, "0026_scope_owner_rls_policies_to_authenticated.sql"), "utf8");
  assert.equal((sql.match(/ALTER POLICY/g) || []).length, 14);
  assert.equal((sql.match(/TO authenticated/g) || []).length, 14);
});


test("0027 keeps the public RLS helper outside the exposed public API schema", () => {
  const sql = fs.readFileSync(path.join(migrationsDir, "0027_move_public_booking_predicate_out_of_exposed_schema.sql"), "utf8");
  assert.match(sql, /CREATE OR REPLACE FUNCTION extensions\.is_active_public_business/);
  assert.match(sql, /SECURITY DEFINER/);
  assert.match(sql, /DROP FUNCTION public\.is_active_public_business/);
  assert.match(sql, /extensions\.is_active_public_business\(business_id\)/);
});


test("0028 removes the temporary anon booking compatibility bridge after the new server-side page is live", () => {
  const sql = fs.readFileSync(path.join(migrationsDir, "0028_remove_temporary_public_booking_anon_access.sql"), "utf8");
  assert.match(sql, /ONLY after the server-side public booking page is deployed/i);
  assert.match(sql, /DROP POLICY IF EXISTS businesses_public_read_active/);
  assert.match(sql, /DROP POLICY IF EXISTS services_public_read_active/);
  assert.match(sql, /DROP POLICY IF EXISTS staff_public_read/);
  assert.match(sql, /DROP POLICY IF EXISTS staff_services_public_read/);
  assert.match(sql, /REVOKE SELECT \([\s\S]*?\) ON public\.businesses FROM anon/);
  assert.match(sql, /REVOKE SELECT \([\s\S]*?\) ON public\.services FROM anon/);
  assert.match(sql, /REVOKE ALL PRIVILEGES ON public\.public_staff_profiles FROM PUBLIC, anon, authenticated/);
  assert.match(sql, /DROP FUNCTION IF EXISTS extensions\.is_active_public_business\(UUID\)/);
  assert.match(sql, /REVOKE USAGE ON SCHEMA extensions FROM anon/);
});


test("0030 stores public beta feedback privately and permits inserts only from the server role", () => {
  const sql = fs.readFileSync(path.join(migrationsDir, "0030_public_beta_feedback.sql"), "utf8");
  assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.beta_feedback/i);
  assert.match(sql, /ENABLE ROW LEVEL SECURITY/i);
  assert.match(sql, /REVOKE ALL ON TABLE public\.beta_feedback FROM PUBLIC, anon, authenticated/i);
  assert.match(sql, /GRANT INSERT ON TABLE public\.beta_feedback TO service_role/i);
  assert.match(sql, /category IN \\('bug', 'suggestion', 'other'\\)/i);
  assert.match(sql, /char_length\\(btrim\\(message\\)\\) BETWEEN 8 AND 2000/i);
});
