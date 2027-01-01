# Departmental Exam Platform

This repository contains a Next.js frontend and a NestJS API. The backend uses Prisma with PostgreSQL.

## UI design and paper review

The [KSR verification checkpoint](docs/ksr-verification-2027-01-01.md) records the read-only audit of the seven existing papers, official final-key comparisons, paper-wise publication preparation, Malayalam field review queue, and remaining permission and approval gates. Ten of 348 OCR-flagged questions have been visually triaged; 338 still need direct source comparison. No shared KSR correction or publication has occurred. The draft edit API now preserves each previous version, and paper-wide review actions skip officially deleted and unresolved questions. The administrator Review screen can update an existing source document's permission evidence through the audited API; an authorized administrator must assess and record the evidence before validation. Customer paper listings show source ownership, and completed attempt results link to the recorded official paper and final key when available.

Use the reusable [departmental UI design skill](.agents/skills/departmental-ui-design/SKILL.md) for future interface work. The shared design system supports responsive navigation, Malayalam typography, reduced motion, keyboard-accessible paper tables and explicit publication confirmations.

Administrators can select multiple papers in **Review & publishing**, validate, submit, independently approve and publish approved questions with per-question success/failure/skipped results. See the [bulk workflow and verification guide](docs/premium-ui-workflow.md) for exact steps, API additions and partial-publication behavior. Real imported drafts must never be published during testing.

The current interface follows a [study folio design direction](docs/design-direction.md): a prominent public introduction, a catalog explorer backed by real examination relationships, focused student workspaces and compact administrator review. See the [redesign screenshot index](docs/screenshots/premium-redesign/README.md) for desktop and mobile comparisons and the [current verification record](docs/premium-redesign-verification.md) for test evidence and limitations.

Verified on 2026-12-31 after SSH-tunnel recovery: 54 backend unit tests; all 15 integration checks verified (14 passed in the full run, then the initially unavailable ClamAV check passed with all 3 scanner tests on rerun); 11 fixture/live-plan/visual browser checks and the isolated authenticated browser journey passed. Frontend lint, both production builds and both dependency audits passed (zero vulnerabilities); all 18 migrations are current. All 700 KSR questions and versions remain DRAFT, with no real publication or price changes. Confirmed disposable schemas were cleaned up. See the [verification record and remaining limitations](docs/premium-ui-verification.md) and [desktop/mobile evidence](docs/screenshots/premium-refresh/README.md).

## Public branding and content policy

The public frontend uses independent **Departmental Exam Preparation Platform** branding and does not use government names, emblems or logos as platform branding. Original practice questions are described as based on previous-year examination patterns; reproduced previous-year papers must be identified separately. The footer and About page carry a non-affiliation disclaimer. Source references, copyright and reproduction-permission records remain in the private Question Bank CMS. The publishing workflow requires confirmed reproduction permission with evidence for source documents before source-based questions can be published. Apply the same policy to future frontend pages and content labels.

## Backend setup

```powershell
cd backend
npm install
Copy-Item .env.example .env
# Skip this when using the SSH-tunneled PostgreSQL connection
npm run db:up
npm run db:generate
npm run db:migrate:deploy
npm run dev
```

Set `DATABASE_URL` in `backend/.env` to the PostgreSQL connection. For the local Docker Compose database, the host port is `5433` and the container port is `5432`. For the shared development database, point it at the SSH tunnel's local forwarded port. Never commit `.env`.

Useful migration commands from `backend/`:

- `npm run db:migrate:dev` creates and applies a development migration.
- `npm run db:migrate:deploy` applies committed migrations.
- `npm run db:migrate:status` reports migration state.
- `npm run db:generate` regenerates Prisma Client.

## Authentication API

All state-changing auth requests require an exact `Origin` matching `WEB_ORIGIN`. The API allows credentialed CORS only from that origin. In production, set `WEB_ORIGIN` to the HTTPS frontend origin; startup fails if it is missing.

- `POST /auth/register` accepts `{ "name", "email", "password" }`. Email is trimmed and lowercased, passwords are Argon2id hashed, and the role is always `CUSTOMER`. Duplicate addresses receive the same generic `202` response as new registrations.
- `POST /auth/login` accepts `{ "email", "password" }`. Invalid credentials return a generic `401`. A successful login sets an opaque, revocable session cookie and a session-bound CSRF cookie; response JSON contains only the user profile. Login attempts are limited to five per IP in 15 minutes.
- `GET /auth/me` returns the current user's id, name, email, role, and verification timestamp. It requires a valid session cookie and a role present in the database enum.
- `POST /auth/logout` revokes the current session and clears both cookies. Send the readable CSRF cookie value in the `X-CSRF-Token` header. A matching Origin is also required.

Session records store only SHA-256 hashes of random session and CSRF tokens. Sessions expire after `SESSION_TTL_HOURS` (default 12, maximum 168 hours). Production cookies use the `__Host-` prefix, `Secure`, `HttpOnly` for the session cookie, `SameSite=Lax`, and `Path=/`.

Customers can register and sign in before email verification. Staff still require verified email, and administrators must complete MFA. Registration stores a random single-use token as a SHA-256 hash and sends a link to `FRONTEND_URL/verify-email`; tokens expire after `EMAIL_VERIFICATION_TTL_HOURS` (default 24, maximum 168). The API accepts `POST /auth/verify-email` with `{ "token" }` and `POST /auth/resend-verification` with `{ "email" }`. Verification is limited to five requests per IP per 15 minutes; resend is limited to three per IP per 15 minutes and always returns the same generic `202` response. Resending invalidates previous links. A failed SMTP delivery does not remove the user or token; request a new link after the mail service is available.

Password recovery uses `POST /auth/forgot-password` with `{ "email" }` and always returns the same generic `202` response for matching and non-matching addresses. Requests are limited to five per IP per 15 minutes and three per account digest per 15-minute window. Eligible accounts must have verified email. Reset tokens are stored only as SHA-256 hashes, expire after one hour, and are invalidated by another reset request. `POST /auth/reset-password` accepts `{ "token", "password" }`; customers must use 8 to 128 characters and staff must use 12 to 128. A successful reset atomically updates the Argon2id hash, consumes outstanding reset tokens, and revokes all existing sessions. It does not sign the user in, and a password-change email is sent when SMTP is available.

Development email is captured by Mailpit. `npm run db:up` starts PostgreSQL and Mailpit; open `http://localhost:8025` to inspect messages. The SMTP service uses `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, optional `SMTP_USER`/`SMTP_PASSWORD`, and `SMTP_FROM`. Defaults target local Mailpit on port 1025. Configure these variables for the chosen production SMTP provider, and set `FRONTEND_URL` to the trusted HTTPS frontend URL. The frontend verification page calls the backend after the user clicks Verify; set `AUTH_API_URL` when building the frontend for production (it defaults to `http://localhost:4000` locally). SMTP errors are not logged because provider errors can include message details or credentials.

The reusable `@Roles(...)` metadata and `RolesGuard` enforce database-backed roles on protected routes. `/auth/me` permits every defined role. Administrator APIs require an ADMIN or SUPER_ADMIN database role, verified email, live MFA-verified session, and CSRF validation on writes.

The Nest throttler currently uses in-process storage. For a multi-instance production deployment, configure a shared throttler store or enforce the same limits at the trusted edge so limits remain consistent across API instances. Set `TRUST_PROXY_HOPS` to the exact number of trusted reverse-proxy hops when deployed behind a proxy; keep backend access restricted to that proxy.

## Administrator access and RBAC

Roles use the existing Prisma enum: `CUSTOMER`, `EDITOR`, `REVIEWER`, `SUPPORT`, `ADMIN`, and `SUPER_ADMIN`. Public registration accepts no role field and always creates `CUSTOMER`. The reusable `SessionGuard`, `RolesGuard`, and `@Roles(...)` decorator validate server-side sessions and database roles. `GET /admin/profile` requires a live session, a verified email, and `ADMIN` or `SUPER_ADMIN`; unauthenticated users receive `401` and authenticated users without permission receive `403`. The endpoint returns profile fields only and writes an `admin.profile.viewed` audit record. The shared CSRF guard is attached to the admin controller so future state-changing routes must present the configured Origin and session-bound CSRF token.

Provision an administrator only from an interactive server-operator terminal, after registering and verifying the account:

```powershell
cd backend
npm run admin:promote
```

The command uses `DATABASE_URL`, asks for the verified account email, requires an exact typed confirmation, grants only `ADMIN`, and records a `SERVER_OPERATOR` audit event. It does not accept or create credentials and cannot be used through a public API.

Administrator authentication requires TOTP MFA. Password verification creates a short-lived challenge; only successful TOTP or one-time recovery-code verification creates an MFA-verified session. Admin routes fail closed without MFA configuration or a verified session. MFA secrets are encrypted using `ADMIN_MFA_ENCRYPTION_KEY`; recovery-code hashes are stored in PostgreSQL. See the MFA operations section below for provisioning and recovery details.

The frontend routes login responses using the server-returned role. Admin and super-admin sessions enter `/admin`; customer sessions return to the platform. The responsive admin shell validates `/auth/me` and `/admin/profile` before displaying its children. Dashboard, customers, question bank, exams, subscriptions, analytics, and settings navigation are present; unimplemented sections explicitly state that no data or metrics are available.

## Postman login flow

1. Send `POST http://localhost:4000/auth/login` with `Origin: http://localhost:3000`, `Content-Type: application/json`, and a verified user's email/password JSON body. Postman stores both response cookies.
2. Send `GET http://localhost:4000/auth/me`; Postman sends the session cookie and the response contains the current profile only.
3. Send `POST http://localhost:4000/auth/logout` with `Origin: http://localhost:3000` and `X-CSRF-Token` set to the value of the `dep_csrf` cookie. Postman sends both cookies automatically. Expect `204`; a later `/auth/me` should return `401`.

Use `__Host-dep_csrf` instead of `dep_csrf` when testing production HTTPS settings. Do not copy the HttpOnly session cookie into response JSON or logs.

## Postman email verification flow

1. Start the development services with `npm run db:up`, then register with `POST http://localhost:4000/auth/register`, `Origin: http://localhost:3000`, and `{ "name", "email", "password" }`.
2. Open Mailpit at `http://localhost:8025`, find the message for the registered address, and open its verification link. Click **Verify email** on the frontend page; link scanners do not consume the token automatically.
3. Alternatively call `POST http://localhost:4000/auth/verify-email` with the same Origin, `Content-Type: application/json`, and `{ "token": "..." }`. A valid token succeeds once; replayed and expired links are rejected.
4. To replace a link, call `POST http://localhost:4000/auth/resend-verification` with the same Origin and `{ "email": "..." }`. Expect the generic `202` response for existing and unknown addresses; inspect Mailpit for the new message. The previous link is invalidated.

## Postman password reset flow

1. Call `POST http://localhost:4000/auth/forgot-password` with `Origin: http://localhost:3000`, `Content-Type: application/json`, and `{ "email": "verified-account@example.com" }`. Expect the generic `202` response. Unknown addresses receive the identical response.
2. Open Mailpit at `http://localhost:8025` and follow the reset link. The frontend asks for a new password and confirmation; the API accepts customer passwords from 8 through 128 characters. Direct API testing can send `POST http://localhost:4000/auth/reset-password` with the same Origin and `{ "token": "...", "password": "a new password with 12 chars" }`.
3. Expect `200` and log in with the new password. The old password must receive `401`, all sessions issued before reset must receive `401` from `/auth/me`, and replaying the token must fail. The reset response does not set login cookies.

## Administrator MFA

1. Configure `ADMIN_MFA_ENCRYPTION_KEY` as a base64-encoded random 32-byte key, separately from the database and SMTP credentials. Store it in the ignored `backend/.env` for local development, or in the production secret manager. Start or restart NestJS from `backend` after changing its local configuration. Keep the same key across restarts and instances. If the database already contains encrypted administrator MFA credentials, recover the original key from the secret store or backup.
2. `npm run admin:promote` is an interactive server-operator command. It sets a 24-hour enrollment authorization for the newly promoted verified account. An existing administrator can be reauthorized using `npm run admin:mfa-reset`; this revokes sessions, invalidates challenges and recovery codes, and requires enrollment at next sign-in. Both commands require a TTY and exact typed confirmation and accept no credential arguments.
3. An administrator password sign-in returns a five-minute, single-use MFA challenge. Newly authorized administrators are sent to `/admin/mfa/enroll`. Select **Set up authenticator**, scan the QR code, enter a current six-digit TOTP, and save the one-time recovery codes before opening the dashboard. Later sign-ins use `/admin/mfa/verify`; `/admin/mfa/recover` consumes one recovery code. Administrator sessions are issued only after successful MFA.
4. MFA endpoints are `POST /auth/admin/mfa/enrollment/start`, `POST /auth/admin/mfa/enrollment/confirm`, `POST /auth/admin/mfa/verify` and `POST /auth/admin/mfa/recover`. Include the frontend `Origin` header. Enrollment start returns the secret only once. The database stores AES-256-GCM encrypted secrets, SHA-256 challenge hashes and SHA-256 recovery-code hashes. Challenges expire after five minutes and allow five attempts. Accepted TOTP steps cannot be reused.
5. `GET /admin/profile` and all current admin routes require a verified, unexpired server session with `mfaVerifiedAt`. Missing MFA key/configuration fails closed. Email verification and password-reset endpoints do not create sessions and cannot skip MFA; administrators must complete the normal MFA challenge after password sign-in.

If the administrator sign-in reports that verification is unavailable, check the NestJS startup log for an `AdminMfaService` warning. A missing or malformed key prevents `POST /auth/login` from issuing an MFA challenge and returns HTTP 503 after password verification. `GET /health` can still return HTTP 200 in this case. Confirm the backend is loading the intended configuration and restart it after restoring the key. If the enrollment authorization has expired, contact the server operator.

The app provides TOTP-based login and enrollment, not an automated account recovery channel. A verified administrator who loses both their authenticator and all recovery codes must contact an authorized server operator for the audited reset procedure. Keep the encryption key backed up through the operator's secret-management process.

## Start and check ClamAV locally

Run these commands from `backend` to start only ClamAV and wait for its health check.

```powershell
docker compose up -d --no-deps --wait clamav
docker compose ps clamav
```

The Compose scanner publishes port 3310 only on `127.0.0.1`. Add the following values to the ignored `backend/.env`. Restart NestJS from `backend` to load the settings.

```dotenv
DOCUMENT_SCANNER_HOST=127.0.0.1
DOCUMENT_SCANNER_PORT=3310
```

For a hosted scanner, restrict access to the backend over a private network. Keep the existing `DATABASE_URL` pointed at the home-server SSH tunnel when using ClamAV locally. The commands above start only the scanner service.

In the [Import Centre](http://localhost:3000/admin/imports#upload-question-papers), submit the question paper PDF, any separate answer key PDF, and the JSON manifest for scanning and preview. A missing configuration, unavailable scanner, timeout, or incomplete verdict returns HTTP 503 and blocks uploads. A detected threat returns HTTP 422. Check `docker compose logs --tail 40 clamav` if it is unhealthy, and restart NestJS after changing its environment.

### Reviewing previous-year KSR imports

Use the existing Account Test Higher and Lower categories and their Kerala Service Rules subjects. The Account Test package links to both KSR levels through their actual subject records. Keep the examination session, printed paper code, booklet code, and test date as separate fields. Match answers to the printed booklet's column in the official final key. Mark an official deletion as `DELETED` and leave the scored answer blank. Record uncertain transcription as `UNRESOLVED` with a review note.

In **Review and publishing**, choose **Imported drafts** and search by printed paper code to compare both languages with the private sources. The **Awaiting approval** view remains limited to submitted versions. Applicable marking rules, confirmed reproduction permission and independent approval are required before publication. A source key with unsupported PDF features can be represented by a static, visually verified copy with its official URL and the original checksum recorded in provenance. Source files, prepared paper manifests and answer keys belong in private storage.

## Stage 5 customer examination engine

The NestJS backend provides authenticated dynamic examination workspaces/catalogs, published free-sample paper discovery, saved practice and timed mock attempts, bilingual answer presentation, review markers, resume, server-side scoring, result history and owned result review. Attempt questions reference immutable Question Bank versions, and paper scoring rules are snapshotted when the attempt starts. Mock answers stay hidden until submission. Premium attempts fail closed because subscription entitlements are not implemented. KSR Higher and Lower appear under the `KSR` workspace while retaining their original exam/category identifiers. See the [Stage 5 examination API and Postman guide](docs/stage5-examination-api.md) and [SRS request mapping](docs/srs-requirement-mapping.md). The additive migration `20261223060000_customer_examination_engine_stage5` has been applied to the development PostgreSQL database through the existing SSH tunnel; use `cd backend && npm run db:migrate:deploy` for other environments.

## Stage 6 revision tools and learning analytics

Signed-in customers can bookmark published free-sample questions, review a private mistake list (incorrect answers open/reopen a mistake; a correct retry resolves it), and start bookmark, mistake, topic or unattempted practice sessions. Per-exam and KSR-combined workspaces report available content, attempt activity, topic performance and completed full papers without counting partial practice as full-paper completion. Historical scores remain unchanged and tied to their original question versions. Repeated-question analytics/practice remain deferred until verified duplicate relationships are represented in the content model. See the [Stage 6 API and Postman guide](docs/stage6-revision-analytics-api.md). Migration `20261223070000_revision_analytics_stage6` is additive and preserves existing attempts and published versions.

## Question Bank CMS Stage 1

The private administrative CMS backend provides configurable seeded categories (KSR Higher, KSR Lower, KFC, KTC, MOP and Accounts & Audit), exams, subjects, topics, examination papers, paper-specific scoring policies and manual draft questions. It stores source-document metadata, answer-key references, original question numbers, Unicode text, four ordered options, booklet-specific option mappings, and lifecycle/version foundations. Published question versions and their options/mappings are protected by PostgreSQL immutability triggers. Records use archival; no permanent deletion API exists.

The API is restricted to ADMIN and SUPER_ADMIN roles and requires a verified MFA session and CSRF validation for writes. EDITOR/REVIEWER access is unchanged pending the SRS permission matrix. Drafts and answer keys have no public endpoint. Review workflows and full CMS screens are out of scope. See [Question Bank CMS API and Postman examples](docs/question-bank-api.md). Apply additive schemas with `cd backend && npm run db:migrate:deploy`.

## Question Bank secure import Stage 2

The backend accepts ClamAV-scanned PDF and strict UTF-8 JSON imports. Integer version 1 remains compatible; schema version `2.0` adds Section 08 answer-key type, original language, source references, scoring policy, rule effective dates and per-booklet mappings. Imports validate and preview source PDFs, record hashes and provenance, and create `DRAFT`/`UNREVIEWED` question versions only. Reviewer identity and verification evidence are server-controlled. It includes private storage, authorized audited source retrieval, idempotent batch creation, safe failed-batch retry/cancellation, page and topic validation, and advisory similar-question suggestions. It has no OCR or AI extraction. Set `DOCUMENT_STORAGE_DIR` to persistent private storage and configure `DOCUMENT_SCANNER_HOST`/`DOCUMENT_SCANNER_PORT`; Docker Compose provides a loopback ClamAV service at port 3310. Scanning fails closed if unavailable. See the [v1 schema and example](docs/schemas/question-bank-import-v1.schema.json), [v2 schema and example](docs/schemas/question-bank-import-v2.schema.json), [API/Postman documentation](docs/question-bank-api.md), and [SRS requirement mapping](docs/srs-requirement-mapping.md). Apply the additive migration `20261223020000_srs_import_contract_v2` with `cd backend && npm run db:migrate:deploy`; do not reset the database.

## Question Bank review and publishing Stage 3

The backend provides review queue/details, authorized source comparison, lifecycle validation/submission/approval/rejection/comments/history, independent bulk validation/approval results, paper and question publication, access-tier classification, admin preview, withdrawal, and a safe public free-sample endpoint. Publication requires complete source and reproduction-permission evidence, resolved required fields, an official answer and valid scoring policy. Published question versions remain immutable; withdrawn content is excluded from new customer samples and historical versions remain intact. Public sample payloads omit answer keys. Premium entitlement delivery and the exam engine are not implemented in this stage. Only existing `ADMIN`/`SUPER_ADMIN` roles may use the review/publishing APIs while reviewer/editor grants remain pending policy approval; approval requires a different administrator than the content creator. All routes use existing session, verified-email, MFA, RBAC, CSRF and audit controls. Bulk paper review streams per-question progress, uses a five-minute request timeout, refreshes statuses after timeout or network failure, and never replays a lost publication response. Retry after refresh: completed questions are already at their next lifecycle stage and are skipped safely. See the [Stage 3 API and Postman guide](docs/question-bank-api.md). The additive migration `20261223030000_question_review_publish_stage3` was applied with `cd backend && npm run db:migrate:deploy`; never reset the database.

## Question reports and corrections Stage 4

Authenticated customers can report accessible published question versions, then view only their own reports. Reports are limited per IP and account and are unique per customer/version. Administrators with verified MFA sessions can search and resolve reports, create a correction draft copied from a published version, compare version history, and use the existing validate, review, approve and publish endpoints. New reports notify verified administrators through the configured SMTP service; delivery failures do not discard the report. A different administrator must approve the correction. Publication transactionally supersedes the prior published version; PostgreSQL permits only one active published version per question and preserves published content, options and booklet mappings. The new version stores the historical official answer separately from any current-rule answer. Withdrawal excludes a question from new previews without deleting its version history. No examination attempts or scores are changed. The public preview returns question/version IDs for reporting but no correct answers or premium questions. Apply migrations `20261223040000_question_corrections_stage4` and `20261223050000_versioned_booklet_mappings` with `cd backend && npm run db:migrate:deploy`.

## Verification

From `backend/`:

- `npm test` runs registration, login, email verification, password reset, MFA, document security, import lifecycle, review/publishing and correction service unit tests.
- `npm run test:integration` runs PostgreSQL-backed auth, Question Bank, import and review workflow tests plus real ClamAV checks. It requires migrations applied, PostgreSQL reachable through the configured SSH tunnel, and ClamAV available at the configured scanner host/port (`docker compose up -d clamav` starts the isolated development service).
- `npm run build` generates Prisma Client and compiles NestJS. Apply pending schema changes with `npm run db:migrate:deploy`.
- `npm audit` checks backend dependencies; ClamAV signature scanning fails closed when the service is unavailable.

## Frontend

From `frontend/`, use `npm run dev` for port 3000, `npm run build` for a production build, and `npm run start` to serve it. Set `AUTH_API_URL` before building for production. Login, password recovery, and administrator MFA enrollment/verification/recovery pages use the existing responsive design.

### Final Stage 7B database verification (2026-12-23)

The development `DATABASE_URL` remains pointed at the home-server PostgreSQL through the SSH tunnel on `127.0.0.1:15432`; the separate local Docker PostgreSQL continues to use host port `5433`. The tunnel and database connection were reachable during verification. The home-server database reports all 17 Prisma migrations applied and no pending migrations. Unit tests passed (48/48). PostgreSQL integration tests passed (13/13) after deploying migrations into an isolated, uniquely named schema on the home server; that temporary schema was dropped after the run. No public-schema reset or data transfer was performed. Backend and frontend production builds passed, and `npm audit` reported zero vulnerabilities in both projects. The integration test process emitted a Node `pg` overlapping-query deprecation warning, but all tests passed. Razorpay credentials were not configured, so actual TEST-mode provider transactions remain unverified; live payments remain disabled. Stage 7C has not started.

## Stage 7A subscriptions and Stage 7B Razorpay TEST payments

The backend includes versioned exam packages and plans, the 24-hour free trial, premium entitlement checks, customer subscription APIs, MFA/CSRF-protected plan and billing configuration, and audited super-admin overrides. Stage 7B adds Razorpay TEST-only one-time orders and recurring subscriptions, the customer `/subscriptions` page with hosted checkout, server-side checkout/order/payment verification, captured-payment entitlement activation, raw-body signed and idempotent webhook processing, paid-period-safe cancellation and independent billing-method switches. Live keys and live processing are rejected. Global payment switches start disabled and require test credentials to enable; AUTO_RENEW additionally requires merchant UPI AutoPay capability. The documented 60-day plan cadence is `daily` with interval 60. Trial expiry does not charge customers. See [Stage 7A API](docs/stage7a-subscriptions-api.md) and [Razorpay Stage 7B API/Postman guide](docs/razorpay-stage7b-api.md). Configure only secrets in the ignored local `backend/.env`; [backend/.env.example](backend/.env.example) lists variable names. No provider credentials were available during this verification, so no real gateway transaction was executed.

## Stage 7C payment management, refunds and reconciliation

Customers can view their own payment history, download receipts, view billing notifications, and manage AutoPay cancellation. Administrators can search and export payment reports, request and approve partial or full refunds (approval requires a second administrator), retry provider refund processing, and run/view reconciliation reports. Refunds use integer paise and stable idempotency receipts; confirmed provider state is required before a payment is marked refunded. Reconciliation compares local payment/refund records with Razorpay payment and settlement data. Scheduled in-app/email notifications cover payment events and subscription/trial lifecycle reminders. Existing paid access is not shortened automatically after a refund; the product access policy remains a pending decision. Settlement reconciliation remains subject to provider report availability. Live payments remain disabled.

Apply the additive migration with `cd backend && npm run db:migrate:deploy`; it adds refund, notification and reconciliation records without resetting existing data. The home-server migration status is 18 applied with none pending. See the [Stage 7C API and Postman guide](docs/stage7c-payment-management-api.md), [Stage 7B Razorpay contract](docs/razorpay-stage7b-api.md), and [SRS mapping](docs/srs-requirement-mapping.md). Verification on 2026-12-24: backend unit tests passed (50/50); PostgreSQL integration tests passed (13/13) in an isolated disposable schema on the home-server database, which was removed after the run; backend and frontend production builds and frontend lint passed; backend and frontend `npm audit` reported zero vulnerabilities. Razorpay TEST credentials were not configured, so gateway-backed transactions and settlement reconciliation were not exercised; provider behavior is covered by mocks only.

## Stage 8A customer frontend

The customer experience now includes a responsive independent landing site, live configured plan pricing, database-backed examination catalog, customer dashboard and account, catalog-driven examination workspaces, practice and timed mock screens, server-scored results, bookmark/mistake revision, question reporting, and existing subscription/payment history/receipt/AutoPay screens. Registration, login routing, email verification and password recovery are connected to the existing auth APIs. Public read-only endpoints `GET /public/examinations/catalog` and `GET /public/subscriptions/plans` return only safe catalog and plan metadata; all attempt, answer, score and entitlement rules remain on the server. The browser language preference supports English and Malayalam, and questions use the existing EN/ML attempt API.

Policy routes are present at `/privacy`, `/terms`, `/refund-policy` and `/cancellation-policy`, each marked pending owner/legal approval. `/support` explains that public contact details are not configured. Profile editing, a dedicated authenticated password-change API and notification preference controls are not available in the backend and are identified as pending. No policy language or support details were invented. Configure `NEXT_PUBLIC_AUTH_API_URL` in `frontend/.env` for the browser-visible API origin; [frontend/.env.example](frontend/.env.example) contains only the local URL.

The Stage 8A API and verification guide is [docs/stage8a-customer-frontend.md](docs/stage8a-customer-frontend.md). `cd frontend && npm run test:e2e` runs Playwright Chromium checks on an isolated port 3100. The suite covers responsive landing/language navigation, axe WCAG 2.1 AA checks, registration validation, policy notices and an authenticated synthetic journey through practice, mock exams and results using intercepted test API fixtures. That journey verifies frontend behavior; it is not a real backend integration test and does not use production accounts. The separate backend suite exercises real APIs using disposable PostgreSQL schemas. Direct browser verification with a seeded backend customer and SMTP environment remains pending. Razorpay TEST credentials are not configured; gateway-backed verification remains pending, and live payments stay disabled. Stage 8A verification on 2026-12-24: backend unit tests passed (50/50), PostgreSQL integration tests passed (13/13) using a disposable schema on the home-server SSH tunnel, frontend Playwright tests passed (5/5), frontend lint and both production builds passed, and `npm audit` reported zero vulnerabilities in each project. No Stage 8A migration was required. The database test run emitted an existing `pg` overlapping-query deprecation warning; it did not fail tests.


## Stage 8B administrator frontend

The admin console now includes live dashboard metrics, catalog management, bilingual question drafts and version history, secure PDF/JSON import operations, review/publish controls, question reports/corrections, customer verification and account history, package availability and versioned plans, payment/refund/reconciliation panels, settings, and audit-log search. It reuses the existing ADMIN/SUPER_ADMIN, verified-account, TOTP MFA, CSRF, RBAC and audit controls. New protected read APIs are `GET /admin/dashboard`, `GET /admin/customers`, `GET /admin/customers/:id`, and `GET /admin/audit-logs`; package availability uses the audited `PATCH /admin/subscription-packages/:id/availability`. Customer API select lists exclude password hashes, session and OTP secrets, MFA/recovery material, phone numbers and gateway credentials. No roles or Prisma models were added. See [Stage 8B API and Postman guide](docs/stage8b-admin-frontend.md).

The subscription-page loading failure was caused by an outdated local API process: health returned 200 while the plans route returned 404. Restarting the API using the current source restored `GET /public/subscriptions/plans`. The home-server database already contained all five configured plans (MOP ₹129/₹99; Account Test Higher & Lower ₹249/₹199; Attenders, KER and Executive ₹149/₹119), with 60-day paid validity and a 24-hour free trial. The frontend now has live-browser verification against that endpoint; disabled payment methods do not hide plan pricing. No plan or customer records were changed.

Stage 8B verification on 2026-12-24: backend unit tests passed (50/50); PostgreSQL-backed integration tests passed (14/14) using isolated disposable schemas on the home-server tunnel, including dashboard/customer role and data privacy coverage; browser tests passed (6/6 fixture tests plus the opt-in live-plan browser test); frontend lint and frontend/backend production builds passed; both `npm audit` checks reported zero vulnerabilities. Prisma reported 18 applied migrations and no pending migrations. No Stage 8B migration was needed. Razorpay TEST credentials remain unavailable, so provider transactions remain mocked/unverified and live payments stay disabled. Stage 8C has not started.

## Stage 8C stabilization

Use http://localhost:3000 for the customer site and http://localhost:3000/admin/sign-in for administrator sign-in. The administrator dashboard is at http://localhost:3000/admin. See the [Stage 8C operations guide](docs/stage8c-operations.md) for account setup, operator provisioning, MFA and recovery, API changes, and database test commands.

The refreshed study site links each configured package to its examinations and categories. Account Test and Kerala Service Rules have dedicated workspaces. The paper browser filters by subject, year, session, topic and code, and shows available mock, practice, resume and result actions. Administrators can open the scanned, two-step PDF and JSON import directly at `http://localhost:3000/admin/imports#upload-question-papers`. See the [website and Import Centre operations guide](docs/website-operations.md) for setup, upload, review, catalog approval and verification.

The website refresh was verified on 2026-12-25 with 53 backend unit tests, 14 PostgreSQL integration tests, six Chromium fixture tests, a live pricing check, and a database-backed Chromium journey covering administrator enrollment and returning MFA, real ClamAV import, independent publication, and customer practice, mock exams, reports and mistake revision. Frontend lint and both production builds passed. Both full and production-only npm audits reported zero vulnerabilities. Prisma reported 18 applied migrations over the home-server tunnel. The [desktop and mobile screenshot index](docs/website-operations.md#browser-evidence) contains 38 captures. The persistent catalog still awaits approved exam and paper content, and Razorpay Test Mode verification awaits credentials.

Customer registration now needs only a name, email and unique password of 8 to 128 characters. Customers can sign in immediately. Email verification remains available in Account settings and is required for password recovery, trial eligibility and checkout. The change-password form requires the current password and signs the customer out on all devices. New passwords are screened against Have I Been Pwned through a padded hash-prefix lookup. Login retains Argon2id verification and does not rely on that external check. The eight-character minimum is below the current NIST recommendation for password-only accounts.

The customer dashboard, study and admin navigation, account screens, pricing and review forms use a shared navy and royal-blue design. Browser answer saving and bookmark removal now use the supported CORS methods. The home-server catalog has active categories and package pricing but no examination or question content. The catalog explains that state and links to existing plans. Creating catalog records requires owner approval. No production deployment or Prisma migration is part of this stage.

Verification on 2026-12-24: 52 backend unit tests, 14 PostgreSQL integration tests, six fixture-based Chromium tests, the live public-pricing check and the live customer/administrator Chromium journey passed. Frontend lint and both production builds passed, and both dependency audits reported zero vulnerabilities. The built frontend returned HTTP 200 on 37 route smoke checks. Prisma reported 18 applied migrations and none pending through the home-server tunnel. The test runners used disposable schemas and removed the confirmed schemas left by interrupted runs. The shared catalog still has no exams or questions, and its five existing plans are intact. Real Razorpay TEST transactions remain pending. See the [verification and desktop/mobile screenshots](docs/stage8c-operations.md).
