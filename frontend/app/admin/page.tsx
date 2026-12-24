import AdminDashboard from "./dashboard";

export const instant = false;

export default function AdminDashboardPage() { return <AdminDashboard api={process.env.NEXT_PUBLIC_AUTH_API_URL ?? process.env.AUTH_API_URL ?? "http://localhost:4000"} />; }
