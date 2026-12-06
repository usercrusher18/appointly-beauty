import { NextRequest, NextResponse } from "next/server";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { computeServiceAvailability, getLocalDateString, getWeekday } from "@/lib/booking/availability";
import { checkRateLimit, getTrustedClientIp } from "@/lib/rate-limit";

export async function GET(request: NextRequest) {
  const ip = getTrustedClientIp(request);
  if (!ip) return NextResponse.json({ error: "SERVICE_TEMPORARILY_UNAVAILABLE" }, { status: 503, headers: { "Retry-After": "60", "Cache-Control": "no-store" } });
  const rateLimit = await checkRateLimit(`avail:${ip}`, 60, 60_000);
  if (rateLimit === "limited") {
    return NextResponse.json({ error: "RATE_LIMITED" }, { status: 429, headers: { "Retry-After": "60", "Cache-Control": "no-store" } });
  }
  if (rateLimit === "unavailable") {
    return NextResponse.json({ error: "SERVICE_TEMPORARILY_UNAVAILABLE" }, { status: 503, headers: { "Retry-After": "60", "Cache-Control": "no-store" } });
  }

  const { searchParams } = new URL(request.url);
  const slug = searchParams.get("slug");
  const serviceId = searchParams.get("serviceId");
  const staffId = searchParams.get("staffId") || null; // null = "Any available specialist"
  const dateStr = searchParams.get("date"); // "YYYY-MM-DD"
  const requestedTime = searchParams.get("time"); // optional exact local time, "HH:MM"

  if (requestedTime !== null && !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(requestedTime)) {
    return NextResponse.json({ error: "VALIDATION" }, { status: 400 });
  }

  if (!slug || !serviceId || !dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    return NextResponse.json({ error: "VALIDATION" }, { status: 400 });
  }

  const parsedDate = new Date(`${dateStr}T00:00:00.000Z`);
  if (!Number.isFinite(parsedDate.getTime()) || parsedDate.toISOString().slice(0, 10) !== dateStr) {
    return NextResponse.json({ error: "VALIDATION" }, { status: 400 });
  }

  const admin = createAdminSupabaseClient();

  const { data: business, error: businessError } = await admin
    .from("businesses")
    .select("id, timezone, slot_interval_minutes, booking_lead_time_minutes, max_advance_days, is_active, booking_enabled")
    .eq("slug", slug)
    .eq("is_active", true)
    .maybeSingle();

  if (businessError) return NextResponse.json({ error: "SERVER_ERROR" }, { status: 503, headers: { "Cache-Control": "no-store" } });
  if (!business) {
    return NextResponse.json({ error: "BUSINESS_NOT_FOUND" }, { status: 404 });
  }
  if (!business.booking_enabled) {
    return NextResponse.json({ slots: [], error: "BOOKING_PAUSED" }, { status: 403 });
  }

  // Enforce max_advance_days and reject past dates in business timezone
  const todayLocal = getLocalDateString(new Date(), business.timezone);
  const maxDate = new Date(`${todayLocal}T00:00:00Z`);
  maxDate.setUTCDate(maxDate.getUTCDate() + business.max_advance_days);
  const maxDateStr = maxDate.toISOString().slice(0, 10);
  if (dateStr < todayLocal || dateStr > maxDateStr) {
    return NextResponse.json({ slots: [] });
  }

  const { data: service, error: serviceError } = await admin
    .from("services")
    .select("id, duration_minutes, is_active")
    .eq("id", serviceId)
    .eq("business_id", business.id)
    .eq("is_active", true)
    .maybeSingle();

  if (serviceError) return NextResponse.json({ error: "SERVER_ERROR" }, { status: 503, headers: { "Cache-Control": "no-store" } });
  if (!service) {
    return NextResponse.json({ error: "SERVICE_NOT_FOUND" }, { status: 404 });
  }

  const weekday = getWeekday(dateStr);

  // Fetch active staff assigned to this service
  const { data: assignedStaff, error: assignedStaffError } = await admin
    .from("staff_services")
    .select("staff_id, staff!inner(id, is_active, display_order)")
    .eq("business_id", business.id)
    .eq("service_id", service.id)
    .eq("staff.is_active", true);

  if (assignedStaffError) return NextResponse.json({ error: "SERVER_ERROR" }, { status: 503, headers: { "Cache-Control": "no-store" } });
  const staffIds = (assignedStaff || []).map((row: { staff_id: string }) => row.staff_id);
  if (staffId && !staffIds.includes(staffId)) return NextResponse.json({ error: "STAFF_NOT_AVAILABLE_FOR_SERVICE" }, { status: 409 });

  // Fetch non-PII appointment time ranges around the requested date (+/- 1 day buffer for timezone)
  const dayStart = new Date(`${dateStr}T00:00:00Z`);
  dayStart.setUTCDate(dayStart.getUTCDate() - 1);
  const dayEnd = new Date(`${dateStr}T23:59:59Z`);
  dayEnd.setUTCDate(dayEnd.getUTCDate() + 1);

  if (staffIds.length > 0) {
    const [{ data: staffHours, error: staffHoursError }, { data: staffAppointments, error: staffAppointmentsError }] = await Promise.all([
      admin
        .from("staff_working_hours")
        .select("staff_id, weekday, is_open, open_time, close_time, break_start, break_end")
        .eq("business_id", business.id)
        .eq("weekday", weekday)
        .in("staff_id", staffIds),
      admin
        .from("appointments")
        .select("staff_id, start_at, end_at, status")
        .eq("business_id", business.id)
        .in("staff_id", staffIds)
        .in("status", ["pending", "confirmed"])
        .gte("end_at", dayStart.toISOString())
        .lte("start_at", dayEnd.toISOString()),
    ]);

    if (staffHoursError || staffAppointmentsError) return NextResponse.json({ error: "SERVER_ERROR" }, { status: 503, headers: { "Cache-Control": "no-store" } });

    const staffSchedules = staffIds.map((id) => ({
      staffId: id,
      workingHours: (staffHours || []).find((h) => h.staff_id === id) || null,
      appointments: (staffAppointments || []).filter((a) => a.staff_id === id),
    }));

    const slots = computeServiceAvailability({
      dateStr,
      durationMinutes: service.duration_minutes,
      slotIntervalMinutes: requestedTime ? 1 : business.slot_interval_minutes,
      leadTimeMinutes: business.booking_lead_time_minutes,
      timeZone: business.timezone,
      selectedStaffId: staffId,
      staffSchedules,
    });

    return NextResponse.json({
      slots: requestedTime ? slots.filter((slot) => slot.time === requestedTime) : slots,
    }, { headers: { "Cache-Control": "no-store" } });
  }

  // Legacy single-calendar business (no staff assigned to service)
  const [{ data: bizHours, error: bizHoursError }, { data: legacyAppointments, error: legacyAppointmentsError }] = await Promise.all([
    admin
      .from("business_working_hours")
      .select("weekday, is_open, open_time, close_time, break_start, break_end")
      .eq("business_id", business.id)
      .eq("weekday", weekday)
      .maybeSingle(),
    admin
      .from("appointments")
      .select("start_at, end_at, status")
      .eq("business_id", business.id)
      .is("staff_id", null)
      .in("status", ["pending", "confirmed"])
      .gte("end_at", dayStart.toISOString())
      .lte("start_at", dayEnd.toISOString()),
  ]);

  if (bizHoursError || legacyAppointmentsError) return NextResponse.json({ error: "SERVER_ERROR" }, { status: 503, headers: { "Cache-Control": "no-store" } });

  const slots = computeServiceAvailability({
    dateStr,
    durationMinutes: service.duration_minutes,
    slotIntervalMinutes: requestedTime ? 1 : business.slot_interval_minutes,
    leadTimeMinutes: business.booking_lead_time_minutes,
    timeZone: business.timezone,
    selectedStaffId: null,
    staffSchedules: [],
    businessWorkingHours: bizHours || null,
    legacyAppointments: legacyAppointments || [],
  });

  return NextResponse.json({
    slots: requestedTime ? slots.filter((slot) => slot.time === requestedTime) : slots,
  }, { headers: { "Cache-Control": "no-store" } });
}
