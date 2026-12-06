import { readJsonBody } from "@/lib/http";
import { checkRateLimit } from "@/lib/rate-limit";
import { NextRequest, NextResponse } from "next/server";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { getAuthenticatedBusiness } from "@/lib/auth-business";

export async function GET() {
  const ctx = await getAuthenticatedBusiness();
  if (!ctx) return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });

  const admin = createAdminSupabaseClient();
  const { data: conversations, error } = await admin.from("customer_conversations")
    .select("id, customer_id, assigned_staff_id, last_message_at, customer:customers(full_name, phone), staff:staff(display_name)")
    .eq("business_id", ctx.business.id)
    .order("last_message_at", { ascending: false });
  if (error) return NextResponse.json({ error: "SERVER_ERROR" }, { status: 500 });

  const ids = (conversations || []).map((item) => item.id);
  let messages: Array<{ id: string; conversation_id: string; sender_role: string; body: string; created_at: string; read_at: string | null }> = [];
  if (ids.length) {
    const { data, error: messagesError } = await admin.from("customer_messages")
      .select("id, conversation_id, sender_role, body, created_at, read_at")
      .in("conversation_id", ids)
      .order("created_at", { ascending: false })
      .limit(500);
    if (messagesError) return NextResponse.json({ error: "SERVER_ERROR" }, { status: 503, headers: { "Cache-Control": "private, no-store" } });
    messages = (data || []).reverse();
  }
  await admin.from("customer_messages").update({ read_at: new Date().toISOString() })
    .in("id", messages.map((message) => message.id)).eq("sender_role", "customer").is("read_at", null);
  return NextResponse.json({ conversations: conversations || [], messages }, { headers: { "Cache-Control": "private, no-store" } });
}

export async function POST(request: NextRequest) {
  const ctx = await getAuthenticatedBusiness();
  if (!ctx) return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });
  const rateLimit = await checkRateLimit(`dashboard-messages:${ctx.userId}`, 30, 60_000);
  if (rateLimit === "limited") return NextResponse.json({ error: "RATE_LIMITED" }, { status: 429, headers: { "Retry-After": "60" } });
  if (rateLimit === "unavailable") return NextResponse.json({ error: "SERVICE_TEMPORARILY_UNAVAILABLE" }, { status: 503, headers: { "Retry-After": "60" } });
  const bodyResult = await readJsonBody(request);
  if (!bodyResult.ok) {
    return NextResponse.json(
      { error: bodyResult.status === 413 ? "PAYLOAD_TOO_LARGE" : "VALIDATION" },
      { status: bodyResult.status, headers: { "Cache-Control": "no-store" } }
    );
  }
  const body: unknown = bodyResult.data;
  const input = body as { conversation_id?: unknown; body?: unknown };
  const conversationId = typeof input.conversation_id === "string" ? input.conversation_id : "";
  const message = typeof input.body === "string" ? input.body.trim() : "";
  if (!/^[0-9a-f-]{36}$/i.test(conversationId) || !message || message.length > 2000) {
    return NextResponse.json({ error: "VALIDATION" }, { status: 400 });
  }

  const admin = createAdminSupabaseClient();
  const { data: conversation, error: conversationError } = await admin.from("customer_conversations")
    .select("id").eq("id", conversationId).eq("business_id", ctx.business.id).maybeSingle();
  if (conversationError) return NextResponse.json({ error: "SERVER_ERROR" }, { status: 503, headers: { "Cache-Control": "no-store" } });
  if (!conversation) return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });

  const { data: created, error } = await admin.from("customer_messages")
    .insert({
      conversation_id: conversationId,
      sender_role: "business",
      sender_user_id: ctx.userId,
      body: message,
    })
    .select("id, sender_role, body, created_at").single();
  if (error || !created) return NextResponse.json({ error: "SERVER_ERROR" }, { status: 500 });

  await Promise.all([
    admin.from("customer_conversations")
      .update({ last_message_at: created.created_at, updated_at: created.created_at })
      .eq("id", conversationId),
    admin.from("customer_messages").update({ read_at: new Date().toISOString() })
      .eq("conversation_id", conversationId).eq("sender_role", "customer").is("read_at", null),
  ]);
  return NextResponse.json({ message: created }, { status: 201, headers: { "Cache-Control": "no-store" } });
}
