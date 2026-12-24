"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { api, ApiError } from "../../lib/api";
import CheckoutPanel from "./checkout-panel";
import BillingHistoryPanel from "./billing-history-panel";

export default function CustomerSubscriptionPanels({ apiUrl }: { apiUrl: string }) {
  const [state, setState] = useState<"loading" | "guest" | "verify" | "customer" | "error">("loading");
  useEffect(() => {
    let active = true;
    void api<{ user: { role: string; emailVerifiedAt: string | null } }>("/auth/me")
      .then(({ user }) => { if (active) setState(user.role !== "CUSTOMER" ? "guest" : user.emailVerifiedAt ? "customer" : "verify"); })
      .catch(error => { if (active) setState(error instanceof ApiError && error.status === 401 ? "guest" : "error"); });
    return () => { active = false; };
  }, []);
  if (state === "loading") return <p role="status">Checking your account?</p>;
  if (state === "error") return <p className="auth-error" role="alert">We couldn’t load checkout and billing information. Please try again.</p>;
  if (state === "guest") return <p className="study-panel">Have an account? <Link className="font-semibold text-blue-800 underline" href="/login?next=%2Fsubscriptions">Sign in to manage subscriptions</Link>.</p>;
  if (state === "verify") return <p className="study-panel"><Link className="font-semibold text-blue-800 underline" href="/account">Verify your email in account settings</Link> to check trial eligibility, review payments or use checkout.</p>;
  return <><CheckoutPanel apiUrl={apiUrl} /><BillingHistoryPanel apiUrl={apiUrl} /></>;
}
