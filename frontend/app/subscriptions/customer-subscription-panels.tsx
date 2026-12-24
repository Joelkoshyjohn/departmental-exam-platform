"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import CheckoutPanel from "./checkout-panel";
import BillingHistoryPanel from "./billing-history-panel";

export default function CustomerSubscriptionPanels({ apiUrl }: { apiUrl: string }) { const [state, setState] = useState<"loading" | "guest" | "customer">("loading"); useEffect(() => { void fetch(`${apiUrl}/auth/me`, { credentials: "include", cache: "no-store" }).then(async response => { if (!response.ok) { setState("guest"); return; } const body = await response.json() as { user?: { role?: string } }; setState(body.user?.role === "CUSTOMER" ? "customer" : "guest"); }).catch(() => setState("guest")); }, [apiUrl]); if (state === "loading") return <p aria-live="polite" className="rounded-xl bg-slate-50 p-4 text-sm text-slate-600">Checking account access…</p>; if (state === "guest") return <p className="rounded-xl border border-blue-200 bg-blue-50 p-5 text-sm text-blue-950">Sign in with a verified customer account to check trial eligibility, manage a subscription, review payments or start checkout. <Link className="font-semibold underline" href="/login?next=%2Fsubscriptions">Sign in</Link></p>; return <><CheckoutPanel apiUrl={apiUrl} /><BillingHistoryPanel apiUrl={apiUrl} /></>; }
