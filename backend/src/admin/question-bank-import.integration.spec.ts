import assert from "node:assert/strict";
import { createServer, Server } from "node:net";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomBytes, randomUUID } from "node:crypto";
import { test } from "node:test";
import * as argon2 from "argon2";
import { PDFDocument } from "pdf-lib";
import { Role } from "../generated/prisma/client";
import { createApplication } from "../application";
import { configuredWebOrigin, csrfCookieName, hashSecret, sessionCookieName } from "../auth/auth-cookies";
import { PrismaService } from "../prisma/prisma.service";

test("authorized multipart import stores Malayalam content as a draft; unauthenticated access is rejected", async () => {
  const previous = { mfa: process.env.ADMIN_MFA_ENCRYPTION_KEY, scannerHost: process.env.DOCUMENT_SCANNER_HOST, scannerPort: process.env.DOCUMENT_SCANNER_PORT, storage: process.env.DOCUMENT_STORAGE_DIR };
  const root = await mkdtemp(join(tmpdir(), "dep-import-integration-"));
  process.env.DOCUMENT_STORAGE_DIR = root;
  process.env.DOCUMENT_SCANNER_HOST = "127.0.0.1";
  const scanner = fakeScanner();
  await new Promise<void>((resolve) => scanner.listen(0, "127.0.0.1", resolve));
  process.env.DOCUMENT_SCANNER_PORT = String((scanner.address() as { port: number }).port);
  process.env.ADMIN_MFA_ENCRYPTION_KEY = randomBytes(32).toString("base64");
  const app = await createApplication();
  const userIds: string[] = [];
  const created: { examId?: string; subjectId?: string; batchIds: string[]; paperIds: string[] } = { batchIds: [], paperIds: [] };
  try {
    await app.listen(0, "127.0.0.1");
    const prisma = app.get(PrismaService);
    await cleanupPriorSyntheticImports(prisma);
    const user = await prisma.user.create({ data: { name: "Import integration", email: `import-${randomUUID()}@example.test`, passwordHash: await argon2.hash("synthetic integration password"), role: Role.ADMIN, emailVerifiedAt: new Date() } });
    userIds.push(user.id);
    const sessionToken = randomBytes(32).toString("base64url"); const csrfToken = randomBytes(32).toString("base64url");
    await prisma.session.create({ data: { userId: user.id, tokenHash: hashSecret(sessionToken), csrfTokenHash: hashSecret(csrfToken), expiresAt: new Date(Date.now() + 60_000), mfaVerifiedAt: new Date() } });
    const category = await prisma.examCategory.findUniqueOrThrow({ where: { code: "KSR_HIGHER" } });
    const exam = await prisma.exam.create({ data: { categoryId: category.id, code: `IMP-${randomUUID().slice(0, 8)}`, name: "Synthetic import exam", createdById: user.id } }); created.examId = exam.id;
    const subject = await prisma.subject.create({ data: { examId: exam.id, code: "GENERAL", name: "Synthetic subject", createdById: user.id } }); created.subjectId = subject.id;
    const pdf = await PDFDocument.create(); pdf.addPage([300, 400]);
    const form = new FormData();
    form.append("manifest", new Blob([JSON.stringify(manifest(exam.code))], { type: "application/json" }), "manifest.json");
    const pdfBytes = Uint8Array.from(await pdf.save()).buffer as ArrayBuffer;
    form.append("questionPaper", new Blob([pdfBytes], { type: "application/pdf" }), "paper.pdf");
    const base = `http://127.0.0.1:${(app.getHttpServer().address() as { port: number }).port}/admin/question-bank`;
    const credentials = { Origin: configuredWebOrigin(), Cookie: `${sessionCookieName()}=${sessionToken}; ${csrfCookieName()}=${csrfToken}`, "X-CSRF-Token": csrfToken };
    const unauthorizedStatus = (await fetch(`${base}/imports/preview`)).status;
    assert.equal(unauthorizedStatus, 401);
    const idempotencyKey = `test-${randomUUID()}`;
    const response = await fetch(`${base}/imports`, { method: "POST", headers: { ...credentials, "Idempotency-Key": idempotencyKey }, body: form });
    const responseBody = await response.text();
    assert.equal(response.status, 201, responseBody);
    const result = JSON.parse(responseBody) as { id: string; paperId: string; status: string };
    created.batchIds.push(result.id); created.paperIds.push(result.paperId);
    assert.equal(result.status, "IMPORTED");
    const retryForm = new FormData();
    retryForm.append("manifest", new Blob([JSON.stringify(manifest(exam.code))], { type: "application/json" }), "manifest.json");
    retryForm.append("questionPaper", new Blob([pdfBytes], { type: "application/pdf" }), "paper.pdf");
    const concurrentForm = new FormData();
    concurrentForm.append("manifest", new Blob([JSON.stringify(manifest(exam.code))], { type: "application/json" }), "manifest.json");
    concurrentForm.append("questionPaper", new Blob([pdfBytes], { type: "application/pdf" }), "paper.pdf");
    const [repeated, concurrent] = await Promise.all([
      fetch(`${base}/imports`, { method: "POST", headers: { ...credentials, "Idempotency-Key": idempotencyKey }, body: retryForm }),
      fetch(`${base}/imports`, { method: "POST", headers: { ...credentials, "Idempotency-Key": idempotencyKey }, body: concurrentForm }),
    ]);
    const [repeatBody, concurrentBody] = await Promise.all([repeated.json(), concurrent.json()]) as [{ id: string }, { id: string }];
    assert.equal(repeatBody.id, result.id);
    assert.equal(concurrentBody.id, result.id);
    assert.equal(await prisma.question.count({ where: { importBatchId: result.id } }), 1);
    const retryResponse = await fetch(`${base}/imports/${result.id}/retry`, { method: "POST", headers: credentials });
    assert.equal(retryResponse.status, 201);
    const question = await prisma.question.findFirstOrThrow({ where: { importBatchId: result.id }, include: { versions: { include: { options: true } } } });
    assert.equal(question.lifecycle, "DRAFT");
    assert.equal(question.versions[0].questionTextMl, "എഴുതിയ നിയമം എന്നർത്ഥമുള്ള വാക്ക് ഏത്?");
    assert.equal(question.versions[0].correctOptionKey, "A");
    assert.equal(await prisma.adminAuditLog.count({ where: { actorUserId: user.id, action: "question_bank.import.completed" } }), 1);

    const separateQuestionPdf = await PDFDocument.create(); separateQuestionPdf.addPage([301, 401]);
    const separateAnswerPdf = await PDFDocument.create(); separateAnswerPdf.addPage([302, 402]);
    const separateForm = new FormData();
    const v2 = JSON.parse(await readFile(join(process.cwd(), "..", "docs", "examples", "question-bank-import-v2.example.json"), "utf8")) as Record<string, any>;
    v2.exam.exam_code = exam.code;
    v2.paper.paper_code = "SYNTHETIC-PAPER-2";
    v2.paper.question_count = 100;
    const example = v2.questions[0];
    v2.questions = Array.from({ length: 100 }, (_, i) => ({ ...example, number: String(i + 1) }));
    v2.questions[98] = { ...example, number: "99", status: "DELETED", official_answer: null, unresolved_reason: null,
      booklet_mappings: example.booklet_mappings.map((mapping: Record<string, unknown>) => ({ ...mapping, official_answer: null })) };
    v2.questions[99] = { ...example, number: "100", status: "UNRESOLVED", official_answer: null, unresolved_reason: "Synthetic transcription review required",
      booklet_mappings: example.booklet_mappings.map((mapping: Record<string, unknown>) => ({ ...mapping, official_answer: null })) };
    separateForm.append("manifest", new Blob([JSON.stringify(v2)], { type: "application/json" }), "separate-manifest.json");
    separateForm.append("questionPaper", new Blob([Uint8Array.from(await separateQuestionPdf.save()).buffer as ArrayBuffer], { type: "application/pdf" }), "separate-paper.pdf");
    separateForm.append("answerKey", new Blob([Uint8Array.from(await separateAnswerPdf.save()).buffer as ArrayBuffer], { type: "application/pdf" }), "separate-answer.pdf");
    const separateResponse = await fetch(`${base}/imports`, { method: "POST", headers: { ...credentials, "Idempotency-Key": `test-${randomUUID()}` }, body: separateForm });
    const separateResult = await separateResponse.json() as { id: string; paperId: string; status: string };
    assert.equal(separateResponse.status, 201, JSON.stringify(separateResult));
    assert.equal(separateResult.status, "IMPORTED");
    created.batchIds.push(separateResult.id); created.paperIds.push(separateResult.paperId);
    assert.equal(await prisma.sourceDocument.count({ where: { importBatchId: separateResult.id, mimeType: "application/pdf" } }), 2);
    const v2Paper = await prisma.examinationPaper.findUniqueOrThrow({ where: { id: separateResult.paperId }, include: { scoringPolicy: true } });
    assert.equal(v2Paper.answerKeyType, "FINAL");
    assert.equal(v2Paper.scoringPolicy?.policyReference, v2.scoring_policy.reference);
    assert.equal(Number(v2Paper.scoringPolicy?.incorrectMarks), v2.scoring_policy.incorrect_marks);
    assert.equal(await prisma.question.count({ where: { importBatchId: separateResult.id, lifecycle: "DRAFT" } }), 100);
    assert.equal(await prisma.question.count({ where: { importBatchId: separateResult.id, sourceDisposition: "DELETED" } }), 1);
    assert.equal(await prisma.question.count({ where: { importBatchId: separateResult.id, sourceDisposition: "UNRESOLVED" } }), 1);
    const reviewUrl = `${base}/review/queue?paperId=${separateResult.paperId}`;
    assert.equal((await fetch(`${reviewUrl}&stage=imported-drafts`)).status, 401);
    const drafts = await fetch(`${reviewUrl}&stage=imported-drafts&search=SYNTHETIC-PAPER-2`, { headers: credentials }).then(reply => reply.json()) as { total: number };
    const awaitingApproval = await fetch(reviewUrl, { headers: credentials }).then(reply => reply.json()) as { total: number };
    assert.equal(drafts.total, 100);
    assert.equal(awaitingApproval.total, 0);
    const catalog = await fetch(new URL("/public/examinations/catalog", base));
    assert.ok(catalog.ok);
    assert.doesNotMatch(await catalog.text(), /SYNTHETIC-PAPER-2/);
    const v2Question = await prisma.question.findFirstOrThrow({ where: { importBatchId: separateResult.id, originalQuestionNumber: "1" }, include: { versions: { include: { options: { orderBy: { originalOrder: "asc" } }, bookletMappings: true } } } });
    const v2Version = v2Question.versions[0];
    assert.equal(v2Version.originalLanguage, "ML");
    assert.equal(v2Version.reviewStatus, "UNREVIEWED");
    assert.equal(v2Version.reviewedById, null);
    assert.equal(v2Version.sourceVerifiedAt, null);
    assert.equal(v2Version.answerVerifiedAt, null);
    assert.deepEqual(v2Version.options.map((option) => option.optionKey), v2.questions[0].option_order);
    assert.deepEqual(v2Version.bookletMappings.map((mapping) => mapping.optionOrder), v2.questions[0].booklet_mappings.map((mapping: any) => mapping.option_order));
    assert.equal((v2Version.ruleEvidence as any[])[0].effectiveDate, v2.questions[0].rule_references[0].effective_date);

    const invalidManifest = manifest(exam.code, "SYNTHETIC-INVALID-PAPER");
    invalidManifest.paper.questionCount = 2;
    const invalidForm = new FormData();
    invalidForm.append("manifest", new Blob([JSON.stringify(invalidManifest)], { type: "application/json" }), "invalid-count.json");
    invalidForm.append("questionPaper", new Blob([pdfBytes], { type: "application/pdf" }), "invalid-count.pdf");
    const invalidResponse = await fetch(`${base}/imports`, { method: "POST", headers: { ...credentials, "Idempotency-Key": `test-${randomUUID()}` }, body: invalidForm });
    const invalidBatch = await invalidResponse.json() as { id: string; status: string };
    assert.equal(invalidResponse.status, 201);
    assert.equal(invalidBatch.status, "VALIDATION_FAILED");
    created.batchIds.push(invalidBatch.id);
    const cancelResponse = await fetch(`${base}/imports/${invalidBatch.id}/cancel`, { method: "POST", headers: credentials });
    assert.equal(cancelResponse.status, 201);
    assert.equal((await cancelResponse.json() as { status: string }).status, "CANCELLED");
  } finally {
    const prisma = app.get(PrismaService);
    if (userIds.length) {
      const ownedBatches = await prisma.importBatch.findMany({ where: { createdById: { in: userIds } }, select: { id: true } });
      const batchIds = [...new Set([...created.batchIds, ...ownedBatches.map((batch) => batch.id)])];
      const ownedPapers = await prisma.examinationPaper.findMany({ where: { createdById: { in: userIds } }, select: { id: true } });
      const paperIds = [...new Set([...created.paperIds, ...ownedPapers.map((paper) => paper.id)])];
      if (batchIds.length) {
        await prisma.bookletQuestionMapping.deleteMany({ where: { questionVersion: { question: { importBatchId: { in: batchIds } } } } });
        await prisma.answerOption.deleteMany({ where: { questionVersion: { question: { importBatchId: { in: batchIds } } } } });
        await prisma.questionVersion.deleteMany({ where: { question: { importBatchId: { in: batchIds } } } });
        await prisma.question.deleteMany({ where: { importBatchId: { in: batchIds } } });
        await prisma.importBatch.updateMany({ where: { id: { in: batchIds } }, data: { paperId: null } });
      }
      if (paperIds.length) {
        await prisma.bookletQuestionMapping.deleteMany({ where: { paperBooklet: { paperId: { in: paperIds } } } });
        await prisma.paperBooklet.deleteMany({ where: { paperId: { in: paperIds } } });
        await prisma.paperScoringPolicy.deleteMany({ where: { paperId: { in: paperIds } } });
        await prisma.examinationPaper.updateMany({ where: { id: { in: paperIds } }, data: { sourceDocumentId: null, answerKeyDocumentId: null } });
        await prisma.examinationPaper.deleteMany({ where: { id: { in: paperIds } } });
      }
      await prisma.question.deleteMany({ where: { createdById: { in: userIds } } });
      await prisma.sourceDocument.deleteMany({ where: { uploadedById: { in: userIds } } });
      if (batchIds.length) await prisma.importBatch.deleteMany({ where: { id: { in: batchIds } } });
      await prisma.questionTopic.deleteMany({ where: { question: { createdById: { in: userIds } } } });
      await prisma.topic.deleteMany({ where: { createdById: { in: userIds } } });
      await prisma.subject.deleteMany({ where: { createdById: { in: userIds } } });
      await prisma.exam.deleteMany({ where: { createdById: { in: userIds } } });
      await prisma.adminAuditLog.deleteMany({ where: { actorUserId: { in: userIds } } });
      await prisma.session.deleteMany({ where: { userId: { in: userIds } } });
      await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    }
    (app.getHttpServer() as unknown as { closeAllConnections(): void }).closeAllConnections();
    scanner.close(); await app.close(); await rm(root, { recursive: true, force: true });
    for (const [name, value] of Object.entries({ ADMIN_MFA_ENCRYPTION_KEY: previous.mfa, DOCUMENT_SCANNER_HOST: previous.scannerHost, DOCUMENT_SCANNER_PORT: previous.scannerPort, DOCUMENT_STORAGE_DIR: previous.storage })) { if (value === undefined) delete process.env[name]; else process.env[name] = value; }
  }
});

function fakeScanner(): Server {
  return createServer((socket) => {
    let data = Buffer.alloc(0); let headerSeen = false;
    socket.on("data", (chunk) => {
      data = Buffer.concat([data, chunk]);
      if (!headerSeen) { const end = data.indexOf(0); if (end < 0) return; data = data.subarray(end + 1); headerSeen = true; }
      while (data.length >= 4) { const length = data.readUInt32BE(0); if (data.length < 4 + length) return; data = data.subarray(4 + length); if (length === 0) { socket.end("stream: OK\0"); return; } }
    });
  });
}

async function cleanupPriorSyntheticImports(prisma: PrismaService) {
  const users = await prisma.user.findMany({ where: { name: "Import integration", email: { startsWith: "import-", endsWith: "@example.test" } }, select: { id: true } });
  const userIds = users.map((user) => user.id);
  if (!userIds.length) return;
  const batches = await prisma.importBatch.findMany({ where: { createdById: { in: userIds } }, select: { id: true } });
  const batchIds = batches.map((batch) => batch.id);
  const papers = await prisma.examinationPaper.findMany({ where: { createdById: { in: userIds } }, select: { id: true } });
  const paperIds = papers.map((paper) => paper.id);
  if (batchIds.length) {
    await prisma.questionReviewEvent.deleteMany({ where: { questionVersion: { question: { importBatchId: { in: batchIds } } } } });
    await prisma.bookletQuestionMapping.deleteMany({ where: { questionVersion: { question: { importBatchId: { in: batchIds } } } } });
    await prisma.answerOption.deleteMany({ where: { questionVersion: { question: { importBatchId: { in: batchIds } } } } });
    await prisma.questionVersion.deleteMany({ where: { question: { importBatchId: { in: batchIds } } } });
    await prisma.question.deleteMany({ where: { importBatchId: { in: batchIds } } });
    await prisma.importBatch.updateMany({ where: { id: { in: batchIds } }, data: { paperId: null } });
  }
  if (paperIds.length) {
    await prisma.bookletQuestionMapping.deleteMany({ where: { paperBooklet: { paperId: { in: paperIds } } } });
    await prisma.paperBooklet.deleteMany({ where: { paperId: { in: paperIds } } });
    await prisma.paperScoringPolicy.deleteMany({ where: { paperId: { in: paperIds } } });
    await prisma.examinationPaper.updateMany({ where: { id: { in: paperIds } }, data: { sourceDocumentId: null, answerKeyDocumentId: null } });
    await prisma.examinationPaper.deleteMany({ where: { id: { in: paperIds } } });
  }
  await prisma.sourceDocument.deleteMany({ where: { uploadedById: { in: userIds } } });
  if (batchIds.length) await prisma.importBatch.deleteMany({ where: { id: { in: batchIds } } });
  await prisma.questionTopic.deleteMany({ where: { question: { createdById: { in: userIds } } } });
  await prisma.bookletQuestionMapping.deleteMany({ where: { questionVersion: { question: { createdById: { in: userIds } } } } });
  await prisma.answerOption.deleteMany({ where: { questionVersion: { question: { createdById: { in: userIds } } } } });
  await prisma.questionVersion.deleteMany({ where: { question: { createdById: { in: userIds } } } });
  await prisma.question.deleteMany({ where: { createdById: { in: userIds } } });
  await prisma.topic.deleteMany({ where: { createdById: { in: userIds } } });
  await prisma.subject.deleteMany({ where: { createdById: { in: userIds } } });
  await prisma.exam.deleteMany({ where: { createdById: { in: userIds } } });
  await prisma.adminAuditLog.deleteMany({ where: { actorUserId: { in: userIds } } });
  await prisma.session.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
}

function manifest(examCode: string, paperCode = "SYNTHETIC-PAPER", answerKeyUsesQuestionPaper = true) { return {
  schemaVersion: 1, exam: { categoryCode: "KSR_HIGHER", examCode, subjectCode: "GENERAL", year: 2025, session: "Main", examDate: null },
  paper: { paperCode, bookletCode: "A", questionCount: 1, scoringPolicyReference: null, answerKeyReference: "Synthetic" },
  sourceDocuments: { questionPaper: { provenance: "Synthetic integration fixture", sourceOwner: "Platform test team", reproductionPermissionStatus: "CONFIRMED" }, ...(answerKeyUsesQuestionPaper ? {} : { answerKey: { provenance: "Synthetic answer fixture", sourceOwner: "Platform test team", reproductionPermissionStatus: "CONFIRMED" } }), answerKeyUsesQuestionPaper },
  questions: [{ originalQuestionNumber: "1", state: "ACTIVE", questionText: { en: "Which word means a written rule?", ml: "എഴുതിയ നിയമം എന്നർത്ഥമുള്ള വാക്ക് ഏത്?" }, options: [
    { key: "A", originalOrder: 1, text: { en: "Rule", ml: "നിയമം" } }, { key: "B", originalOrder: 2, text: { en: "River", ml: "നദി" } }, { key: "C", originalOrder: 3, text: { en: "Cloud", ml: "മേഘം" } }, { key: "D", originalOrder: 4, text: { en: "Stone", ml: "കല്ല്" } },
  ], correctAnswer: "A", explanation: null, topics: [], ruleReferences: [], questionPaperPage: 1, answerKeyPage: 1, assetReferences: [] }],
}; }
