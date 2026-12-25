# Stage 6 — Revision tools and learning analytics API

All endpoints below require a verified customer session. Mutating requests require the existing CSRF cookie and `X-CSRF-Token` header. Request examples use `{{apiBase}}`, `{{sessionCookie}}`, and `{{csrfToken}}` Postman variables.

## Bookmarks

`POST /revision/bookmarks` with `{"questionId":"<published-free-question-uuid>"}` saves a currently accessible question. A duplicate returns `409`. `GET /revision/bookmarks?page=1&pageSize=25&examId=<uuid>&subjectId=<uuid>&topicId=<uuid>&search=term` lists only the caller's bookmarks. Retired or no-longer-accessible items are metadata-only (`available:false`). `DELETE /revision/bookmarks/<bookmark-uuid>` removes an owned bookmark; another customer's ID returns `404`.

## Mistakes

Completed or expired attempts create an unresolved mistake when a customer selected an incorrect answer. A correct answer to the same question resolves the customer's existing record; a later incorrect answer reopens it. Unanswered and deleted questions do not create a mistake. `GET /revision/mistakes?examId=<uuid>&page=1&pageSize=25` returns only the caller's records and omits question text where it is no longer accessible.

## Practice selection

These endpoints create ordinary practice attempts, preserving answer secrecy/feedback rules, version references and scoring snapshots:

```http
POST /examinations/{{examId}}/bookmarks/practice
POST /examinations/{{examId}}/mistakes/practice
POST /examinations/{{examId}}/topics/{{topicId}}/practice
POST /examinations/{{examId}}/unattempted/practice
Content-Type: application/json

{"questionCount":20,"language":"EN"}
```

`questionCount` is optional (1–100); language is `EN` or `ML`. The existing `/examinations/:examId/practice` endpoint remains the random/paper practice route. A request with no eligible questions returns `404`. Unattempted selection excludes currently eligible questions the caller has answered in any prior attempt.

## Analytics

`GET /examinations/:examId/workspace` returns per-exam available question/paper counts, completed full-paper count, attempt totals, answered/correct/incorrect counts, accuracy, completion, bookmark/mistake totals and five recent attempts. `GET /examination-workspaces/:workspaceCode` combines the same statistics across the workspace; `KSR` combines KSR Higher and Lower and also returns each exam's breakdown. `GET /examinations/:examId/topics/performance` returns eligible current free-sample question counts and the customer's correct/incorrect counts and accuracy by topic. Historical results remain attached to the immutable version and scoring snapshot used at attempt time; analytics never rescores them.

Only completed or expired answers contribute to scored analytics. Full-paper counts include completed attempts explicitly marked full paper; partial practice, including a free sample, is excluded. Premium content is not selected or exposed.

## Postman setup and examples

1. Set `apiBase` to the local backend URL and authenticate with the existing customer login flow. Copy the session and CSRF cookie values into `sessionCookie` and `csrfToken`.
2. Add `Cookie: {{sessionCookie}}` and `X-CSRF-Token: {{csrfToken}}` to POST/DELETE requests (and `Origin` to the configured frontend origin).
3. Save a published free question with `POST /revision/bookmarks`; list it with `GET /revision/bookmarks`; start a bookmark set with `POST /examinations/{{examId}}/bookmarks/practice`.
4. Submit a wrong answer in a practice attempt, then inspect `GET /revision/mistakes`; answer it correctly in a mistake practice attempt and confirm its status changes to `RESOLVED`.

Repeated-question practice is pending a verified duplicate-question relationship in the content model. The API does not infer duplicates from matching text, and current analytics do not claim repeated-question counts.
The revision workspace accepts `examId` and `subjectId` filters for both saved-question lists. Bookmark and mistake practice requests may include `subjectId` to narrow the session or `questionId` to open one owned, currently accessible item. A resolved mistake stays in history and cannot start another mistake-revision attempt unless it becomes unresolved after a new incorrect response.
