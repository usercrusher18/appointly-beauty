"use client";

import { useCallback, useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { useLanguage } from "@/components/LanguageProvider";
import { localDateTimeToUtcMs } from "@/lib/booking/availability";
import type { Business } from "@/types/database";

export default function SettingsPage() {
  const { t } = useLanguage();
  const [business, setBusiness] = useState<Business | null>(null);
  const [planId, setPlanId] = useState<string>("free");
  const [monthlyCount, setMonthlyCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const fetchSettingsData = useCallback(async () => {
    const response = await fetch("/api/dashboard/business-settings", { cache: "no-store" });
    const json = await response.json().catch(() => ({}));
    if (!response.ok || !json.business) throw new Error("SETTINGS_LOAD_FAILED");
    const biz = json.business as Business;

    const now = new Date();
    const monthParts = Object.fromEntries(
      new Intl.DateTimeFormat("en-US", {
        timeZone: biz.timezone,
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
    const monthStart = new Date(localDateTimeToUtcMs(monthStartDate, 0, biz.timezone)).toISOString();
    const nextMonthStart = new Date(localDateTimeToUtcMs(nextMonthDate, 0, biz.timezone)).toISOString();

    const supabase = createClient();
    const [{ data: sub, error: subError }, { count, error: countError }] = await Promise.all([
      supabase.from("business_subscriptions")
        .select("plan_id, status, current_period_start, current_period_end")
        .eq("business_id", biz.id)
        .maybeSingle(),
      supabase.from("appointments")
        .select("id", { count: "exact", head: true })
        .eq("business_id", biz.id)
        .neq("status", "cancelled")
        .gte("start_at", monthStart)
        .lt("start_at", nextMonthStart),
    ]);

    if (subError || countError) throw new Error("USAGE_LOAD_FAILED");
    const subscriptionIsCurrent = Boolean(
      sub
      && sub.status === "active"
      && sub.current_period_start
      && sub.current_period_end
      && new Date(sub.current_period_start).getTime() <= now.getTime()
      && now.getTime() < new Date(sub.current_period_end).getTime()
    );

    return {
      business: biz,
      planId: subscriptionIsCurrent ? sub!.plan_id : "free",
      monthlyCount: count ?? 0,
    };
  }, []);

  const applySettingsData = useCallback((result: Awaited<ReturnType<typeof fetchSettingsData>>) => {
    setBusiness(result.business);
    setPlanId(result.planId);
    setMonthlyCount(result.monthlyCount);
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      applySettingsData(await fetchSettingsData());
    } catch {
      setError(t.common.errorGeneric);
    } finally {
      setLoading(false);
    }
  }, [applySettingsData, fetchSettingsData, t.common.errorGeneric]);

  useEffect(() => {
    let active = true;
    void fetchSettingsData().then((result) => {
      if (active) applySettingsData(result);
    }).catch(() => {
      if (active) setError(t.common.errorGeneric);
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [applySettingsData, fetchSettingsData, t.common.errorGeneric]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!business || saving) return;
    setSaving(true);
    setError(null);
    setFeedback(null);
    try {
      const response = await fetch("/api/dashboard/business-settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: business.name,
          description: business.description,
          phone: business.phone,
          email: business.email,
          address: business.address,
          default_language: business.default_language,
          slot_interval_minutes: business.slot_interval_minutes,
          booking_lead_time_minutes: business.booking_lead_time_minutes,
        }),
      });
      const json = await response.json().catch(() => ({}));
      if (!response.ok || !json.business) throw new Error("SETTINGS_SAVE_FAILED");
      setBusiness(json.business as Business);
      setFeedback(t.common.savedSuccess);
    } catch {
      setError(t.common.errorGeneric);
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return <p className="text-sm text-[var(--text-secondary)]">{t.common.loading}</p>;
  }

  if (!business) {
    return (
      <div className="space-y-3">
        <p role="alert" className="text-sm text-red-700">{error || t.common.errorGeneric}</p>
        <button type="button" onClick={() => void load()} className="rounded-xl border border-[var(--border-subtle)] px-4 py-2 text-sm">{t.common.retry}</button>
      </div>
    );
  }

  return (
    <div className="max-w-3xl space-y-8">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{t.settings.title}</h1>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">{t.settings.subtitle}</p>
      </div>

      {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
      {feedback && (
        <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          {feedback}
        </div>
      )}

      <form
        onSubmit={handleSave}
        className="space-y-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6"
      >
        <h2 className="text-base font-semibold">{t.settings.businessProfile}</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">{t.settings.businessName}</label>
            <input
              type="text"
              required
              maxLength={120}
              value={business.name}
              onChange={(e) => setBusiness({ ...business, name: e.target.value })}
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-page)] px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">{t.settings.phone}</label>
            <input
              type="tel"
              maxLength={40}
              value={business.phone || ""}
              onChange={(e) => setBusiness({ ...business, phone: e.target.value || null })}
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-page)] px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">{t.settings.email}</label>
            <input
              type="email"
              maxLength={254}
              value={business.email || ""}
              onChange={(e) => setBusiness({ ...business, email: e.target.value || null })}
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-page)] px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">{t.settings.address}</label>
            <input
              type="text"
              maxLength={240}
              value={business.address || ""}
              onChange={(e) => setBusiness({ ...business, address: e.target.value || null })}
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-page)] px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">{t.settings.defaultLanguage}</label>
            <select
              value={business.default_language}
              onChange={(e) =>
                setBusiness({ ...business, default_language: e.target.value as "az" | "en" })
              }
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-page)] px-3 py-2 text-sm"
            >
              <option value="az">Azərbaycan (AZ)</option>
              <option value="en">English (EN)</option>
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">{t.settings.slotInterval}</label>
            <input
              type="number"
              min={5}
              max={120}
              value={business.slot_interval_minutes}
              onChange={(e) =>
                setBusiness({ ...business, slot_interval_minutes: Number(e.target.value) })
              }
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-page)] px-3 py-2 text-sm"
            />
          </div>
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">{t.settings.description}</label>
          <textarea
            rows={2}
            maxLength={1000}
            value={business.description || ""}
            onChange={(e) => setBusiness({ ...business, description: e.target.value || null })}
            className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-page)] px-3 py-2 text-sm"
          />
        </div>

        <button
          type="submit"
          disabled={saving}
          className="rounded-xl bg-[var(--accent-primary)] px-5 py-2.5 text-sm font-medium text-white hover:bg-[var(--accent-primary-hover)] disabled:opacity-60"
        >
          {saving ? t.common.saving : t.common.save}
        </button>
      </form>

      <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6">
        <h2 className="text-base font-semibold">{t.settings.subscriptionTitle}</h2>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-sm">
              {t.settings.currentPlan}:{" "}
              <span className="font-semibold uppercase text-[var(--accent-primary)]">{planId}</span>
            </p>
            <p className="mt-1 text-xs text-[var(--text-secondary)]">
              {t.settings.monthlyUsage}: {monthlyCount} {planId === "free" ? "/ 20" : ""}
            </p>
          </div>
          <span className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-page)] px-3.5 py-2 text-xs font-medium text-[var(--text-secondary)]">
            {t.settings.proComingSoon}
          </span>
        </div>
        <p className="mt-3 text-xs text-[var(--text-secondary)]">{t.settings.proManualNotice}</p>
      </div>
    </div>
  );
}
