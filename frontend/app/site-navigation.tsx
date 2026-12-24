"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "../lib/api";
import { useLanguage } from "./language-provider";

type User = { id: string; name: string; role: string };

export default function SiteNavigation() {
  const router = useRouter();
  const { language, setLanguage } = useLanguage();
  const [user, setUser] = useState<User | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  useEffect(() => { let active = true; const load = () => { void api<{ user: User }>("/auth/me").then(body => { if (active) setUser(body.user); }).catch(() => { if (active) setUser(null); }); }; load(); window.addEventListener("dep-auth-change", load); return () => { active = false; window.removeEventListener("dep-auth-change", load); }; }, []);
  async function logout() {
    try { await api<void>("/auth/logout", { method: "POST" }); } catch { /* The server may already have expired the session. */ } finally { setUser(null); window.dispatchEvent(new Event("dep-auth-change")); router.replace("/"); router.refresh(); }
  }
  const isMalayalam = language === "ml";
  const navLink = "rounded-lg px-3 py-2 text-sm font-medium text-slate-700 hover:bg-blue-50 hover:text-blue-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700";
  return <header className="sticky top-0 z-30 border-b border-blue-100 bg-white/95 backdrop-blur">
    <div className="mx-auto flex min-h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6">
      <Link href="/" className="flex items-center gap-3 font-semibold tracking-tight text-slate-900"><span aria-hidden="true" className="grid size-9 place-items-center rounded-xl bg-blue-700 text-sm text-white">DP</span><span className="hidden sm:block">Departmental Exam Preparation Platform</span><span className="sm:hidden">Exam Preparation</span></Link>
      <button aria-expanded={menuOpen} aria-label={isMalayalam ? "മെനു" : "Menu"} className="rounded-lg border border-slate-300 px-3 py-2 text-sm md:hidden" onClick={() => setMenuOpen(value => !value)} type="button">{isMalayalam ? "മെനു" : "Menu"}</button>
      <nav aria-label="Main navigation" className={`${menuOpen ? "absolute left-0 right-0 top-16 flex border-b border-slate-200 bg-white p-4 shadow-lg" : "hidden"} flex-col gap-1 md:static md:flex md:flex-row md:items-center md:border-0 md:bg-transparent md:p-0 md:shadow-none`}>
        <Link className={navLink} href="/examinations">{isMalayalam ? "പരീക്ഷകൾ" : "Examinations"}</Link>
        <Link className={navLink} href="/subscriptions">{isMalayalam ? "പ്ലാനുകൾ" : "Plans"}</Link>
        <Link className={navLink} href="/about">{isMalayalam ? "വിവരങ്ങൾ" : "About"}</Link>
        <button aria-label={isMalayalam ? "English" : "മലയാളം"} className={navLink} onClick={() => setLanguage(isMalayalam ? "en" : "ml")} type="button">{isMalayalam ? "English" : "മലയാളം"}</button>
        {user ? <><Link className="rounded-lg bg-blue-700 px-4 py-2 text-center text-sm font-semibold text-white hover:bg-blue-800" href={user.role === "CUSTOMER" ? "/dashboard" : "/admin"}>{user.role === "CUSTOMER" ? (isMalayalam ? "എന്റെ ഡാഷ്ബോർഡ്" : "My dashboard") : "Admin"}</Link><button className={navLink} onClick={() => void logout()} type="button">{isMalayalam ? "പുറത്തുകടക്കുക" : "Sign out"}</button></> : <><Link className={navLink} href="/login">{isMalayalam ? "ലോഗിൻ" : "Sign in"}</Link><Link className="rounded-lg bg-blue-700 px-4 py-2 text-center text-sm font-semibold text-white hover:bg-blue-800" href="/register">{isMalayalam ? "അക്കൗണ്ട് സൃഷ്ടിക്കുക" : "Create account"}</Link></>}
      </nav>
    </div>
  </header>;
}
