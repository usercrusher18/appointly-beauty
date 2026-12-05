"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { useLanguage } from "@/components/LanguageProvider";
import type { Business } from "@/types/database";

export default function SettingsPage() {
  const { t, setLanguage } = useLanguage();
  const [business, setBusiness] = useState<Business | null>(null);
  const [planId, setPlanId] = useState<string>("free");
  const [monthlyCount, setMonthlyCount] = useState(0);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    const load = async () => {
      const supabase = createClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) return;

      const { data: biz } = await supabase
        .from("businesses")
        .select("*")
        .eq("owner_id", user.id)
        .limit(1)
        .single();

      if (!biz) return;
      setBusiness(biz as Business);

      const monthStart = new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString();
      const [{ data: sub }, { count }] = await Promise.all([
        supabase
          .from("business_subscriptions")
          .select("plan_id")
          .eq("business_id", biz.id)
          .maybeSingle(),
        supabase
          .from("appointments")
          .select("id", { count: "exact", head: true })
          .eq("business_id", biz.id)
          .neq("status", "cancelled")
          .gte("start_at", monthStart),
      ]);

      setPlanId(sub?.plan_id || "free");
      setMonthlyCount(count ?? 0);
    };
    load();
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!business) return;
    setSaving(true);
    const supabase = createClient();
    await supabase
      .from("businesses")
      .update({
        name: business.name,
        description: business.description,
        phone: business.phone,
        email: business.email,
        address: business.address,
        default_language: business.default_language,
        slot_interval_minutes: business.slot_interval_minutes,
        booking_lead_time_minutes: business.booking_lead_time_minutes,
        updated_at: new Date().toISOString(),
      })
      .eq("id", business.id);

    setLanguage(business.default_language);
    setSaving(false);
    setFeedback(t.common.savedSuccess);
    setTimeout(() => setFeedback(null), 3000);
  };

  if (!business) {
    return <p className="text-sm text-[var(--text-secondary)]">{t.common.loading}</p>;
  }

  return (
    <div className="max-w-3xl space-y-8">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{t.settings.title}</h1>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">{t.settings.subtitle}</p>
      </div>

      {feedback && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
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
              value={business.name}
              onChange={(e) => setBusiness({ ...business, name: e.target.value })}
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-page)] px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">{t.settings.phone}</label>
            <input
              type="tel"
              value={business.phone || ""}
              onChange={(e) => setBusiness({ ...business, phone: e.target.value })}
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-page)] px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">{t.settings.email}</label>
            <input
              type="email"
              value={business.email || ""}
              onChange={(e) => setBusiness({ ...business, email: e.target.value })}
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-page)] px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">{t.settings.address}</label>
            <input
              type="text"
              value={business.address || ""}
              onChange={(e) => setBusiness({ ...business, address: e.target.value })}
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
            value={business.description || ""}
            onChange={(e) => setBusiness({ ...business, description: e.target.value })}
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

      {/* Subscription Section (no fake payment / no auto-activation) */}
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
