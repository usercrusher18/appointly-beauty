import { readJsonBody } from "@/lib/http";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getAuthenticatedBusiness } from "@/lib/auth-business";
import { salonAssetUrlSchemaForBusiness } from "@/lib/validation";

const settingsSchema = (businessId: string) => z.object({
  name: z.string().trim().min(2).max(120).optional(),
  description: z.string().trim().max(1000).nullable().optional(),
  phone: z.string().trim().max(40).nullable().optional(),
  email: z.string().trim().email().nullable().optional(),
  address: z.string().trim().max(240).nullable().optional(),
  logo_url: salonAssetUrlSchemaForBusiness(businessId).nullable().optional(),
  cover_image_url: salonAssetUrlSchemaForBusiness(businessId).nullable().optional(),
  brand_primary_color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  booking_notice: z.string().trim().max(500).nullable().optional(),
  cancellation_policy: z.string().trim().max(1000).nullable().optional(),
  booking_enabled: z.boolean().optional(),
  allow_customer_notes: z.boolean().optional(),
  email_reminders_enabled: z.boolean().optional(),
  reminder_hours_before: z.number().int().min(1).max(168).optional(),
  slot_interval_minutes: z.number().int().min(5).max(120).optional(),
  booking_lead_time_minutes: z.number().int().min(0).max(10080).optional(),
  max_advance_days: z.number().int().min(1).max(365).optional(),
  default_language: z.enum(["az", "en"]).optional(),
  timezone: z.string().trim().min(1).max(80).optional(),
});

const PUBLIC_FIELDS = "id, name, description, phone, email, address, logo_url, cover_image_url, brand_primary_color, booking_notice, cancellation_policy, booking_enabled, allow_customer_notes, email_reminders_enabled, reminder_hours_before, slot_interval_minutes, booking_lead_time_minutes, max_advance_days, default_language, timezone, slug";

export async function GET() {
  const ctx = await getAuthenticatedBusiness();
  if (!ctx) return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });

  const { data, error } = await ctx.supabase
    .from("businesses")
    .select(PUBLIC_FIELDS)
    .eq("id", ctx.business.id)
    .single();

  if (error || !data) return NextResponse.json({ error: "SERVER_ERROR" }, { status: 500 });
  return NextResponse.json({ business: data });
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
  const body = bodyResult.data;
  const parsed = settingsSchema(ctx.business.id).safeParse(body);
  if (!parsed.success || Object.keys(parsed.data || {}).length === 0) {
    return NextResponse.json({ error: "VALIDATION", details: parsed.success ? undefined : parsed.error.flatten() }, { status: 400 });
  }

  const patch = parsed.data;
  if (
    patch.email_reminders_enabled === true
    && (!process.env.CRON_SECRET || !process.env.RESEND_API_KEY || !process.env.RESEND_FROM_EMAIL || process.env.EMAIL_REMINDERS_SCHEDULER_ENABLED !== "true")
  ) {
    return NextResponse.json(
      { error: "EMAIL_REMINDERS_NOT_CONFIGURED" },
      { status: 503, headers: { "Cache-Control": "no-store" } }
    );
  }
  if (patch.timezone) {
    try {
      new Intl.DateTimeFormat("en-US", { timeZone: patch.timezone }).format(new Date());
    } catch {
      return NextResponse.json({ error: "INVALID_TIMEZONE" }, { status: 400 });
    }
  }

  const { data, error } = await ctx.supabase
    .from("businesses")
    .update({ ...patch, updated_at: new Date().toISOString() })
    .eq("id", ctx.business.id)
    .select(PUBLIC_FIELDS)
    .single();

  if (error || !data) return NextResponse.json({ error: "SAVE_FAILED" }, { status: 500 });
  return NextResponse.json({ business: data });
}
