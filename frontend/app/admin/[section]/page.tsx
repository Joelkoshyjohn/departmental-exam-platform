import AdminSectionWorkspace from "../section-workspace";

export const instant = false;

const sections: Record<string, string> = {
  customers: "Customers",
  "question-bank": "Question bank",
  exams: "Exams",
  imports: "Import centre",
  review: "Review and publishing",
  reports: "Question reports",
  subscriptions: "Subscriptions",
  payments: "Payments",
  refunds: "Refunds",
  analytics: "Analytics",
  "audit-logs": "Audit logs",
  settings: "Settings",
};

export function generateStaticParams() {
  return Object.keys(sections).map((section) => ({ section }));
}

export default async function AdminSectionPage({ params }: PageProps<"/admin/[section]">) {
  const { section } = await params;
  return sections[section] ? <AdminSectionWorkspace section={section} /> : <p role="alert">Administrator section not found.</p>;
}
