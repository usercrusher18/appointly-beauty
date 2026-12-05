"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { useLanguage } from "@/components/LanguageProvider";
import { LanguageSwitcher } from "@/components/LanguageSwitcher";

function toSlug(name: string) {
  return name
    .toLowerCase()
    .replace(/ə/g, "e")
    .replace(/ı/g, "i")
    .replace(/ö/g, "o")
    .replace(/ü/g, "u")
    .replace(/ç/g, "c")
    .replace(/ş/g, "s")
    .replace(/ğ/g, "g")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

export default function OnboardingPage() {
  const { t } = useLanguage();
  const router = useRouter();
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [phone, setPhone] = useState("");
  const [category, setCategory] = useState("beauty_salon");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleNameChange = (val: string) => {
    setName(val);
    setSlug(toSlug(val));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);

    const supabase = createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      router.push("/login");
      return;
    }

    await supabase.from("profiles").upsert({
      id: user.id,
      email: user.email,
      full_name: user.user_metadata?.full_name || null,
      preferred_language: "az",
    });

    const { data: business, error: bizError } = await supabase
      .from("businesses")
      .insert({
        owner_id: user.id,
        name: name.trim(),
        slug: slug.trim(),
        phone: phone.trim() || null,
        category,
        timezone: "Asia/Baku",
        currency: "AZN",
        default_language: "az",
      })
      .select("id")
      .single();

    if (bizError || !business) {
      setLoading(false);
      setError(bizError?.message || t.common.errorGeneric);
      return;
    }

    // Default business working hours (Mon-Sat 09:00-19:00, Sun closed)
    const hours = Array.from({ length: 7 }, (_, weekday) => ({
      business_id: business.id,
      weekday,
      is_open: weekday !== 0,
      open_time: "09:00",
      close_time: "19:00",
      break_start: "13:00",
      break_end: "14:00",
    }));
    await supabase.from("business_working_hours").insert(hours);

    // Initialize free plan subscription (never auto-activates paid plan)
    await supabase.from("business_subscriptions").insert({
      business_id: business.id,
      plan_id: "free",
      status: "active",
    });

    setLoading(false);
    router.push("/dashboard");
    router.refresh();
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-[var(--bg-page)] px-4 py-12">
      <div className="w-full max-w-lg rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-7 shadow-sm">
        <div className="mb-6 flex items-center justify-between">
          <span className="text-lg font-semibold">{t.common.appName}</span>
          <LanguageSwitcher />
        </div>

        <h1 className="text-2xl font-semibold">{t.auth.onboardingTitle}</h1>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">{t.auth.onboardingSubtitle}</p>

        {error && (
          <div className="mt-4 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-[var(--text-secondary)]">{t.auth.businessName}</label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => handleNameChange(e.target.value)}
              placeholder="Nərgiz Beauty Studio"
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-page)] px-3.5 py-2.5 text-sm outline-none focus:border-[var(--accent-primary)]"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-[var(--text-secondary)]">{t.auth.businessSlug}</label>
            <div className="flex items-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-page)] px-3.5 py-2.5 text-sm">
              <span className="text-[var(--text-secondary)]">appointly.com/book/</span>
              <input
                type="text"
                required
                value={slug}
                onChange={(e) => setSlug(toSlug(e.target.value))}
                className="ml-1 flex-1 bg-transparent outline-none"
              />
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-[var(--text-secondary)]">{t.auth.businessCategory}</label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-page)] px-3.5 py-2.5 text-sm outline-none focus:border-[var(--accent-primary)]"
            >
              <option value="beauty_salon">Gözəllik salonu / Beauty Salon</option>
              <option value="nail_studio">Dırnaq studiyası / Nail Studio</option>
              <option value="makeup_studio">Makiyaj studiyası / Makeup Studio</option>
              <option value="lash_brow_studio">Qaş və kirpik studiyası / Lash & Brow</option>
              <option value="barbershop">Bərbərxana / Barbershop</option>
              <option value="other">Digər / Other</option>
            </select>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-[var(--text-secondary)]">{t.auth.phone}</label>
            <input
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+994 50 123 45 67"
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-page)] px-3.5 py-2.5 text-sm outline-none focus:border-[var(--accent-primary)]"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-xl bg-[var(--accent-primary)] py-2.5 text-sm font-medium text-white hover:bg-[var(--accent-primary-hover)] disabled:opacity-60"
          >
            {loading ? t.common.loading : t.auth.completeSetup}
          </button>
        </form>
      </div>
    </div>
  );
}
