import { getAuthenticatedBusiness } from "@/lib/auth-business";
import { redirect } from "next/navigation";
import { formatMinorCurrency } from "@/lib/currency";
import { localDateTimeToUtcMs } from "@/lib/booking/availability";

export const dynamic = "force-dynamic";

export default async function BillingPage() {
  const ctx = await getAuthenticatedBusiness();
  if (!ctx) redirect("/login");

  const { supabase, business } = ctx;
  const now = new Date();
  const monthParts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone: business.timezone,
      year: "numeric",
      month: "2-digit",
    }).formatToParts(now).map((part) => [part.type, part.value])
  );
  const year = Number(monthParts.year);
  const month = Number(monthParts.month);
  const monthStartDate = `${year}-${String(month).padStart(2, "0")}-01`;
  const nextMonthDate = month === 12
    ? `${year + 1}-01-01`
    : `${year}-${String(month + 1).padStart(2, "0")}-01`;
  const monthStart = new Date(localDateTimeToUtcMs(monthStartDate, 0, business.timezone)).toISOString();
  const nextMonthStart = new Date(localDateTimeToUtcMs(nextMonthDate, 0, business.timezone)).toISOString();

  const [{ data: subscription }, { data: plans }, { count: appointments }] = await Promise.all([
    supabase.from("business_subscriptions")
      .select("id, plan_id, status, current_period_start, current_period_end")
      .eq("business_id", business.id).maybeSingle(),
    supabase.from("subscription_plans")
      .select("id, name_az, name_en, price_minor, currency, monthly_appointment_limit, max_staff_members, features")
      .eq("is_active", true).order("price_minor", { ascending: true }),
    supabase.from("appointments")
      .select("id", { count: "exact", head: true })
      .eq("business_id", business.id)
      .neq("status", "cancelled")
      .gte("start_at", monthStart)
      .lt("start_at", nextMonthStart),
  ]);

  const subscriptionIsCurrent = Boolean(
    subscription
    && subscription.status === "active"
    && subscription.current_period_start
    && subscription.current_period_end
    && new Date(subscription.current_period_start).getTime() <= now.getTime()
    && now.getTime() < new Date(subscription.current_period_end).getTime()
  );
  const effectivePlanId = subscriptionIsCurrent ? subscription!.plan_id : "free";
  const plan = (plans || []).find((item) => item.id === effectivePlanId)
    || (plans || []).find((item) => item.id === "free");
  const used = appointments || 0;
  const limit = plan?.monthly_appointment_limit ?? null;
  const percentage = limit ? Math.min(100, Math.round((used / limit) * 100)) : 0;
  const az = business.default_language === "az";

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <header>
        <h1 className="text-2xl font-semibold">{az ? "Abunəlik və ödənişlər" : "Billing & subscription"}</h1>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">{az ? "Planını, istifadə limitlərini və ödəniş tarixçəni idarə et." : "Manage your plan, usage limits and payment history."}</p>
      </header>

      <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-[var(--text-secondary)]">{az ? "Cari plan" : "Current plan"}</p>
            <h2 className="mt-1 text-2xl font-semibold">{az ? plan?.name_az : plan?.name_en}</h2>
          </div>
          <span className="rounded-full bg-[var(--bg-muted)] px-3 py-1 text-xs font-semibold">{subscription?.status || "active"}</span>
        </div>
        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <div className="rounded-xl bg-[var(--bg-page)] p-4">
            <p className="text-xs text-[var(--text-secondary)]">{az ? "Bu ay rezervasiyalar" : "Appointments this month"}</p>
            <p className="mt-1 text-2xl font-semibold tabular-nums">{used}{limit ? <span className="text-sm font-normal text-[var(--text-secondary)]"> / {limit}</span> : null}</p>
            {limit ? <div className="mt-3 h-2 overflow-hidden rounded-full bg-[var(--border-subtle)]"><div className="h-full rounded-full bg-[var(--accent-primary)]" style={{ width: `${percentage}%` }} /></div> : <p className="mt-2 text-xs text-[var(--text-secondary)]">{az ? "Limit yoxdur" : "No monthly limit"}</p>}
          </div>
          <div className="rounded-xl bg-[var(--bg-page)] p-4">
            <p className="text-xs text-[var(--text-secondary)]">{az ? "Plan qiyməti" : "Plan price"}</p>
            <p className="mt-1 text-2xl font-semibold">{formatMinorCurrency(plan?.price_minor || 0, plan?.currency || "AZN")}<span className="ml-1 text-xs font-normal text-[var(--text-secondary)]">/ {az ? "ay" : "month"}</span></p>
            <p className="mt-2 text-xs text-[var(--text-secondary)]">{subscription?.current_period_end ? (az ? "Növbəti dövrün sonu: " : "Current period ends: ") + new Date(subscription.current_period_end).toLocaleDateString(az ? "az-AZ" : "en-US") : (az ? "Standart pulsuz plan" : "Default free plan")}</p>
          </div>
        </div>
      </section>

      <section className="grid gap-4 sm:grid-cols-2">
        {(plans || []).map((item) => (
          <article key={item.id} className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
            <h3 className="text-lg font-semibold">{az ? item.name_az : item.name_en}</h3>
            <p className="mt-2 text-2xl font-semibold">{formatMinorCurrency(item.price_minor, item.currency)}<span className="ml-1 text-xs font-normal text-[var(--text-secondary)]">/ {az ? "ay" : "month"}</span></p>
            <ul className="mt-4 space-y-2 text-sm text-[var(--text-secondary)]">
              <li>{item.monthly_appointment_limit ?? (az ? "Limitsiz" : "Unlimited")} {az ? "rezervasiya / ay" : "appointments / month"}</li>
              <li>{item.max_staff_members ?? (az ? "Limitsiz" : "Unlimited")} {az ? "usta" : "staff members"}</li>
            </ul>
            {item.id === effectivePlanId ? (
              <p className="mt-5 text-sm font-semibold text-[var(--accent-primary)]">{az ? "Cari plan" : "Current plan"}</p>
            ) : (
              <p className="mt-5 rounded-xl bg-[var(--bg-page)] p-3 text-xs text-[var(--text-secondary)]">{az ? "Ödəniş provayderi qoşulduqdan sonra planı buradan dəyişə biləcəksən." : "Plan changes will be available here after the payment provider is connected."}</p>
            )}
          </article>
        ))}
      </section>

      <section className="rounded-2xl border border-dashed border-[var(--border-subtle)] p-5">
        <h2 className="font-semibold">{az ? "Ödəniş təhlükəsizliyi" : "Payment safety"}</h2>
        <p className="mt-2 text-sm text-[var(--text-secondary)]">{az ? "Plan yalnız server tərəfindən təsdiqlənmiş ödənişdən sonra dəyişdiriləcək. Kart məlumatları Appointly-də saxlanılmır. Ödəniş inteqrasiyası aktiv deyil." : "Plans will only change after a server-verified payment. Appointly never stores card details. Payment processing is not enabled yet."}</p>
      </section>
    </div>
  );
}
