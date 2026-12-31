# Verification record — 31 December 2026

Verification resumed after recovery of the existing home-server SSH tunnel. Database and browser verification is complete; this record accompanies the verified UI delivery.

## Implemented

- Reusable departmental UI skill and root AGENTS.md reference; existing frontend instructions preserved.
- Shared navy/blue tokens, quieter landing layout, refined forms, examination cards, responsive navigation and tables, Malayalam font treatment, reduced-motion support, native confirmation dialogs and lightweight interaction feedback.
- Paper-level selection, validation, submission, independent approval and approved-question publication with status counts, partial results, detailed failures and progress. Existing security and lifecycle operations are reused.
- Review Details scroll/focus, attempt sign-in return URL, catalog sidebar selection, inactive-offer price correction and retryable plan loading.
- README, [administrator workflow](premium-ui-workflow.md) and [screenshot index](screenshots/premium-refresh/README.md).

## Checks

| Check | Result |
| --- | --- |
| Backend production build and unit tests | Passed; 54 tests |
| Frontend lint | Passed |
| Frontend production build | Passed; all 46 pages generated |
| Browser fixtures, live configured plans and design captures | Passed; 11 tests, none skipped |
| Desktop/mobile screenshot capture | Passed; 5 pages at both widths, no page overflow |
| Backend dependency audit (including dev) | Passed; 0 vulnerabilities |
| Frontend dependency audit | Passed after updating two transitive packages; 0 vulnerabilities |
| Skill validation | Passed |
| Prisma migration status | Passed after recovery; all 18 migrations current |
| PostgreSQL integration suite | 14/15 passed on the full run; the only failure was ClamAV unavailable at startup. After scanner recovery, all 3 scanner tests passed on targeted rerun. All 15 checks are verified across those runs. |
| Full live PostgreSQL browser journey | Passed in 4.6 minutes; MFA, scanned import, source review, independent bulk approval/publication, customer practice/mock, reports, results, revision and logout; 40 desktop/mobile captures |
| Git delivery | Changes reviewed for delivery to main; the resulting commit hash and remote synchronization are reported in the delivery response |

The final read-only shared-database check found **700 imported questions and 700 versions, all DRAFT**. No real drafts were published, reimported or deleted; prices and database configuration were not changed. No schema migration was added. Docker Desktop and the existing local ClamAV container were started for the scanner test; upload protections remained enabled.

## Recovery and data safety

The restored tunnel on `127.0.0.1:15432` was verified with PostgreSQL queries and Prisma migration status. All 18 migrations are current. Read-only paper summaries returned seven KSR papers with 100 DRAFT questions each, no approved or published questions, 35 official deletions and 53 unresolved questions. Deletions remain included in the 700 records.

The previously recorded `dep_test_9d397bbc2ff129cb` schema was already absent. A second leftover, `dep_test_3bfa7b5e960d9322`, was inspected: it contained the REVIEW-1 integration paper, one synthetic question and the three Workflow test actors with example.test addresses. That confirmed disposable schema was dropped. The current integration and browser runners removed their own generated schemas.

The full integration run used a disposable schema and serial test execution. ClamAV was unavailable at the first scanner check; Docker Desktop was started, the existing scanner became healthy, and the targeted scanner suite then passed. Database-backed examination, correction-history, import, workflow, authentication and MFA tests passed. No database reset, reimport, real publication or price change was performed.

## Final cleanup and remaining limitations

A final inventory also found 12 older test schemas from December 23: eleven stage5 schemas containing the exact synthetic customer-exam actors/content or incomplete migrations, plus one empty stage4 schema. Their fixtures were inspected, actor addresses checked against example.test, and external foreign keys ruled out before deletion in a transaction. The shared Question row fingerprint was identical before and after cleanup. No dep_test_, adminops_, stage4_ or stage5_ schemas remain. Shared questions and versions remain 700 DRAFT records each.

Frontend lint and the production build passed again after correcting stray question-mark separators in the attempt heading. Screenshots were captured immediately before that text-only correction; some captures intentionally show loading states.

The existing pg overlapping-query deprecation warning remains non-fatal. Real Razorpay provider transactions remain unverified without test credentials; live payments remain disabled. No Next.js feedback candidates arose during this verification pass.
