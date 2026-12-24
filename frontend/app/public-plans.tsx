"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { api } from "../lib/api";

type Plan = { id: string; package: { name: string }; regularPricePaise: number; offerPricePaise: number; offerAvailable: boolean; accessDurationDays: number; trialAvailable: boolean };
const money = (paise: number) => `₹${(paise / 100).toLocaleString("en-IN")}`;

export default function PublicPlans() {
  const [plans, setPlans] = useState<Plan[]>([]);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  useEffect(() => { void api<Plan[]>("/public/subscriptions/plans").then(result => { setPlans(result); setState("ready"); }).catch(() => setState("error")); }, []);
  if (state === "loading") return <p aria-live="polite" className="mt-8 text-sm text-slate-600">Loading current plans…</p>;
  if (state === "error") return <p className="mt-8 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">Current plan prices are temporarily unavailable. Please try again later.</p>;
  if (!plans.length) return <p className="mt-8 rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-600">There are no active plans to display right now.</p>;
  return <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{plans.slice(0, 6).map(plan => { const saving = Math.max(0, plan.regularPricePaise - plan.offerPricePaise); return <article className="rounded-2xl border border-slate-200 bg-slate-50 p-5" key={plan.id}><h3 className="font-bold text-slate-950">{plan.package.name}</h3><p className="mt-3 text-2xl font-bold text-blue-900">{money(plan.offerPricePaise)} <span className="text-sm font-medium text-slate-500">/ {plan.accessDurationDays} days</span></p>{plan.offerAvailable && saving > 0 && <p className="mt-1 text-sm text-slate-600"><span className="line-through">{money(plan.regularPricePaise)}</span><span className="ml-2 font-semibold text-blue-800">Save {money(saving)}</span></p>}<p className="mt-3 text-sm text-slate-600">{plan.trialAvailable ? "A payment-free trial may be available to eligible accounts." : "Paid access is available."}</p><Link className="mt-4 inline-block font-semibold text-blue-800 hover:underline" href="/subscriptions">View details <span aria-hidden="true">→</span></Link></article>; })}</div>;
}
