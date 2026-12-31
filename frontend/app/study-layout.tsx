"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Suspense, useSyncExternalStore, useState, type ReactNode } from "react";

const links = [
  ["Dashboard", "/dashboard"], ["My examinations", "/dashboard#my-examinations"],
  ["Exam papers", "/examinations?view=papers"], ["Practice", "/examinations?view=practice"],
  ["Mock examinations", "/examinations?view=mock"], ["Mistake practice", "/revision/mistakes"],
  ["Bookmarks", "/revision/bookmarks"], ["Performance", "/results"],
  ["Subscriptions", "/subscriptions"], ["Payment history", "/subscriptions#payment-history"],
  ["Settings", "/account"], ["Support", "/support"],
];

export default function StudyLayout({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [expanded, setExpanded] = useState(false);
  const showMenu = ["/dashboard", "/account", "/results", "/revision", "/examinations"].some(path =>
    pathname === path || pathname.startsWith(path.endsWith("/") ? path : `${path}/`),
  );
  if (!showMenu) return children;
  return (
    <div className="workspace-frame">
      <aside className="workspace-sidebar">
        <Link className="study-sidebar-home" href="/dashboard">Study workspace</Link>
        <button aria-controls="study-navigation" aria-expanded={expanded} className="workspace-menu-toggle" onClick={() => setExpanded(value => !value)} type="button">Study menu <span aria-hidden="true">☰</span></button>
        <Suspense fallback={<nav aria-label="Study navigation" id="study-navigation" />}>
          <StudyNavigation expanded={expanded} close={() => setExpanded(false)} pathname={pathname} />
        </Suspense>
      </aside>
      <div className="workspace-body">{children}</div>
    </div>
  );
}

function subscribeHash(listener: () => void) {
  window.addEventListener("hashchange", listener);
  return () => window.removeEventListener("hashchange", listener);
}

function StudyNavigation({ expanded, close, pathname }: { expanded: boolean; close: () => void; pathname: string }) {
  const view = useSearchParams().get("view");
  const hash = useSyncExternalStore(subscribeHash, () => location.hash, () => "");
  const active = pathname === "/dashboard" && hash === "#my-examinations"
    ? pathname + hash
    : pathname === "/examinations" && view ? `${pathname}?view=${view}` : pathname.startsWith("/results/") ? "/results" : pathname;
  return <nav aria-label="Study navigation" className={expanded ? "workspace-links is-open" : "workspace-links"} id="study-navigation"
    onKeyDown={event => { if (event.key === "Escape" && expanded) close(); }}>
    {links.map(([label, href]) => href === "/dashboard#my-examinations" && pathname === "/dashboard"
      ? <a aria-current={active === href ? "page" : undefined} href="#my-examinations" key={href} onClick={close}>{label}</a>
      : <Link aria-current={active === href ? "page" : undefined} href={href} key={href} onClick={close}>{label}</Link>)}
  </nav>;
}
