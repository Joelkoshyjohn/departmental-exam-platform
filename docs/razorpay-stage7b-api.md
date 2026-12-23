# Stage 7B — Razorpay TEST integration

Razorpay live processing is deliberately disabled. Configure only a TEST key pair in the ignored `backend/.env`:

```dotenv
RAZORPAY_MODE=TEST
RAZORPAY_KEY_ID=rzp_test_...
RAZORPAY_KEY_SECRET=...
RAZORPAY_WEBHOOK_SECRET=...
```

The API refuses keys not prefixed `rzp_test_` or any mode except `TEST`. The key secret and webhook secret are server only. Set the webhook URL to `https://<backend-host>/subscriptions/razorpay/webhook`, subscribe to `payment.captured`, `payment.failed`, `order.paid`, `subscription.charged`, `subscription.cancelled`, `refund.processed`, and `refund.failed`, and configure the same webhook secret. Razorpay retries are deduplicated by `x-razorpay-event-id`; raw request bytes are signature checked, and only event hashes/identifiers are persisted. Stage 7B could recognize a full provider-confirmed refund only; Stage 7C adds full and partial refund records. Refunds do not automatically revoke entitlements pending an approved product policy.

## Admin configuration

`GET /admin/subscriptions/billing-methods` lists independent method switches. `POST /admin/subscriptions/billing-methods` with `{ "mode": "ONE_TIME", "isEnabled": true }` or `AUTO_RENEW` requires a verified administrator MFA session, CSRF token, configured TEST credentials, and writes an audit event. AUTO_RENEW additionally requires `RAZORPAY_WEBHOOK_SECRET`. Disable a method with `isEnabled:false`. Global switches must also be enabled on a plan version. No endpoint can manually mark a payment as captured.

AutoPay uses a Razorpay plan with `period: daily`, `interval: 60`, which is the documented 60-day cadence. UPI AutoPay support depends on the merchant account’s activated methods and customer/bank mandate eligibility; verify that capability in the Razorpay TEST dashboard before enabling AUTO_RENEW. A recurring checkout/mandate authorization alone grants no access. Only a provider-confirmed captured `subscription.charged` payment grants the next 60-day interval. Consent is stored before provider subscription creation. Cancellation asks Razorpay to cancel at cycle end, preserving already-paid access.

## Customer API / Postman

The responsive customer plans page at `/subscriptions` loads only globally enabled and plan-enabled payment methods. It opens hosted Razorpay Checkout and shows an explicit AutoPay consent checkbox before creating a recurring intent. The same flow can be exercised directly through Postman:

1. Sign in as a verified customer and retain the session cookie and CSRF token.
2. `GET /subscriptions/plans` shows methods enabled both by plan and global configuration.
3. `POST /subscriptions/purchase-intents` with `{ "planId": "<current-plan-uuid>", "billingMode": "ONE_TIME" }`. Checkout amount is backend-calculated in paise from the current immutable plan version. Use the returned `checkout` object with Razorpay Checkout (`https://checkout.razorpay.com/v1/checkout.js`) and pass its public `keyId` and `orderId`; never send a client-chosen amount.
4. For AutoPay send `{ "planId": "...", "billingMode": "AUTO_RENEW", "autoRenewConsent": true, "termsVersion": "<shown terms version>" }`; use the returned `subscriptionId` in hosted Checkout. A mandate authorization does not grant premium access.
5. For one-time checkout, submit Razorpay’s returned fields to `POST /subscriptions/<local-subscription-uuid>/verify-payment`:

```json
{
  "razorpay_order_id": "order_test_from_checkout",
  "razorpay_payment_id": "pay_test_from_checkout",
  "razorpay_signature": "64-character-hex-checkout-signature"
}
```

The server binds the submitted order to the stored order, verifies the checkout HMAC, then fetches the order and payment from Razorpay. A captured INR payment with the exact stored amount is required before access is granted. The frontend callback is not trusted as payment proof.
6. `GET /subscriptions/me` displays the resulting entitlement and transaction state. `POST /subscriptions/<id>/cancel` requests end-of-cycle AutoPay cancellation.

The 24-hour trial endpoint is unchanged and does not create payment details or a mandate. Trial expiry never charges the customer.

## TEST coverage boundary

`razorpay.api.spec.ts` and `subscription.payment.spec.ts` test TEST-only configuration, checkout HMAC, raw-body webhook signature binding, captured-payment entitlement activation, invalid/altered payments, duplicate verification and webhook delivery, the 60-day cadence, renewal extension and cancellation preservation. No test credentials are available in this checkout, so real Razorpay Checkout, UPI AutoPay, webhook delivery, captured-payment confirmation and subscription cancellation have **not** been gateway-tested. PostgreSQL integration verifies the payment configuration fails closed without credentials, and covers administrator plan revision concurrency and override audit logging; it does not simulate provider events. Do not treat mocked/local unit tests as provider verification.

## Stage 7C boundary

No live payments are supported. Stage 7C adds payment history, receipts, full and partial refund workflow, reconciliation, and billing notifications. Live payment readiness, gateway-backed refund/reconciliation verification, settlement fees and adjustment accounting, and an approved policy for post-refund access remain pending.
