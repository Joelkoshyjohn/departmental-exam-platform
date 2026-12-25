# Website and Import Centre operations

## Service addresses

| Service | Local address |
| --- | --- |
| Customer website | `http://localhost:3000` |
| Administrator sign-in | `http://localhost:3000/admin/sign-in` |
| Administrator console | `http://localhost:3000/admin` |
| Upload question papers | `http://localhost:3000/admin/imports#upload-question-papers` |
| API health | `http://localhost:4000/health` |

Use the same hostname on both services. Set `WEB_ORIGIN` to the frontend origin and `NEXT_PUBLIC_AUTH_API_URL` to the browser-visible backend origin, then rebuild the frontend and restart the backend after changing configuration. Use the home-server PostgreSQL connection through the existing SSH tunnel on `127.0.0.1:15432`. Confirm it with `npx prisma migrate status` from `backend`.

## Set up administrator access

1. Create a dedicated account through the registration page with an email you control and a unique strong password. Open the verification link from that account's inbox. With local Mailpit enabled, open `http://localhost:8025`. Use Account settings to resend the verification email if needed.
2. An authorized server operator must confirm the target database and configure `ADMIN_MFA_ENCRYPTION_KEY` with a separately managed base64-encoded 32-byte key. Use an interactive server terminal in `backend` and run `npm run admin:promote`.
3. Enter the verified account email and type the exact `PROMOTE <email>` confirmation. Promotion is audited and authorizes first-time authenticator setup for 24 hours.
4. Open administrator sign-in and enter the account's website password. Choose **Set up authenticator** and scan the QR code with a TOTP app. Enter the current six-digit code. Keep the setup screen private.
5. Save the one-time recovery codes in a private password manager or secure offline storage. Confirm that you saved them, then continue to the dashboard.
6. At later sign-ins, enter the current code or select **Use a recovery code** and enter one unused code. If neither is available, ask an authorized operator to run `npm run admin:mfa-reset` and repeat enrollment. Use the operator procedure if the enrollment window has expired.

An incorrect email or password produces the generic credential message. A verified password can then lead to email verification, MFA setup, or a returning MFA challenge depending on the account. If the console cannot establish a session, check the URL, API health, active SSH tunnel, exact configured web origin, and backend MFA configuration. Review authorization and email verification through approved operator access.

## Import, review and publish papers

1. Sign in as an enrolled administrator and choose **Upload question papers** on the dashboard. Use **Examinations** to configure the exam and subject after catalog approval. The exam's category determines its Higher or Lower level.
2. In the upload form, choose that examination and subject, then enter the year and session from the manifest. Attach the paper PDF and any separate answer-key PDF. For a combined document, set the manifest's existing combined-document flag. Attach a UTF-8 JSON manifest conforming to [integer version 1](examples/question-bank-import-v1.example.json) or [version 2.0](examples/question-bank-import-v2.example.json). Replace all synthetic metadata with authorized source and reproduction-permission evidence.
3. Choose **Scan files and preview**. ClamAV and the server's PDF and manifest checks run before preview. Check the matching examination, year, session, answer summary and first 20 questions. Resolve reported errors before saving. The manifest supplies the question text and answers.
4. Choose **Save imported drafts**. Saving revalidates the files and uses an idempotency key for retries. The batch detail lists imported questions, and import history records the batch status. Retry eligible failed batches or cancel failed or validation-failed batches. Correct invalid input and start a new preview with the updated files.
5. Validate each draft, then submit it for independent review. The second administrator reviews the source documents and rights evidence in **Review and publishing**, approves eligible questions, and publishes with an explicit free-sample or premium classification. PDFs and answer keys stay in private storage. Original practice content and authorized reproductions must be identified accurately.

Use the [Question Bank API and Postman examples](question-bank-api.md) for authenticated multipart requests. Run the local scanner before testing. The API fails closed when scanning is unavailable.

## Catalog configuration proposal

Current package membership is taken from the plan API. The Account Test page links to KSR, KFC, KTC and Indian Accounts and Audit as separate catalog workspaces unless the configured plan includes them. Confirm the approved subjects and coverage matrix before changing memberships or access.

For a repeatable operator setup, look up every existing category by code and create only missing examination and subject records with approved stable codes. Match an examination by category and exam code, and match a subject by examination and subject code. Review differences before applying any update to an existing record. If plan membership needs to change, create a new version once with the approved IDs and pricing, keeping earlier terms intact. Source evidence, original text, publication rights, years and answer keys must come from approved content preparation. The real catalog requires owner approval before these writes.

## Technical handover

- Read the [Stage 8C handover](stage8c-operations.md) for registration, verification, trial, MFA and environment setup. Customers can sign in with an eight-character registration password and study free samples before email verification. Email recovery, mobile verification, trials and checkout retain their eligibility checks.
- Package navigation uses `/examinations/packages/<package-code>`. Category navigation uses `/examinations/workspaces/<category-code>`, including `KSR`, `KSR_HIGHER` and `KSR_LOWER`. Links to actual examination and paper actions use backend-assigned IDs.
- [Examination API](stage5-examination-api.md) describes paper metadata, attempt resume, scoring and answer visibility. [Subscription API](stage7a-subscriptions-api.md) describes trial and entitlement rules. Live gateway processing remains disabled. Razorpay Test Mode requires separate credentialed verification.
- PostgreSQL tests and the opt-in real Chromium test use disposable schemas on the restored SSH tunnel. The browser test uses real local ClamAV at `127.0.0.1:3310` and its own temporary private document directory. Staff fixture accounts are scoped to that schema.

The refreshed build was checked on 11 localhost routes. Chromium tested eight production pages for horizontal overflow at 360, 390, 768, 1024 and 1440 px with reduced motion enabled. Operator promotion was exercised interactively in a disposable schema and checked for both MFA enrollment authorization and the operator audit event. The development catalog still contains 11 active categories and five active packages, with exams, subjects, topics, papers and questions awaiting configuration. All 18 database migrations are applied. There is no new database migration for this refresh.

Verification passed for all 53 backend unit tests, all 14 PostgreSQL integration tests, six Chromium fixture tests, the live pricing check and the isolated administrator and customer Chromium journey. Frontend lint, backend and frontend production builds, and both full and production dependency audits passed. The integration suite checked concurrent exam submission and the resulting scores. The database driver emitted an existing `pg` deprecation warning during some integration runs.

From `backend`, run `npm test`, `npm run test:integration`, `npm run build` and `npm audit --omit=dev`. From `frontend`, run `npm run lint`, `npm run build`, `npm run test:e2e -- e2e/customer-public.spec.ts` and `npm audit --omit=dev`.

For live journeys and desktop/mobile evidence, build the backend and run this from `frontend`:

```powershell
$env:DEP_STAGE8C_DB = 'true'
$env:DEP_STAGE8C_SCREENSHOTS = 'true'
$env:DEP_E2E_API_URL = 'http://127.0.0.1:4100'
npm.cmd run test:e2e -- e2e/stage8c-live.spec.ts
```

Screenshots are written to `frontend/test-results/journeys`. The test captures the MFA challenge before entry, and excludes the enrollment QR code, setup key, and recovery codes.

### Browser evidence

The published screenshots use the isolated test catalog and synthetic accounts. Desktop captures use 1440 px and mobile captures use 390 px.

| Page | Desktop | Mobile |
| --- | --- | --- |
| Landing | [Desktop](screenshots/workspace-refresh/home-desktop.webp) | [Mobile](screenshots/workspace-refresh/home-mobile.webp) |
| Registration | [Desktop](screenshots/workspace-refresh/register-desktop.webp) | [Mobile](screenshots/workspace-refresh/register-mobile.webp) |
| Sign-in | [Desktop](screenshots/workspace-refresh/login-desktop.webp) | [Mobile](screenshots/workspace-refresh/login-mobile.webp) |
| Dashboard | [Desktop](screenshots/workspace-refresh/dashboard-desktop.webp) | [Mobile](screenshots/workspace-refresh/dashboard-mobile.webp) |
| Catalog | [Desktop](screenshots/workspace-refresh/catalog-desktop.webp) | [Mobile](screenshots/workspace-refresh/catalog-mobile.webp) |
| Account Test | [Desktop](screenshots/workspace-refresh/account-test-desktop.webp) | [Mobile](screenshots/workspace-refresh/account-test-mobile.webp) |
| Kerala Service Rules | [Desktop](screenshots/workspace-refresh/ksr-desktop.webp) | [Mobile](screenshots/workspace-refresh/ksr-mobile.webp) |
| Paper browser | [Desktop](screenshots/workspace-refresh/paper-browser-desktop.webp) | [Mobile](screenshots/workspace-refresh/paper-browser-mobile.webp) |
| Practice | [Desktop](screenshots/workspace-refresh/practice-desktop.webp) | [Mobile](screenshots/workspace-refresh/practice-mobile.webp) |
| Timed mock | [Desktop](screenshots/workspace-refresh/mock-desktop.webp) | [Mobile](screenshots/workspace-refresh/mock-mobile.webp) |
| Result | [Desktop](screenshots/workspace-refresh/result-desktop.webp) | [Mobile](screenshots/workspace-refresh/result-mobile.webp) |
| Subscriptions | [Desktop](screenshots/workspace-refresh/subscriptions-desktop.webp) | [Mobile](screenshots/workspace-refresh/subscriptions-mobile.webp) |
| Administrator sign-in | [Desktop](screenshots/workspace-refresh/admin-sign-in-desktop.webp) | [Mobile](screenshots/workspace-refresh/admin-sign-in-mobile.webp) |
| Administrator MFA | [Desktop](screenshots/workspace-refresh/admin-mfa-desktop.webp) | [Mobile](screenshots/workspace-refresh/admin-mfa-mobile.webp) |
| Administrator dashboard | [Desktop](screenshots/workspace-refresh/admin-desktop.webp) | [Mobile](screenshots/workspace-refresh/admin-mobile.webp) |
| Question Bank CMS | [Desktop](screenshots/workspace-refresh/admin-question-bank-desktop.webp) | [Mobile](screenshots/workspace-refresh/admin-question-bank-mobile.webp) |
| Question Paper Import Centre | [Desktop](screenshots/workspace-refresh/admin-imports-desktop.webp) | [Mobile](screenshots/workspace-refresh/admin-imports-mobile.webp) |
| Plans and pricing | [Desktop](screenshots/workspace-refresh/admin-plans-desktop.webp) | [Mobile](screenshots/workspace-refresh/admin-plans-mobile.webp) |
| Payment management | [Desktop](screenshots/workspace-refresh/admin-payments-desktop.webp) | [Mobile](screenshots/workspace-refresh/admin-payments-mobile.webp) |
