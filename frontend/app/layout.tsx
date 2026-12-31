import type { Metadata } from "next";
import { Suspense } from "react";
import SiteNavigation from "./site-navigation";
import SiteFooter from "./site-footer";
import { LanguageProvider } from "./language-provider";
import StudyLayout from "./study-layout";
import "./globals.css";
import "./design-system.css";
import { Manrope, Noto_Sans_Malayalam } from "next/font/google";

const premiumLatin = Manrope({ subsets: ["latin"], display: "swap", variable: "--font-premium-latin" });
const premiumMalayalam = Noto_Sans_Malayalam({ subsets: ["malayalam"], display: "swap", variable: "--font-premium-malayalam" });

export const metadata: Metadata = {
  title: "Departmental Exam Preparation Platform",
  description: "Independent preparation for departmental examinations, with original practice content based on previous-year examination patterns.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return <html lang="en" data-scroll-behavior="smooth" className={`h-full antialiased ${premiumLatin.variable} ${premiumMalayalam.variable}`}><body className="flex min-h-screen flex-col"><LanguageProvider><Suspense fallback={<header aria-hidden="true" className="min-h-16 border-b border-blue-100 bg-white" />}><SiteNavigation /></Suspense><Suspense fallback={<p className="mx-auto p-6" role="status">Loading page…</p>}><StudyLayout>{children}</StudyLayout></Suspense><SiteFooter /></LanguageProvider></body></html>;
}
