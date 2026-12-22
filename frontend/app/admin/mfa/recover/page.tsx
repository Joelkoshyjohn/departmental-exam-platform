import { Suspense } from "react";
import MfaForm from "../mfa-form";
export default function Page() { return <Suspense fallback={<p className="p-8">Loading recoveryâ€¦</p>}><MfaForm apiUrl={process.env.AUTH_API_URL ?? "http://localhost:4000"} mode="recover" /></Suspense>; }

