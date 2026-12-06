"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CheckCircle2, Download, Plus, UserX, XCircle } from "lucide-react";
import { getLocalDateString, localDateTimeToUtcMs } from "@/lib/booking/availability";
import { csvCell } from "@/lib/csv";
import { useLanguage } from "@/components/LanguageProvider";
import { formatMinorCurrency } from "@/lib/currency";
import type { Service, Staff } from "@/types/database";

interface AppointmentRow {
  id: string;
  start_at: string;
  end_at: string;
  status: "pending" | "confirmed" | "completed" | "cancelled" | "no_show";
  price_minor: number;
  notes: string | null;
  staff_id: string | null;
  service?: { id: string; name: string; duration_minutes: number } | null;
  customer?: { id: string; full_name: string; phone: string } | null;
  staff?: { id: string; display_name: string } | null;
}

export default function AppointmentsPage() {
  const { t, lang } = useLanguage();
  const [viewMode, setViewMode] = useState<"day" | "week" | "list">("day");
  const [selectedDate, setSelectedDate] = useState(() => getLocalDateString(new Date(), "Asia/Baku"));
  const [businessTimezone, setBusinessTimezone] = useState("Asia/Baku");
  const timezoneInitialized = useRef(false);
  const [staffFilter, setStaffFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [appointments, setAppointments] = useState<AppointmentRow[]>([]);
  const [staffList, setStaffList] = useState<Staff[]>([]);
  const [services, setServices] = useState<Service[]>([]);
  const [loading, setLoading] = useState(true);

  // Manual creation modal
  const [showCreate, setShowCreate] = useState(false);
  const [serviceId, setServiceId] = useState("");
  const [staffId, setStaffId] = useState("");
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [dateTimeLocal, setDateTimeLocal] = useState(() => `${getLocalDateString(new Date(), "Asia/Baku")}T10:00`);
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const fetchData = useCallback(async () => {
    const params = new URLSearchParams();
    if (staffFilter !== "all") params.set("staffId", staffFilter);
    if (statusFilter !== "all") params.set("status", statusFilter);
    const [apptRes, staffRes, svcRes, settingsRes] = await Promise.all([
      fetch(`/api/dashboard/appointments?${params.toString()}`),
      fetch("/api/dashboard/staff"),
      fetch("/api/dashboard/services"),
      fetch("/api/dashboard/business-settings"),
    ]);
    const [apptJson, staffJson, svcJson, settingsJson] = await Promise.all([
      apptRes.json(), staffRes.json(), svcRes.json(), settingsRes.json(),
    ]);
    if (!apptRes.ok || !staffRes.ok || !svcRes.ok || !settingsRes.ok) {
      throw new Error("APPOINTMENTS_DATA_LOAD_FAILED");
    }
    return { apptJson, staffJson, svcJson, settingsJson };
  }, [staffFilter, statusFilter]);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const { apptJson, staffJson, svcJson, settingsJson } = await fetchData();
      const timezone = typeof settingsJson.business?.timezone === "string" ? settingsJson.business.timezone : "Asia/Baku";
      setBusinessTimezone(timezone);
      if (!timezoneInitialized.current) {
        const today = getLocalDateString(new Date(), timezone);
        setSelectedDate(today);
        setDateTimeLocal(`${today}T10:00`);
        timezoneInitialized.current = true;
      }
      setAppointments(apptJson.appointments || []);
      setStaffList(staffJson.staff || []);
      setServices(svcJson.services || []);
      setError(null);
    } catch {
      setError(t.common.errorGeneric);
    } finally {
      setLoading(false);
    }
  }, [fetchData, t.common.errorGeneric]);

  useEffect(() => {
    let active = true;
    const syncData = async () => {
      try {
        const { apptJson, staffJson, svcJson, settingsJson } = await fetchData();
        if (!active) return;
        const timezone = typeof settingsJson.business?.timezone === "string" ? settingsJson.business.timezone : "Asia/Baku";
        setBusinessTimezone(timezone);
        if (!timezoneInitialized.current) {
          const today = getLocalDateString(new Date(), timezone);
          setSelectedDate(today);
          setDateTimeLocal(`${today}T10:00`);
          timezoneInitialized.current = true;
        }
        setAppointments(apptJson.appointments || []);
        setStaffList(staffJson.staff || []);
        setServices(svcJson.services || []);
        setLoading(false);
      } catch {
        if (active) setError(t.common.errorGeneric);
      } finally {
        if (active) setLoading(false);
      }
    };
    void syncData();
    return () => { active = false; };
  }, [fetchData, t.common.errorGeneric]);

  const weekDates = useMemo(() => {
    const base = new Date(`${selectedDate}T00:00:00.000Z`);
    const day = base.getUTCDay();
    const diffToMon = (day + 6) % 7;
    const monday = new Date(base);
    monday.setUTCDate(base.getUTCDate() - diffToMon);
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(monday);
      d.setUTCDate(monday.getUTCDate() + i);
      return d.toISOString().slice(0, 10);
    });
  }, [selectedDate]);

  const visibleAppointments = useMemo(() => {
    if (viewMode === "day") {
      return appointments.filter((a) => getLocalDateString(new Date(a.start_at), businessTimezone) === selectedDate);
    }
    if (viewMode === "week") {
      const set = new Set(weekDates);
      return appointments.filter((a) => set.has(getLocalDateString(new Date(a.start_at), businessTimezone)));
    }
    return appointments;
  }, [appointments, businessTimezone, selectedDate, viewMode, weekDates]);

  const updateStatus = async (id: string, status: "completed" | "cancelled" | "no_show") => {
    try {
      const response = await fetch("/api/dashboard/appointments", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, status }),
      });
      if (!response.ok) throw new Error("APPOINTMENT_UPDATE_FAILED");
      setFeedback(t.appointments.updateSuccess);
      setTimeout(() => setFeedback(null), 2500);
      await loadData();
    } catch {
      setError(t.common.errorGeneric);
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/dashboard/appointments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          service_id: serviceId,
          staff_id: staffId || null,
          customer_name: customerName,
          customer_phone: customerPhone,
          start_at: (() => {
            const [date, time] = dateTimeLocal.split("T");
            const [hours, minutes] = time.split(":").map(Number);
            return new Date(localDateTimeToUtcMs(date, hours * 60 + minutes, businessTimezone)).toISOString();
          })(),
          notes: notes || null,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(json.error === "CONFLICT" ? t.appointments.conflictError : json.error === "BOOKING_LIMIT_REACHED" ? t.appointments.bookingLimitReached : t.common.errorGeneric);
        return;
      }
      setShowCreate(false);
      setCustomerName("");
      setCustomerPhone("");
      setNotes("");
      setFeedback(t.appointments.createSuccess);
      setTimeout(() => setFeedback(null), 3000);
      await loadData();
    } catch {
      setError(t.common.errorGeneric);
    } finally {
      setSaving(false);
    }
  };

  const statusLabel = (status: AppointmentRow["status"]) => {
    const map = {
      pending: t.appointments.statusPending,
      confirmed: t.appointments.statusConfirmed,
      completed: t.appointments.statusCompleted,
      cancelled: t.appointments.statusCancelled,
      no_show: t.appointments.statusNoShow,
    };
    return map[status];
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{t.appointments.title}</h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">{t.appointments.subtitle}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => {
            const headers = [lang === "az" ? "Tarix və saat" : "Date & time", lang === "az" ? "Müştəri" : "Customer", lang === "az" ? "Telefon" : "Phone", lang === "az" ? "Xidmət" : "Service", lang === "az" ? "Usta" : "Staff", lang === "az" ? "Qiymət" : "Price", "Status", lang === "az" ? "Qeyd" : "Notes"];
            const rows = visibleAppointments.map((a) => [
              new Date(a.start_at).toLocaleString(lang === "az" ? "az-AZ" : "en-US", { timeZone: businessTimezone }),
              a.customer?.full_name || "",
              a.customer?.phone || "",
              a.service?.name || "",
              a.staff?.display_name || "",
              formatMinorCurrency(a.price_minor, "AZN"),
              statusLabel(a.status),
              a.notes || "",
            ]);
            const csv = [headers, ...rows].map((row) => row.map(csvCell).join(",")).join("\r\n");
            const blob = new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" });
            const url = URL.createObjectURL(blob);
            const anchor = document.createElement("a");
            anchor.href = url;
            anchor.download = `appointly-appointments-${selectedDate}.csv`;
            document.body.appendChild(anchor);
            anchor.click();
            anchor.remove();
            window.setTimeout(() => URL.revokeObjectURL(url), 1000);
          }}
          disabled={visibleAppointments.length === 0}
          className="inline-flex items-center gap-2 rounded-xl border border-[var(--border-subtle)] px-3 py-2.5 text-sm font-medium disabled:opacity-50"
        >
          <Download className="h-4 w-4" />
          {lang === "az" ? "CSV ixrac et" : "Export CSV"}
        </button>
        <button
          type="button"
          onClick={() => {
            setServiceId(services[0]?.id || "");
            setStaffId("");
            setError(null);
            setShowCreate(true);
          }}
          className="inline-flex items-center gap-2 rounded-xl bg-[var(--accent-primary)] px-4 py-2.5 text-sm font-medium text-white hover:bg-[var(--accent-primary-hover)]"
        >
          <Plus className="h-4 w-4" />
          {t.appointments.newAppointment}
        </button>
        </div>
      </div>

      {error && !showCreate && (
        <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>
      )}
      {feedback && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          {feedback}
        </div>
      )}

      {/* Controls */}
      <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
        <div className="inline-flex rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-page)] p-1 text-xs font-medium">
          {(["day", "week", "list"] as const).map((mode) => (
            <button
              key={mode}
              type="button"
              onClick={() => setViewMode(mode)}
              className={`rounded-lg px-3 py-1.5 ${
                viewMode === mode ? "bg-[var(--accent-primary)] text-white" : "text-[var(--text-secondary)]"
              }`}
            >
              {mode === "day"
                ? t.appointments.dayView
                : mode === "week"
                ? t.appointments.weekView
                : t.appointments.listView}
            </button>
          ))}
        </div>

        <input
          type="date"
          value={selectedDate}
          onChange={(e) => setSelectedDate(e.target.value)}
          className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-page)] px-3 py-1.5 text-xs"
        />

        <select
          value={staffFilter}
          onChange={(e) => setStaffFilter(e.target.value)}
          className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-page)] px-3 py-1.5 text-xs"
        >
          <option value="all">{t.appointments.allStaff}</option>
          {staffList.map((s) => (
            <option key={s.id} value={s.id}>
              {s.display_name}
            </option>
          ))}
        </select>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-page)] px-3 py-1.5 text-xs"
        >
          <option value="all">{t.common.all}</option>
          <option value="confirmed">{t.appointments.statusConfirmed}</option>
          <option value="completed">{t.appointments.statusCompleted}</option>
          <option value="cancelled">{t.appointments.statusCancelled}</option>
          <option value="no_show">{t.appointments.statusNoShow}</option>
        </select>
      </div>

      {loading ? (
        <p className="text-sm text-[var(--text-secondary)]">{t.common.loading}</p>
      ) : viewMode === "week" ? (
        <div className="grid gap-3 md:grid-cols-7">
          {weekDates.map((d) => {
            const dayItems = visibleAppointments.filter((a) => getLocalDateString(new Date(a.start_at), businessTimezone) === d);
            return (
              <div
                key={d}
                className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3"
              >
                <p className="border-b border-[var(--border-subtle)] pb-2 text-xs font-semibold">
                  {d}
                </p>
                <div className="mt-2 space-y-2">
                  {dayItems.length === 0 ? (
                    <p className="text-[11px] text-[var(--text-secondary)]">—</p>
                  ) : (
                    dayItems.map((item) => (
                      <div
                        key={item.id}
                        className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-page)] p-2 text-xs"
                      >
                        <p className="font-semibold">
                          {new Date(item.start_at).toLocaleTimeString(lang === "az" ? "az-AZ" : "en-US", {
                            timeZone: businessTimezone,
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </p>
                        <p className="truncate font-medium">{item.customer?.full_name}</p>
                        <p className="truncate text-[11px] text-[var(--text-secondary)]">
                          {item.service?.name}
                        </p>
                        {item.staff?.display_name && (
                          <p className="truncate text-[11px] text-[var(--accent-primary)]">
                            {item.staff.display_name}
                          </p>
                        )}
                        <p className="text-[11px] font-medium">{formatMinorCurrency(item.price_minor, "AZN")}</p>
                        <p className="text-[11px] text-[var(--text-secondary)]">{statusLabel(item.status)}</p>
                      </div>
                    ))
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-[var(--border-subtle)] text-xs text-[var(--text-secondary)]">
              <tr>
                <th className="px-4 py-3">{t.appointments.dateTime}</th>
                <th className="px-4 py-3">{t.appointments.customerName}</th>
                <th className="px-4 py-3">{t.appointments.phone}</th>
                <th className="px-4 py-3">{t.appointments.service}</th>
                <th className="px-4 py-3">{t.appointments.staffMember}</th>
                <th className="px-4 py-3">{t.appointments.price}</th>
                <th className="px-4 py-3">{t.appointments.status}</th>
                <th className="px-4 py-3"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)]">
              {visibleAppointments.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-sm text-[var(--text-secondary)]">
                    {t.common.noData}
                  </td>
                </tr>
              ) : (
                visibleAppointments.map((a) => (
                  <tr key={a.id}>
                    <td className="px-4 py-3 text-xs">
                      {new Date(a.start_at).toLocaleString(lang === "az" ? "az-AZ" : "en-US", {
                        timeZone: businessTimezone,
                        month: "short",
                        day: "numeric",
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </td>
                    <td className="px-4 py-3 font-medium">{a.customer?.full_name || "—"}</td>
                    <td className="px-4 py-3 text-xs text-[var(--text-secondary)]">{a.customer?.phone || "—"}</td>
                    <td className="px-4 py-3 text-xs">{a.service?.name || "—"}</td>
                    <td className="px-4 py-3 text-xs">{a.staff?.display_name || t.appointments.unassigned}</td>
                    <td className="px-4 py-3 text-xs font-medium">{formatMinorCurrency(a.price_minor, "AZN")}</td>
                    <td className="px-4 py-3 text-xs">{statusLabel(a.status)}</td>
                    <td className="px-4 py-3 text-right">
                      {(a.status === "confirmed" || a.status === "pending") && (
                        <div className="inline-flex gap-1.5">
                          <button
                            type="button"
                            onClick={() => updateStatus(a.id, "completed")}
                            title={t.appointments.markCompleted}
                            className="rounded-lg p-1 text-emerald-700 hover:bg-emerald-50"
                          >
                            <CheckCircle2 className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => updateStatus(a.id, "no_show")}
                            title={lang === "az" ? "Müştəri gəlmədi" : "Mark as no-show"}
                            className="rounded-lg p-1 text-amber-700 hover:bg-amber-50"
                          >
                            <UserX className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => updateStatus(a.id, "cancelled")}
                            title={t.appointments.cancelAppointment}
                            className="rounded-lg p-1 text-red-700 hover:bg-red-50"
                          >
                            <XCircle className="h-4 w-4" />
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {showCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6">
            <h2 className="text-lg font-semibold">{t.appointments.newAppointment}</h2>
            {error && (
              <div className="mt-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                {error}
              </div>
            )}
            <form onSubmit={handleCreate} className="mt-4 space-y-3.5">
              <div>
                <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">{t.appointments.service}</label>
                <select
                  required
                  value={serviceId}
                  onChange={(e) => setServiceId(e.target.value)}
                  className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-page)] px-3 py-2 text-sm"
                >
                  {services.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({formatMinorCurrency(s.price_minor, "AZN")})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">{t.appointments.staffMember}</label>
                <select
                  value={staffId}
                  onChange={(e) => setStaffId(e.target.value)}
                  className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-page)] px-3 py-2 text-sm"
                >
                  <option value="">{t.appointments.unassigned}</option>
                  {staffList
                    .filter((s) => s.is_active)
                    .map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.display_name}
                      </option>
                    ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">{t.appointments.dateTime}</label>
                <input
                  type="datetime-local"
                  required
                  value={dateTimeLocal}
                  onChange={(e) => setDateTimeLocal(e.target.value)}
                  className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-page)] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">{t.appointments.customerName}</label>
                <input
                  type="text"
                  required
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-page)] px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">{t.appointments.phone}</label>
                <input
                  type="tel"
                  required
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                  className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-page)] px-3 py-2 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreate(false)}
                  className="rounded-xl border border-[var(--border-subtle)] px-4 py-2 text-sm font-medium"
                >
                  {t.common.cancel}
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-xl bg-[var(--accent-primary)] px-4 py-2 text-sm font-medium text-white disabled:opacity-60"
                >
                  {saving ? t.common.saving : t.common.save}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
