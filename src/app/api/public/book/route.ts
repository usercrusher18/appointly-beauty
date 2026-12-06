import { NextRequest, NextResponse } from "next/server";
import { createCustomerAccessToken } from "@/lib/customer-portal";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { publicBookingSchema } from "@/lib/validation";
import { checkRateLimit } from "@/lib/rate-limit";

const KNOWN_BOOKING_ERRORS = new Set([
  "VALIDATION",
  "BUSINESS_NOT_FOUND",
  "BOOKING_PAUSED",
  "BOOKING_LIMIT_REACHED",
  "SERVICE_NOT_FOUND",
  "STAFF_NOT_AVAILABLE_FOR_SERVICE",
  "OUTSIDE_WORKING_HOURS",
  "DURING_BREAK_TIME",
  "NO_STAFF_AVAILABLE",
  "LEAD_TIME_VIOLATION",
  "MAX_ADVANCE_DAYS_EXCEEDED",
]);

export async function POST(request: NextRequest) {
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  if (!checkRateLimit(`book:${ip}`, 15, 60_000)) {
    return NextResponse.json({ error: "RATE_LIMITED" }, { status: 429 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "VALIDATION" }, { status: 400 });
  }

  const parsed = publicBookingSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "VALIDATION", details: parsed.error.flatten() }, { status: 400 });
  }

  const admin = createAdminSupabaseClient();
  const { data: businessSettings, error: businessSettingsError } = await admin
    .from("businesses")
    .select("id, booking_enabled, allow_customer_notes")
    .eq("slug", parsed.data.business_slug)
    .eq("is_active", true)
    .maybeSingle();

  if (businessSettingsError) {
    return NextResponse.json({ error: "SERVER_ERROR" }, { status: 500 });
  }
  if (!businessSettings) {
    return NextResponse.json({ error: "BUSINESS_NOT_FOUND" }, { status: 404 });
  }
  if (!businessSettings.booking_enabled) {
    return NextResponse.json({ error: "BOOKING_PAUSED" }, { status: 403 });
  }

  const { data, error } = await admin.rpc("create_public_booking", {
    p_business_slug: parsed.data.business_slug,
    p_service_id: parsed.data.service_id,
    p_staff_id: parsed.data.staff_id,
    p_start_at: parsed.data.start_at,
    p_customer_name: parsed.data.customer_name,
    p_customer_phone: parsed.data.customer_phone,
    p_notes: businessSettings.allow_customer_notes ? parsed.data.notes ?? null : null,
  });

  if (error) {
    // PostgreSQL exclusion_violation (23P01) -> concurrent double booking
    if (error.code === "23P01") {
      return NextResponse.json({ error: "CONFLICT" }, { status: 409 });
    }
    const knownCode = KNOWN_BOOKING_ERRORS.has(error.message) ? error.message : null;
    if (knownCode) {
      const status =
        knownCode === "VALIDATION"
          ? 400
          : knownCode === "BUSINESS_NOT_FOUND" || knownCode === "SERVICE_NOT_FOUND"
          ? 404
          : 409;
      return NextResponse.json({ error: knownCode }, { status });
    }
    return NextResponse.json({ error: "SERVER_ERROR" }, { status: 500 });
  }

  const created = Array.isArray(data) ? data[0] : data;
  if (!created?.appointment_id) {
    return NextResponse.json({ error: "SERVER_ERROR" }, { status: 500 });
  }

  const { data: appointment, error: appointmentError } = await admin
    .from("appointments")
    .select("business_id, customer_id, staff_id")
    .eq("id", created.appointment_id)
    .maybeSingle();
  if (appointmentError || !appointment) {
    return NextResponse.json({ error: "SERVER_ERROR" }, { status: 500 });
  }

  if (parsed.data.customer_email) {
    const { error: emailError } = await admin.from("customers")
      .update({ email: parsed.data.customer_email.trim(), updated_at: new Date().toISOString() })
      .eq("id", appointment.customer_id)
      .eq("business_id", appointment.business_id);
    if (emailError) console.error("[PUBLIC BOOKING] Customer email update failed:", emailError.message);
  }

  const { token, tokenHash } = createCustomerAccessToken();
  const expiresAt = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString();
  const { error: tokenError } = await admin.from("customer_portal_tokens").insert({
    token_hash: tokenHash,
    business_id: appointment.business_id,
    customer_id: appointment.customer_id,
    expires_at: expiresAt,
  });
  if (tokenError) {
    return NextResponse.json({ error: "SERVER_ERROR" }, { status: 500 });
  }

  const { error: conversationError } = await admin
    .from("customer_conversations")
    .upsert({
      business_id: appointment.business_id,
      customer_id: appointment.customer_id,
      assigned_staff_id: appointment.staff_id,
      last_message_at: new Date().toISOString(),
    }, { onConflict: "business_id,customer_id" });
  if (conversationError) {
    console.error("[PUBLIC BOOKING] Conversation initialization failed:", conversationError.message);
  }

  return NextResponse.json({
    booking: {
      appointment_id: created.appointment_id,
      assigned_staff_id: created.assigned_staff_id,
      start_at: created.start_at,
      end_at: created.end_at,
      status: created.status,
    },
    access_token: token,
  }, { status: 201 });
}

/* duplicate-block-marker */
  if (appointmentError || !appointment) {
    return NextResponse.json({ error: "SERVER_ERROR" }, { status: 500 });
  }

  const { token, tokenHash } = createCustomerAccessToken();
  const expiresAt = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString();
  const { error: tokenError } = await admin.from("customer_portal_tokens").insert({
    token_hash: tokenHash,
    business_id: appointment.business_id,
    customer_id: appointment.customer_id,
    expires_at: expiresAt,
  });
  if (tokenError) {
    return NextResponse.json({ error: "SERVER_ERROR" }, { status: 500 });
  }

  const { error: conversationError } = await admin
    .from("customer_conversations")
    .upsert({
      business_id: appointment.business_id,
      customer_id: appointment.customer_id,
      assigned_staff_id: appointment.staff_id,
      last_message_at: new Date().toISOString(),
    }, { onConflict: "business_id,customer_id" });
  if (conversationError) {
    // The booking and access token remain valid; the conversation is created on first message.
    console.error("[PUBLIC BOOKING] Conversation initialization failed:", conversationError.message);
  }

  return NextResponse.json({
    booking: {
      appointment_id: created.appointment_id,
      assigned_staff_id: created.assigned_staff_id,
      start_at: created.start_at,
      end_at: created.end_at,
      status: created.status,
    },
    access_token: token,
  }, { status: 201 });
}
  if (appointmentError || !appointment) {
    return NextResponse.json({ error: "SERVER_ERROR" }, { status: 500 });
  }

  const { token, tokenHash } = createCustomerAccessToken();
  const expiresAt = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString();
  const { error: tokenError } = await admin.from("customer_portal_tokens").insert({
    token_hash: tokenHash,
    business_id: appointment.business_id,
    customer_id: appointment.customer_id,
    expires_at: expiresAt,
  });
  if (tokenError) {
    return NextResponse.json({ error: "SERVER_ERROR" }, { status: 500 });
  }

  const { error: conversationError } = await admin
    .from("customer_conversations")
    .upsert({
      business_id: appointment.business_id,
      customer_id: appointment.customer_id,
      assigned_staff_id: appointment.staff_id,
      last_message_at: new Date().toISOString(),
    }, { onConflict: "business_id,customer_id" });
  if (conversationError) {
    // The booking and access token remain valid; the conversation is created on first message.
    console.error("[PUBLIC BOOKING] Conversation initialization failed:", conversationError.message);
  }

  return NextResponse.json({
    booking: {
      appointment_id: created.appointment_id,
      assigned_staff_id: created.assigned_staff_id,
      start_at: created.start_at,
      end_at: created.end_at,
      status: created.status,
    },
    access_token: token,
  }, { status: 201 });
}
