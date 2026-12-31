"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { api } from "../lib/api";

export type Plan = {
  id: string;
  package: { code: string; name: string; description?: string | null };
  regularPricePaise: number;
  offerPricePaise: number;
  offerAvailable: boolean;
  accessDurationDays: number;
  trialAvailable: boolean;
  trialDurationHours: number;
  billingMethods: Array<"ONE_TIME" | "AUTO_RENEW">;
  categories: Array<{ id: string; code: string; name: string }>;
  exams: Array<{ id: string; code: string; name: string }>;
};

export const money = (paise: number) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", minimumFractionDigits: 0, maximumFractionDigits: 2 }).format(paise / 100);

export default function PublicPlans({ variant = "landing" }: { variant?: "landing" | "pricing" }) {
  const [plans, setPlans] = useState<Plan[]>([]);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [retry, setRetry] = useState(0);
  useEffect(() => { let active = true; void api<Plan[]>("/public/subscriptions/plans").then(result => { if (active) { setPlans(result); setState("ready"); } }).catch(() => { if (active) setState("error"); }); return () => { active = false; }; }, [retry]);

  if (state === "loading") return <div aria-label="Loading current plans" aria-live="polite" className="premium-plan-loading"><div className="premium-plan-skeleton" /><div className="premium-plan-skeleton" /><div className="premium-plan-skeleton" /></div>;
  if (state === "error") return <p role="status" className="premium-data-message">Current plan details are temporarily unavailable. <button className="font-semibold underline" onClick={() => { setState("loading"); setRetry(value => value + 1); }}>Retry loading plans</button></p>;
  if (!plans.length) return <p className="premium-data-message">There are no active plans to display right now.</p>;

  return <div className={`premium-pricing-grid ${variant === "landing" ? "premium-pricing-grid--landing" : ""}`}>
    {plans.map(plan => {
      const saving = Math.max(0, plan.regularPricePaise - plan.offerPricePaise);
      const discount = plan.regularPricePaise > 0 ? Math.round(saving / plan.regularPricePaise * 100) : 0;
      const inclusions = [...plan.exams.map(exam => exam.name), ...plan.categories.map(category => category.name)].filter((item, index, all) => all.indexOf(item) === index).slice(0, 3);
      return <article className="premium-pricing-card" key={plan.id}>
        <div className="premium-pricing-card__top"><span className="premium-pricing-card__icon"><PlanIcon code={plan.package.code} name={plan.package.name} /></span>{plan.trialAvailable && <span className="premium-pricing-card__badge">{plan.trialDurationHours}-hour free trial</span>}</div>
        <h3>{plan.package.name}</h3>
        <p className="premium-pricing-card__description">{plan.package.description || "Access to included examinations as study content becomes available."}</p>
        <div className="premium-pricing-card__price-row"><span className="premium-pricing-card__price">{money(plan.offerAvailable ? plan.offerPricePaise : plan.regularPricePaise)}</span>{plan.offerAvailable && saving > 0 && <span className="premium-pricing-card__regular">{money(plan.regularPricePaise)}</span>}</div>
        {plan.offerAvailable && saving > 0 && <span className="premium-pricing-card__saving">Save {money(saving)} · {discount}% off</span>}
        <p className="premium-pricing-card__term">Access for {plan.accessDurationDays} days</p>
        <ul className="premium-pricing-card__details">
          {inclusions.length ? inclusions.map(item => <li key={item}>{item}</li>) : <li>See available examinations in the catalog</li>}
          {plan.billingMethods.length > 0 ? <li>Payment options shown at checkout</li> : <li>Payment options are currently unavailable</li>}
        </ul>
        {plan.billingMethods.length > 0 && <div className="premium-pricing-card__methods" aria-label="Available payment methods">{plan.billingMethods.map(method => <span className="premium-pricing-card__method" key={method}>{method === "ONE_TIME" ? "One-time payment" : "AutoPay"}</span>)}</div>}
        {plan.trialAvailable && <div className="premium-pricing-card__trial"><strong>No payment required for the trial.</strong><span>It ends without automatically starting a paid plan.</span></div>}
        <div className="premium-pricing-card__actions">
          {variant === "pricing" && plan.billingMethods.length === 0 && <span className="premium-pricing-card__unavailable">Paid checkout is not currently enabled for this plan.</span>}
          {variant === "pricing" && plan.billingMethods.length > 0 && <Link className="premium-button premium-button--blue" href="#customer-checkout">Continue to checkout options <ArrowIcon /></Link>}
          <Link className={`premium-button premium-button--${variant === "landing" ? "blue" : "soft"}`} href={`/examinations/packages/${encodeURIComponent(plan.package.code)}`}>Open examination package <ArrowIcon /></Link>
          {variant === "pricing" && plan.trialAvailable && <Link className={`premium-button ${plan.billingMethods.length > 0 ? "premium-button--soft" : "premium-button--blue"}`} href="/account">Check trial eligibility</Link>}
        </div>
      </article>;
    })}
  </div>;
}

function PlanIcon({ code, name }: { code: string; name: string }) {
  const value = `${code} ${name}`.toLowerCase();
  if (value.includes("account") || value.includes("audit")) return <svg aria-hidden="true" viewBox="0 0 24 24" fill="none"><rect x="5" y="3" width="14" height="18" rx="2.5" stroke="currentColor" strokeWidth="1.7"/><path d="M8 7h8M8 11h2m4 0h2m-8 4h2m4 0h2m-8 3h2m4 0h2" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round"/></svg>;
  if (value.includes("executive") || value.includes("attender")) return <svg aria-hidden="true" viewBox="0 0 24 24" fill="none"><rect x="3.5" y="7" width="17" height="13" rx="2" stroke="currentColor" strokeWidth="1.7"/><path d="M8.5 7V5.5c0-.8.7-1.5 1.5-1.5h4c.8 0 1.5.7 1.5 1.5V7M3.5 12h17m-10 0v2h3v-2" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"/></svg>;
  if (value.includes("ker")) return <svg aria-hidden="true" viewBox="0 0 24 24" fill="none"><path d="m12 3 7 3v5c0 4.5-2.8 7.8-7 10-4.2-2.2-7-5.5-7-10V6l7-3Z" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round"/><path d="m8.5 11.5 2.2 2.2 4.8-5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"/></svg>;
  return <svg aria-hidden="true" viewBox="0 0 24 24" fill="none"><path d="M4 5.5c3.2-1.4 5.7-.8 8 1.1 2.3-1.9 4.8-2.5 8-1.1v13c-3.2-1.4-5.7-.8-8 1.1-2.3-1.9-4.8-2.5-8-1.1v-13Z" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round"/><path d="M12 6.6v13" stroke="currentColor" strokeWidth="1.7"/></svg>;
}

function ArrowIcon() { return <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" className="size-4"><path d="M4 10h11m-4-4 4 4-4 4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/></svg>; }
