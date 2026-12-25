"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

type DashboardData = {
  generatedAt: string;
  customers: { total: number; verified: number; unverified: number };
  subscriptions: { active: number; freeTrials: number };
  catalog: { examinations: number; papers: number };
  questions: { total: number; drafts: number; published: number; awaitingReview: number };
  customerReports: { awaitingReview: number };
  imports: Record<string, number>;
  payments: { successful: number; failed: number; pending: number; grossPaise: number; refundsPaise: number; netPaise: number };
};
const money = (n:number)=>new Intl.NumberFormat("en-IN",{style:"currency",currency:"INR"}).format(n/100);
export default function AdminDashboard({api}:{api:string}){
 const [data,setData]=useState<DashboardData|null>(null);const [error,setError]=useState("");const [loading,setLoading]=useState(true);
 useEffect(()=>{let active=true;void fetch(`${api}/admin/dashboard`,{credentials:"include",cache:"no-store"}).then(async response=>{if(!response.ok)throw new Error("Live dashboard statistics could not be loaded.");return response.json() as Promise<DashboardData>}).then(value=>{if(active)setData(value)}).catch(e=>{if(active)setError(e instanceof Error?e.message:"Dashboard request failed.")}).finally(()=>{if(active)setLoading(false)});return()=>{active=false}},[api]);
 const groups=data?[{title:"Customers and access",items:[["Customers",String(data.customers.total)],["Email verified",String(data.customers.verified)],["Active subscriptions",String(data.subscriptions.active)],["Active free trials",String(data.subscriptions.freeTrials)]]},{title:"Catalog and questions",items:[["Examinations",String(data.catalog.examinations)],["Papers",String(data.catalog.papers)],["Questions",String(data.questions.total)],["Draft questions",String(data.questions.drafts)],["Published questions",String(data.questions.published)],["Awaiting review",String(data.questions.awaitingReview)],["Customer reports",String(data.customerReports.awaitingReview)]]},{title:"Imports",items:Object.entries(data.imports).map(([key,value])=>[key,String(value)])},{title:"Payments",items:[["Successful",String(data.payments.successful)],["Failed",String(data.payments.failed)],["Pending",String(data.payments.pending)],["Gross collected",money(data.payments.grossPaise)],["Confirmed refunds",money(data.payments.refundsPaise)],["Net collections",money(data.payments.netPaise)]]}]:[];
 return (
   <section>
     <header className="workspace-hero admin-overview-hero">
       <div><h1>Administrator overview</h1><p className="mt-2 text-sm text-blue-100">Manage exams, review content and track subscriptions.</p></div>
       <Link className="premium-button premium-button--light" href="/admin/imports#upload-question-papers">Upload question papers <span aria-hidden="true">↑</span></Link>
     </header>
     <nav aria-label="Administrator shortcuts" className="admin-quick-links">
       <Link href="/admin/review">Review queue <span aria-hidden="true">→</span></Link>
       <Link href="/admin/question-bank">Question bank <span aria-hidden="true">→</span></Link>
       <Link href="/admin/subscriptions">Manage plans <span aria-hidden="true">→</span></Link>
     </nav>
     {loading && <p role="status" className="mt-5">Loading current statistics...</p>}
     {error && <p role="alert" className="auth-error mt-5">{error} <button className="font-semibold underline" onClick={() => location.reload()} type="button">Retry</button></p>}
     <div className="mt-6 grid gap-5 xl:grid-cols-2">
       {groups.map(group => <section key={group.title} className="study-panel"><h2>{group.title}</h2><dl className="mt-3 divide-y divide-blue-100">
         {group.items.map(([label, value]) => <div className="flex items-center justify-between gap-3 py-2.5" key={label}><dt className="text-sm text-slate-700">{label.replaceAll("_", " ")}</dt><dd className="font-bold tabular-nums text-slate-950">{value}</dd></div>)}
       </dl></section>)}
     </div>
     {data && <p className="mt-5 text-xs text-slate-600">Updated {new Date(data.generatedAt).toLocaleString()}</p>}
   </section>
 );
}
