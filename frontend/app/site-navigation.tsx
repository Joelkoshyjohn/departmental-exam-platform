"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { api } from "../lib/api";
import { useLanguage } from "./language-provider";

type User = { id: string; name: string; role: string };

export default function SiteNavigation() {
  const pathname = usePathname();
  const router = useRouter();
  const { language, setLanguage } = useLanguage();
  const [user, setUser] = useState<User | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const isMalayalam = language === "ml";
  const premium = pathname === "/" || pathname === "/subscriptions";

  useEffect(() => {
    let active = true;
    const load = () => { void api<{ user: User }>("/auth/me").then(body => { if (active) setUser(body.user); }).catch(() => { if (active) setUser(null); }); };
    load(); window.addEventListener("dep-auth-change", load);
    return () => { active = false; window.removeEventListener("dep-auth-change", load); };
  }, []);

  async function logout() {
    try { await api<void>("/auth/logout", { method: "POST" }); } catch { /* Session may already have expired. */ }
    finally { setUser(null); window.dispatchEvent(new Event("dep-auth-change")); router.replace("/"); router.refresh(); }
  }

  const standardLink = "rounded-lg px-3 py-2 text-sm font-medium text-slate-700 hover:bg-blue-50 hover:text-blue-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700";
  const linkClass = premium ? "premium-nav__link" : standardLink;
  const actionClass = premium ? "premium-nav__cta" : "rounded-lg bg-blue-700 px-4 py-2 text-center text-sm font-semibold text-white hover:bg-blue-800";
  const label = (en: string, ml: string) => isMalayalam ? ml : en;

  return <header className={`site-header sticky top-0 z-30 border-b border-blue-100 bg-white/95 backdrop-blur ${premium ? "premium-nav" : ""}`}>
    <div className={`site-header__inner mx-auto flex min-h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 ${premium ? "premium-nav__inner" : ""}`}>
      <Link href="/" className="site-brand flex items-center gap-3 font-semibold tracking-tight text-slate-900">
        <span aria-hidden="true" className={`site-brand__mark grid size-9 place-items-center rounded-xl bg-blue-700 text-sm text-white ${premium ? "premium-nav__mark" : ""}`}><BrandMark /></span>
        <span className={premium ? "premium-nav__wordmark" : "hidden sm:block"}>Departmental Exam Preparation Platform</span>
        <span className={premium ? "hidden" : "sm:hidden"}>Exam Preparation</span>
      </Link>
      <button aria-expanded={menuOpen} aria-label={label("Menu", "മെനു")} className={`site-menu-button rounded-lg border border-slate-300 px-3 py-2 text-sm md:hidden ${premium ? "premium-nav__menu-button" : ""}`} onClick={() => setMenuOpen(value => !value)} type="button">{label("Menu", "മെനു")}</button>
      <nav aria-label={label("Main navigation", "പ്രധാന നാവിഗേഷൻ")} className={`site-nav ${menuOpen ? "site-nav--open absolute left-0 right-0 top-16 flex border-b border-slate-200 bg-white p-4 shadow-lg" : "hidden"} flex-col gap-1 md:static md:flex md:flex-row md:items-center md:border-0 md:bg-transparent md:p-0 md:shadow-none ${premium ? "premium-nav__menu" : ""}`}>
        <Link className={linkClass} href="/examinations">{label("Examinations", "പരീക്ഷകൾ")}</Link>
        <Link className={linkClass} href="/subscriptions">{label("Plans", "പ്ലാനുകൾ")}</Link>
        <Link className={linkClass} href="/about">{label("About", "വിവരങ്ങൾ")}</Link>
        <button aria-label={label("മലയാളം", "English")} className={`${linkClass} premium-nav__language`} onClick={() => setLanguage(isMalayalam ? "en" : "ml")} type="button">{label("മലയാളം", "English")}</button>
        {user ? <><Link className={actionClass} href={user.role === "CUSTOMER" ? "/dashboard" : "/admin"}>{user.role === "CUSTOMER" ? label("My dashboard", "എന്റെ ഡാഷ്ബോർഡ്") : "Admin"}</Link><button className={linkClass} onClick={() => void logout()} type="button">{label("Sign out", "പുറത്തുകടക്കുക")}</button></> : <><Link className={linkClass} href="/login">{label("Sign in", "ലോഗിൻ")}</Link><Link className={actionClass} href="/register">{label("Create account", "അക്കൗണ്ട് സൃഷ്ടിക്കുക")}</Link></>}
      </nav>
    </div>
  </header>;
}

function BrandMark() {
  return <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" className="size-5"><path d="M4 7.4 12 4l8 3.4-8 3.3-8-3.3Z" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round"/><path d="M7 9v5.1c2.8 2.2 7.2 2.2 10 0V9M20 8v5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"/><circle cx="20" cy="14.5" r="1" fill="currentColor"/></svg>;
}
