# Stage 8C operations and handover

## Local website and accounts

- Customer website: `http://localhost:3000`
- Administrator console: `http://localhost:3000/admin`
- Administrator sign-in: `http://localhost:3000/admin/sign-in`, also linked in the footer
- API and health check: `http://localhost:4000/health`

Use the same hostname throughout local testing. `WEB_ORIGIN` must exactly match the browser's frontend origin. Set `NEXT_PUBLIC_AUTH_API_URL` to the browser-visible backend origin before building the frontend. Keep HTTPS and the existing cookie configuration for production.

Customers create an account with a name, email, and password, then sign in with those credentials. Customers can study with or without a verified email. Verify the email from Account settings to use email recovery, check free-trial eligibility or begin checkout. Trials still require a verified mobile identity and do not convert to a paid plan. Some services, including mobile verification and email delivery, require their configured providers.

## Administrator setup

1. In the local development environment, register a dedicated account with an email address you control and a strong unique password. Confirm the link from its inbox or request another from Account settings. If using Mailpit, start only the Mailpit service with `docker compose up -d mailpit` from `backend` and open `http://localhost:8025`.
2. An authorized server operator should confirm that the backend uses the intended database and that `ADMIN_MFA_ENCRYPTION_KEY` has been configured with a separately stored, base64-encoded random 32-byte key.
3. From an interactive authorized operator terminal, run:

   ```powershell
   cd backend
   npm run admin:promote
   ```

   Enter the verified email and type `PROMOTE <email>` when prompted, using the exact address shown. The command grants `ADMIN`, creates an audit event, and authorizes enrollment for 24 hours.
4. Open `http://localhost:3000/admin/sign-in`. Enter the dedicated account's email and password. Select **Set up authenticator**, scan the QR code with a TOTP app, then enter a current six-digit code.
5. Store the one-time recovery codes in a private password manager or other secure offline location. Each code works once. The website shows the codes once after enrollment. Select **Continue to dashboard** after saving them.
6. Future sign-ins require a current authenticator code. Use **Use a recovery code** if the authenticator is unavailable. An authorized server operator can use `npm run admin:mfa-reset` if the administrator loses both the authenticator and recovery codes.

## Catalog setup

The home-server database has 11 active categories and five active packages, including the two Account Test categories mapped to their combined package. It has zero exams, subjects, topics, papers or questions. The public catalog correctly returns active category groups with empty exam lists. Pricing uses a separate endpoint and can display the five existing plans.

After the owner approves the catalog records, use **Examinations** to create exams under their existing categories, then add subjects, topics and papers with the applicable scoring policy. Confirm the mapping from the Account Test Higher and Lower package to its examination and subject records before editing the plan. Use **Import centre** to upload screened source documents or import a draft batch, then attach the document IDs to the paper. Enter original practice content or reproduce only authorized source content, document the evidence, and have a second administrator approve it. Publish approved questions with an explicit free-sample or premium classification. Confirm the customer workspace and the package scope before accepting purchases.

The intended catalog covers Manual of Office Procedure (MOP), Account Test Lower and Higher, Attenders Eligibility Test, Kerala Education Rules (KER), and Executive. The proposed Account Test scope includes Kerala Service Rules, Kerala Financial Code, Kerala Treasury Code, and Introduction to Indian Accounts and Audit. Compare that scope with the existing package links before submitting any changes.

## API changes and verification

| Method and route | Stage 8C behavior |
| --- | --- |
| `POST /auth/register` | Public customer registration accepts a unique password of 8–128 characters. The response remains generic for duplicate addresses. |
| `POST /auth/login` | A valid customer password can create a session before email verification. Staff email verification and administrator MFA remain mandatory. |
| `POST /auth/change-password` | A customer supplies `{ "currentPassword": "...", "password": "..." }` with a valid session and matching origin and CSRF token. A successful change returns 204, clears cookies, revokes all customer sessions and invalidates outstanding reset tokens. Five requests per IP per 15 minutes. |
| `POST /auth/reset-password` | Verified email and a valid single-use token remain required. Customer minimum is eight characters. Staff minimum remains twelve. |
| `GET /examination-attempts` | Defaults to completed and expired attempts. Use `status=IN_PROGRESS` for resumable attempts and `examId=<uuid>` to filter by exam. Ownership and entitlement checks still apply. |
| Study, revision and question reports | Customer session and role are sufficient for free study. CSRF and content access checks still apply. Billing, checkout, trials and mobile verification retain their email-verification guards. |

The frontend sends cookies and a session-bound CSRF header on protected writes. CORS permits `PUT` and `DELETE` from the configured frontend so browser answer saves and bookmark removal reach the API.

Password screening uses the [Have I Been Pwned Pwned Passwords range API](https://haveibeenpwned.com/API/V3#PwnedPasswords). Only the first five characters of a SHA-1 lookup digest leave the backend. The comparison stays local, padding is requested, and registration/reset/change return 503 when the lookup is unreachable. Argon2id remains the storage hash. Existing sign-in does not depend on the range API. The requested eight-character minimum for password-only customers allows weaker choices than the 15-character single-factor minimum in [NIST SP 800-63B-4](https://pages.nist.gov/800-63-4/sp800-63b.html). The interface encourages longer unique passwords.

The integration runner applies migrations to a newly named disposable schema through the existing `127.0.0.1:15432` tunnel and drops that schema on completion. It also isolates legacy suites that insert their fixtures through the application's configured datasource. Run the full backend suite from `backend` with `npm test` and `npm run test:integration`. Run the live Chromium test from `frontend` after building the backend:

```powershell
$env:DEP_STAGE8C_DB = 'true'
$env:DEP_E2E_API_URL = 'http://127.0.0.1:4100'
npm run test:e2e -- e2e/stage8c-live.spec.ts
```

The live test starts Nest on port 4100 and Next on port 3100 and uses disposable test accounts and content. Start it after backend database tests finish to avoid the Prisma migration advisory lock. Keep actual payment and SMS provider credentials out of the test configuration. Gateway transactions require a separate authorized Razorpay Test Mode run.

## Screenshots

| Screen | Desktop | Mobile |
| --- | --- | --- |
| Home | [Desktop](screenshots/stage8c-home-desktop.png) | [Mobile](screenshots/stage8c-home-mobile.png) |
| Registration | [Desktop](screenshots/stage8c-register-desktop.png) | [Mobile](screenshots/stage8c-register-mobile.png) |
| Subscription plans | [Desktop](screenshots/stage8c-plans-desktop.png) | [Mobile](screenshots/stage8c-plans-mobile.png) |
| Administrator overview (isolated fixture) | [Desktop](screenshots/stage8c-admin-desktop.png) | [Mobile](screenshots/stage8c-admin-mobile.png) |
