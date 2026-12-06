"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Bell,
  Calendar,
  Check,
  Copy,
  CreditCard,
  LayoutDashboard,
  LogOut,
  Menu,
  Palette,
  Scissors,
  Settings,
  Sparkles,
  UserCheck,
  Users,
  X,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { useLanguage } from "@/components/LanguageProvider";
import { LanguageSwitcher } from "@/components/LanguageSwitcher";
import { ThemeToggle } from "@/components/ThemeToggle";
import type { Business } from "@/types/database";

type OwnerNotification = {
  id: string;
  notification_type: "booking_created" | "customer_message";
  title: string;
  body: string;
  reference_id: string | null;
  read_at: string | null;
  created_at: string;
};

export function DashboardShell({
  business,
  children,
}: {
  business: Business;
  children: React.ReactNode;
}) {
  const { t, lang } = useLanguage();
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [notifications, setNotifications] = useState<OwnerNotification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);

  useEffect(() => {
    let active = true;
    const loadNotifications = async () => {
      try {
        const response = await fetch("/api/dashboard/notifications", { cache: "no-store" });
        if (!response.ok) return;
        const json = await response.json();
        if (active) {
          setNotifications(Array.isArray(json.notifications) ? json.notifications : []);
          setUnreadCount(Number(json.unread_count) || 0);
        }
      } catch {
        // Notification polling is non-blocking for the dashboard.
      }
    };
    void loadNotifications();
    const interval = window.setInterval(loadNotifications, 30000);
    return () => {
      active = false;
      window.clearInterval(interval);
    };
  }, []);

  const openNotification = async (notification: OwnerNotification) => {
    if (!notification.read_at) {
      await fetch("/api/dashboard/notifications", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: notification.id }),
      });
      setNotifications((current) => current.map((item) =>
        item.id === notification.id ? { ...item, read_at: new Date().toISOString() } : item
      ));
      setUnreadCount((current) => Math.max(0, current - 1));
    }
    setNotificationsOpen(false);
    router.push(notification.notification_type === "booking_created" ? "/dashboard/appointments" : "/dashboard/messages");
  };

  const navItems = [
    { href: "/dashboard", label: t.dashboard.overview, icon: LayoutDashboard },
    { href: "/dashboard/appointments", label: t.dashboard.appointments, icon: Calendar },
    { href: "/dashboard/staff", label: t.dashboard.staff, icon: UserCheck },
    { href: "/dashboard/services", label: t.dashboard.services, icon: Scissors },
    { href: "/dashboard/customers", label: t.dashboard.customers, icon: Users },
    { href: "/dashboard/messages", label: t.dashboard.messages, icon: Users },
    { href: "/dashboard/appearance", label: lang === "az" ? "Görünüş və rezervasiya" : "Appearance & booking", icon: Palette },
    { href: "/dashboard/billing", label: lang === "az" ? "Abunəlik və ödənişlər" : "Billing & subscription", icon: CreditCard },
    { href: "/dashboard/settings", label: t.dashboard.settings, icon: Settings },
  ];

  const handleCopyBookingLink = async () => {
    const url = `${window.location.origin}/book/${business.slug}`;
    await navigator.clipboard.writeText(url);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleLogout = async () => {
    const supabase = createClient();
    await supabase.auth.signOut();
    router.push("/login");
    router.refresh();
  };

  return (
    <div className="flex min-h-screen bg-[var(--bg-page)] text-[var(--text-primary)]">
      {/* Desktop Sidebar */}
      <aside className="hidden w-64 shrink-0 flex-col border-r border-[var(--border-subtle)] bg-[var(--bg-surface)] lg:flex">
        <div className="flex items-center gap-2.5 border-b border-[var(--border-subtle)] px-5 py-4">
          <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[var(--accent-primary)] text-white">
            <Sparkles className="h-4 w-4" />
          </span>
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold">{business.name}</p>
            <p className="text-xs text-[var(--text-secondary)]">{t.common.appName}</p>
          </div>
        </div>

        <nav className="flex-1 space-y-1 p-3">
          {navItems.map((item) => {
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors ${
                  active
                    ? "bg-[var(--accent-soft)] text-[var(--accent-primary)]"
                    : "text-[var(--text-secondary)] hover:bg-[var(--bg-muted)] hover:text-[var(--text-primary)]"
                }`}
              >
                <item.icon className="h-4 w-4" />
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="border-t border-[var(--border-subtle)] p-3">
          <button
            type="button"
            onClick={handleLogout}
            className="flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-muted)] hover:text-[var(--text-primary)]"
          >
            <LogOut className="h-4 w-4" />
            {t.dashboard.logout}
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="fixed inset-0 bg-black/40" onClick={() => setMobileOpen(false)} />
          <aside className="relative z-10 flex w-64 flex-col bg-[var(--bg-surface)] p-4">
            <div className="mb-4 flex items-center justify-between">
              <span className="font-semibold">{business.name}</span>
              <button type="button" onClick={() => setMobileOpen(false)}>
                <X className="h-5 w-5" />
              </button>
            </div>
            <nav className="flex-1 space-y-1">
              {navItems.map((item) => {
                const active = pathname === item.href;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setMobileOpen(false)}
                    className={`flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium ${
                      active
                        ? "bg-[var(--accent-soft)] text-[var(--accent-primary)]"
                        : "text-[var(--text-secondary)]"
                    }`}
                  >
                    <item.icon className="h-4 w-4" />
                    {item.label}
                  </Link>
                );
              })}
            </nav>
            <button
              type="button"
              onClick={handleLogout}
              className="flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium text-[var(--text-secondary)]"
            >
              <LogOut className="h-4 w-4" />
              {t.dashboard.logout}
            </button>
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex items-center justify-between border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]/90 px-4 py-3 backdrop-blur sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="rounded-lg p-1.5 text-[var(--text-secondary)] lg:hidden"
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <Link
              href={`/book/${business.slug}`}
              target="_blank"
              className="hidden text-xs font-medium text-[var(--accent-primary)] hover:underline sm:inline"
            >
              /book/{business.slug}
            </Link>
            <button
              type="button"
              onClick={handleCopyBookingLink}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-page)] px-3 py-1.5 text-xs font-medium hover:bg-[var(--bg-muted)]"
            >
              {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
              {copied ? t.common.linkCopied : t.common.copyLink}
            </button>
          </div>

          <div className="flex items-center gap-2.5">
            <div className="relative">
              <button
                type="button"
                onClick={() => setNotificationsOpen((open) => !open)}
                aria-label={lang === "az" ? "Bildirişlər" : "Notifications"}
                aria-expanded={notificationsOpen}
                className="relative rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-page)] p-2 text-[var(--text-secondary)] hover:bg-[var(--bg-muted)]"
              >
                <Bell className="h-4 w-4" />
                {unreadCount > 0 && <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-600 px-1 text-[9px] font-semibold text-white">{unreadCount > 9 ? "9+" : unreadCount}</span>}
              </button>
              {notificationsOpen && (
                <div className="absolute right-0 top-12 z-50 w-[min(22rem,calc(100vw-2rem))] overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-xl">
                  <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-4 py-3">
                    <p className="text-sm font-semibold">{lang === "az" ? "Bildirişlər" : "Notifications"}</p>
                    <span className="text-xs text-[var(--text-secondary)]">{unreadCount} {lang === "az" ? "oxunmamış" : "unread"}</span>
                  </div>
                  <div className="max-h-80 overflow-y-auto">
                    {notifications.length === 0 ? (
                      <p className="p-5 text-center text-sm text-[var(--text-secondary)]">{lang === "az" ? "Hələ bildiriş yoxdur." : "No notifications yet."}</p>
                    ) : notifications.map((notification) => (
                      <button key={notification.id} type="button" onClick={() => void openNotification(notification)} className={`block w-full border-b border-[var(--border-subtle)] px-4 py-3 text-left hover:bg-[var(--bg-muted)] ${notification.read_at ? "" : "bg-[var(--accent-soft)]"}`}>
                        <span className="flex items-start justify-between gap-2">
                          <span className="text-sm font-semibold">{notification.title}</span>
                          {!notification.read_at && <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-[var(--accent-primary)]" />}
                        </span>
                        <span className="mt-1 block text-xs text-[var(--text-secondary)]">{notification.body}</span>
                        <span className="mt-1 block text-[10px] text-[var(--text-secondary)]">{new Date(notification.created_at).toLocaleString(lang === "az" ? "az-AZ" : "en-US")}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
            <LanguageSwitcher />
            <ThemeToggle />
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8">{children}</main>
      </div>
    </div>
  );
}
