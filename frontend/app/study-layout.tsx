"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, type ReactNode } from "react";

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
  const showMenu = ["/dashboard", "/account", "/results", "/revision", "/examinations/"].some(path =>
    pathname === path || pathname.startsWith(path.endsWith("/") ? path : `${path}/`),
  );
  if (!showMenu) return children;
  return (
    <div className="workspace-frame">
      <aside className="workspace-sidebar">
        <button aria-controls="study-navigation" aria-expanded={expanded} className="workspace-menu-toggle" onClick={() => setExpanded(value => !value)} type="button">Study menu <span aria-hidden="true">☰</span></button>
        <nav aria-label="Study navigation" className={expanded ? "workspace-links is-open" : "workspace-links"} id="study-navigation">
          {links.map(([label, href]) => <Link aria-current={pathname === href ? "page" : undefined} href={href} key={href} onClick={() => setExpanded(false)}>{label}</Link>)}
        </nav>
      </aside>
      <div className="workspace-body">{children}</div>
    </div>
  );
}
