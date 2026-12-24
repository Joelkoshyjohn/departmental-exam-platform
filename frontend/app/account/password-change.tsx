"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { api } from "../../lib/api";
import { PasswordField } from "../auth-ui";

export default function PasswordChange() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const password = String(form.get("password"));
    if (Array.from(password).length < 8) { setError("Use at least 8 characters for your password."); return; }
    if (password !== form.get("confirmation")) { setError("The new passwords do not match."); return; }
    setError("");
    setBusy(true);
    try {
      await api("/auth/change-password", { method: "POST", body: JSON.stringify({ currentPassword: form.get("current"), password }) });
      window.dispatchEvent(new Event("dep-auth-change"));
      router.replace("/login?changed=1");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "We couldn’t change your password.");
    } finally {
      setBusy(false);
    }
  }

  return <section className="study-panel mt-5">
    <h2>Change password</h2>
    <p className="mt-2 text-sm text-slate-600">Changing your password signs you out on all devices.</p>
    <form className="mt-4 grid max-w-md gap-4" onSubmit={submit}>
      <PasswordField autoComplete="current-password" label="Current password" maxLength={128} name="current" required />
      <PasswordField autoComplete="new-password" hint="At least 8 characters" label="New password" maxLength={128} name="password" required />
      <PasswordField autoComplete="new-password" label="Confirm new password" maxLength={128} name="confirmation" required />
      {error && <p className="auth-error" role="alert">{error}</p>}
      <button className="auth-submit" disabled={busy}>{busy ? "Changing password…" : "Change password"}</button>
    </form>
  </section>;
}
