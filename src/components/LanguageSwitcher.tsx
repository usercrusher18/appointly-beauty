"use client";

import { useLanguage } from "./LanguageProvider";

export function LanguageSwitcher() {
  const { lang, setLanguage } = useLanguage();

  return (
    <div
      className="inline-flex items-center rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-0.5 text-xs font-medium"
      role="group"
      aria-label="Language switcher"
    >
      <button
        type="button"
        onClick={() => setLanguage("az")}
        className={`rounded-full px-2.5 py-1 transition-colors ${
          lang === "az"
            ? "bg-[var(--accent-primary)] text-white"
            : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
        }`}
      >
        AZ
      </button>
      <button
        type="button"
        onClick={() => setLanguage("en")}
        className={`rounded-full px-2.5 py-1 transition-colors ${
          lang === "en"
            ? "bg-[var(--accent-primary)] text-white"
            : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
        }`}
      >
        EN
      </button>
    </div>
  );
}
