"use client";

import Link from "next/link";
import { Calendar, Check, Clock, ShieldCheck, Sparkles, Users } from "lucide-react";
import { useLanguage } from "@/components/LanguageProvider";
import { LanguageSwitcher } from "@/components/LanguageSwitcher";
import { ThemeToggle } from "@/components/ThemeToggle";

export default function LandingPage() {
  const { t } = useLanguage();

  return (
    <div className="min-h-screen bg-[var(--bg-page)] text-[var(--text-primary)]">
      {/* Header */}
      <header className="sticky top-0 z-30 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3.5 sm:px-6">
          <Link href="/" className="flex items-center gap-2 font-semibold tracking-tight">
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[var(--accent-primary)] text-white">
              <Sparkles className="h-4 w-4" />
            </span>
            <span className="text-lg">{t.common.appName}</span>
          </Link>

          <nav className="hidden items-center gap-6 text-sm text-[var(--text-secondary)] md:flex">
            <a href="#features" className="hover:text-[var(--text-primary)]">{t.landing.navFeatures}</a>
            <a href="#how-it-works" className="hover:text-[var(--text-primary)]">{t.landing.navHowItWorks}</a>
            <a href="#pricing" className="hover:text-[var(--text-primary)]">{t.landing.navPricing}</a>
            <a href="#faq" className="hover:text-[var(--text-primary)]">{t.landing.navFaq}</a>
          </nav>

          <div className="flex items-center gap-2.5">
            <LanguageSwitcher />
            <ThemeToggle />
            <Link
              href="/login"
              className="hidden rounded-xl px-3.5 py-2 text-sm font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] sm:inline-flex"
            >
              {t.landing.login}
            </Link>
            <Link
              href="/signup"
              className="rounded-xl bg-[var(--accent-primary)] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[var(--accent-primary-hover)]"
            >
              {t.landing.getStarted}
            </Link>
          </div>
        </div>
      </header>

      <main>
        {/* Hero */}
        <section className="landing-hero mx-auto max-w-5xl px-4 pb-20 pt-16 text-center sm:px-6 sm:pt-24">
          <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-1 text-xs font-medium text-[var(--text-secondary)]">
            <Sparkles className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
            {t.landing.heroBadge}
          </div>
          <h1 className="mx-auto max-w-3xl text-4xl font-semibold tracking-tight sm:text-5xl md:text-6xl">
            {t.landing.heroTitle}
          </h1>
          <p className="mx-auto mt-5 max-w-2xl text-base leading-relaxed text-[var(--text-secondary)] sm:text-lg">
            {t.landing.heroSubtitle}
          </p>
          <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
            <Link
              href="/signup"
              className="rounded-xl bg-[var(--accent-primary)] px-6 py-3 text-sm font-medium text-white transition-colors hover:bg-[var(--accent-primary-hover)]"
            >
              {t.landing.heroCtaPrimary}
            </Link>
            <a
              href="#how-it-works"
              className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-6 py-3 text-sm font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-muted)]"
            >
              {t.landing.heroCtaSecondary}
            </a>
          </div>
        </section>

        {/* Features */}
        <section id="features" className="border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] py-20">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <div className="mx-auto max-w-2xl text-center">
              <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">{t.landing.featuresTitle}</h2>
              <p className="mt-3 text-sm text-[var(--text-secondary)] sm:text-base">{t.landing.featuresSubtitle}</p>
            </div>

            <div className="mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
              {[
                { icon: Users, title: t.landing.feature1Title, desc: t.landing.feature1Desc },
                { icon: Calendar, title: t.landing.feature2Title, desc: t.landing.feature2Desc },
                { icon: ShieldCheck, title: t.landing.feature3Title, desc: t.landing.feature3Desc },
                { icon: Clock, title: t.landing.feature4Title, desc: t.landing.feature4Desc },
              ].map((item) => (
                <div
                  key={item.title}
                  className="landing-feature rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-page)] p-6"
                >
                  <div className="mb-4 flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent-primary)]">
                    <item.icon className="h-5 w-5" />
                  </div>
                  <h3 className="text-base font-semibold">{item.title}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-[var(--text-secondary)]">{item.desc}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* How It Works */}
        <section id="how-it-works" className="py-20">
          <div className="mx-auto max-w-5xl px-4 sm:px-6">
            <h2 className="text-center text-2xl font-semibold tracking-tight sm:text-3xl">{t.landing.howTitle}</h2>
            <div className="mt-12 grid gap-6 md:grid-cols-3">
              {[
                { title: t.landing.how1Title, desc: t.landing.how1Desc },
                { title: t.landing.how2Title, desc: t.landing.how2Desc },
                { title: t.landing.how3Title, desc: t.landing.how3Desc },
              ].map((step) => (
                <div
                  key={step.title}
                  className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6"
                >
                  <h3 className="text-base font-semibold">{step.title}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-[var(--text-secondary)]">{step.desc}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Pricing */}
        <section id="pricing" className="border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] py-20">
          <div className="mx-auto max-w-4xl px-4 sm:px-6">
            <div className="text-center">
              <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">{t.landing.pricingTitle}</h2>
              <p className="mt-3 text-sm text-[var(--text-secondary)] sm:text-base">{t.landing.pricingSubtitle}</p>
            </div>

            <div className="mt-12 grid gap-6 md:grid-cols-2">
              {/* Free Plan */}
              <div className="flex flex-col justify-between rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-page)] p-7">
                <div>
                  <h3 className="text-lg font-semibold">{t.landing.freeName}</h3>
                  <div className="mt-3 flex items-baseline gap-1">
                    <span className="text-3xl font-semibold">{t.landing.freePrice}</span>
                    <span className="text-sm text-[var(--text-secondary)]">{t.landing.perMonth}</span>
                  </div>
                  <ul className="mt-6 space-y-3 text-sm text-[var(--text-secondary)]">
                    {[t.landing.freeFeat1, t.landing.freeFeat2, t.landing.freeFeat3, t.landing.freeFeat4].map((feat) => (
                      <li key={feat} className="flex items-center gap-2.5">
                        <Check className="h-4 w-4 shrink-0 text-[var(--accent-primary)]" />
                        <span>{feat}</span>
                      </li>
                    ))}
                  </ul>
                </div>
                <Link
                  href="/signup"
                  className="mt-8 block rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] py-2.5 text-center text-sm font-medium hover:bg-[var(--bg-muted)]"
                >
                  {t.landing.getStarted}
                </Link>
              </div>

              {/* Pro Plan */}
              <div className="flex flex-col justify-between rounded-2xl border-2 border-[var(--accent-primary)] bg-[var(--bg-page)] p-7">
                <div>
                  <h3 className="text-lg font-semibold">{t.landing.proName}</h3>
                  <div className="mt-3 flex items-baseline gap-1">
                    <span className="text-3xl font-semibold">{t.landing.proPrice}</span>
                    <span className="text-sm text-[var(--text-secondary)]">{t.landing.perMonth}</span>
                  </div>
                  <p className="mt-1 text-xs text-[var(--text-secondary)]">{t.landing.proNote}</p>
                  <ul className="mt-6 space-y-3 text-sm text-[var(--text-secondary)]">
                    {[t.landing.proFeat1, t.landing.proFeat2, t.landing.proFeat3, t.landing.proFeat4].map((feat) => (
                      <li key={feat} className="flex items-center gap-2.5">
                        <Check className="h-4 w-4 shrink-0 text-[var(--accent-primary)]" />
                        <span>{feat}</span>
                      </li>
                    ))}
                  </ul>
                </div>
                <Link
                  href="/signup"
                  className="mt-8 block rounded-xl bg-[var(--accent-primary)] py-2.5 text-center text-sm font-medium text-white hover:bg-[var(--accent-primary-hover)]"
                >
                  {t.landing.getStarted}
                </Link>
              </div>
            </div>
          </div>
        </section>

        {/* FAQ */}
        <section id="faq" className="py-20">
          <div className="mx-auto max-w-3xl px-4 sm:px-6">
            <h2 className="text-center text-2xl font-semibold tracking-tight sm:text-3xl">{t.landing.faqTitle}</h2>
            <div className="mt-10 space-y-4">
              {[
                { q: t.landing.faq1Q, a: t.landing.faq1A },
                { q: t.landing.faq2Q, a: t.landing.faq2A },
                { q: t.landing.faq3Q, a: t.landing.faq3A },
              ].map((item) => (
                <div
                  key={item.q}
                  className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5"
                >
                  <h3 className="text-sm font-semibold sm:text-base">{item.q}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-[var(--text-secondary)]">{item.a}</p>
                </div>
              ))}
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] py-8">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 px-4 text-xs text-[var(--text-secondary)] sm:flex-row sm:px-6">
          <span>© {new Date().getFullYear()} {t.common.appName}. {t.landing.footerRights}</span>
          <div className="flex items-center gap-4">
            <Link href="/login" className="hover:text-[var(--text-primary)]">{t.landing.login}</Link>
            <Link href="/signup" className="hover:text-[var(--text-primary)]">{t.landing.getStarted}</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
