import AdminShell from "./admin-shell";

export default function AdminLayout({ children }: LayoutProps<"/admin">) {
  return <AdminShell apiUrl={process.env.NEXT_PUBLIC_AUTH_API_URL ?? process.env.AUTH_API_URL ?? "http://localhost:4000"}>{children}</AdminShell>;
}
