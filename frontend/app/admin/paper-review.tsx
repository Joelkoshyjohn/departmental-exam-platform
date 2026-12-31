"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { api, apiBase, csrfToken } from "../../lib/api";

type Paper = { id: string; paperCode: string; paperYear: number; session: string; examName: string; subjectName: string; total: number; draft: number; validated: number; pending: number; approved: number; published: number; deleted: number; unresolved: number };
type Action = "validate" | "submit" | "approve" | "publish";
type Outcome = { paperId: string; success: number; failed: number; skipped: number; results: { questionId: string; number: string; status: string; reason?: string }[] };
type StreamEvent = { type: "start"; paperId: string; total: number } | { type: "result"; paperId: string; result: Outcome["results"][number]; done: number; total: number } | { type: "complete"; paperId: string; success: number; failed: number; skipped: number; results: Outcome["results"] };
const labels: Record<Action, string> = { validate: "Validate", submit: "Submit for approval", approve: "Approve independently", publish: "Publish approved questions" };

export default function PaperReview({ onChanged }: { onChanged: () => void }) {
  const [papers, setPapers] = useState<Paper[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [outcomes, setOutcomes] = useState<Outcome[]>([]);
  const [action, setAction] = useState<Action | null>(null);
  const [stage, setStage] = useState("");
  const [currentPaper, setCurrentPaper] = useState("");
  const [currentDone, setCurrentDone] = useState(0);
  const [currentTotal, setCurrentTotal] = useState(0);
  const [tier, setTier] = useState("PREMIUM");
  const dialog = useRef<HTMLDialogElement>(null);
  const runRef = useRef(false);
  const load = useCallback(async () => {
    setLoading(true); setError("");
    try {
      const all: Paper[] = [];
      for (let page = 1; ; page++) {
        const data = await api<{ items: Paper[]; total: number }>(`/admin/question-bank/review/papers?page=${page}`);
        all.push(...data.items);
        if (all.length >= data.total || !data.items.length) break;
      }
      setPapers(all);
      setSelected(current => current.filter(id => all.some(paper => paper.id === id)));
    } catch (reason) { setError((reason as Error).message); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { const timer = window.setTimeout(() => void load(), 0); return () => window.clearTimeout(timer); }, [load]);
  const visible = papers.filter(paper => `${paper.examName} ${paper.subjectName} ${paper.paperCode} ${paper.paperYear}`.toLowerCase().includes(search.toLowerCase()) && (
    filter === "all" || (filter === "unresolved" && paper.unresolved > 0) ||
    (filter === "draft" && paper.draft > 0) || (filter === "validated" && paper.validated > 0) ||
    (filter === "pending" && paper.pending > 0) || (filter === "approved" && paper.approved > 0) ||
    (filter === "published" && paper.published > 0)
  ));
  const chosen = papers.filter(paper => selected.includes(paper.id));
  function confirm(next: Action) { setAction(next); dialog.current?.showModal(); }
  async function run() {
    if (!action || runRef.current) return;
    runRef.current = true;
    dialog.current?.close();
    setRunning(true); setError(""); setOutcomes([]); setProgress({ done: 0, total: chosen.length });
    try {
      for (const [index, paper] of chosen.entries()) {
        setCurrentPaper(paper.paperCode); setCurrentDone(0); setCurrentTotal(0);
        setStage(`Starting ${labels[action].toLowerCase()} for ${paper.paperCode}`);
        const controller = new AbortController();
        const timeout = window.setTimeout(() => controller.abort(), 300_000);
        const headers = new Headers({ "Content-Type": "application/json" });
        const csrf = csrfToken(); if (csrf) headers.set("X-CSRF-Token", csrf);
        let response: Response;
        try {
          response = await fetch(`${apiBase}/admin/question-bank/papers/${paper.id}/review-action-stream`, {
            method: "POST", headers, credentials: "include", cache: "no-store", signal: controller.signal,
            body: JSON.stringify({ action, ...(action === "publish" ? { accessTier: tier } : {}) }),
          });
        } catch (reason) {
          window.clearTimeout(timeout);
          if (controller.signal.aborted) throw new Error(`Timed out processing ${paper.paperCode}. Refresh statuses before retrying.`);
          throw reason;
        }
        if (!response.ok) {
          const payload = await response.json().catch(() => ({})) as { message?: string | string[] };
          window.clearTimeout(timeout);
          throw new Error(Array.isArray(payload.message) ? payload.message[0] : payload.message || "The request was rejected.");
        }
        const reader = response.body?.getReader(); if (!reader) { window.clearTimeout(timeout); throw new Error("The server did not return progress."); }
        const decoder = new TextDecoder(); let buffer = ""; let completed = false;
        const consume = (text: string) => {
          buffer += text;
          const lines = buffer.split("\n"); buffer = lines.pop() ?? "";
          for (const line of lines) {
            if (!line) continue;
            const event = JSON.parse(line) as StreamEvent;
            if (event.type === "start") { setCurrentTotal(event.total); setStage(`Processing ${paper.paperCode} — ${event.total} questions`); }
            if (event.type === "result") {
              setCurrentDone(event.done); setCurrentTotal(event.total);
              setStage(`Processing ${paper.paperCode} — question ${event.result.number} (${event.done} of ${event.total})`);
              setOutcomes(current => {
                const existing = current.find(item => item.paperId === event.paperId);
                const result = event.result;
                const next = existing ? { ...existing, results: [...existing.results.filter(item => item.questionId !== result.questionId), result] } : { paperId: event.paperId, success: 0, failed: 0, skipped: 0, results: [result] };
                return existing ? current.map(item => item.paperId === event.paperId ? next : item) : [...current, next];
              });
            }
            if (event.type === "complete") {
              completed = true;
              setOutcomes(current => {
                const outcome = { paperId: event.paperId, success: event.success, failed: event.failed, skipped: event.skipped, results: event.results };
                return current.some(item => item.paperId === event.paperId) ? current.map(item => item.paperId === event.paperId ? outcome : item) : [...current, outcome];
              });
              setCurrentDone(event.results.length); setCurrentTotal(event.results.length);
            }
          }
        };
        try {
          while (true) {
            const { done, value } = await reader.read(); if (done) break; consume(decoder.decode(value, { stream: true }));
          }
        } catch (reason) {
          if (controller.signal.aborted) throw new Error(`Timed out processing ${paper.paperCode}. Refresh statuses before retrying.`);
          throw reason;
        } finally {
          window.clearTimeout(timeout);
        }
        consume(decoder.decode() + "\n");
        if (!completed) throw new Error(`The server did not confirm completion of ${paper.paperCode}. Refresh its status before retrying.`);
        setProgress({ done: index + 1, total: chosen.length });
      }
      await load(); onChanged();
    } catch (reason) {
      await load();
      const message = (reason as Error).message;
      setError(`${message} Processing stopped. Refresh paper statuses before retrying; completed changes are saved.`);
    } finally { setRunning(false); runRef.current = false; setStage(""); setCurrentPaper(""); }
  }
  const totals = outcomes.reduce((sum, item) => ({ success: sum.success + item.success, failed: sum.failed + item.failed, skipped: sum.skipped + item.skipped }), { success: 0, failed: 0, skipped: 0 });
  return <section className="paper-review study-panel mt-6 mb-6" aria-labelledby="paper-review-title" aria-busy={running}>
    <div className="paper-review-heading"><div><h2 id="paper-review-title">Manage papers together</h2><p className="mt-1 text-sm text-slate-600">Select papers, check their sources, then move each ready question to the next stage.</p></div><button className="import-secondary" disabled={running || loading} onClick={() => void load()}>Refresh papers</button></div>
    <ol className="review-steps" aria-label="Publication workflow">{["Select papers", "Validate", "Submit", "Independent approval", "Publish"].map((step, index) => <li key={step}><span aria-hidden="true">{index + 1}</span>{step}</li>)}</ol>
    <div className="paper-review-filters"><label className="auth-label">Find a paper<input type="search" placeholder="Examination, subject, code or year" value={search} disabled={running} onChange={event => setSearch(event.target.value)} /></label><label className="auth-label">Show papers with<select value={filter} disabled={running} onChange={event => setFilter(event.target.value)}><option value="all">Any status</option><option value="unresolved">Unresolved questions</option><option value="draft">Draft questions</option><option value="validated">Validated questions</option><option value="pending">Awaiting approval</option><option value="approved">Approved questions</option><option value="published">Published questions</option></select></label></div>
    {error && <p className="auth-error mt-3" role="alert">{error}</p>}
    {loading && <p className="mt-4" role="status">Loading paper statuses…</p>}
    {!loading && !visible.length && <p className="mt-4 text-sm text-slate-600">No papers match. Import a paper or change your search.</p>}
    {!!visible.length && <>
      <label className="paper-selection"><input type="checkbox" disabled={running || loading} checked={visible.every(paper => selected.includes(paper.id))} onChange={event => setSelected(event.target.checked ? [...new Set([...selected, ...visible.map(paper => paper.id)])] : selected.filter(id => !visible.some(paper => paper.id === id)))} /> Select all papers{search || filter !== "all" ? " matching these filters" : ""}<span>{selected.length} selected</span></label>
      <p className="mb-2 text-xs text-slate-500 md:hidden">Scroll the table sideways for approval and publication status.</p><div className="paper-table-scroll" tabIndex={0} role="region" aria-label="Paper status table"><table className="paper-table"><thead><tr><th scope="col">Paper</th>{["Total", "Validated", "Deleted", "Unresolved", "Approval status", "Publication"].map(title => <th scope="col" key={title}>{title}</th>)}</tr></thead><tbody>{visible.map(paper => <tr key={paper.id} data-selected={selected.includes(paper.id)}><th scope="row"><label><input type="checkbox" aria-label={`Select ${paper.paperCode} ${paper.paperYear}`} disabled={running || loading} checked={selected.includes(paper.id)} onChange={event => setSelected(event.target.checked ? [...selected, paper.id] : selected.filter(id => id !== paper.id))} /><span>{paper.paperCode} <span className="font-normal">{paper.paperYear}</span><small>{paper.examName} · {paper.subjectName} · {paper.session}</small></span></label></th><td>{paper.total}<small>{paper.draft} drafts</small></td><td>{paper.validated}<small>Ready to submit</small></td><td>{paper.deleted}</td><td><span className={paper.unresolved ? "review-status review-status--warning" : ""}>{paper.unresolved}</span></td><td><strong>{paper.approved} approved</strong><small>{paper.pending} awaiting approval</small></td><td><progress aria-label={`Publication of ${paper.paperCode}`} value={paper.published} max={Math.max(paper.total, 1)} /><small>{paper.published} / {paper.total} published</small></td></tr>)}</tbody></table></div>
    </>}
    <div className="paper-actions">{(Object.keys(labels) as Action[]).map(next => {
      const disabled = !selected.length || running || loading;
      const reason = loading ? "Paper statuses are loading." : running ? "A bulk operation is still running." : !selected.length ? "Select at least one paper first." : next === "validate" ? "Only DRAFT questions are validated." : next === "submit" ? "Only VALIDATED questions are submitted." : next === "approve" ? "Only PENDING_REVIEW questions can be independently approved by a different administrator." : "Only APPROVED questions can be published.";
      return <button title={reason} aria-describedby="paper-action-help" className={next === "publish" ? "premium-button premium-button--blue" : "import-secondary"} disabled={disabled} key={next} onClick={() => confirm(next)}>{labels[next]}</button>;
    })}</div>
    <p id="paper-action-help" className="mt-3 text-sm text-slate-600">Disabled buttons need a selection, finished loading, or a completed bulk operation. Validate handles DRAFT questions, submit handles VALIDATED, independent approval handles PENDING_REVIEW by a different administrator, and publish handles APPROVED questions. Other questions are skipped.</p>
    <p className="mt-3 text-sm text-slate-600">Unresolved questions are excluded. Official deletions and scoring rules are preserved. Approval requires a different administrator from the content preparer.</p>
    {progress.total > 0 && <div className="review-feedback" role="status"><strong>{running ? "Processing" : error ? "Stopped" : "Finished"}: {progress.done} of {progress.total} papers</strong><progress aria-label="Bulk operation progress" value={progress.done} max={progress.total} /><p>{running && stage}</p>{running && currentPaper && <p>{currentPaper}: {currentTotal ? `${currentDone} of ${currentTotal} questions` : "Checking eligible questions…"}</p>}<p>{totals.success} succeeded · {totals.failed} failed · {totals.skipped} skipped</p>{error && <p>Refresh statuses, review the per-paper results, then retry only the papers that need it.</p>}</div>}
    {outcomes.map(outcome => <details className="review-outcome" key={outcome.paperId}><summary>{papers.find(paper => paper.id === outcome.paperId)?.paperCode ?? outcome.paperId} — {outcome.success} succeeded, {outcome.failed} failed, {outcome.skipped} skipped</summary><ul>{outcome.results.map(result => <li key={result.questionId}>Question {result.number}: {result.status}{result.reason ? ` — ${result.reason}` : ""}</li>)}</ul></details>)}
    <dialog aria-labelledby="paper-action-title" className="review-dialog" ref={dialog} onClose={() => setAction(null)}><h2 id="paper-action-title">{action ? labels[action] : "Confirm action"}</h2><p className="mt-3">Apply this action to {chosen.length} selected papers ({chosen.reduce((sum, paper) => sum + paper.total, 0)} questions)? Only questions at the required stage will be processed. Other questions will be skipped.</p>{action === "approve" && <p className="mt-3">Confirm you have checked the source, answer key and bilingual content. Your approval is recorded in the audit history.</p>}{action === "publish" && <label className="auth-label mt-4">Publication access<select className="mt-2 block w-full rounded-lg border p-3" value={tier} onChange={event => setTier(event.target.value)}><option value="PREMIUM">Premium</option><option value="FREE_SAMPLE">Free sample</option></select><span className="mt-2 block text-sm font-normal">Approved questions become available to eligible students. Unapproved questions stay private. Published versions cannot be edited.</span></label>}<div className="paper-actions"><button className="import-secondary" onClick={() => dialog.current?.close()}>Cancel</button><button className="premium-button premium-button--blue" onClick={() => void run()}>Confirm {action === "publish" ? "publication" : action}</button></div></dialog>
  </section>;
}
