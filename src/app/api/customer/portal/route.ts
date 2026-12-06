import { readJsonBody } from "@/lib/http";
import { NextRequest, NextResponse } from "next/server";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { getCustomerPortalAccess } from "@/lib/customer-portal";
import { checkRateLimit, getTrustedClientIp } from "@/lib/rate-limit";

function getToken(request: NextRequest) {
  return request.headers.get("authorization")?.replace(/^Bearer\s+/i, "").trim()
    || request.cookies.get("appointly_customer_access")?.value
    || "";
}

export async function GET(request: NextRequest) {
  const ip = getTrustedClientIp(request);
  if (!ip) return NextResponse.json({ error: "SERVICE_TEMPORARILY_UNAVAILABLE" }, { status: 503, headers: { "Retry-After": "60", "Cache-Control": "no-store" } });
  const rateLimit = await checkRateLimit(`portal:${ip}`, 90, 60_000);
  if (rateLimit === "limited") {
    return NextResponse.json({ error: "RATE_LIMITED" }, { status: 429, headers: { "Retry-After": "60", "Cache-Control": "no-store" } });
  }
  if (rateLimit === "unavailable") {
    return NextResponse.json({ error: "SERVICE_TEMPORARILY_UNAVAILABLE" }, { status: 503, headers: { "Retry-After": "60", "Cache-Control": "no-store" } });
  }
  const access = await getCustomerPortalAccess(getToken(request));
  if (!access) return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });

  const admin = createAdminSupabaseClient();
  const [
    { data: business, error: businessError },
    { data: appointments, error: appointmentsError },
    { data: conversation, error: conversationError },
  ] = await Promise.all([
    admin.from("businesses").select("name, timezone").eq("id", access.business_id).maybeSingle(),
    admin.from("appointments")
      .select("id, start_at, end_at, status, service:services(name), staff:staff(display_name)")
      .eq("business_id", access.business_id)
      .eq("customer_id", access.customer_id)
      .order("start_at", { ascending: false }),
    admin.from("customer_conversations").select("id, assigned_staff_id, staff:staff(display_name)")
      .eq("business_id", access.business_id).eq("customer_id", access.customer_id).maybeSingle(),
  ]);
  if (businessError || appointmentsError || conversationError) {
    return NextResponse.json({ error: "SERVER_ERROR" }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }

  let messages: unknown[] = [];
  if (conversation?.id) {
    const { data, error: messagesError } = await admin.from("customer_messages")
      .select("id, sender_role, body, created_at")
      .eq("conversation_id", conversation.id)
      .order("created_at", { ascending: false })
      .limit(100);
    if (messagesError) return NextResponse.json({ error: "SERVER_ERROR" }, { status: 503, headers: { "Cache-Control": "private, no-store" } });
    messages = (data || []).reverse();
    await admin.from("customer_messages").update({ read_at: new Date().toISOString() })
      .in("id", (data || []).map((message) => message.id)).in("sender_role", ["business", "staff"]).is("read_at", null);
  }
  const response = NextResponse.json({
    business,
    appointments: appointments || [],
    conversation: conversation ? { id: conversation.id, staff: conversation.staff } : null,
    messages,
  }, { headers: { "Cache-Control": "private, no-store" } });
  response.cookies.set("appointly_customer_access", getToken(request), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/api/customer",
    maxAge: 365 * 24 * 60 * 60,
  });
  return response;
}

export async function POST(request: NextRequest) {
  const ip = getTrustedClientIp(request);
  if (!ip) {
    return NextResponse.json({ error: "SERVICE_TEMPORARILY_UNAVAILABLE" }, {
      status: 503,
      headers: { "Retry-After": "60", "Cache-Control": "no-store" },
    });
  }
  const rateLimit = await checkRateLimit(`portal-message:${ip}`, 20, 60_000);
  if (rateLimit === "limited") {
    return NextResponse.json({ error: "RATE_LIMITED" }, { status: 429, headers: { "Retry-After": "60", "Cache-Control": "no-store" } });
  }
  if (rateLimit === "unavailable") {
    return NextResponse.json({ error: "SERVICE_TEMPORARILY_UNAVAILABLE" }, { status: 503, headers: { "Retry-After": "60", "Cache-Control": "no-store" } });
  }
  const access = await getCustomerPortalAccess(getToken(request));
  if (!access) return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });

  const bodyResult = await readJsonBody(request);
  if (!bodyResult.ok) {
    return NextResponse.json(
      { error: bodyResult.status === 413 ? "PAYLOAD_TOO_LARGE" : "VALIDATION" },
      { status: bodyResult.status, headers: { "Cache-Control": "no-store" } }
    );
  }
  const body: unknown = bodyResult.data;
  const message = typeof (body as { body?: unknown })?.body === "string"
    ? (body as { body: string }).body.trim()
    : "";
  if (!message || message.length > 2000) {
    return NextResponse.json({ error: "VALIDATION" }, { status: 400 });
  }

  const admin = createAdminSupabaseClient();
  const { data: latestAppointment, error: latestAppointmentError } = await admin.from("appointments")
    .select("staff_id").eq("business_id", access.business_id)
    .eq("customer_id", access.customer_id)
    .in("status", ["pending", "confirmed", "completed"])
    .order("start_at", { ascending: false }).limit(1).maybeSingle();
  if (latestAppointmentError) return NextResponse.json({ error: "SERVER_ERROR" }, { status: 503, headers: { "Cache-Control": "no-store" } });

  const { error: conversationError } = await admin
    .from("customer_conversations")
    .upsert({
      business_id: access.business_id,
      customer_id: access.customer_id,
      assigned_staff_id: latestAppointment?.staff_id ?? null,
      last_message_at: new Date().toISOString(),
    }, { onConflict: "business_id,customer_id", ignoreDuplicates: true });
  if (conversationError) {
    return NextResponse.json({ error: "SERVER_ERROR" }, { status: 500 });
  }
  const { data: conversation, error: conversationLookupError } = await admin
    .from("customer_conversations")
    .select("id")
    .eq("business_id", access.business_id)
    .eq("customer_id", access.customer_id)
    .maybeSingle();
  if (conversationLookupError || !conversation) {
    return NextResponse.json({ error: "SERVER_ERROR" }, { status: 500 });
  }

  const { data: created, error } = await admin.from("customer_messages")
    .insert({ conversation_id: conversation.id, sender_role: "customer", body: message })
    .select("id, sender_role, body, created_at").single();
  if (error || !created) return NextResponse.json({ error: "SERVER_ERROR" }, { status: 500 });

  await admin.from("customer_conversations")
    .update({ last_message_at: created.created_at, updated_at: created.created_at })
    .eq("id", conversation.id);
  return NextResponse.json({ message: created }, { status: 201, headers: { "Cache-Control": "private, no-store" } });
}
