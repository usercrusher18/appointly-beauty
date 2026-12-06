"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import { Calendar, CheckCircle2, MapPin, Sparkles, UserCheck, Users } from "lucide-react";
import { useLanguage } from "@/components/LanguageProvider";
import { LanguageSwitcher } from "@/components/LanguageSwitcher";
import { getLocalDateString } from "@/lib/booking/availability";
import { isNextImageOptimizableUrl } from "@/lib/images";
import type { AvailabilitySlot } from "@/lib/booking/availability";
export type PublicBookingBusiness = {
  slug: string;
  name: string;
  description: string | null;
  booking_notice: string | null;
  cancellation_policy: string | null;
  logo_url: string | null;
  cover_image_url: string | null;
  brand_primary_color: string | null;
  address: string | null;
  timezone: string;
  allow_customer_notes: boolean;
};

export type PublicBookingService = { id: string; name: string };
export type PublicBookingStaff = {
  id: string;
  display_name: string;
  bio: string | null;
  avatar_url: string | null;
};

export function PublicBookingFlow({
  business,
  services,
  staff,
  staffServices,
}: {
  business: PublicBookingBusiness;
  services: PublicBookingService[];
  staff: PublicBookingStaff[];
  staffServices: Array<{ staff_id: string; service_id: string }>;
}) {
  const { t, lang } = useLanguage();
  const brandStyle = {
    "--accent-primary": business.brand_primary_color || "#7c3aed",
    "--accent-primary-hover": business.brand_primary_color || "#7c3aed",
    "--accent-soft": `color-mix(in srgb, ${business.brand_primary_color || "#7c3aed"} 12%, white)`,
  } as React.CSSProperties;
  const [selectedServiceId, setSelectedServiceId] = useState<string>(services[0]?.id || "");
  const [selectedStaffId, setSelectedStaffId] = useState<string | null>(null); // null = "Any available specialist"
  const [selectedDate, setSelectedDate] = useState<string>(() => getLocalDateString(new Date(), business.timezone));
  const [selectedTime, setSelectedTime] = useState("");
  const [slots, setSlots] = useState<AvailabilitySlot[]>([]);
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [selectedSlot, setSelectedSlot] = useState<AvailabilitySlot | null>(null);
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const idempotencyRef = useRef<{ signature: string; key: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState<{
    appointment_id: string;
    assigned_staff_id: string | null;
    start_at: string;
  } | null>(null);

  const selectedService = useMemo(
    () => services.find((s) => s.id === selectedServiceId) || null,
    [services, selectedServiceId]
  );

  // Only show active staff assigned to the selected service
  const eligibleStaff = useMemo(() => {
    if (!selectedServiceId) return [];
    const allowedIds = new Set(
      staffServices.filter((ss) => ss.service_id === selectedServiceId).map((ss) => ss.staff_id)
    );
    return staff.filter((s) => allowedIds.has(s.id));
  }, [staff, staffServices, selectedServiceId]);

  useEffect(() => {
    if (!selectedServiceId || !selectedDate || !selectedTime) {
      return;
    }
    let cancelled = false;

    const fetchSlots = async () => {
      const params = new URLSearchParams({
        slug: business.slug,
        serviceId: selectedServiceId,
        date: selectedDate,
        time: selectedTime,
      });
      if (selectedStaffId) {
        params.set("staffId", selectedStaffId);
      }

      try {
        const res = await fetch(`/api/public/availability?${params.toString()}`);
        const json = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error("Availability request failed");
        if (!cancelled) {
          const availableSlots = Array.isArray(json.slots) ? json.slots : [];
          setSlots(availableSlots);
          setSelectedSlot(availableSlots[0] || null);
        }
      } catch {
        if (!cancelled) {
          setSlots([]);
          setSelectedSlot(null);
          setError(t.common.errorGeneric);
        }
      } finally {
        if (!cancelled) setLoadingSlots(false);
      }
    };

    fetchSlots();
    return () => {
      cancelled = true;
    };
  }, [business.slug, selectedServiceId, selectedStaffId, selectedDate, selectedTime, t.common.errorGeneric]);

  const handleConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingRef.current || !selectedService || !selectedSlot) return;

    submittingRef.current = true;
    setSubmitting(true);
    setError(null);

    try {
    const payload = {
      business_slug: business.slug,
      service_id: selectedService.id,
      staff_id: selectedStaffId,
      start_at: selectedSlot.startAtIso,
      customer_name: customerName,
      customer_phone: customerPhone,
      notes: notes || null,
    };
    const signature = JSON.stringify(payload);
    if (!idempotencyRef.current || idempotencyRef.current.signature !== signature) {
      idempotencyRef.current = { signature, key: crypto.randomUUID() };
    }
    const res = await fetch("/api/public/book", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...payload, idempotency_key: idempotencyRef.current.key }),
    });

    const json = await res.json().catch(() => ({}));

    if (!res.ok) {
      const code = json.error as keyof typeof t.booking.errors;
      setError(t.booking.errors[code] || t.common.errorGeneric);
      return;
    }

    setConfirmation({ ...json.booking });
    } catch {
      setError(t.common.errorGeneric);
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  if (confirmation) {
    const assignedStaff = staff.find((s) => s.id === confirmation.assigned_staff_id);
    return (
      <div className="min-h-screen bg-[var(--bg-page)] px-4 py-12">
        <div className="mx-auto max-w-lg rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-8 text-center shadow-sm">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
            <CheckCircle2 className="h-6 w-6" />
          </div>
          <h1 className="text-2xl font-semibold">{t.booking.bookingConfirmed}</h1>
          <p className="mt-2 text-sm text-[var(--text-secondary)]">{t.booking.bookingConfirmedDesc}</p>

          <div className="mt-6 space-y-2.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-page)] p-5 text-left text-sm">
            <div className="flex justify-between">
              <span className="text-[var(--text-secondary)]">{t.appointments.service}</span>
              <span className="font-medium">{selectedService?.name}</span>
            </div>
            {assignedStaff && (
              <div className="flex justify-between">
                <span className="text-[var(--text-secondary)]">{t.appointments.staffMember}</span>
                <span className="font-medium">{assignedStaff.display_name}</span>
              </div>
            )}
            <div className="flex justify-between">
              <span className="text-[var(--text-secondary)]">{t.appointments.dateTime}</span>
              <span className="font-medium">
                {new Date(confirmation.start_at).toLocaleString(lang === "az" ? "az-AZ" : "en-US", {
                  dateStyle: "medium",
                  timeStyle: "short",
                  timeZone: business.timezone,
                })}
              </span>
            </div>
          </div>

          <p className="mt-6 rounded-xl bg-[var(--bg-page)] px-4 py-3 text-sm text-[var(--text-secondary)]">
            Randevunuz təsdiqləndi. Müştəri portalına giriş təhlükəsiz telefon/e-poçt təsdiqi əlavə edilənədək müvəqqəti dayandırılıb.
          </p>

          <button
            type="button"
            onClick={() => {
              setConfirmation(null);
              idempotencyRef.current = null;
              setSelectedSlot(null);
            }}
            className="mt-3 w-full rounded-xl bg-[var(--accent-primary)] py-2.5 text-sm font-medium text-white hover:bg-[var(--accent-primary-hover)]"
          >
            {t.booking.bookAnother}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[var(--bg-page)] pb-16" style={brandStyle}>
      {/* Salon Header */}
      <header className="border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]">
        {business.cover_image_url && <div className="h-32 w-full overflow-hidden sm:h-44"><Image src={business.cover_image_url} alt="" width={1280} height={320} unoptimized={!isNextImageOptimizableUrl(business.cover_image_url)} className="h-full w-full object-cover" /></div>}
        <div className="mx-auto flex max-w-3xl items-center justify-between px-4 py-5 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center overflow-hidden rounded-xl bg-[var(--accent-primary)] text-white">
              {business.logo_url ? <Image src={business.logo_url} alt="" width={40} height={40} unoptimized={!isNextImageOptimizableUrl(business.logo_url)} className="h-full w-full object-cover" /> : <Sparkles className="h-5 w-5" />}
            </div>
            <div>
              <h1 className="text-lg font-semibold sm:text-xl">{business.name}</h1>
              {business.address && (
                <p className="flex items-center gap-1 text-xs text-[var(--text-secondary)]">
                  <MapPin className="h-3.5 w-3.5" />
                  {business.address}
                </p>
              )}
            </div>
          </div>
          <LanguageSwitcher />
        </div>
      </header>

      <main className="mx-auto mt-8 max-w-3xl space-y-6 px-4 sm:px-6">
        {business.description && (
          <p className="text-sm leading-relaxed text-[var(--text-secondary)]">{business.description}</p>
        )}
        {business.booking_notice && (
          <aside className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
            <h2 className="text-sm font-semibold">{lang === "az" ? "Vacib məlumat" : "Important information"}</h2>
            <p className="mt-1 whitespace-pre-wrap text-sm leading-relaxed text-[var(--text-secondary)]">{business.booking_notice}</p>
          </aside>
        )}
        {business.cancellation_policy && (
          <aside className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
            <h2 className="text-sm font-semibold">{lang === "az" ? "Ləğv və gecikmə qaydaları" : "Cancellation & late policy"}</h2>
            <p className="mt-1 whitespace-pre-wrap text-sm leading-relaxed text-[var(--text-secondary)]">{business.cancellation_policy}</p>
          </aside>
        )}

        {/* Step 1: Select Service */}
        <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 sm:p-6">
          <h2 className="text-base font-semibold">{t.booking.step1}</h2>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            {services.map((svc) => {
              const active = svc.id === selectedServiceId;
              return (
                <button
                  key={svc.id}
                  type="button"
                  disabled={submitting}
                  onClick={() => {
                    if (selectedServiceId === svc.id) return;
                    setSelectedServiceId(svc.id);
                    setSelectedStaffId(null);
                    setSelectedSlot(null);
                    setSlots([]);
                    setError(null);
                    setLoadingSlots(Boolean(selectedDate && selectedTime));
                  }}
                  className={`rounded-xl border p-4 text-left transition-colors ${
                    active
                      ? "border-[var(--accent-primary)] bg-[var(--accent-soft)]"
                      : "border-[var(--border-subtle)] bg-[var(--bg-page)] hover:bg-[var(--bg-muted)]"
                  }`}
                >
                  <span className="text-sm font-semibold">{svc.name}</span>
                </button>
              );
            })}
          </div>
        </section>

        {/* Step 2: Select Staff (only if eligible staff exist for the service) */}
        {eligibleStaff.length > 0 && (
          <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 sm:p-6">
            <h2 className="text-base font-semibold">{t.booking.step2}</h2>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <button
                type="button"
                disabled={submitting}
                onClick={() => {
                  if (selectedStaffId === null) return;
                  setSelectedStaffId(null);
                  setSelectedSlot(null);
                  setSlots([]);
                  setError(null);
                  setLoadingSlots(Boolean(selectedServiceId && selectedDate && selectedTime));
                }}
                className={`flex items-center gap-3 rounded-xl border p-3.5 text-left transition-colors ${
                  selectedStaffId === null
                    ? "border-[var(--accent-primary)] bg-[var(--accent-soft)]"
                    : "border-[var(--border-subtle)] bg-[var(--bg-page)] hover:bg-[var(--bg-muted)]"
                }`}
              >
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--bg-surface)] text-[var(--accent-primary)]">
                  <Users className="h-5 w-5" />
                </div>
                <div>
                  <p className="text-sm font-semibold">{t.booking.anySpecialist}</p>
                  <p className="text-xs text-[var(--text-secondary)]">{t.booking.anySpecialistDesc}</p>
                </div>
              </button>

              {eligibleStaff.map((member) => {
                const active = selectedStaffId === member.id;
                return (
                  <button
                    key={member.id}
                    type="button"
                    disabled={submitting}
                    onClick={() => {
                      if (selectedStaffId === member.id) return;
                      setSelectedStaffId(member.id);
                      setSelectedSlot(null);
                      setSlots([]);
                      setError(null);
                      setLoadingSlots(Boolean(selectedServiceId && selectedDate && selectedTime));
                    }}
                    className={`flex items-center gap-3 rounded-xl border p-3.5 text-left transition-colors ${
                      active
                        ? "border-[var(--accent-primary)] bg-[var(--accent-soft)]"
                        : "border-[var(--border-subtle)] bg-[var(--bg-page)] hover:bg-[var(--bg-muted)]"
                    }`}
                  >
                    {member.avatar_url ? (
                      <Image
                        src={member.avatar_url}
                        alt={member.display_name}
                        width={40}
                        height={40}
                        unoptimized={!isNextImageOptimizableUrl(member.avatar_url)}
                        className="h-10 w-10 shrink-0 rounded-full object-cover"
                      />
                    ) : (
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--bg-surface)] text-[var(--accent-primary)]">
                        <UserCheck className="h-5 w-5" />
                      </div>
                    )}
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold">{member.display_name}</p>
                      {member.bio && (
                        <p className="truncate text-xs text-[var(--text-secondary)]">{member.bio}</p>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </section>
        )}

        {/* Step 3 & 4: Date & Available Time Slots */}
        <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-base font-semibold">{t.booking.step3}</h2>
            <div className="flex items-center gap-2">
              <Calendar className="h-4 w-4 text-[var(--text-secondary)]" />
              <input
                type="date"
                disabled={submitting}
                min={getLocalDateString(new Date(), business.timezone)}
                value={selectedDate}
                onChange={(e) => {
                  const date = e.target.value;
                  if (date === selectedDate) return;
                  setSelectedDate(date);
                  setSelectedSlot(null);
                  setSlots([]);
                  setError(null);
                  setLoadingSlots(Boolean(selectedServiceId && date && selectedTime));
                }}
                className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-page)] px-3 py-1.5 text-sm"
              />
            </div>
          </div>

          <h3 className="mt-5 text-sm font-medium text-[var(--text-secondary)]">{t.booking.step4}</h3>
          <div className="mt-3 max-w-xs">
            <input type="time" step={60} disabled={submitting} value={selectedTime}
              onChange={(event) => {
                const time = event.target.value;
                if (time === selectedTime) return;
                setSelectedTime(time);
                setSelectedSlot(null);
                setSlots([]);
                setError(null);
                setLoadingSlots(Boolean(selectedServiceId && selectedDate && time));
              }}
              aria-label={t.booking.exactTime}
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-page)] px-3.5 py-3 text-base outline-none focus:border-[var(--accent-primary)]" />
          </div>
          {error ? (
            <p role="alert" className="mt-3 rounded-xl bg-red-50 p-4 text-sm text-red-700">{error}</p>
          ) : loadingSlots ? (
            <p className="mt-3 text-sm text-[var(--text-secondary)]">{t.booking.checkingTime}</p>
          ) : selectedTime && selectedSlot && slots.length > 0 ? (
            <p className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">{t.booking.timeAvailable}: {selectedSlot.time}</p>
          ) : selectedTime ? (
            <p className="mt-3 rounded-xl bg-[var(--bg-page)] p-4 text-sm text-[var(--text-secondary)]">{t.booking.noSlots}</p>
          ) : (
            <p className="mt-3 text-sm text-[var(--text-secondary)]">{t.booking.exactTimeHint}</p>
          )}
        </section>

        {/* Step 5: Customer Details & Confirm */}
        {selectedSlot && (
          <form
            onSubmit={handleConfirm}
            className="space-y-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 sm:p-6"
          >
            <h2 className="text-base font-semibold">{t.booking.step5}</h2>

            {error && (
              <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700">
                {error}
              </div>
            )}

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">{t.booking.yourName}</label>
                <input
                  type="text"
                  required
                  disabled={submitting}
                  maxLength={120}
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-page)] px-3.5 py-2.5 text-sm outline-none focus:border-[var(--accent-primary)]"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">{t.booking.yourPhone}</label>
                <input
                  type="tel"
                  required
                  disabled={submitting}
                  maxLength={32}
                  placeholder={t.booking.phonePlaceholder}
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                  className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-page)] px-3.5 py-2.5 text-sm outline-none focus:border-[var(--accent-primary)]"
                />
              </div>
            </div>

                        {business.allow_customer_notes && <div>
              <label className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">{t.booking.notesOptional}</label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-page)] px-3.5 py-2.5 text-sm outline-none focus:border-[var(--accent-primary)]"
              />
            </div>}

            <button
              type="submit"
              disabled={submitting}
              className="w-full rounded-xl bg-[var(--accent-primary)] py-3 text-sm font-medium text-white transition-colors hover:bg-[var(--accent-primary-hover)] disabled:opacity-60"
            >
              {submitting ? t.common.loading : t.booking.confirmBooking}
            </button>
          </form>
        )}
      </main>
    </div>
  );
}
