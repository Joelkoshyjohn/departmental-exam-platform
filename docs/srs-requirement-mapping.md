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
- Confirm the final editor/reviewer permission matrix before implementing review transitions.

## Out of scope for this task

PDF/JSON extraction beyond the strict manifest, review workflow implementation, publishing, customer-facing question delivery, and all other SRS modules remain future work. Independent public branding is preserved; internal source and permission metadata are retained without presenting source-owner branding as platform branding.
