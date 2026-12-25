"use client";

import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { api } from "../../lib/api";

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
  const [access, setAccess] = useState<{ pathname: string; user: AdminUser } | null>(null);
  const [status, setStatus] = useState("Checking administrator access…");
  const [menuOpen, setMenuOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [logoutError, setLogoutError] = useState("");
  const openRoute = pathname === "/admin/sign-in" || pathname.startsWith("/admin/mfa/");

  useEffect(() => {
    let active = true;
    async function verifyAccess() {
      if (openRoute) return;
      try {
        const current = await fetch(`${apiUrl}/auth/me`, { credentials: "include", cache: "no-store" });
        if (!active) return;
        if (current.status === 401) {
          router.replace("/admin/sign-in");
          return;
        }
        if (!current.ok) throw new Error("Could not verify your session.");
        const currentBody = (await current.json()) as { user?: AdminUser };
        if (!active) return;
        if (currentBody.user?.role !== "ADMIN" && currentBody.user?.role !== "SUPER_ADMIN") {
          router.replace(currentBody.user?.role === "CUSTOMER" ? "/dashboard" : "/");
          return;
        }
        const profile = await fetch(`${apiUrl}/admin/profile`, { credentials: "include", cache: "no-store" });
        if (!active) return;
        if (profile.status === 503) {
          if (active) setStatus("Administrator MFA is unavailable. Contact an authorized server operator.");
          return;
        }
        if (profile.status === 401) {
          router.replace("/admin/sign-in");
          return;
        }
        if (profile.status === 403) {
          router.replace("/admin/sign-in?reason=mfa");
          return;
        }
        if (!profile.ok) throw new Error("Could not verify administrator access.");
        const profileBody = (await profile.json()) as { user: AdminUser };
        if (active) setAccess({ pathname, user: profileBody.user });
      } catch {
        if (active) setStatus("Administrator access could not be verified. Try again shortly.");
      }
    }
    void verifyAccess();
    return () => { active = false; };
  }, [apiUrl, openRoute, pathname, router]);

  if (openRoute) return <>{children}</>;
  const user = access?.pathname === pathname ? access.user : null;

  if (!user) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-50 px-6 text-slate-700">
        <p aria-live="polite" className="max-w-lg text-center">{status}</p>
      </main>
    );
  }

  async function signOut() {
    setLogoutError("");
    try {
      await api("/auth/logout", { method: "POST" });
      setAccess(null);
      router.replace("/admin/sign-in");
    } catch {
      setLogoutError("Sign-out could not be confirmed. Try again.");
    }
  }
  const visible = navigation.filter(item => item.label.toLowerCase().includes(search.trim().toLowerCase()));
  return (
    <div className="workspace-frame workspace-frame--administrator">
      <aside className="workspace-sidebar">
        <div className="px-5 py-5">
          <Link className="font-semibold tracking-tight" href="/admin">Departmental Exam Preparation Platform</Link>
          <p className="mt-1 text-xs text-blue-200">Administrator console</p>
        </div>
        <button aria-controls="admin-navigation" aria-expanded={menuOpen} className="workspace-menu-toggle" onClick={() => setMenuOpen(value => !value)} type="button">Admin menu <span aria-hidden="true">☰</span></button>
        <nav aria-label="Administrator navigation" className={menuOpen ? "workspace-links is-open" : "workspace-links"} id="admin-navigation">
          {visible.map((item) => {
            const selected = pathname === item.href;
            return (
              <Link
                aria-current={selected ? "page" : undefined}
                onClick={() => { setMenuOpen(false); setSearch(""); }}
                href={item.href}
                key={item.href}
              >
                {item.label}
              </Link>
            );
          })}
          {!visible.length && <p className="px-2 text-sm text-blue-100">No sections match.</p>}
        </nav>
      </aside>
      <div className="min-w-0 flex-1">
        <header className="admin-toolbar">
          <label className="admin-search"><span className="sr-only">Filter administrator navigation</span><input type="search" placeholder="Find an admin section" value={search} onChange={event => { setSearch(event.target.value); setMenuOpen(true); }} /></label>
          <Link className="import-secondary" href="/admin/review">Review queue</Link>
          <details className="profile-menu">
            <summary>{user.name}</summary>
            <div className="profile-menu__panel"><p className="px-3 py-2 text-sm font-semibold">{user.role === "SUPER_ADMIN" ? "Super administrator" : "Administrator"}</p><button onClick={() => void signOut()} type="button">Sign out</button></div>
          </details>
        </header>
        {logoutError && <p className="auth-error mx-5 mt-3" role="alert">{logoutError}</p>}
        <main className="mx-auto w-full max-w-6xl p-6 sm:p-8">{children}</main>
      </div>
    </div>
  );
}
