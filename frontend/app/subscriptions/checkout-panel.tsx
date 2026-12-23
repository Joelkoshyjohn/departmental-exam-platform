"use client";

import { useEffect, useState } from "react";

type Plan = { id: string; package: { name: string; description?: string | null }; regularPricePaise: number; offerPricePaise: number; accessDurationDays: number; billingMethods: Array<"ONE_TIME" | "AUTO_RENEW"> };
type RazorpayOptions = { key: string; order_id?: string; subscription_id?: string; amount?: number; currency?: string; name: string; handler: (result: { razorpay_order_id?: string; razorpay_payment_id: string; razorpay_signature: string }) => void; modal: { ondismiss: () => void } };
declare global { interface Window { Razorpay?: new (options: RazorpayOptions) => { open(): void } } }

function csrfToken() {
  const match = document.cookie.match(/(?:^|;\s*)(?:__Host-dep_csrf|dep_csrf)=([^;]+)/);
  return match ? decodeURIComponent(match[1]) : "";
}

function loadCheckout() {
  if (window.Razorpay) return Promise.resolve();
  return new Promise<void>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.onload = () => resolve(); script.onerror = () => reject(new Error("Payment checkout could not load."));
    document.body.appendChild(script);
  });
}

export default function CheckoutPanel({ apiUrl }: { apiUrl: string }) {
  const [plans, setPlans] = useState<Plan[]>([]); const [error, setError] = useState(""); const [notice, setNotice] = useState(""); const [busy, setBusy] = useState(""); const [autoPayConsent, setAutoPayConsent] = useState(false);
  useEffect(() => { void fetch(`${apiUrl}/subscriptions/plans`, { credentials: "include", cache: "no-store" }).then(async response => { if (!response.ok) throw new Error(response.status === 401 ? "Sign in with a verified customer account to view plans." : "Plans could not be loaded."); setPlans(await response.json() as Plan[]); }).catch(reason => setError(reason instanceof Error ? reason.message : "Plans could not be loaded.")); }, [apiUrl]);

  async function purchase(plan: Plan, billingMode: "ONE_TIME" | "AUTO_RENEW") {
    setBusy(`${plan.id}:${billingMode}`); setError(""); setNotice("");
    try {
      const csrf = csrfToken(); if (!csrf) throw new Error("Your sign-in session has expired. Sign in again.");
      const response = await fetch(`${apiUrl}/subscriptions/purchase-intents`, { method: "POST", credentials: "include", headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf }, body: JSON.stringify({ planId: plan.id, billingMode, ...(billingMode === "AUTO_RENEW" ? { autoRenewConsent: true, termsVersion: "autopay-60-day-v1" } : {}) }) });
      if (!response.ok) throw new Error(response.status === 403 ? "This payment method is currently unavailable." : response.status === 429 ? "Too many payment attempts. Please wait and try again." : "Checkout could not be started. Please sign in again or retry later.");
      const intent = await response.json() as { subscription: { id: string }; checkout: { keyId: string; orderId?: string; subscriptionId?: string; amount?: number; currency?: string; name: string } };
      await loadCheckout(); if (!window.Razorpay) throw new Error("Payment checkout could not load.");
      const options: RazorpayOptions = { key: intent.checkout.keyId, ...(intent.checkout.orderId ? { order_id: intent.checkout.orderId, amount: intent.checkout.amount, currency: intent.checkout.currency } : { subscription_id: intent.checkout.subscriptionId }), name: intent.checkout.name, handler: async payment => {
        if (billingMode === "AUTO_RENEW") { setNotice("Mandate authorization was submitted. Premium access starts only after Razorpay confirms a captured payment."); return; }
        try {
          const verify = await fetch(`${apiUrl}/subscriptions/${intent.subscription.id}/verify-payment`, { method: "POST", credentials: "include", headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf }, body: JSON.stringify({ razorpay_order_id: payment.razorpay_order_id ?? intent.checkout.orderId, razorpay_payment_id: payment.razorpay_payment_id, razorpay_signature: payment.razorpay_signature }) });
          if (!verify.ok) throw new Error("Payment is not confirmed yet. Check your subscription status before trying again.");
          setNotice("Payment verified. Your paid access is active.");
        } catch (reason) { setError(reason instanceof Error ? reason.message : "Payment verification failed."); }
      }, modal: { ondismiss: () => setNotice("Checkout closed. No access was granted.") } };
      new window.Razorpay(options).open();
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Checkout could not be started."); }
    finally { setBusy(""); }
  }

  return <main className="mx-auto w-full max-w-5xl flex-1 px-5 py-12 text-slate-900 sm:px-8"><p className="text-sm font-semibold uppercase tracking-[0.16em] text-emerald-800">Plans</p><h1 className="mt-2 text-3xl font-semibold tracking-tight">Choose your examination access</h1><p className="mt-3 max-w-2xl text-sm leading-6 text-slate-600">Paid access lasts for the plan term. AutoPay requires a separate mandate and does not begin charging when a free trial ends.</p>{error && <p className="mt-6 rounded-md bg-red-50 p-4 text-sm text-red-800" role="alert">{error}</p>}{notice && <p className="mt-6 rounded-md bg-emerald-50 p-4 text-sm text-emerald-900" role="status">{notice}</p>}<div className="mt-8 grid gap-5 sm:grid-cols-2">{plans.map(plan => <article className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm" key={plan.id}><h2 className="text-xl font-semibold">{plan.package.name}</h2>{plan.package.description && <p className="mt-2 text-sm text-slate-600">{plan.package.description}</p>}<p className="mt-5 text-2xl font-semibold">₹{(plan.offerPricePaise / 100).toFixed(2)} <span className="text-sm font-normal text-slate-500">for {plan.accessDurationDays} days</span></p>{plan.offerPricePaise < plan.regularPricePaise && <p className="mt-1 text-sm text-slate-500 line-through">₹{(plan.regularPricePaise / 100).toFixed(2)}</p>}{plan.billingMethods.includes("AUTO_RENEW") && <label className="mt-5 flex items-start gap-2 text-sm leading-5 text-slate-600"><input className="mt-1" type="checkbox" checked={autoPayConsent} onChange={event => setAutoPayConsent(event.target.checked)} /><span>I authorize AutoPay for this plan at the displayed price every 60 days until I cancel. I understand mandate authorization alone does not activate paid access.</span></label>}<div className="mt-5 flex flex-wrap gap-3">{plan.billingMethods.includes("ONE_TIME") && <button className="rounded-md bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-60" disabled={!!busy} onClick={() => void purchase(plan, "ONE_TIME")}>{busy === `${plan.id}:ONE_TIME` ? "Opening checkout…" : "Pay once"}</button>}{plan.billingMethods.includes("AUTO_RENEW") && <button className="rounded-md border border-emerald-700 px-4 py-2.5 text-sm font-semibold text-emerald-800 disabled:opacity-60" disabled={!!busy || !autoPayConsent} onClick={() => void purchase(plan, "AUTO_RENEW")}>{busy === `${plan.id}:AUTO_RENEW` ? "Opening checkout…" : "Continue with AutoPay"}</button>}</div></article>)}</div>{!plans.length && !error && <p className="mt-8 text-sm text-slate-600">No payment-enabled plans are available right now.</p>}<p className="mt-8 text-xs leading-5 text-slate-500">The 24-hour trial does not need payment details and does not convert automatically. All payments remain in Razorpay TEST mode while this integration is under verification.</p></main>;
}
