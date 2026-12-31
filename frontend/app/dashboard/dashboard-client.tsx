"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { api, ApiError, formatDate } from "../../lib/api";
import { useLanguage } from "../language-provider";

type Attempt = { id: string; examId: string; mode: string; completedAt?: string; accuracyPercent?: string | number | null };
type Page<T> = { items: T[]; total: number; summary?: { completedPapers: number; accuracyPercent: number | null } };
type Plan = { id: string; package: { code: string; name: string }; accessDurationDays: number };
type Exam = { id: string; name: string };
type Billing = {
  subscriptions: { id: string; status: string; accessEndsAt: string | null; plan: { package: { name: string } } }[];
  entitlements: { id: string; status: string; startsAt: string; endsAt: string; exam?: { name: string }; category?: { name: string } }[];
  trial?: { expiresAt: string } | null;
};
type Notice = { id: string; title: string; message: string };
type DashboardData = {
  name: string; exams: Exam[]; plans: Plan[]; history: Page<Attempt>; open: Attempt[];
  billing: Billing | null; notices: Notice[]; billingError: boolean; planError: boolean; now: number;
};

export default function DashboardClient() {
  const router = useRouter();
  const { language } = useLanguage();
  const [data, setData] = useState<DashboardData | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const { user } = await api<{ user: { name: string; role: string; emailVerifiedAt: string | null } }>("/auth/me");
        if (!active) return;
        if (user.role !== "CUSTOMER") {
          router.replace(["ADMIN", "SUPER_ADMIN"].includes(user.role) ? "/admin" : "/");
          return;
        }
        const [catalog, history, resumable] = await Promise.all([
          api<{ exams: Exam[] }[]>("/examinations/catalog"),
          api<Page<Attempt>>("/examination-attempts?page=1&pageSize=5"),
          api<Page<Attempt>>("/examination-attempts?status=IN_PROGRESS&pageSize=3"),
        ]);
        const [plans, billing, notices] = await Promise.allSettled([
          api<Plan[]>("/public/subscriptions/plans"),
          user.emailVerifiedAt ? api<Billing>("/subscriptions/me") : Promise.resolve(null),
          user.emailVerifiedAt ? api<Page<Notice>>("/subscriptions/notifications?pageSize=3") : Promise.resolve(null),
        ]);
        if (active) setData({
          name: user.name, exams: catalog.flatMap(group => group.exams), plans: plans.status === "fulfilled" ? plans.value : [], history, open: resumable.items, now: Date.now(),
          billing: billing?.status === "fulfilled" ? billing.value : null,
          notices: notices.status === "fulfilled" ? notices.value?.items ?? [] : [],
          billingError: billing?.status === "rejected" || notices?.status === "rejected",
          planError: plans.status === "rejected",
        });
      } catch (reason) {
        if (!active) return;
        if (reason instanceof ApiError && reason.status === 401) router.replace("/login?next=%2Fdashboard");
        else setError("We couldn’t load your dashboard. Please try again.");
      }
    }
    void load();
    return () => { active = false; };
  }, [router]);

  if (!data) return <main className="mx-auto w-full max-w-6xl p-6" role={error ? "alert" : "status"}>{error || "Loading your dashboard…"}{error && <button className="ml-3 font-semibold text-blue-800 underline" onClick={() => location.reload()} type="button">Retry</button>}</main>;
  const { now } = data;
  const current = data.billing?.subscriptions.filter(item => item.accessEndsAt && Date.parse(item.accessEndsAt) > now && ["ACTIVE", "CANCELLED"].includes(item.status)) ?? [];
  const access = data.billing?.entitlements?.filter(item => item.status === "ACTIVE" && Date.parse(item.startsAt) <= now && Date.parse(item.endsAt) > now) ?? [];
  const examName = (id: string) => data.exams.find(exam => exam.id === id)?.name;
  const trialEndsAt = data.billing?.trial?.expiresAt;

  return (
    <main className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-7 sm:py-9">
      <header className="workspace-hero customer-welcome">
        <h1>{language === "ml" ? "സ്വാഗതം" : "Welcome"}, {data.name}</h1>
        <p className="mt-2 text-blue-100">{data.open.length ? "Pick up where you left off." : "Choose an examination to get started."}</p>
        <Link className="premium-button premium-button--light mt-5" href={data.open[0] ? `/attempts/${data.open[0].id}` : "/examinations"}>{data.open.length ? "Resume studying" : "Browse examinations"}</Link>
      </header>
      <dl className="catalog-metrics" aria-label="Your study progress">
        <div className="study-panel"><dt className="text-sm text-slate-600">Finished attempts</dt><dd className="mt-1 text-2xl font-bold">{data.history.total}</dd></div>
        <div className="study-panel"><dt className="text-sm text-slate-600">Completed papers</dt><dd className="mt-1 text-2xl font-bold">{data.history.summary?.completedPapers ?? "—"}</dd></div>
        <div className="study-panel"><dt className="text-sm text-slate-600">Overall accuracy</dt><dd className="mt-1 text-2xl font-bold">{data.history.summary?.accuracyPercent != null ? `${data.history.summary.accuracyPercent}%` : "—"}</dd></div>
      </dl>
      <div className="mt-6 grid gap-5 xl:grid-cols-[1.25fr_1fr]">
        <div className="space-y-5">
          <section className="study-panel">
            <h2>{data.open.length ? "Continue studying" : "Your first study session"}</h2>
            {data.open.length ? <ul className="mt-3 divide-y divide-blue-100">{data.open.map(item => <li className="py-3" key={item.id}><Link className="font-semibold text-blue-800 underline" href={`/attempts/${item.id}`}>Resume {item.mode === "MOCK" ? "mock examination" : "practice"}</Link>{examName(item.examId) && <p className="mt-1 text-sm text-slate-600">{examName(item.examId)}</p>}</li>)}</ul> : <div className="dashboard-first-session"><p>{data.exams.length ? "Choose an examination below. Its workspace will show the papers and practice modes currently available to you." : "Study workspaces will appear when examinations are added. You can browse the available packages below."}</p>{data.exams.length > 0 && <div className="dashboard-exam-choices">{data.exams.slice(0, 3).map(exam => <Link href={`/examinations/${exam.id}`} key={exam.id}>{exam.name}<span aria-hidden="true">→</span></Link>)}</div>}</div>}
            <div className="mt-4 flex flex-wrap gap-3 text-sm font-semibold text-blue-800">
              <Link className="underline" href="/examinations?view=practice">Find practice</Link>
              <Link className="underline" href="/revision/mistakes">Review mistakes</Link>
              <Link className="underline" href="/revision/bookmarks">Open bookmarks</Link>
            </div>
          </section>
          <section className="study-panel">
            <h2>Recent study activity</h2>
            {data.history.items.length ? <ul className="mt-3 divide-y divide-blue-100">{data.history.items.map(item => <li className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm" key={item.id}><Link className="font-semibold text-blue-800 underline" href={`/results/${item.id}`}>{examName(item.examId) || (item.mode === "MOCK" ? "Mock examination" : "Practice")}</Link><span className="text-slate-600">{formatDate(item.completedAt)}</span></li>)}</ul> : <p className="mt-3 text-sm text-slate-600">No completed examinations yet.</p>}
          </section>
        </div>
        <div className="space-y-5">
          <section className="study-panel" id="my-examinations">
            <h2>My examinations</h2>
            {data.billingError && <p className="mt-2 text-sm text-red-800" role="alert">Some billing information couldn’t be loaded. Open Subscriptions to retry.</p>}
            {!current.length && !access.length && !data.billingError && <p className="mt-2 text-sm text-slate-600">No active subscriptions to show.</p>}
            {current.map(item => <p className="mt-2 text-sm" key={item.id}>{item.plan.package.name} <strong>· Until {formatDate(item.accessEndsAt)}</strong></p>)}
            {access.map(item => <p className="mt-2 text-sm" key={item.id}>{item.exam?.name ?? item.category?.name} · Until {formatDate(item.endsAt)}</p>)}
            {trialEndsAt && Date.parse(trialEndsAt) > now && <p className="mt-3 text-sm text-slate-600">Your trial ends {formatDate(trialEndsAt)}.</p>}
          </section>
          <section className="study-panel">
            <h2>Examination packages</h2>
            <ul className="mt-3 divide-y divide-blue-100">{data.plans.map(plan => <li className="py-1 text-sm" key={plan.id}><Link className="dashboard-package-link" href={`/examinations/packages/${encodeURIComponent(plan.package.code)}`}><span className="font-semibold">{plan.package.name}</span><span className="text-slate-600">{plan.accessDurationDays} days <span aria-hidden="true">→</span></span></Link></li>)}</ul>
            {data.planError ? <p className="mt-2 text-sm text-red-800" role="alert">Plans couldn’t be loaded. Open Subscriptions to retry.</p> : data.plans.length ? <Link className="mt-3 inline-block text-sm font-semibold text-blue-800 underline" href="/subscriptions">Compare plans</Link> : <p className="mt-2 text-sm text-slate-600">No plans are currently available.</p>}
          </section>
          <section className="study-panel scroll-mt-24" id="notifications"><h2>Notifications</h2>
            {data.notices.length ? <ul className="mt-3 space-y-3 text-sm">{data.notices.map(notice => <li key={notice.id}><strong>{notice.title}</strong><p className="text-slate-600">{notice.message}</p></li>)}</ul>
              : <p className="mt-2 text-sm text-slate-600">{data.billingError ? "Billing notifications are temporarily unavailable." : "No recent billing notifications."}</p>}
          </section>
        </div>
      </div>
    </main>
  );
}
