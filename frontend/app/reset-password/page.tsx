import { Suspense } from "react";
import ResetPasswordForm from "./reset-password-form";

export default function ResetPasswordPage() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 px-6 text-slate-900">
      <section className="w-full max-w-lg rounded-xl border border-slate-200 bg-white p-8 shadow-sm">
        <h1 className="text-2xl font-semibold">Choose a new password</h1>
        <p className="mt-3 text-sm leading-6 text-slate-600">Use at least 12 characters. You’ll need to log in again after resetting it.</p>
        <Suspense fallback={<p className="mt-6 text-sm text-slate-600">Loading reset form…</p>}>
          <ResetPasswordForm apiUrl={process.env.AUTH_API_URL ?? "http://localhost:4000"} />
        </Suspense>
      </section>
    </main>
  );
}
