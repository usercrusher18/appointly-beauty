"use client";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";

type Appointment = {
  id: string;
  start_at: string;
  end_at: string;
  status: string;
  service?: { name: string } | null;
  staff?: { display_name: string } | null;
};
type Message = { id: string; sender_role: "customer" | "business"; body: string; created_at: string };

export default function CustomerAppointmentsPage() {
  const [token, setToken] = useState("");
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [messages, setMessages] = useState<Message[]>([]);
  const [businessName, setBusinessName] = useState("Appointly");
  const [timezone, setTimezone] = useState("Asia/Baku");
  const [draft, setDraft] = useState("");
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const fromUrl = params.get("token") || "";
    const saved = fromUrl || window.sessionStorage.getItem("appointly_customer_token") || "";
    if (saved) {
      window.sessionStorage.setItem("appointly_customer_token", saved);
      window.history.replaceState({}, "", window.location.pathname);
      setToken(saved);
    } else {
      setError("Bu səhifəyə daxil olmaq üçün randevu təsdiqində verilən şəxsi keçid lazımdır.");
      setLoading(false);
    }
  }, []);

  const load = useCallback(async () => {
    if (!token) return;
    try {
      const res = await fetch("/api/customer/portal", {
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
      });
      const json = await res.json();
      if (!res.ok) throw new Error("Keçid etibarsızdır və ya müddəti bitib.");
      setAppointments(json.appointments || []);
      setMessages(json.messages || []);
      setBusinessName(json.business?.name || "Appointly");
      setTimezone(json.business?.timezone || "Asia/Baku");
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Məlumat yüklənmədi.");
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    if (!token) return;
    load();
    const timer = window.setInterval(load, 7000);
    return () => window.clearInterval(timer);
  }, [token, load, refresh]);

  const sortedAppointments = useMemo(
    () => [...appointments].sort((a, b) => b.start_at.localeCompare(a.start_at)),
    [appointments]
  );

  async function sendMessage(event: FormEvent) {
    event.preventDefault();
    if (!draft.trim() || !token || sending) return;
    setSending(true);
    setError("");
    try {
      const res = await fetch("/api/customer/portal", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ body: draft.trim() }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error("Mesaj göndərilmədi. Yenidən yoxlayın.");
      setMessages((current) => [...current, json.message]);
      setDraft("");
      setRefresh((v) => v + 1);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Mesaj göndərilmədi.");
    } finally {
      setSending(false);
    }
  }

  return (
    <main className="min-h-screen bg-[var(--bg-page)] px-4 py-8 text-[var(--text-primary)]">
      <div className="mx-auto max-w-3xl space-y-6">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-sm font-medium text-[var(--accent-primary)]">Appointly</p>
            <h1 className="text-2xl font-semibold">{businessName} · Randevularım</h1>
            <p className="mt-1 text-sm text-[var(--text-secondary)]">Keçmiş və gələcək randevularınız, salonla yazışma.</p>
          </div>
          <Link href="/" className="text-sm text-[var(--accent-primary)] hover:underline">Ana səhifə</Link>
        </header>

        {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
        {loading ? <p className="text-sm text-[var(--text-secondary)]">Yüklənir...</p> : token && (
          <>
            <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
              <h2 className="text-lg font-semibold">Randevu tarixçəsi</h2>
              <div className="mt-4 divide-y divide-[var(--border-subtle)]">
                {sortedAppointments.length === 0 ? <p className="py-5 text-sm text-[var(--text-secondary)]">Hələ randevunuz yoxdur.</p> :
                  sortedAppointments.map((a) => (
                    <article key={a.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                      <div>
                        <p className="font-medium">{a.service?.name || "Xidmət"}</p>
                        <p className="text-xs text-[var(--text-secondary)]">Usta: {a.staff?.display_name || "Təyin edilməyib"}</p>
                        <p className="text-xs text-[var(--text-secondary)]">{new Date(a.start_at).toLocaleString("az-AZ", { dateStyle: "medium", timeStyle: "short", timeZone: timezone })}</p>
                      </div>
                      <span className="rounded-full bg-[var(--bg-muted)] px-3 py-1 text-xs">{({
                        pending: "Gözləmədə", confirmed: "Təsdiqlənib", completed: "Tamamlanıb",
                        cancelled: "Ləğv edilib", no_show: "Gəlməyib"
                      } as Record<string,string>)[a.status] || a.status}</span>
                    </article>
                  ))}
              </div>
            </section>

            <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
              <h2 className="text-lg font-semibold">Salonla yazışma</h2>
              <p className="mt-1 text-xs text-[var(--text-secondary)]">Mesajınız salonun idarəetmə panelinə və seçilmiş ustaya aid söhbətə çatır.</p>
              <div className="mt-4 max-h-96 space-y-3 overflow-y-auto rounded-xl bg-[var(--bg-page)] p-3">
                {messages.length === 0 ? <p className="py-8 text-center text-sm text-[var(--text-secondary)]">Söhbətə başlamaq üçün mesaj yazın.</p> :
                  messages.map((m) => (
                    <div key={m.id} className={m.sender_role === "customer" ? "ml-auto max-w-[85%] rounded-2xl rounded-br-sm bg-[var(--accent-primary)] p-3 text-sm text-white" : "mr-auto max-w-[85%] rounded-2xl rounded-bl-sm border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 text-sm"}>
                      <p>{m.body}</p>
                      <p className={m.sender_role === "customer" ? "mt-1 text-right text-[10px] text-white/70" : "mt-1 text-right text-[10px] text-[var(--text-secondary)]"}>{new Date(m.created_at).toLocaleString("az-AZ", { hour: "2-digit", minute: "2-digit", day: "2-digit", month: "short" })}</p>
                    </div>
                  ))}
              </div>
              <form onSubmit={sendMessage} className="mt-3 flex gap-2">
                <input value={draft} onChange={(e) => setDraft(e.target.value)} maxLength={2000} placeholder="Mesajınızı yazın..." className="min-w-0 flex-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-page)] px-3 py-3 text-sm outline-none focus:border-[var(--accent-primary)]" />
                <button disabled={sending || !draft.trim()} className="rounded-xl bg-[var(--accent-primary)] px-4 text-sm font-medium text-white disabled:opacity-50">{sending ? "..." : "Göndər"}</button>
              </form>
            </section>
          </>
        )}
      </div>
    </main>
  );
}
