import { NextRequest, NextResponse } from "next/server";
import { createAdminSupabaseClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[char] || char);
}

export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  const authorization = request.headers.get("authorization");
  if (!secret || authorization !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });
  }

  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.RESEND_FROM_EMAIL;
  if (!apiKey || !from) {
    return NextResponse.json({ error: "EMAIL_PROVIDER_NOT_CONFIGURED" }, { status: 503 });
  }

  const admin = createAdminSupabaseClient();
  const now = new Date().toISOString();
  const staleSendingBefore = new Date(Date.now() - 10 * 60_000).toISOString();
  // Recover jobs interrupted by a serverless timeout; the provider idempotency key prevents duplicates.
  await admin.from("appointment_email_reminders").update({
    status: "failed",
    last_error: "STALE_SEND_LEASE_EXHAUSTED",
    updated_at: now,
  }).eq("status", "sending").gte("attempt_count", 3).lt("updated_at", staleSendingBefore);

  await admin.from("appointment_email_reminders").update({
    status: "queued", next_attempt_at: now, updated_at: now,
  }).eq("status", "sending").lt("attempt_count", 3).lt("updated_at", staleSendingBefore);
  const { data: due, error } = await admin
    .from("appointment_email_reminders")
    .select("*")
    .eq("status", "queued")
    .lte("due_at", now)
    .lte("next_attempt_at", now)
    .lt("attempt_count", 3)
    .order("due_at", { ascending: true })
    .limit(40);

  if (error) return NextResponse.json({ error: "QUEUE_READ_FAILED" }, { status: 500 });

  let sent = 0;
  let failed = 0;
  for (const reminder of due || []) {
    const { data: claimed, error: claimError } = await admin
      .from("appointment_email_reminders")
      .update({
        status: "sending",
        attempt_count: reminder.attempt_count + 1,
        updated_at: new Date().toISOString(),
      })
      .eq("id", reminder.id)
      .eq("status", "queued")
      .select("id")
      .maybeSingle();

    if (claimError || !claimed) continue;

    // Re-check the live customer address immediately before sending. Reminder
    // rows are snapshots and may become stale if the customer removes/changes
    // their email after the queue item was created.
    const { data: appointment, error: appointmentLookupError } = await admin
      .from("appointments")
      .select("customer_id, business_id")
      .eq("id", reminder.appointment_id)
      .maybeSingle();
    const { data: liveCustomer, error: customerLookupError } = appointment && !appointmentLookupError
      ? await admin.from("customers").select("email")
          .eq("id", appointment.customer_id)
          .eq("business_id", appointment.business_id)
          .maybeSingle()
      : { data: null, error: appointmentLookupError };

    if (appointmentLookupError || customerLookupError) {
      await admin.from("appointment_email_reminders").update({
        status: "queued",
        attempt_count: reminder.attempt_count,
        next_attempt_at: new Date(Date.now() + 5 * 60_000).toISOString(),
        last_error: "CUSTOMER_EMAIL_LOOKUP_FAILED",
        updated_at: new Date().toISOString(),
      }).eq("id", reminder.id).eq("status", "sending");
      continue;
    }

    if (
      !liveCustomer?.email
      || liveCustomer.email.trim().toLowerCase() !== reminder.recipient_email.trim().toLowerCase()
    ) {
      await admin.from("appointment_email_reminders").update({
        status: "cancelled",
        last_error: "CUSTOMER_EMAIL_CHANGED",
        updated_at: new Date().toISOString(),
      }).eq("id", reminder.id).eq("status", "sending");
      continue;
    }

    const date = new Intl.DateTimeFormat("az-AZ", {
      dateStyle: "full", timeStyle: "short", timeZone: reminder.timezone,
    }).format(new Date(reminder.appointment_start_at));

    const customer = escapeHtml(reminder.customer_name);
    const business = escapeHtml(reminder.business_name);
    const html = `<div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;color:#20202a"><h2>Rezervasiya xatırlatması</h2><p>Salam ${customer},</p><p><strong>${business}</strong> salonunda rezervasiyanızın vaxtı yaxınlaşır.</p><p style="padding:16px;background:#f4f4f7;border-radius:12px"><strong>${date}</strong></p><p>Görüşünüzdə sizi gözləyirik.</p></div>`;

    try {
      const response = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
          "Idempotency-Key": `appointly-reminder-${reminder.id}`,
        },
        body: JSON.stringify({
          from,
          to: [reminder.recipient_email],
          subject: `Rezervasiya xatırlatması — ${reminder.business_name}`,
          html,
        }),
        signal: AbortSignal.timeout(12000),
      });

      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(typeof result.message === "string" ? result.message.slice(0, 300) : `RESEND_${response.status}`);

      await admin.from("appointment_email_reminders").update({
        status: "sent",
        provider_message_id: typeof result.id === "string" ? result.id : null,
        sent_at: new Date().toISOString(),
        last_error: null,
        updated_at: new Date().toISOString(),
      }).eq("id", reminder.id).eq("status", "sending");
      sent += 1;
    } catch (sendError) {
      const message = sendError instanceof Error ? sendError.message : "EMAIL_SEND_FAILED";
      const exhausted = reminder.attempt_count + 1 >= 3;
      await admin.from("appointment_email_reminders").update({
        status: exhausted ? "failed" : "queued",
        next_attempt_at: new Date(Date.now() + 5 * 60_000).toISOString(),
        last_error: message.slice(0, 500),
        updated_at: new Date().toISOString(),
      }).eq("id", reminder.id).eq("status", "sending");
      failed += 1;
    }
  }

  return NextResponse.json({ processed: sent + failed, sent, failed });
}
