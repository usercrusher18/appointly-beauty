"use client";

import { useCallback, useEffect, useState } from "react";
import Image from "next/image";
import { ExternalLink, ImagePlus, Palette, Save, UploadCloud } from "lucide-react";
import { useLanguage } from "@/components/LanguageProvider";
import { isNextImageOptimizableUrl } from "@/lib/images";

type Settings = {
  id: string;
  name: string;
  description: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  logo_url: string | null;
  cover_image_url: string | null;
  brand_primary_color: string;
  booking_notice: string | null;
  cancellation_policy: string | null;
  booking_enabled: boolean;
  allow_customer_notes: boolean;
  email_reminders_enabled: boolean;
  reminder_hours_before: number;
  slot_interval_minutes: number;
  booking_lead_time_minutes: number;
  max_advance_days: number;
  default_language: "az" | "en";
  timezone: string;
  slug: string;
};

export default function AppearancePage() {
  const { lang } = useLanguage();
  const az = lang === "az";
  const [settings, setSettings] = useState<Settings | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState<"logo" | "cover" | null>(null);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const fetchSettings = useCallback(async () => {
    const res = await fetch("/api/dashboard/business-settings", { cache: "no-store" });
    const json = await res.json();
    if (!res.ok) throw new Error(json.error || "LOAD_FAILED");
    return json.business as Settings;
  }, []);

  useEffect(() => {
    let active = true;
    void fetchSettings().then((business) => {
      if (!active) return;
      setSettings(business);
      setError("");
      setLoading(false);
    }).catch(() => {
      if (!active) return;
      setError(az ? "Parametrlər yüklənmədi." : "Settings could not be loaded.");
      setLoading(false);
    });
    return () => { active = false; };
  }, [fetchSettings, az]);

  const update = <K extends keyof Settings>(key: K, value: Settings[K]) => {
    setSettings((current) => current ? { ...current, [key]: value } : current);
  };

  const upload = async (file: File | undefined, kind: "logo" | "cover") => {
    if (!file || !settings) return;
    setUploading(kind);
    setError("");
    setSuccess("");
    try {
      const form = new FormData();
      form.append("file", file);
      form.append("folder", kind === "logo" ? "logos" : "covers");
      const res = await fetch("/api/dashboard/upload", { method: "POST", body: form });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "UPLOAD_FAILED");
      update(kind === "logo" ? "logo_url" : "cover_image_url", json.url);
      setSuccess(az ? "Şəkil yükləndi. Dəyişikliyi yadda saxlamağı unutma." : "Image uploaded. Remember to save your changes.");
    } catch {
      setError(az ? "Şəkil yüklənmədi. JPG, PNG və ya WEBP, maksimum 2 MB istifadə et." : "Upload failed. Use JPG, PNG or WEBP, maximum 2 MB.");
    } finally {
      setUploading(null);
    }
  };

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!settings || saving) return;
    setSaving(true);
    setError("");
    setSuccess("");
    try {
      const res = await fetch("/api/dashboard/business-settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: settings.name,
          description: settings.description,
          phone: settings.phone,
          email: settings.email,
          address: settings.address,
          logo_url: settings.logo_url,
          cover_image_url: settings.cover_image_url,
          brand_primary_color: settings.brand_primary_color,
          booking_notice: settings.booking_notice,
          cancellation_policy: settings.cancellation_policy,
          booking_enabled: settings.booking_enabled,
          allow_customer_notes: settings.allow_customer_notes,
          email_reminders_enabled: settings.email_reminders_enabled,
          reminder_hours_before: Number(settings.reminder_hours_before),
          slot_interval_minutes: Number(settings.slot_interval_minutes),
          booking_lead_time_minutes: Number(settings.booking_lead_time_minutes),
          max_advance_days: Number(settings.max_advance_days),
          default_language: settings.default_language,
          timezone: settings.timezone,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "SAVE_FAILED");
      setSettings(json.business);
      setSuccess(az ? "Salon parametrləri yadda saxlanıldı." : "Salon settings saved.");
    } catch (cause) {
      if (cause instanceof Error && cause.message === "EMAIL_REMINDERS_NOT_CONFIGURED") {
        setError(az
          ? "E-poçt xatırlatmaları hələ hazır deyil. E-poçt xidməti və avtomatik göndəriş konfiqurasiya edilməlidir."
          : "Email reminders are not ready yet. The email provider and scheduled delivery must be configured.");
        try { setSettings(await fetchSettings()); } catch { /* Keep the current form state if refresh fails. */ }
      } else {
        setError(az ? "Yadda saxlamaq mümkün olmadı. Məlumatları yoxla." : "Could not save settings. Check your values.");
      }
    } finally {
      setSaving(false);
    }
  };

  const label = "mb-1.5 block text-sm font-medium";
  const field = "w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-page)] px-3.5 py-2.5 text-sm outline-none focus:border-[var(--accent-primary)]";

  if (loading || !settings) {
    return <p className="text-sm text-[var(--text-secondary)]">{az ? "Yüklənir..." : "Loading..."}</p>;
  }

  return (
    <form onSubmit={save} className="mx-auto max-w-4xl space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="mb-2 flex items-center gap-2 text-[var(--accent-primary)]"><Palette className="h-5 w-5" /><span className="text-xs font-semibold uppercase tracking-wide">Appointly Studio</span></div>
          <h1 className="text-2xl font-semibold">{az ? "Salon görünüşü və rezervasiya" : "Salon appearance & booking"}</h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">{az ? "Bu parametrlər yalnız sənin salonuna tətbiq olunur." : "These settings apply only to your salon."}</p>
        </div>
        <a href={`/book/${settings.slug}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 rounded-xl border border-[var(--border-subtle)] px-3.5 py-2 text-sm font-medium"><ExternalLink className="h-4 w-4" />{az ? "Səhifəyə bax" : "View page"}</a>
      </header>

      {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      {success && <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">{success}</p>}

      <section className="space-y-5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 sm:p-6">
        <div><h2 className="font-semibold">{az ? "Brend görünüşü" : "Brand appearance"}</h2><p className="mt-1 text-xs text-[var(--text-secondary)]">{az ? "Loqo, banner və rəng seçimi." : "Choose your logo, cover and brand color."}</p></div>
        <div className="grid gap-5 sm:grid-cols-2">
          <div>
            <label className={label}>{az ? "Salon loqosu" : "Salon logo"}</label>
            <div className="flex min-h-28 items-center gap-4 rounded-xl border border-dashed border-[var(--border-subtle)] p-3">
              {settings.logo_url ? <Image src={settings.logo_url} alt="Salon logo" width={80} height={80} unoptimized={!isNextImageOptimizableUrl(settings.logo_url)} className="h-20 w-20 rounded-xl object-cover" /> : <div className="flex h-20 w-20 items-center justify-center rounded-xl bg-[var(--bg-muted)]"><ImagePlus className="h-7 w-7 text-[var(--text-secondary)]" /></div>}
              <label className="cursor-pointer text-sm font-medium text-[var(--accent-primary)]">{uploading === "logo" ? (az ? "Yüklənir..." : "Uploading...") : (az ? "Loqo yüklə" : "Upload logo")}<input type="file" accept="image/jpeg,image/png,image/webp" className="hidden" disabled={!!uploading} onChange={(e) => { void upload(e.target.files?.[0], "logo"); e.currentTarget.value = ""; }} /></label>
            </div>
          </div>
          <div>
            <label className={label}>{az ? "Üst banner" : "Cover image"}</label>
            <div className="space-y-2 rounded-xl border border-dashed border-[var(--border-subtle)] p-3">
              {settings.cover_image_url ? <Image src={settings.cover_image_url} alt="Salon cover" width={640} height={160} unoptimized={!isNextImageOptimizableUrl(settings.cover_image_url)} className="h-20 w-full rounded-lg object-cover" /> : <div className="flex h-20 items-center justify-center rounded-lg bg-[var(--bg-muted)]"><ImagePlus className="h-7 w-7 text-[var(--text-secondary)]" /></div>}
              <label className="inline-flex cursor-pointer items-center gap-2 text-sm font-medium text-[var(--accent-primary)]"><UploadCloud className="h-4 w-4" />{uploading === "cover" ? (az ? "Yüklənir..." : "Uploading...") : (az ? "Banner yüklə" : "Upload cover")}<input type="file" accept="image/jpeg,image/png,image/webp" className="hidden" disabled={!!uploading} onChange={(e) => { void upload(e.target.files?.[0], "cover"); e.currentTarget.value = ""; }} /></label>
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-4">
          <div><label className={label}>{az ? "Əsas rəng" : "Primary color"}</label><input type="color" value={settings.brand_primary_color || "#7c3aed"} onChange={(e) => update("brand_primary_color", e.target.value)} className="h-11 w-20 cursor-pointer rounded-lg border border-[var(--border-subtle)] bg-transparent p-1" /></div>
          <div className="min-w-0 flex-1"><label className={label}>{az ? "Canlı önizləmə" : "Live preview"}</label><div className="flex items-center gap-3 rounded-xl border border-[var(--border-subtle)] p-3"><span className="h-9 w-9 rounded-xl" style={{ backgroundColor: settings.brand_primary_color }} /><div className="min-w-0"><p className="truncate text-sm font-semibold">{settings.name}</p><p className="text-xs text-[var(--text-secondary)]">{az ? "Rezervasiya düyməsinin rəngi" : "Booking button color"}</p></div><span className="ml-auto rounded-lg px-3 py-2 text-xs font-semibold text-white" style={{ backgroundColor: settings.brand_primary_color }}>{az ? "Rezervasiya" : "Book now"}</span></div></div>
        </div>
      </section>

      <section className="space-y-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 sm:p-6">
        <div><h2 className="font-semibold">{az ? "İctimai salon məlumatları" : "Public salon information"}</h2><p className="mt-1 text-xs text-[var(--text-secondary)]">{az ? "Müştərilərin rezervasiya səhifəsində gördüyü məlumatlar." : "Information customers see on your booking page."}</p></div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div><label className={label}>{az ? "Salon adı" : "Salon name"}</label><input className={field} value={settings.name} onChange={(e) => update("name", e.target.value)} maxLength={120} required /></div>
          <div><label className={label}>{az ? "Telefon" : "Phone"}</label><input className={field} value={settings.phone || ""} onChange={(e) => update("phone", e.target.value || null)} maxLength={40} /></div>
          <div><label className={label}>{az ? "E-poçt" : "Email"}</label><input className={field} type="email" value={settings.email || ""} onChange={(e) => update("email", e.target.value || null)} /></div>
          <div><label className={label}>{az ? "Ünvan" : "Address"}</label><input className={field} value={settings.address || ""} onChange={(e) => update("address", e.target.value || null)} maxLength={240} /></div>
        </div>
        <div><label className={label}>{az ? "Salon haqqında" : "About the salon"}</label><textarea className={field} rows={3} value={settings.description || ""} onChange={(e) => update("description", e.target.value || null)} maxLength={1000} /></div>
        <div><label className={label}>{az ? "Rezervasiya səhifəsində elan" : "Booking page notice"}</label><textarea className={field} rows={2} value={settings.booking_notice || ""} onChange={(e) => update("booking_notice", e.target.value || null)} maxLength={500} placeholder={az ? "Müştərilər üçün vacib məlumat..." : "Important information for customers..."} /></div>
        <div><label className={label}>{az ? "Ləğv və gecikmə qaydaları" : "Cancellation & late policy"}</label><textarea className={field} rows={3} value={settings.cancellation_policy || ""} onChange={(e) => update("cancellation_policy", e.target.value || null)} maxLength={1000} /></div>
      </section>

      <section className="space-y-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 sm:p-6">
        <div><h2 className="font-semibold">{az ? "Rezervasiya qaydaları" : "Booking controls"}</h2><p className="mt-1 text-xs text-[var(--text-secondary)]">{az ? "Onlayn rezervasiyanın nə vaxt və necə qəbul ediləcəyini idarə et." : "Control when and how online bookings are accepted."}</p></div>
        <label className="flex items-center justify-between gap-4 rounded-xl bg-[var(--bg-page)] p-3"><span><span className="block text-sm font-medium">{az ? "Onlayn rezervasiyanı aktiv et" : "Enable online booking"}</span><span className="text-xs text-[var(--text-secondary)]">{az ? "Söndürüləndə müştərilər yeni rezervasiya yarada bilməyəcək." : "When disabled, customers cannot create new bookings."}</span></span><input type="checkbox" checked={settings.booking_enabled} onChange={(e) => update("booking_enabled", e.target.checked)} className="h-5 w-5 accent-[var(--accent-primary)]" /></label>
        <label className="flex items-center justify-between gap-4 rounded-xl bg-[var(--bg-page)] p-3"><span><span className="block text-sm font-medium">{az ? "Müştəri qeydlərinə icazə ver" : "Allow customer notes"}</span><span className="text-xs text-[var(--text-secondary)]">{az ? "Müştəri rezervasiya zamanı əlavə qeyd yaza bilər." : "Customers can add a note when booking."}</span></span><input type="checkbox" checked={settings.allow_customer_notes} onChange={(e) => update("allow_customer_notes", e.target.checked)} className="h-5 w-5 accent-[var(--accent-primary)]" /></label>
        <label className="flex items-center justify-between gap-4 rounded-xl bg-[var(--bg-page)] p-3"><span><span className="block text-sm font-medium">{az ? "E-poçt xatırlatmaları" : "Email reminders"}</span><span className="text-xs text-[var(--text-secondary)]">{az ? "Müştəri e-poçtu olduqda rezervasiyadan əvvəl xatırlatma göndər." : "Send an email reminder before an appointment when the customer has an email address."}</span></span><input type="checkbox" checked={settings.email_reminders_enabled} onChange={(e) => update("email_reminders_enabled", e.target.checked)} className="h-5 w-5 accent-[var(--accent-primary)]" /></label>
        <div className="max-w-xs"><label className={label}>{az ? "Xatırlatma neçə saat əvvəl göndərilsin?" : "Hours before appointment"}</label><input className={field} type="number" min={1} max={168} value={settings.reminder_hours_before} onChange={(e) => update("reminder_hours_before", Number(e.target.value))} /></div>
        <div className="grid gap-4 sm:grid-cols-3">
          <div><label className={label}>{az ? "Minimum öncədən (dəqiqə)" : "Minimum lead time (minutes)"}</label><input className={field} type="number" min={0} max={10080} value={settings.booking_lead_time_minutes} onChange={(e) => update("booking_lead_time_minutes", Number(e.target.value))} /></div>
          <div><label className={label}>{az ? "Maksimum öncədən (gün)" : "Maximum advance (days)"}</label><input className={field} type="number" min={1} max={365} value={settings.max_advance_days} onChange={(e) => update("max_advance_days", Number(e.target.value))} /></div>
          <div><label className={label}>{az ? "Standart interval (dəqiqə)" : "Default interval (minutes)"}</label><input className={field} type="number" min={5} max={120} value={settings.slot_interval_minutes} onChange={(e) => update("slot_interval_minutes", Number(e.target.value))} /></div>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div><label className={label}>{az ? "Saat qurşağı" : "Timezone"}</label><input className={field} value={settings.timezone} onChange={(e) => update("timezone", e.target.value)} placeholder="Asia/Baku" /></div>
          <div><label className={label}>{az ? "Standart dil" : "Default language"}</label><select className={field} value={settings.default_language} onChange={(e) => update("default_language", e.target.value as "az" | "en")}><option value="az">Azərbaycan dili</option><option value="en">English</option></select></div>
        </div>
      </section>

      <div className="flex justify-end"><button type="submit" disabled={saving || !!uploading} className="inline-flex items-center gap-2 rounded-xl bg-[var(--accent-primary)] px-5 py-3 text-sm font-semibold text-white disabled:opacity-60"><Save className="h-4 w-4" />{saving ? (az ? "Yadda saxlanılır..." : "Saving...") : (az ? "Bütün dəyişiklikləri yadda saxla" : "Save all changes")}</button></div>
    </form>
  );
}
