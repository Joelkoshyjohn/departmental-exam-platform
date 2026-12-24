import Link from "next/link";
import PublicPlans from "./public-plans";

const features = [
  { title: "Focused practice", text: "Practice by examination, paper or topic, one question at a time." },
  { title: "Learn from results", text: "Review server-scored attempts, revisit mistakes and track your progress." },
  { title: "Study in two languages", text: "Switch between English and Malayalam where verified content is available." },
];

export default function Home() {
  return <main className="flex-1 text-slate-900">
    <section className="relative isolate overflow-hidden bg-gradient-to-br from-blue-950 via-blue-800 to-blue-700 text-white">
      <div aria-hidden="true" className="absolute -right-16 -top-24 size-96 rounded-full border border-white/10" />
      <div aria-hidden="true" className="absolute -right-2 -top-10 size-64 rounded-full border border-white/10" />
      <div className="relative mx-auto grid max-w-7xl items-center gap-12 px-5 py-16 sm:px-8 sm:py-24 lg:grid-cols-[1.1fr_.9fr] lg:py-28">
        <div>
          <p className="inline-flex rounded-full border border-blue-200/40 bg-blue-200/10 px-4 py-2 text-sm font-semibold text-blue-100">Independent preparation for departmental examinations</p>
          <h1 className="mt-6 max-w-3xl text-4xl font-bold leading-tight tracking-tight sm:text-5xl lg:text-6xl">Prepare with a clear plan and steady progress.</h1>
          <p className="mt-6 max-w-2xl text-base leading-7 text-blue-100 sm:text-lg">Practice by subject, learn from your results and build a study routine that fits your day. Original practice questions are based on previous-year examination patterns.</p>
          <div className="mt-9 flex flex-wrap gap-3"><Link className="rounded-xl bg-white px-5 py-3 font-semibold text-blue-900 shadow-sm hover:bg-blue-50" href="/register">Create your account</Link><Link className="rounded-xl border border-white/50 px-5 py-3 font-semibold text-white hover:bg-white/10" href="/subscriptions">View plans</Link></div>
          <p className="mt-5 text-sm text-blue-100">Email verification is required. Free trial eligibility is checked securely by the platform.</p>
        </div>
        <div className="rounded-3xl border border-white/20 bg-white/10 p-5 shadow-2xl backdrop-blur sm:p-7">
          <div className="flex items-center justify-between"><p className="text-sm font-semibold text-blue-100">Your study workspace</p><span aria-hidden="true" className="rounded-full bg-blue-300/20 px-3 py-1 text-xs font-semibold text-blue-100">English · മലയാളം</span></div>
          <div className="mt-5 space-y-3"><div className="rounded-2xl bg-white p-5 text-slate-900"><p className="text-sm text-slate-500">Choose a study area</p><p className="mt-2 text-xl font-bold">Examination workspaces</p><p className="mt-4 rounded-xl bg-blue-50 p-3 text-sm leading-6 text-blue-950">Your activity and progress are based on your own completed attempts.</p></div><div className="grid grid-cols-2 gap-3"><div className="rounded-2xl bg-blue-950/40 p-4"><p className="text-xs text-blue-100">Study tools</p><p className="mt-1 font-semibold">Practice · Mock exams</p></div><div className="rounded-2xl bg-blue-950/40 p-4"><p className="text-xs text-blue-100">Revision</p><p className="mt-1 font-semibold">Bookmarks · Mistakes</p></div></div></div>
        </div>
      </div>
    </section>
    <section className="mx-auto max-w-7xl px-5 py-16 sm:px-8 lg:py-20"><div className="max-w-2xl"><p className="text-sm font-bold uppercase tracking-[.16em] text-blue-700">A practical way to prepare</p><h2 className="mt-3 text-3xl font-bold tracking-tight text-slate-950">Study at your own pace</h2></div><div className="mt-8 grid gap-4 md:grid-cols-3">{features.map((feature, index) => <article className="rounded-2xl border border-blue-100 bg-white p-6 shadow-sm" key={feature.title}><span aria-hidden="true" className="grid size-10 place-items-center rounded-xl bg-blue-50 font-bold text-blue-800">0{index + 1}</span><h3 className="mt-5 text-lg font-bold">{feature.title}</h3><p className="mt-2 leading-6 text-slate-600">{feature.text}</p></article>)}</div></section>
    <section className="bg-white py-16"><div className="mx-auto max-w-7xl px-5 sm:px-8"><div className="flex flex-wrap items-end justify-between gap-4"><div><p className="text-sm font-bold uppercase tracking-[.16em] text-blue-700">Configured by administrators</p><h2 className="mt-3 text-3xl font-bold tracking-tight">Examination plans</h2></div><Link className="font-semibold text-blue-800 hover:underline" href="/subscriptions">See pricing and terms <span aria-hidden="true">→</span></Link></div><PublicPlans /></div></section>
    <section className="mx-auto max-w-7xl px-5 py-16 sm:px-8"><div className="rounded-3xl bg-blue-50 p-7 sm:p-10"><h2 className="text-2xl font-bold">A few questions before you begin?</h2><div className="mt-5 grid gap-4 md:grid-cols-2"><details className="rounded-xl bg-white p-5"><summary className="cursor-pointer font-semibold">Can I try the platform before paying?</summary><p className="mt-3 text-sm leading-6 text-slate-600">A 24-hour trial may be available for one package. Email and mobile verification and previous trial history determine eligibility. No payment details are required and the trial does not convert automatically.</p></details><details className="rounded-xl bg-white p-5"><summary className="cursor-pointer font-semibold">Are all past examination papers reproduced here?</summary><p className="mt-3 text-sm leading-6 text-slate-600">Original practice content is distinguished from reproduced papers. Reproduced material is published only where its source and reproduction permission are recorded.</p></details><details className="rounded-xl bg-white p-5"><summary className="cursor-pointer font-semibold">Can I study in Malayalam?</summary><p className="mt-3 text-sm leading-6 text-slate-600">You can choose English or Malayalam for questions where that language content is available.</p></details><details className="rounded-xl bg-white p-5"><summary className="cursor-pointer font-semibold">How are mock exam results calculated?</summary><p className="mt-3 text-sm leading-6 text-slate-600">The backend scores submitted attempts using the paper’s configured scoring rules.</p></details></div><Link className="mt-6 inline-block font-semibold text-blue-800 hover:underline" href="/support">Contact and support information <span aria-hidden="true">→</span></Link></div></section>
  </main>;
}
