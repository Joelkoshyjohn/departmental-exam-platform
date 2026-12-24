import { Suspense } from "react";
import MfaForm from "../mfa-form";
export default function Page() { return <Suspense fallback={<p className="p-8">Loading verification…</p>}><MfaForm apiUrl={process.env.NEXT_PUBLIC_AUTH_API_URL ?? process.env.AUTH_API_URL ?? "http://localhost:4000"} mode="verify" /></Suspense>; }

