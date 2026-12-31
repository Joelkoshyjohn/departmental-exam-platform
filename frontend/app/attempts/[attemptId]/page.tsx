"use client";

import Link from "next/link";
import { Suspense } from "react";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { api, ApiError } from "../../../lib/api";
import ScoringRules, { type ScoringRule } from "../../examinations/scoring-rules";
import SourceCredit, { type SourceAttribution } from "../../examinations/source-credit";

type Question = { id: string; questionId: string; questionVersionId: string; position: number; questionText: string; options: Array<{ key: string; text: string }>; selectedOptionKey?: string | null; markedForReview: boolean; correctOptionKey?: string; isCorrect?: boolean | null; explanation?: string | null };
type Attempt = { id: string; examId: string; examName?: string; paper?: { paperCode: string; paperYear: number; session: string; sourceAttribution?: SourceAttribution | null }; scoringRules?: ScoringRule[]; serverTime?: string; mode: "PRACTICE" | "MOCK"; status: "IN_PROGRESS" | "COMPLETED" | "EXPIRED"; language: "EN" | "ML"; startedAt: string; deadlineAt?: string | null; questions: Question[]; result?: { durationSeconds?: number } | null };
type ReportReason = "INCORRECT_ANSWER" | "TRANSLATION_ERROR" | "OUTDATED_RULE" | "UNCLEAR_QUESTION" | "OTHER";

export default function AttemptPage() {
  return <Suspense fallback={<main className="mx-auto max-w-5xl flex-1 px-5 py-12">Loading attempt…</main>}><AttemptContent /></Suspense>;
}

function AttemptContent() {
  const params = useParams<{ attemptId: string }>(); const id = params.attemptId; const router = useRouter(); const [attempt, setAttempt] = useState<Attempt | null>(null); const [index, setIndex] = useState(0); const [loading, setLoading] = useState(true); const [error, setError] = useState(""); const [sync, setSync] = useState<"saved" | "saving" | "offline">("saved"); const [remaining, setRemaining] = useState<number | null>(null); const [reportOpen, setReportOpen] = useState(false); const [reportReason, setReportReason] = useState<ReportReason>("INCORRECT_ANSWER"); const [reportDetail, setReportDetail] = useState(""); const [notice, setNotice] = useState(""); const pending = useRef(new Map<string, string | null>());

  useEffect(() => { let active = true; void api<Attempt>(`/examination-attempts/${id}`).then(data => { if (!active) return; if (data.status !== "IN_PROGRESS") router.replace(`/results/${id}`); else setAttempt(data); }).catch(reason => { if (reason instanceof ApiError && reason.status === 401) router.replace(`/login?next=${encodeURIComponent(`/attempts/${id}`)}`); else if (active) setError(reason instanceof Error ? reason.message : "Attempt could not be loaded."); }).finally(() => { if (active) setLoading(false); }); return () => { active = false; }; }, [id, router]);
  useEffect(() => {
    if (!attempt?.deadlineAt) return;
    const serverTime = Date.parse(attempt.serverTime ?? "");
    const durationAtLoad = Date.parse(attempt.deadlineAt) - (Number.isFinite(serverTime) ? serverTime : Date.now());
    const syncedAt = performance.now();
    const update = () => setRemaining(Math.max(0, Math.ceil((durationAtLoad - (performance.now() - syncedAt)) / 1000)));
    update();
    const timer = window.setInterval(update, 1000);
    return () => window.clearInterval(timer);
  }, [attempt?.deadlineAt, attempt?.serverTime]);
  useEffect(() => {
    if (remaining !== 0 || attempt?.mode !== "MOCK") return;
    let active = true;
    let checking = false;
    async function confirmDeadline() {
      if (checking) return;
      checking = true;
      try {
        const current = await api<Attempt>(`/examination-attempts/${id}`);
        if (active && current.status !== "IN_PROGRESS") router.replace(`/results/${id}`);
      } catch {
        if (active) setError("Reconnecting to confirm the examination deadline.");
      } finally { checking = false; }
    }
    void confirmDeadline();
    const timer = window.setInterval(() => void confirmDeadline(), 5000);
    return () => { active = false; window.clearInterval(timer); };
  }, [attempt?.mode, id, remaining, router]);
  const saving = useRef(false);
  const flush = useCallback(async () => {
    if (saving.current || !pending.current.size) return;
    saving.current = true;
    setSync("saving");
    setError("");
    try {
      while (pending.current.size) {
        const [questionId, optionKey] = [...pending.current][0];
        const result = await api<{ question: Question }>(`/examination-attempts/${id}/questions/${questionId}/answer`, {
          method: "PUT", body: JSON.stringify({ optionKey }),
        });
        if (pending.current.get(questionId) !== optionKey) continue;
        pending.current.delete(questionId);
        setAttempt(current => current ? {
          ...current, questions: current.questions.map(item => item.id === questionId ? { ...item, ...result.question } : item),
        } : current);
      }
      setSync("saved");
    } catch (reason) {
      setSync("offline");
      setError(reason instanceof ApiError ? reason.message : "Answer not saved yet. Reconnect and retry.");
      if (reason instanceof ApiError && reason.status === 401) router.replace(`/login?next=${encodeURIComponent(`/attempts/${id}`)}`);
    } finally {
      saving.current = false;
    }
  }, [id, router]);
  useEffect(() => {
    const retry = () => void flush();
    window.addEventListener("online", retry);
    return () => window.removeEventListener("online", retry);
  }, [flush]);

  function save(question: Question, optionKey: string | null) {
    pending.current.set(question.id, optionKey);
    setAttempt(current => current ? {
      ...current, questions: current.questions.map(item => item.id === question.id ? { ...item, selectedOptionKey: optionKey } : item),
    } : current);
    void flush();
  }
  async function changeLanguage(language: "EN" | "ML") { if (!attempt) return; try { const updated = await api<Attempt>(`/examination-attempts/${id}/language`, { method: "PATCH", body: JSON.stringify({ language }) }); setAttempt(updated); } catch (reason) { setError(reason instanceof Error ? reason.message : "Language could not be changed."); } }
  async function mark(question: Question) { try { const response = await api<{ markedForReview: boolean }>(`/examination-attempts/${id}/questions/${question.id}/mark-review`, { method: "PATCH" }); setAttempt(current => current ? { ...current, questions: current.questions.map(item => item.id === question.id ? { ...item, markedForReview: response.markedForReview } : item) } : current); } catch (reason) { setError(reason instanceof Error ? reason.message : "Review marker could not be saved."); } }
  async function submit() { if (!attempt || pending.current.size || saving.current) return; const unanswered = attempt.questions.filter(question => !question.selectedOptionKey).length; if (!window.confirm(unanswered ? `You have ${unanswered} unanswered question(s). Submit this attempt?` : "Submit this attempt now?")) return; try { await api(`/examination-attempts/${id}/submit`, { method: "POST" }); router.replace(`/results/${id}`); } catch (reason) { setError(reason instanceof Error ? reason.message : "The attempt could not be submitted."); } }
  async function bookmark(question: Question) { try { await api("/revision/bookmarks", { method: "POST", body: JSON.stringify({ questionId: question.questionId }) }); setNotice("Question bookmarked."); } catch (reason) { setNotice(reason instanceof ApiError && reason.status === 409 ? "This question is already bookmarked." : reason instanceof Error ? reason.message : "Bookmark could not be saved."); } }
  async function report(question: Question) { try { await api(`/question-bank/reports/questions/${question.questionId}`, { method: "POST", body: JSON.stringify({ versionId: question.questionVersionId, reason: reportReason, ...(reportDetail.trim() ? { detail: reportDetail.trim() } : {}) }) }); setNotice("Thank you. Your report was submitted for review."); setReportOpen(false); setReportDetail(""); } catch (reason) { setNotice(reason instanceof Error ? reason.message : "Report could not be submitted."); } }

  if (loading) return <main className="mx-auto max-w-5xl flex-1 px-5 py-12"><p>Loading attempt…</p></main>;
  if (!attempt) return <main className="mx-auto max-w-5xl flex-1 px-5 py-12"><p role="alert" className="rounded-xl bg-red-50 p-4 text-red-800">{error || "Attempt could not be opened."}</p><Link className="mt-4 inline-block font-semibold text-blue-800" href="/dashboard">Back to dashboard</Link></main>;
  const question = attempt.questions[index]; const answered = attempt.questions.filter(item => item.selectedOptionKey).length; const minutes = remaining == null ? null : `${Math.floor(remaining / 60).toString().padStart(2, "0")}:${(remaining % 60).toString().padStart(2, "0")}`; const progress = attempt.questions.length ? Math.round(answered / attempt.questions.length * 100) : 0;
  return <main className="exam-session mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6"><div className="flex flex-wrap items-center justify-between gap-3"><div><p className="text-xs font-bold uppercase tracking-widest text-blue-700">{attempt.mode === "MOCK" ? "Timed mock examination" : "Practice session"}</p><h1 className="mt-1 text-xl font-bold">Question {index + 1} of {attempt.questions.length}</h1></div><div className="flex items-center gap-3"><label className="text-sm font-semibold">Language <select aria-label="Question language" className="ml-2 rounded-lg border border-slate-300 bg-white px-2 py-2" disabled={sync !== "saved"} onChange={event => void changeLanguage(event.target.value as "EN" | "ML")} value={attempt.language}><option value="EN">English</option><option value="ML">മലയാളം</option></select></label>{minutes && <p aria-live="off" className={`rounded-xl px-4 py-2 font-mono text-lg font-bold ${remaining && remaining < 300 ? "bg-red-100 text-red-800" : "bg-blue-100 text-blue-950"}`}><span className="sr-only">Time remaining</span>{minutes}</p>}</div></div>
    <div className="mt-4 h-2 overflow-hidden rounded-full bg-slate-200" aria-label={`${progress}% answered`} role="progressbar" aria-valuenow={answered} aria-valuemin={0} aria-valuemax={attempt.questions.length}><div className="h-full rounded-full bg-blue-600 transition-[width]" style={{ width: `${progress}%` }} /></div><p className="mt-2 text-xs text-slate-500">{answered} answered · {attempt.questions.length - answered} unanswered · Save status: {sync === "saved" ? "all answers saved" : sync === "saving" ? "saving answer…" : "connection issue — latest answers will retry when online"}</p>
    {sync === "offline" && <button className="mt-3 rounded-lg border border-blue-300 px-3 py-2 text-sm font-semibold text-blue-800" onClick={() => void flush()} type="button">Retry saving</button>}{error && <p role="alert" className="mt-4 rounded-xl bg-amber-50 p-3 text-sm text-amber-950">{error}</p>}{notice && <p role="status" className="mt-4 rounded-xl bg-blue-50 p-3 text-sm text-blue-950">{notice}</p>}
    {attempt.examName && <p className="mt-3 text-sm font-semibold text-slate-700">{attempt.examName}{attempt.paper && ` / ${attempt.paper.paperYear} ${attempt.paper.session} / ${attempt.paper.paperCode}`}</p>}<SourceCredit source={attempt.paper?.sourceAttribution} />{attempt.mode === "MOCK" && <ScoringRules rules={attempt.scoringRules} />}<div className="mt-5 grid gap-5 lg:grid-cols-[1fr_250px]"><section key={question.id} lang={attempt.language === "ML" ? "ml" : "en"} className={`${attempt.mode === "PRACTICE" ? "practice-question " : ""}rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-8`}><p className="text-sm font-semibold text-slate-500">Question {question.position}</p><h2 lang={attempt.language === "ML" ? "ml" : "en"} className="mt-3 whitespace-pre-wrap text-xl font-semibold leading-8 text-slate-950">{question.questionText}</h2><div className="mt-6 space-y-3">{question.options.map(option => { const selected = question.selectedOptionKey === option.key; const revealed = attempt.mode === "PRACTICE" && question.correctOptionKey; const stateClass = revealed ? option.key === question.correctOptionKey ? "border-blue-500 bg-blue-50" : selected ? "border-red-400 bg-red-50" : "border-slate-200" : selected ? "border-blue-600 bg-blue-50" : "border-slate-200 hover:border-blue-300"; return <button aria-pressed={selected} className={`flex w-full items-start gap-3 rounded-xl border-2 p-4 text-left ${stateClass} disabled:cursor-default`} disabled={remaining === 0 || sync === "saving" || (attempt.mode === "PRACTICE" && Boolean(question.correctOptionKey))} key={option.key} onClick={() => void save(question, option.key)} type="button"><span className="grid size-8 shrink-0 place-items-center rounded-full bg-white text-sm font-bold text-slate-800 shadow-sm">{option.key}</span><span className="whitespace-pre-wrap leading-6">{option.text}</span></button>; })}</div>
      {attempt.mode === "PRACTICE" && question.correctOptionKey && <div className={`mt-5 rounded-xl p-4 ${question.isCorrect ? "bg-blue-50 text-blue-950" : "bg-amber-50 text-amber-950"}`}><p className="font-bold">{question.isCorrect ? "Correct answer" : `Correct answer: ${question.correctOptionKey}`}</p>{question.explanation ? <p className="mt-2 whitespace-pre-wrap text-sm leading-6">{question.explanation}</p> : <p className="mt-2 text-sm">No explanation is available for this question.</p>}</div>}
      <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-5"><button className="rounded-xl border border-slate-300 px-4 py-3 font-semibold disabled:opacity-50" disabled={index === 0} onClick={() => setIndex(value => value - 1)} type="button">← Previous</button><div className="flex flex-wrap gap-2"><button className="rounded-xl border border-slate-300 px-4 py-3 text-sm font-semibold" onClick={() => void mark(question)} type="button">{question.markedForReview ? "✓ Marked for review" : "Mark for review"}</button><button className="rounded-xl border border-slate-300 px-4 py-3 text-sm font-semibold" onClick={() => void bookmark(question)} type="button">Bookmark</button><button className="rounded-xl border border-slate-300 px-4 py-3 text-sm font-semibold" onClick={() => setReportOpen(value => !value)} type="button">Report question</button></div><button className="rounded-xl border border-slate-300 px-4 py-3 font-semibold disabled:opacity-50" disabled={index === attempt.questions.length - 1} onClick={() => setIndex(value => value + 1)} type="button">Next →</button></div>
      {reportOpen && <div className="mt-5 rounded-xl border border-blue-200 bg-blue-50 p-4"><h3 className="font-bold">Report a question issue</h3><label className="mt-3 block text-sm font-semibold">Reason<select className="mt-2 block w-full rounded-lg border border-slate-300 bg-white p-3" onChange={event => setReportReason(event.target.value as ReportReason)} value={reportReason}><option value="INCORRECT_ANSWER">Incorrect answer</option><option value="TRANSLATION_ERROR">Translation error</option><option value="OUTDATED_RULE">Outdated rule</option><option value="UNCLEAR_QUESTION">Unclear question</option><option value="OTHER">Other</option></select></label><label className="mt-3 block text-sm font-semibold">Details (optional)<textarea className="mt-2 block w-full rounded-lg border border-slate-300 bg-white p-3 font-normal" maxLength={2000} onChange={event => setReportDetail(event.target.value)} rows={3} value={reportDetail} /></label><button className="mt-3 rounded-lg bg-blue-700 px-4 py-2 font-semibold text-white" onClick={() => void report(question)} type="button">Submit report</button></div>}</section>
      <aside className="h-fit rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"><div className="flex items-center justify-between"><h2 className="font-bold">Question palette</h2>{attempt.mode === "MOCK" && <button className="text-xs font-semibold text-blue-800" disabled={remaining === 0 || sync === "saving"} onClick={() => save(question, null)} type="button">Clear response</button>}</div><div className="mt-4 grid grid-cols-5 gap-2">{attempt.questions.map((item, itemIndex) => <button aria-label={`Question ${itemIndex + 1}${item.selectedOptionKey ? ", answered" : ", unanswered"}${item.markedForReview ? ", marked for review" : ""}`} aria-current={index === itemIndex ? "step" : undefined} className={`relative grid aspect-square place-items-center rounded-lg border text-sm font-bold ${index === itemIndex ? "border-blue-700 ring-2 ring-blue-300" : "border-slate-200"} ${item.selectedOptionKey ? "bg-blue-700 text-white" : "bg-white text-slate-700"}`} key={item.id} onClick={() => setIndex(itemIndex)} type="button">{itemIndex + 1}{item.markedForReview && <span aria-hidden="true" className="absolute -right-1 -top-1 size-2 rounded-full bg-amber-400" />}</button>)}</div><p className="mt-3 text-xs leading-5 text-slate-500">Blue: answered. Amber dot: review marked.</p><button className="mt-5 w-full rounded-xl bg-blue-700 px-4 py-3 font-bold text-white hover:bg-blue-800" disabled={remaining === 0 || sync !== "saved"} onClick={() => void submit()} type="button">Submit {attempt.mode === "MOCK" ? "mock exam" : "practice"}</button>{sync === "saved" && <Link className="mt-3 block text-center text-sm text-slate-600 hover:underline" href="/dashboard">Save and leave</Link>}</aside></div>
  </main>;
}
