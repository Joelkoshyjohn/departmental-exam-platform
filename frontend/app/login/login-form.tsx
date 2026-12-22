"use client";

import { useState } from "react";
import type { FormEvent } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";

export default function LoginForm({ apiUrl }: { apiUrl: string }) {
  const router = useRouter();
  const resetComplete = useSearchParams().get("reset") === "success";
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
        router.replace(body.user?.role === "ADMIN" || body.user?.role === "SUPER_ADMIN" ? "/admin" : "/");
      }
    } catch {
      setError("We couldn’t sign you in. Please try again shortly.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <>
      {resetComplete && <p className="mt-4 text-sm text-emerald-800" role="status">Password reset. Sign in with your new password.</p>}
      <form className="mt-7 space-y-5" onSubmit={submit}>
        <label className="block text-sm font-medium text-slate-700">
          Email address
          <input autoComplete="email" className="mt-2 block w-full rounded-md border border-slate-300 px-3 py-2.5 text-base outline-none focus:border-emerald-700 focus:ring-2 focus:ring-emerald-700/20" maxLength={320} onChange={(event) => setEmail(event.target.value)} required type="email" value={email} />
        </label>
        <label className="block text-sm font-medium text-slate-700">
          Password
          <input autoComplete="current-password" className="mt-2 block w-full rounded-md border border-slate-300 px-3 py-2.5 text-base outline-none focus:border-emerald-700 focus:ring-2 focus:ring-emerald-700/20" onChange={(event) => setPassword(event.target.value)} required type="password" value={password} />
        </label>
        <button className="w-full rounded-md bg-emerald-700 px-5 py-3 text-sm font-semibold text-white hover:bg-emerald-800 disabled:cursor-wait disabled:opacity-60" disabled={submitting} type="submit">
          {submitting ? "Signing in…" : "Sign in"}
        </button>
        {error && <p aria-live="polite" className="text-sm text-red-700">{error}</p>}
        <Link className="block text-center text-sm font-medium text-emerald-800 hover:underline" href="/forgot-password">Forgot password?</Link>
      </form>
    </>
  );
}
