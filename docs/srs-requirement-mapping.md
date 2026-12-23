# SRS Section 08 import contract mapping

**Baseline:** Departmental Exam Platform SRS v0.9, review draft, Section 08. This is an import-contract mapping for Stage 2 only. Other SRS requirements remain reference material for future work.

| Requirement ID / topic | Implementation status | Test coverage | Deviations / pending decisions |
| --- | --- | --- | --- |
| FR-27 / Section 08 paper and scoring metadata | Implemented for import: exam and paper identity, dates, answer-key type, optional booklet code, source references and scoring policy. | Unit v2 normalization; PostgreSQL import verifies answer-key type and scoring values. | Import resolves existing exam/category/subject setup; it does not create catalog records. Confirm final SRS policy for missing booklet codes and answer-key types. |
| FR-28 / Section 08 secure import | Implemented: strict versioned JSON plus private scanned PDF sources, validation, provenance, checksums, idempotent batches, and draft-only transactional import. | Existing v1 unit and PostgreSQL integration tests; v2 unit and PostgreSQL integration test. | No OCR/AI extraction or publishing. Section 08 is still a review draft. |
| FR-29 / question content, source references, rules | Implemented in v2: English/Malayalam text and options, original language, source pages, official source URL, rule references and effective dates. | Unit normalization; PostgreSQL integration checks original language and persisted effective date. | Explanation and rule metadata are imported as evidence, not asserted as verified. |
| FR-30 / lifecycle and reviewer-controlled review evidence | Import creates `DRAFT` / `UNREVIEWED`; reviewer ID, review state, approval and verification timestamps are server-owned and cannot be supplied by import JSON. | Unit tests reject forged reviewer/status/timestamp fields; PostgreSQL integration verifies unset reviewer and verification fields. | Review/approval workflow and authorized reviewer role matrix remain future work; no imported record is auto-approved. |
| FR-31 / duplicates and idempotence | Existing import fingerprint/idempotency and duplicate question-number checks retained. | Existing Stage 2 unit/integration tests cover same-key replay and duplicate behavior. | Similar-question results remain advisory, not an automatic merge. |
| Section 08 / original option ordering and booklet mappings | Implemented: canonical option order plus per-booklet option order, answer and answer-key page. | Unit test validates normalization; PostgreSQL integration checks saved orders. | V1 continues to map a single legacy booklet arrangement to configured booklets. |
| Section 08 / preservation and versioning | Migration is additive; imported questions create version 1 drafts and existing published versions are not rewritten. | PostgreSQL integration import checks draft/version fields; migration reviewed for additive DDL. | No data migration backfills unknown language, answer-key type or historical review evidence; these remain nullable/unreviewed. |
| NFR-02 / NFR-04 / NFR-08 / access, safety and provenance | Existing admin session, role, MFA, CSRF, upload scanning and audit controls retained; source permissions and evidence references remain internal. Public UI branding is unchanged. | Existing guard and import security tests; unit rejection of client-controlled review fields. | Permission evidence is operator supplied and is not independently adjudicated by the importer. |

## Versioning and compatibility

Integer `schemaVersion: 1` remains supported unchanged. The new strict contract uses `schema_version: "2.0"`; the schema is [question-bank-import-v2.schema.json](schemas/question-bank-import-v2.schema.json) and the synthetic fixture is [question-bank-import-v2.example.json](examples/question-bank-import-v2.example.json). The schema endpoint returns both contracts. Unknown versions and unknown fields fail validation. The additive migration is `20261223020000_srs_import_contract_v2`; it must be deployed normally without resetting PostgreSQL.

## Pending decisions

- Section 08 is marked review draft; obtain SRS approval before treating this mapping as a final acceptance baseline.
- Confirm the official answer-key type vocabulary and whether an answer key can be absent while some questions still carry official answers.
- Confirm whether reviewer evidence requires a structured evidence entity and required evidence types beyond the stored JSON evidence and verification timestamps.
- Confirm rule-effective-date semantics and whether dates need jurisdiction/time-zone precision beyond a calendar date.
- Confirm the final editor/reviewer permission matrix before granting those roles review transitions. Current review and correction routes are limited to existing administrator roles.

## Out of scope for this task

PDF/JSON extraction beyond the strict manifest, the complete customer exam engine, premium entitlements, and remaining SRS modules remain future work. Independent public branding is preserved; internal source and permission metadata are retained without presenting source-owner branding as platform branding.

## Stage 4 FR-25 and FR-33 mapping

| Requirement | Implementation status | Test coverage | Deviation / pending decision |
| --- | --- | --- | --- |
| FR-25 customer error reporting | Authenticated customers can report an accessible free-sample published question/version with a reason and timestamp, subject to duplicate and IP/account limits; customers can read only their own reports. | Stage 4 unit and PostgreSQL integration tests cover ownership, duplicates and premium/withdrawn denial. | Premium reporting waits for an entitlement service. |
| FR-33 report management | Administrator MFA routes provide a searchable paginated queue and open, under-review, resolved and dismissed statuses with actor, comment and timestamps; new reports notify verified administrators through configured SMTP. | Stage 4 integration covers report creation, resolution and authorization. | Delivery depends on SMTP configuration; failures do not discard reports. |
| FR-33 correction and version history | Correction creates a copied draft version with reason/evidence and separate historical/current-rule answer fields; existing review requires a different administrator, and publication transactionally supersedes the prior version. Published content remains immutable. | Stage 4 unit and isolated PostgreSQL tests cover concurrent correction/publication, immutability and preserved versions. | No automatic score changes; exam attempts and authorized result review belong to the future exam engine. |

## Stage 5 customer examination engine mapping

The Stage 5 task did not supply additional exact SRS requirement IDs. The following rows map its request-level requirements; references to FR-27 and FR-29–FR-33 describe reused Question Bank foundations only.

| Requirement ID / topic | Implementation status | Test coverage | Deviations / pending decisions |
| --- | --- | --- | --- |
| Stage 5 / exam-specific workspace and catalog | Implemented dynamic workspace grouping (KSR Higher/Lower under KSR), published paper discovery, filters, free-sample counts and customer progress totals. | Isolated PostgreSQL integration checks KSR grouping and paper/year/code counts. | Workspace dashboard statistics stay limited to actual available/completed/answered/accuracy counts; recent activity and bookmarks await later stages. |
| Stage 5 / attempt persistence and bilingual practice | Implemented practice/mock attempts associated with customer, exam and immutable question versions; option order, question order, language, selected answers and review markers persist for resume. | PostgreSQL test checks Malayalam, answer save, language switch and ownership isolation. | No complete frontend examination interface in this backend stage. |
| Stage 5 / mock timer and answer secrecy | Server owns mock deadline; expired attempts finalize; mock answers and explanations remain omitted until submission. | PostgreSQL test checks answer-key suppression, resume and expiry. | Timer duration uses `MOCK_EXAM_DURATION_MINUTES` with a 120-minute default. |
| Stage 5 / scoring and result integrity | Paper-specific scoring policy is snapshotted; exact thousandth-mark integer arithmetic calculates score, maximum, accuracy and correct/incorrect/skipped/deleted counts. Conditional transactional finalization makes concurrent/repeated submit idempotent. | PostgreSQL test covers negative marking, deleted-question scoring and stored result/history. | Results are not recalculated when source content changes. |
| Stage 5 / entitlement and answer security | Only published active free-sample versions enter attempts; premium attempt creation returns `403`; owned attempt/result routes enforce customer scope. | Unit entitlement test and PostgreSQL premium/cross-customer tests. | Subscription entitlement provider and premium reporting are pending; no premium bypass exists. |
| Stage 5 / customer reporting and historical versions | Attempt payloads preserve stable question/version identifiers for the existing report contract; versions are FK-referenced so previous results retain their source snapshot. | PostgreSQL test inspects attempt version IDs and existing Stage 4 report tests remain in the full integration suite. | Reporting from attempts is a customer client action using the existing report endpoint; no server-generated report is created automatically. |

## Stage 6 revision tools and learning analytics mapping

| Requirement | Status | Test coverage | Deviations / pending decisions |
|---|---|---|---|
| Revision bookmarks | Implemented with customer/question uniqueness, owner-scoped list/removal and free-sample entitlement checks. | Isolated PostgreSQL integration checks duplicate prevention, ownership, listing and bookmark practice. | No full customer revision UI in this backend stage. |
| Mistake tracking | Implemented transactionally on attempt finalization: incorrect answer opens/reopens; correct retry resolves; unanswered/deleted items are ignored. | PostgreSQL integration checks incorrect tracking and correct retry resolution. | No manual administrative mistake moderation API was requested. |
| Topic, unattempted, bookmark and mistake practice | Implemented as practice attempt selection over currently published free content; existing random/paper practice remains. | PostgreSQL integration checks topic, bookmark and mistake practice. | Unattempted selection considers whether the customer submitted an answer; unanswered views remain eligible. |
| Workspace and topic analytics | Implemented per exam, KSR combined/split, activity, accuracy, completion and completed full-paper counts; historical attempts retain stored result/version snapshots. | PostgreSQL integration verifies fixture counts and topic eligible count; Stage 5 tests cover scoring/history. | Full-paper count requires completed attempt selected from the complete paper pool; partial/sample selections do not count. No aggregate metrics across customers are exposed. |
| Repeated question practice/analytics | Deferred. | Not applicable. | The content schema has no verified duplicate-question relationship. Matching text is not used to infer duplicates; product/data policy decision and model source are pending. |
