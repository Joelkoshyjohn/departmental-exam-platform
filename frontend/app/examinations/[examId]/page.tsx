"use client";

import Link from "next/link";
import { Suspense } from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { api, ApiError, formatDate } from "../../../lib/api";
import { useLanguage } from "../../language-provider";
import SourceCredit, { type SourceAttribution } from "../source-credit";

type Paper = {
  id: string; paperYear: number; paperCode: string; session?: string; questionCount: number;
  canPracticeFullPaper?: boolean; subject: { id: string; name: string };
  sourceAttribution?: SourceAttribution | null;
  mockDurationMinutes?: number | null; latestResultId?: string | null; resumableAttemptId?: string | null;
};
type Topic = { id: string; name: string };
type Exam = { id: string; code: string; name: string; subjects: Array<{ id: string; name: string; topics: Topic[]; papers: Paper[] }> };
type CatalogGroup = { code: string; name: string; exams: Exam[] };
type TopicPerformance = { topicId: string; topicName: string; eligibleQuestions: number; accuracyPercent: number | null; correctAnswers: number; incorrectAnswers: number };
type Recent = { id: string; mode: string; status: string; updatedAt: string };
type WorkspaceStats = { availableQuestions: number; availablePapers: number; completedPapers: number; accuracyPercent: number | null; savedBookmarks: number; unresolvedMistakes: number; unfinishedAttempts: number; recentActivity?: Recent[] };

export default function ExamWorkspacePage() {
  return <Suspense fallback={<main className="mx-auto max-w-7xl flex-1 px-5 py-12">Loading examination…</main>}><ExamWorkspaceContent /></Suspense>;
}

function ExamWorkspaceContent() {
  const params = useParams<{ examId: string }>(); const examId = params.examId; const router = useRouter(); const [exam, setExam] = useState<Exam | null>(null); const [papers, setPapers] = useState<Paper[]>([]); const [stats, setStats] = useState<WorkspaceStats | null>(null); const [loading, setLoading] = useState(true); const [error, setError] = useState(""); const [busy, setBusy] = useState("");
  const [analytics, setAnalytics] = useState<TopicPerformance[]>([]);
  const [analyticsError, setAnalyticsError] = useState(false);
  const [siblings, setSiblings] = useState<Exam[]>([]);
  const { language } = useLanguage();
  const [year, setYear] = useState("");
  const [session, setSession] = useState("");
  const linkedSubject = useSearchParams().get("subjectId") ?? "";
  const [selectedSubject, setSubjectId] = useState<string | null>(null);
  const subjectId = selectedSubject ?? linkedSubject;
  const [paperSearch, setPaperSearch] = useState("");
  const [topicId, setTopicId] = useState("");
  const [topicMatches, setTopicMatches] = useState<{ topicId: string; ids: Set<string> } | null>(null);
  const [topicError, setTopicError] = useState("");
  useEffect(() => {
    if (!topicId) return;
    let active = true;
    void api<Paper[]>(`/examinations/${examId}/papers?topicId=${encodeURIComponent(topicId)}`)
      .then(items => { if (active) setTopicMatches({ topicId, ids: new Set(items.map(item => item.id)) }); })
      .catch(() => { if (active) setTopicError(topicId); });
    return () => { active = false; };
  }, [examId, topicId]);
  useEffect(() => { let active = true; void Promise.all([api<{ exam: Exam; stats: WorkspaceStats }>(`/examinations/${examId}/workspace`), api<Paper[]>(`/examinations/${examId}/papers`), api<CatalogGroup[]>("/examinations/catalog")]).then(([workspace, availablePapers, catalog]) => { if (!active) return; const configured = catalog.flatMap(group => group.exams).find(item => item.id === examId); setExam(configured ?? { ...workspace.exam, subjects: [] }); setSiblings(catalog.find(group => group.code === "KSR" && group.exams.some(item => item.id === examId))?.exams ?? []); setPapers(availablePapers); setStats(workspace.stats); }).catch(reason => { if (reason instanceof ApiError && reason.status === 401) router.replace(`/login?next=${encodeURIComponent(`/examinations/${examId}`)}`); else if (active) setError(reason instanceof Error ? reason.message : "This study workspace could not be loaded."); }).finally(() => { if (active) setLoading(false); }); return () => { active = false; }; }, [examId, router]);
  useEffect(() => {
    if (!exam) return;
    let active = true;
    void api<TopicPerformance[]>(`/examinations/${examId}/topics/performance`)
      .then(result => { if (active) setAnalytics(result); })
      .catch(() => { if (active) setAnalyticsError(true); });
    return () => { active = false; };
  }, [exam, examId]);
  async function start(path: string, input: Record<string, unknown>) { if (path.endsWith("/mock-exams") && !window.confirm("The timer starts as soon as you begin. Unanswered questions stay blank and your attempt ends when time runs out. Start now?")) return; setBusy(path); setError(""); try { const attempt = await api<{ id: string }>(path, { method: "POST", body: JSON.stringify({ ...input, language: language === "ml" ? "ML" : "EN" }) }); router.push(`/attempts/${attempt.id}`); } catch (reason) { setError(reason instanceof Error ? reason.message : "The session could not be started."); } finally { setBusy(""); } }
  if (loading) return <main className="mx-auto max-w-7xl flex-1 px-5 py-12"><p>Loading your study workspace…</p></main>;
  if (error && !exam) return <main className="mx-auto max-w-7xl flex-1 px-5 py-12"><p role="alert" className="rounded-xl bg-red-50 p-4 text-red-800">{error}</p><Link className="mt-5 inline-block font-semibold text-blue-800" href="/examinations">Back to examinations</Link></main>;
  if (!exam) return null;
  const topics = exam.subjects.flatMap(subject => subject.topics.map(topic => ({ ...topic, subjectName: subject.name })));
  const paperResults = papers.filter(paper => (!year || String(paper.paperYear) === year)
    && (!session || paper.session === session) && (!subjectId || subjectId === paper.subject.id)
    && (!topicId || topicMatches?.topicId === topicId && topicMatches.ids.has(paper.id))
    && (!paperSearch.trim() || paper.paperCode.toLowerCase().includes(paperSearch.trim().toLowerCase())));
  const sessions = [...new Set(papers.flatMap(paper => paper.session ? [paper.session] : []))].sort();
  const years = [...new Set(papers.map(paper => paper.paperYear))].sort((a, b) => b - a);
  const action = (label: string, path: string, input: Record<string, unknown>, unavailable = false) => <button className="rounded-xl bg-blue-700 px-4 py-3 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-60" disabled={busy !== "" || unavailable} onClick={() => void start(path, input)} type="button">{busy === path ? "Starting…" : label}</button>;
  return <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-9 sm:px-6"><Link className="text-sm font-semibold text-blue-800 hover:underline" href="/examinations">← All examinations</Link><div className="workspace-hero mt-5"><p className="text-sm font-bold uppercase tracking-widest text-blue-100">{exam.code} study workspace</p><h1 className="mt-2 text-3xl font-bold">{exam.name}</h1><p className="mt-3 max-w-2xl text-blue-100">Practise by topic, work through papers and review your progress.</p><div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">{[["Available questions", stats?.availableQuestions], ["Available papers", stats?.availablePapers], ["Completed papers", stats?.completedPapers], ["Accuracy", stats?.accuracyPercent == null ? "—" : `${stats.accuracyPercent}%`]].map(([label, value]) => <div className="rounded-xl bg-white/10 p-3" key={String(label)}><p className="text-xs text-blue-100">{label}</p><p className="mt-1 text-xl font-bold">{value}</p></div>)}</div></div>
    {siblings.length > 1 && <nav aria-label="KSR examination levels" className="mt-5 flex flex-wrap gap-3">{siblings.map(item => <Link aria-current={item.id === examId ? "page" : undefined} className="rounded-xl border border-blue-200 bg-white px-4 py-2 text-sm font-semibold text-blue-900" href={`/examinations/${item.id}`} key={item.id}>{item.name}</Link>)}</nav>}
    {error && <p role="alert" className="mt-5 rounded-xl bg-amber-50 p-4 text-sm text-amber-900">{error}</p>}
    <section className="mt-7 grid gap-5 lg:grid-cols-[.8fr_1.2fr]"><div className="study-panel" id="practice"><h2>Start learning</h2><p className="mt-2 text-sm leading-6 text-slate-600">Choose a short practice session or take a timed mock examination.</p><div className="mt-5 flex flex-wrap gap-3">{action("Random practice", `/examinations/${exam.id}/practice`, { questionCount: 20, language: "EN" }, !stats?.availableQuestions)}{action("Timed mock exam", `/examinations/${exam.id}/mock-exams`, { language: "EN" }, !stats?.availableQuestions)}</div><div className="mt-6 grid grid-cols-2 gap-3"><Quick href="/revision/bookmarks" title="Bookmarks" value={stats?.savedBookmarks ?? 0} /><Quick href="/revision/mistakes" title="Mistake practice" value={stats?.unresolvedMistakes ?? 0} /></div><Link className="mt-5 block text-sm font-semibold text-blue-800 hover:underline" href={`/results?examId=${exam.id}`}>Recent activity and learning statistics →</Link></div>
      <div className="study-panel scroll-mt-6" id="papers"><h2>Previous-year papers and practice</h2>
        <p className="mt-2 text-sm text-slate-600">Browse published papers available to your account.</p>
        {papers.length > 0 && <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <Filter label="Subject" value={subjectId} onChange={setSubjectId} options={exam.subjects.map(subject => [subject.id, subject.name])} />
          <Filter label="Year" value={year} onChange={setYear} options={years.map(year => [String(year), String(year)])} />
          <Filter label="Session" value={session} onChange={setSession} options={sessions.map(session => [session, session])} />
          <Filter label="Topic" value={topicId} onChange={setTopicId} options={topics.map(topic => [topic.id, `${topic.subjectName} · ${topic.name}`])} />
          <label className="text-sm font-semibold sm:col-span-2">Search paper codes<input className="mt-1 block min-h-11 w-full rounded-lg border border-slate-300 px-3" type="search" value={paperSearch} onChange={event => setPaperSearch(event.target.value)} /></label>
        </div>}
        {topicId && topicError === topicId && <p className="auth-error mt-3" role="alert">The topic filter could not be loaded. Select another topic or reload the page.</p>}
        {topicId && topicMatches?.topicId !== topicId && topicError !== topicId && <p className="mt-3 text-sm" role="status">Filtering by topic…</p>}
        {paperResults.length ? <ul className="mt-4 divide-y divide-slate-100">{paperResults.map(paper => <li className="py-4" key={paper.id}>
          <h3 className="font-bold">{paper.paperYear} · {paper.paperCode}</h3>
          <p className="mt-1 text-sm text-slate-600">{paper.subject.name}{paper.session ? ` · ${paper.session}` : ""} · {paper.questionCount} available questions{paper.mockDurationMinutes ? ` · ${paper.mockDurationMinutes}-minute mock` : ""}</p>
          <SourceCredit source={paper.sourceAttribution} />
          {paper.latestResultId && <p className="mt-1 text-sm font-semibold text-blue-900">Previous submission available</p>}
          <div className="mt-3 flex flex-wrap gap-2">
            {paper.canPracticeFullPaper === false ? <Link className="premium-button premium-button--soft" href="/subscriptions">See access plans for this paper</Link> : <>
              {action("Practice paper", `/examinations/${exam.id}/practice`, { paperId: paper.id })}
              {action("Start timed mock", `/examinations/${exam.id}/mock-exams`, { paperId: paper.id }, paper.mockDurationMinutes === null)}
            </>}
            {paper.resumableAttemptId && <Link className="premium-button premium-button--soft" href={`/attempts/${paper.resumableAttemptId}`}>Resume attempt</Link>}
            {paper.latestResultId && <Link className="premium-button premium-button--soft" href={`/results/${paper.latestResultId}`}>View previous result</Link>}
          </div>
        </li>)}</ul> : (!topicId || topicMatches?.topicId === topicId) && <p className="mt-4 rounded-xl bg-slate-50 p-4 text-sm text-slate-600">{papers.length ? "No papers match these filters." : "No published papers are currently available for this examination."}</p>}
      </div></section>
    <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><h2 className="text-xl font-bold">Topic practice</h2><p className="mt-2 text-sm text-slate-600">Choose a topic for a focused session.</p>{topics.length ? <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{topics.map(topic => <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 p-3" key={topic.id}><span><span className="block text-xs text-slate-500">{topic.subjectName}</span><span className="font-medium">{topic.name}</span>{analytics.find(item => item.topicId === topic.id)?.accuracyPercent != null && <span className="block text-xs text-slate-600">{analytics.find(item => item.topicId === topic.id)?.accuracyPercent}% accuracy</span>}</span>{action("Practice", `/examinations/${exam.id}/topics/${topic.id}/practice`, { questionCount: 20, language: "EN" }, analytics.some(item => item.topicId === topic.id && item.eligibleQuestions === 0))}</div>)}</div> : <p className="mt-4 text-sm text-slate-500">No topics are configured yet.</p>}</section>
    <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-5"><h2 className="text-xl font-bold">Subjects</h2><div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{exam.subjects.map(subject => <div className="rounded-xl bg-slate-50 p-4" key={subject.id}><h3 className="font-semibold">{subject.name}</h3><p className="mt-2 text-sm text-slate-600">{subject.topics.length} topics · {subject.papers.length} papers with available questions</p></div>)}</div></section>
    <section className="study-panel mt-6"><h2>Recent attempts</h2>{stats?.recentActivity?.length ? <ul className="mt-3 divide-y divide-blue-100">{stats.recentActivity.map(item => <li className="flex flex-wrap justify-between gap-2 py-3 text-sm" key={item.id}><Link className="font-semibold text-blue-800 underline" href={`/${item.status === "IN_PROGRESS" ? "attempts" : "results"}/${item.id}`}>{item.status === "IN_PROGRESS" ? "Resume" : "View result"} · {item.mode === "MOCK" ? "Mock examination" : "Practice"}</Link>{formatDate(item.updatedAt)}</li>)}</ul> : <p className="mt-3 text-sm text-slate-600">No attempts yet.</p>}{analyticsError && <p role="status" className="mt-3 text-sm text-slate-600">Topic performance could not be loaded.</p>}</section>
  </main>;
}
function Quick({ href, title, value }: { href: string; title: string; value: number }) { return <Link className="rounded-xl bg-blue-50 p-3 hover:bg-blue-100" href={href}><span className="block text-xs text-blue-800">{title}</span><span className="mt-1 block text-lg font-bold">{value}</span></Link>; }

function Filter({ label, value, onChange, options }: { label: string; value: string; onChange: (value: string) => void; options: [string, string][] }) {
  return <label className="text-sm font-semibold">{label}<select className="mt-1 block min-h-11 w-full rounded-lg border border-slate-300 bg-white px-2" value={value} onChange={event => onChange(event.target.value)}><option value="">All</option>{options.map(([key, name]) => <option key={key} value={key}>{name}</option>)}</select></label>;
}
