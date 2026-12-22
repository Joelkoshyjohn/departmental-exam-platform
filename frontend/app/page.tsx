export default function Home() {
  return (
    <main className="min-h-screen bg-slate-50 text-slate-900">
      <nav className="border-b border-slate-200 bg-white"><div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-5"><span className="text-lg font-semibold tracking-tight">Kerala D.E. Platform</span><span className="text-sm text-slate-500">Departmental Examinations</span></div></nav>
      <section className="mx-auto max-w-6xl px-6 py-24 sm:py-32">
        <div className="max-w-3xl">
          <p className="mb-5 text-sm font-semibold uppercase tracking-[0.2em] text-emerald-700">Government of Kerala</p>
          <h1 className="text-4xl font-semibold tracking-tight sm:text-6xl">Departmental examinations, made simpler.</h1>
          <p className="mt-6 max-w-2xl text-lg leading-8 text-slate-600">A reliable digital foundation for examination notices, applications, assessments, and results.</p>
          <div className="mt-10 flex flex-wrap gap-4"><a className="rounded-md bg-emerald-700 px-5 py-3 text-sm font-semibold text-white transition hover:bg-emerald-800" href="#about">Explore the platform</a><a className="rounded-md border border-slate-300 bg-white px-5 py-3 text-sm font-semibold text-slate-700 transition hover:border-slate-400" href="mailto:support@example.gov.in">Contact support</a></div>
        </div>
        <div id="about" className="mt-24 grid gap-5 border-t border-slate-200 pt-8 sm:grid-cols-3"><div><h2 className="font-semibold">Clear access</h2><p className="mt-2 text-sm leading-6 text-slate-600">One place for departmental examination information and services.</p></div><div><h2 className="font-semibold">Built for trust</h2><p className="mt-2 text-sm leading-6 text-slate-600">A secure, accessible foundation designed for public service workflows.</p></div><div><h2 className="font-semibold">Coming online</h2><p className="mt-2 text-sm leading-6 text-slate-600">The platform is being prepared for its first examination services.</p></div></div>
      </section>
      <footer className="border-t border-slate-200 bg-white px-6 py-6 text-center text-sm text-slate-500">Kerala Departmental Examination Platform</footer>
    </main>
  );
}
