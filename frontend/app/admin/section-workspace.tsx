"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import type { ButtonHTMLAttributes, ReactNode } from "react";
import SubscriptionAdmin from "./subscriptions-admin";
import ImportWorkspace from "./import-workspace";
import PaperReview from "./paper-review";

type PageData = { items: Record<string, unknown>[]; total: number; page: number; pageSize: number };
const apiDefault = process.env.NEXT_PUBLIC_AUTH_API_URL ?? process.env.AUTH_API_URL ?? "http://localhost:4000";
const money = (paise: number) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format(paise / 100);

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body && !(init.body instanceof FormData) && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  if (init.method && !["GET", "HEAD"].includes(init.method.toUpperCase())) {
    const token = document.cookie.match(/(?:^|;\s*)(?:__Host-dep_csrf|dep_csrf)=([^;]+)/)?.[1];
    if (token) headers.set("X-CSRF-Token", decodeURIComponent(token));
  }
  const response = await fetch(`${apiDefault}${path}`, { ...init, headers, credentials: "include", cache: "no-store" });
  if (!response.ok) {
    const body = await response.json().catch(() => ({})) as { message?: string | string[] };
    throw new Error((Array.isArray(body.message) ? body.message.join(" ") : body.message) ?? `Request failed (${response.status}).`);
  }
  return response.status === 204 ? undefined as T : response.json() as Promise<T>;
}

function Panel({ title, children }: { title: string; children: ReactNode }) { return <section className="study-panel mt-6"><h2 className="text-lg font-semibold">{title}</h2>{children}</section>; }
function Notice({ value }: { value: string }) { return value ? <p role="status" className="mt-4 rounded-lg bg-blue-50 p-3 text-sm text-blue-900">{value}</p> : null; }
function ErrorNotice({ value }: { value: string }) { return value ? <p role="alert" className="mt-4 rounded-lg bg-rose-50 p-3 text-sm text-rose-900">{value}</p> : null; }
function Button({ children, ...props }: ButtonHTMLAttributes<HTMLButtonElement>) { return <button {...props} className={`rounded-md bg-blue-800 px-3 py-2 text-sm font-medium text-white disabled:opacity-50 ${props.className ?? ""}`}>{children}</button>; }
function Input(props: React.InputHTMLAttributes<HTMLInputElement>) { return <input {...props} className={`w-full rounded-md border border-slate-300 px-3 py-2 text-sm ${props.className ?? ""}`} />; }

export default function AdminSectionWorkspace({ section }: { section: string }) {
  if (section === "customers") return <Customers />;
  if (section === "exams") return <Examinations />;
  if (section === "question-bank") return <QuestionBank />;
  if (section === "imports") return <ImportWorkspace sourceUpload={<SourceUpload />} />;
  if (section === "review") return <Review />;
  if (section === "reports") return <Reports />;
  if (section === "subscriptions") return <Plans />;
  if (section === "payments") return <SubscriptionAdmin api={apiDefault} />;
  if (section === "refunds") return <Refunds />;
  if (section === "analytics") return <Analytics />;
  if (section === "audit-logs") return <AuditLogs />;
  if (section === "settings") return <Settings />;
  return <p role="alert" className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-amber-900">This administrator section is unavailable.</p>;
}

function Customers() {
  const [search, setSearch] = useState(""); const [verification,setVerification]=useState("");const [data, setData] = useState<PageData | null>(null); const [selected, setSelected] = useState<Record<string, unknown> | null>(null); const [error, setError] = useState("");const [role,setRole]=useState("");
  useEffect(()=>{const timer=window.setTimeout(()=>{void request<{user:{role:string}}>("/admin/profile").then(x=>setRole(x.user.role)).catch(()=>{})},0);return()=>window.clearTimeout(timer)},[]);
  const load = useCallback(async () => { try { setData(await request<PageData>(`/admin/customers?page=1&pageSize=25&search=${encodeURIComponent(search)}${verification?`&verification=${verification}`:""}`)); setError(""); } catch (e) { setError((e as Error).message); } }, [search,verification]);
  useEffect(() => { const timer = window.setTimeout(() => void load(), 0); return () => window.clearTimeout(timer); }, [load]);
  async function openCustomer(id: string) { try { setSelected(await request(`/admin/customers/${id}`)); } catch (e) { setError((e as Error).message); } }
  async function override(event:FormEvent<HTMLFormElement>){event.preventDefault();const form=event.currentTarget;const f=new FormData(form);try{await request("/admin/subscriptions/entitlements/overrides",{method:"POST",body:JSON.stringify({customerId:selected?.id,...(f.get("kind")==="exam"?{examId:f.get("target")}:{categoryId:f.get("target")}),durationDays:Number(f.get("durationDays")),reason:f.get("reason")})});setError("");await openCustomer(String(selected?.id))}catch(e){setError((e as Error).message)}}
  return <><Header title="Customer management" subtitle="Search, verification status, subscriptions, trial, activity and payment history. Sensitive credentials are excluded."/><ErrorNotice value={error}/><Panel title="Search customers"><div className="grid gap-3 sm:grid-cols-2"><Input aria-label="Search customers" placeholder="Name or email" value={search} onChange={e => setSearch(e.target.value)}/><select aria-label="Email verification filter" className="rounded-md border border-slate-300 px-3 py-2 text-sm" value={verification} onChange={e=>setVerification(e.target.value)}><option value="">All verification states</option><option value="verified">Verified email</option><option value="unverified">Unverified email</option></select></div><div className="mt-4 overflow-x-auto"><table className="w-full min-w-[680px] text-left text-sm"><thead><tr>{["Customer","Email","Email verified","Mobile verified","Joined","Activity"].map(x=><th key={x} className="border-b p-2">{x}</th>)}</tr></thead><tbody>{data?.items.map(row=><tr key={String(row.id)} className="border-b"><td className="p-2"><button className="font-medium text-blue-800 underline" onClick={()=>void openCustomer(String(row.id))}>{String(row.name)}</button></td><td className="p-2">{String(row.email)}</td><td className="p-2">{row.emailVerifiedAt ? "Verified" : "Unverified"}</td><td className="p-2">{row.mobileVerified ? "Verified" : "Unverified"}</td><td className="p-2">{new Date(String(row.createdAt)).toLocaleDateString()}</td><td className="p-2">{String((row._count as Record<string, unknown>)?.examAttempts ?? 0)} attempts</td></tr>)}</tbody></table><p className="mt-3 text-sm text-slate-500">{data?.total ?? 0} customers</p></div></Panel>{selected&&<><Panel title={`Account details: ${String(selected.name)}`}><div className="grid gap-3 text-sm sm:grid-cols-2"><p>Email: {String(selected.email)} ({selected.emailVerifiedAt?"verified":"unverified"})</p><p>Mobile: {selected.mobileVerified?"verified":"unverified"}</p><p>Subscription records: {Array.isArray(selected.subscriptions)?selected.subscriptions.length:0}</p><p>Examination attempts: {String((selected._count as Record<string,unknown>)?.examAttempts??0)}</p><p>Question reports: {String((selected._count as Record<string,unknown>)?.questionReports??0)}</p><p>Trial: {selected.subscriptionTrial?"recorded":"none"}</p></div><h3 className="mt-5 font-medium">Entitlement history</h3><EntityTable rows={Array.isArray(selected.entitlements)?selected.entitlements as Record<string,unknown>[]:[]} columns={["source","status","exam","category","startsAt","endsAt"]}/><details className="mt-4"><summary className="cursor-pointer text-sm font-medium">Subscription, payment and examination history</summary><pre className="mt-2 max-h-72 overflow-auto rounded bg-slate-50 p-3 text-xs">{JSON.stringify({ subscriptions: selected.subscriptions, subscriptionTrial: selected.subscriptionTrial, examAttempts: selected.examAttempts },null,2)}</pre></details></Panel>{role==="SUPER_ADMIN"&&<Panel title="Super-admin entitlement override"><p className="mb-3 text-sm text-slate-600">This audited access override is limited by the backend to SUPER_ADMIN and requires a reason.</p><form onSubmit={override} className="grid gap-3 sm:grid-cols-2"><select name="kind" className="rounded-md border px-3 py-2 text-sm"><option value="category">Examination category ID</option><option value="exam">Examination ID</option></select><Input name="target" required placeholder="Exam or category UUID"/><Input name="durationDays" required min="1" max="3650" type="number" placeholder="Duration in days"/><Input name="reason" required minLength={5} maxLength={1000} placeholder="Reason for override"/><Button>Create audited override</Button></form></Panel>}</>}</>;
}

function Examinations() {
  const [categories,setCategories]=useState<Record<string,unknown>[]>([]); const [exams,setExams]=useState<Record<string,unknown>[]>([]); const [error,setError]=useState(""); const [message,setMessage]=useState(""); const [selectedExam,setSelectedExam]=useState<Record<string,unknown>|null>(null); const [subjects,setSubjects]=useState<Record<string,unknown>[]>([]); const [selectedSubject,setSelectedSubject]=useState<Record<string,unknown>|null>(null); const [topics,setTopics]=useState<Record<string,unknown>[]>([]); const [papers,setPapers]=useState<Record<string,unknown>[]>([]);
  const load=useCallback(async()=>{try{const c=await request<PageData>("/admin/question-bank/categories?page=1&pageSize=100");const e=await request<PageData>("/admin/question-bank/exams?page=1&pageSize=100");setCategories(c.items);setExams(e.items);setError("")}catch(e){setError((e as Error).message)}},[]); useEffect(()=>{const timer=window.setTimeout(()=>void load(),0);return()=>window.clearTimeout(timer)},[load]);
  async function create(event:FormEvent<HTMLFormElement>){event.preventDefault();const form=event.currentTarget;const f=new FormData(form);try{await request("/admin/question-bank/exams",{method:"POST",body:JSON.stringify({categoryId:f.get("categoryId"),code:f.get("code"),name:f.get("name")})});setMessage("Examination created.");form.reset();await load()}catch(e){setError((e as Error).message)}}
  async function createCategory(event:FormEvent<HTMLFormElement>){event.preventDefault();const form=event.currentTarget;const f=new FormData(form);try{await request("/admin/question-bank/categories",{method:"POST",body:JSON.stringify({code:f.get("code"),name:f.get("name")})});setMessage("Category created.");form.reset();await load()}catch(e){setError((e as Error).message)}}
  async function editCategory(category:Record<string,unknown>){const name=prompt("Category name",String(category.name));if(!name)return;const code=prompt("Category code",String(category.code));if(!code)return;try{await request(`/admin/question-bank/categories/${category.id}`,{method:"PATCH",body:JSON.stringify({name,code})});setMessage("Category updated.");await load()}catch(e){setError((e as Error).message)}}
  async function editName(path:string,current:string,label:string){const name=prompt(`Update ${label} name`,current);if(!name)return;try{await request(path,{method:"PATCH",body:JSON.stringify({name})});setMessage(`${label} updated.`);await load()}catch(e){setError((e as Error).message)}}
  async function editPaper(paper:Record<string,unknown>){const paperCode=prompt("Paper code",String(paper.paperCode));if(!paperCode)return;const session=prompt("Session",String(paper.session));if(!session)return;const year=prompt("Paper year",String(paper.paperYear));if(!year)return;try{await request(`/admin/question-bank/papers/${paper.id}`,{method:"PATCH",body:JSON.stringify({paperCode,session,paperYear:Number(year)})});setMessage("Paper metadata updated.");if(selectedSubject)await manageSubject(selectedSubject)}catch(e){setError((e as Error).message)}}
  async function manageExam(exam:Record<string,unknown>){setSelectedExam(exam);setSelectedSubject(null);try{setSubjects((await request<PageData>(`/admin/question-bank/exams/${exam.id}/subjects?page=1&pageSize=100`)).items)}catch(e){setError((e as Error).message)}}
  async function manageSubject(subject:Record<string,unknown>){setSelectedSubject(subject);try{const [t,p]=await Promise.all([request<PageData>(`/admin/question-bank/subjects/${subject.id}/topics?page=1&pageSize=100`),request<PageData>(`/admin/question-bank/subjects/${subject.id}/papers?page=1&pageSize=100`)]);setTopics(t.items);setPapers(p.items)}catch(e){setError((e as Error).message)}}
  async function createSubject(event:FormEvent<HTMLFormElement>){event.preventDefault();if(!selectedExam)return;const form=event.currentTarget;const f=new FormData(form);try{await request(`/admin/question-bank/exams/${selectedExam.id}/subjects`,{method:"POST",body:JSON.stringify({code:f.get("code"),name:f.get("name")})});form.reset();await manageExam(selectedExam)}catch(e){setError((e as Error).message)}}
  async function createTopic(event:FormEvent<HTMLFormElement>){event.preventDefault();if(!selectedSubject)return;const form=event.currentTarget;const f=new FormData(form);try{await request(`/admin/question-bank/subjects/${selectedSubject.id}/topics`,{method:"POST",body:JSON.stringify({code:f.get("code"),name:f.get("name")})});form.reset();await manageSubject(selectedSubject)}catch(e){setError((e as Error).message)}}
  async function createPaper(event:FormEvent<HTMLFormElement>){event.preventDefault();if(!selectedSubject)return;const form=event.currentTarget;const f=new FormData(form);try{await request(`/admin/question-bank/subjects/${selectedSubject.id}/papers`,{method:"POST",body:JSON.stringify({paperYear:Number(f.get("paperYear")),session:f.get("session"),paperCode:f.get("paperCode"),bookletCode:f.get("bookletCode"),answerKeyType:f.get("answerKeyType"), sourceDocumentId:f.get("sourceDocumentId") || undefined, answerKeyDocumentId:f.get("answerKeyDocumentId") || undefined, officialAnswerKeyRef:f.get("officialAnswerKeyRef") || undefined,additionalBookletCodes:String(f.get("additionalBookletCodes")??"").split(",").map(x=>x.trim()).filter(Boolean),scoringPolicy:{correctMarks:Number(f.get("correctMarks")),incorrectMarks:Number(f.get("incorrectMarks")),unansweredMarks:Number(f.get("unansweredMarks"))}})});form.reset();await manageSubject(selectedSubject)}catch(e){setError((e as Error).message)}}
  async function archive(path:string,label:string){if(!confirm(`Archive this ${label}? Historical records will remain.`))return;try{await request(path,{method:"POST",body:"{}"});setMessage(`${label} archived.`);await load()}catch(e){setError((e as Error).message)}}
  async function paperAction(paper:Record<string,unknown>,action:"publish"|"withdraw"){try{await request(`/admin/question-bank/papers/${paper.id}/${action}`,{method:"POST",body:JSON.stringify(action==="publish"?{accessTier:"FREE_SAMPLE"}:{reason:prompt("Withdrawal reason")??"Administrator withdrawal"})});setMessage(`Paper ${action} request completed.`);if(selectedSubject)await manageSubject(selectedSubject)}catch(e){setError((e as Error).message)}}
  return <><Header title="Examination management" subtitle="Configure categories, exams, subjects, topics, papers, sessions, scoring policies and booklet codes."/><ErrorNotice value={error}/><Notice value={message}/><Panel title="Examination categories"><form onSubmit={createCategory} className="grid gap-2 sm:grid-cols-3"><Input name="code" required placeholder="Category code"/><Input name="name" required placeholder="Category name"/><Button>Create category</Button></form><div className="mt-4 flex flex-wrap gap-2">{categories.map(c=><span key={String(c.id)} className="flex items-center gap-2 rounded border p-2 text-sm">{String(c.name)} · {String(c.code)}<button className="rounded border px-2 py-1 text-xs" onClick={()=>void editCategory(c)}>Edit</button><button className="rounded border px-2 py-1 text-xs" onClick={()=>void archive(`/admin/question-bank/categories/${c.id}/archive`,"category")}>Archive</button></span>)}</div></Panel><Panel title="Create examination"><form onSubmit={create} className="grid gap-3 sm:grid-cols-3"><select name="categoryId" aria-label="Category" required className="rounded-md border border-slate-300 px-3 py-2 text-sm">{categories.map(c=><option key={String(c.id)} value={String(c.id)}>{String(c.name)}</option>)}</select><Input name="code" required placeholder="Unique code"/><Input name="name" required placeholder="Examination name"/><div className="sm:col-span-3"><Button>Create examination</Button></div></form></Panel><Panel title="Configured examinations"><div className="space-y-2">{exams.map(exam=><article key={String(exam.id)} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3"><div><p className="font-medium">{String(exam.name)} <span className="font-normal text-slate-500">({String(exam.code)})</span></p><p className="text-xs text-slate-500">{String((exam.category as Record<string,unknown>|undefined)?.name??"")}</p></div><span className="flex gap-2"><Button onClick={()=>void manageExam(exam)}>Manage subjects</Button><button className="rounded border px-2 py-1 text-xs" onClick={()=>void editName(`/admin/question-bank/exams/${exam.id}`,String(exam.name),"examination")}>Edit</button><button onClick={()=>void archive(`/admin/question-bank/exams/${exam.id}/archive`,"examination")} className="rounded border px-3 py-2 text-sm">Archive</button></span></article>)}</div><p className="mt-3 text-sm text-slate-500">{categories.length} configured categories · {exams.length} examinations</p></Panel>{selectedExam&&<Panel title={`Subjects in ${String(selectedExam.name)}`}><form onSubmit={createSubject} className="mb-4 grid gap-2 sm:grid-cols-3"><Input name="code" required placeholder="Subject code"/><Input name="name" required placeholder="Subject name"/><Button>Create subject</Button></form><div className="space-y-2">{subjects.map(subject=><div key={String(subject.id)} className={`flex items-center justify-between rounded border p-3 text-sm ${selectedSubject?.id===subject.id?"border-blue-700 bg-blue-50":""}`}><button onClick={()=>void manageSubject(subject)}>{String(subject.name)} · {String(subject.code)}</button><span><button className="rounded border px-2 py-1 text-xs" onClick={()=>void editName(`/admin/question-bank/subjects/${subject.id}`,String(subject.name),"subject")}>Edit</button><button className="ml-2 rounded border px-2 py-1 text-xs" onClick={()=>void archive(`/admin/question-bank/subjects/${subject.id}/archive`,"subject")}>Archive</button></span></div>)}</div></Panel>}{selectedSubject&&<Panel title={`Topics and papers in ${String(selectedSubject.name)}`}><h3 className="font-medium">Topics</h3><form onSubmit={createTopic} className="my-3 grid gap-2 sm:grid-cols-3"><Input name="code" required placeholder="Topic code"/><Input name="name" required placeholder="Topic name"/><Button>Create topic</Button></form><div className="space-y-2">{topics.map(topic=><div key={String(topic.id)} className="flex items-center justify-between rounded border p-2 text-sm"><span>{String(topic.name)} · {String(topic.code)}</span><span><button className="rounded border px-2 py-1 text-xs" onClick={()=>void editName(`/admin/question-bank/topics/${topic.id}`,String(topic.name),"topic")}>Edit</button><button className="ml-2 rounded border px-2 py-1 text-xs" onClick={()=>void archive(`/admin/question-bank/topics/${topic.id}/archive`,"topic")}>Archive</button></span></div>)}</div><h3 className="mt-6 font-medium">Papers</h3><EntityTable rows={papers} columns={["paperYear","session","paperCode","bookletCode","scoringPolicy","_count"]}/><div className="mt-3 space-y-2">{papers.map(paper=><div key={String(paper.id)} className="flex flex-wrap items-center justify-between gap-2 rounded border p-2 text-sm"><span>{String(paper.paperYear)} · {String(paper.session)} · {String(paper.paperCode)} · {String(paper.bookletCode)}</span><span className="flex gap-2"><button className="rounded border px-2 py-1 text-xs" onClick={()=>void fetch(`${apiDefault}/admin/question-bank/papers/${paper.id}/preview?accessTier=FREE_SAMPLE`,{credentials:"include",cache:"no-store"}).then(async response=>{const result=await response.json();setMessage(JSON.stringify(result).slice(0,500))}).catch(e=>setError((e as Error).message))}>Customer preview</button><Button className="bg-emerald-700" onClick={()=>void paperAction(paper,"publish")}>Publish paper</Button><button className="rounded border px-2 py-1 text-xs" onClick={()=>void paperAction(paper,"withdraw")}>Withdraw</button><button className="rounded border px-2 py-1 text-xs" onClick={()=>void editPaper(paper)}>Edit paper</button><button className="rounded border px-2 py-1 text-xs" onClick={()=>void archive(`/admin/question-bank/papers/${paper.id}/archive`,"paper")}>Archive</button></span></div>)}</div><form onSubmit={createPaper} className="mt-4 grid gap-2 sm:grid-cols-3"><Input name="paperYear" type="number" min="1900" max="2200" required placeholder="Year"/><Input name="session" required placeholder="Session"/><Input name="paperCode" required placeholder="Paper code"/><Input name="bookletCode" required placeholder="Primary booklet code"/><Input name="additionalBookletCodes" placeholder="Other booklet codes, comma separated"/><label className="text-sm font-semibold">Answer-key type<select className="block w-full rounded-md border p-2" name="answerKeyType"><option value="NONE">No answer key</option><option value="PROVISIONAL">Provisional</option><option value="FINAL">Final</option></select></label><Input aria-label="Question paper document ID" name="sourceDocumentId" placeholder="Question paper document ID"/><Input aria-label="Answer key document ID" name="answerKeyDocumentId" placeholder="Answer key document ID"/><Input aria-label="Official answer-key reference" name="officialAnswerKeyRef" placeholder="Official answer-key reference"/><Input name="correctMarks" type="number" step="0.01" required placeholder="Correct score"/><Input name="incorrectMarks" type="number" step="0.01" required placeholder="Incorrect score"/><Input name="unansweredMarks" type="number" step="0.01" required placeholder="Unanswered score"/><Button>Create paper and scoring policy</Button></form></Panel>}</>;
}

function QuestionBank(){
 const [search,setSearch]=useState("");const [rows,setRows]=useState<Record<string,unknown>[]>([]);const [papers,setPapers]=useState<Record<string,unknown>[]>([]);const [error,setError]=useState("");const [message,setMessage]=useState("");const [history,setHistory]=useState<Record<string,unknown>[]|null>(null);
 const load=useCallback(async()=>{try{const [q,p]=await Promise.all([request<PageData>(`/admin/question-bank/questions?page=1&pageSize=50&search=${encodeURIComponent(search)}`),request<PageData>("/admin/question-bank/exams?page=1&pageSize=100")]);setRows(q.items);const all:Record<string,unknown>[]=[];for(const exam of p.items){const subjects=await request<PageData>(`/admin/question-bank/exams/${exam.id}/subjects?page=1&pageSize=100`);for(const s of subjects.items){const ps=await request<PageData>(`/admin/question-bank/subjects/${s.id}/papers?page=1&pageSize=100`);all.push(...ps.items.map(paper=>({...paper,subjectName:s.name,examName:exam.name})))}}setPapers(all);setError("")}catch(e){setError((e as Error).message)}},[search]);useEffect(()=>{const timer=window.setTimeout(()=>void load(),0);return()=>window.clearTimeout(timer)},[load]);
 async function create(event:FormEvent<HTMLFormElement>){event.preventDefault();const form=event.currentTarget;const f=new FormData(form);try{const options=["A","B","C","D"].map((key,i)=>({key,originalOrder:i+1,text:String(f.get(`option${key}`)),textMl:String(f.get(`optionMl${key}`)||"")||undefined}));const mappingsText=String(f.get("bookletMappings")||"").trim();await request(`/admin/question-bank/papers/${String(f.get("paperId"))}/questions`,{method:"POST",body:JSON.stringify({originalQuestionNumber:f.get("number"),questionText:f.get("question"),questionTextMl:String(f.get("questionMl")||"")||undefined,explanation:String(f.get("explanation")||"")||undefined,explanationMl:String(f.get("explanationMl")||"")||undefined,originalLanguage:f.get("language"),correctOptionKey:f.get("correct"),sourceDocumentId:String(f.get("sourceDocumentId")||"")||undefined,sourcePage:Number(f.get("sourcePage"))||undefined,officialAnswerKeyPage:Number(f.get("answerKeyPage"))||undefined,officialAnswerKeyRef:String(f.get("answerKeyRef")||"")||undefined,topicIds:String(f.get("topicIds")||"").split(",").map(v=>v.trim()).filter(Boolean),bookletMappings:mappingsText?JSON.parse(mappingsText):undefined,options})});setMessage("Draft question saved.");form.reset();await load()}catch(e){setError((e as Error).message)}}
 async function action(id:string,action:string,body:unknown={}){try{await request(`/admin/question-bank/questions/${id}/${action}`,{method:"POST",body:JSON.stringify(body)});setMessage(`Question ${action} completed.`);await load()}catch(e){setError((e as Error).message)}}
 async function editDraft(row:Record<string,unknown>){const version=(Array.isArray(row.versions)?row.versions[0]:null) as Record<string,unknown>|null;const text=prompt("Edit this draft question text",String(version?.questionText??""));if(!text)return;try{await request(`/admin/question-bank/questions/${row.id}/draft`,{method:"PATCH",body:JSON.stringify({questionText:text})});setMessage("Draft question updated. Published versions cannot be edited directly.");await load()}catch(e){setError((e as Error).message)}}
 async function viewHistory(id:string){try{setHistory(await request<Record<string,unknown>[]>(`/admin/question-bank/questions/${id}/versions`))}catch(e){setError((e as Error).message)}}
 async function correction(id:string){const reason=prompt("Correction reason");if(!reason)return;const evidence=prompt("Supporting source evidence reference");if(!evidence)return;try{await request(`/admin/question-bank/questions/${id}/corrections`,{method:"POST",body:JSON.stringify({reason,evidence})});setMessage("Correction draft created as a new immutable version; it must be independently reviewed.");await load()}catch(e){setError((e as Error).message)}}
 return <><Header title="Question bank" subtitle="Search, preview and manage draft versions. Published content is corrected through a new version."/><ErrorNotice value={error}/><Notice value={message}/><Panel title="Search question versions"><Input aria-label="Search questions" placeholder="Question text or number" value={search} onChange={e=>setSearch(e.target.value)}/><div className="mt-3 space-y-2">{rows.map(row=><article key={String(row.id)} className="rounded-lg border p-3"><div className="flex flex-wrap items-start justify-between gap-2"><div><p className="font-medium">Question {String(row.originalQuestionNumber)} · {String(row.lifecycle)}</p><p className="mt-1 text-xs text-slate-500">{String((row.paper as Record<string,unknown>|undefined)?.paperCode??"")} · {String(row.sourceDisposition)}</p></div><div className="flex flex-wrap gap-2"><button className="rounded border px-2 py-1 text-xs" onClick={()=>void viewHistory(String(row.id))}>Version history</button>{row.lifecycle==="DRAFT"&&<><Button className="bg-slate-700" onClick={()=>void editDraft(row)}>Edit draft text</Button><Button onClick={()=>void action(String(row.id),"validate")}>Validate draft</Button></>}{row.lifecycle==="VALIDATED"&&<Button onClick={()=>void action(String(row.id),"submit-review")}>Submit for review</Button>}{row.lifecycle==="PUBLISHED"&&<button className="rounded border px-2 py-1 text-xs" onClick={()=>void correction(String(row.id))}>Create correction draft</button>}{row.lifecycle==="APPROVED"&&<Button onClick={()=>void action(String(row.id),"publish",{accessTier:prompt("Access tier: FREE_SAMPLE or PREMIUM","FREE_SAMPLE")??"FREE_SAMPLE"})}>Publish</Button>}<button className="rounded border px-2 py-1 text-xs" onClick={()=>void action(String(row.id),"archive")}>Archive</button></div></div></article>)}</div></Panel>{history&&<Panel title="Question version history"><EntityTable rows={history} columns={["version","lifecycle","reviewStatus","createdAt","correctionReason","correctionEvidence"]}/></Panel>}<Panel title="Create bilingual manual draft"><form onSubmit={create} className="grid gap-3 sm:grid-cols-2"><select name="paperId" aria-label="Examination paper" required className="rounded-md border border-slate-300 px-3 py-2 text-sm sm:col-span-2">{papers.map(p=><option key={String(p.id)} value={String(p.id)}>{String(p.examName)} · {String(p.paperYear)} · {String(p.paperCode)} · {String(p.subjectName)}</option>)}</select><Input name="number" required placeholder="Original question number"/><select name="language" aria-label="Original question language" className="rounded-md border border-slate-300 px-3 py-2 text-sm"><option value="EN">English</option><option value="ML">Malayalam</option></select><textarea name="question" required aria-label="Question text" placeholder="Question text (English)" className="min-h-20 rounded-md border border-slate-300 p-3"/><textarea name="questionMl" aria-label="Malayalam question text" placeholder="Question text (Malayalam)" className="min-h-20 rounded-md border border-slate-300 p-3"/>{["A","B","C","D"].map(k=><Input key={k} name={`option${k}`} required placeholder={`Option ${k} (English)`}/>) }{["A","B","C","D"].map(k=><Input key={`ml${k}`} name={`optionMl${k}`} placeholder={`Option ${k} (Malayalam)`}/>) }<select name="correct" aria-label="Official correct answer" className="rounded-md border border-slate-300 px-3 py-2 text-sm">{["A","B","C","D"].map(k=><option key={k}>{k}</option>)}</select><Input name="sourceDocumentId" placeholder="Source document UUID"/><Input name="topicIds" placeholder="Topic UUIDs, comma separated"/><Input name="sourcePage" type="number" min="1" placeholder="Source page"/><Input name="answerKeyPage" type="number" min="1" placeholder="Official answer-key page"/><Input name="answerKeyRef" placeholder="Official answer-key reference"/><textarea name="bookletMappings" aria-label="Booklet mapping JSON" placeholder='Optional booklet mappings JSON: [{"paperBookletId":"...","optionOrder":["A","B","C","D"]}]' className="min-h-16 rounded-md border border-slate-300 p-3 sm:col-span-2"/><textarea name="explanation" aria-label="Explanation in English" placeholder="Explanation (English, optional)" className="min-h-16 rounded-md border border-slate-300 p-3"/><textarea name="explanationMl" aria-label="Explanation in Malayalam" placeholder="Explanation (Malayalam, optional)" className="min-h-16 rounded-md border border-slate-300 p-3"/><div className="sm:col-span-2"><Button>Save draft</Button></div></form></Panel></>;
}

type Evidence = { id: string; provenance: string | null; sourceOwner: string | null; reproductionPermissionStatus: string; permissionEvidenceRef: string | null };
type ReviewDetail = {
  id: string; originalQuestionNumber: string;
  currentVersion: { questionText: string; questionTextMl: string | null; options: { id: string; optionKey: string; optionText: string; optionTextMl: string | null }[]; correctOptionKey: string | null; unresolvedReason?: string | null; lifecycle: string; sourcePage: number | null; officialAnswerKeyPage: number | null; reviewEvents?: { id: string; action: string; comment: string | null }[] };
};
type Comparison = { sourceDocuments: { question: Evidence | null; answerKey: Evidence | null }; authorizedDownloadRoutes: string[] };

function SourceUpload() {
  const [feedback, setFeedback] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function upload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    setBusy(true); setError(""); setFeedback("");
    try {
      const result = await request<{ id: string; originalFileName: string }>("/admin/question-bank/documents", { method: "POST", body: data });
      setFeedback(`${result.originalFileName} saved. Document ID: ${result.id}`);
      form.reset();
    } catch (reason) { setError((reason as Error).message); }
    finally { setBusy(false); }
  }
  return <Panel title="Upload a source document">
    <form className="grid gap-3 sm:grid-cols-2" onSubmit={upload}>
      <label className="text-sm font-semibold">Paper or answer key (PDF)<Input required name="file" type="file" accept="application/pdf,.pdf" /></label>
      <label className="text-sm font-semibold">Where the document came from<Input required name="provenance" /></label>
      <label className="text-sm font-semibold">Source owner<Input required name="sourceOwner" /></label>
      <label className="text-sm font-semibold">Reproduction permission<select className="block w-full rounded-md border p-2" name="reproductionPermissionStatus"><option value="UNKNOWN">Not yet confirmed</option><option value="CONFIRMED">Confirmed</option></select></label>
      <label className="text-sm font-semibold">Permission evidence reference<Input name="permissionEvidenceRef" /></label>
      <div className="self-end"><Button disabled={busy}>{busy ? "Scanning..." : "Scan and upload"}</Button></div>
    </form>
    <ErrorNotice value={error} /><Notice value={feedback} />
  </Panel>;
}

function Review() {
  const [rows, setRows] = useState<PageData | null>(null);
  const [search, setSearch] = useState("");
  const [importedDrafts, setImportedDrafts] = useState(false);
  const [page, setPage] = useState(1);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [detail, setDetail] = useState<ReviewDetail | null>(null);
  const [evidence, setEvidence] = useState<Comparison | null>(null);
  const [evidenceError, setEvidenceError] = useState("");
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    try { setRows(await request<PageData>(`/admin/question-bank/review/queue?page=${page}&pageSize=20&search=${encodeURIComponent(search)}${importedDrafts ? "&stage=imported-drafts" : ""}`)); }
    catch (reason) { setError((reason as Error).message); }
  }, [page, search, importedDrafts]);
  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 160);
    return () => window.clearTimeout(timer);
  }, [load]);
  async function inspect(id: string) {
    setBusy(true); setError(""); setEvidenceError(""); setDetail(null); setEvidence(null);
    try {
      const question = await request<ReviewDetail>(`/admin/question-bank/questions/${id}/review`);
      setDetail(question);
      try { setEvidence(await request<Comparison>(`/admin/question-bank/questions/${id}/source-comparison`)); }
      catch (reason) { setEvidenceError(`Source comparison could not be loaded: ${(reason as Error).message}`); }
    } catch (reason) { setError((reason as Error).message); }
    finally { setBusy(false); }
  }
  async function act(action: string, body: object) {
    if (!detail) return;
    setBusy(true); setError(""); setMessage("");
    try {
      await request(`/admin/question-bank/questions/${detail.id}/${action}`, { method: "POST", body: JSON.stringify(body) });
      setMessage("Review updated.");
      await Promise.all([inspect(detail.id), load()]);
    } catch (reason) { setError((reason as Error).message); }
    finally { setBusy(false); }
  }
  async function saveSourceEvidence(event: FormEvent<HTMLFormElement>, documentId: string) {
    event.preventDefault();
    if (!detail) return;
    const form = new FormData(event.currentTarget);
    const status = String(form.get("reproductionPermissionStatus"));
    const reference = String(form.get("permissionEvidenceRef") ?? "").trim();
    if (status === "CONFIRMED" && !reference) { setError("Enter a permission evidence reference before confirming reproduction permission."); return; }
    setBusy(true); setError(""); setMessage("");
    try {
      await request(`/admin/question-bank/documents/${documentId}/permission-evidence`, {
        method: "PATCH",
        body: JSON.stringify({
          provenance: String(form.get("provenance") ?? "").trim(),
          sourceOwner: String(form.get("sourceOwner") ?? "").trim(),
          reproductionPermissionStatus: status,
          permissionEvidenceRef: reference || undefined,
        }),
      });
      setEvidence(await request<Comparison>(`/admin/question-bank/questions/${detail.id}/source-comparison`));
      setMessage("Source evidence saved in the audit log. Review each document before confirming permission.");
    } catch (reason) { setError((reason as Error).message); }
    finally { setBusy(false); }
  }
  const version = detail?.currentVersion;
  useEffect(() => {
    if (!detail) return;
    const target = document.getElementById("review-detail");
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({ block: "start", behavior: "instant" });
  }, [detail]);
  return <>
    <Header title="Review and publishing" subtitle="Compare questions with their source documents before you approve them." />
    <ErrorNotice value={error} /><Notice value={message} />
    <PaperReview onChanged={() => void load()} />
    <Panel title={importedDrafts ? "Imported drafts for source review" : "Questions awaiting review"}>
      <label className="mb-3 block text-sm font-semibold">Review stage<select className="ml-2 rounded-md border p-2" value={importedDrafts ? "drafts" : "review"} onChange={event => { setImportedDrafts(event.target.value === "drafts"); setPage(1); setRows(null); setDetail(null); setEvidence(null); }}>
        <option value="review">Awaiting approval</option><option value="drafts">Imported drafts</option>
      </select></label>
      <Input aria-label="Search review queue" onChange={event => { setSearch(event.target.value); setPage(1); }} placeholder="Search by question or paper" type="search" value={search} />
      {!rows && !error && <p className="mt-3 text-sm" role="status">Loading the review queue...</p>}
      {rows?.items.length === 0 && <p className="mt-3 text-sm text-slate-600">No matching questions at this stage.</p>}
      <ul className="mt-3 divide-y divide-blue-100">{rows?.items.map(row => <li className="flex flex-wrap items-center justify-between gap-2 py-3" key={String(row.id)}><span>{(row.paper as { paperCode?: string } | undefined)?.paperCode} · Question {String(row.originalQuestionNumber)}</span><Button disabled={busy} onClick={() => void inspect(String(row.id))}>Review details</Button></li>)}</ul>
      {!!rows && rows.total > 20 && <nav aria-label="Review queue pages" className="mt-3 flex items-center justify-between gap-3 text-sm"><Button disabled={page === 1} onClick={() => setPage(page - 1)}>Previous</Button><span>Page {page} of {Math.ceil(rows.total / 20)}</span><Button disabled={page * 20 >= rows.total} onClick={() => setPage(page + 1)}>Next</Button></nav>}
    </Panel>
    {detail && version && <div id="review-detail" className="review-detail" tabIndex={-1}><Panel title={`Question ${detail.originalQuestionNumber}`}>
      <p className="text-sm font-semibold text-blue-900">{version.lifecycle.replaceAll("_", " ")}</p>
      <p className="mt-3 whitespace-pre-wrap font-bold">{version.questionText}</p>
      {version.questionTextMl && <p className="mt-2 whitespace-pre-wrap" lang="ml">{version.questionTextMl}</p>}
      <ol className="mt-3 space-y-1 text-sm">{version.options.map(option => <li className="break-words rounded-lg bg-slate-50 px-3 py-2" key={option.id}><strong>{option.optionKey}</strong> {option.optionText}{option.optionTextMl && <span className="ml-2" lang="ml">{option.optionTextMl}</span>}</li>)}</ol>
      <p className="mt-3 text-sm">Official answer: <strong>{version.correctOptionKey ?? "Unavailable"}</strong>. Source page {version.sourcePage ?? "unavailable"}. Answer-key page {version.officialAnswerKeyPage ?? "unavailable"}.</p>
      {version.unresolvedReason && <p className="mt-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">{version.unresolvedReason}</p>}
      {evidenceError && <p className="auth-error mt-4" role="alert">{evidenceError} Review the source before taking an approval action.</p>}
      <div className="mt-4 grid gap-3 sm:grid-cols-2">{[["Question paper", evidence?.sourceDocuments.question], ["Answer key", evidence?.sourceDocuments.answerKey]].map(([title, raw]) => {
        const document = raw as Evidence | null;
        return <div className="rounded-xl border p-3 text-sm" key={String(title)}><h3 className="font-bold">{String(title)}</h3>{document ? <><p>{document.sourceOwner} · {document.provenance}</p><p>Permission: {document.reproductionPermissionStatus.replaceAll("_", " ")}</p><p className="break-words">{document.permissionEvidenceRef}</p><a className="mt-2 inline-block font-semibold text-blue-800 underline" href={`${apiDefault}/admin/question-bank/documents/${document.id}`}>Download source</a><details className="mt-3 border-t pt-3"><summary className="cursor-pointer font-semibold text-blue-800">Edit source evidence</summary><form className="mt-3 grid gap-3" onSubmit={event => void saveSourceEvidence(event, document.id)}><label className="font-semibold">Provenance<Input name="provenance" defaultValue={document.provenance ?? ""} maxLength={2000} required /></label><label className="font-semibold">Source owner<Input name="sourceOwner" defaultValue={document.sourceOwner ?? ""} maxLength={500} required /></label><label className="font-semibold">Reproduction permission<select className="mt-1 block w-full rounded-md border p-2" defaultValue={document.reproductionPermissionStatus} name="reproductionPermissionStatus"><option value="UNKNOWN">Not yet confirmed</option><option value="CONFIRMED">Confirmed</option><option value="NOT_GRANTED">Not granted</option></select></label><label className="font-semibold">Permission evidence reference<Input name="permissionEvidenceRef" defaultValue={document.permissionEvidenceRef ?? ""} maxLength={500} /></label><div><Button disabled={busy}>Save source evidence</Button></div></form></details></> : <p>No document attached.</p>}</div>;
      })}</div>
      <form className="mt-5 grid gap-3" key={detail.id} onSubmit={event => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        const action = String(form.get("action"));
        const comment = String(form.get("comment")).trim();
        if (["approve", "publish"].includes(action) && !evidence) { setError("Load the source comparison before approving or publishing this question."); return; }
        if (["reject", "comments"].includes(action) && !comment) { setError("Enter a review note or rejection reason."); return; }
        if (action === "publish" && !window.confirm("Publish this approved version?")) return;
        void act(action, action === "publish" ? { accessTier: form.get("tier") } : action === "reject" ? { reason: comment } : comment ? { comment } : {});
      }}>
        <label className="text-sm font-semibold">Review note<textarea className="mt-1 block w-full rounded-md border p-2" maxLength={2000} name="comment" rows={3} /></label>
        <label className="text-sm font-semibold">Action<select className="mt-1 block w-full rounded-md border p-2" name="action"><option value="comments">Add note</option>{version.lifecycle === "PENDING_REVIEW" && <><option value="approve">Approve</option><option value="reject">Return to draft</option></>}{version.lifecycle === "APPROVED" && <option value="publish">Publish</option>}</select></label>
        {version.lifecycle === "APPROVED" && <label className="text-sm font-semibold">Content access<select className="mt-1 block w-full rounded-md border p-2" name="tier"><option value="FREE_SAMPLE">Free sample</option><option value="PREMIUM">Premium</option></select></label>}
        <div><Button disabled={busy}>Save review action</Button></div>
      </form>
      {version.reviewEvents?.length ? <ul className="mt-4 space-y-2 text-sm">{version.reviewEvents.map(event => <li key={event.id}>{event.action.replaceAll("_", " ")}{event.comment ? `: ${event.comment}` : ""}</li>)}</ul> : null}
    </Panel></div>}
  </>;
}

function Reports() {
  const [reports, setReports] = useState<PageData | null>(null);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const load = useCallback(async () => {
    const params = new URLSearchParams({ page: String(page), pageSize: "20", search });
    if (status) params.set("status", status);
    try { setReports(await request<PageData>(`/admin/question-bank/reports?${params}`)); }
    catch (reason) { setError((reason as Error).message); }
  }, [page, search, status]);
  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 200);
    return () => window.clearTimeout(timer);
  }, [load]);
  async function resolve(reportId: string, next: string) {
    const comment = prompt("Resolution note")?.trim();
    if (!comment) return;
    try {
      await request(`/admin/question-bank/reports/${reportId}/resolve`, { method: "POST", body: JSON.stringify({ status: next, comment }) });
      setMessage("Report updated."); setError(""); await load();
    } catch (reason) { setError((reason as Error).message); }
  }
  async function correct(questionId: string) {
    const reason = prompt("Correction reason")?.trim();
    if (!reason) return;
    const evidence = prompt("Evidence reference")?.trim();
    if (!evidence) return;
    try {
      await request(`/admin/question-bank/questions/${questionId}/corrections`, { method: "POST", body: JSON.stringify({ reason, evidence }) });
      setMessage("Correction draft created. A different administrator must review it."); setError("");
    } catch (reason) { setError((reason as Error).message); }
  }
  return <>
    <Header title="Customer question reports" subtitle="Review submitted issues and record the resolution." />
    <ErrorNotice value={error} /><Notice value={message} />
    <Panel title="Reports">
      <div className="grid gap-3 sm:grid-cols-2">
        <Input aria-label="Search reports" onChange={event => { setSearch(event.target.value); setPage(1); }} placeholder="Search reports" type="search" value={search} />
        <select aria-label="Report status" className="rounded-md border p-2 text-sm" onChange={event => { setStatus(event.target.value); setPage(1); }} value={status}><option value="">All statuses</option><option value="OPEN">Open</option><option value="UNDER_REVIEW">Under review</option><option value="RESOLVED">Resolved</option><option value="DISMISSED">Dismissed</option></select>
      </div>
      {!reports && !error && <p className="mt-3 text-sm" role="status">Loading reports...</p>}
      {reports?.items.length === 0 && <p className="mt-3 text-sm text-slate-600">No reports match these filters.</p>}
      <div className="mt-4 space-y-3">{reports?.items.map(row => {
        const question = row.question as { id?: string; originalQuestionNumber?: string } | null;
        const open = ["OPEN", "UNDER_REVIEW"].includes(String(row.status));
        return <article className="rounded-xl border border-blue-100 p-4" key={String(row.id)}>
          <h3 className="font-bold">{String(row.reason).replaceAll("_", " ")}{question?.originalQuestionNumber ? ` (Question ${question.originalQuestionNumber})` : ""}</h3>
          <p className="mt-1 text-sm text-slate-600">{String(row.status).replaceAll("_", " ")}</p>
          {typeof row.detail === "string" && <p className="mt-2 whitespace-pre-wrap break-words text-sm">{row.detail}</p>}
          {open && <div className="mt-3 flex flex-wrap gap-2">
            {row.status === "OPEN" && <Button onClick={() => void resolve(String(row.id), "UNDER_REVIEW")}>Mark under review</Button>}
            <Button onClick={() => void resolve(String(row.id), "RESOLVED")}>Resolve</Button>
            <Button onClick={() => void resolve(String(row.id), "DISMISSED")}>Dismiss</Button>
            {question?.id && <Button onClick={() => void correct(question.id!)}>Create correction draft</Button>}
          </div>}
        </article>;
      })}</div>
      {!!reports && reports.total > 20 && <nav aria-label="Report pages" className="mt-4 flex items-center justify-between text-sm"><Button disabled={page === 1} onClick={() => setPage(page - 1)}>Previous</Button><span>Page {page} of {Math.ceil(reports.total / 20)}</span><Button disabled={page * 20 >= reports.total} onClick={() => setPage(page + 1)}>Next</Button></nav>}
    </Panel>
  </>;
}

function Plans(){
 const [rows,setRows]=useState<Record<string,unknown>[]>([]);const [error,setError]=useState("");const [message,setMessage]=useState("");const [selected,setSelected]=useState<Record<string,unknown>|null>(null);
 const load=useCallback(async()=>{try{setRows((await request<PageData>("/admin/subscription-packages?page=1&pageSize=100&includeArchived=true")).items);setError("")}catch(e){setError((e as Error).message)}},[]);useEffect(()=>{const timer=window.setTimeout(()=>void load(),0);return()=>window.clearTimeout(timer)},[load]);
 function current(pkg:Record<string,unknown>){const plans=Array.isArray(pkg.plans)?pkg.plans as Record<string,unknown>[]:[];return plans.find(p=>p.isCurrent)??plans[0]??{}}
 async function availability(pkg:Record<string,unknown>){try{await request(`/admin/subscription-packages/${pkg.id}/availability`,{method:"PATCH",body:JSON.stringify({isActive:!pkg.isActive})});setMessage(`Package ${pkg.isActive?"disabled":"enabled"}. Existing subscriptions keep their plan terms.`);await load()}catch(e){setError((e as Error).message)}}
 async function revise(event:FormEvent<HTMLFormElement>){event.preventDefault();if(!selected)return;const form=event.currentTarget;const f=new FormData(form);const methods=f.getAll("billingMethods").map(String);if(!methods.length){setError("Select at least one payment method for this plan version.");return}const categoryIds=String(f.get("categoryIds")??"").split(",").map(x=>x.trim()).filter(Boolean);const examIds=String(f.get("examIds")??"").split(",").map(x=>x.trim()).filter(Boolean);try{await request(`/admin/subscription-packages/${selected.id}/plan-versions`,{method:"POST",body:JSON.stringify({name:selected.name,description:selected.description,categoryIds,examIds,regularPricePaise:Number(f.get("regularPricePaise")),offerPricePaise:Number(f.get("offerPricePaise")),accessDurationDays:Number(f.get("accessDurationDays")),trialDurationHours:Number(f.get("trialDurationHours")),trialEnabled:f.get("trialEnabled")==="on",billingMethods:methods,promoStartsAt:f.get("promoStartsAt")||undefined,promoEndsAt:f.get("promoEndsAt")||undefined})});setMessage("A new versioned plan was created. Existing subscriptions retain their purchased terms.");setSelected(null);await load()}catch(e){setError((e as Error).message)}}
 const activePlan=selected?current(selected):{};const packageCategories=Array.isArray((activePlan.categories as Record<string,unknown>[]|undefined))?(activePlan.categories as Record<string,unknown>[]).map(x=>String((x.category as Record<string,unknown>|undefined)?.id??x.categoryId)).join(","):"";const packageExams=Array.isArray((activePlan.exams as Record<string,unknown>[]|undefined))?(activePlan.exams as Record<string,unknown>[]).map(x=>String((x.exam as Record<string,unknown>|undefined)?.id??x.examId)).join(","):"";const methods=Array.isArray((activePlan.billingMethods as Record<string,unknown>[]|undefined))?(activePlan.billingMethods as Record<string,unknown>[]).filter(x=>x.isEnabled).map(x=>String(x.mode)):[];
 return <><Header title="Subscriptions and plans" subtitle="Configure package availability and create versioned plan revisions. Existing purchases retain their terms."/><ErrorNotice value={error}/><Notice value={message}/><Panel title="Configured packages and version history"><div className="space-y-3">{rows.map(pkg=>{const list=Array.isArray(pkg.plans)?pkg.plans as Record<string,unknown>[]:[];const plan=current(pkg);return <article key={String(pkg.id)} className="rounded-lg border p-4"><div className="flex flex-wrap items-center justify-between gap-3"><div><h3 className="font-semibold">{String(pkg.name)} · {pkg.isActive?"Available":"Unavailable"}</h3><p className="text-sm text-slate-600">{list.length} version(s) · {String(plan.accessDurationDays??"—")} paid days · {plan.trialEnabled?`${String(plan.trialDurationHours)}h trial`:"trial unavailable"}</p></div><div className="flex gap-2"><Button className="bg-slate-700" onClick={()=>void availability(pkg)}>{pkg.isActive?"Disable package":"Enable package"}</Button><Button onClick={()=>setSelected(pkg)}>Create new version</Button></div></div><div className="mt-3 flex flex-wrap gap-3 text-sm">{list.map(p=><span className="rounded bg-slate-50 px-2 py-1" key={String(p.id)}>v{String(p.version)} · {money(Number(p.regularPricePaise))} regular / {money(Number(p.offerPricePaise))} offer{p.isCurrent?" · current":""}</span>)}</div></article>})}</div></Panel>{selected&&<Panel title={`New plan version for ${String(selected.name)}`}><form onSubmit={revise} className="grid gap-3 sm:grid-cols-2"><label className="text-sm">Regular price (paise)<Input name="regularPricePaise" type="number" min="0" required defaultValue={String(activePlan.regularPricePaise??0)}/></label><label className="text-sm">Offer price (paise)<Input name="offerPricePaise" type="number" min="0" required defaultValue={String(activePlan.offerPricePaise??0)}/></label><label className="text-sm">Paid duration (days)<Input name="accessDurationDays" type="number" min="1" max="3650" defaultValue={String(activePlan.accessDurationDays??60)} required/></label><label className="text-sm">Trial duration (hours)<Input name="trialDurationHours" type="number" min="1" max="168" defaultValue={String(activePlan.trialDurationHours??24)} required/></label><label className="text-sm">Category UUIDs, comma separated<Input name="categoryIds" required defaultValue={packageCategories}/></label><label className="text-sm">Exam UUIDs, comma separated<Input name="examIds" defaultValue={packageExams}/></label><div className="flex gap-5 text-sm"><label><input name="trialEnabled" type="checkbox" defaultChecked={Boolean(activePlan.trialEnabled)}/> Free trial</label></div><div className="flex flex-wrap gap-4 text-sm"><label><input name="billingMethods" type="checkbox" value="ONE_TIME" defaultChecked={methods.includes("ONE_TIME")}/> One-time</label><label><input name="billingMethods" type="checkbox" value="AUTO_RENEW" defaultChecked={methods.includes("AUTO_RENEW")}/> AutoPay</label></div><label className="text-sm">Promotion starts<Input name="promoStartsAt" type="datetime-local"/></label><label className="text-sm">Promotion ends<Input name="promoEndsAt" type="datetime-local"/></label><div className="sm:col-span-2 flex gap-2"><Button>Create revision</Button><button type="button" className="rounded border px-3 py-2 text-sm" onClick={()=>setSelected(null)}>Cancel</button></div></form></Panel>}<p className="mt-3 text-sm text-slate-600">Package changes and revisions are audited. Payment availability is controlled separately in Settings. Razorpay TEST credentials are not configured; live payments remain disabled.</p></>;
}

function Refunds(){const [rows,setRows]=useState<Record<string,unknown>[]>([]);const [error,setError]=useState("");const load=useCallback(async()=>{try{setRows((await request<PageData>("/admin/subscriptions/refunds?page=1&pageSize=100")).items);setError("")}catch(e){setError((e as Error).message)}},[]);useEffect(()=>{const timer=window.setTimeout(()=>void load(),0);return()=>window.clearTimeout(timer)},[load]);async function act(id:string,action:string){try{await request(`/admin/subscriptions/refunds/${id}/${action}`,{method:"POST",body:"{}"});await load()}catch(e){setError((e as Error).message)}}return <><Header title="Refunds" subtitle="Two-person approval and provider-confirmed states are enforced by the backend."/><ErrorNotice value={error}/><Panel title="Refund queue"><EntityTable rows={rows} columns={["id","amountPaise","reason","status","requestedById","paymentTransaction"]}/><div className="mt-3 flex flex-wrap gap-2">{rows.map(r=><span key={String(r.id)}><Button onClick={()=>void act(String(r.id),"approve")}>Approve {String(r.id).slice(0,8)}</Button><button className="ml-2 rounded border px-2 py-2 text-sm" onClick={()=>void act(String(r.id),"retry")}>Retry provider check</button></span>)}</div></Panel></>}

function Analytics(){const [data,setData]=useState<Record<string,unknown>|null>(null);const [error,setError]=useState("");useEffect(()=>{const timer=window.setTimeout(()=>void request<Record<string,unknown>>("/admin/dashboard").then(setData).catch(e=>setError((e as Error).message)),0);return()=>window.clearTimeout(timer)},[]);return <><Header title="Platform analytics" subtitle="Live database aggregates; values are not demo or fixture data."/><ErrorNotice value={error}/>{data&&<pre className="mt-5 overflow-auto rounded-xl border bg-white p-4 text-xs">{JSON.stringify(data,null,2)}</pre>}</>}
function AuditLogs(){const [rows,setRows]=useState<Record<string,unknown>[]>([]);const [search,setSearch]=useState("");const [error,setError]=useState("");const load=useCallback(async()=>{try{setRows((await request<PageData>(`/admin/audit-logs?page=1&pageSize=50&search=${encodeURIComponent(search)}`)).items);setError("")}catch(e){setError((e as Error).message)}},[search]);useEffect(()=>{const timer=window.setTimeout(()=>void load(),0);return()=>window.clearTimeout(timer)},[load]);return <><Header title="Administrative audit logs" subtitle="Actor and action history. Sensitive metadata is not returned in this view."/><Input aria-label="Search audit events" placeholder="Actor, record or action" value={search} onChange={e=>setSearch(e.target.value)}/><ErrorNotice value={error}/><Panel title="Recent events"><EntityTable rows={rows} columns={["action","actor","targetType","targetRecordId","createdAt"]}/></Panel></>}
function Settings(){const [rows,setRows]=useState<Record<string,unknown>[]>([]);const [error,setError]=useState("");const load=useCallback(async()=>{try{setRows(await request<Record<string,unknown>[]>("/admin/subscriptions/billing-methods"));setError("")}catch(e){setError((e as Error).message)}},[]);useEffect(()=>{const timer=window.setTimeout(()=>void load(),0);return()=>window.clearTimeout(timer)},[load]);async function change(mode:string,isEnabled:boolean){try{await request("/admin/subscriptions/billing-methods",{method:"POST",body:JSON.stringify({mode,isEnabled})});await load()}catch(e){setError((e as Error).message)}}return <><Header title="Settings" subtitle="Payment availability is configured independently. Enabling still requires valid TEST-mode provider configuration."/><ErrorNotice value={error}/><Panel title="Payment method availability">{rows.map(row=><div key={String(row.mode)} className="flex items-center justify-between border-b py-3"><span>{String(row.mode)}</span><span>{row.isEnabled?"Enabled":"Disabled"}</span><Button disabled={Boolean(row.isEnabled)} onClick={()=>void change(String(row.mode),true)}>Enable</Button><button disabled={!row.isEnabled} className="ml-2 rounded border px-3 py-2 text-sm disabled:opacity-50" onClick={()=>void change(String(row.mode),false)}>Disable</button></div>)}</Panel></>}

function Header({title,subtitle}:{title:string;subtitle:string}){return <header><p className="text-sm font-semibold uppercase tracking-[.14em] text-blue-800">Administrator</p><h1 className="mt-2 text-3xl font-semibold tracking-tight">{title}</h1><p className="mt-2 text-sm text-slate-600">{subtitle}</p></header>}
function EntityTable({rows,columns}:{rows:Record<string,unknown>[];columns:string[]}){if(!rows.length)return <p className="mt-3 rounded-lg bg-slate-50 p-4 text-sm text-slate-600">No records were returned by the backend.</p>;return <div className="mt-3 overflow-x-auto"><table className="w-full min-w-[650px] text-left text-sm"><thead><tr>{columns.map(c=><th key={c} className="border-b p-2">{c}</th>)}</tr></thead><tbody>{rows.map((row,i)=><tr key={String(row.id??i)} className="border-b">{columns.map(c=><td key={c} className="max-w-72 p-2 align-top">{display(row[c])}</td>)}</tr>)}</tbody></table></div>}
function display(value:unknown):string{if(value===null||value===undefined)return "—";if(typeof value==="object")return JSON.stringify(value);return String(value)}
