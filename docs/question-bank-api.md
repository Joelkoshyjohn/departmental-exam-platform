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
