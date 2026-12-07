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
  const response = src.slice(src.lastIndexOf("return NextResponse.json({ booking }"));
  assert.ok(src.includes("appointment_id: created.appointment_id"));
  assert.ok(!response.includes("access_token"));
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
  assert.match(sql, /REVOKE ALL PRIVILEGES ON TABLE public\.businesses FROM PUBLIC, anon/);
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
  assert.ok(limiter.includes("getTrustedClientIp"));
  assert.ok(limiter.includes("isIP(candidate)"));
  assert.ok(limiter.includes('"local-development"'));
  assert.ok(limiter.includes("Promise<RateLimitResult>"));
  assert.ok(limiter.includes('return "unavailable"'));
  assert.ok(limiter.includes('if (data === true) return "allowed"'));
  assert.ok(limiter.includes('if (data === false) return "limited"'));
  for (const path of [
    "src/app/api/public/book/route.ts",
    "src/app/api/public/availability/route.ts",
    "src/app/api/customer/portal/route.ts",
  ]) {
    const route = fs.readFileSync(path, "utf8");
    assert.ok(route.includes("getTrustedClientIp(request)"));
    assert.ok(route.includes('error: "SERVICE_TEMPORARILY_UNAVAILABLE"'));
    assert.ok(route.includes("await checkRateLimit("));
    assert.ok(!route.includes('headers.get("x-forwarded-for")'));
  }
  const invite = fs.readFileSync("src/app/api/dashboard/staff/invite/route.ts", "utf8");
  assert.ok(invite.includes("await checkRateLimit("));
  assert.ok(invite.includes('rateLimit === "unavailable"'));
  const booking = fs.readFileSync("src/app/api/public/book/route.ts", "utf8");
  assert.ok(booking.includes("booking }, { status: 201"));
  assert.ok(booking.includes("Appointment follow-up lookup failed"));
});


test("JSON API bodies are bounded before parsing and reject invalid content types", () => {
  const helper = fs.readFileSync("src/lib/http.ts", "utf8");
  assert.match(helper, /maxBytes = 64 \* 1024/);
  assert.match(helper, /content-length/);
  assert.match(helper, /content-type/);
  assert.match(helper, /request\.body\.getReader\(\)/);
  assert.match(helper, /totalBytes > maxBytes/);
  assert.match(helper, /reader\.cancel\(\)/);
  assert.match(helper, /JSON\.parse\(raw\)/);
  for (const path of [
    "src/app/api/public/book/route.ts",
    "src/app/api/customer/portal/route.ts",
    "src/app/api/dashboard/appointments/route.ts",
    "src/app/api/dashboard/business-settings/route.ts",
    "src/app/api/dashboard/messages/route.ts",
    "src/app/api/dashboard/notifications/route.ts",
    "src/app/api/dashboard/services/route.ts",
    "src/app/api/dashboard/staff/route.ts",
    "src/app/api/dashboard/staff/invite/route.ts",
    "src/app/api/staff-portal/messages/route.ts",
  ]) {
    assert.ok(fs.readFileSync(path, "utf8").includes("readJsonBody(request)"), path);
  }
});


test("password recovery uses a dedicated reset page and updates passwords only through Supabase Auth", () => {
  const forgot = fs.readFileSync("src/app/(auth)/forgot-password/page.tsx", "utf8");
  const reset = fs.readFileSync("src/app/(auth)/reset-password/page.tsx", "utf8");
  const signup = fs.readFileSync("src/app/(auth)/signup/page.tsx", "utf8");
  assert.ok(forgot.includes("/reset-password"));
  assert.ok(reset.includes('supabase.auth.updateUser({ password })'));
  assert.ok(reset.includes('supabase.auth.signOut()'));
  assert.ok(reset.includes("PASSWORD_RECOVERY"));
  assert.ok(signup.includes("minLength={10}"));
});


test("customer portal messaging and image uploads use fail-closed rate limits and bounded inputs", () => {
  const portal = fs.readFileSync("src/app/api/customer/portal/route.ts", "utf8");
  const portalPost = portal.slice(portal.indexOf("export async function POST"));
  assert.ok(portalPost.includes("getTrustedClientIp(request)"));
  assert.ok(portalPost.includes("await checkRateLimit("));
  assert.ok(portalPost.includes('rateLimit === "unavailable"'));

  const upload = fs.readFileSync("src/app/api/dashboard/upload/route.ts", "utf8");
  assert.ok(upload.includes('import { checkRateLimit } from "@/lib/rate-limit"'));
  assert.ok(upload.includes("await checkRateLimit("));
  assert.ok(upload.includes("Content-Length is optional"));
  assert.ok(upload.includes("matchesImageMagicBytes"));
  assert.ok(upload.includes("MAX_SIZE_BYTES"));
});

test("private inbox endpoints do not silently return partial message history or cache personal data", () => {
  const owner = fs.readFileSync("src/app/api/dashboard/messages/route.ts", "utf8");
  const staff = fs.readFileSync("src/app/api/staff-portal/messages/route.ts", "utf8");
  const customer = fs.readFileSync("src/app/api/customer/portal/route.ts", "utf8");
  for (const route of [owner, staff]) {
    assert.ok(route.includes("error: messagesError"));
    assert.ok(route.includes('"Cache-Control": "private, no-store"'));
  }
  assert.ok(customer.includes("latestAppointmentError"));
  assert.ok(customer.includes('"Cache-Control": "private, no-store"'));
});


test("salon branding URLs must point to the salon's own uploaded assets", () => {
  const validation = fs.readFileSync("src/lib/validation.ts", "utf8");
  const settings = fs.readFileSync("src/app/api/dashboard/business-settings/route.ts", "utf8");
  const staff = fs.readFileSync("src/app/api/dashboard/staff/route.ts", "utf8");
  assert.ok(validation.includes("salon-assets"));
  assert.ok(validation.includes("configured.origin === asset.origin") || validation.includes("asset.origin === configured.origin"));
  assert.ok(validation.includes("salonAssetUrlSchemaForBusiness"));
  assert.ok(validation.includes('pathname.split("/")[6]'));
  assert.ok(settings.includes("settingsSchema(ctx.business.id).safeParse(body)"));
  assert.ok(staff.includes("staffSchemaForBusiness(business.id).safeParse(body)"));
  assert.ok(staff.includes("staffSchemaForBusiness(business.id).partial().safeParse(body)"));
});

test("Book another resets the previous exact-time selection and stale availability", () => {
  const flow = fs.readFileSync("src/components/PublicBookingFlow.tsx", "utf8");
  const button = flow.slice(flow.indexOf("{t.booking.bookAnother}"));
  const handler = flow.slice(flow.lastIndexOf("onClick={() => {", flow.indexOf("{t.booking.bookAnother}")), flow.indexOf("{t.booking.bookAnother}"));
  assert.ok(handler.includes('setSelectedTime("")'));
  assert.ok(handler.includes("setSelectedSlot(null)"));
  assert.ok(handler.includes("setSlots([])"));
  assert.ok(button.length > 0);
});

test("email reminders cannot be enabled before delivery infrastructure is configured", () => {
  const route = fs.readFileSync("src/app/api/dashboard/business-settings/route.ts", "utf8");
  const appearance = fs.readFileSync("src/app/dashboard/appearance/page.tsx", "utf8");
  assert.ok(route.includes("EMAIL_REMINDERS_NOT_CONFIGURED"));
  assert.ok(route.includes("!process.env.CRON_SECRET"));
  assert.ok(route.includes("!process.env.RESEND_API_KEY"));
  assert.ok(route.includes("!process.env.RESEND_FROM_EMAIL"));
  assert.ok(route.includes("process.env.EMAIL_REMINDERS_SCHEDULER_ENABLED !== \"true\""));
  assert.ok(appearance.includes("Email reminders are not ready yet"));
});

test("staff invitations cannot overwrite an existing link or leave unlinked auth users intentionally", () => {
  const route = fs.readFileSync("src/app/api/dashboard/staff/invite/route.ts", "utf8");
  assert.ok(route.includes('.is("auth_user_id", null)'));
  assert.ok(route.includes("admin.auth.admin.deleteUser(data.user.id)"));
  assert.ok(route.includes("ALREADY_INVITED"));
});


test("Next image optimization is limited to this project's public salon asset bucket", () => {
  const helper = fs.readFileSync("src/lib/images.ts", "utf8");
  const config = fs.readFileSync("next.config.ts", "utf8");
  assert.ok(helper.includes("url.origin === configured.origin"));
  assert.ok(helper.includes("salon-assets"));
  assert.ok(config.includes('hostname: supabaseImageHostname'));
  assert.ok(config.includes('pathname: "/storage/v1/object/public/salon-assets/**"'));
  assert.ok(!config.includes('hostname: "*.supabase.co"'));
});


test("salon booking notices and cancellation policies configured by owners are shown to customers", () => {
  const page = fs.readFileSync("src/app/book/[slug]/page.tsx", "utf8");
  const flow = fs.readFileSync("src/components/PublicBookingFlow.tsx", "utf8");
  assert.ok(page.includes("booking_notice: business.booking_notice"));
  assert.ok(page.includes("cancellation_policy: business.cancellation_policy"));
  assert.ok(flow.includes("business.booking_notice"));
  assert.ok(flow.includes("business.cancellation_policy"));
  assert.ok(flow.includes("Cancellation & late policy"));
});


test("public booking form locks selection and blocks duplicate submissions while a booking is in flight", () => {
  const flow = fs.readFileSync("src/components/PublicBookingFlow.tsx", "utf8");
  assert.ok(flow.includes("const submittingRef = useRef(false)"));
  assert.ok(flow.includes("submittingRef.current || !selectedService || !selectedSlot"));
  assert.ok(flow.includes("submittingRef.current = false"));
  assert.ok(flow.includes("disabled={submitting}"));
});


test("public booking API and form use a stable idempotency key for same-payload retries", () => {
  const route = fs.readFileSync("src/app/api/public/book/route.ts", "utf8");
  const flow = fs.readFileSync("src/components/PublicBookingFlow.tsx", "utf8");
  const validation = fs.readFileSync("src/lib/validation.ts", "utf8");
  assert.ok(route.includes('create_public_booking_idempotent'));
  assert.ok(route.includes('p_idempotency_key: parsed.data.idempotency_key'));
  assert.ok(validation.includes('idempotency_key: z.string().uuid()'));
  assert.ok(flow.includes('idempotencyRef.current.signature !== signature'));
  assert.ok(flow.includes('crypto.randomUUID()'));
});


test("changing the selected specialist clears stale availability while the new schedule loads", () => {
  const flow = fs.readFileSync("src/components/PublicBookingFlow.tsx", "utf8");
  const start = flow.indexOf("{eligibleStaff.map");
  const selection = flow.slice(start, flow.indexOf("</section>", start));
  assert.ok(selection.includes("if (selectedStaffId === member.id) return"));
  assert.ok(selection.includes("setSelectedSlot(null)"));
  assert.ok(selection.includes("setSlots([])"));
  assert.ok(selection.includes("setLoadingSlots(Boolean(selectedServiceId && selectedDate && selectedTime))"));
});
