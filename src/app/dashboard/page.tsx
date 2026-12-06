import { cookies } from "next/headers";
import { getAuthenticatedBusiness } from "@/lib/auth-business";
import { getDictionary, LANGUAGE_COOKIE_NAME, resolveLanguage } from "@/lib/i18n";
import { formatMinorCurrency } from "@/lib/currency";
import { getLocalDateString, localDateTimeToUtcMs } from "@/lib/booking/availability";

export default async function DashboardOverviewPage() {
  const ctx = await getAuthenticatedBusiness();
  if (!ctx) return null;

  const cookieStore = await cookies();
  const lang = resolveLanguage(cookieStore.get(LANGUAGE_COOKIE_NAME)?.value || ctx.business.default_language);
  const t = getDictionary(lang);

  const { supabase, business } = ctx;

  const now = new Date();
  const todayDate = getLocalDateString(now, business.timezone);
  const [todayYear, todayMonth, todayDay] = todayDate.split("-").map(Number);
  const todayCalendarDate = new Date(Date.UTC(todayYear, todayMonth - 1, todayDay));
  const tomorrowCalendarDate = new Date(todayCalendarDate);
  tomorrowCalendarDate.setUTCDate(tomorrowCalendarDate.getUTCDate() + 1);
  const tomorrowDate = tomorrowCalendarDate.toISOString().slice(0, 10);
  const weekStartCalendarDate = new Date(todayCalendarDate);
  weekStartCalendarDate.setUTCDate(weekStartCalendarDate.getUTCDate() - 6);
  const weekStartDate = weekStartCalendarDate.toISOString().slice(0, 10);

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
  const monthStart = new Date(localDateTimeToUtcMs(monthStartDate, 0, business.timezone));
  const nextMonthStart = new Date(localDateTimeToUtcMs(nextMonthDate, 0, business.timezone));
  const todayStart = new Date(localDateTimeToUtcMs(todayDate, 0, business.timezone));
  const todayEnd = new Date(localDateTimeToUtcMs(tomorrowDate, 0, business.timezone));
  const weekStart = new Date(localDateTimeToUtcMs(weekStartDate, 0, business.timezone));

  const [
    { data: appointments, error: appointmentsError },
    { count: totalCustomers, error: customersError },
    { count: activeStaff, error: staffError },
  ] = await Promise.all([
    supabase
      .from("appointments")
      .select("id, start_at, status, price_minor, service:services(name), customer:customers(full_name), staff:staff(display_name)")
      .eq("business_id", business.id)
      .gte("start_at", monthStart.toISOString())
      .order("start_at", { ascending: false }),
    supabase
      .from("customers")
      .select("id", { count: "exact", head: true })
      .eq("business_id", business.id),
    supabase
      .from("staff")
      .select("id", { count: "exact", head: true })
      .eq("business_id", business.id)
      .eq("is_active", true),
  ]);

  if (appointmentsError || customersError || staffError) {
    throw new Error("DASHBOARD_METRICS_UNAVAILABLE");
  }

  const list = appointments || [];
  const todayCount = list.filter((a) =>
    getLocalDateString(new Date(a.start_at), business.timezone) === todayDate
    && a.status !== "cancelled"
  ).length;

  const upcomingCount = list.filter(
    (a) => new Date(a.start_at) >= now && (a.status === "confirmed" || a.status === "pending")
  ).length;

  const monthlyList = list.filter((a) => {
    const start = new Date(a.start_at).getTime();
    return start >= monthStart.getTime() && start < nextMonthStart.getTime();
  });
  const completedList = monthlyList.filter((a) => a.status === "completed");
  const cancelledCount = monthlyList.filter((a) => a.status === "cancelled").length;
  const monthlyRevenueMinor = completedList.reduce((acc, a) => acc + (a.price_minor || 0), 0);

  const kpis = [
    { label: t.dashboard.todayAppointments, value: String(todayCount) },
    { label: t.dashboard.upcomingAppointments, value: String(upcomingCount) },
    { label: t.dashboard.totalCustomers, value: String(totalCustomers ?? 0) },
    { label: t.dashboard.activeStaff, value: String(activeStaff ?? 0) },
    { label: t.dashboard.monthlyAppointments, value: String(monthlyList.length) },
    { label: t.dashboard.completedAppointments, value: String(completedList.length) },
    { label: t.dashboard.cancelledAppointments, value: String(cancelledCount) },
    { label: t.dashboard.monthlyRevenue, value: formatMinorCurrency(monthlyRevenueMinor, business.currency) },
  ];

  // Weekly overview counts (last 7 days)
  const weeklyDays = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(weekStart);
    d.setUTCDate(d.getUTCDate() + i);
    const key = d.toISOString().slice(0, 10);
    const count = list.filter((a) =>
      getLocalDateString(new Date(a.start_at), business.timezone) === key
      && a.status !== "cancelled"
    ).length;
    return { key, label: key.slice(5), count };
  });
  const maxDayCount = Math.max(1, ...weeklyDays.map((d) => d.count));

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{t.dashboard.overview}</h1>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">{business.name}</p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {kpis.map((kpi) => (
          <div
            key={kpi.label}
            className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5"
          >
            <p className="text-xs font-medium text-[var(--text-secondary)]">{kpi.label}</p>
            <p className="mt-2 text-2xl font-semibold">{kpi.value}</p>
          </div>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Weekly Overview */}
        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6">
          <h2 className="text-base font-semibold">{t.dashboard.weeklyOverview}</h2>
          <div className="mt-6 flex h-44 items-end gap-3">
            {weeklyDays.map((day) => (
              <div key={day.key} className="flex flex-1 flex-col items-center gap-2">
                <span className="text-xs font-medium text-[var(--text-secondary)]">{day.count}</span>
                <div className="flex w-full flex-1 items-end">
                  <div
                    className="w-full rounded-t-lg bg-[var(--accent-primary)] transition-all"
                    style={{ height: `${Math.max(8, Math.round((day.count / maxDayCount) * 100))}%` }}
                  />
                </div>
                <span className="text-[11px] text-[var(--text-secondary)]">{day.label}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Recent Activity */}
        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6">
          <h2 className="text-base font-semibold">{t.dashboard.recentActivity}</h2>
          <div className="mt-4 divide-y divide-[var(--border-subtle)]">
            {list.slice(0, 6).length === 0 ? (
              <p className="py-8 text-center text-sm text-[var(--text-secondary)]">{t.common.noData}</p>
            ) : (
              list.slice(0, 6).map((item) => {
                const svc = Array.isArray(item.service) ? item.service[0] : item.service;
                const cust = Array.isArray(item.customer) ? item.customer[0] : item.customer;
                const stf = Array.isArray(item.staff) ? item.staff[0] : item.staff;
                return (
                  <div key={item.id} className="flex items-center justify-between py-3 text-sm">
                    <div>
                      <p className="font-medium">{cust?.full_name || "—"}</p>
                      <p className="text-xs text-[var(--text-secondary)]">
                        {svc?.name || "—"} {stf?.display_name ? `• ${stf.display_name}` : ""}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="font-medium">{formatMinorCurrency(item.price_minor, business.currency)}</p>
                      <p className="text-xs text-[var(--text-secondary)]">
                        {new Date(item.start_at).toLocaleString(lang === "az" ? "az-AZ" : "en-US", {
                          month: "short",
                          day: "numeric",
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </p>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
