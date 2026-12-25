"use client";

import { useState } from "react";
import type { FormEvent } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { PasswordField } from "../auth-ui";

export default function LoginForm({ apiUrl, administrator = false }: { apiUrl: string; administrator?: boolean }) {
  const router = useRouter();
  const search = useSearchParams();
  const resetComplete = search.get("reset") === "success";
  const requestedNext = search.get("next") ?? "/dashboard";
  const next = requestedNext.startsWith("/") && !requestedNext.startsWith("//") &&
    !requestedNext.startsWith("/admin") && !/[\\\s]/.test(requestedNext) ? requestedNext : "/dashboard";
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      const response = await fetch(`${apiUrl}/auth/login`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim(), password }),
      });
      if (!response.ok) {
        const failure = await response.json().catch(() => null) as { message?: unknown } | null;
        const message = failure?.message;
        if (response.status === 400) setError("Enter a valid email address and a password of up to 128 characters.");
        else if (response.status === 401) setError("Email or password is incorrect.");
        else if (response.status === 429) setError("Too many attempts. Wait a few minutes and try again.");
        else if (response.status === 403 && message === "Email verification required") setError("Verify your email before signing in. Use the verification email or request a new one.");
        else if (response.status === 403 && message === "Administrator MFA enrollment is required") setError("Ask an authorized server operator to enable authenticator setup for your account.");
        else if (response.status === 403) setError("Sign-in was blocked. Check that you are using the configured website address.");
        else if (response.status === 503 && message === "Administrator MFA is unavailable") setError("Administrator verification is temporarily unavailable. Contact an authorized server operator.");
        else setError("Sign-in is temporarily unavailable. Try again shortly.");
        return;
      }
      const body = (await response.json()) as { user?: { role?: string }; mfaRequired?: boolean; purpose?: string; challengeToken?: string; expiresAt?: string };
      if (body.mfaRequired && body.challengeToken) {
        const route = body.purpose === "ENROLLMENT" ? "/admin/mfa/enroll" : "/admin/mfa/verify";
        sessionStorage.setItem("dep-mfa-challenge", body.challengeToken);
        if (body.expiresAt) sessionStorage.setItem("dep-mfa-expiry", body.expiresAt);
        else sessionStorage.removeItem("dep-mfa-expiry");
        router.replace(route);
      } else {
        window.dispatchEvent(new Event("dep-auth-change"));
        if (administrator && body.user?.role === "CUSTOMER") {
          router.replace("/dashboard");
          return;
        }
        router.replace(body.user?.role === "ADMIN" || body.user?.role === "SUPER_ADMIN" ? "/admin" : next);
      }
    } catch {
      setError("We couldn’t sign you in. Please try again shortly.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <>
      {resetComplete && <p className="mt-4 text-sm text-blue-800" role="status">Password reset. Sign in with your new password.</p>}
      {search.get("registered") === "1" && <p className="mt-4 rounded-xl bg-blue-50 p-3 text-sm text-blue-950" role="status">You can now sign in with your email and password. If you already have an account, use your existing password.</p>}
      {search.get("changed") === "1" && <p className="mt-4 text-sm text-blue-800" role="status">Password changed. Sign in with your new password.</p>}
      {administrator && search.get("reason") === "mfa" && <p className="auth-error mt-4" role="status">Sign in again and complete authenticator verification to open the console.</p>}
      <form className="mt-7 space-y-5" onSubmit={submit}>
        <label className="auth-label">
          Email address
          <input autoComplete="email" className="mt-2 block w-full rounded-md border border-slate-300 px-3 py-2.5 text-base outline-none focus:border-blue-700 focus:ring-2 focus:ring-blue-700/20" maxLength={320} onChange={(event) => setEmail(event.target.value)} required type="email" value={email} />
        </label>
        <PasswordField autoComplete="current-password" maxLength={128} onChange={event => setPassword(event.target.value)} required value={password} />
        <button className="auth-submit" disabled={submitting} type="submit">
          {submitting ? "Signing in…" : "Sign in"}
        </button>
        {error && <p aria-live="polite" className="text-sm text-red-700">{error}</p>}
        <Link className="block text-center text-sm font-medium text-blue-800 hover:underline" href="/forgot-password">Forgot password?</Link>
        {!administrator && <p className="text-center text-sm text-slate-600">New here? <Link className="font-semibold text-blue-800 hover:underline" href="/register">Create an account</Link></p>}
      </form>
    </>
  );
}
