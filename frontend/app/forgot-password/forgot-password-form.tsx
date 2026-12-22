"use client";

import { useState } from "react";
import type { FormEvent } from "react";
import Link from "next/link";

export default function ForgotPasswordForm({ apiUrl }: { apiUrl: string }) {
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage("");
    setSubmitting(true);
    try {
      const response = await fetch(`${apiUrl}/auth/forgot-password`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      const body = (await response.json()) as { message?: string };
      setMessage(body.message ?? "If an eligible account matches that address, password reset instructions will be sent.");
    } catch {
      setMessage("We couldn’t submit the request. Please try again shortly.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form className="mt-7 space-y-5" onSubmit={submit}>
      <label className="block text-sm font-medium text-slate-700">
        Email address
        <input
          autoComplete="email"
          className="mt-2 block w-full rounded-md border border-slate-300 px-3 py-2.5 text-base outline-none focus:border-emerald-700 focus:ring-2 focus:ring-emerald-700/20"
          maxLength={320}
          onChange={(event) => setEmail(event.target.value)}
          required
          type="email"
          value={email}
        />
      </label>
      <button className="w-full rounded-md bg-emerald-700 px-5 py-3 text-sm font-semibold text-white hover:bg-emerald-800 disabled:cursor-wait disabled:opacity-60" disabled={submitting} type="submit">
        {submitting ? "Sending…" : "Send reset instructions"}
      </button>
      {message && <p aria-live="polite" className="text-sm text-slate-600">{message}</p>}
      <Link className="block text-center text-sm font-medium text-emerald-800 hover:underline" href="/login">Back to login</Link>
    </form>
  );
}
