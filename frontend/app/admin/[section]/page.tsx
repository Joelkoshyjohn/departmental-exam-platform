import SubscriptionAdmin from "../subscriptions-admin";

const sections: Record<string, string> = {
  customers: "Customers",
  "question-bank": "Question bank",
  exams: "Exams",
  subscriptions: "Subscriptions",
  analytics: "Analytics",
  settings: "Settings",
};

export function generateStaticParams() {
  return Object.keys(sections).map((section) => ({ section }));
}

export default async function AdminSectionPage({ params }: PageProps<"/admin/[section]">) {
  const { section } = await params;
  if (section === "subscriptions") return <SubscriptionAdmin api={process.env.AUTH_API_URL ?? "http://localhost:4000"} />;
  const title = sections[section] ?? "Admin module";
  return (
    <section>
      <p className="text-sm font-semibold uppercase tracking-[0.16em] text-emerald-800">Administrator</p>
      <h1 className="mt-3 text-3xl font-semibold tracking-tight">{title}</h1>
      <div className="mt-8 rounded-lg border border-slate-200 bg-white p-6">
        <p className="text-sm leading-6 text-slate-600">This module is not implemented yet. No sample records or metrics are available.</p>
      </div>
    </section>
  );
}
