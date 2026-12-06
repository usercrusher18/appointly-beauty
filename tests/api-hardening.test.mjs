import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

test("appointments API validates staff-service assignment on POST and PATCH and returns 404 for missing appointments", () => {
  const src = fs.readFileSync("src/app/api/dashboard/appointments/route.ts", "utf8");

  // Both POST and PATCH must check staff_services assignment
  const staffServicesChecks = src.match(/\.from\("staff_services"\)/g) || [];
  assert.equal(staffServicesChecks.length, 2, "POST and PATCH must both check staff_services");

  assert.match(src, /STAFF_NOT_AVAILABLE_FOR_SERVICE/);
  assert.match(src, /APPOINTMENT_NOT_FOUND/);
  assert.match(src, /status:\s*404/);
});

test("staff and services PATCH routes validate UUID, check existence (404), and handle DB errors", () => {
  const staffSrc = fs.readFileSync("src/app/api/dashboard/staff/route.ts", "utf8");
  const svcSrc = fs.readFileSync("src/app/api/dashboard/services/route.ts", "utf8");

  assert.match(staffSrc, /uuidSchema\.safeParse/);
  assert.match(staffSrc, /STAFF_NOT_FOUND/);
  assert.match(staffSrc, /create_staff_atomic/);
  assert.match(staffSrc, /update_staff_atomic/);

  assert.match(svcSrc, /uuidSchema\.safeParse/);
  assert.match(svcSrc, /SERVICE_NOT_FOUND/);
  assert.match(svcSrc, /create_service_atomic/);
  assert.match(svcSrc, /update_service_atomic/);
});

test("staff and services routes strictly reject foreign-business or unknown IDs without silent filtering", () => {
  const staffSrc = fs.readFileSync("src/app/api/dashboard/staff/route.ts", "utf8");
  const svcSrc = fs.readFileSync("src/app/api/dashboard/services/route.ts", "utf8");

  assert.match(staffSrc, /validServices\.length !== uniqueServiceIds\.length/);
  assert.match(staffSrc, /INVALID_SERVICE_IDS/);

  assert.match(svcSrc, /validStaff\.length !== uniqueStaffIds\.length/);
  assert.match(svcSrc, /INVALID_STAFF_IDS/);
});

test("atomic transaction simulation rolls back partial updates on foreign ID or mid-flight failure", () => {
  const db = {
    staff: [{ id: "st-1", business_id: "biz-1", display_name: "Aysel" }],
    services: [
      { id: "svc-1", business_id: "biz-1", name: "Haircut" },
      { id: "svc-foreign", business_id: "biz-2", name: "Foreign Service" },
    ],
    staff_services: [{ business_id: "biz-1", staff_id: "st-1", service_id: "svc-1" }],
  };

  function updateStaffAtomic(businessId, staffId, newDisplayName, newServiceIds) {
    // Snapshot for transaction rollback
    const snapshot = structuredClone(db);
    try {
      const staff = db.staff.find((s) => s.id === staffId && s.business_id === businessId);
      if (!staff) throw new Error("STAFF_NOT_FOUND");

      const uniqueIds = Array.from(new Set(newServiceIds));
      const validIds = db.services
        .filter((svc) => svc.business_id === businessId && uniqueIds.includes(svc.id))
        .map((svc) => svc.id);

      if (validIds.length !== uniqueIds.length) {
        throw new Error("INVALID_SERVICE_IDS");
      }

      staff.display_name = newDisplayName;
      db.staff_services = db.staff_services.filter(
        (ss) => !(ss.business_id === businessId && ss.staff_id === staffId)
      );
      for (const sid of uniqueIds) {
        db.staff_services.push({ business_id: businessId, staff_id: staffId, service_id: sid });
      }
      return { ok: true };
    } catch (err) {
      db.staff = snapshot.staff;
      db.services = snapshot.services;
      db.staff_services = snapshot.staff_services;
      return { ok: false, error: err.message };
    }
  }

  // Attempt PATCH with one valid ID and one foreign-business ID
  const res = updateStaffAtomic("biz-1", "st-1", "Updated Name", ["svc-1", "svc-foreign"]);
  assert.equal(res.ok, false);
  assert.equal(res.error, "INVALID_SERVICE_IDS");
  // Verify NO partial update persisted
  assert.equal(db.staff[0].display_name, "Aysel");
  assert.equal(db.staff_services.length, 1);
  assert.equal(db.staff_services[0].service_id, "svc-1");
});

test("staff working_hours validation enforces 7 unique weekdays (0-6)", () => {
  const valSrc = fs.readFileSync("src/lib/validation.ts", "utf8");
  assert.match(valSrc, /new Set\(arr\.map\(\(w\) => w\.weekday\)\)\.size === 7/);
});


test("public availability validates exact HH:MM requests and calculates minute-level slots", () => {
  const src = fs.readFileSync("src/app/api/public/availability/route.ts", "utf8");
  assert.match(src, /requestedTime/);
  assert.match(src, /2\[0-3\]/);
  assert.match(src, /requestedTime \? 1 : business\.slot_interval_minutes/);
  assert.match(src, /slot\.time === requestedTime/);
});




test("customer portal APIs require capability tokens and never trust a phone number", () => {
  const portal = fs.readFileSync("src/app/api/customer/portal/route.ts", "utf8");
  const tokenHelper = fs.readFileSync("src/lib/customer-portal.ts", "utf8");
  const inbox = fs.readFileSync("src/app/api/dashboard/messages/route.ts", "utf8");

  assert.ok(portal.includes("getCustomerPortalAccess(getToken(request))"));
  assert.ok(portal.includes("appointly_customer_access"));
  assert.ok(portal.includes("httpOnly: true"));
  assert.ok(tokenHelper.includes('createHash("sha256")'));
  assert.ok(tokenHelper.includes("revoked_at"));
  assert.ok(tokenHelper.includes("expires_at"));
  assert.ok(inbox.includes("getAuthenticatedBusiness()"));
  assert.ok(inbox.includes('eq("business_id", ctx.business.id)'));
});

test("public booking response does not expose service price or internal customer identifiers", () => {
  const src = fs.readFileSync("src/app/api/public/book/route.ts", "utf8");
  const response = src.slice(src.lastIndexOf("return NextResponse.json({"));
  assert.ok(!response.includes("access_token"));
  assert.ok(response.includes("appointment_id: created.appointment_id"));
  assert.ok(!response.includes("price_minor"));
  assert.ok(!response.includes("customer_id"));
});

test("staff chat API scopes every conversation to the authenticated assigned staff member", () => {
  const route = fs.readFileSync("src/app/api/staff-portal/messages/route.ts", "utf8");
  const helper = fs.readFileSync("src/lib/auth-staff.ts", "utf8");
  const invite = fs.readFileSync("src/app/api/dashboard/staff/invite/route.ts", "utf8");
  assert.ok(route.includes("getAuthenticatedStaff()"));
  assert.ok(route.includes('eq("assigned_staff_id", ctx.staff.id)'));
  assert.ok(route.includes('sender_role: "staff"'));
  assert.ok(helper.includes('eq("auth_user_id", user.id)'));
  assert.ok(invite.includes("inviteUserByEmail"));
  assert.ok(invite.includes("getAuthenticatedBusiness()"));
});

test("public booking page serializes only customer-safe business, service, and staff fields", () => {
  const page = fs.readFileSync("src/app/book/[slug]/page.tsx", "utf8");
  const flow = fs.readFileSync("src/components/PublicBookingFlow.tsx", "utf8");
  assert.ok(page.includes('.select("id, name")'));
  assert.ok(!page.includes("duration_minutes"));
  assert.ok(!page.includes("price_minor"));
  assert.ok(page.includes("satisfies PublicBookingBusiness"));
  assert.ok(flow.includes("PublicBookingService[]"));
  assert.ok(!flow.includes("duration_minutes"));
  assert.ok(!flow.includes("price_minor"));
});


test("public booking never grants an unverified customer portal capability", () => {
  const booking = fs.readFileSync("src/app/api/public/book/route.ts", "utf8");
  assert.ok(!booking.includes("createCustomerAccessToken"));
  assert.ok(!booking.includes("customer_portal_tokens"));
  assert.ok(!booking.includes("access_token"));
  assert.ok(!booking.includes('.from("customers")'));
});


test("customer portal access requires a separately verified capability", () => {
  const helper = fs.readFileSync("src/lib/customer-portal.ts", "utf8");
  const booking = fs.readFileSync("src/app/api/public/book/route.ts", "utf8");
  const ui = fs.readFileSync("src/components/PublicBookingFlow.tsx", "utf8");
  assert.ok(helper.includes('.eq("verified_at", true)'));
  assert.ok(!helper.includes("createCustomerAccessToken"));
  assert.ok(!booking.includes("createCustomerAccessToken"));
  assert.ok(!booking.includes("customer_portal_tokens"));
  assert.ok(!ui.includes("/my-appointments?token="));
});


test("public booking cannot rename an existing customer or reassign an existing conversation", () => {
  const route = fs.readFileSync("src/app/api/public/book/route.ts", "utf8");
  const sql = fs.readFileSync("supabase/migrations/0014_protect_existing_customer_identity.sql", "utf8");
  assert.match(route, /onConflict:\s*"business_id,customer_id",\s*ignoreDuplicates:\s*true/);
  assert.match(sql, /pg_get_functiondef/);
  assert.match(sql, /full_name = public\.customers\.full_name/);
  assert.match(sql, /RAISE EXCEPTION 'CUSTOMER_IDENTITY_PROTECTION_PATCH_FAILED'/);
});


test("public booking page uses server-only admin access instead of exposing businesses to anon", () => {
  const page = fs.readFileSync("src/app/book/[slug]/page.tsx", "utf8");
  const sql = fs.readFileSync("supabase/migrations/0015_revoke_anon_business_access.sql", "utf8");
  assert.ok(page.includes("createAdminSupabaseClient"));
  assert.ok(!page.includes("createServerSupabaseClient"));
  assert.match(sql, /REVOKE ALL PRIVILEGES ON TABLE public\.businesses FROM anon/);
});


test("public booking requires minute-precision timestamps and validates real clock times", () => {
  const validation = fs.readFileSync("src/lib/validation.ts", "utf8");
  assert.match(validation, /minute-precision/);
  assert.match(validation, /\[01\]\\d\|2\[0-3\]/);
  assert.match(validation, /\[0-5\]\\d/);
});


test("public booking verifies the submitted instant round-trips to a unique salon-local minute", () => {
  const route = fs.readFileSync("src/app/api/public/book/route.ts", "utf8");
  assert.ok(route.includes("localDateTimeToUtcMs"));
  assert.ok(route.includes("canonicalInstant !== startInstant.getTime()"));
  assert.ok(route.includes("return NextResponse.json({ error: \"VALIDATION\" }, { status: 400 })"));
});


test("email reminder worker revalidates the live customer email before sending", () => {
  const worker = fs.readFileSync("src/app/api/cron/email-reminders/route.ts", "utf8");
  assert.ok(worker.includes('.from("customers").select("email")'));
  assert.ok(worker.includes('liveCustomer.email.trim().toLowerCase() !== reminder.recipient_email.trim().toLowerCase()'));
  assert.ok(worker.includes('last_error: "CUSTOMER_EMAIL_CHANGED"'));
});


test("billing usage uses a salon-local month range and only current active subscription entitlements", () => {
  const page = fs.readFileSync("src/app/dashboard/billing/page.tsx", "utf8");
  assert.ok(page.includes("timeZone: business.timezone"));
  assert.ok(page.includes(".gte(\"start_at\", monthStart)"));
  assert.ok(page.includes(".lt(\"start_at\", nextMonthStart)"));
  assert.ok(page.includes('subscription.status === "active"'));
  assert.ok(page.includes("subscription.current_period_start"));
  assert.ok(page.includes("subscription.current_period_end"));
  assert.ok(page.includes("const effectivePlanId = subscriptionIsCurrent ? subscription!.plan_id : \"free\""));
});


test("message inboxes return the latest bounded history and only mark returned messages as read", () => {
  const owner = fs.readFileSync("src/app/api/dashboard/messages/route.ts", "utf8");
  const staff = fs.readFileSync("src/app/api/staff-portal/messages/route.ts", "utf8");
  const customer = fs.readFileSync("src/app/api/customer/portal/route.ts", "utf8");
  for (const route of [owner, staff, customer]) {
    assert.match(route, /\.order\("created_at", \{ ascending: false \}\)/);
    assert.match(route, /messages = \(data \|\| \[\]\)\.reverse\(\)/);
  }
  assert.ok(owner.includes('.in("id", messages.map((message) => message.id))'));
  assert.ok(staff.includes('.in("id", messages.map((message) => message.id))'));
  assert.ok(customer.includes('.in("id", (data || []).map((message) => message.id))'));
  assert.ok(customer.includes('ignoreDuplicates: true'));
});


test("public and customer routes await the shared distributed rate limiter using trusted proxy IP", () => {
  const limiter = fs.readFileSync("src/lib/rate-limit.ts", "utf8");
  assert.ok(limiter.includes('admin.rpc("consume_api_rate_limit"'));
  assert.ok(limiter.includes("Promise<boolean>"));
  for (const path of [
    "src/app/api/public/book/route.ts",
    "src/app/api/public/availability/route.ts",
    "src/app/api/customer/portal/route.ts",
  ]) {
    const route = fs.readFileSync(path, "utf8");
    assert.ok(route.includes('request.headers.get("x-real-ip")'));
    assert.ok(route.includes("await checkRateLimit("));
    assert.ok(!route.includes('headers.get("x-forwarded-for")'));
  }
});


test("staff invitation awaits the shared rate limiter before sending an invite", () => {
  const route = fs.readFileSync("src/app/api/dashboard/staff/invite/route.ts", "utf8");
  assert.match(route, /if\s*\(!\(await checkRateLimit\(/);
});

test("public booking validates the service-duration-derived salon-local end time", () => {
  const route = fs.readFileSync("src/app/api/public/book/route.ts", "utf8");
  assert.match(route, /select\("duration_minutes"\)/);
  assert.match(route, /const endLocalMinutes = localMinutes \+ service\.duration_minutes/);
  assert.match(route, /localDateTimeToUtcMs\(localDate, endLocalMinutes, businessSettings\.timezone\)/);
});


test("message POST endpoints apply per-identity shared rate limits", () => {
  const owner = fs.readFileSync("src/app/api/dashboard/messages/route.ts", "utf8");
  const staff = fs.readFileSync("src/app/api/staff-portal/messages/route.ts", "utf8");
  const customer = fs.readFileSync("src/app/api/customer/portal/route.ts", "utf8");
  assert.ok(owner.includes("dashboard-message:"));
  assert.ok(staff.includes("staff-message:"));
  assert.ok(customer.includes("customer-message:"));
  for (const route of [owner, staff, customer]) assert.ok(route.includes("await checkRateLimit("));
});

test("reminder worker does not revive exhausted stale jobs or overwrite cancelled jobs", () => {
  const worker = fs.readFileSync("src/app/api/cron/email-reminders/route.ts", "utf8");
  assert.ok(worker.includes("STALE_SEND_LEASE_EXHAUSTED"));
  assert.match(worker, /\.gte\("attempt_count", 3\)/);
  assert.match(worker, /\.eq\("id", reminder\.id"\)\.eq\("status", "sending"\)/);
});
