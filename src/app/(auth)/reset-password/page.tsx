"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { useLanguage } from "@/components/LanguageProvider";
import { LanguageSwitcher } from "@/components/LanguageSwitcher";

export default function ResetPasswordPage() {
  const { t } = useLanguage();
  const [ready, setReady] = useState(false);
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  useEffect(() => {
    let active = true;
    const supabase = createClient();
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (active && (event === "PASSWORD_RECOVERY" || session)) {
        setReady(true);
        setError(null);
      }
    });

    void supabase.auth.getSession().then(({ data, error: sessionError }) => {
      if (!active) return;
      if (sessionError || !data.session) {
        setError(t.auth.invalidResetLink);
        return;
      }
      setReady(true);
    }).catch(() => {
      if (active) setError(t.auth.invalidResetLink);
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [t.auth.invalidResetLink]);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!ready || loading) return;
    setError(null);

    if (password.length < 10) {
      setError(t.auth.passwordMinLength);
      return;
    }
    if (password !== confirmPassword) {
      setError(t.auth.passwordMismatch);
      return;
    }

    setLoading(true);
    try {
      const supabase = createClient();
      const { error: updateError } = await supabase.auth.updateUser({ password });
      if (updateError) {
        setError(updateError.message);
        return;
      }
      await supabase.auth.signOut();
      setSuccess(true);
      setPassword("");
      setConfirmPassword("");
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

        <h1 className="text-2xl font-semibold">{t.auth.resetPasswordTitle}</h1>

        {error && (
          <div role="alert" className="mt-4 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700">
            {error}
          </div>
        )}
        {success ? (
          <div className="mt-5 space-y-4">
            <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-sm text-emerald-800">
              {t.auth.passwordUpdated}
            </p>
            <Link href="/login" className="block w-full rounded-xl bg-[var(--accent-primary)] py-2.5 text-center text-sm font-medium text-white">
              {t.auth.loginButton}
            </Link>
          </div>
        ) : ready ? (
          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-[var(--text-secondary)]">{t.auth.newPassword}</label>
              <input
                type="password"
                required
                minLength={10}
                maxLength={72}
                autoComplete="new-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-page)] px-3.5 py-2.5 text-sm outline-none focus:border-[var(--accent-primary)]"
              />
              <p className="mt-1 text-xs text-[var(--text-secondary)]">{t.auth.passwordMinLength}</p>
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-medium text-[var(--text-secondary)]">{t.auth.confirmPassword}</label>
              <input
                type="password"
                required
                minLength={10}
                maxLength={72}
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(event) => setConfirmPassword(event.target.value)}
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-page)] px-3.5 py-2.5 text-sm outline-none focus:border-[var(--accent-primary)]"
              />
            </div>
            <button
              type="submit"
              disabled={loading || !password || !confirmPassword}
              className="w-full rounded-xl bg-[var(--accent-primary)] py-2.5 text-sm font-medium text-white hover:bg-[var(--accent-primary-hover)] disabled:opacity-60"
            >
              {loading ? t.common.loading : t.auth.resetPasswordButton}
            </button>
          </form>
        ) : (
          <div className="mt-5">
            <p className="text-sm text-[var(--text-secondary)]">{t.common.loading}</p>
            <Link href="/forgot-password" className="mt-4 inline-block text-sm font-medium text-[var(--accent-primary)] hover:underline">
              {t.auth.resetButton}
            </Link>
          </div>
        )}
      </div>
    </div>
  );
}
