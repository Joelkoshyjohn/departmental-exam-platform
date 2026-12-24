"use client";

import Link from "next/link";
import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { api, ApiError, formatDate, formatDuration } from "../../lib/api";

type Attempt = {
  id: string; examId: string; mode: string; completedAt?: string | null;
  totalScore?: string | number | null; accuracyPercent?: string | number | null; durationSeconds?: number | null;
};
type HistoryPage = { items: Attempt[]; total: number };
const pageSize = 15;

export default function ResultsHistoryPage() {
  return <Suspense fallback={<main className="p-8" role="status">Loading results…</main>}><History /></Suspense>;
}

function History() {
  const router = useRouter();
  const examId = useSearchParams().get("examId");
  const [page, setPage] = useState(1);
  const [result, setResult] = useState<HistoryPage | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    const query = new URLSearchParams({ page: String(page), pageSize: String(pageSize) });
    if (examId) query.set("examId", examId);
    void api<HistoryPage>(`/examination-attempts?${query}`).then(value => {
      if (active) { setResult(value); setError(""); }
    }).catch(reason => {
      if (!active) return;
      if (reason instanceof ApiError && reason.status === 401) router.replace(`/login?next=${encodeURIComponent(examId ? `/results?examId=${examId}` : "/results")}`);
      else setError(reason instanceof Error ? reason.message : "Results could not be loaded.");
    });
    return () => { active = false; };
  }, [examId, page, router]);

  const scored = (result?.items ?? []).filter(item => item.accuracyPercent != null && Number.isFinite(Number(item.accuracyPercent)));
  function changePage(next: number) {
    setResult(null);
    setPage(next);
  }
  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-7 sm:py-9">
      <header className="workspace-hero"><h1>Results and attempt history</h1><p className="mt-2 text-blue-100">Review your scores, accuracy and time spent.</p></header>
      {error && <p className="auth-error mt-5" role="alert">{error} <button className="font-bold underline" onClick={() => location.reload()} type="button">Retry</button></p>}
      {!result && !error && <p className="mt-5" role="status">Loading your results…</p>}
      {result?.items.length === 0 && <p className="study-panel mt-5">No completed examinations yet. <Link className="font-semibold text-blue-800 underline" href="/examinations">Find an examination</Link>.</p>}
      {scored.length >= 2 && <section className="study-panel mt-5">
        <h2>Accuracy across attempts</h2>
        <ul className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{scored.slice(0, 6).reverse().map(item => <li className="text-sm" key={item.id}><div className="flex justify-between gap-2"><span>{formatDate(item.completedAt)}</span><strong>{Number(item.accuracyPercent)}%</strong></div><meter aria-label={`Accuracy on ${formatDate(item.completedAt)}`} className="mt-1 block w-full" max={100} min={0} value={Number(item.accuracyPercent)} /></li>)}</ul>
      </section>}
      {result && result.items.length > 0 && <section className="study-panel mt-5">
        <h2>Completed attempts</h2>
        <div className="mt-3 overflow-x-auto"><table className="w-full min-w-[520px] text-left text-sm"><thead className="text-slate-600"><tr>{["Completed", "Type", "Score", "Accuracy", "Time", "Review"].map(label => <th className="p-2" key={label} scope="col">{label}</th>)}</tr></thead><tbody className="divide-y divide-blue-100">{result.items.map(item => <tr key={item.id}><td className="p-2">{formatDate(item.completedAt)}</td><td className="p-2">{item.mode === "MOCK" ? "Mock examination" : "Practice"}</td><td className="p-2 font-semibold">{item.totalScore ?? "—"}</td><td className="p-2">{item.accuracyPercent == null ? "—" : `${Number(item.accuracyPercent)}%`}</td><td className="p-2">{formatDuration(item.durationSeconds)}</td><td className="p-2"><Link className="font-semibold text-blue-800 underline" href={`/results/${item.id}`}>Open result</Link></td></tr>)}</tbody></table></div>
        {result.total > pageSize && <nav aria-label="Attempt pages" className="mt-4 flex items-center justify-between gap-3 text-sm"><button className="rounded-lg border px-3 py-2 disabled:opacity-50" disabled={page === 1} onClick={() => changePage(page - 1)} type="button">Previous</button><span>Page {page} of {Math.ceil(result.total / pageSize)}</span><button className="rounded-lg border px-3 py-2 disabled:opacity-50" disabled={page * pageSize >= result.total} onClick={() => changePage(page + 1)} type="button">Next</button></nav>}
      </section>}
    </main>
  );
}
