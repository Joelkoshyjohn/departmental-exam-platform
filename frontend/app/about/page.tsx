import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "About | Departmental Exam Preparation Platform",
  description: "Learn how this independent platform distinguishes original practice content from reproduced previous-year papers.",
};

export default function AboutPage() {
  return (
    <main className="flex-1 bg-slate-50 px-6 py-16 text-slate-900">
      <div className="mx-auto max-w-3xl">
        <Link className="text-sm font-medium text-emerald-700 hover:underline" href="/">Back to home</Link>
        <h1 className="mt-8 text-4xl font-semibold tracking-tight">About the platform</h1>
        <p className="mt-6 text-lg leading-8 text-slate-600">Departmental Exam Preparation Platform is an independent study service for departmental examinations.</p>
        <section className="mt-10 space-y-3">
          <h2 className="text-xl font-semibold">How we describe content</h2>
          <p className="leading-7 text-slate-600">Original practice questions are created for preparation and are based on previous-year examination patterns. They are not presented as official past questions.</p>
          <p className="leading-7 text-slate-600">Reproduced previous-year papers are identified separately. Their source references and permission records are retained in the content management system, and publication requires confirmed reproduction rights.</p>
        </section>
        <p className="mt-10 rounded-lg border border-slate-200 bg-white p-5 leading-7 text-slate-700">This platform is not affiliated with, endorsed by, or operated by any government examination authority.</p>
      </div>
    </main>
  );
}
