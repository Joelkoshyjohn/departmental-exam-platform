"use client";

import { useState } from "react";
import type { FormEvent } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";

export default function LoginForm({ apiUrl }: { apiUrl: string }) {
  const router = useRouter();
  const search = useSearchParams();
  const resetComplete = search.get("reset") === "success";
  const requestedNext = search.get("next") ?? "/dashboard";
  const next = requestedNext.startsWith("/") && !requestedNext.startsWith("//") ? requestedNext : "/dashboard";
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
        body: JSON.stringify({ email, password }),
      });
      if (!response.ok) {
        setError(
          response.status === 503
            ? "Administrator access is unavailable until multifactor authentication is enabled."
            : response.status === 403
              ? "Verify your email address before signing in."
              : "Email or password is incorrect.",
        );
        return;
      }
      const body = (await response.json()) as { user?: { role?: string }; mfaRequired?: boolean; purpose?: string; challengeToken?: string };
      if (body.mfaRequired && body.challengeToken) {
        const route = body.purpose === "ENROLLMENT" ? "/admin/mfa/enroll" : "/admin/mfa/verify";
        router.replace(`${route}?challenge=${encodeURIComponent(body.challengeToken)}`);
      } else {
        window.dispatchEvent(new Event("dep-auth-change"));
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
      <form className="mt-7 space-y-5" onSubmit={submit}>
        <label className="block text-sm font-medium text-slate-700">
          Email address
          <input autoComplete="email" className="mt-2 block w-full rounded-md border border-slate-300 px-3 py-2.5 text-base outline-none focus:border-blue-700 focus:ring-2 focus:ring-blue-700/20" maxLength={320} onChange={(event) => setEmail(event.target.value)} required type="email" value={email} />
        </label>
        <label className="block text-sm font-medium text-slate-700">
          Password
          <input autoComplete="current-password" className="mt-2 block w-full rounded-md border border-slate-300 px-3 py-2.5 text-base outline-none focus:border-blue-700 focus:ring-2 focus:ring-blue-700/20" onChange={(event) => setPassword(event.target.value)} required type="password" value={password} />
        </label>
        <button className="w-full rounded-md bg-blue-700 px-5 py-3 text-sm font-semibold text-white hover:bg-blue-800 disabled:cursor-wait disabled:opacity-60" disabled={submitting} type="submit">
          {submitting ? "Signing in…" : "Sign in"}
        </button>
        {error && <p aria-live="polite" className="text-sm text-red-700">{error}</p>}
        <Link className="block text-center text-sm font-medium text-blue-800 hover:underline" href="/forgot-password">Forgot password?</Link>
        <p className="text-center text-sm text-slate-600">New here? <Link className="font-semibold text-blue-800 hover:underline" href="/register">Create an account</Link></p>
      </form>
    </>
  );
}
