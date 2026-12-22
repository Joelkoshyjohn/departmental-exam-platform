import ForgotPasswordForm from "./forgot-password-form";
import type { ReactNode } from "react";

export default function ForgotPasswordPage() {
  return (
    <AuthPage title="Forgot your password?">
      <p className="mt-3 text-sm leading-6 text-slate-600">Enter your verified account email and we’ll send reset instructions if an eligible account matches.</p>
      <ForgotPasswordForm apiUrl={process.env.AUTH_API_URL ?? "http://localhost:4000"} />
    </AuthPage>
  );
}

function AuthPage({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 px-6 text-slate-900">
      <section className="w-full max-w-lg rounded-xl border border-slate-200 bg-white p-8 shadow-sm">
        <h1 className="text-2xl font-semibold">{title}</h1>
        {children}
      </section>
    </main>
  );
}
