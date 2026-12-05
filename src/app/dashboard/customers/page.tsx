"use client";

import { useEffect, useMemo, useState } from "react";
import { Search } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { useLanguage } from "@/components/LanguageProvider";
import { formatMinorCurrency } from "@/lib/currency";
import type { Customer } from "@/types/database";

interface CustomerWithStats extends Customer {
  appointments: Array<{
    id: string;
    start_at: string;
    status: string;
    price_minor: number;
    service?: { name: string } | null;
    staff?: { display_name: string } | null;
  }>;
}

export default function CustomersPage() {
  const { t, lang } = useLanguage();
  const [customers, setCustomers] = useState<CustomerWithStats[]>([]);
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<CustomerWithStats | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const load = async () => {
      const supabase = createClient();
      const { data } = await supabase
        .from("customers")
        .select(
          "*, appointments(id, start_at, status, price_minor, service:services(name), staff:staff(display_name))"
        )
        .order("created_at", { ascending: false });
      setCustomers((data as unknown as CustomerWithStats[]) || []);
      setLoading(false);
    };
    load();
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return customers;
    return customers.filter(
      (c) =>
        c.full_name.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q) ||
        (c.email && c.email.toLowerCase().includes(q))
    );
  }, [customers, query]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{t.customers.title}</h1>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">{t.customers.subtitle}</p>
      </div>

      <div className="relative max-w-md">
        <Search className="absolute left-3.5 top-2.5 h-4 w-4 text-[var(--text-secondary)]" />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t.customers.searchPlaceholder}
          className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] py-2 pl-10 pr-4 text-sm outline-none focus:border-[var(--accent-primary)]"
        />
      </div>

      {loading ? (
        <p className="text-sm text-[var(--text-secondary)]">{t.common.loading}</p>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-[var(--border-subtle)] text-xs text-[var(--text-secondary)]">
              <tr>
                <th className="px-4 py-3">{t.appointments.customerName}</th>
                <th className="px-4 py-3">{t.appointments.phone}</th>
                <th className="px-4 py-3">{t.auth.email}</th>
                <th className="px-4 py-3">{t.customers.totalVisits}</th>
                <th className="px-4 py-3"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)]">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-sm text-[var(--text-secondary)]">
                    {t.common.noData}
                  </td>
                </tr>
              ) : (
                filtered.map((c) => (
                  <tr key={c.id}>
                    <td className="px-4 py-3 font-medium">{c.full_name}</td>
                    <td className="px-4 py-3 text-xs text-[var(--text-secondary)]">{c.phone}</td>
                    <td className="px-4 py-3 text-xs text-[var(--text-secondary)]">{c.email || "—"}</td>
                    <td className="px-4 py-3 text-xs font-medium">{c.appointments?.length || 0}</td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => setSelected(c)}
                        className="rounded-xl border border-[var(--border-subtle)] px-3 py-1 text-xs font-medium hover:bg-[var(--bg-muted)]"
                      >
                        {t.customers.history}
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {selected && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="max-h-[85vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-lg font-semibold">{selected.full_name}</h2>
                <p className="text-xs text-[var(--text-secondary)]">{selected.phone}</p>
              </div>
              <button
                type="button"
                onClick={() => setSelected(null)}
                className="text-xs font-medium text-[var(--text-secondary)]"
              >
                {t.common.close}
              </button>
            </div>
            <div className="mt-4 divide-y divide-[var(--border-subtle)]">
              {selected.appointments.length === 0 ? (
                <p className="py-6 text-center text-sm text-[var(--text-secondary)]">{t.common.noData}</p>
              ) : (
                selected.appointments.map((a) => (
                  <div key={a.id} className="flex items-center justify-between py-3 text-sm">
                    <div>
                      <p className="font-medium">{a.service?.name || "—"}</p>
                      <p className="text-xs text-[var(--text-secondary)]">{a.staff?.display_name || "—"}</p>
                    </div>
                    <div className="text-right">
                      <p className="font-medium">{formatMinorCurrency(a.price_minor, "AZN")}</p>
                      <p className="text-xs text-[var(--text-secondary)]">
                        {new Date(a.start_at).toLocaleDateString(lang === "az" ? "az-AZ" : "en-US")} • {a.status}
                      </p>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
