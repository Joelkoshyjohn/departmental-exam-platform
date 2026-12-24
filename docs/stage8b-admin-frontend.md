# Stage 8B — Administrator frontend and operations APIs

The administrator console is served under `/admin` and requires the existing verified `ADMIN` or `SUPER_ADMIN` cookie session with successful TOTP MFA. Backend routes enforce session, role, email verification, MFA and CSRF; frontend visibility is not an authorization boundary. No editor or reviewer permissions were added.

## Administrator routes

| Route | Purpose |
| --- | --- |
| `/admin` | Live customer, subscription, catalog, question, review, import, payment, refund and collection statistics. |
| `/admin/exams` | Exam categories, exams, subjects, topics, papers, year/session, scoring policies and booklet codes; archive operations retain historical rows. |
| `/admin/question-bank` | Search, manual bilingual draft creation, preview/history, draft validation/submission, correction drafts, publication and archive controls. |
| `/admin/imports` | Existing scanned PDF/JSON preview and draft import, batch details, imported drafts, retry and cancellation. |
| `/admin/review` | Review queue, question/source details, comments, approval/rejection and question publication using existing lifecycle APIs. |
| `/admin/reports` | Customer report review/resolution/dismissal and correction draft creation. |
| `/admin/customers` | Search and verification filters, account, trial, entitlement, examination activity and payment history; super-admin override controls call the existing audited endpoint. |
| `/admin/subscriptions` | Package availability and plan-version history/revisions. |
| `/admin/payments` | Existing searchable payment reports, CSV export and reconciliation screens. |
| `/admin/refunds` | Existing two-person refund approval and provider retry queue. |
| `/admin/analytics` | Live aggregate statistics from the dashboard API. |
| `/admin/audit-logs` | Paginated actor/action history; sensitive audit metadata is not returned. |
| `/admin/settings` | One-time and AutoPay availability controls through existing audited billing configuration. |

## New protected API routes

These read APIs use the existing admin `SessionGuard`, verified-email check, role guard, MFA guard and CSRF guard. They introduce no migration or new role.

| Method | Route | Purpose |
| --- | --- | --- |
| `GET` | `/admin/dashboard` | Database-backed counts for verified customers, active plans/trials, catalog, question lifecycle, reports, import states, payment states and integer-paise collection totals. Includes `generatedAt`. |
| `GET` | `/admin/customers?page=1&pageSize=25&search=&verification=verified` | Paginated customer directory. `verification` is `verified` or `unverified`; returns profile and aggregate counts only. |
| `GET` | `/admin/customers/:id` | Account verification, mobile verification boolean, trial, entitlement history, subscriptions, payment status/history, and recent examination activity. It never selects passwords, sessions, OTPs, MFA/recovery secrets or provider credentials. |
| `GET` | `/admin/audit-logs?page=1&pageSize=25&search=&action=` | Paginated actor/action history without raw metadata. |
| `PATCH` | `/admin/subscription-packages/:id/availability` | Set `{ "isActive": false }` to stop new purchase/trial use or `true` to re-enable; preserves prior plan versions and subscriptions and records an audit event. |

All other admin operations reuse Stage 1–7C APIs described in [Question Bank API](question-bank-api.md), [Stage 7A Subscription API](stage7a-subscriptions-api.md), and [Stage 7C Payment Management API](stage7c-payment-management-api.md). In particular, plan edits create a new version, publication enforces independent approval, reports retain immutable question versions, and refunds require another administrator plus provider confirmation.

## Postman examples

Use cookies from a completed administrator password + TOTP sign-in. For each write, include `Origin: http://localhost:3000`, both session and CSRF cookies, and `X-CSRF-Token` equal to the readable CSRF cookie. Production uses the `__Host-` cookie names and HTTPS.

```http
GET {{api}}/admin/dashboard
Cookie: dep_session={{session}}; dep_csrf={{csrf}}
```

```http
GET {{api}}/admin/customers?page=1&pageSize=25&search=example&verification=verified
Cookie: dep_session={{session}}; dep_csrf={{csrf}}
```

```http
GET {{api}}/admin/customers/{{customerId}}
Cookie: dep_session={{session}}; dep_csrf={{csrf}}
```

```http
PATCH {{api}}/admin/subscription-packages/{{packageId}}/availability
Origin: {{webOrigin}}
Cookie: dep_session={{session}}; dep_csrf={{csrf}}
X-CSRF-Token: {{csrf}}
Content-Type: application/json

{ "isActive": false }
```

List current and historical package versions using `GET {{api}}/admin/subscription-packages?page=1&pageSize=100&includeArchived=true`. Create a revision with `POST {{api}}/admin/subscription-packages/{{packageId}}/plan-versions`; supply category/examination UUIDs, integer-paise regular and offer prices, validity, trial terms and available billing modes. The current public prices are read from PostgreSQL through `GET {{api}}/public/subscriptions/plans`; the frontend does not hardcode plan prices.

Test the module boundary by calling an admin route without cookies (`401`) and with a customer session (`403`). A password-only administrator challenge does not qualify as a full session; MFA must complete first.

## Subscription price verification

The page error was caused by an outdated local Nest process on port 4000. `/health` was healthy, but that process returned `404` for `/public/subscriptions/plans`. Restarting the API from the current source restored the route. The existing home-server database already contained all five active plans with the configured integer-paise prices, 60-day access and 24-hour trial. Disabled global payment methods correctly produce an empty `billingMethods` list but do not hide plan prices. No plan records were created or modified.

Live Chromium verification fetched the plans from the actual local backend and confirmed that all five plan cards render. The page also shows when paid checkout is unavailable while retaining trial information.

## Verification notes and limits

- PostgreSQL integration tests use uniquely named disposable schemas through the configured home-server SSH tunnel and remove each schema after the test. The public database was not reset or seeded for screenshots/demos.
- The dashboard and customer API integration test verifies MFA/role denial, live aggregates and omission of credential fields.
- Browser fixture tests verify administrator route rendering with shaped responses. A separate opt-in browser test proxies the live public plans endpoint and was run against the actual backend.
- Razorpay TEST credentials remain unset and live payments remain disabled. No provider success was simulated. Existing mocked payment/refund tests remain distinct from real gateway verification.
- No Prisma migration was required; the home-server migration status remains 18 applied with none pending.
- Stage 8C visual redesign was not started.

## Stage 8B SRS mapping

Stage 8B applies the previously mapped question bank, customer account, subscription, payment/refund, privacy, and administrator authorization requirements to the admin interface. Existing mappings remain in [SRS requirement mapping](srs-requirement-mapping.md); this stage adds live dashboards and customer-directory read APIs without changing the SRS reviewer/editor permission decision.
