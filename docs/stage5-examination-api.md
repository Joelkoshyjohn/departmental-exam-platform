# Stage 5 customer examination engine API

Customer endpoints require a customer session. The public catalog is available without a session. State-changing requests require the configured `Origin` and session-bound `X-CSRF-Token`. Attempt/result lookups are scoped to the authenticated customer; another customer receives `404`. The catalog groups `KSR_HIGHER` and `KSR_LOWER` into workspace code `KSR` while retaining the original exam/category IDs. Other workspaces are derived from active category codes.

| Method | Route | Purpose |
|---|---|---|
| `GET` | `/public/examinations/catalog` | Public safe catalog metadata and published free-sample paper/question counts; no question text or answer keys |
| `GET` | `/examinations/catalog` | Active workspaces, exams, subjects, topics, published free-sample papers and counts |
| `GET` | `/examinations/:examId/workspace` | Exam catalog and actual customer progress counts |
| `GET` | `/examinations/:examId/papers` | Published papers; filters `year`, `session`, `subjectId`, `topicId`, `paperCode` |
| `POST` | `/examinations/:examId/practice` | Start practice with `{ "paperId"?, "bookletCode"?, "questionCount"?, "language"? }` |
| `POST` | `/examinations/:examId/mock-exams` | Start a timed mock; server sets the deadline |
| `GET` | `/examination-attempts/:id` | Resume/read an owned attempt |
| `PATCH` | `/examination-attempts/:id/language` | Set `language` to `EN` or `ML`, preserving answers |
| `PUT` | `/examination-attempts/:id/questions/:questionId/answer` | Autosave `{ "optionKey": "A" }`; omit or send null to skip |
| `PATCH` | `/examination-attempts/:id/questions/:questionId/mark-review` | Toggle review marker |
| `POST` | `/examination-attempts/:id/submit` | Idempotently submit and score |
| `GET` | `/examination-attempts/:id/result` | Completed result and per-question review |
| `GET` | `/examination-attempts` | Owned completed/expired history; `page`, `pageSize` |

Mock duration is server configuration `MOCK_EXAM_DURATION_MINUTES` (default 120, allowed 1–360). No request field can set the deadline. Paper attempts preserve original question order; randomized exam attempts keep their generated question and option order. Supply `bookletCode` with `paperId` to use that booklet's original question and option mappings; incomplete mappings are rejected. Otherwise canonical option order is used. Practice returns answer feedback only after saving an answer and locks that scored response. Mocks do not return correct answers or explanations until submission. Late answer/mark changes are rejected; expiration finalizes the attempt as `EXPIRED`.

Scoring policy values are snapshotted at start. The backend uses exact thousandth-mark integer arithmetic with each question's paper-specific `correctMarks`, `incorrectMarks`, and `unansweredMarks`. Results store scores, maximum marks, correct/incorrect/skipped/deleted counts, accuracy and server-measured duration. Each attempt references immutable question versions. Deletion after an attempt starts scores zero and is excluded from maximum and accuracy calculations.

Only published, non-archived, non-withdrawn current versions are selectable. Premium attempts are denied with `403`. The reusable entitlement interface currently permits only `FREE_SAMPLE`; it does not temporarily grant premium access. Subscriptions, payments, complete dashboards, bookmarks, mistake practice, advanced analytics and frontend exam screens are out of scope. Attempt responses retain `questionId` and `questionVersionId` for the existing question-report API.

## Postman example

```http
POST {{api}}/examinations/{{examId}}/practice
Origin: {{webOrigin}}
Cookie: dep_session={{customerSession}}; dep_csrf={{customerCsrf}}
X-CSRF-Token: {{customerCsrf}}
Content-Type: application/json

{ "paperId": "{{paperId}}", "bookletCode": "A", "questionCount": 25, "language": "ML" }
```

Save the response `id` as `attemptId`. Use a returned attempt-question `id` in the answer and mark routes. Omit `paperId` for random practice/mock; optionally supply a count. Repeat `GET /examination-attempts/{{attemptId}}` to resume. Submit with `POST /examination-attempts/{{attemptId}}/submit`, then retrieve `/examination-attempts/{{attemptId}}/result`.

The additive migration is `20261223060000_customer_examination_engine_stage5`; apply it using `cd backend && npm run db:migrate:deploy`. No database reset is required.
The public catalog returns the member categories of each group in `categories` and each examination's `categoryCode`. Use these codes for navigational grouping, and use the returned IDs for study API requests. The authenticated `GET /examinations/:examId/papers` response includes `mockDurationMinutes`, `resumableAttemptId`, and `latestResultId` for the signed-in customer. Private provenance and answer-key references stay in administrative APIs. Attempt and result payloads include scoring rules from the saved attempt snapshot. The mock countdown follows the server deadline and server time, and the server enforces expiration.
