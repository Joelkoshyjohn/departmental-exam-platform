import Link from "next/link";
import PublicPlans from "../public-plans";
import CustomerSubscriptionPanels from "./customer-subscription-panels";

export default function SubscriptionsPage() {
  return <main className="premium-subscriptions flex-1">
    <section className="premium-pricing-hero"><div className="premium-pricing-hero__inner">
      <p className="premium-eyebrow">Simple access, clearly shown</p>
      <h1>Choose the examination access that fits your goals.</h1>
      <p>Compare current administrator-configured pricing, package contents, access duration and available payment methods. Your final price is verified by the server at checkout.</p>
      <div className="mt-6 flex flex-wrap gap-3"><Link className="premium-button premium-button--blue" href="#plans">Compare plans <ArrowIcon /></Link><Link className="premium-button premium-button--soft" href="/account">View your account</Link></div>
    </div></section>

    <section id="plans" className="premium-subscriptions__plans" aria-labelledby="subscription-plans-heading">
      <div className="premium-subscriptions__section-heading"><div><p className="premium-section__eyebrow">Current plans</p><h2 id="subscription-plans-heading">Find your study plan</h2><p>All displayed prices and terms come from the live plan catalog.</p></div></div>
      <div className="premium-trial-note"><span className="premium-trial-note__icon"><ClockIcon /></span><div><strong>Try a package before you pay</strong><p>Eligible accounts can activate one free trial without payment details. The duration is shown on each eligible plan. A trial ends without converting to paid access automatically.</p></div></div>
      <PublicPlans variant="pricing" />
    </section>

    <section id="customer-checkout" className="premium-checkout-wrap" aria-label="Customer checkout and subscription management"><CustomerSubscriptionPanels apiUrl={process.env.AUTH_API_URL ?? "http://localhost:4000"} /></section>
  </main>;
}

function ArrowIcon() { return <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" className="size-4"><path d="M4 10h11m-4-4 4 4-4 4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/></svg>; }
function ClockIcon() { return <svg aria-hidden="true" viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="8.5" stroke="currentColor" strokeWidth="1.7"/><path d="M12 7v5l3.2 2" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"/><path d="M8 2.8 5.6 4M16 2.8 18.4 4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/></svg>; }
