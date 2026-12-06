import { readJsonBody } from "@/lib/http";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getAuthenticatedBusiness } from "@/lib/auth-business";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { checkRateLimit } from "@/lib/rate-limit";

const schema = z.object({ staff_id: z.string().uuid() });

export async function POST(request: NextRequest) {
  const ctx = await getAuthenticatedBusiness();
  if (!ctx) return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });

  const rateLimit = await checkRateLimit(`staff-invite:${ctx.userId}`, 10, 60 * 60_000);
  if (rateLimit === "limited") {
    return NextResponse.json({ error: "RATE_LIMITED" }, { status: 429, headers: { "Retry-After": "3600", "Cache-Control": "no-store" } });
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
  const body = bodyResult.data;
  const parsed = schema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "VALIDATION" }, { status: 400 });

  const admin = createAdminSupabaseClient();
  const { data: staff, error: staffError } = await admin.from("staff")
    .select("id, business_id, email, auth_user_id, is_active")
    .eq("id", parsed.data.staff_id)
    .eq("business_id", ctx.business.id)
    .maybeSingle();
  if (staffError) return NextResponse.json({ error: "SERVER_ERROR" }, { status: 503, headers: { "Cache-Control": "no-store" } });
  if (!staff || !staff.is_active) return NextResponse.json({ error: "STAFF_NOT_FOUND" }, { status: 404 });
  if (!staff.email) return NextResponse.json({ error: "STAFF_EMAIL_REQUIRED" }, { status: 400 });
  if (staff.auth_user_id) return NextResponse.json({ error: "ALREADY_INVITED" }, { status: 409 });

  const appUrl = process.env.NEXT_PUBLIC_APP_URL || new URL(request.url).origin;
  const { data, error } = await admin.auth.admin.inviteUserByEmail(staff.email, {
    redirectTo: new URL("/staff-portal", appUrl).toString(),
  });
  if (error || !data.user) {
    return NextResponse.json({ error: "INVITE_FAILED" }, { status: 502 });
  }

  // Conditional linking prevents concurrent invite requests from overwriting
  // each other's auth_user_id and leaving an orphaned account behind.
  const { data: linkedStaff, error: updateError } = await admin.from("staff")
    .update({ auth_user_id: data.user.id })
    .eq("id", staff.id)
    .eq("business_id", ctx.business.id)
    .is("auth_user_id", null)
    .select("id")
    .maybeSingle();

  if (updateError || !linkedStaff) {
    const { error: cleanupError } = await admin.auth.admin.deleteUser(data.user.id);
    if (cleanupError) {
      console.error("[STAFF INVITE] Could not clean up unlinked auth user:", cleanupError.message);
    }
    if (updateError) {
      console.error("[STAFF INVITE] Staff link failed:", updateError.message);
      return NextResponse.json({ error: "INVITE_LINK_FAILED" }, { status: 503, headers: { "Cache-Control": "no-store" } });
    }
    return NextResponse.json({ error: "ALREADY_INVITED" }, { status: 409, headers: { "Cache-Control": "no-store" } });
  }

  return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
}
