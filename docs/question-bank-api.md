# Question Bank CMS API: Stage 1

Administrative endpoints under `/admin/question-bank` require a verified ADMIN or SUPER_ADMIN account, a live session cookie with `mfaVerifiedAt`, and CSRF protection for writes. Customer report routes require a CUSTOMER session; the public preview returns only published free-sample question text and options without answer keys. EDITOR and REVIEWER permissions remain unchanged until the SRS permission matrix is settled.

Use `Origin: http://localhost:3000` for writes. For a write with an authenticated session, send both cookies and `X-CSRF-Token` matching the readable `dep_csrf` cookie. Production uses the `__Host-dep_session` and `__Host-dep_csrf` cookie names.

## Endpoints

| Method | Route | Purpose |
| --- | --- | --- |
| GET, POST | `/admin/question-bank/categories` | Search/list and configure exam categories |
| PATCH, POST | `/categories/:id`, `/categories/:id/archive` | Edit or archive category |
| GET, POST | `/exams` | Search/list and create exams |
| GET, PATCH, POST | `/exams/:id`, `/exams/:id`, `/exams/:id/archive` | Read, edit, archive exam |
| GET, POST | `/exams/:examId/subjects` | List/create subjects |
| PATCH, POST | `/subjects/:id`, `/subjects/:id/archive` | Edit/archive subject |
| GET, POST | `/subjects/:subjectId/topics` | List/create topics |
| PATCH, POST | `/topics/:id`, `/topics/:id/archive` | Edit/archive topic |
| GET, POST | `/subjects/:subjectId/papers` | List/create examination papers and scoring policy |
| PATCH, POST | `/papers/:id`, `/papers/:id/archive` | Edit/archive paper |
| GET | `/questions` | Search drafts and filter by `paperId`, `lifecycle`, `page`, `pageSize`, `includeArchived` |
| POST | `/papers/:paperId/questions` | Create a manual draft question |
| PATCH, POST | `/questions/:id/draft`, `/questions/:id/archive` | Create a versioned draft revision or archive the question |

List responses are `{ "items": [], "page": 1, "pageSize": 25, "total": 0, "pageCount": 0 }`. `pageSize` is capped at 100. `includeArchived=true` includes archived rows in the relevant collection.

## Postman examples

## Stage 2: secure document import

Stage 2 adds private PDF/JSON upload and import APIs under the same ADMIN/SUPER_ADMIN, verified email, live MFA session and CSRF policy. Imports create draft questions only. The API does not run OCR, generate translations/answers, approve, or publish. Source PDFs and manifests are checksum-recorded and kept in private storage. ClamAV is required for upload and preview; requests fail closed when the scanner is not configured or unavailable. In development, `backend/docker-compose.yml` starts ClamAV on loopback port 3310. The scanner performs signature and malware checks; PDFs are parsed and active action/embedded-file structures are rejected. This does not replace operator review of source permissions or content.

Configure `DOCUMENT_STORAGE_DIR` to a persistent private directory outside web roots and build outputs. Defaults are 25 MiB per PDF, 5 MiB JSON, 2,000 pages, and 500 questions. `DOCUMENT_SCANNER_HOST`, `DOCUMENT_SCANNER_PORT`, and `DOCUMENT_SCANNER_TIMEOUT_MS` control clamd. Do not set the scanner host to a public untrusted service. The local Compose service may take time to download virus definitions on its first start.

Two strict JSON Schema versions are supported. Integer `schemaVersion: 1` remains backward compatible with the original [v1 schema](schemas/question-bank-import-v1.schema.json) and [v1 example](examples/question-bank-import-v1.example.json). New Section 08 fields use string `schema_version: "2.0"`, documented by the [v2 schema](schemas/question-bank-import-v2.schema.json) and [bilingual v2 example](examples/question-bank-import-v2.example.json). The importer rejects unknown versions and unknown properties. Both formats accept UTF-8 English and Malayalam text and create draft records only.

Version 2 adds paper answer-key type, optional booklet code, paper-specific scoring policy, explicit source-document references and official URLs, original question language, rule evidence with effective dates, and per-booklet option ordering, official answer and source-page mapping. Source-document references resolve only to PDFs included in that multipart request. The server assigns source IDs and owns question review status, reviewer identity, approval, and verification timestamps; these fields are not accepted from clients. Import creates `UNREVIEWED` drafts with verification fields unset. Provenance and reproduction permission evidence are retained internally and do not add third-party branding to public UI.

Version 2 migration `20261223020000_srs_import_contract_v2` is additive. It preserves existing papers and question versions, and makes `bookletCode` nullable for papers where a booklet code does not apply. Deploy it with `cd backend && npm run db:migrate:deploy`; do not reset the database. Section 08 is a review draft, so the mapping document records its proposed requirements, current coverage, deviations and unresolved decisions.

| Method | Route | Request | Purpose |
| --- | --- | --- | --- |
| GET | `/admin/question-bank/imports/schema` | — | Return v1 compatibility schema and v2.0 schema |
| POST | `/admin/question-bank/documents` | multipart `file` plus provenance fields | Scan, checksum and privately store a source PDF or UTF-8 JSON |
| GET | `/admin/question-bank/documents/:id` | — | Audited authorized attachment retrieval |
| POST | `/admin/question-bank/imports/preview` | multipart `manifest`, `questionPaper`, optional `answerKey` | Scan and validate only; does not persist/import files |
| POST | `/admin/question-bank/imports` | same multipart fields plus `Idempotency-Key` | Stage source documents and create draft question versions |
| GET | `/admin/question-bank/imports` | `page`, `pageSize`, `search` | List import batches |
| GET | `/admin/question-bank/imports/:id` | — | Batch state, structured validation errors and document metadata |
| GET | `/admin/question-bank/imports/:id/questions` | `page`, `pageSize` | View imported draft questions and options |
| POST | `/admin/question-bank/imports/:id/retry` | — | Retry a failed complete batch |
| POST | `/admin/question-bank/imports/:id/cancel` | — | Cancel a failed or validation-failed batch |

For Postman, use **Body → form-data**. Set `manifest` to File (JSON), `questionPaper` to File (PDF), and `answerKey` to File only when `answerKeyUsesQuestionPaper` is false. Set the admin session cookies, `Origin: http://localhost:3000`, `X-CSRF-Token`, and an `Idempotency-Key` (8–200 letters, digits, `_`, `.`, `:`, or `-`) on writes. Preview first; then create. Repeating an identical create with the same key returns the existing batch. A conflicting key returns `409`. Use the returned batch UUID to inspect status and drafts. A validation-failed batch stores validation metadata only; correct the source and use a new idempotency key.

Do not place API credentials, scanner credentials, original content or secrets in the JSON. Uploaded files receive server-generated names and are never served by public URLs. Retrieval returns an attachment with no-store and nosniff headers and writes an audit event. The current direct document upload expects form fields `provenance`, `sourceOwner`, and `reproductionPermissionStatus` (`UNKNOWN`, `CONFIRMED`, or `NOT_GRANTED`); a `NOT_GRANTED` source cannot be persisted.

Multipart preview example (Postman form-data): `manifest=@question-bank-import-v2.example.json`, `questionPaper=@authorized-question-paper.pdf`, and `answerKey=@authorized-answer-key.pdf` for the separate answer key; send session cookies, `Origin` and `X-CSRF-Token`. To retain compatibility, the v1 example can still be sent with `questionPaper` only. JSON is accepted as UTF-8. File extensions and declared MIME types must match the content. There is no public route for imported questions or official answers.

The initial request has all-or-nothing validation, and question/paper creation uses one PostgreSQL transaction. Source documents are persisted before the question transaction so a failed transaction can be retried; the batch is marked `FAILED` and is not visible to customers. Import batches are idempotent by a content fingerprint and optional unique key. Similar-question suggestions are advisory only and never merge records.

Create an exam:

```http
POST {{api}}/admin/question-bank/exams
Origin: {{webOrigin}}
Cookie: dep_session={{session}}; dep_csrf={{csrf}}
X-CSRF-Token: {{csrf}}
Content-Type: application/json

{
  "categoryId": "{{categoryId}}",
  "code": "KSRH-2025",
  "name": "KSR Higher 2025"
}
```

Create a paper with scoring policy:

```http
POST {{api}}/admin/question-bank/subjects/{{subjectId}}/papers
Origin: {{webOrigin}}
Cookie: dep_session={{session}}; dep_csrf={{csrf}}
X-CSRF-Token: {{csrf}}
Content-Type: application/json

{
  "paperYear": 2025,
  "session": "Main",
  "paperCode": "PAPER-1",
  "bookletCode": "A",
  "additionalBookletCodes": ["B"],
  "scoringPolicy": {
    "correctMarks": 1,
    "incorrectMarks": -0.25,
    "unansweredMarks": 0,
    "policyReference": "Official 2025 instructions"
  }
}
```

Create a bilingual manual draft. Exactly four choices are required; use `correctOptionKey` for an official answer or omit it and provide an `unresolvedReason`.

```http
POST {{api}}/admin/question-bank/papers/{{paperId}}/questions
Origin: {{webOrigin}}
Cookie: dep_session={{session}}; dep_csrf={{csrf}}
X-CSRF-Token: {{csrf}}
Content-Type: application/json

{
  "originalQuestionNumber": "01",
  "questionText": "മലയാളം ചോദ്യവും English text-ഉം?",
  "explanation": "വിശദീകരണം",
  "correctOptionKey": "C",
  "topicIds": ["{{topicId}}"],
  "options": [
    { "key": "A", "originalOrder": 1, "text": "ഒന്ന്" },
    { "key": "B", "originalOrder": 2, "text": "രണ്ട്" },
    { "key": "C", "originalOrder": 3, "text": "Three" },
    { "key": "D", "originalOrder": 4, "text": "നാല്" }
  ],
  "sourcePage": 3,
  "officialAnswerKeyPage": 1,
  "officialAnswerKeyRef": "Answer key 2025, page 1"
}
```

Expected status codes: `201` for create and archive actions, `200` for reads/updates, `400` for invalid fields or relationships, `401` without a session, `403` without role/MFA/CSRF authorization, `404` for missing or archived parents, and `409` for duplicate identifiers or a non-draft edit. No permanent delete endpoint exists.

## Stage 3 review and publication APIs

These routes require a verified, MFA-verified `ADMIN` or `SUPER_ADMIN` session. State-changing routes also require the configured `Origin` and session-bound `X-CSRF-Token`. Existing `EDITOR` and `REVIEWER` roles are not granted new access while the SRS permission matrix remains unapproved. Approval requires a different administrator from the draft creator.

| Method | Route | Purpose |
|---|---|---|
| `GET` | `/admin/question-bank/review/queue` | Paginated pending review. Supports `page`, `pageSize`, `search`, and `paperId`. Set `stage=imported-drafts` to inspect imported draft versions. Search accepts paper code, original question number, and English or Malayalam text. |
| `GET` | `/admin/question-bank/questions/:id/review` | Question, paper/scoring, source evidence and review history |
| `GET` | `/admin/question-bank/papers/:id/review` | Paper and its reviewable question details |
| `GET` | `/admin/question-bank/questions/:id/source-comparison` | Stored source references and permission evidence; actual file preview uses the audited private document route |
| `PATCH` | `/admin/question-bank/documents/:id/permission-evidence` | Update provenance, source owner, permission status and evidence reference for an existing document; records an admin audit event. `CONFIRMED` requires a nonempty `permissionEvidenceRef`. The Review screen exposes this action beside each attached source document. |
| `POST` | `/admin/question-bank/questions/:id/validate` | Validate content/evidence and move `DRAFT` to `VALIDATED` |
| `POST` | `/admin/question-bank/questions/:id/submit-review` | Submit `VALIDATED` to `PENDING_REVIEW` |
| `POST` | `/admin/question-bank/questions/:id/approve` | Approve eligible pending question; server records reviewer and timestamp |
| `POST` | `/admin/question-bank/questions/:id/reject` | Return pending item to `DRAFT`; requires a rejection reason |
| `POST` | `/admin/question-bank/questions/:id/comments` | Add an audited review comment |
| `POST` | `/admin/question-bank/review/bulk/validate` | Validate each supplied question independently and return per-item results |
| `POST` | `/admin/question-bank/review/bulk/approve` | Approve each eligible pending question independently; returns per-item results |
| `POST` | `/admin/question-bank/questions/:id/publish` | Publish one approved question with `accessTier: "FREE_SAMPLE"` or `"PREMIUM"` |
| `POST` | `/admin/question-bank/papers/:id/publish` | Publish eligible approved questions in a paper at the selected access tier |
| `POST` | `/admin/question-bank/questions/:id/withdraw` | Withdraw from future use while retaining published history |
| `POST` | `/admin/question-bank/papers/:id/withdraw` | Withdraw all published questions in a paper |
| `GET` | `/admin/question-bank/papers/:id/preview` | Admin preview, including answer data for authorized staff |
| `GET` | `/question-bank/public/papers/:id/preview` | Customer-safe published free sample; no correct-answer fields |

Example approval lifecycle (include session cookies, `Origin`, and CSRF token on every POST):

```http
POST {{api}}/admin/question-bank/questions/{{questionId}}/validate
POST {{api}}/admin/question-bank/questions/{{questionId}}/submit-review
POST {{api}}/admin/question-bank/questions/{{questionId}}/approve
Content-Type: application/json

{}
```

An approval response is based on server-side role/session data; clients cannot submit reviewer identity, approval state or verification timestamp. Validation requires all four options with preserved original order, an official answer for active content, a valid paper scoring policy, source page/answer-key references and documented reproduction permission. English and Malayalam fields are retained. Every active question must have mappings for configured booklets. Unresolved records are retained for review history and cannot be published. Officially deleted questions retain their disposition and can advance only when their source evidence passes validation; they must not carry a correct answer. Optional absent explanations are represented as unavailable.

Publish an approved question:

```http
POST {{api}}/admin/question-bank/questions/{{questionId}}/publish
Origin: {{webOrigin}}
Cookie: dep_session={{session}}; dep_csrf={{csrf}}
X-CSRF-Token: {{csrf}}
Content-Type: application/json

{ "accessTier": "FREE_SAMPLE" }
```

The paper publish body uses the same `accessTier` field. Publishing is transactional and uses conditional state updates to prevent duplicate concurrent publication. Published `QuestionVersion` content remains immutable. Withdrawal prevents the parent question from appearing in new previews while retaining the historical published version and audit trail. Public sample responses are `Cache-Control: private, no-store` and omit correct answers. Premium delivery requires a customer entitlement system that is outside this stage; the public sample endpoint therefore returns only free samples. Do not treat admin previews as customer payloads.

Typical responses: `200` for successful review/publish operations, `400` for malformed input, `401` without a valid session, `403` for role/MFA/CSRF denial, `404` for inaccessible/missing records, `409` for invalid transitions, self-approval or concurrent state conflicts, and `422` when required content or evidence is incomplete. Bulk endpoints return an independent success/error result for every requested id.

For paper-level operation, `GET /admin/question-bank/review/papers?page=1&search=CODE` returns paginated paper summaries with lifecycle, official-deletion and unresolved counts. `POST /admin/question-bank/papers/:id/review-action` accepts `{ "action": "validate" | "submit" | "approve" | "publish", "accessTier"?: "PREMIUM" | "FREE_SAMPLE" }` and returns per-question results. `POST /admin/question-bank/papers/:id/review-action-stream` accepts the same body and emits newline-delimited JSON `start`, `result` and `complete` events. Treat a stream closed before `complete` as indeterminate: refresh the paper before retrying because some transitions may already be committed. Each action retains session, MFA, CSRF, independent-approval and audit checks. See the [operator workflow](premium-ui-workflow.md#bulk-approval-and-publication).

## Stage 4 error reports and corrections

`GET /question-bank/public/papers/:id/preview` includes `questionId` and `questionVersionId` for each accessible free-sample question, without answer keys. Customers need a verified `CUSTOMER` session and Origin/CSRF headers for writes. They can report only a currently published free-sample version; premium and withdrawn versions are not reportable through this API. One report per customer/version is allowed, with five submissions per account per hour and five requests per IP per minute.

| Method | Route | Body or query | Access |
|---|---|---|---|
| `POST` | `/question-bank/reports/questions/:questionId` | `{ "versionId", "reason", "detail"? }` | Customer |
| `GET` | `/question-bank/reports` | `page`, `pageSize` | Customer's own reports |
| `GET` | `/question-bank/reports/:id` | — | Owner only |
| `GET` | `/admin/question-bank/reports` | `page`, `pageSize`, `status`, `search` | Admin |
| `GET` | `/admin/question-bank/reports/:id` | — | Admin |
| `POST` | `/admin/question-bank/reports/:id/resolve` | `{ "status", "comment"? }` | Admin |
| `POST` | `/admin/question-bank/questions/:id/corrections` | `{ "reason", "evidence", "currentRuleAnswerKey"? }` | Admin |
| `GET` | `/admin/question-bank/questions/:id/versions` | — | Admin |
| `GET` | `/admin/question-bank/questions/:id/versions/compare` | `previousId`, `correctedId` | Admin |

Report reasons: `INCORRECT_ANSWER`, `TRANSLATION_ERROR`, `OUTDATED_RULE`, `UNCLEAR_QUESTION`, `OTHER`. Statuses: `OPEN`, `UNDER_REVIEW`, `RESOLVED`, `DISMISSED`. Final resolution and dismissal require a comment. The API assigns the responsible administrator and timestamps. Admin routes require a verified MFA session and CSRF for writes; editor/reviewer roles remain ungranted.

Postman customer example (use the exact IDs from a free-sample preview):

```http
POST {{api}}/question-bank/reports/questions/{{questionId}}
Origin: {{webOrigin}}
Cookie: dep_session={{customerSession}}; dep_csrf={{customerCsrf}}
X-CSRF-Token: {{customerCsrf}}
Content-Type: application/json

{ "versionId": "{{questionVersionId}}", "reason": "TRANSLATION_ERROR", "detail": "The Malayalam option text differs from the source." }
```

Postman administrator example:

```http
POST {{api}}/admin/question-bank/questions/{{questionId}}/corrections
Origin: {{webOrigin}}
Cookie: dep_session={{adminSession}}; dep_csrf={{adminCsrf}}
X-CSRF-Token: {{adminCsrf}}
Content-Type: application/json

{ "reason": "Reviewed translation report", "evidence": "Source document page 2, reviewer note 17", "currentRuleAnswerKey": "B" }
```

The correction copies content, options, booklet mappings and source references into a new `DRAFT` version. Edit it through `PATCH /admin/question-bank/questions/:id/draft`, then call the Stage 3 `validate`, `submit-review`, `approve`, and `publish` endpoints. The PATCH also creates a new version for imported drafts and accepts optional `revisionReason` and `revisionEvidence`; it retains the previous draft as `SUPERSEDED`, including its options and booklet mappings. A changed official answer requires explicit booklet mappings. A different administrator must approve it. The original version and its official historical answer remain unchanged; `currentRuleAnswerKey` is separate. Publishing sets the prior published version to `SUPERSEDED` in the same transaction as the new `PUBLISHED` version. The public preview only selects the active version and excludes withdrawn questions. No score recalculation occurs; future exam attempts can reference the stable version ID. Authorized historical result review is left to the exam engine. Reports trigger an email notification to each verified administrator through the configured SMTP service; delivery errors do not discard the report.

For Stage 5 customer catalog, practice/mock, attempt, scoring and Postman contracts, see the [Customer Examination Engine API guide](stage5-examination-api.md).

For Stage 6 customer bookmarks, mistake review, topic/unattempted practice modes, analytics and Postman requests, see the [Revision Tools and Learning Analytics API guide](stage6-revision-analytics-api.md).
The administrator website opens at `/admin/imports#upload-question-papers`. See the [upload and review guide](website-operations.md#import-review-and-publish-papers). The authenticated multipart preview returns normalized examination and paper metadata, the combined-document flag, validation errors, and up to 20 bilingual question summaries in manifest order. Each summary includes the original number, disposition, original option order and official answer. Preview requires the existing administrator session, MFA and CSRF controls, and persists no batch. The authenticated `GET /admin/question-bank/imports/:id/questions` response is a JSON array with `page` and `pageSize` query parameters.
