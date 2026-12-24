"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { useRouter } from "next/navigation";
import { api, ApiError, formatDate } from "../../lib/api";
import { useLanguage } from "../language-provider";
import PasswordChange from "./password-change";

type Profile = { user: { id: string; name: string; email: string; emailVerifiedAt?: string | null; role: string } };
type Plan = { id: string; package: { id: string; name: string }; trialAvailable: boolean; trialDurationHours: number };
type Mine = { trial?: { expiresAt: string } | null; mobileVerifiedAt?: string | null; subscriptions: Array<{ id: string; status: string; billingMode: string; accessEndsAt?: string | null; cancelAtPeriodEnd?: boolean; plan: { package: { name: string } } }> };
export default function AccountPage() { const router = useRouter(); const { language, setLanguage } = useLanguage(); const ml = language === "ml"; const [profile, setProfile] = useState<Profile["user"] | null>(null); const [mine, setMine] = useState<Mine | null>(null); const [plans, setPlans] = useState<Plan[]>([]); const [phone, setPhone] = useState(""); const [code, setCode] = useState(""); const [message, setMessage] = useState(""); const [error, setError] = useState(""); const [busy, setBusy] = useState(false); const [loading, setLoading] = useState(true);
  async function load() { const [me, billing, currentPlans] = await Promise.all([api<Profile>("/auth/me"), api<Mine>("/subscriptions/me"), api<Plan[]>("/subscriptions/plans")]); setProfile(me.user); setMine(billing); setPlans(currentPlans); }
  useEffect(() => {
    let active = true;
    async function loadProfile() {
      try {
        const { user } = await api<Profile>("/auth/me");
        if (!active) return;
        if (user.role !== "CUSTOMER") { router.replace("/"); return; }
        setProfile(user);
        if (user.emailVerifiedAt) {
          const [billing, currentPlans] = await Promise.all([api<Mine>("/subscriptions/me"), api<Plan[]>("/public/subscriptions/plans")]);
          if (active) { setMine(billing); setPlans(currentPlans); }
        }
      } catch (reason) {
        if (!active) return;
        if (reason instanceof ApiError && reason.status === 401) router.replace("/login?next=%2Faccount");
        else setError(reason instanceof Error ? reason.message : "Account information could not be loaded.");
      } finally { if (active) setLoading(false); }
    }
    void loadProfile();
    return () => { active = false; };
  }, [router]);
  async function sendVerification() {
    if (!profile) return;
    setBusy(true); setError(""); setMessage("");
    try {
      await api("/auth/resend-verification", { method: "POST", body: JSON.stringify({ email: profile.email }) });
      setMessage("Check your inbox for a verification link. If it doesn't arrive, check spam or try again later.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "We couldn't send a verification link.");
    } finally { setBusy(false); }
  }
  async function requestOtp(event: FormEvent) { event.preventDefault(); setBusy(true); setError(""); setMessage(""); try { await api("/subscriptions/mobile/verification", { method: "POST", body: JSON.stringify({ phoneNumber: phone }) }); setMessage("If mobile verification is configured for this environment, a code has been sent."); } catch (reason) { setError(reason instanceof Error ? reason.message : "Verification request failed."); } finally { setBusy(false); } }
  async function confirmOtp(event: FormEvent) { event.preventDefault(); setBusy(true); setError(""); try { await api("/subscriptions/mobile/verification/confirm", { method: "POST", body: JSON.stringify({ phoneNumber: phone, code }) }); setCode(""); await load(); setMessage("Mobile verification completed."); } catch (reason) { setError(reason instanceof Error ? reason.message : "Verification code was not accepted."); } finally { setBusy(false); } }
  async function activateTrial(plan: Plan) { setBusy(true); setError(""); setMessage(""); try { await api("/subscriptions/trial", { method: "POST", body: JSON.stringify({ packageId: plan.package.id }) }); await load(); setMessage("Your trial has started. It will not convert to a paid plan automatically."); } catch (reason) { setError(reason instanceof Error ? reason.message : "Trial could not be activated."); } finally { setBusy(false); } }
  if (loading) return <main className="mx-auto max-w-5xl flex-1 px-5 py-12">Loading account…</main>;
  return <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-9 sm:px-6"><p className="text-sm font-bold uppercase tracking-widest text-blue-700">Customer account</p><h1 className="mt-2 text-3xl font-bold">Account and access</h1>{error && <p role="alert" className="mt-5 rounded-xl bg-red-50 p-4 text-red-800">{error}</p>}{message && <p role="status" className="mt-5 rounded-xl bg-blue-50 p-4 text-blue-950">{message}</p>}
    <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><h2 className="text-xl font-bold">Profile and email</h2>{profile && <dl className="mt-4 grid gap-4 sm:grid-cols-2"><div><dt className="text-xs font-semibold uppercase text-slate-500">Name</dt><dd className="mt-1 font-medium">{profile.name}</dd></div><div><dt className="text-xs font-semibold uppercase text-slate-500">Email</dt><dd className="mt-1 font-medium">{profile.email}</dd></div><div><dt className="text-xs font-semibold uppercase text-slate-500">Email verification</dt><dd className="mt-1 font-medium">{profile.emailVerifiedAt ? `Verified ${formatDate(profile.emailVerifiedAt)}` : "Not verified"}</dd></div></dl>}{profile && !profile.emailVerifiedAt && <div className="mt-4"><p className="text-sm text-slate-600">Verify your email to reset a forgotten password, check trial eligibility or use checkout.</p><button className="mt-3 font-semibold text-blue-800 underline" disabled={busy} onClick={() => void sendVerification()} type="button">Send verification link</button></div>}</section>
    {profile && <PasswordChange />}
    {profile?.emailVerifiedAt && <section className="mt-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><h2 className="text-xl font-bold">Mobile verification</h2><p className="mt-2 text-sm text-slate-600">{mine?.mobileVerifiedAt ? `Verified ${formatDate(mine.mobileVerifiedAt)}.` : "Verify a mobile number to qualify for trial eligibility."}</p>{!mine?.mobileVerifiedAt && <form className="mt-4 grid gap-3 sm:grid-cols-[1fr_auto]" onSubmit={requestOtp}><label className="text-sm font-semibold">Phone number, including country code<input autoComplete="tel" className="mt-2 w-full rounded-xl border border-slate-300 px-4 py-3 font-normal" onChange={event => setPhone(event.target.value)} placeholder="+91…" required value={phone} /></label><button className="self-end rounded-xl border border-blue-300 px-4 py-3 font-semibold text-blue-900 disabled:opacity-50" disabled={busy}>Send verification code</button></form>}{!mine?.mobileVerifiedAt && <form className="mt-3 flex flex-wrap gap-3" onSubmit={confirmOtp}><label className="sr-only" htmlFor="otp-code">Six digit verification code</label><input className="min-w-48 rounded-xl border border-slate-300 px-4 py-3" id="otp-code" inputMode="numeric" maxLength={6} onChange={event => setCode(event.target.value)} pattern="\d{6}" placeholder="6-digit code" required value={code} /><button className="rounded-xl bg-blue-700 px-4 py-3 font-semibold text-white disabled:opacity-50" disabled={busy || !phone}>Confirm mobile</button></form>}</section>}
    <section className="mt-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><div className="flex flex-wrap items-center justify-between gap-3"><h2 className="text-xl font-bold">Language preference</h2><button className="rounded-xl border border-slate-300 px-4 py-2 font-semibold" onClick={() => setLanguage(ml ? "en" : "ml")} type="button">{ml ? "Switch to English" : "മലയാളത്തിലേക്ക് മാറുക"}</button></div><p className="mt-2 text-sm text-slate-600">Saved on this device.</p></section>
    <section className="mt-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><h2 className="text-xl font-bold">Subscriptions and trial</h2>{mine?.trial && <p className="mt-3 rounded-xl bg-blue-50 p-3 text-sm">Trial ends {formatDate(mine.trial.expiresAt)}. It will not convert automatically.</p>}<div className="mt-4 grid gap-3 sm:grid-cols-2">{mine?.subscriptions.map(subscription => <article className="rounded-xl bg-slate-50 p-4" key={subscription.id}><h3 className="font-semibold">{subscription.plan.package.name}</h3><p className="mt-1 text-sm text-slate-600">{subscription.status} · {subscription.billingMode}{subscription.accessEndsAt ? ` · access until ${formatDate(subscription.accessEndsAt)}` : ""}</p></article>)}</div><h3 className="mt-5 font-semibold">Eligible payment-free trials</h3>{plans.filter(plan => plan.trialAvailable).map(plan => <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 p-4" key={plan.id}><span><span className="block font-semibold">{plan.package.name}</span><span className="text-sm text-slate-600">{plan.trialDurationHours} hours, if eligible. No automatic paid conversion.</span></span><button className="rounded-xl bg-blue-700 px-4 py-2 font-semibold text-white disabled:opacity-50" disabled={busy || !mine?.mobileVerifiedAt || Boolean(mine.trial)} onClick={() => void activateTrial(plan)} type="button">Start trial</button></div>)}<Link className="mt-5 inline-block font-semibold text-blue-800 hover:underline" href="/subscriptions">Payments, receipts and renewal management →</Link></section>
  </main>;
}
