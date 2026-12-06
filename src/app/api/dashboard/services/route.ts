import { readJsonBody } from "@/lib/http";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getAuthenticatedBusiness } from "@/lib/auth-business";
import { serviceSchema } from "@/lib/validation";

const uuidSchema = z.string().uuid();

export async function GET() {
  const ctx = await getAuthenticatedBusiness();
  if (!ctx) return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });

  const { supabase, business } = ctx;

  const [{ data: services, error: svcErr }, { data: assignments, error: assignErr }] = await Promise.all([
    supabase
      .from("services")
      .select("*")
      .eq("business_id", business.id)
      .order("display_order", { ascending: true })
      .order("created_at", { ascending: true }),
    supabase
      .from("staff_services")
      .select("staff_id, service_id")
      .eq("business_id", business.id),
  ]);

  if (svcErr || assignErr) {
    return NextResponse.json({ error: "SERVER_ERROR" }, { status: 500 });
  }

  const enriched = (services || []).map((svc) => ({
    ...svc,
    staff_ids: (assignments || [])
      .filter((a) => a.service_id === svc.id)
      .map((a) => a.staff_id),
  }));

  return NextResponse.json({ services: enriched });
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
  const parsed = serviceSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "VALIDATION", details: parsed.error.flatten() }, { status: 400 });
  }

  const { staff_ids, ...svcData } = parsed.data;
  const uniqueStaffIds = staff_ids ? Array.from(new Set(staff_ids)) : [];

  // Strict pre-validation: reject if any staff_id does not belong to this business
  if (uniqueStaffIds.length > 0) {
    const { data: validStaff, error: staffErr } = await supabase
      .from("staff")
      .select("id")
      .eq("business_id", business.id)
      .in("id", uniqueStaffIds);

    if (staffErr) return NextResponse.json({ error: "SERVER_ERROR" }, { status: 500 });
    if (!validStaff || validStaff.length !== uniqueStaffIds.length) {
      return NextResponse.json({ error: "INVALID_STAFF_IDS" }, { status: 400 });
    }
  }

  const { data: created, error } = await supabase.rpc("create_service_atomic", {
    p_business_id: business.id,
    p_name: svcData.name,
    p_description: svcData.description || null,
    p_duration_minutes: svcData.duration_minutes,
    p_price_minor: svcData.price_minor,
    p_is_active: svcData.is_active,
    p_staff_ids: uniqueStaffIds,
  });

  if (error) {
    if (error.message === "INVALID_STAFF_IDS") {
      return NextResponse.json({ error: "INVALID_STAFF_IDS" }, { status: 400 });
    }
    if (error.message === "UNAUTHORIZED") {
      return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });
    }
    return NextResponse.json({ error: "SERVER_ERROR" }, { status: 500 });
  }

  return NextResponse.json({ service: created }, { status: 201 });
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
  const serviceId = idParsed.data;

  const parsed = serviceSchema.partial().safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "VALIDATION", details: parsed.error.flatten() }, { status: 400 });
  }

  const { staff_ids, ...svcFields } = parsed.data;
  const replaceStaff = staff_ids !== undefined;
  const uniqueStaffIds = staff_ids ? Array.from(new Set(staff_ids)) : [];

  // Strict pre-validation: reject if any staff_id does not belong to this business
  if (replaceStaff && uniqueStaffIds.length > 0) {
    const { data: validStaff, error: staffErr } = await supabase
      .from("staff")
      .select("id")
      .eq("business_id", business.id)
      .in("id", uniqueStaffIds);

    if (staffErr) return NextResponse.json({ error: "SERVER_ERROR" }, { status: 500 });
    if (!validStaff || validStaff.length !== uniqueStaffIds.length) {
      return NextResponse.json({ error: "INVALID_STAFF_IDS" }, { status: 400 });
    }
  }

  const { error } = await supabase.rpc("update_service_atomic", {
    p_business_id: business.id,
    p_service_id: serviceId,
    p_patch: svcFields,
    p_replace_staff: replaceStaff,
    p_staff_ids: uniqueStaffIds,
  });

  if (error) {
    if (error.message === "SERVICE_NOT_FOUND") {
      return NextResponse.json({ error: "SERVICE_NOT_FOUND" }, { status: 404 });
    }
    if (error.message === "INVALID_STAFF_IDS") {
      return NextResponse.json({ error: "INVALID_STAFF_IDS" }, { status: 400 });
    }
    if (error.message === "UNAUTHORIZED") {
      return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });
    }
    return NextResponse.json({ error: "SERVER_ERROR" }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
