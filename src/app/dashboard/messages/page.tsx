"use client";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";

type Conversation = {
  id: string;
  customer_id: string;
  assigned_staff_id: string | null;
  last_message_at: string;
  customer?: { full_name: string; phone: string } | null;
  staff?: { display_name: string } | null;
};
type Message = { id: string; conversation_id: string; sender_role: "customer" | "business" | "staff"; body: string; created_at: string; read_at: string | null };

export default function MessagesInboxPage() {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [messages, setMessages] = useState<Message[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [draft, setDraft] = useState("");
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");

  const fetchInbox = useCallback(async () => {
    const res = await fetch("/api/dashboard/messages", { cache: "no-store" });
    const json = await res.json();
    if (!res.ok) throw new Error("Mesajlar yüklənmədi.");
    return json;
  }, []);

  const load = useCallback(async () => {
    try {
      const json = await fetchInbox();
      setConversations(json.conversations || []);
      setMessages(json.messages || []);
      setSelectedId((current) => current || json.conversations?.[0]?.id || "");
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Xəta baş verdi.");
    } finally {
      setLoading(false);
    }
  }, [fetchInbox]);

  useEffect(() => {
    let active = true;
    const syncInbox = async () => {
      try {
        const json = await fetchInbox();
        if (!active) return;
        setConversations(json.conversations || []);
        setMessages(json.messages || []);
        setSelectedId((current) => current || json.conversations?.[0]?.id || "");
        setError("");
      } catch (e) {
        if (active) setError(e instanceof Error ? e.message : "Xəta baş verdi.");
      } finally {
        if (active) setLoading(false);
      }
    };
    void syncInbox();
    const timer = window.setInterval(() => { void syncInbox(); }, 7000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [fetchInbox]);

  const active = conversations.find((c) => c.id === selectedId) || null;
  const visibleMessages = useMemo(
    () => messages.filter((m) => m.conversation_id === selectedId),
    [messages, selectedId]
  );

  async function send(event: FormEvent) {
    event.preventDefault();
    if (!selectedId || !draft.trim() || sending) return;
    setSending(true);
    setError("");
    try {
      const res = await fetch("/api/dashboard/messages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ conversation_id: selectedId, body: draft.trim() }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error("Mesaj göndərilmədi.");
      setMessages((current) => [...current, { ...json.message, conversation_id: selectedId, read_at: null }]);
      setDraft("");
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Xəta baş verdi.");
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Müştəri mesajları</h1>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">Müştərilərin randevuları barədə suallarını cavablandırın.</p>
      </div>
      {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      {loading ? <p className="text-sm text-[var(--text-secondary)]">Yüklənir...</p> : (
        <div className="grid min-h-[560px] gap-4 lg:grid-cols-[280px_1fr]">
          <aside className="overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
            <h2 className="border-b border-[var(--border-subtle)] p-4 text-sm font-semibold">Söhbətlər</h2>
            <div className="divide-y divide-[var(--border-subtle)]">
              {conversations.length === 0 ? <p className="p-5 text-sm text-[var(--text-secondary)]">Hələ mesaj yoxdur.</p> :
                conversations.map((c) => (
                  <button key={c.id} onClick={() => setSelectedId(c.id)} className={`w-full p-4 text-left hover:bg-[var(--bg-muted)] ${selectedId === c.id ? "bg-[var(--accent-soft)]" : ""}`}>
                    <p className="text-sm font-semibold">{c.customer?.full_name || "Müştəri"}</p>
                    <p className="mt-1 text-xs text-[var(--text-secondary)]">{c.staff?.display_name ? `Usta: ${c.staff.display_name}` : "Salon"}</p>
                    <p className="mt-1 text-[11px] text-[var(--text-secondary)]">{c.customer?.phone || ""}</p>
                  </button>
                ))}
            </div>
          </aside>
          <section className="flex min-h-[560px] flex-col rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
            {active ? <>
              <header className="border-b border-[var(--border-subtle)] p-4">
                <p className="font-semibold">{active.customer?.full_name || "Müştəri"}</p>
                <p className="text-xs text-[var(--text-secondary)]">{active.staff?.display_name ? `Təyin olunmuş usta: ${active.staff.display_name}` : "Salon söhbəti"}</p>
              </header>
              <div className="flex-1 space-y-3 overflow-y-auto p-4">
                {visibleMessages.map((m) => (
                  <div key={m.id} className={m.sender_role !== "customer" ? "ml-auto max-w-[85%] rounded-2xl rounded-br-sm bg-[var(--accent-primary)] p-3 text-sm text-white" : "mr-auto max-w-[85%] rounded-2xl rounded-bl-sm bg-[var(--bg-page)] p-3 text-sm"}>
                    <p>{m.body}</p>
                    <p className="mt-1 text-right text-[10px] opacity-70">{new Date(m.created_at).toLocaleString("az-AZ", { hour: "2-digit", minute: "2-digit" })}</p>
                  </div>
                ))}
              </div>
              <form onSubmit={send} className="flex gap-2 border-t border-[var(--border-subtle)] p-3">
                <input value={draft} onChange={(e) => setDraft(e.target.value)} maxLength={2000} placeholder="Cavabınızı yazın..." className="min-w-0 flex-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-page)] px-3 py-3 text-sm outline-none focus:border-[var(--accent-primary)]" />
                <button disabled={sending || !draft.trim()} className="rounded-xl bg-[var(--accent-primary)] px-4 text-sm font-medium text-white disabled:opacity-50">{sending ? "..." : "Göndər"}</button>
              </form>
            </> : <p className="m-auto p-6 text-sm text-[var(--text-secondary)]">Söhbət seçin.</p>}
          </section>
        </div>
      )}
    </div>
  );
}
