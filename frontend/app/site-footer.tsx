"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export default function SiteFooter() {
  const pathname = usePathname();
  const premium = pathname === "/" || pathname === "/subscriptions";
  return <footer className={`site-footer mt-auto border-t border-blue-100 bg-white px-4 py-8 text-center text-sm text-slate-600 ${premium ? "premium-footer" : ""}`}>
    <p className="font-semibold text-slate-800">Departmental Exam Preparation Platform</p>
    <p className="mx-auto mt-2 max-w-2xl leading-6">Independent platform. Not affiliated with, endorsed by, or operated by any government examination authority.</p>
    <nav aria-label="Footer navigation" className="site-footer__links mt-4 flex flex-wrap justify-center gap-x-5 gap-y-2">
      <Link className="font-medium text-blue-800 hover:underline" href="/about">About</Link><Link className="font-medium text-blue-800 hover:underline" href="/privacy">Privacy</Link><Link className="font-medium text-blue-800 hover:underline" href="/terms">Terms</Link><Link className="font-medium text-blue-800 hover:underline" href="/refund-policy">Refund policy</Link><Link className="font-medium text-blue-800 hover:underline" href="/cancellation-policy">Cancellation policy</Link><Link className="font-medium text-blue-800 hover:underline" href="/support">Contact &amp; support</Link>
    </nav>
  </footer>;
}
