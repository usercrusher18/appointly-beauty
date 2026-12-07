import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";
import { checkRateLimit, getTrustedClientIp } from "@/lib/rate-limit";

export const runtime = "nodejs";

const feedbackSchema = z.object({
  category: z.enum(["bug", "suggestion", "other"]),
  message: z.string().trim().min(8).max(2000),
  page_path: z.string().trim().min(1).max(500)
    .refine((value) => value.startsWith("/") && !value.startsWith("//"), "Invalid page path"),
  website: z.string().max(200).optional(),
});

export async function POST(request: NextRequest) {
  const origin = request.headers.get("origin");
  if (origin) {
    try {
      if (new URL(origin).origin !== new URL(request.url).origin) {
        return NextResponse.json({ error: "INVALID_ORIGIN" }, { status: 403 });
      }
    } catch {
      return NextResponse.json({ error: "INVALID_ORIGIN" }, { status: 403 });
    }
  }

  const contentLength = Number(request.headers.get("content-length") || 0);
  if (contentLength > 8_000) {
    return NextResponse.json({ error: "PAYLOAD_TOO_LARGE" }, { status: 413 });
  }

  const ip = getTrustedClientIp(request);
  if (!ip) {
    return NextResponse.json({ error: "SERVICE_TEMPORARILY_UNAVAILABLE" }, {
      status: 503,
      headers: { "Retry-After": "60", "Cache-Control": "no-store" },
    });
  }

  const limit = await checkRateLimit(`beta-feedback:${ip}`, 5, 60 * 60 * 1000);
  if (limit === "limited") {
    return NextResponse.json({ error: "RATE_LIMITED" }, {
      status: 429,
      headers: { "Retry-After": "3600", "Cache-Control": "no-store" },
    });
  }
  if (limit === "unavailable") {
    return NextResponse.json({ error: "SERVICE_TEMPORARILY_UNAVAILABLE" }, {
      status: 503,
      headers: { "Retry-After": "60", "Cache-Control": "no-store" },
    });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "INVALID_JSON" }, { status: 400 });
  }

  const parsed = feedbackSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "VALIDATION" }, { status: 400 });
  }

  // Quietly accept honeypot submissions without storing them.
  if (parsed.data.website) {
    return NextResponse.json({ ok: true }, { status: 201, headers: { "Cache-Control": "no-store" } });
  }

  try {
    const admin = createAdminSupabaseClient();
    const { error } = await admin.from("beta_feedback").insert({
      category: parsed.data.category,
      message: parsed.data.message,
      page_path: parsed.data.page_path,
    });

    if (error) {
      console.error("[BETA FEEDBACK] Insert failed:", error.message);
      return NextResponse.json({ error: "SAVE_FAILED" }, { status: 503, headers: { "Cache-Control": "no-store" } });
    }

    return NextResponse.json({ ok: true }, { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("[BETA FEEDBACK] Service unavailable:", error);
    return NextResponse.json({ error: "SERVICE_TEMPORARILY_UNAVAILABLE" }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
