"use client";

import { useEffect, useState } from "react";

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
 return <section><p className="text-sm font-semibold uppercase tracking-[.14em] text-blue-800">Admin dashboard</p><h1 className="mt-2 text-3xl font-semibold tracking-tight">Administrator overview</h1><p className="mt-2 text-sm text-slate-600">Statistics from the platform database; no sample values are used.</p>{loading&&<p role="status" className="mt-6 rounded-lg bg-slate-50 p-4">Loading current statistics…</p>}{error&&<p role="alert" className="mt-6 rounded-lg bg-rose-50 p-4 text-rose-900">{error}</p>}{groups.map(group=><section key={group.title} className="mt-6"><h2 className="text-lg font-semibold">{group.title}</h2><div className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{group.items.map(([label,value])=><article key={label} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm"><p className="text-sm text-slate-500">{label}</p><p className="mt-1 text-2xl font-semibold">{value}</p></article>)}</div></section>)}{data&&<p className="mt-5 text-xs text-slate-500">Updated {new Date(data.generatedAt).toLocaleString()}</p>}</section>
}
