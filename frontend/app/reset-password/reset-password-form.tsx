"use client";

import { useState } from "react";
import type { FormEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";

export default function ResetPasswordForm({ apiUrl }: { apiUrl: string }) {
  const token = useSearchParams().get("token") ?? "";
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    if (token.length !== 43) {
      setError("This password reset link is invalid or expired. Request a new one.");
      return;
    }
    if (Array.from(password).length < 8 || Array.from(password).length > 128) {
      setError("Password must be between 8 and 128 characters.");
      return;
    }
    if (password !== confirmation) {
      setError("The passwords do not match.");
      return;
    }

    setSubmitting(true);
    try {
      const response = await fetch(`${apiUrl}/auth/reset-password`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, password }),
      });
      const body = (await response.json()) as { message?: string };
      if (!response.ok) {
        setError(body.message ?? "This password reset link is invalid or expired. Request a new one.");
        return;
      }
      router.replace("/login?reset=success");
    } catch {
      setError("We couldn’t reset your password. Please try again shortly.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form className="mt-7 space-y-5" onSubmit={submit}>
      <label className="block text-sm font-medium text-slate-700">
        New password
        <input
          autoComplete="new-password"
          className="mt-2 block w-full rounded-md border border-slate-300 px-3 py-2.5 text-base outline-none focus:border-blue-700 focus:ring-2 focus:ring-blue-700/20"
          maxLength={128}
          minLength={8}
          onChange={(event) => setPassword(event.target.value)}
          required
          type="password"
          value={password}
        />
      </label>
      <label className="block text-sm font-medium text-slate-700">
        Confirm new password
        <input
          autoComplete="new-password"
          className="mt-2 block w-full rounded-md border border-slate-300 px-3 py-2.5 text-base outline-none focus:border-blue-700 focus:ring-2 focus:ring-blue-700/20"
          maxLength={128}
          minLength={8}
          onChange={(event) => setConfirmation(event.target.value)}
          required
          type="password"
          value={confirmation}
        />
      </label>
      <button className="w-full rounded-md bg-blue-700 px-5 py-3 text-sm font-semibold text-white hover:bg-blue-800 disabled:cursor-wait disabled:opacity-60" disabled={submitting} type="submit">
        {submitting ? "Resetting…" : "Reset password"}
      </button>
      {error && <p aria-live="polite" className="text-sm text-red-700">{error}</p>}
    </form>
  );
}
