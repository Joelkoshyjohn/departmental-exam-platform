"use client";

import { useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";

type VerifyEmailFormProps = {
  apiUrl: string;
};

export default function VerifyEmailForm({ apiUrl }: VerifyEmailFormProps) {
  const token = useSearchParams().get("token") ?? "";
  const [message, setMessage] = useState(
    token.length === 43 ? "Confirm to verify your email address." : "This verification link is invalid or expired.",
  );
  const [verified, setVerified] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  async function verifyEmail() {
    setSubmitting(true);
    try {
      const response = await fetch(`${apiUrl}/auth/verify-email`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token }),
      });
      const body = (await response.json()) as { message?: string };
      setVerified(response.ok);
      setMessage(body.message ?? "This verification link is invalid or expired.");
    } catch {
      setMessage("We could not verify this address right now. Please try again later.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <>
      <p className="mt-4 text-slate-600">{message}</p>
      {token.length === 43 && !verified && (
        <button
          className="mt-6 rounded-md bg-emerald-700 px-5 py-3 text-sm font-semibold text-white hover:bg-emerald-800 disabled:cursor-wait disabled:opacity-60"
          disabled={submitting}
          onClick={verifyEmail}
          type="button"
        >
          {submitting ? "Verifying…" : "Verify email"}
        </button>
      )}
      {verified && (
        <Link className="mt-6 inline-block rounded-md bg-emerald-700 px-5 py-3 text-sm font-semibold text-white hover:bg-emerald-800" href="/">
          Return to the platform
        </Link>
      )}
    </>
  );
}
