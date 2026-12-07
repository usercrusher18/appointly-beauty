import { readJsonBody } from "@/lib/http";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getAuthenticatedBusiness } from "@/lib/auth-business";
import { salonAssetUrlSchemaForBusiness, staffSchema } from "@/lib/validation";

const uuidSchema = z.string().uuid();

const DEFAULT_WEEK = Array.from({ length: 7 }, (_, weekday) => ({
  weekday,
  is_open: weekday !== 0, // Mon-Sat open by default, Sunday closed
  open_time: "09:00",
  close_time: "19:00",
  break_start: "13:00",
  break_end: "14:00",
}));

const staffSchemaForBusiness = (businessId: string) => staffSchema.extend({
  avatar_url: salonAssetUrlSchemaForBusiness(businessId).nullable().optional().or(z.literal("")),
});

export async function GET() {
  const ctx = await getAuthenticatedBusiness();
  if (!ctx) return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });

  const { supabase, business } = ctx;

  const [
    { data: staff, error: staffErr },
    { data: hours, error: hoursErr },
    { data: assignments, error: assignErr },
  ] = await Promise.all([
    supabase
      .from("staff")
      .select("*")
      .eq("business_id", business.id)
      .order("display_order", { ascending: true })
      .order("created_at", { ascending: true }),
    supabase
      .from("staff_working_hours")
      .select("*")
      .eq("business_id", business.id)
      .order("weekday", { ascending: true }),
    supabase
      .from("staff_services")
      .select("staff_id, service_id")
      .eq("business_id", business.id),
  ]);

  if (staffErr || hoursErr || assignErr) {
    return NextResponse.json({ error: "SERVER_ERROR" }, { status: 500 });
  }

  const enriched = (staff || []).map((member) => ({
    ...member,
    working_hours: (hours || []).filter((h) => h.staff_id === member.id),
    service_ids: (assignments || [])
      .filter((a) => a.staff_id === member.id)
      .map((a) => a.service_id),
  }));

  return NextResponse.json({ staff: enriched });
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
  const body = bodyResult.data as Record<string, unknown>;
  const parsed = staffSchemaForBusiness(business.id).safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "VALIDATION", details: parsed.error.flatten() }, { status: 400 });
  }

  const { working_hours, service_ids, ...staffData } = parsed.data;
  const uniqueServiceIds = service_ids ? Array.from(new Set(service_ids)) : [];

  // Strict pre-validation: reject if any service_id does not belong to this business
  if (uniqueServiceIds.length > 0) {
    const { data: validServices, error: svcErr } = await supabase
      .from("services")
      .select("id")
      .eq("business_id", business.id)
      .in("id", uniqueServiceIds);

    if (svcErr) return NextResponse.json({ error: "SERVER_ERROR" }, { status: 500 });
    if (!validServices || validServices.length !== uniqueServiceIds.length) {
      return NextResponse.json({ error: "INVALID_SERVICE_IDS" }, { status: 400 });
    }
  }

  const hoursPayload = (working_hours || DEFAULT_WEEK).map((wh) => ({
    weekday: wh.weekday,
    is_open: wh.is_open,
    open_time: wh.open_time,
    close_time: wh.close_time,
    break_start: wh.is_open ? wh.break_start || null : null,
    break_end: wh.is_open ? wh.break_end || null : null,
  }));

  const { data: created, error } = await supabase.rpc("create_staff_atomic", {
    p_business_id: business.id,
    p_full_name: staffData.full_name,
    p_display_name: staffData.display_name,
    p_phone: staffData.phone || null,
    p_email: staffData.email || null,
    p_bio: staffData.bio || null,
    p_avatar_url: staffData.avatar_url || null,
    p_is_active: staffData.is_active,
    p_display_order: staffData.display_order,
    p_working_hours: hoursPayload,
    p_service_ids: uniqueServiceIds,
  });

  if (error) {
    if (error.message === "INVALID_SERVICE_IDS") {
      return NextResponse.json({ error: "INVALID_SERVICE_IDS" }, { status: 400 });
    }
    if (error.message === "STAFF_LIMIT_REACHED") {
      return NextResponse.json({ error: "STAFF_LIMIT_REACHED" }, { status: 409 });
    }
    if (error.message === "UNAUTHORIZED") {
      return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });
    }
    return NextResponse.json({ error: "SERVER_ERROR" }, { status: 500 });
  }

  return NextResponse.json({ staff: created }, { status: 201 });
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
  const body = bodyResult.data as Record<string, unknown>;
  const idParsed = uuidSchema.safeParse(body?.id);
  if (!idParsed.success) {
    return NextResponse.json({ error: "VALIDATION" }, { status: 400 });
  }
  const staffId = idParsed.data;

  const parsed = staffSchemaForBusiness(business.id).partial().safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "VALIDATION", details: parsed.error.flatten() }, { status: 400 });
  }

  const { working_hours, service_ids, ...staffFields } = parsed.data;
  const replaceServices = service_ids !== undefined;
  const uniqueServiceIds = service_ids ? Array.from(new Set(service_ids)) : [];

  // Strict pre-validation: reject if any service_id does not belong to this business
  if (replaceServices && uniqueServiceIds.length > 0) {
    const { data: validServices, error: svcErr } = await supabase
      .from("services")
      .select("id")
      .eq("business_id", business.id)
      .in("id", uniqueServiceIds);

    if (svcErr) return NextResponse.json({ error: "SERVER_ERROR" }, { status: 500 });
    if (!validServices || validServices.length !== uniqueServiceIds.length) {
      return NextResponse.json({ error: "INVALID_SERVICE_IDS" }, { status: 400 });
    }
  }

  const hoursPayload = working_hours
    ? working_hours.map((wh) => ({
        weekday: wh.weekday,
        is_open: wh.is_open,
        open_time: wh.open_time,
        close_time: wh.close_time,
        break_start: wh.is_open ? wh.break_start || null : null,
        break_end: wh.is_open ? wh.break_end || null : null,
      }))
    : null;

  const { error } = await supabase.rpc("update_staff_atomic", {
    p_business_id: business.id,
    p_staff_id: staffId,
    p_patch: staffFields,
    p_working_hours: hoursPayload,
    p_replace_services: replaceServices,
    p_service_ids: uniqueServiceIds,
  });

  if (error) {
    if (error.message === "STAFF_NOT_FOUND") {
      return NextResponse.json({ error: "STAFF_NOT_FOUND" }, { status: 404 });
    }
    if (error.message === "STAFF_LIMIT_REACHED") {
      return NextResponse.json({ error: "STAFF_LIMIT_REACHED" }, { status: 409 });
    }
    if (error.message === "INVALID_SERVICE_IDS") {
      return NextResponse.json({ error: "INVALID_SERVICE_IDS" }, { status: 400 });
    }
    if (error.message === "UNAUTHORIZED") {
      return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });
    }
    return NextResponse.json({ error: "SERVER_ERROR" }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
