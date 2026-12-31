import assert from "node:assert/strict";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { test } from "node:test";
import * as argon2 from "argon2";
import { Role } from "../generated/prisma/client";
import { createApplication } from "../application";
import { configuredWebOrigin, csrfCookieName, hashSecret, sessionCookieName } from "../auth/auth-cookies";
import { PrismaService } from "../prisma/prisma.service";

test("review workflow enforces admin authorization, distinct approver, evidence and recorded history", async () => {
  const priorKey = process.env.ADMIN_MFA_ENCRYPTION_KEY;
  process.env.ADMIN_MFA_ENCRYPTION_KEY = randomBytes(32).toString("base64");
  const app = await createApplication(); const userIds: string[] = []; let examId: string | undefined; let subjectId: string | undefined; let paperId: string | undefined;
  try {
    await app.listen(0, "127.0.0.1");
    const prisma = app.get(PrismaService);
    const author = await createActor(prisma, "author", Role.ADMIN); userIds.push(author.id);
    const reviewer = await createActor(prisma, "reviewer", Role.ADMIN); userIds.push(reviewer.id);
    const roleReviewer = await createActor(prisma, "role-reviewer", Role.REVIEWER); userIds.push(roleReviewer.id);
    const category = await prisma.examCategory.findUniqueOrThrow({ where: { code: "KSR_HIGHER" } });
    const exam = await prisma.exam.create({ data: { categoryId: category.id, code: `REV-${randomUUID().slice(0, 8)}`, name: "Synthetic review integration", createdById: author.id } }); examId = exam.id;
    const subject = await prisma.subject.create({ data: { examId: exam.id, code: "GENERAL", name: "Review test subject", createdById: author.id } }); subjectId = subject.id;
    const paperSource = await source(prisma, author.id, "review-question", "CONFIRMED", "question permission fixture");
    const answerSource = await source(prisma, author.id, "review-answer", "UNKNOWN", null);
    const paper = await prisma.examinationPaper.create({ data: { subjectId: subject.id, paperYear: 2025, session: "Main", paperCode: "REVIEW-1", bookletCode: "A", answerKeyType: "FINAL", sourceDocumentId: paperSource.id, answerKeyDocumentId: answerSource.id, officialAnswerKeyRef: "Synthetic final answer key", createdById: author.id, scoringPolicy: { create: { correctMarks: 1, incorrectMarks: -0.25, unansweredMarks: 0, policyReference: "Synthetic policy" } }, booklets: { create: [{ code: "A" }] } } }); paperId = paper.id;
    const booklet = await prisma.paperBooklet.findUniqueOrThrow({ where: { paperId_code: { paperId: paper.id, code: "A" } } });
    const question = await prisma.question.create({ data: { paperId: paper.id, originalQuestionNumber: "1", createdById: author.id, versions: { create: { version: 1, questionText: "Which is the first option?", questionTextMl: "ആദ്യ ഓപ്ഷൻ ഏതാണ്?", originalLanguage: "ML", sourceDocumentId: paperSource.id, sourcePage: 1, officialAnswerKeyPage: 1, officialAnswerKeyRef: "Synthetic final answer key", correctOptionKey: "A", options: { create: ["A", "B", "C", "D"].map((key, index) => ({ optionKey: key, originalOrder: index + 1, optionText: `Option ${key}`, optionTextMl: `ഓപ്ഷൻ ${key}` })) } } } } });
    const version = await prisma.questionVersion.findFirstOrThrow({ where: { questionId: question.id } });
    await prisma.bookletQuestionMapping.create({ data: { paperBookletId: booklet.id, questionVersionId: version.id, originalQuestionNumber: "1", optionOrder: ["A", "B", "C", "D"], officialCorrectOptionKey: "A", answerKeyPage: 1 } });

    const base = `http://127.0.0.1:${(app.getHttpServer().address() as { port: number }).port}/admin/question-bank`;
    const headers = (actor: { session: string; csrf: string }) => ({ Origin: configuredWebOrigin(), Cookie: `${sessionCookieName()}=${actor.session}; ${csrfCookieName()}=${actor.csrf}`, "X-CSRF-Token": actor.csrf, "Content-Type": "application/json" });
    const [authorAuth, reviewerAuth, lowRoleAuth] = await Promise.all([session(prisma, author.id), session(prisma, reviewer.id), session(prisma, roleReviewer.id)]);
    assert.equal((await fetch(`${base}/review/queue`)).status, 401);
    assert.equal((await fetch(`${base}/review/papers`)).status, 401);
    assert.equal((await fetch(`${base}/review/papers`, { headers: headers(lowRoleAuth) })).status, 403);
    const actionUrl = `${base}/papers/${paper.id}/review-action`;
    assert.equal((await fetch(actionUrl, { method: "POST", headers: { ...headers(authorAuth), "X-CSRF-Token": "invalid" }, body: JSON.stringify({ action: "validate" }) })).status, 403);
    assert.equal((await fetch(actionUrl, { method: "POST", headers: headers(authorAuth), body: JSON.stringify({ action: "publish" }) })).status, 400);
    const summary = await fetch(`${base}/review/papers?search=REVIEW-1`, { headers: headers(authorAuth) }).then(r => r.json()) as { items: { total: number; draft: number }[] };
    assert.equal(summary.items[0].total, 1); assert.equal(summary.items[0].draft, 1);
    assert.equal((await fetch(`${base}/review/queue`, { headers: headers(lowRoleAuth) })).status, 403);
    assert.equal((await fetch(`${base}/documents/${paperSource.id}`, { headers: headers(lowRoleAuth) })).status, 403);

    const validate = `${base}/questions/${question.id}/validate`;
    assert.equal((await fetch(validate, { method: "POST", headers: headers(authorAuth) })).status, 422, "unconfirmed answer-key permission must block validation");
    const evidence = await fetch(`${base}/documents/${answerSource.id}/permission-evidence`, { method: "PATCH", headers: headers(authorAuth), body: JSON.stringify({ provenance: "Synthetic official answer key", sourceOwner: "Fixture owner", reproductionPermissionStatus: "CONFIRMED", permissionEvidenceRef: "permission-fixture" }) });
    assert.equal(evidence.status, 200);
    const bulkValidation = await fetch(`${base}/review/bulk/validate`, { method: "POST", headers: headers(authorAuth), body: JSON.stringify({ questionIds: [question.id, randomUUID()] }) }).then((r) => r.json()) as { results: Array<{ eligible: boolean }> };
    assert.deepEqual(bulkValidation.results.map((item) => item.eligible), [true, false]);
    const submitted = await fetch(actionUrl, { method: "POST", headers: headers(authorAuth), body: JSON.stringify({ action: "submit" }) }).then(r => r.json()) as { success: number };
    assert.equal(submitted.success, 1);
    const selfApproval = await fetch(actionUrl, { method: "POST", headers: headers(authorAuth), body: JSON.stringify({ action: "approve" }) }).then(r => r.json()) as { success: number; failed: number };
    assert.equal(selfApproval.success, 0); assert.equal(selfApproval.failed, 1);
    const queue = await fetch(`${base}/review/queue?paperId=${paper.id}`, { headers: headers(reviewerAuth) }).then((r) => r.json()) as { total: number };
    assert.equal(queue.total, 1);
    const sourceComparison = await fetch(`${base}/questions/${question.id}/source-comparison`, { headers: headers(reviewerAuth) }).then((r) => r.json()) as { sourceDocuments: { question: { id: string }; answerKey: { id: string } } };
    assert.equal(sourceComparison.sourceDocuments.question.id, paperSource.id);
    assert.equal(sourceComparison.sourceDocuments.answerKey.id, answerSource.id);
    assert.equal((await fetch(`${base}/papers/${paper.id}/review`, { headers: headers(reviewerAuth) })).status, 200);
    assert.equal((await fetch(`${base}/questions/${question.id}/approve`, { method: "POST", headers: headers(authorAuth), body: JSON.stringify({ comment: "self approval must fail" }) })).status, 409);
    const bulkApproval = await fetch(`${base}/review/bulk/approve`, { method: "POST", headers: headers(reviewerAuth), body: JSON.stringify({ questionIds: [question.id, randomUUID()] }) }).then((r) => r.json()) as { results: Array<{ eligible: boolean }> };
    assert.deepEqual(bulkApproval.results.map((item) => item.eligible), [true, false]);
    assert.equal((await fetch(`${base}/questions/${question.id}/submit-review`, { method: "POST", headers: headers(authorAuth) })).status, 409);
    const detail = await fetch(`${base}/questions/${question.id}/review`, { headers: headers(reviewerAuth) }).then((r) => r.json()) as { currentVersion: { lifecycle: string; reviewedById: string; reviewEvents: Array<{ action: string }> } };
    assert.equal(detail.currentVersion.lifecycle, "APPROVED");
    assert.equal(detail.currentVersion.reviewedById, reviewer.id);
    assert.deepEqual(detail.currentVersion.reviewEvents.map((event) => event.action), ["VALIDATED", "SUBMITTED", "APPROVED"]);
    const unpublished = await fetch(`http://127.0.0.1:${(app.getHttpServer().address() as { port: number }).port}/question-bank/public/papers/${paper.id}/preview`).then((r) => r.json()) as { questions: unknown[] };
    assert.equal(unpublished.questions.length, 0);
  } finally {
    if (userIds.length) {
      const prisma = app.get(PrismaService);
      await prisma.questionReviewEvent.deleteMany({ where: { actorUserId: { in: userIds } } });
      await prisma.bookletQuestionMapping.deleteMany({ where: { questionVersion: { question: { createdById: { in: userIds } } } } });
      await prisma.answerOption.deleteMany({ where: { questionVersion: { question: { createdById: { in: userIds } } } } });
      await prisma.questionVersion.deleteMany({ where: { question: { createdById: { in: userIds } } } });
      await prisma.question.deleteMany({ where: { createdById: { in: userIds } } });
      if (paperId) { await prisma.bookletQuestionMapping.deleteMany({ where: { paperBooklet: { paperId } } }); await prisma.paperBooklet.deleteMany({ where: { paperId } }); await prisma.paperScoringPolicy.deleteMany({ where: { paperId } }); await prisma.examinationPaper.update({ where: { id: paperId }, data: { sourceDocumentId: null, answerKeyDocumentId: null } }); await prisma.examinationPaper.delete({ where: { id: paperId } }); }
      await prisma.sourceDocument.deleteMany({ where: { uploadedById: { in: userIds } } });
      if (subjectId) await prisma.subject.delete({ where: { id: subjectId } });
      if (examId) await prisma.exam.delete({ where: { id: examId } });
      await prisma.adminAuditLog.deleteMany({ where: { actorUserId: { in: userIds } } });
      await prisma.session.deleteMany({ where: { userId: { in: userIds } } });
      await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    }
    (app.getHttpServer() as unknown as { closeAllConnections(): void }).closeAllConnections(); await app.close();
    if (priorKey === undefined) delete process.env.ADMIN_MFA_ENCRYPTION_KEY; else process.env.ADMIN_MFA_ENCRYPTION_KEY = priorKey;
  }
});

async function createActor(prisma: PrismaService, label: string, role: Role) { return prisma.user.create({ data: { name: `Workflow ${label}`, email: `workflow-${label}-${randomUUID()}@example.test`, passwordHash: await argon2.hash("synthetic workflow integration password"), role, emailVerifiedAt: new Date() } }); }
async function session(prisma: PrismaService, userId: string) { const token = randomBytes(32).toString("base64url"); const csrf = randomBytes(32).toString("base64url"); await prisma.session.create({ data: { userId, tokenHash: hashSecret(token), csrfTokenHash: hashSecret(csrf), expiresAt: new Date(Date.now() + 60_000), mfaVerifiedAt: new Date() } }); return { session: token, csrf }; }
async function source(prisma: PrismaService, userId: string, sourceReference: string, permission: "CONFIRMED" | "UNKNOWN", permissionEvidenceRef: string | null) {
  const bytes = Buffer.from(`synthetic ${sourceReference}`);
  return prisma.sourceDocument.create({ data: { originalFileName: `${sourceReference}.pdf`, mimeType: "application/pdf", sha256: createHash("sha256").update(bytes).digest("hex"), storageReference: `${randomUUID()}.pdf`, pageCount: 1, provenance: "Synthetic source provenance", sourceOwner: "Fixture owner", reproductionPermissionStatus: permission, permissionEvidenceRef, sourceReference, uploadedById: userId } });
}
