# Stage 7C payment management API and Postman guide

Stage 7C adds payment history and receipts, administrator reports, two-person refunds, provider-backed reconciliation, and customer billing notices. All routes use the existing HTTPS origin, server session and verified email checks. Customer routes are `CUSTOMER` only. Administrator routes require an MFA-verified `ADMIN` or `SUPER_ADMIN` session and CSRF token for state-changing requests. Payment provider credentials must be TEST credentials; no live mode is supported.

## Customer endpoints

| Method and route | Description |
| --- | --- |
| `GET /subscriptions/transactions?page=1&pageSize=20` | Own payment history (maximum page size 100), with amount in paise, package, billing mode, provider status, method, refund totals and paid-through date. |
| `GET /subscriptions/transactions/:id/receipt` | Download a PDF receipt for the caller's payment. A transaction owned by another customer returns 404. |
| `GET /subscriptions/notifications?page=1&pageSize=20` | Own in-app billing notices. |
| `POST /subscriptions/notifications/:id/read` | Mark only the caller's notice as read. Send `X-CSRF-Token`. |
| `GET /subscriptions/me` | Existing subscription, entitlement, trial and AutoPay state. |
| `POST /subscriptions/:id/cancel` | Existing customer cancellation flow. AutoPay stops future renewals and preserves paid access to the current expiry. Send `X-CSRF-Token`. |

A receipt is an application receipt for the recorded local transaction and does not replace a Razorpay tax invoice. `CREATED`, `PENDING`, `FAILED`, `CANCELLED`, `SUCCEEDED` and `REFUNDED` states are presented from server-side transaction records. Refund records also show pending/processed/failed state.

## Administrator endpoints

| Method and route | Description |
| --- | --- |
| `GET /admin/subscriptions/payments?page=1&pageSize=20&search=&mode=ONE_TIME&status=SUCCEEDED&from=<ISO>&to=<ISO>&packageCode=MOP` | Search, filter and paginate. Returns gross captured collections, provider-confirmed refunds and net (all integer paise). Omit filters to include all statuses and both billing methods. |
| `GET /admin/subscriptions/payments/export.csv?...` | MFA-protected CSV export of up to 5,000 filtered transactions; export is audited. |
| `GET /admin/subscriptions/refunds?page=1&pageSize=20` | Refund review queue. |
| `POST /admin/subscriptions/payments/:paymentId/refunds` | Create a full or partial refund request. Body: `{"amountPaise":5000,"reason":"Duplicate payment"}`. Only verified captured payment balance is refundable; requested and processing refunds reserve balance. |
| `POST /admin/subscriptions/refunds/:refundId/approve` | A different administrator submits an approved request to Razorpay. A pending provider response stays `PROCESSING`; access is not changed. |
| `POST /admin/subscriptions/refunds/:refundId/retry` | Re-fetch/retry the same stored provider refund operation by its stable receipt reference. This does not make a new refund request. |
| `POST /admin/subscriptions/reconciliation` | Super-admin-only, provider-backed review of a date window up to 31 days. Body: `{"from":"2026-12-01T00:00:00.000Z","to":"2026-12-08T00:00:00.000Z"}`. Stores discrepancies and a run summary; it does not rewrite payment or entitlement records. |
| `POST /admin/subscriptions/reconciliation/payments/:paymentId/retry` | Super-admin-only server-side re-fetch of a stored provider payment. A matching captured payment is idempotently activated; no charge is created. |

For all POSTs, send the administrator session cookie, `Origin` matching `WEB_ORIGIN`, `X-CSRF-Token`, and JSON content type. Use a distinct administrator account for refund request and approval. Audit records contain actor, action, transaction and amount/reason metadata; never send provider credentials or card/UPI secrets.

## Postman examples

### Customer history and PDF

1. Sign in and retain the session cookie and CSRF cookie.
2. `GET {{api}}/subscriptions/transactions?page=1&pageSize=20` with the session cookie.
3. Download `GET {{api}}/subscriptions/transactions/{{transactionId}}/receipt` as a binary PDF. Try another customer's transaction ID to confirm the 404 ownership boundary.
4. `GET {{api}}/subscriptions/notifications?page=1&pageSize=20`; mark one with `POST {{api}}/subscriptions/notifications/{{noticeId}}/read` and the CSRF header.

### Two-person refund

1. As Administrator A, choose a `SUCCEEDED` payment and POST `/admin/subscriptions/payments/{{paymentId}}/refunds` with an integer paise amount and reason. A full refund uses the remaining refundable balance; partial amounts can be requested more than once within the balance.
2. As the same administrator, attempt approval. The API returns `403`.
3. As Administrator B, POST `/admin/subscriptions/refunds/{{refundId}}/approve`. Razorpay TEST credentials must be configured. A request is not marked successful from the create response: the backend fetches the refund and validates provider ID, payment ID, amount, INR currency and status. `pending` remains processing. `processed` updates the ledger. A failed/ambiguous request is visible in the queue and can be safely rechecked with the same stored receipt.
4. The customer history shows confirmed refund totals and status. Refunds do not currently revoke or shorten access automatically.

### Reports and reconciliation

- Use `GET /admin/subscriptions/payments?from=...&to=...&packageCode=MOP&mode=ONE_TIME` and export the same query with `/export.csv`.
- Use a super-admin MFA session for `POST /admin/subscriptions/reconciliation`. Review run and item records in PostgreSQL through a restricted operator workflow; raw provider payloads/secrets are not persisted. Provider payment/refund state is fetched directly, webhook retry failures and subscription state inconsistencies are reported, and settled payment/refund rows are compared with Razorpay's settlement reconciliation report when that account exposes it.
- `POST /admin/subscriptions/reconciliation/payments/{{paymentId}}/retry` can re-fetch a known local provider payment and perform only status-consistent idempotent activation.

## Refund and financial policy decisions

Refund eligibility is not an approved entitlement policy yet. A refund request requires a reason and a second administrator's approval. Only server-confirmed provider processing updates the refund total/payment state. A full refund sets transaction status `REFUNDED`; a partial refund leaves it captured with an increased refunded amount. The system does **not** automatically revoke, shorten, or recalculate purchased access after a refund. Administrators must review entitlement handling under a separately approved policy. Gross/net totals currently reflect captured amount and provider-confirmed refund principal; provider fees, taxes, settlement adjustments, disputes and bank statement matching are excluded.

The application notification worker sends email and makes each notification available in-app. Rows have unique dedupe keys, an atomic processing claim and bounded exponential retries. SMTP delivery is at-least-once around an ambiguous connection failure, so a rare duplicate email is possible even though the in-app record is deduplicated. Configure `BILLING_NOTIFICATION_INTERVAL_MS` (default 60000). Application reminders are not a replacement for Razorpay's required AutoPay pre-debit notifications.

## Razorpay references checked

- [Create a Normal Refund](https://hdfcbank-vas-docs.razorpay.com/api/refunds/create-normal) documents the `POST /v1/payments/:id/refund` endpoint, integer currency subunits, full/partial amounts, receipt reference and refund states.
- [Refund API overview](https://hdfcbank-vas-docs.razorpay.com/api/refunds) lists create and fetch refund endpoints.
- [Fetch a Payment With ID](https://hdfcbank-vas-docs.razorpay.com/api/payments/fetch-with-id) documents provider payment status, amount, currency, method and `amount_refunded`.
- [Fetch Settlement Recon Details](https://razorpay.com/docs/api/settlements/fetch-recon) documents `GET /v1/settlements/recon/combined` and payment/refund settlement rows.
- [Razorpay Webhooks](https://razorpay.com/docs/webhooks) explains signatures, retries and event IDs; the app continues validating raw-body signatures and deduplicating event IDs.

All automated provider interactions are mocked. No Razorpay credentials were available for gateway-backed refund, settlement report, renewal or notification verification. Do not use this stage as evidence of production billing readiness.
