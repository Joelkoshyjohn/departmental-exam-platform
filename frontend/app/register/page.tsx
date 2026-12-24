"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { api } from "../../lib/api";
import { AuthCard, PasswordField } from "../auth-ui";

export default function RegisterPage() {
  const router = useRouter();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const password = String(form.get("password"));
    if (Array.from(password).length < 8) {
      setError("Use at least 8 characters for your password.");
      return;
    }
    setError("");
    setBusy(true);
    try {
      await api("/auth/register", {
        method: "POST",
        body: JSON.stringify({ name: form.get("name"), email: form.get("email"), password }),
      });
      router.replace("/login?registered=1");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "We couldn’t create your account. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthCard title="Create your account">
      <form className="mt-6 space-y-5" onSubmit={submit}>
        <label className="auth-label">Full name<input autoComplete="name" maxLength={120} name="name" required /></label>
        <label className="auth-label">Email address<input autoComplete="email" maxLength={320} name="email" required type="email" /></label>
        <PasswordField autoComplete="new-password" hint="Use at least 8 characters. A longer, unique password is safer." maxLength={128} name="password" required />
        {error && <p className="auth-error" role="alert">{error}</p>}
        <button className="auth-submit" disabled={busy}>{busy ? "Creating account…" : "Create account"}</button>
      </form>
      <p className="mt-6 text-center text-sm text-slate-600">Already have an account? <Link className="font-semibold text-blue-800 underline" href="/login">Sign in</Link></p>
    </AuthCard>
  );
}
