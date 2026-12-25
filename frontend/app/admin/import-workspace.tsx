"use client";

import Link from "next/link";
import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from "react";
import { api, formatDate } from "../../lib/api";

const endpoint = "/admin/question-bank/imports";
const questionEndpoint = "/admin/question-bank/questions";
type Page<T> = { items: T[]; pageCount: number };
type Subject = { id: string; code: string; name: string };
type Exam = Subject & { category: { code: string; name: string } };
type Text = { en: string | null; ml: string | null };
type Preview = {
  valid: boolean;
  schemaVersion: number | string;
  questionCount: number;
  exam: { categoryCode: string; examCode: string; subjectCode: string; year: number; session: string };
  paper: { paperCode: string; bookletCode: string | null };
  answerKeyUsesQuestionPaper: boolean;
  errors: string[];
  duplicateQuestionNumbers: string[];
  similarQuestionSuggestions: unknown[];
  questions: { number: string; state: string; text: Text; answer: string | null; options: { key: string; text: Text }[] }[];
};
type Batch = { id: string; status: string; questionCount: number; createdAt: string; validationErrors?: unknown; failureCode?: string };
type Draft = { id: string; originalQuestionNumber: string; lifecycle: string; versions: { questionText: string; questionTextMl: string | null }[] };
type Checked = { form: FormData; preview: Preview; key: string; mismatch: boolean };
const field = "mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5";

export default function ImportWorkspace({ sourceUpload }: { sourceUpload: ReactNode }) {
  const [exams, setExams] = useState<Exam[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [examId, setExamId] = useState("");
  const [page, setPage] = useState(1);
  const [history, setHistory] = useState<Page<Batch> | null>(null);
  const [details, setDetails] = useState<{ batch: Batch; questions: Draft[]; page: number } | null>(null);
  const [checked, setChecked] = useState<Checked | null>(null);
  const [busy, setBusy] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [catalogError, setCatalogError] = useState("");

  const loadHistory = useCallback(async () => {
    try { setHistory(await api<Page<Batch>>(`${endpoint}?page=${page}&pageSize=20`)); }
    catch { setError("Import history could not be loaded."); }
  }, [page]);

  useEffect(() => {
    let active = true;
    async function loadExams() {
      try {
        const first = await api<Page<Exam>>("/admin/question-bank/exams?page=1&pageSize=100");
        const rest = await Promise.all(Array.from({ length: Math.max(0, first.pageCount - 1) }, (_, i) =>
          api<Page<Exam>>(`/admin/question-bank/exams?page=${i + 2}&pageSize=100`)));
        if (active) setExams([first, ...rest].flatMap(result => result.items));
      } catch { if (active) setCatalogError("Examinations could not be loaded. Reload this page to try again."); }
    }
    const timer = setTimeout(() => { void loadExams(); }, 0);
    return () => { active = false; clearTimeout(timer); };
  }, []);

  useEffect(() => {
    let active = true;
    async function loadSubjects() {
      const path = `/admin/question-bank/exams/${examId}/subjects`;
      try {
        const first = await api<Page<Subject>>(`${path}?page=1&pageSize=100`);
        const rest = await Promise.all(Array.from({ length: Math.max(0, first.pageCount - 1) }, (_, i) =>
          api<Page<Subject>>(`${path}?page=${i + 2}&pageSize=100`)));
        if (active) setSubjects([first, ...rest].flatMap(result => result.items));
      } catch { if (active) setCatalogError("Subjects could not be loaded. Select the examination again."); }
    }
    if (examId) void loadSubjects();
    return () => { active = false; };
  }, [examId]);

  useEffect(() => {
    const timer = setTimeout(() => { void loadHistory(); }, 0);
    return () => clearTimeout(timer);
  }, [loadHistory]);

  useEffect(() => {
    if (window.location.hash === "#upload-question-papers") document.getElementById("upload-question-papers")?.scrollIntoView();
  }, []);

  async function preview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const uploads = new FormData();
    for (const name of ["manifest", "questionPaper", "answerKey"]) {
      const file = fields.get(name);
      if (file instanceof File && file.name) uploads.set(name, file);
    }
    const exam = exams.find(item => item.id === examId);
    const subject = subjects.find(item => item.id === fields.get("subject"));
    setError(""); setMessage(""); setChecked(null); setBusy("Scanning and validating files…");
    try {
      const preview = await api<Preview>(`${endpoint}/preview`, { method: "POST", body: uploads });
      const mismatch = preview.exam.categoryCode.toUpperCase() !== exam?.category.code.toUpperCase()
        || preview.exam.examCode.toUpperCase() !== exam?.code.toUpperCase()
        || preview.exam.subjectCode.toUpperCase() !== subject?.code.toUpperCase()
        || preview.exam.year !== Number(fields.get("year"))
        || preview.exam.session.trim().toLowerCase() !== String(fields.get("session")).trim().toLowerCase();
      setChecked({ preview, form: uploads, mismatch, key: crypto.randomUUID() });
    } catch (reason) { setError(errorMessage(reason)); }
    finally { setBusy(""); }
  }

  async function showBatch(id: string, questionPage = 1) {
    const [batch, questions] = await Promise.all([
      api<Batch>(`${endpoint}/${id}`),
      api<Draft[]>(`${endpoint}/${id}/questions?page=${questionPage}&pageSize=20`),
    ]);
    setDetails({ batch, questions, page: questionPage });
  }

  async function run(label: string, operation: () => Promise<void>) {
    setBusy(label); setMessage(""); setError("");
    try { await operation(); }
    catch (reason) { setError(errorMessage(reason)); }
    finally { setBusy(""); }
  }

  function save() {
    if (!checked?.preview.valid || checked.mismatch) return;
    void run("Rechecking files and saving drafts…", async () => {
      const batch = await api<Batch>(endpoint, { method: "POST", headers: { "Idempotency-Key": checked.key }, body: checked.form });
      setChecked(null);
      setMessage(batch.status === "IMPORTED" ? "Imported drafts are ready for validation and independent review." : `Import batch status: ${label(batch.status)}.`);
      if (page === 1) await loadHistory();
      else setPage(1);
      await showBatch(batch.id);
    });
  }

  return <>
    <header className="workspace-hero admin-overview-hero">
      <div><h1>Question Paper Import Centre</h1><p className="mt-2 text-blue-100">Scan source PDFs, validate structured questions and save a draft batch.</p></div>
      <Link className="premium-button premium-button--light" href="/admin/review">Review and publishing</Link>
    </header>
    {error && <p className="auth-error mt-4" role="alert">{error}</p>}
    {(busy || message) && <p className="import-notice mt-4" role="status">{busy || message}</p>}
    <section className="study-panel mt-6 scroll-mt-6" id="upload-question-papers">
      <h2>Upload question papers</h2>
      <p className="mt-2 text-sm text-slate-700">Prepare an integer version 1 or version 2.0 JSON manifest. The PDFs provide source evidence for human review. Supply a separate answer-key PDF if the manifest specifies one.</p>
      <button className="mt-2 text-sm font-semibold text-blue-800 underline" disabled={!!busy} type="button" onClick={() => void run("Loading schemas…", async () => {
        const schema = await api<unknown>(`${endpoint}/schema`);
        const url = URL.createObjectURL(new Blob([JSON.stringify(schema, null, 2)], { type: "application/json" }));
        const link = document.createElement("a");
        link.href = url;
        link.download = "question-bank-import-schemas.json";
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      })}>Download supported JSON schemas</button>
      {catalogError && <p className="auth-error mt-3" role="alert">{catalogError}</p>}
      {!exams.length && !catalogError && <p className="mt-3 text-sm text-slate-700">To import a paper, first configure the examination and subject in <Link className="font-semibold text-blue-800 underline" href="/admin/exams">Examinations</Link>.</p>}
      <form className="mt-5" onChange={() => setChecked(null)} onSubmit={preview}>
        <fieldset className="import-fields" disabled={!!busy}>
          <legend>Paper details</legend>
          <label htmlFor="import-exam"><span id="import-exam-label">Examination and level</span><select aria-labelledby="import-exam-label" id="import-exam" className={field} required value={examId} onChange={event => {
            setExamId(event.target.value); setSubjects([]); setCatalogError("");
          }}><option value="">Choose an examination</option>{exams.map(exam => <option key={exam.id} value={exam.id}>{exam.name} · {exam.category.name}</option>)}</select></label>
          <label htmlFor="import-subject"><span id="import-subject-label">Subject</span><select aria-labelledby="import-subject-label" id="import-subject" className={field} name="subject" disabled={!subjects.length} key={examId} required><option value="">Choose a subject</option>{subjects.map(subject => <option key={subject.id} value={subject.id}>{subject.name}</option>)}</select></label>
          <label>Paper year<input className={field} name="year" type="number" min="1900" max="2200" required /></label>
          <label>Exam session<input className={field} name="session" maxLength={120} required /></label>
        </fieldset>
        <fieldset className="import-fields mt-5" disabled={!!busy}>
          <legend>Source files</legend>
          <label>Question paper PDF<input className={field} type="file" name="questionPaper" accept=".pdf,application/pdf" required /></label>
          <label>Separate answer key PDF<input className={field} type="file" name="answerKey" accept=".pdf,application/pdf" /></label>
          <label>Question JSON manifest<input className={field} type="file" name="manifest" accept=".json,application/json" required /></label>
        </fieldset>
        <button className="premium-button premium-button--blue mt-5" disabled={!!busy || !subjects.length} type="submit">Scan files and preview</button>
      </form>
    </section>
    {checked && <section className="study-panel mt-6" aria-labelledby="import-preview">
      <h2 id="import-preview">Import preview</h2>
      <p className="mt-2 text-sm">File checks passed. Manifest validation {checked.preview.valid ? "passed" : "found errors"}.</p>
      <p className="mt-2 text-sm">{checked.preview.exam.categoryCode} · {checked.preview.exam.examCode} · {checked.preview.exam.subjectCode} · {checked.preview.exam.year} · {checked.preview.exam.session} · Paper {checked.preview.paper.paperCode} · JSON {checked.preview.schemaVersion}</p>
      {checked.preview.answerKeyUsesQuestionPaper && <p className="mt-2 text-sm">The manifest uses the question paper PDF as the answer-key source.</p>}
      {checked.mismatch && <p className="auth-error mt-3" role="alert">The manifest does not match the selected examination, subject, year or session. Correct the selection or manifest and scan again.</p>}
      <ValidationErrors value={checked.preview.errors} />
      <p className="mt-3 text-sm">{checked.preview.duplicateQuestionNumbers.length} duplicate question numbers and {checked.preview.similarQuestionSuggestions.length} similarity suggestions.</p>
      {!!checked.preview.questions.length && <p className="mt-3 text-sm">Showing {checked.preview.questions.length} of {checked.preview.questionCount} questions in the manifest.</p>}
      <div className="mt-3 grid gap-2">{checked.preview.questions.map(question => <details className="premium-faq" key={question.number}>
        <summary>Question {question.number} · {label(question.state)}</summary>
        <Bilingual text={question.text} />
        <ol className="my-3 space-y-1 text-sm">{question.options.map(option => <li key={option.key}><strong>{option.key}.</strong> <Bilingual text={option.text} /></li>)}</ol>
        <p className="text-sm font-semibold">Official answer: {question.answer ?? "Unavailable"}</p>
      </details>)}</div>
      <button className="premium-button premium-button--blue mt-4" disabled={!!busy || !checked.preview.valid || checked.mismatch} onClick={save} type="button">Save imported drafts</button>
    </section>}
    <section className="study-panel mt-6" aria-labelledby="import-history">
      <h2 id="import-history">Import history</h2>
      {!history && <p className="mt-3 text-sm">Import history is unavailable while loading. <button className="font-semibold text-blue-800 underline" onClick={() => void loadHistory()} type="button">Reload history</button></p>}
      {history?.items.length === 0 && <p className="mt-3 text-sm">No import batches on this page.</p>}
      <ul className="mt-3 divide-y divide-blue-100">{history?.items.map(batch => <li className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm" key={batch.id}>
        <div><strong>{label(batch.status)}</strong><p>{formatDate(batch.createdAt)} · {batch.questionCount} questions · {batch.id.slice(0, 8)}</p></div>
        <div className="flex flex-wrap gap-2">
          <button className="import-secondary" disabled={!!busy} onClick={() => void run("Loading batch…", () => showBatch(batch.id))} type="button">View batch questions</button>
          {batch.status === "FAILED" && <button className="import-secondary" disabled={!!busy} onClick={() => void run("Retrying import…", async () => {
            await api(`${endpoint}/${batch.id}/retry`, { method: "POST" });
            await loadHistory(); await showBatch(batch.id);
          })} type="button">Retry batch</button>}
          {["FAILED", "VALIDATION_FAILED"].includes(batch.status) && <button className="import-secondary" disabled={!!busy} onClick={() => {
            if (window.confirm("Cancel this failed import batch?")) void run("Cancelling batch…", async () => {
              await api(`${endpoint}/${batch.id}/cancel`, { method: "POST" });
              await loadHistory(); await showBatch(batch.id);
            });
          }} type="button">Cancel batch</button>}
        </div>
      </li>)}</ul>
      {(history?.pageCount ?? 0) > 1 && <Pagination page={page} total={history!.pageCount} onChange={setPage} />}
    </section>
    {details && <section className="study-panel mt-6" aria-label="Selected import batch">
      <h2>Batch {details.batch.id.slice(0, 8)} · {label(details.batch.status)}</h2>
      {details.batch.failureCode && <p className="mt-2 text-sm">Failure: {label(details.batch.failureCode)}</p>}
      <ValidationErrors value={details.batch.validationErrors} />
      {details.questions.length === 0 && <p className="mt-3 text-sm">No imported questions on this page.</p>}
      <ol className="mt-3 divide-y divide-blue-100">{details.questions.map(question => <li className="py-3 text-sm" key={question.id}>
        <strong>Question {question.originalQuestionNumber} · {label(question.lifecycle)}</strong>
        {question.versions[0] && <Bilingual text={{ en: question.versions[0].questionText, ml: question.versions[0].questionTextMl }} />}
        {["DRAFT", "VALIDATED"].includes(question.lifecycle) && <button className="import-secondary mt-2" disabled={!!busy} onClick={() => void run("Updating review status…", async () => {
          const action = question.lifecycle === "DRAFT" ? "validate" : "submit-review";
          await api(`${questionEndpoint}/${question.id}/${action}`, { method: "POST" });
          await showBatch(details.batch.id, details.page);
          setMessage(action === "validate" ? "Question validated." : "Question submitted for independent review.");
        })} type="button">{question.lifecycle === "DRAFT" ? "Validate question" : "Submit for independent review"}</button>}
      </li>)}</ol>
      {details.batch.status === "IMPORTED" && details.batch.questionCount > 20 && <Pagination page={details.page} total={Math.ceil(details.batch.questionCount / 20)} onChange={value => void run("Loading batch questions…", () => showBatch(details.batch.id, value))} />}
    </section>}
    {sourceUpload}
  </>;
}

function Bilingual({ text }: { text: Text }) {
  return <>{text.en && <span className="block" lang="en">{text.en}</span>}{text.ml && <span className="block" lang="ml">{text.ml}</span>}</>;
}

function ValidationErrors({ value }: { value: unknown }) {
  if (!Array.isArray(value) || !value.length) return null;
  return <ul className="auth-error mt-3 list-inside list-disc" role="alert">{value.map((item, index) => <li key={index}>{String(item)}</li>)}</ul>;
}

function Pagination({ page, total, onChange }: { page: number; total: number; onChange: (value: number) => void }) {
  return <div className="mt-4 flex flex-wrap items-center gap-3 text-sm">
    <button className="import-secondary" disabled={page === 1} onClick={() => onChange(page - 1)} type="button">Previous</button>
    <span>Page {page} of {total}</span>
    <button className="import-secondary" disabled={page >= total} onClick={() => onChange(page + 1)} type="button">Next</button>
  </div>;
}

function errorMessage(reason: unknown) { return reason instanceof Error ? reason.message : "The import request could not be completed."; }
function label(status: string) { return status.toLowerCase().replaceAll("_", " "); }
