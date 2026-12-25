"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { api, ApiError } from "../lib/api";
import { useLanguage } from "./language-provider";

type User = { id: string; name: string; role: string };

export default function SiteNavigation() {
  const router = useRouter();
  const { language, setLanguage } = useLanguage();
  const [user, setUser] = useState<User | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const isMalayalam = language === "ml";
  const [logoutError, setLogoutError] = useState("");

  useEffect(() => {
    let active = true;
    const load = () => { void api<{ user: User }>("/auth/me").then(body => { if (active) setUser(body.user); }).catch(() => { if (active) setUser(null); }); };
    load(); window.addEventListener("dep-auth-change", load);
    return () => { active = false; window.removeEventListener("dep-auth-change", load); };
  }, []);

  async function logout() {
    setLogoutError("");
    try { await api<void>("/auth/logout", { method: "POST" }); }
    catch (error) {
      if (!(error instanceof ApiError && error.status === 401)) {
        setLogoutError("We couldn’t sign you out. Please try again.");
        return;
      }
    }
    setUser(null);
    setMenuOpen(false);
    window.dispatchEvent(new Event("dep-auth-change"));
    router.replace("/");
    router.refresh();
  }

  const linkClass = "premium-nav__link";
  const actionClass = "premium-nav__cta";
  const label = (en: string, ml: string) => isMalayalam ? ml : en;

  const closeMenu = () => setMenuOpen(false);
  const admin = user?.role === "ADMIN" || user?.role === "SUPER_ADMIN";
  return <header className="site-header premium-nav sticky top-0 z-30 border-b border-blue-100 bg-white/95 backdrop-blur">
    <div className="site-header__inner premium-nav__inner mx-auto flex min-h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6">
      <Link href="/" className="site-brand flex items-center gap-3 font-semibold tracking-tight text-slate-900">
        <span aria-hidden="true" className="site-brand__mark premium-nav__mark grid size-9 place-items-center rounded-xl bg-blue-700 text-sm text-white"><BrandMark /></span>
        <span className="premium-nav__wordmark">Departmental Exam Preparation Platform</span>
      </Link>
      <button aria-controls="main-navigation" aria-expanded={menuOpen} aria-label={label("Menu", "മെനു")} className="site-menu-button premium-nav__menu-button rounded-lg border border-slate-300 px-3 py-2 text-sm md:hidden" onClick={() => setMenuOpen(value => !value)} type="button">{label("Menu", "മെനു")}</button>
      <nav aria-label={label("Main navigation", "പ്രധാന നാവിഗേഷൻ")} id="main-navigation" className={`site-nav premium-nav__menu ${menuOpen ? "site-nav--open absolute left-0 right-0 top-16 flex border-b border-slate-200 bg-white p-4 shadow-lg" : "hidden"} flex-col gap-1 md:static md:flex md:flex-row md:items-center md:border-0 md:bg-transparent md:p-0 md:shadow-none`}>
        <Link className={linkClass} href="/examinations" onClick={closeMenu}>{label("Examinations", "പരീക്ഷകൾ")}</Link>
        <Link className={linkClass} href="/subscriptions" onClick={closeMenu}>{label("Plans", "പ്ലാനുകൾ")}</Link>
        <Link className={linkClass} href="/about" onClick={closeMenu}>{label("About", "വിവരങ്ങൾ")}</Link>
        <button aria-label={label("മലയാളം", "English")} className={`${linkClass} premium-nav__language`} onClick={() => setLanguage(isMalayalam ? "en" : "ml")} type="button">{label("മലയാളം", "English")}</button>
        {user ? <>
          {(admin || user.role === "CUSTOMER") && <Link className={actionClass} href={admin ? "/admin" : "/dashboard"} onClick={closeMenu}>{admin ? "Admin" : label("My dashboard", "എന്റെ ഡാഷ്ബോർഡ്")}</Link>}
          <details className="profile-menu" onKeyDown={event => { if (event.key === "Escape") { event.currentTarget.open = false; event.currentTarget.querySelector("summary")?.focus(); } }}>
            <summary>{label("Account", "അക്കൗണ്ട്")}</summary>
            <div className="profile-menu__panel">
              {user.role === "CUSTOMER" && <>
                <Link href="/dashboard#notifications" onClick={event => { event.currentTarget.closest("details")?.removeAttribute("open"); closeMenu(); }}>{label("Notifications", "അറിയിപ്പുകൾ")}</Link>
                <Link href="/account" onClick={event => { event.currentTarget.closest("details")?.removeAttribute("open"); closeMenu(); }}>{label("Account settings", "അക്കൗണ്ട് ക്രമീകരണങ്ങൾ")}</Link>
              </>}
              <button onClick={() => void logout()} type="button">{label("Sign out", "പുറത്തുകടക്കുക")}</button>
            </div>
          </details>
        </> : <><Link className={linkClass} href="/login" onClick={closeMenu}>{label("Sign in", "ലോഗിൻ")}</Link><Link className={actionClass} href="/register" onClick={closeMenu}>{label("Create account", "അക്കൗണ്ട് സൃഷ്ടിക്കുക")}</Link></>}
      </nav>
    </div>
    {logoutError && <p className="auth-error text-center" role="alert">{logoutError}</p>}
  </header>;
}

function BrandMark() {
  return <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" className="size-5"><path d="M4 7.4 12 4l8 3.4-8 3.3-8-3.3Z" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round"/><path d="M7 9v5.1c2.8 2.2 7.2 2.2 10 0V9M20 8v5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"/><circle cx="20" cy="14.5" r="1" fill="currentColor"/></svg>;
}
