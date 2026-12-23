import Link from "next/link";

export default function Home() {
  return (
    <main className="flex-1 bg-slate-50 text-slate-900">
      <nav className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-6 py-5">
          <Link className="text-lg font-semibold tracking-tight" href="/">Departmental Exam Preparation Platform</Link>
          <div className="flex items-center gap-5"><Link className="text-sm font-medium text-emerald-700 hover:underline" href="/subscriptions">Plans</Link><Link className="text-sm font-medium text-emerald-700 hover:underline" href="/about">About</Link></div>
        </div>
      </nav>
      <section className="mx-auto max-w-6xl px-6 py-24 sm:py-32">
        <div className="max-w-3xl">
          <p className="mb-5 text-sm font-semibold uppercase tracking-[0.2em] text-emerald-700">Independent exam preparation</p>
          <h1 className="text-4xl font-semibold tracking-tight sm:text-6xl">Prepare for departmental examinations with clarity.</h1>
          <p className="mt-6 max-w-2xl text-lg leading-8 text-slate-600">Original practice content is based on previous-year examination patterns. Any reproduced previous-year paper is identified separately and published only after its source and reproduction permission are recorded.</p>
          <div className="mt-10 flex flex-wrap gap-4">
            <Link className="rounded-md bg-emerald-700 px-5 py-3 text-sm font-semibold text-white transition hover:bg-emerald-800" href="/about">Learn about the platform</Link>
            <Link className="rounded-md border border-slate-300 bg-white px-5 py-3 text-sm font-semibold text-slate-700 transition hover:border-slate-400" href="/login">Sign in</Link>
          </div>
        </div>
      </section>
    </main>
  );
}
