"use client";

import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";

type AdminUser = { id: string; name: string; email: string; role: "ADMIN" | "SUPER_ADMIN" };
const navigation = [
  { label: "Dashboard", href: "/admin" },
  { label: "Customers", href: "/admin/customers" },
  { label: "Examinations", href: "/admin/exams" },
  { label: "Question bank", href: "/admin/question-bank" },
  { label: "Import centre", href: "/admin/imports" },
  { label: "Review & publishing", href: "/admin/review" },
  { label: "Question reports", href: "/admin/reports" },
  { label: "Subscriptions", href: "/admin/subscriptions" },
  { label: "Payments", href: "/admin/payments" },
  { label: "Refunds", href: "/admin/refunds" },
  { label: "Reconciliation", href: "/admin/payments#reconciliation" },
  { label: "Analytics", href: "/admin/analytics" },
  { label: "Audit logs", href: "/admin/audit-logs" },
  { label: "Settings", href: "/admin/settings" },
];

export default function AdminShell({ apiUrl, children }: { apiUrl: string; children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [user, setUser] = useState<AdminUser | null>(null);
  const [status, setStatus] = useState("Checking administrator access…");
  const [menuOpen, setMenuOpen] = useState(false);
  const openRoute = pathname === "/admin/sign-in" || pathname.startsWith("/admin/mfa/");

  useEffect(() => {
    let active = true;
    async function verifyAccess() {
      if (openRoute) return;
      try {
        const current = await fetch(`${apiUrl}/auth/me`, { credentials: "include", cache: "no-store" });
        if (current.status === 401) {
          router.replace("/admin/sign-in");
          return;
        }
        if (!current.ok) throw new Error("Could not verify your session.");
        const currentBody = (await current.json()) as { user?: AdminUser };
        if (currentBody.user?.role !== "ADMIN" && currentBody.user?.role !== "SUPER_ADMIN") {
          router.replace(currentBody.user?.role === "CUSTOMER" ? "/dashboard" : "/");
          return;
        }
        const profile = await fetch(`${apiUrl}/admin/profile`, { credentials: "include", cache: "no-store" });
        if (profile.status === 503) {
          if (active) setStatus("Administrator MFA is unavailable. Contact an authorized server operator.");
          return;
        }
        if (profile.status === 401) {
          router.replace("/admin/sign-in");
          return;
        }
        if (!profile.ok) {
          router.replace("/");
          return;
        }
        const profileBody = (await profile.json()) as { user: AdminUser };
        if (active) setUser(profileBody.user);
      } catch {
        if (active) setStatus("Administrator access could not be verified. Try again shortly.");
      }
    }
    void verifyAccess();
    return () => { active = false; };
  }, [apiUrl, openRoute, pathname, router]);

  if (openRoute) return <>{children}</>;

  if (!user) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-50 px-6 text-slate-700">
        <p aria-live="polite" className="max-w-lg text-center">{status}</p>
      </main>
    );
  }

  return (
    <div className="workspace-frame">
      <aside className="workspace-sidebar">
        <div className="px-5 py-5">
          <Link className="font-semibold tracking-tight" href="/admin">Departmental Exam Preparation Platform</Link>
          <p className="mt-1 text-xs text-blue-200">Administrator console</p>
        </div>
        <button aria-controls="admin-navigation" aria-expanded={menuOpen} className="workspace-menu-toggle" onClick={() => setMenuOpen(value => !value)} type="button">Admin menu <span aria-hidden="true">☰</span></button>
        <nav aria-label="Administrator navigation" className={menuOpen ? "workspace-links is-open" : "workspace-links"} id="admin-navigation">
          {navigation.map((item) => {
            const selected = pathname === item.href;
            return (
              <Link
                aria-current={selected ? "page" : undefined}
                onClick={() => setMenuOpen(false)}
                href={item.href}
                key={item.href}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>
      </aside>
      <div className="min-w-0 flex-1">
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white px-6 py-4">
          <p className="text-sm font-medium text-slate-700">Administrator</p>
          <p className="text-sm text-slate-600">{user.name} <span className="text-slate-400">·</span> {user.role}</p>
        </header>
        <main className="mx-auto w-full max-w-6xl p-6 sm:p-8">{children}</main>
      </div>
    </div>
  );
}
