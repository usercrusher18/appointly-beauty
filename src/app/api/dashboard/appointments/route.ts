import { readJsonBody } from "@/lib/http";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getAuthenticatedBusiness } from "@/lib/auth-business";
import { manualAppointmentSchema } from "@/lib/validation";

const minutePrecisionDateTimeSchema = z.string().datetime().refine((value) => {
  const instant = new Date(value);
  return instant.getUTCSeconds() === 0 && instant.getUTCMilliseconds() === 0;
}, { message: "Appointment time must be minute-precision" });

const patchAppointmentSchema = z
  .object({
    id: z.string().uuid(),
    status: z.enum(["pending", "confirmed", "completed", "cancelled", "no_show"]).optional(),
    staff_id: z.string().uuid().nullable().optional(),
    notes: z.string().trim().max(500).nullable().optional(),
    start_at: minutePrecisionDateTimeSchema.optional(),
    end_at: minutePrecisionDateTimeSchema.optional(),
  })
  .refine((d) => (!d.start_at && !d.end_at) || (d.start_at && d.end_at && d.end_at > d.start_at), {
    message: "Both start_at and end_at are required with end_at > start_at",
  });

export async function GET(request: NextRequest) {
  const ctx = await getAuthenticatedBusiness();
  if (!ctx) return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });

  const { supabase, business } = ctx;
  const { searchParams } = new URL(request.url);
  const staffId = searchParams.get("staffId");
  const status = searchParams.get("status");
  const from = searchParams.get("from");
  const to = searchParams.get("to");

  let query = supabase
    .from("appointments")
    .select(
      "*, service:services(id, name, duration_minutes, price_minor), customer:customers(id, full_name, phone, email), staff:staff(id, display_name, full_name)"
    )
    .eq("business_id", business.id)
    .order("start_at", { ascending: true });

  if (staffId && staffId !== "all") query = query.eq("staff_id", staffId);
  if (status && status !== "all") query = query.eq("status", status);
  if (from) query = query.gte("start_at", from);
  if (to) query = query.lte("start_at", to);

  const { data, error } = await query;
  if (error) {
    return NextResponse.json({ error: "SERVER_ERROR" }, { status: 500 });
  }

  return NextResponse.json({ appointments: data || [] });
}

export async function POST(request: NextRequest) {
  const ctx = await getAuthenticatedBusiness();
  if (!ctx) return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });

  const { supabase, business } = ctx;
  const bodyResult = await readJsonBody(request);
  if (!bodyResult.ok) {
    return NextResponse.json(
      { error: bodyResult.status === 413 ? "PAYLOAD_TOO_LARGE" : "VALIDATION" },
      { status: bodyResult.status, headers: { "Cache-Control": "no-store" } }
    );
  }
  const body = bodyResult.data;
  const parsed = manualAppointmentSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "VALIDATION", details: parsed.error.flatten() }, { status: 400 });
  }

  // Verify service belongs to business
  const { data: service, error: svcErr } = await supabase
    .from("services")
    .select("id, duration_minutes, price_minor")
    .eq("id", parsed.data.service_id)
    .eq("business_id", business.id)
    .maybeSingle();

  if (svcErr) return NextResponse.json({ error: "SERVER_ERROR" }, { status: 500 });
  if (!service) {
    return NextResponse.json({ error: "SERVICE_NOT_FOUND" }, { status: 404 });
  }

  // Verify staff belongs to business, is active, and is assigned to this service
  if (parsed.data.staff_id) {
    const { data: staff, error: staffErr } = await supabase
      .from("staff")
      .select("id, is_active")
      .eq("id", parsed.data.staff_id)
      .eq("business_id", business.id)
      .maybeSingle();

    if (staffErr) return NextResponse.json({ error: "SERVER_ERROR" }, { status: 500 });
    if (!staff) {
      return NextResponse.json({ error: "STAFF_NOT_FOUND" }, { status: 404 });
    }
    if (!staff.is_active) {
      return NextResponse.json({ error: "STAFF_NOT_AVAILABLE_FOR_SERVICE" }, { status: 409 });
    }

    const { data: assignment, error: assignErr } = await supabase
      .from("staff_services")
      .select("staff_id")
      .eq("business_id", business.id)
      .eq("staff_id", parsed.data.staff_id)
      .eq("service_id", service.id)
      .maybeSingle();

    if (assignErr) return NextResponse.json({ error: "SERVER_ERROR" }, { status: 500 });
    if (!assignment) {
      return NextResponse.json({ error: "STAFF_NOT_AVAILABLE_FOR_SERVICE" }, { status: 409 });
    }
  }

  // Upsert customer
  const { data: customer, error: custError } = await supabase
    .from("customers")
    .upsert(
      {
        business_id: business.id,
        full_name: parsed.data.customer_name,
        phone: parsed.data.customer_phone,
        email: parsed.data.customer_email || null,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "business_id,phone" }
    )
    .select("id")
    .single();

  if (custError || !customer) {
    return NextResponse.json({ error: "SERVER_ERROR" }, { status: 500 });
  }

  const startAt = new Date(parsed.data.start_at);
  const endAt = new Date(startAt.getTime() + service.duration_minutes * 60_000);

  const { data: created, error } = await supabase
    .from("appointments")
    .insert({
      business_id: business.id,
      service_id: service.id,
      customer_id: customer.id,
      staff_id: parsed.data.staff_id || null,
      start_at: startAt.toISOString(),
      end_at: endAt.toISOString(),
      status: "confirmed",
      price_minor: service.price_minor,
      notes: parsed.data.notes || null,
      source: "dashboard",
    })
    .select("*")
    .single();

  if (error) {
    if (error.code === "23P01") {
      return NextResponse.json({ error: "CONFLICT" }, { status: 409 });
    }
    if (error.message === "BOOKING_LIMIT_REACHED") {
      return NextResponse.json({ error: "BOOKING_LIMIT_REACHED" }, { status: 409 });
    }
    return NextResponse.json({ error: "SERVER_ERROR" }, { status: 500 });
  }

  return NextResponse.json({ appointment: created }, { status: 201 });
}

export async function PATCH(request: NextRequest) {
  const ctx = await getAuthenticatedBusiness();
  if (!ctx) return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });

  const { supabase, business } = ctx;
  const bodyResult = await readJsonBody(request);
  if (!bodyResult.ok) {
    return NextResponse.json(
      { error: bodyResult.status === 413 ? "PAYLOAD_TOO_LARGE" : "VALIDATION" },
      { status: bodyResult.status, headers: { "Cache-Control": "no-store" } }
    );
  }
  const body = bodyResult.data;
  const parsed = patchAppointmentSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "VALIDATION", details: parsed.error.flatten() }, { status: 400 });
  }

  const { id, status, staff_id, notes, start_at, end_at } = parsed.data;

  // Verify appointment exists and belongs to this business
  const { data: existing, error: fetchErr } = await supabase
    .from("appointments")
    .select("id, service_id")
    .eq("id", id)
    .eq("business_id", business.id)
    .maybeSingle();

  if (fetchErr) return NextResponse.json({ error: "SERVER_ERROR" }, { status: 500 });
  if (!existing) {
    return NextResponse.json({ error: "APPOINTMENT_NOT_FOUND" }, { status: 404 });
  }

  // Verify staff_id belongs to this business, is active, and is assigned to this appointment's service
  if (staff_id) {
    const { data: staff, error: staffErr } = await supabase
      .from("staff")
      .select("id, is_active")
      .eq("id", staff_id)
      .eq("business_id", business.id)
      .maybeSingle();

    if (staffErr) return NextResponse.json({ error: "SERVER_ERROR" }, { status: 500 });
    if (!staff) {
      return NextResponse.json({ error: "STAFF_NOT_FOUND" }, { status: 404 });
    }
    if (!staff.is_active) {
      return NextResponse.json({ error: "STAFF_NOT_AVAILABLE_FOR_SERVICE" }, { status: 409 });
    }

    const { data: assignment, error: assignErr } = await supabase
      .from("staff_services")
      .select("staff_id")
      .eq("business_id", business.id)
      .eq("staff_id", staff_id)
      .eq("service_id", existing.service_id)
      .maybeSingle();

    if (assignErr) return NextResponse.json({ error: "SERVER_ERROR" }, { status: 500 });
    if (!assignment) {
      return NextResponse.json({ error: "STAFF_NOT_AVAILABLE_FOR_SERVICE" }, { status: 409 });
    }
  }

  const allowedUpdates: Record<string, unknown> = {
    updated_at: new Date().toISOString(),
  };
  if (status !== undefined) allowedUpdates.status = status;
  if (staff_id !== undefined) allowedUpdates.staff_id = staff_id;
  if (notes !== undefined) allowedUpdates.notes = notes;
  if (start_at && end_at) {
    allowedUpdates.start_at = start_at;
    allowedUpdates.end_at = end_at;
  }

  const { data: updated, error } = await supabase
    .from("appointments")
    .update(allowedUpdates)
    .eq("id", id)
    .eq("business_id", business.id)
    .select("id")
    .maybeSingle();

  if (error) {
    if (error.code === "23P01") {
      return NextResponse.json({ error: "CONFLICT" }, { status: 409 });
    }
    return NextResponse.json({ error: "SERVER_ERROR" }, { status: 500 });
  }

  if (!updated) {
    return NextResponse.json({ error: "APPOINTMENT_NOT_FOUND" }, { status: 404 });
  }

  return NextResponse.json({ ok: true });
}
