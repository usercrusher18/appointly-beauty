"use client";

import { useCallback, useEffect, useState } from "react";
import { Plus } from "lucide-react";
import { useLanguage } from "@/components/LanguageProvider";
import { formatMinorCurrency, parseToMinorCurrency } from "@/lib/currency";
import type { Service, Staff } from "@/types/database";

interface EnrichedService extends Service {
  staff_ids: string[];
}

export default function ServicesPage() {
  const { t } = useLanguage();
  const [services, setServices] = useState<EnrichedService[]>([]);
  const [staffList, setStaffList] = useState<Staff[]>([]);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [duration, setDuration] = useState(60);
  const [priceAzn, setPriceAzn] = useState("25");
  const [selectedStaffIds, setSelectedStaffIds] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const fetchData = useCallback(async () => {
    const [svcRes, staffRes] = await Promise.all([
      fetch("/api/dashboard/services"),
      fetch("/api/dashboard/staff"),
    ]);
    const [svcJson, staffJson] = await Promise.all([svcRes.json(), staffRes.json()]);
    if (!svcRes.ok || !staffRes.ok) throw new Error("DATA_LOAD_FAILED");
    return { svcJson, staffJson };
  }, []);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const { svcJson, staffJson } = await fetchData();
      setServices(svcJson.services || []);
      setStaffList(staffJson.staff || []);
    } catch {
      setError(t.common.errorGeneric);
    } finally {
      setLoading(false);
    }
  }, [fetchData, t.common.errorGeneric]);

  useEffect(() => {
    let active = true;
    void fetchData().then(({ svcJson, staffJson }) => {
      if (!active) return;
      setServices(svcJson.services || []);
      setStaffList(staffJson.staff || []);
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
    setName("");
    setDescription("");
    setDuration(60);
    setPriceAzn("25");
    setSelectedStaffIds([]);
    setShowModal(true);
  };

  const openEdit = (svc: EnrichedService) => {
    setEditingId(svc.id);
    setName(svc.name);
    setDescription(svc.description || "");
    setDuration(svc.duration_minutes);
    setPriceAzn(String(svc.price_minor / 100));
    setSelectedStaffIds(svc.staff_ids || []);
    setShowModal(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    setError(null);
    const payload = {
      ...(editingId ? { id: editingId } : {}),
      name,
      description: description || null,
      duration_minutes: Number(duration),
      price_minor: parseToMinorCurrency(priceAzn),
      staff_ids: selectedStaffIds,
    };

    const res = await fetch("/api/dashboard/services", {
      method: editingId ? "PATCH" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });

    const result = await res.json().catch(() => ({}));
    setSaving(false);
    if (!res.ok) {
      setError(result.error === "INVALID_STAFF_IDS" ? t.common.errorGeneric : t.common.errorGeneric);
      return;
    }
    setShowModal(false);
    setFeedback(t.services.saveSuccess);
    setTimeout(() => setFeedback(null), 3000);
    await loadData();
  };

  const toggleActive = async (svc: EnrichedService) => {
    setError(null);
    try {
      const response = await fetch("/api/dashboard/services", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: svc.id, is_active: !svc.is_active }),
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

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{t.services.title}</h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">{t.services.subtitle}</p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-2 rounded-xl bg-[var(--accent-primary)] px-4 py-2.5 text-sm font-medium text-white hover:bg-[var(--accent-primary-hover)]"
        >
          <Plus className="h-4 w-4" />
          {t.services.addService}
        </button>
      </div>

      {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
      {feedback && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          {feedback}
        </div>
      )}

      {loading ? (
        <p className="text-sm text-[var(--text-secondary)]">{t.common.loading}</p>
      ) : services.length === 0 ? (
        <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-10 text-center text-sm text-[var(--text-secondary)]">
          {t.common.noData}
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {services.map((svc) => (
            <div
              key={svc.id}
              className="flex flex-col justify-between rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <h3 className="font-semibold">{svc.name}</h3>
                  <span className="text-sm font-semibold text-[var(--accent-primary)]">
                    {formatMinorCurrency(svc.price_minor, "AZN")}
                  </span>
                </div>
                <p className="mt-1 text-xs text-[var(--text-secondary)]">
                  {svc.duration_minutes} {t.common.minutes} • {svc.is_active ? t.common.active : t.common.inactive}
                </p>
                {svc.description && (
                  <p className="mt-2 text-xs text-[var(--text-secondary)]">{svc.description}</p>
                )}
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {svc.staff_ids.map((id) => {
                    const st = staffList.find((s) => s.id === id);
                    return st ? (
                      <span
                        key={id}
                        className="rounded-lg bg-[var(--bg-muted)] px-2 py-0.5 text-[11px] text-[var(--text-secondary)]"
                      >
                        {st.display_name}
                      </span>
                    ) : null;
                  })}
                </div>
              </div>

              <div className="mt-4 flex justify-between border-t border-[var(--border-subtle)] pt-3">
                <button
                  type="button"
                  onClick={() => openEdit(svc)}
                  className="rounded-xl border border-[var(--border-subtle)] px-3 py-1.5 text-xs font-medium hover:bg-[var(--bg-muted)]"
                >
                  {t.common.edit}
                </button>
                <button
                  type="button"
                  onClick={() => toggleActive(svc)}
                  className="rounded-xl px-3 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-muted)]"
                >
                  {svc.is_active ? t.staff.deactivate : t.staff.activate}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-lg rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6">
            <h2 className="text-lg font-semibold">
              {editingId ? t.services.editService : t.services.addService}
            </h2>
            <form onSubmit={handleSave} className="mt-4 space-y-4">
              <div>
                <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">{t.services.name}</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-page)] px-3 py-2 text-sm outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">{t.services.description}</label>
                <textarea
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-page)] px-3 py-2 text-sm outline-none"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">{t.services.duration}</label>
                  <input
                    type="number"
                    min={5}
                    max={480}
                    required
                    value={duration}
                    onChange={(e) => setDuration(Number(e.target.value))}
                    className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-page)] px-3 py-2 text-sm outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">{t.services.price}</label>
                  <input
                    type="number"
                    min={0}
                    step="0.5"
                    required
                    value={priceAzn}
                    onChange={(e) => setPriceAzn(e.target.value)}
                    className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-page)] px-3 py-2 text-sm outline-none"
                  />
                </div>
              </div>
              <div>
                <label className="mb-2 block text-xs font-medium text-[var(--text-secondary)]">{t.services.assignedStaff}</label>
                <div className="grid gap-2 sm:grid-cols-2">
                  {staffList.map((member) => {
                    const checked = selectedStaffIds.includes(member.id);
                    return (
                      <label
                        key={member.id}
                        className="flex cursor-pointer items-center gap-2 rounded-xl border border-[var(--border-subtle)] px-3 py-2 text-xs"
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            setSelectedStaffIds((prev) =>
                              checked ? prev.filter((id) => id !== member.id) : [...prev, member.id]
                            )
                          }
                        />
                        <span>{member.display_name}</span>
                      </label>
                    );
                  })}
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
