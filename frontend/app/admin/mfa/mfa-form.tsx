"use client";

import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import QRCode from "qrcode";
import Image from "next/image";

export default function MfaForm({ apiUrl, mode }: { apiUrl: string; mode: "enroll" | "verify" | "recover" }) {
  const router = useRouter();
  const challengeToken = useSearchParams().get("challenge") ?? "";
  const [code, setCode] = useState("");
  const [secret, setSecret] = useState("");
  const [qr, setQr] = useState("");
  const [recoveryCodes, setRecoveryCodes] = useState<string[]>([]);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (mode !== "enroll" || challengeToken.length !== 43) return;
    void fetch(`${apiUrl}/auth/admin/mfa/enrollment/start`, { method: "POST", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ challengeToken }) })
      .then(async (response) => { if (!response.ok) throw new Error("Enrollment could not be started. Sign in again or contact an operator."); return response.json() as Promise<{ secret: string; otpauthUri: string }>; })
      .then(async (data) => { setSecret(data.secret); setQr(await QRCode.toDataURL(data.otpauthUri, { margin: 1, width: 220 })); })
      .catch((reason: Error) => setError(reason.message));
  }, [apiUrl, challengeToken, mode]);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError(""); setBusy(true);
    try {
      const endpoint = mode === "enroll" ? "enrollment/confirm" : mode;
      const body = mode === "recover" ? { challengeToken, recoveryCode: code } : { challengeToken, code };
      const response = await fetch(`${apiUrl}/auth/admin/mfa/${endpoint}`, { method: "POST", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const result = await response.json().catch(() => ({})) as { recoveryCodes?: string[]; message?: string };
      if (!response.ok) throw new Error(result.message ?? "Verification failed. Try again or sign in again.");
      if (mode === "enroll" && result.recoveryCodes) setRecoveryCodes(result.recoveryCodes); else router.replace("/admin");
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Request failed. Try again."); }
    finally { setBusy(false); }
  }

  if (recoveryCodes.length) return <main className="mx-auto flex min-h-screen max-w-xl items-center px-5 py-12"><section className="w-full rounded-xl border border-slate-200 bg-white p-7 shadow-sm"><h1 className="text-2xl font-semibold">Save your recovery codes</h1><p className="mt-3 text-sm text-slate-600">Each code works once. They will not be shown again. Store them somewhere private.</p><ul className="my-5 grid grid-cols-2 gap-2 rounded-lg bg-slate-50 p-4 font-mono text-sm">{recoveryCodes.map((item) => <li key={item}>{item}</li>)}</ul><label className="flex gap-2 text-sm"><input checked={saved} onChange={(event) => setSaved(event.target.checked)} type="checkbox" />I saved these recovery codes.</label><button className="mt-5 w-full rounded-md bg-emerald-700 px-4 py-3 font-semibold text-white disabled:opacity-50" disabled={!saved} onClick={() => router.replace("/admin")}>Continue to dashboard</button></section></main>;

  const title = mode === "enroll" ? "Set up administrator MFA" : mode === "verify" ? "Verify your sign-in" : "Use a recovery code";
  return <main className="mx-auto flex min-h-screen max-w-xl items-center px-5 py-12"><section className="w-full rounded-xl border border-slate-200 bg-white p-7 shadow-sm"><h1 className="text-2xl font-semibold">{title}</h1>{mode === "enroll" && (qr ? <div className="mt-5"><p className="text-sm text-slate-600">Scan this QR code with an authenticator application.</p><Image alt="Authenticator setup QR code" className="mt-3 rounded border border-slate-200" height={220} src={qr} unoptimized width={220} /><p className="mt-4 text-sm text-slate-600">Manual setup key</p><code className="mt-1 block break-all rounded bg-slate-50 p-3 text-sm">{secret}</code></div> : <p className="mt-4 text-sm text-slate-600">Preparing secure setupÃ¢â‚¬Â¦</p>)}{mode === "verify" && <p className="mt-3 text-sm text-slate-600">Enter the current six-digit code from your authenticator.</p>}{mode === "recover" && <p className="mt-3 text-sm text-slate-600">Enter one unused recovery code. If you have lost all codes, contact an authorized server operator to reset MFA.</p>}
  <form className="mt-6 space-y-4" onSubmit={submit}><label className="block text-sm font-medium">{mode === "recover" ? "Recovery code" : "Authenticator code"}<input autoComplete="one-time-code" className="mt-2 block w-full rounded-md border border-slate-300 px-3 py-3 font-mono tracking-widest" maxLength={mode === "recover" ? 64 : 6} onChange={(event) => setCode(event.target.value)} required value={code} /></label><button className="w-full rounded-md bg-emerald-700 px-4 py-3 font-semibold text-white disabled:opacity-60" disabled={busy || !challengeToken}>{busy ? "CheckingÃ¢â‚¬Â¦" : mode === "enroll" ? "Enable MFA" : mode === "recover" ? "Use recovery code" : "Verify and continue"}</button>{error && <p aria-live="polite" className="text-sm text-red-700">{error}</p>}</form>{mode === "verify" && <a className="mt-5 inline-block text-sm font-medium text-emerald-800 hover:underline" href={`/admin/mfa/recover?challenge=${encodeURIComponent(challengeToken)}`}>Use a recovery code</a>}</section></main>;
}
