import { Suspense } from "react";
import LoginForm from "./login-form";

export default function LoginPage() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 px-6 text-slate-900">
      <section className="w-full max-w-lg rounded-xl border border-slate-200 bg-white p-8 shadow-sm">
        <h1 className="text-2xl font-semibold">Sign in</h1>
        <Suspense fallback={<p className="mt-6 text-sm text-slate-600">Loading sign-in form…</p>}>
          <LoginForm apiUrl={process.env.AUTH_API_URL ?? "http://localhost:4000"} />
        </Suspense>
      </section>
    </main>
  );
}
