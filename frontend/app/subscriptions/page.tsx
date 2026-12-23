import CheckoutPanel from "./checkout-panel";

export default function SubscriptionsPage() {
  return <CheckoutPanel apiUrl={process.env.AUTH_API_URL ?? "http://localhost:4000"} />;
}
