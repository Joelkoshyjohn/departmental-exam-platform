# Stage 7A subscriptions and premium entitlements

All prices are integer paise. The seeded plans are MOP (₹129/₹99), Account Test Higher & Lower (₹249/₹199), Attenders Eligibility Test (₹149/₹119), KER (₹149/₹119), and Executive (₹149/₹119). Each current plan is version 1, has 60-day paid terms, and has a configurable 24-hour trial. The offer price is effective only inside its configured promotion window. The initial migration enables `ONE_TIME` and `AUTO_RENEW` as plan methods.

Apply the additive migration from `backend/` with `npm run db:migrate:deploy`. It adds subscription and mobile-verification tables, adds only missing categories, and seeds these plans without deleting existing records.

## Customer endpoints

`GET /public/subscriptions/plans` is an unauthenticated read-only catalog for the public pricing page. It returns active plan/package names, current configured regular/offer prices, duration, trial availability and enabled payment methods. It does not return customer purchase records or provider secrets.

All endpoints require a customer session and verified email. Mutating requests also require the existing CSRF cookie and `X-CSRF-Token` header.

| Method and path | Purpose |
| --- | --- |
| `GET /subscriptions/plans` | List current plan versions, prices, promotion status, package contents, trial and enabled billing methods. |
| `GET /subscriptions/me` | List the caller's subscriptions, active entitlements, trial and mobile verification timestamp. |
| `POST /subscriptions/mobile/verification` | Request an OTP. JSON: `{"phoneNumber":"+15551234567"}`. Requires a configured SMS delivery provider. |
| `POST /subscriptions/mobile/verification/confirm` | Confirm OTP. JSON: `{"phoneNumber":"+15551234567","code":"123456"}`. |
| `POST /subscriptions/trial` | Activate one package trial. JSON: `{"packageId":"<uuid>"}`. Requires verified email and mobile identity. |
| `POST /subscriptions/purchase-intents` | Create a non-paying intent. JSON: `{"planId":"<uuid>","billingMode":"ONE_TIME"}`. Auto-renew additionally requires `autoRenewConsent:true` and a `termsVersion`. Returns `paidAccessGranted:false`. |
| `POST /subscriptions/:id/cancel` | Cancel a pending intent or request end-of-period cancellation for a future active auto-renew subscription. |

## Administrator endpoints

Require a verified, MFA-verified administrator session and CSRF on writes. `ADMIN` and `SUPER_ADMIN` can manage plans. Only `SUPER_ADMIN` can override customer entitlements.

| Method and path | Purpose |
| --- | --- |
| `GET /admin/subscription-packages?page=1&pageSize=25&search=` | Search plan packages and versions. `includeArchived=true` includes archived entries. |
| `POST /admin/subscription-packages` | Create package and version 1 with categories, optional exam IDs, paise prices, durations, trial, promotion dates and billing methods. |
| `POST /admin/subscription-packages/:id/plan-versions` | Create a new immutable plan version. Existing subscription terms continue to reference their original version. |
| `GET /admin/subscriptions/payments` | Read pending and future payment transaction records. |
| `POST /admin/subscriptions/entitlements/overrides` | Super-admin override. Provide exactly one customer identifier (`customerId` or normalized `customerEmail`) and one scope (`examId` or `categoryId`), plus `durationDays` and an audited reason. |

## Postman notes

1. Sign in with a verified customer; retain the session and CSRF cookies. For each write, copy the CSRF cookie into `X-CSRF-Token` and send the configured web origin.
2. `GET /subscriptions/plans` provides a package ID and current plan ID. First request mobile verification, then confirm the delivered code. Missing SMS configuration returns service unavailable; there is no production bypass.
3. Activate a trial and repeat the same request to confirm the one-trial constraint. Try premium practice before and after activation.
4. Create a `ONE_TIME` purchase intent. It remains `PENDING_PAYMENT`/`CREATED`, and does not grant a paid entitlement. An `AUTO_RENEW` intent must carry explicit consent and a terms version.
5. For administrator calls, use an MFA-completed admin session. Create a package or a new plan version. Verify that prior subscription rows still reference the prior plan ID. Use a super-admin session for overrides, then inspect the audit log.

## Stage boundary

No real payment gateway, webhook, mandate creation, renewal charge, refund processing, or payment callback is active in Stage 7A. Gateway interfaces describe the Stage 7B boundary. A transaction cannot become successful through public input, and paid entitlements are not created from an unverified response. Production OTP delivery needs an approved HTTPS provider and secrets in the deployment environment; plaintext provider endpoints fail closed in production. The mobile number is never stored; HMAC identity hashes and OTP hashes are stored instead.
