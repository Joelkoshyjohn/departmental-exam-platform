# Question Bank CMS API: Stage 1

All endpoints are private NestJS administration APIs under `/admin/question-bank`. They require a verified ADMIN or SUPER_ADMIN account, a live session cookie with `mfaVerifiedAt`, and CSRF protection for writes. EDITOR and REVIEWER permissions are intentionally unchanged until the SRS permission matrix is settled. There are no public question or answer-key routes.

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
| PATCH, POST | `/questions/:id/draft`, `/questions/:id/archive` | Edit current draft or archive it |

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

Expected status codes: `201` for create and archive actions, `200` for reads/updates, `400` for invalid fields or relationships, `401` without a session, `403` without role/MFA/CSRF authorization, `404` for missing or archived parents, and `409` for duplicate identifiers or a non-draft edit. No permanent delete endpoint exists. Stage 1 does not publish, OCR, import files, or expose candidate-facing questions.
