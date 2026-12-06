import { readJsonBody } from "@/lib/http";
import { NextRequest, NextResponse } from "next/server";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { publicBookingSchema } from "@/lib/validation";
import { checkRateLimit, getTrustedClientIp } from "@/lib/rate-limit";
import { getLocalDateString, localDateTimeToUtcMs } from "@/lib/booking/availability";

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
  "CROSS_MIDNIGHT_NOT_SUPPORTED",
  "IDEMPOTENCY_KEY_REUSED",
]);

export async function POST(request: NextRequest) {
  const ip = getTrustedClientIp(request);
  if (!ip) return NextResponse.json({ error: "SERVICE_TEMPORARILY_UNAVAILABLE" }, { status: 503, headers: { "Retry-After": "60", "Cache-Control": "no-store" } });
  const rateLimit = await checkRateLimit(`book:${ip}`, 15, 60_000);
  if (rateLimit === "limited") {
    return NextResponse.json({ error: "RATE_LIMITED" }, { status: 429, headers: { "Retry-After": "60", "Cache-Control": "no-store" } });
  }
  if (rateLimit === "unavailable") {
    return NextResponse.json({ error: "SERVICE_TEMPORARILY_UNAVAILABLE" }, { status: 503, headers: { "Retry-After": "60", "Cache-Control": "no-store" } });
  }

  const bodyResult = await readJsonBody(request);
  if (!bodyResult.ok) {
    return NextResponse.json(
      { error: bodyResult.status === 413 ? "PAYLOAD_TOO_LARGE" : "VALIDATION" },
      { status: bodyResult.status, headers: { "Cache-Control": "no-store" } }
    );
  }
  const body: unknown = bodyResult.data;

  const parsed = publicBookingSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "VALIDATION", details: parsed.error.flatten() }, { status: 400 });
  }

  const admin = createAdminSupabaseClient();
  const { data: businessSettings, error: businessSettingsError } = await admin
    .from("businesses")
    .select("id, booking_enabled, allow_customer_notes, timezone")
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

  const startInstant = new Date(parsed.data.start_at);
  const localDate = getLocalDateString(startInstant, businessSettings.timezone);
  const localTimeParts = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: businessSettings.timezone,
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).formatToParts(startInstant).map((part) => [part.type, part.value])
  );
  const localMinutes = Number(localTimeParts.hour) * 60 + Number(localTimeParts.minute);
  try {
    const canonicalInstant = localDateTimeToUtcMs(localDate, localMinutes, businessSettings.timezone);
    if (canonicalInstant !== startInstant.getTime()) {
      return NextResponse.json({ error: "VALIDATION" }, { status: 400 });
    }
  } catch {
    return NextResponse.json({ error: "VALIDATION" }, { status: 400 });
  }

  const { data, error } = await admin.rpc("create_public_booking_idempotent", {
    p_idempotency_key: parsed.data.idempotency_key,
    p_business_slug: parsed.data.business_slug,
    p_service_id: parsed.data.service_id,
    p_staff_id: parsed.data.staff_id,
    p_start_at: parsed.data.start_at,
    p_customer_name: parsed.data.customer_name,
    p_customer_phone: parsed.data.customer_phone,
    p_notes: businessSettings.allow_customer_notes ? parsed.data.notes ?? null : null,
  });

  if (error) {
    if (error.code === "23P01") {
      return NextResponse.json({ error: "CONFLICT" }, { status: 409 });
    }
    const knownCode = KNOWN_BOOKING_ERRORS.has(error.message) ? error.message : null;
    if (knownCode) {
      const status =
        knownCode === "VALIDATION" || knownCode === "CROSS_MIDNIGHT_NOT_SUPPORTED"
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
  const booking = {
    appointment_id: created.appointment_id,
    assigned_staff_id: created.assigned_staff_id,
    start_at: created.start_at,
    end_at: created.end_at,
    status: created.status,
  };

  // The booking RPC has already committed. A secondary chat lookup failure
  // must not turn a successful booking into a 500 response: clients may retry
  // and customers could otherwise believe their appointment was not created.
  if (appointmentError || !appointment) {
    console.error("[PUBLIC BOOKING] Appointment follow-up lookup failed:", appointmentError?.message || "NOT_FOUND");
    return NextResponse.json({ booking }, { status: 201, headers: { "Cache-Control": "no-store" } });
  }


  const { error: conversationError } = await admin
    .from("customer_conversations")
    .upsert({
      business_id: appointment.business_id,
      customer_id: appointment.customer_id,
      assigned_staff_id: appointment.staff_id,
      last_message_at: new Date().toISOString(),
    }, { onConflict: "business_id,customer_id", ignoreDuplicates: true });
  if (conversationError) {
    console.error("[PUBLIC BOOKING] Conversation initialization failed:", conversationError.message);
  }

  return NextResponse.json({ booking }, { status: 201, headers: { "Cache-Control": "no-store" } });
}
