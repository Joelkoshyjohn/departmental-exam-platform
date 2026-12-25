"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { api, ApiError, formatDate } from "../../lib/api";
import { useLanguage } from "../language-provider";

type Named = { id: string; name: string };
type Item = {
  id: string; questionId: string; available: boolean; createdAt?: string; lastIncorrectAt?: string;
  status?: "UNRESOLVED" | "RESOLVED"; questionText?: string; questionTextMl?: string | null;
  exam?: Named; subject?: Named;
};
type CatalogExam = Named & { subjects: Named[] };
type Page = { items: Item[]; total: number };
const pageSize = 25;

export default function RevisionWorkspace({ mode }: { mode: "bookmarks" | "mistakes" }) {
  const router = useRouter();
  const { language } = useLanguage();
  const bookmarks = mode === "bookmarks";
  const [catalog, setCatalog] = useState<CatalogExam[]>([]);
  const [examId, setExamId] = useState("");
  const [subjectId, setSubjectId] = useState("");
  const [page, setPage] = useState(1);
  const [results, setResults] = useState<Page | null>(null);
  const [error, setError] = useState("");
  const [catalogError, setCatalogError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    let active = true;
    void api<{ exams: CatalogExam[] }[]>("/examinations/catalog").then(groups => {
      if (active) setCatalog(groups.flatMap(group => group.exams));
    }).catch(() => { if (active) setCatalogError(true); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    let active = true;
    const query = new URLSearchParams({ page: String(page), pageSize: String(pageSize) });
    if (examId) query.set("examId", examId);
    if (subjectId) query.set("subjectId", subjectId);
    void api<Page>(`/revision/${mode}?${query}`).then(results => {
      if (active) setResults(results);
    }).catch(reason => {
      if (!active) return;
      if (reason instanceof ApiError && reason.status === 401) router.replace(`/login?next=${encodeURIComponent(`/revision/${mode}`)}`);
      else setError(reason instanceof Error ? reason.message : "Your revision list could not be loaded.");
    });
    return () => { active = false; };
  }, [examId, mode, page, refresh, router, subjectId]);

  async function remove(id: string) {
    setBusy(true);
    setError("");
    try {
      await api(`/revision/bookmarks/${id}`, { method: "DELETE" });
      if (results?.items.length === 1 && page > 1) setPage(page - 1);
      else setRefresh(count => count + 1);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "The bookmark could not be removed."); }
    finally { setBusy(false); }
  }

  async function start(targetExamId: string, questionId?: string) {
    setBusy(true);
    setError("");
    try {
      const attempt = await api<{ id: string }>(`/examinations/${targetExamId}/${mode}/practice`, {
        method: "POST",
        body: JSON.stringify({
          questionCount: questionId ? 1 : 50,
          language: language === "ml" ? "ML" : "EN",
          ...(subjectId ? { subjectId } : {}),
          ...(questionId ? { questionId } : {}),
        }),
      });
      router.push(`/attempts/${attempt.id}`);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "A revision session could not be started."); }
    finally { setBusy(false); }
  }

  const items = results?.items ?? [];
  const selected = catalog.find(exam => exam.id === examId);
  const available = items.filter(item => item.available && (bookmarks || item.status === "UNRESOLVED"));
  const practiceExams = [...new Map(available.flatMap(item => item.exam ? [[item.exam.id, item.exam] as const] : [])).values()];
  const filtered = Boolean(examId || subjectId);

  return <main className="catalog-workspace">
    <header className="workspace-hero">
      <h1>{bookmarks ? "Bookmarked questions" : "Mistake practice"}</h1>
      <p className="mt-2 text-blue-100">{bookmarks ? "Return to questions you saved during practice." : "Retry questions you answered incorrectly. A correct retry resolves the mistake."}</p>
    </header>
    <section className="study-panel mt-5" aria-label="Revision filters">
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-sm font-semibold"><span id="revision-exam-label">Examination</span><select aria-labelledby="revision-exam-label" className="mt-1 block min-h-11 w-full rounded-lg border border-slate-300 bg-white px-2" value={examId} onChange={event => {
          setExamId(event.target.value); setSubjectId(""); setPage(1); setResults(null); setError("");
        }}><option value="">All examinations</option>{catalog.map(exam => <option key={exam.id} value={exam.id}>{exam.name}</option>)}</select></label>
        <label className="text-sm font-semibold"><span id="revision-subject-label">Subject</span><select aria-labelledby="revision-subject-label" className="mt-1 block min-h-11 w-full rounded-lg border border-slate-300 bg-white px-2" disabled={!selected?.subjects.length} value={subjectId} onChange={event => {
          setSubjectId(event.target.value); setPage(1); setResults(null); setError("");
        }}><option value="">All subjects</option>{selected?.subjects.map(subject => <option key={subject.id} value={subject.id}>{subject.name}</option>)}</select></label>
      </div>
      {catalogError && <p className="mt-2 text-sm" role="status">Examination filters are temporarily unavailable.</p>}
      {practiceExams.length > 0 && <div className="mt-4 flex flex-wrap gap-2">{practiceExams.map(exam => <button className="premium-button premium-button--blue" disabled={busy} key={exam.id} onClick={() => void start(exam.id)} type="button">Practice {exam.name} {bookmarks ? "bookmarks" : "mistakes"}</button>)}</div>}
    </section>
    {error && <p className="auth-error mt-4" role="alert">{error} <button className="font-bold underline" onClick={() => { setError(""); setRefresh(count => count + 1); }} type="button">Reload</button></p>}
    {!results && !error && <p className="mt-5" role="status">Loading your revision list…</p>}
    {results?.total === 0 && <p className="study-panel mt-5">{filtered ? "No questions match these filters." : bookmarks ? "No bookmarks yet. Save a question during practice to find it here." : "No mistakes yet. Complete a practice or mock attempt to build your revision list."}</p>}
    <div className="mt-5 space-y-3">{items.map(item => <article className="study-panel" key={item.id}>
      <p className="text-sm text-slate-600">{item.exam?.name ?? "Saved question"}{item.subject ? ` · ${item.subject.name}` : ""} · {formatDate(item.createdAt ?? item.lastIncorrectAt)}{item.status && ` · ${item.status === "RESOLVED" ? "Resolved" : "Needs practice"}`}</p>
      {item.available ? <h2 className="mt-2 whitespace-pre-wrap">{language === "ml" ? item.questionTextMl || item.questionText : item.questionText || item.questionTextMl}</h2>
        : <p className="mt-2 text-sm text-slate-600">This question is no longer available to your account.</p>}
      <div className="mt-3 flex flex-wrap gap-2">
        {item.available && item.exam && (bookmarks || item.status === "UNRESOLVED") && <button className="premium-button premium-button--soft" disabled={busy} onClick={() => void start(item.exam!.id, item.questionId)} type="button">{bookmarks ? "Open question" : "Retry this question"}</button>}
        {bookmarks && <button className="import-secondary" disabled={busy} onClick={() => void remove(item.id)} type="button">Remove bookmark</button>}
      </div>
    </article>)}</div>
    {results && results.total > pageSize && <nav aria-label="Revision pages" className="mt-5 flex items-center justify-between gap-2">
      <button className="import-secondary" disabled={page === 1 || busy} onClick={() => { setPage(page - 1); setResults(null); }} type="button">Previous</button>
      <span>Page {page} of {Math.ceil(results.total / pageSize)}</span>
      <button className="import-secondary" disabled={page * pageSize >= results.total || busy} onClick={() => { setPage(page + 1); setResults(null); }} type="button">Next</button>
    </nav>}
    <Link className="mt-5 inline-block font-semibold text-blue-800 underline" href="/dashboard">Back to dashboard</Link>
  </main>;
}
