import type { Metadata } from "next";
import Link from "next/link";
import SiteNavigation from "./site-navigation";
import { LanguageProvider } from "./language-provider";
import "./globals.css";

export const metadata: Metadata = {
  title: "Departmental Exam Preparation Platform",
  description: "Independent preparation for departmental examinations, with original practice content based on previous-year examination patterns.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return <html lang="en" data-scroll-behavior="smooth" className="h-full antialiased"><body className="flex min-h-screen flex-col"><LanguageProvider><SiteNavigation />{children}<footer className="mt-auto border-t border-blue-100 bg-white px-4 py-8 text-center text-sm text-slate-600"><p className="font-semibold text-slate-800">Departmental Exam Preparation Platform</p><p className="mx-auto mt-2 max-w-2xl leading-6">Independent platform. Not affiliated with, endorsed by, or operated by any government examination authority.</p><nav aria-label="Footer navigation" className="mt-4 flex flex-wrap justify-center gap-x-5 gap-y-2"><Link className="font-medium text-blue-800 hover:underline" href="/about">About</Link><Link className="font-medium text-blue-800 hover:underline" href="/privacy">Privacy</Link><Link className="font-medium text-blue-800 hover:underline" href="/terms">Terms</Link><Link className="font-medium text-blue-800 hover:underline" href="/refund-policy">Refund policy</Link><Link className="font-medium text-blue-800 hover:underline" href="/cancellation-policy">Cancellation policy</Link><Link className="font-medium text-blue-800 hover:underline" href="/support">Contact & support</Link></nav></footer></LanguageProvider></body></html>;
}
