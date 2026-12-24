# Stage 8A customer frontend

## Routes

| Route | Purpose | Data source / status |
|---|---|---|
| `/` | Independent landing page, features, FAQ and configured plan cards | Public catalog plans; no fabricated metrics |
| `/examinations` | Active catalog of categories, examinations, subjects, topics and published sample counts | `GET /public/examinations/catalog` |
| `/examinations/:examId` | Customer study workspace, configured paper practice, mock exam and topic practice | Stage 5/6 customer APIs |
| `/dashboard` | Customer access, real progress, completed papers, recent attempts, resumable attempts and billing notices | `GET /auth/me`, catalog, workspace summaries, attempt history, `/subscriptions/me`, notifications |
| `/attempts/:attemptId` | Practice and mock session, bilingual selection, server autosave, question palette, review markers, bookmark and report | Stage 5/6/4 customer APIs |
| `/results`, `/results/:attemptId` | Owned result history, server score, answer review, topic performance and mistake retry | Stage 5/6 customer APIs |
| `/revision/bookmarks`, `/revision/mistakes` | Owned revision lists and practice entry points | Stage 6 customer APIs |
| `/account` | Profile/email status, mobile OTP verification, trial activation, subscription status and language preference | Existing auth and Stage 7A APIs |
| `/subscriptions` | Current plan terms/prices, checkout, AutoPay consent, payment history, receipts, cancellation and billing notifications | Public plan endpoint and Stage 7A–7C APIs; live payment disabled |
| `/register`, `/login`, `/verify-email`, `/forgot-password`, `/reset-password` | Existing secure account flows with customer routing | Existing auth endpoints |
| `/privacy`, `/terms`, `/refund-policy`, `/cancellation-policy` | Policy routes clearly marked for owner/legal approval | No invented approved policy |
| `/support` | Contact route | States that an approved public support contact has not been configured |

The customer UI preserves independent branding and the non-affiliation disclaimer. Exam and plan data comes from the database. Public catalog responses contain catalog metadata and published free-sample counts only; customer attempt, answer and entitlement routes retain their existing server guards. Practice feedback and mock results use server responses; the browser does not calculate authoritative scores. Answers remain hidden during a mock until finalization.

## API additions

- `GET /public/examinations/catalog` returns active catalog metadata and published free-sample paper/question counts. It contains no question text, answer keys, customer data or premium content.
- `GET /public/subscriptions/plans` returns current active plan price, duration, trial and enabled billing-method metadata. It contains no credentials or customer purchase data.

Existing authenticated operations still require the HttpOnly session cookie. Mutations are sent with the readable CSRF cookie value in `X-CSRF-Token` and the configured frontend Origin. Set `NEXT_PUBLIC_AUTH_API_URL` to the public API origin for browser requests; keep secrets in backend-only environment variables.

## Verification

- `cd frontend && npm run lint`
- `cd frontend && npm run build`
- `cd frontend && npm run test:e2e` launches an isolated development server on port 3100 and runs Chromium public-flow/accessibility checks. It does not create customer accounts or use production data.
- `cd backend && npm test`
- `cd backend && npm run test:integration` runs the database-backed suite using disposable schemas.
- `cd backend && npm run build`

Verification on 2026-12-24: backend unit tests 50/50, PostgreSQL integration tests 13/13, Playwright browser tests 5/5, frontend lint, frontend/backend production builds, and both npm security audits passed. Integration tests used the home-server PostgreSQL SSH tunnel at `127.0.0.1:15432` and a uniquely named disposable schema; it was removed after the run. No Prisma migration was needed.

The browser suite covers responsive landing navigation, English/Malayalam switching and Malayalam question rendering, axe WCAG 2.1 AA checks, registration password confirmation, policy-review notices, and a synthetic customer journey through login routing, practice answer feedback, bookmark/report actions, timed mock review markers and results. The authenticated browser journey intercepts API calls with clearly labelled test fixtures; it verifies frontend behavior and is not a real backend integration test. Existing PostgreSQL-backed backend tests cover the real APIs. Premium purchase, mobile OTP delivery and browser flows against a seeded backend still need a dedicated non-production environment. Razorpay transactions require Stage 7B TEST credentials and remain pending.

## Owner decisions and API gaps

- Owner/legal approval is required for privacy, terms, refunds and cancellation. Support contact details are not configured.
- Direct profile edits and a dedicated authenticated password-change operation are absent. Password recovery by verified email exists.
- Notification preference controls are absent; customers can view and mark billing notices read.
- Mobile verification uses the existing configurable OTP delivery service. Production is fail-closed unless a provider is configured; no production bypass is introduced.
- Current public plan/catalog endpoints are read-only. All session, entitlement, scoring and publication decisions remain server-side.

## Premium design review pass

The visual redesign is scoped to `/` and `/subscriptions`. Their route-aware navigation and footer treatment changes only on those routes. The remaining customer pages retain their existing visual design pending owner approval. No authentication, attempt, pricing or billing logic changed.

Desktop and mobile browser captures use the live public catalog and plan endpoints; they contain public configuration only. [Landing page — desktop](screenshots/stage8a-premium-home-desktop.png), [landing page — mobile](screenshots/stage8a-premium-home-mobile.png), [subscription page — desktop](screenshots/stage8a-premium-plans-desktop.png), and [subscription page — mobile](screenshots/stage8a-premium-plans-mobile.png).

At capture time the backend returned 10 active category entries with no exam records linked to them, and no paid billing methods were enabled for the displayed plans. The UI reports these states directly. Administrator plan prices, 60-day paid terms, and trial duration are read from the backend.
