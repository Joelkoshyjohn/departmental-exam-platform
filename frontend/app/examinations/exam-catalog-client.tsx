"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { api } from "../../lib/api";
import { useLanguage } from "../language-provider";

type Exam = { id: string; code: string; name: string; subjects: Array<{ id: string; name: string; topics: Array<{ id: string; name: string }>; papers: Array<{ id: string; year: number; questionCount: number }> }> };
type Workspace = { id: string; code: string; name: string; exams: Exam[] };
type Package = { id: string; package: { code: string; name: string }; categories: { name: string }[]; exams: { name: string }[] };

export default function ExamCatalogClient() {
  const view = useSearchParams().get("view");
  const section = view === "papers" ? "#papers" : view === "mock" || view === "practice" ? "#practice" : "";
  const [packages, setPackages] = useState<Package[] | null>(null);
  const [packageError, setPackageError] = useState(false);
  const { language } = useLanguage(); const ml = language === "ml"; const [items, setItems] = useState<Workspace[]>([]); const [loading, setLoading] = useState(true); const [error, setError] = useState(""); const [search, setSearch] = useState(""); const [category, setCategory] = useState("");
  useEffect(() => { let active = true; void api<Workspace[]>("/public/examinations/catalog").then(result => { if (active) setItems(result); }).catch(reason => { if (active) setError(reason instanceof Error ? reason.message : "Examinations could not be loaded."); }).finally(() => { if (active) setLoading(false); }); return () => { active = false; }; }, []);
  useEffect(() => {
    let active = true;
    void api<Package[]>("/public/subscriptions/plans").then(result => { if (active) setPackages(result); }).catch(() => { if (active) setPackageError(true); });
    return () => { active = false; };
  }, []);
  const exams = items.flatMap(workspace => workspace.exams.map(exam => ({ workspace, exam }))).filter(({ workspace, exam }) => (!category || workspace.code === category) && `${workspace.name} ${workspace.code} ${exam.name} ${exam.code} ${exam.subjects.map(subject => subject.name).join(" ")}`.toLowerCase().includes(search.toLowerCase()));
  return <main className="catalog-index mx-auto w-full max-w-7xl flex-1 px-4 py-9 sm:px-6"><p className="text-sm font-bold uppercase tracking-widest text-blue-700">Examination catalog</p><h1 className="mt-2 text-3xl font-bold">{ml ? "നിങ്ങളുടെ പരീക്ഷ തിരഞ്ഞെടുക്കുക" : "Find your examination. Follow your paper."}</h1><p className="mt-2 max-w-2xl leading-6 text-slate-600">{ml ? "നിലവിൽ ക്രമീകരിച്ച പരീക്ഷകൾ, വിഷയങ്ങൾ, ലഭ്യമായ ചോദ്യങ്ങൾ എന്നിവ കാണുക." : "Search the current catalog by examination or subject. Published paper counts are shown where available."}</p><div className="catalog-filters"><label className="block text-sm font-semibold">{ml ? "തിരയുക" : "Search examinations"}<input className="mt-2 w-full rounded-xl border border-slate-300 bg-white px-4 py-3 font-normal" onChange={event => setSearch(event.target.value)} placeholder="Examination, subject or code" type="search" value={search} /></label><label className="block text-sm font-semibold">Category<select className="mt-2 w-full border border-slate-300 bg-white px-4 py-3 font-normal" value={category} onChange={event => setCategory(event.target.value)}><option value="">All categories</option>{items.map(item => <option key={item.id} value={item.code}>{item.name}</option>)}</select></label></div>
    {loading && <p aria-live="polite" className="mt-8">Loading the current examination catalogue…</p>}{error && <p role="alert" className="mt-8 rounded-xl bg-red-50 p-4 text-red-800">{error} <button className="ml-2 font-semibold underline" onClick={() => location.reload()} type="button">Retry</button></p>}{!loading && !error && !exams.length && <p className="mt-8 rounded-xl border border-slate-200 bg-white p-5 text-slate-600">{search ? "No examinations match this search." : "Study workspaces are not available yet. The packages below show the examinations the platform is setting up."}</p>}
    <section className="catalog-results mt-8 grid gap-5 sm:grid-cols-2 xl:grid-cols-3">{exams.map(({ workspace, exam }) => { const papers = exam.subjects.flatMap(subject => subject.papers); const questions = papers.reduce((total, paper) => total + paper.questionCount, 0); return <article className="catalog-exam-card flex flex-col border border-slate-200 bg-white p-5" key={exam.id}><div className="flex items-start justify-between gap-4"><div><p className="text-xs font-bold uppercase tracking-wider text-blue-700">{workspace.name} · {exam.code}</p><h2 className="mt-2 text-xl font-bold">{exam.name}</h2></div><span aria-hidden="true" className="grid size-10 shrink-0 place-items-center rounded-xl bg-blue-50 font-bold text-blue-800">{workspace.code.slice(0, 3)}</span></div><div className="catalog-exam-counts mt-4 grid grid-cols-3 gap-3"><Data label="Subjects" value={String(exam.subjects.length)} /><Data label="Available papers" value={String(papers.length)} /><Data label="Published sample questions" value={String(questions)} /></div><div className="catalog-subjects mt-4 flex flex-wrap gap-2">{exam.subjects.slice(0, 4).map(subject => <span className="rounded-full bg-slate-100 px-3 py-1 text-xs text-slate-700" key={subject.id}>{subject.name}</span>)}</div><Link className="mt-4 rounded-xl bg-blue-700 px-4 py-3 text-center font-semibold text-white hover:bg-blue-800" href={`/examinations/${exam.id}${section}`}>{ml ? "പഠന ഇടം തുറക്കുക" : "Open study workspace"}<span aria-hidden="true"> →</span></Link></article>; })}</section>
    <p className="mt-8 text-sm text-slate-500">Sample counts show published questions available for free. Sign in to see the content available with your account.</p>
    <section className="mt-9 border-t border-blue-100 pt-6" aria-labelledby="package-title">
      <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="text-xl font-bold" id="package-title">Examination packages</h2><Link className="font-semibold text-blue-800 underline" href="/subscriptions">Compare plans</Link></div>
      {packageError && <p className="auth-error mt-3" role="alert">Package information could not be loaded.</p>}
      {packages?.length === 0 && <p className="mt-3 text-sm text-slate-600">No packages are currently available.</p>}
      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{packages?.map(plan => <article className="study-panel" key={plan.id}><h3 className="font-bold">{plan.package.name}</h3><p className="mt-2 text-sm text-slate-600">{[...new Set([...plan.exams, ...plan.categories].map(item => item.name))].join(", ") || "No examinations assigned to this package yet."}</p><Link className="mt-4 inline-block font-semibold text-blue-800 underline" href={`/examinations/packages/${encodeURIComponent(plan.package.code)}`}>Open {plan.package.name} package</Link></article>)}</div>
      <h2 className="mb-3 mt-7 text-xl font-bold">Study categories</h2>
      <div className="flex flex-wrap gap-2">{items.map(workspace => <Link className="premium-button premium-button--soft" href={`/examinations/workspaces/${encodeURIComponent(workspace.code)}`} key={workspace.id}>{workspace.name}</Link>)}</div>
    </section>
  </main>;
}
function Data({ label, value }: { label: string; value: string }) { return <div className="rounded-xl bg-slate-50 p-3"><p className="text-xs text-slate-500">{label}</p><p className="mt-1 font-bold text-slate-900">{value}</p></div>; }
