import type { Metadata } from "next";
import { cookies } from "next/headers";
import { LANGUAGE_COOKIE_NAME, resolveLanguage } from "@/lib/i18n";
import { LanguageProvider } from "@/components/LanguageProvider";
import { PublicFeedbackWidget } from "@/components/PublicFeedbackWidget";
import "./globals.css";

export const metadata: Metadata = {
  title: "Appointly — Gözəllik salonları üçün onlayn randevu sistemi",
  description:
    "Gözəllik salonları, saç, dırnaq və makiyaj studiyaları üçün müasir randevu, usta cədvəli və müştəri idarəetmə platforması.",
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const cookieStore = await cookies();
  const initialLang = resolveLanguage(cookieStore.get(LANGUAGE_COOKIE_NAME)?.value);

  return (
    <html lang={initialLang} suppressHydrationWarning>
      <body className="min-h-screen antialiased">
        <LanguageProvider initialLang={initialLang}>{children}</LanguageProvider>
        <PublicFeedbackWidget />
      </body>
    </html>
  );
}
