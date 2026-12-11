"use client";

import { useState } from "react";
import type { FormEvent } from "react";
import { Bug, Lightbulb, LoaderCircle, MessageCircle, Send, X } from "lucide-react";

type Category = "bug" | "suggestion" | "other";

export function PublicFeedbackWidget() {
  const [open, setOpen] = useState(false);
  const [category, setCategory] = useState<Category>("bug");
  const [message, setMessage] = useState("");
  const [website, setWebsite] = useState("");
  const [status, setStatus] = useState<"idle" | "sending" | "sent" | "error" | "limited">("idle");

  function toggleFeedback() {
    if (!open && status === "sent") setStatus("idle");
    setOpen(!open);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (status === "sending") return;
    setStatus("sending");

    try {
      const response = await fetch("/api/public/feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          category,
          message,
          page_path: window.location.pathname,
          website,
        }),
      });

      if (response.status === 429) {
        setStatus("limited");
        return;
      }
      if (!response.ok) throw new Error("Feedback submission failed");

      setStatus("sent");
      setMessage("");
      setWebsite("");
    } catch {
      setStatus("error");
    }
  }

  return (
    <div className="fixed bottom-5 left-4 z-[70] sm:left-6">
      {open && (
        <section
          aria-label="Rəy bildirmək"
          aria-modal="false"
          role="dialog"
          className="feedback-panel relative mb-3 max-h-[calc(100dvh-6rem)] w-[23rem] overflow-y-auto max-w-[calc(100vw-2rem)] rounded-2xl border p-4 shadow-2xl"
          style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)", color: "var(--text-primary)" }}
        >
          <div className="mb-3 flex items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold">Rəyini bizimlə paylaş</h2>
              <p className="mt-1 text-xs" style={{ color: "var(--text-secondary)" }}>Səhv gördün? Bizə bildir ki, düzəldək.</p>
            </div>
            <button type="button" onClick={() => setOpen(false)} aria-label="Bağla" className="rounded-lg p-2 transition hover:bg-black/5">
              <X size={18} />
            </button>
          </div>

          {status === "sent" ? (
            <div className="rounded-xl p-4 text-sm" style={{ background: "var(--accent-soft)" }}>
              <p className="font-semibold">Rəyin göndərildi. Təşəkkürlər!</p>
              <p className="mt-1" style={{ color: "var(--text-secondary)" }}>Komanda tərəfindən nəzərdən keçiriləcək.</p>
              <button type="button" onClick={() => { setStatus("idle"); setOpen(false); }} className="mt-3 rounded-lg px-3 py-2 text-sm font-medium text-white" style={{ background: "var(--accent-primary)" }}>Bağla</button>
            </div>
          ) : (
            <form onSubmit={submit} className="space-y-3">
              <div className="grid grid-cols-3 gap-2">
                {([
                  ["bug", "Səhv", Bug],
                  ["suggestion", "Təklif", Lightbulb],
                  ["other", "Digər", MessageCircle],
                ] as const).map(([value, label, Icon]) => (
                  <button
                    key={value}
                    type="button"
                    onClick={() => setCategory(value)}
                    aria-pressed={category === value}
                    className="flex items-center justify-center gap-1 rounded-lg border px-2 py-2 text-xs font-medium transition"
                    style={{
                      borderColor: category === value ? "var(--accent-primary)" : "var(--border-subtle)",
                      background: category === value ? "var(--accent-soft)" : "transparent",
                      color: "var(--text-primary)",
                    }}
                  >
                    <Icon size={14} /> {label}
                  </button>
                ))}
              </div>

              <label className="block text-sm font-medium" htmlFor="beta-feedback-message">Nə baş verdi?</label>
              <textarea
                id="beta-feedback-message"
                required
                minLength={8}
                maxLength={2000}
                rows={4}
                value={message}
                onChange={(event) => setMessage(event.target.value)}
                placeholder="Məsələn: 14:22 saatını seçəndə xəta çıxdı..."
                className="w-full resize-y rounded-xl border px-3 py-2.5 text-sm outline-none focus:ring-2"
                style={{ background: "var(--bg-page)", borderColor: "var(--border-subtle)", color: "var(--text-primary)" }}
              />

              <div aria-hidden="true" className="absolute -left-[10000px] top-auto h-px w-px overflow-hidden">
                <label htmlFor="beta-feedback-website">Website</label>
                <input id="beta-feedback-website" tabIndex={-1} autoComplete="off" value={website} onChange={(event) => setWebsite(event.target.value)} />
              </div>

              {status === "error" && <p role="alert" className="text-sm text-red-600">Göndərmək alınmadı. Bir az sonra yenidən yoxla.</p>}
              {status === "limited" && <p role="alert" className="text-sm text-amber-700">Çox tez-tez göndərildi. Bir saat sonra yenidən yoxla.</p>}

              <button
                type="submit"
                disabled={status === "sending" || message.trim().length < 8}
                className="flex w-full items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-semibold text-white transition disabled:cursor-not-allowed disabled:opacity-60"
                style={{ background: "var(--accent-primary)" }}
              >
                {status === "sending" ? <LoaderCircle size={16} className="animate-spin" /> : <Send size={16} />}
                {status === "sending" ? "Göndərilir..." : "Rəyi göndər"}
              </button>
              <p className="text-[11px]" style={{ color: "var(--text-secondary)" }}>Ad, telefon və e-poçt istəmirik. Yalnız rəyin və səhifənin ünvanı saxlanılır.</p>
            </form>
          )}
        </section>
      )}

      <button
        type="button"
        onClick={toggleFeedback}
        aria-expanded={open}
        aria-label={open ? "Bağla" : "Rəy bildir"}
        className="flex items-center gap-2 rounded-full px-4 py-3 text-sm font-semibold text-white shadow-lg transition hover:-translate-y-0.5 active:translate-y-0"
        style={{ background: "var(--accent-primary)" }}
      >
        {open ? <X size={17} /> : <MessageCircle size={17} />}
        {open ? "Bağla" : "Rəy bildir"}
      </button>
    </div>
  );
}
