"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { useLanguage } from "@/components/LanguageProvider";
import { LanguageSwitcher } from "@/components/LanguageSwitcher";

export default function LoginPage() {
  const { t } = useLanguage();
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;
    setLoading(true);
    setError(null);
    try {
      const supabase = createClient();
      const { error: authError } = await supabase.auth.signInWithPassword({
        email: email.trim().toLowerCase(),
        password,
      });
      if (authError) {
        setError(authError.message);
        return;
      }

      const destinationRes = await fetch("/api/auth/destination", { cache: "no-store" });
      if (!destinationRes.ok) throw new Error("DESTINATION_UNAVAILABLE");
      const destinationJson = await destinationRes.json();
      const allowedDestinations = new Set(["/dashboard", "/staff-portal", "/onboarding"]);
      const destination = allowedDestinations.has(destinationJson.destination)
        ? destinationJson.destination
        : "/dashboard";
      router.replace(destination);
      router.refresh();
    } catch {
      setError(t.common.errorGeneric);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-[var(--bg-page)] px-4 py-12">
      <div className="w-full max-w-md rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-7 shadow-sm">
        <div className="mb-6 flex items-center justify-between">
          <Link href="/" className="text-lg font-semibold">{t.common.appName}</Link>
          <LanguageSwitcher />
        </div>

        <h1 className="text-2xl font-semibold">{t.auth.loginTitle}</h1>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">{t.auth.loginSubtitle}</p>

        {error && (
          <div className="mt-4 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-[var(--text-secondary)]">{t.auth.email}</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-page)] px-3.5 py-2.5 text-sm outline-none focus:border-[var(--accent-primary)]"
            />
          </div>
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label className="text-xs font-medium text-[var(--text-secondary)]">{t.auth.password}</label>
              <Link href="/forgot-password" className="text-xs text-[var(--accent-primary)] hover:underline">
                {t.auth.forgotLink}
              </Link>
            </div>
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-page)] px-3.5 py-2.5 text-sm outline-none focus:border-[var(--accent-primary)]"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-xl bg-[var(--accent-primary)] py-2.5 text-sm font-medium text-white transition-colors hover:bg-[var(--accent-primary-hover)] disabled:opacity-60"
          >
            {loading ? t.common.loading : t.auth.loginButton}
          </button>
        </form>

        <p className="mt-6 text-center text-xs text-[var(--text-secondary)]">
          {t.auth.noAccount}{" "}
          <Link href="/signup" className="font-medium text-[var(--accent-primary)] hover:underline">
            {t.auth.signupButton}
          </Link>
        </p>
      </div>
    </div>
  );
}
