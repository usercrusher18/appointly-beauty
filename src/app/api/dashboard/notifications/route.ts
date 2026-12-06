import { readJsonBody } from "@/lib/http";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getAuthenticatedBusiness } from "@/lib/auth-business";

const notificationIdSchema = z.string().uuid();

export async function GET() {
  const ctx = await getAuthenticatedBusiness();
  if (!ctx) return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });

  const { data, error } = await ctx.supabase
    .from("business_notifications")
    .select("id, notification_type, title, body, reference_id, read_at, created_at")
    .eq("business_id", ctx.business.id)
    .order("created_at", { ascending: false })
    .limit(30);

  if (error) return NextResponse.json({ error: "SERVER_ERROR" }, { status: 500 });
  const notifications = data || [];
  return NextResponse.json({
    notifications,
    unread_count: notifications.filter((item) => !item.read_at).length,
  });
}

export async function PATCH(request: NextRequest) {
  const ctx = await getAuthenticatedBusiness();
  if (!ctx) return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });

  const bodyResult = await readJsonBody(request);
  if (!bodyResult.ok) {
    return NextResponse.json(
      { error: bodyResult.status === 413 ? "PAYLOAD_TOO_LARGE" : "VALIDATION" },
      { status: bodyResult.status, headers: { "Cache-Control": "no-store" } }
    );
  }
  const body = bodyResult.data as Record<string, unknown>;
  const parsed = notificationIdSchema.safeParse(body?.id);
  if (!parsed.success) return NextResponse.json({ error: "VALIDATION" }, { status: 400 });

  const { data, error } = await ctx.supabase
    .from("business_notifications")
    .update({ read_at: new Date().toISOString() })
    .eq("id", parsed.data)
    .eq("business_id", ctx.business.id)
    .select("id")
    .maybeSingle();

  if (error) return NextResponse.json({ error: "SERVER_ERROR" }, { status: 500 });
  if (!data) return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
  return NextResponse.json({ ok: true });
}
