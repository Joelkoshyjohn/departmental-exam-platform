# Premium interface captures

Captured from the running local Next.js app on 31 December 2026 at 1440px desktop and 390px mobile widths.

- `before/` contains the existing appearance captured during a disposable PostgreSQL browser journey, before the new shared stylesheet was enabled. Some catalog sections were still loading when the home-server connection became unavailable. These are test accounts and isolated test content, not production users.
- `after/` contains the revised interface with explicitly synthetic API fixtures from `frontend/e2e/design-screenshots.spec.ts`. The seven TEST-KSR papers illustrate the table layout; they are not the real imported papers. The empty plan list is an intentional fixture, not a claim about configured prices. Database-backed captures are listed below.

| Page | Before | After |
| --- | --- | --- |
| Home, desktop | [Before](before/home-desktop.png) | [After](after/home-desktop.png) |
| Home, mobile | [Before](before/home-mobile.png) | [After](after/home-mobile.png) |
| Sign in, desktop | [Before](before/login-desktop.png) | [After](after/login-desktop.png) |
| Sign in, mobile | [Before](before/login-mobile.png) | [After](after/login-mobile.png) |
| Register, desktop | [Before](before/register-desktop.png) | [After](after/register-desktop.png) |
| Register, mobile | [Before](before/register-mobile.png) | [After](after/register-mobile.png) |
| Examination catalog | — | [Desktop](after/catalog-desktop.png), [mobile](after/catalog-mobile.png) |
| New paper review | — | [Desktop](after/admin-review-desktop.png), [mobile](after/admin-review-mobile.png) |

Recreate fixture captures from `frontend` with `DEP_DESIGN_SCREENSHOTS=true npx playwright test e2e/design-screenshots.spec.ts` (set the environment variable using the syntax of your shell).

## Database-backed journey after recovery

The complete disposable-schema journey passed and captured 20 pages at desktop and mobile widths (40 images). All accounts, papers and questions are synthetic. Capture points exclude MFA enrollment secrets and source-document previews. Some images show loading states; the practice/mock heading separators were corrected from question marks to slashes after capture.

| Page | Desktop | Mobile |
| --- | --- | --- |
| account-test | [Desktop](after-live/account-test-desktop.png) | [Mobile](after-live/account-test-mobile.png) |
| admin | [Desktop](after-live/admin-desktop.png) | [Mobile](after-live/admin-mobile.png) |
| admin-imports | [Desktop](after-live/admin-imports-desktop.png) | [Mobile](after-live/admin-imports-mobile.png) |
| admin-mfa | [Desktop](after-live/admin-mfa-desktop.png) | [Mobile](after-live/admin-mfa-mobile.png) |
| admin-payments | [Desktop](after-live/admin-payments-desktop.png) | [Mobile](after-live/admin-payments-mobile.png) |
| admin-plans | [Desktop](after-live/admin-plans-desktop.png) | [Mobile](after-live/admin-plans-mobile.png) |
| admin-question-bank | [Desktop](after-live/admin-question-bank-desktop.png) | [Mobile](after-live/admin-question-bank-mobile.png) |
| admin-review | [Desktop](after-live/admin-review-desktop.png) | [Mobile](after-live/admin-review-mobile.png) |
| admin-sign-in | [Desktop](after-live/admin-sign-in-desktop.png) | [Mobile](after-live/admin-sign-in-mobile.png) |
| catalog | [Desktop](after-live/catalog-desktop.png) | [Mobile](after-live/catalog-mobile.png) |
| dashboard | [Desktop](after-live/dashboard-desktop.png) | [Mobile](after-live/dashboard-mobile.png) |
| home | [Desktop](after-live/home-desktop.png) | [Mobile](after-live/home-mobile.png) |
| ksr | [Desktop](after-live/ksr-desktop.png) | [Mobile](after-live/ksr-mobile.png) |
| login | [Desktop](after-live/login-desktop.png) | [Mobile](after-live/login-mobile.png) |
| mock | [Desktop](after-live/mock-desktop.png) | [Mobile](after-live/mock-mobile.png) |
| paper-browser | [Desktop](after-live/paper-browser-desktop.png) | [Mobile](after-live/paper-browser-mobile.png) |
| practice | [Desktop](after-live/practice-desktop.png) | [Mobile](after-live/practice-mobile.png) |
| register | [Desktop](after-live/register-desktop.png) | [Mobile](after-live/register-mobile.png) |
| result | [Desktop](after-live/result-desktop.png) | [Mobile](after-live/result-mobile.png) |
| subscriptions | [Desktop](after-live/subscriptions-desktop.png) | [Mobile](after-live/subscriptions-mobile.png) |
