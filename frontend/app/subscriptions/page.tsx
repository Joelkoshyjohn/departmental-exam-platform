import PublicPlans from "../public-plans";
import CustomerSubscriptionPanels from "./customer-subscription-panels";

export default function SubscriptionsPage() {
  return <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-10 sm:px-6"><p className="text-sm font-bold uppercase tracking-widest text-blue-700">Subscriptions</p><h1 className="mt-2 text-3xl font-bold">Examination access plans</h1><p className="mt-3 max-w-3xl leading-7 text-slate-600">Current prices, offers, trial availability and billing options come from administrator-configured plans. Paid access duration is shown for each plan. The platform does not process live payments.</p><PublicPlans /><div className="mt-8"><CustomerSubscriptionPanels apiUrl={process.env.AUTH_API_URL ?? "http://localhost:4000"} /></div></main>;
}
