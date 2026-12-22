export default function AdminDashboardPage() {
  return (
    <section>
      <p className="text-sm font-semibold uppercase tracking-[0.16em] text-emerald-800">Admin dashboard</p>
      <h1 className="mt-3 text-3xl font-semibold tracking-tight">Administrator overview</h1>
      <div className="mt-8 rounded-lg border border-slate-200 bg-white p-6">
        <h2 className="font-semibold">Platform modules</h2>
        <p className="mt-2 text-sm leading-6 text-slate-600">
          Customer management, question bank, exams, subscriptions, analytics, and settings are not implemented yet. No sample records or metrics are shown.
        </p>
      </div>
    </section>
  );
}
