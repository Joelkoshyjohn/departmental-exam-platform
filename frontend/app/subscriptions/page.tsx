import CheckoutPanel from "./checkout-panel";
import BillingHistoryPanel from "./billing-history-panel";

export default function SubscriptionsPage() {
  const apiUrl = process.env.AUTH_API_URL ?? "http://localhost:4000";
  return <><CheckoutPanel apiUrl={apiUrl} /><BillingHistoryPanel apiUrl={apiUrl} /></>;
}
