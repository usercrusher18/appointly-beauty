"use client";

import { useCallback, useEffect, useState } from "react";
import { Plus, Upload, UserCheck, History } from "lucide-react";
import Image from "next/image";
import { isNextImageOptimizableUrl } from "@/lib/images";
import { useLanguage } from "@/components/LanguageProvider";
import { formatMinorCurrency } from "@/lib/currency";
import type { Service, Staff, WorkingHours } from "@/types/database";

interface EnrichedStaff extends Staff {
  auth_user_id?: string | null;
  working_hours: WorkingHours[];
  service_ids: string[];
}

interface StaffAppointment {
  id: string;
  start_at: string;
  status: string;
  price_minor: number;
  service?: { name: string } | null;
  customer?: { full_name: string; phone: string } | null;
}

const DEFAULT_HOURS: Omit<WorkingHours, "id" | "business_id" | "staff_id">[] = Array.from(
  { length: 7 },
  (_, weekday) => ({
    weekday,
    is_open: weekday !== 0,
    open_time: "09:00",
    close_time: "19:00",
    break_start: "13:00",
    break_end: "14:00",
  })
);

export default function StaffManagementPage() {
  const { t, lang } = useLanguage();
  const [staffList, setStaffList] = useState<EnrichedStaff[]>([]);
  const [services, setServices] = useState<Service[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [inviteLoadingId, setInviteLoadingId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Editor state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [showModal, setShowModal] = useState(false);
  const [fullName, setFullName] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [bio, setBio] = useState("");
  const [avatarUrl, setAvatarUrl] = useState("");
  const [workingHours, setWorkingHours] = useState(DEFAULT_HOURS);
  const [selectedServiceIds, setSelectedServiceIds] = useState<string[]>([]);

  // History modal
  const [historyStaff, setHistoryStaff] = useState<EnrichedStaff | null>(null);
  const [historyItems, setHistoryItems] = useState<StaffAppointment[]>([]);

  const fetchData = useCallback(async () => {
    const [staffRes, svcRes] = await Promise.all([
      fetch("/api/dashboard/staff"),
      fetch("/api/dashboard/services"),
    ]);
    const [staffJson, svcJson] = await Promise.all([staffRes.json(), svcRes.json()]);
    if (!staffRes.ok || !svcRes.ok) throw new Error("DATA_LOAD_FAILED");
    return { staffJson, svcJson };
  }, []);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const { staffJson, svcJson } = await fetchData();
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
    void fetchData().then(({ staffJson, svcJson }) => {
      if (!active) return;
      setStaffList(staffJson.staff || []);
      setServices(svcJson.services || []);
      setError(null);
    }).catch(() => {
      if (active) setError(t.common.errorGeneric);
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [fetchData, t.common.errorGeneric]);

  const openCreate = () => {
    setEditingId(null);
    setFullName("");
    setDisplayName("");
    setPhone("");
    setEmail("");
    setBio("");
    setAvatarUrl("");
    setWorkingHours(DEFAULT_HOURS.map((h) => ({ ...h })));
    setSelectedServiceIds([]);
    setError(null);
    setShowModal(true);
  };

  const openEdit = (member: EnrichedStaff) => {
    setEditingId(member.id);
    setFullName(member.full_name);
    setDisplayName(member.display_name);
    setPhone(member.phone || "");
    setEmail(member.email || "");
    setBio(member.bio || "");
    setAvatarUrl(member.avatar_url || "");
    setWorkingHours(
      DEFAULT_HOURS.map((def) => {
        const existing = member.working_hours.find((h) => h.weekday === def.weekday);
        return existing
          ? {
              weekday: existing.weekday,
              is_open: existing.is_open,
              open_time: existing.open_time.slice(0, 5),
              close_time: existing.close_time.slice(0, 5),
              break_start: existing.break_start ? existing.break_start.slice(0, 5) : "",
              break_end: existing.break_end ? existing.break_end.slice(0, 5) : "",
            }
          : { ...def };
      })
    );
    setSelectedServiceIds(member.service_ids || []);
    setError(null);
    setShowModal(true);
  };

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const input = e.currentTarget;
    const file = input.files?.[0];
    input.value = "";
    if (!file) return;
    setError(null);
    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("folder", "staff-avatars");
      const res = await fetch("/api/dashboard/upload", { method: "POST", body: formData });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || typeof json.url !== "string") {
        setError(t.staff.invalidAvatar);
        return;
      }
      setAvatarUrl(json.url);
    } catch {
      setError(t.staff.invalidAvatar);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    setError(null);
    try {
      const payload = {
        ...(editingId ? { id: editingId } : {}),
        full_name: fullName,
        display_name: displayName || fullName,
        phone: phone || null,
        email: email || null,
        bio: bio || null,
        avatar_url: avatarUrl || null,
        working_hours: workingHours.map((wh) => ({
          ...wh,
          break_start: wh.is_open && wh.break_start ? wh.break_start : null,
          break_end: wh.is_open && wh.break_end ? wh.break_end : null,
        })),
        service_ids: selectedServiceIds,
      };

      const res = await fetch("/api/dashboard/staff", {
        method: editingId ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const result = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(result.error === "STAFF_LIMIT_REACHED" ? t.staff.staffLimitReached : t.common.errorGeneric);
        return;
      }
      setShowModal(false);
      setFeedback(t.staff.saveStaffSuccess);
      setTimeout(() => setFeedback(null), 3000);
      await loadData();
    } catch {
      setError(t.common.errorGeneric);
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async (member: EnrichedStaff) => {
    setError(null);
    try {
      const response = await fetch("/api/dashboard/staff", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: member.id, is_active: !member.is_active }),
      });
      if (!response.ok) {
        setError(t.common.errorGeneric);
        return;
      }
      await loadData();
    } catch {
      setError(t.common.errorGeneric);
    }
  };

  const openHistory = async (member: EnrichedStaff) => {
    setHistoryStaff(member);
    setHistoryItems([]);
    setError(null);
    try {
      const res = await fetch(`/api/dashboard/appointments?staffId=${encodeURIComponent(member.id)}`);
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error("HISTORY_LOAD_FAILED");
      setHistoryItems(json.appointments || []);
    } catch {
      setError(t.common.errorGeneric);
    }
  };

  const inviteStaff = async (member: EnrichedStaff) => {
    if (!member.email || member.auth_user_id) return;
    setInviteLoadingId(member.id);
    setError(null);
    try {
      const res = await fetch("/api/dashboard/staff/invite", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ staff_id: member.id }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(json.error === "STAFF_EMAIL_REQUIRED" ? t.staff.inviteEmailRequired : json.error === "ALREADY_INVITED" ? t.staff.accessActive : t.staff.inviteFailed);
        return;
      }
      setFeedback(t.staff.inviteSent);
      setTimeout(() => setFeedback(null), 3500);
      await loadData();
    } catch {
      setError(t.staff.inviteFailed);
    } finally {
      setInviteLoadingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{t.staff.title}</h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">{t.staff.subtitle}</p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-2 rounded-xl bg-[var(--accent-primary)] px-4 py-2.5 text-sm font-medium text-white hover:bg-[var(--accent-primary-hover)]"
        >
          <Plus className="h-4 w-4" />
          {t.staff.addStaff}
        </button>
      </div>

      {feedback && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          {feedback}
        </div>
      )}
      {error && !showModal && (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      {loading ? (
        <p className="text-sm text-[var(--text-secondary)]">{t.common.loading}</p>
      ) : staffList.length === 0 ? (
        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-10 text-center text-sm text-[var(--text-secondary)]">
          {t.common.noData}
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {staffList.map((member) => (
            <div
              key={member.id}
              className="flex flex-col justify-between rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5"
            >
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    {member.avatar_url ? (
                      <Image
                        src={member.avatar_url}
                        alt={member.display_name}
                        width={48}
                        height={48}
                        unoptimized={!isNextImageOptimizableUrl(member.avatar_url)}
                        className="h-12 w-12 rounded-full object-cover"
                      />
                    ) : (
                      <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[var(--accent-soft)] text-[var(--accent-primary)]">
                        <UserCheck className="h-5 w-5" />
                      </div>
                    )}
                    <div>
                      <h3 className="font-semibold">{member.display_name}</h3>
                      <p className="text-xs text-[var(--text-secondary)]">{member.full_name}</p>
                    </div>
                  </div>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                      member.is_active
                        ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
                        : "bg-stone-200 text-stone-700 dark:bg-stone-800 dark:text-stone-300"
                    }`}
                  >
                    {member.is_active ? t.common.active : t.common.inactive}
                  </span>
                </div>

                {member.bio && (
                  <p className="mt-3 text-xs leading-relaxed text-[var(--text-secondary)]">{member.bio}</p>
                )}

                <div className="mt-4 flex flex-wrap gap-1.5">
                  {member.service_ids.map((sid) => {
                    const svc = services.find((s) => s.id === sid);
                    return svc ? (
                      <span
                        key={sid}
                        className="rounded-lg bg-[var(--bg-muted)] px-2 py-0.5 text-[11px] text-[var(--text-secondary)]"
                      >
                        {svc.name}
                      </span>
                    ) : null;
                  })}
                </div>
              </div>

              <div className="mt-5 flex flex-wrap gap-2 border-t border-[var(--border-subtle)] pt-4">
                <button
                  type="button"
                  onClick={() => openEdit(member)}
                  className="rounded-xl border border-[var(--border-subtle)] px-3 py-1.5 text-xs font-medium hover:bg-[var(--bg-muted)]"
                >
                  {t.common.edit}
                </button>
                <button
                  type="button"
                  disabled={!member.email || Boolean(member.auth_user_id) || inviteLoadingId === member.id}
                  onClick={() => inviteStaff(member)}
                  className="rounded-xl border border-[var(--border-subtle)] px-3 py-1.5 text-xs font-medium hover:bg-[var(--bg-muted)] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {inviteLoadingId === member.id ? t.common.loading : member.auth_user_id ? t.staff.accessActive : member.email ? t.staff.inviteAccess : t.staff.inviteEmailRequired}
                </button>
                <button
                  type="button"
                  onClick={() => openHistory(member)}
                  className="inline-flex items-center gap-1 rounded-xl border border-[var(--border-subtle)] px-3 py-1.5 text-xs font-medium hover:bg-[var(--bg-muted)]"
                >
                  <History className="h-3.5 w-3.5" />
                  {t.staff.appointmentHistory}
                </button>
                <button
                  type="button"
                  onClick={() => toggleActive(member)}
                  className="ml-auto rounded-xl px-3 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-muted)]"
                >
                  {member.is_active ? t.staff.deactivate : t.staff.activate}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Staff Add/Edit Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6">
            <h2 className="text-lg font-semibold">
              {editingId ? t.staff.editStaff : t.staff.addStaff}
            </h2>

            {error && (
              <div className="mt-3 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                {error}
              </div>
            )}

            <form onSubmit={handleSave} className="mt-4 space-y-5">
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">{t.staff.fullName}</label>
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-page)] px-3 py-2 text-sm outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">{t.staff.displayName}</label>
                  <input
                    type="text"
                    required
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-page)] px-3 py-2 text-sm outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">{t.staff.phone}</label>
                  <input
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-page)] px-3 py-2 text-sm outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">{t.staff.email}</label>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-page)] px-3 py-2 text-sm outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">{t.staff.bio}</label>
                <textarea
                  rows={2}
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                  className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-page)] px-3 py-2 text-sm outline-none"
                />
              </div>

              {/* Avatar Upload */}
              <div>
                <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">{t.staff.avatar}</label>
                <div className="flex items-center gap-3">
                  {avatarUrl && (
                    <Image src={avatarUrl} alt="Avatar preview" width={40} height={40} unoptimized={!isNextImageOptimizableUrl(avatarUrl)} className="h-10 w-10 rounded-full object-cover" />
                  )}
                  <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-[var(--border-subtle)] px-3 py-2 text-xs font-medium hover:bg-[var(--bg-muted)]">
                    <Upload className="h-3.5 w-3.5" />
                    {t.staff.uploadAvatar}
                    <input type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={handleAvatarUpload} />
                  </label>
                </div>
              </div>

              {/* Assigned Services */}
              <div>
                <label className="mb-2 block text-xs font-medium text-[var(--text-secondary)]">{t.staff.assignedServices}</label>
                <div className="grid gap-2 sm:grid-cols-2">
                  {services.map((svc) => {
                    const checked = selectedServiceIds.includes(svc.id);
                    return (
                      <label
                        key={svc.id}
                        className="flex cursor-pointer items-center gap-2 rounded-xl border border-[var(--border-subtle)] px-3 py-2 text-xs"
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            setSelectedServiceIds((prev) =>
                              checked ? prev.filter((id) => id !== svc.id) : [...prev, svc.id]
                            )
                          }
                        />
                        <span>{svc.name}</span>
                      </label>
                    );
                  })}
                </div>
              </div>

              {/* Working Hours */}
              <div>
                <label className="mb-2 block text-xs font-medium text-[var(--text-secondary)]">{t.staff.workingHours}</label>
                <div className="space-y-2">
                  {workingHours.map((wh, idx) => (
                    <div
                      key={wh.weekday}
                      className="flex flex-wrap items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-page)] px-3 py-2 text-xs"
                    >
                      <label className="flex w-32 items-center gap-2 font-medium">
                        <input
                          type="checkbox"
                          checked={wh.is_open}
                          onChange={(e) => {
                            const copy = [...workingHours];
                            copy[idx] = { ...wh, is_open: e.target.checked };
                            setWorkingHours(copy);
                          }}
                        />
                        {t.weekdays[wh.weekday as keyof typeof t.weekdays]}
                      </label>
                      {wh.is_open ? (
                        <>
                          <input
                            type="time"
                            value={wh.open_time}
                            onChange={(e) => {
                              const copy = [...workingHours];
                              copy[idx] = { ...wh, open_time: e.target.value };
                              setWorkingHours(copy);
                            }}
                            className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-1"
                          />
                          <span>-</span>
                          <input
                            type="time"
                            value={wh.close_time}
                            onChange={(e) => {
                              const copy = [...workingHours];
                              copy[idx] = { ...wh, close_time: e.target.value };
                              setWorkingHours(copy);
                            }}
                            className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-1"
                          />
                          <span className="ml-2 text-[var(--text-secondary)]">{t.staff.breakStart}:</span>
                          <input
                            type="time"
                            value={wh.break_start || ""}
                            onChange={(e) => {
                              const copy = [...workingHours];
                              copy[idx] = { ...wh, break_start: e.target.value };
                              setWorkingHours(copy);
                            }}
                            className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-1"
                          />
                          <input
                            type="time"
                            value={wh.break_end || ""}
                            onChange={(e) => {
                              const copy = [...workingHours];
                              copy[idx] = { ...wh, break_end: e.target.value };
                              setWorkingHours(copy);
                            }}
                            className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-1"
                          />
                        </>
                      ) : (
                        <span className="text-[var(--text-secondary)]">{t.staff.closedDay}</span>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="rounded-xl border border-[var(--border-subtle)] px-4 py-2 text-sm font-medium"
                >
                  {t.common.cancel}
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-xl bg-[var(--accent-primary)] px-4 py-2 text-sm font-medium text-white hover:bg-[var(--accent-primary-hover)] disabled:opacity-60"
                >
                  {saving ? t.common.saving : t.common.save}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Staff History Modal */}
      {historyStaff && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="max-h-[85vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold">
                {historyStaff.display_name} — {t.staff.appointmentHistory}
              </h2>
              <button
                type="button"
                onClick={() => setHistoryStaff(null)}
                className="text-xs font-medium text-[var(--text-secondary)]"
              >
                {t.common.close}
              </button>
            </div>
            <div className="mt-4 divide-y divide-[var(--border-subtle)]">
              {historyItems.length === 0 ? (
                <p className="py-6 text-center text-sm text-[var(--text-secondary)]">{t.common.noData}</p>
              ) : (
                historyItems.map((item) => (
                  <div key={item.id} className="flex items-center justify-between py-3 text-sm">
                    <div>
                      <p className="font-medium">{item.customer?.full_name || "—"}</p>
                      <p className="text-xs text-[var(--text-secondary)]">{item.service?.name || "—"}</p>
                    </div>
                    <div className="text-right">
                      <p className="font-medium">{formatMinorCurrency(item.price_minor, "AZN")}</p>
                      <p className="text-xs text-[var(--text-secondary)]">
                        {new Date(item.start_at).toLocaleString(lang === "az" ? "az-AZ" : "en-US")} • {item.status}
                      </p>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
