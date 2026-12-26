"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { api, formatDate } from "../../lib/api";
import { money, type Plan } from "../public-plans";

type Category = { code: string; name: string };
type Exam = { id: string; code: string; name: string; categoryCode?: string; subjects: { id: string; code?: string; name: string; papers: { id: string; questionCount: number }[] }[] };
type Group = Category & { categories?: Category[]; exams: Exam[] };
type Activity = { id: string; mode: string; status: string; updatedAt: string };
type WorkspaceStats = {
  availablePapers?: number; availableQuestions?: number; completedPapers?: number;
  accuracyPercent?: number; completionPercent?: number; correctAnswers?: number; incorrectAnswers?: number; recentActivity?: Activity[];
};
type Progress = { stats: WorkspaceStats; exams: { exam: { id: string }; stats: WorkspaceStats }[] };
const ACCOUNT_TEST = "ACCOUNT_TEST_HIGHER_LOWER";
const accountTestCategories = { KSR_HIGHER: "ACCOUNTS_TEST_HIGHER", KSR_LOWER: "ACCOUNTS_TEST_LOWER" } as const;
const referenceSubjects = [
  { code: "KSR", name: "Kerala Service Rules", categories: ["KSR_HIGHER", "KSR_LOWER"] },
  { code: "KFC", name: "Kerala Financial Code", categories: ["KFC"] },
  { code: "KTC", name: "Kerala Treasury Code", categories: ["KTC"] },
  { code: "ACCOUNTS_AUDIT", name: "Introduction to Indian Accounts and Audit", categories: ["ACCOUNTS_AUDIT"] },
];
const workspaceLink = (code: string) => `/examinations/workspaces/${encodeURIComponent(code)}`;

export default function WorkspaceDirectory({ code, kind }: { code: string; kind: "package" | "category" }) {
  const key = code.toUpperCase();
  const [data, setData] = useState<{ catalog: Group[]; plan?: Plan } | null>(null);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    let active = true;
    const catalog = api<Group[]>("/public/examinations/catalog");
    const plans = kind === "package" ? api<Plan[]>("/public/subscriptions/plans") : Promise.resolve([]);
    void Promise.all([catalog, plans]).then(([catalog, plans]) => {
      if (active) setData({ catalog, plan: plans.find(plan => plan.package.code.toUpperCase() === key) });
    }).catch(() => { if (active) setError(true); });
    if (kind === "category" && /^[A-Z0-9_-]+$/.test(key)) {
      void api<Progress>(`/examination-workspaces/${key}`).then(value => { if (active) setProgress(value); }).catch(() => {});
    }
    return () => { active = false; };
  }, [key, kind]);

  if (!data) return <main className="catalog-workspace" role={error ? "alert" : "status"}>
    {error ? <>This workspace could not be loaded. <button className="font-semibold text-blue-800 underline" onClick={() => location.reload()} type="button">Retry</button></> : "Loading study workspace…"}
  </main>;

  const { catalog, plan } = data;
  const allExams = catalog.flatMap(group => group.exams.map(exam => ({
    ...exam, categoryCode: exam.categoryCode ?? group.code,
  })));
  const groups = catalog.flatMap<Group>(group => [
    { ...group },
    ...(group.categories ?? []).filter(category => category.code !== group.code).map(category => ({
      ...category, exams: group.exams.filter(exam => exam.categoryCode === category.code),
    })),
  ]);
  for (const [level, accountCategory] of Object.entries(accountTestCategories)) {
    const matches = allExams.filter(exam => exam.categoryCode === accountCategory)
      .map(exam => ({ ...exam, subjects: exam.subjects.filter(subject => subject.code === "KSR") }))
      .filter(exam => exam.subjects.length);
    for (const group of groups.filter(group => group.code === level || group.code === "KSR")) {
      group.exams = [...group.exams, ...matches];
    }
  }
  const group = groups.find(group => group.code === key);
  const missing = kind === "package" ? !plan : !group;
  if (missing) return <main className="catalog-workspace"><h1 className="text-2xl font-bold">Workspace unavailable</h1><p className="mt-2">This examination or package is missing from the current catalog.</p><Link className="premium-button premium-button--blue mt-5" href="/examinations">Browse examinations</Link></main>;

  const examIds = new Set(plan?.exams.map(exam => exam.id));
  const categoryCodes = new Set(plan?.categories.map(category => category.code));
  const exams = kind === "category" ? group?.exams ?? [] : allExams.filter(exam => examIds.has(exam.id) || categoryCodes.has(exam.categoryCode));
  const isAccountTest = kind === "package" && key === ACCOUNT_TEST;
  const title = isAccountTest ? "Account Test workspace" : key === "KSR" ? "Kerala Service Rules" : plan?.package.name ?? group?.name;
  const accountTestKsr = (key === "KSR" || key in accountTestCategories) && exams.some(exam =>
    Object.values(accountTestCategories).some(category => category === exam.categoryCode));
  const overview = accountTestKsr ? undefined : progress?.stats;
  const samplePapers = exams.flatMap(exam => exam.subjects.flatMap(subject => subject.papers));
  const activity = progress?.exams.flatMap(item => item.stats.recentActivity ?? [])
    .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt)).slice(0, 5) ?? [];

  return <main className="catalog-workspace">
    <nav aria-label="Workspace breadcrumb" className="mb-4 text-sm"><Link className="font-semibold text-blue-800 underline" href="/examinations">Examination catalog</Link>{key.startsWith("KSR_") && <> <span aria-hidden="true">/</span> <Link className="font-semibold text-blue-800 underline" href={workspaceLink("KSR")}>Kerala Service Rules</Link></>}</nav>
    <header className="workspace-hero catalog-workspace-hero">
      <div><h1>{title}</h1><p className="mt-3 max-w-2xl text-blue-100">{plan?.package.description || (plan ? "Explore the categories and examinations configured for this package." : "Browse available papers, choose a study mode and revisit your progress.")}</p></div>
      {plan && <div className="catalog-workspace-price"><strong>{money(plan.offerAvailable ? plan.offerPricePaise : plan.regularPricePaise)}</strong><span>{plan.accessDurationDays} days of access</span><Link className="premium-button premium-button--light" href="/subscriptions#plans">View plans and trial eligibility</Link></div>}
    </header>
    {key === "KSR" && <nav aria-label="KSR study tools" className="catalog-shortcuts">
      <a href="#overview">Overview</a><Link href={workspaceLink("KSR_HIGHER")}>Higher examination</Link><Link href={workspaceLink("KSR_LOWER")}>Lower examination</Link>
      <a href="#available-examinations">Previous-year papers</a><a href="#available-examinations">Random practice</a><a href="#available-examinations">Topic-wise practice</a><a href="#available-examinations">Timed mock examinations</a>
      <Link href="/revision/mistakes">Mistake practice</Link><Link href="/revision/bookmarks">Bookmarks</Link><Link href="/results">Attempt history and analytics</Link>
    </nav>}
    <section className="catalog-metrics" id="overview" aria-label="Workspace progress">
      <Metric label={overview ? "Available papers" : "Papers with free samples"} value={overview?.availablePapers ?? samplePapers.length} />
      <Metric label={overview ? "Available questions" : "Published sample questions"} value={overview?.availableQuestions ?? samplePapers.reduce((sum, paper) => sum + paper.questionCount, 0)} />
      <Metric label="Completed papers" value={overview?.completedPapers ?? "—"} />
      <Metric label="Accuracy" value={overview && (overview.correctAnswers ?? 0) + (overview.incorrectAnswers ?? 0) > 0 ? `${overview.accuracyPercent}%` : "—"} />
      <Metric label="Learning progress" value={overview?.availableQuestions ? `${overview.completionPercent}%` : "—"} />
    </section>
    {isAccountTest && <section className="mt-7" aria-labelledby="account-test-subjects">
      <h2 className="text-xl font-bold" id="account-test-subjects">Account Test subject workspaces</h2>
      <div className="catalog-card-grid">{referenceSubjects.map(subject => {
        const match = groups.find(group => group.code === subject.code);
        const papers = match?.exams.flatMap(exam => exam.subjects.flatMap(item => item.papers)) ?? [];
        const included = subject.categories.every(category => categoryCodes.has(category))
          || (!!match?.exams.length && match.exams.every(exam => examIds.has(exam.id) || (exam.categoryCode !== undefined && categoryCodes.has(exam.categoryCode))));
        return <article className="study-panel catalog-card" key={subject.code}><h3>{subject.name}</h3>
          <p className="text-sm text-slate-600">{papers.length} sample papers · {papers.reduce((count, paper) => count + paper.questionCount, 0)} sample questions</p>
          <p className="text-sm text-slate-600">{included ? "Included in this package" : "Separate catalog category"}. {match?.exams.length ? "Open the workspace to see your progress." : "Study content has not been configured."}</p>
          {match && <Link className="premium-button premium-button--soft" href={workspaceLink(match.code)}>Open {subject.name} workspace</Link>}
        </article>;
      })}</div>
    </section>}
    {(plan?.categories.length || key === "KSR") ? <section className="mt-7" aria-labelledby="workspace-levels">
      <h2 className="text-xl font-bold" id="workspace-levels">{key === "KSR" ? "Examination levels" : "Configured package categories"}</h2>
      <div className="catalog-card-grid">{(plan?.categories ?? (group?.categories ?? [])).map(category => <article className="study-panel catalog-card" key={category.code}>
        <h3>{category.name}</h3><p className="text-sm text-slate-600">{groups.find(item => item.code === category.code)?.exams.length ?? 0} examinations configured</p>
        <Link className="premium-button premium-button--soft" href={workspaceLink(category.code)}>Open {category.name}</Link>
      </article>)}</div>
    </section> : null}
    <section className="mt-7" id="available-examinations" aria-labelledby="workspace-exams">
      <h2 className="text-xl font-bold" id="workspace-exams">Examinations and papers</h2>
      {!exams.length && <p className="study-panel mt-3 text-slate-700">No examinations are configured in this workspace yet. Papers and practice will appear as content becomes available.</p>}
      <div className="catalog-card-grid">{exams.map(exam => {
        const ksrSubject = accountTestKsr ? exam.subjects.find(subject => subject.code === "KSR") : undefined;
        const paperHref = `/examinations/${exam.id}${ksrSubject ? `?subjectId=${encodeURIComponent(ksrSubject.id)}` : ""}#papers`;
        return <article className="study-panel catalog-card" key={exam.id}>
          <h3>{exam.name}</h3><p className="text-sm text-slate-600">{exam.subjects.map(subject => subject.name).join(" · ") || "No subjects configured yet"}</p>
          <div className="flex flex-wrap gap-2"><Link className="premium-button premium-button--blue" href={paperHref}>Browse papers</Link>{!ksrSubject && <Link className="premium-button premium-button--soft" href={`/examinations/${exam.id}#practice`}>Practice and mock exams</Link>}</div>
        </article>;
      })}</div>
    </section>
    {kind === "category" && !accountTestKsr && <section className="study-panel mt-7"><h2>Recent study activity</h2>
      {!progress && <p className="mt-2 text-sm text-slate-600"><Link className="font-semibold text-blue-800 underline" href={`/login?next=${encodeURIComponent(workspaceLink(key))}`}>Sign in</Link> to view your progress when study content is available.</p>}
      {progress && !activity.length && <p className="mt-2 text-sm text-slate-600">No recent study activity.</p>}
      <ul className="mt-2 divide-y divide-blue-100">{activity.map(attempt => <li className="py-2 text-sm" key={attempt.id}><Link className="font-semibold text-blue-800 underline" href={attempt.status === "IN_PROGRESS" ? `/attempts/${attempt.id}` : `/results/${attempt.id}`}>{attempt.mode.toLowerCase()} · {formatDate(attempt.updatedAt)}</Link></li>)}</ul>
    </section>}
  </main>;
}

function Metric({ label, value }: { label: string; value: string | number }) {
  return <div className="study-panel"><p className="text-sm text-slate-600">{label}</p><p className="mt-1 text-2xl font-bold tabular-nums">{value}</p></div>;
}
