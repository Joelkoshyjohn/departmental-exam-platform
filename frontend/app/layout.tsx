import type { Metadata } from "next";
import Link from "next/link";
import "./globals.css";

export const metadata: Metadata = {
  title: "Departmental Exam Preparation Platform",
  description: "Independent preparation for departmental examinations, with original practice content based on previous-year examination patterns.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return <html lang="en" className="h-full antialiased"><body className="flex min-h-screen flex-col">{children}<footer className="mt-auto border-t border-slate-200 bg-white px-6 py-6 text-center text-sm text-slate-600"><p>Departmental Exam Preparation Platform</p><p className="mt-2">Independent platform. Not affiliated with, endorsed by, or operated by any government examination authority.</p><Link className="mt-2 inline-block font-medium text-emerald-700 hover:underline" href="/about">About</Link></footer></body></html>;
}
