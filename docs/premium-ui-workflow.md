# Paper review and interface guide

The reusable UI guidance is in [departmental-ui-design](../.agents/skills/departmental-ui-design/SKILL.md). The shared design system retains the platform name, Manrope/Noto Sans Malayalam typography, navy navigation and blue actions. Responsive tables scroll inside their own region. Reduced-motion preferences disable transitions and smooth scrolling; timed exams do not animate question changes.

## Bulk approval and publication

1. Sign in at `/admin/sign-in` using an authorized, verified ADMIN or SUPER_ADMIN account and complete MFA.
2. Open **Review & publishing**. **Manage papers together** loads all paper summaries from the API. Search by examination, subject, year or paper code. **Select all papers** selects every paper matching the current search, including rows below the viewport. Selections from previous searches remain selected; the selected count includes them.
3. Check source evidence, answer keys, translations, deleted-question dispositions and paper scoring rules. Use **Review details** for question/source comparison; it moves focus to the opened question. For an existing document, open **Edit source evidence** and record the provenance, source owner and permission evidence reference after checking the source's terms. The update is audited. Resolve question errors through the existing versioned draft management screens. The [KSR verification checkpoint](ksr-verification-2027-01-01.md) lists the current source and reviewer gates.
4. Select the papers, choose **Validate**, and confirm. Only DRAFT questions advance; unresolved source questions are skipped. Official deletions remain records and can advance when the existing evidence/scoring checks pass.
5. Review success, failure and skipped counts. Expand each paper result for question numbers and reasons. Correct failures, refresh paper statuses, and validate again. Questions already advanced are skipped.
6. Choose **Submit for approval** and confirm. Only VALIDATED questions become PENDING_REVIEW.
7. A different authorized administrator signs in with MFA, examines the evidence, selects the papers and chooses **Approve independently**. Confirm only after reviewing sources and bilingual content. Self-approval is rejected by the backend for each question; bulk approval does not bypass that rule.
8. Choose **Publish approved questions**, select **Premium** or **Free sample**, and confirm publication. Only APPROVED questions publish. This is a partial, per-question operation: failed/unresolved/unapproved questions stay private. It does not assert that a whole paper is complete. The existing all-or-nothing **Publish paper** action in examination management remains available separately.
9. Check per-paper publication progress and result counts. Confirm eligible student visibility. Published versions remain immutable and require correction versions for edits.

Actions run one paper at a time and retain completed results. Keep the page open until processing finishes. If a network or session error stops processing, an operation may already have committed: **Refresh papers** before retrying. The API rechecks lifecycle and evidence in each transaction; it does not silently retry writes. An unresolved question count overlaps lifecycle counts; deleted questions are included in total questions rather than removed.

## API additions

- `GET /admin/question-bank/review/papers?page=1&search=CODE` returns 50 paper summaries per page, latest-version lifecycle counts, official deletions and unresolved counts. Search matches paper code. The UI loads pages and searches examination/subject/year locally.
- `POST /admin/question-bank/papers/:id/review-action` accepts `{ "action": "validate" | "submit" | "approve" | "publish", "accessTier"?: "PREMIUM" | "FREE_SAMPLE" }`. Publication requires an explicit tier. Results include question number, success/failure/skipped status, reason and totals. Existing session, verified-email, role, MFA and CSRF guards apply. Successful lifecycle transitions use existing audited operations.
- `POST /admin/question-bank/papers/:id/review-action-stream` accepts the same body and emits newline-delimited JSON events: `start`, per-question `result`, and `complete`. The interface only marks a paper finished after `complete` arrives. If the connection ends without it, refresh the paper status before retrying; the server may have committed some question transitions. The stream reuses the same guarded, audited lifecycle operations.

## Verification safety

Keep the existing home-server PostgreSQL tunnel on `127.0.0.1:15432`. Integration and live browser tests use disposable schemas. They never reimport or publish shared drafts. Start only the local scanner with `docker compose up -d --no-deps --wait clamav` from `backend`; Docker Desktop must be running. Do not reset the database.

Run PostgreSQL test suites sequentially: Prisma migration deployment uses a database advisory lock even when test schemas differ. Concurrent test schema migrations can produce P1002 lock timeouts.

Run browser checks from `frontend` in two sequential passes because fixture tests intercept port 3100 while the disposable backend uses port 4100:

```powershell
# Fixture, accessibility, responsive and read-only configured-plan checks.
$env:DEP_DESIGN_SCREENSHOTS = 'true'
$env:DEP_E2E_REAL_API = 'true' # Requires the existing API on port 4000.
Remove-Item Env:DEP_E2E_API_URL -ErrorAction SilentlyContinue
npm run test:e2e -- --grep-invert 'disposable database schema'

# Authenticated administrator/customer journey with isolated database writes.
$env:DEP_STAGE8C_DB = 'true'
$env:DEP_E2E_API_URL = 'http://127.0.0.1:4100'
$env:DEP_STAGE8C_SCREENSHOTS = 'true'
npm run test:e2e -- e2e/stage8c-live.spec.ts
```

Journey captures are written to `docs/screenshots/premium-redesign/after`. Never publish MFA enrollment QR codes, secrets, recovery codes or private source documents in screenshots.

For public-page captures from a running frontend at `http://localhost:3000`, run `node scripts/capture-public.cjs` from `frontend`. Set `DEP_CAPTURE_URL` for a different frontend origin; it must match the backend's configured web origin when live API requests are needed. Set `DEP_CAPTURE_ONLY=home-public` (or another page name in the script) to capture one page at both sizes.
