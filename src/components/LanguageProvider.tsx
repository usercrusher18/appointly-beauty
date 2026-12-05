"use client";

import React, { createContext, useContext, useState } from "react";
import { useRouter } from "next/navigation";
import {
  getDictionary,
  LANGUAGE_COOKIE_NAME,
  resolveLanguage,
  type Dictionary,
  type LanguageCode,
} from "@/lib/i18n";

interface LanguageContextValue {
  lang: LanguageCode;
  t: Dictionary;
  setLanguage: (next: LanguageCode) => void;
}

const LanguageContext = createContext<LanguageContextValue | null>(null);

export function LanguageProvider({
  initialLang,
  children,
}: {
  initialLang: LanguageCode;
  children: React.ReactNode;
}) {
  const router = useRouter();
  const [lang, setLang] = useState<LanguageCode>(resolveLanguage(initialLang));

  const setLanguage = (next: LanguageCode) => {
    const resolved = resolveLanguage(next);
    setLang(resolved);
    document.cookie = `${LANGUAGE_COOKIE_NAME}=${resolved}; path=/; max-age=31536000; SameSite=Lax`;
    try {
      localStorage.setItem(LANGUAGE_COOKIE_NAME, resolved);
    } catch {
      // ignore storage errors
    }
    router.refresh();
  };

  return (
    <LanguageContext.Provider value={{ lang, t: getDictionary(lang), setLanguage }}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage() {
  const ctx = useContext(LanguageContext);
  if (!ctx) {
    throw new Error("useLanguage must be used within LanguageProvider");
  }
  return ctx;
}
