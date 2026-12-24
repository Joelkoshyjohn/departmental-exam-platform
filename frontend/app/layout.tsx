import type { Metadata } from "next";
import { Suspense } from "react";
import SiteNavigation from "./site-navigation";
import SiteFooter from "./site-footer";
import { LanguageProvider } from "./language-provider";
import "./globals.css";
import { Manrope, Noto_Sans_Malayalam } from "next/font/google";

const premiumLatin = Manrope({ subsets: ["latin"], display: "swap", variable: "--font-premium-latin" });
const premiumMalayalam = Noto_Sans_Malayalam({ subsets: ["malayalam"], display: "swap", variable: "--font-premium-malayalam" });

export const metadata: Metadata = {
  title: "Departmental Exam Preparation Platform",
  description: "Independent preparation for departmental examinations, with original practice content based on previous-year examination patterns.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return <html lang="en" data-scroll-behavior="smooth" className={`h-full antialiased ${premiumLatin.variable} ${premiumMalayalam.variable}`}><body className="flex min-h-screen flex-col"><LanguageProvider><Suspense fallback={<header aria-hidden="true" className="min-h-16 border-b border-blue-100 bg-white" />}><SiteNavigation /></Suspense>{children}<Suspense fallback={<footer className="mt-auto border-t border-blue-100 bg-white px-4 py-8 text-center text-sm text-slate-600"><p className="font-semibold text-slate-800">Departmental Exam Preparation Platform</p><p className="mx-auto mt-2 max-w-2xl leading-6">Independent platform. Not affiliated with, endorsed by, or operated by any government examination authority.</p></footer>}><SiteFooter /></Suspense></LanguageProvider></body></html>;
}
