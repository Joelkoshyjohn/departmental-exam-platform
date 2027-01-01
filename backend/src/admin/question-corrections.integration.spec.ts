import assert from "node:assert/strict";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { test } from "node:test";
import { Client } from "pg";
import * as argon2 from "argon2";
import { createApplication } from "../application";
import { configuredWebOrigin, csrfCookieName, hashSecret, sessionCookieName } from "../auth/auth-cookies";
import { PrismaService } from "../prisma/prisma.service";

test("disposable PostgreSQL schema preserves published history across reports and concurrent correction publication", { timeout: 180_000 }, async () => {
  const originalUrl = process.env.DATABASE_URL;
  if (!originalUrl) throw new Error("DATABASE_URL is required");
  const schema = `stage4_${randomBytes(6).toString("hex")}`;
  const setup = new Client({ connectionString: originalUrl });
  await setup.connect();
  await setup.query(`CREATE SCHEMA "${schema}"`);
  const url = new URL(originalUrl); url.searchParams.set("schema", schema); url.searchParams.set("options", `-csearch_path=${schema}`);
  const priorKey = process.env.ADMIN_MFA_ENCRYPTION_KEY;
  process.env.DATABASE_URL = url.toString(); process.env.ADMIN_MFA_ENCRYPTION_KEY = randomBytes(32).toString("base64");
  let app: Awaited<ReturnType<typeof createApplication>> | undefined;
  try {
    const migration = spawnSync(process.execPath, [join(process.cwd(), "node_modules", "prisma", "build", "index.js"), "migrate", "deploy"], { cwd: process.cwd(), env: process.env, encoding: "utf8", timeout: 90_000 });
    assert.equal(migration.status, 0, migration.stderr || migration.stdout);
    app = await createApplication(); await app.listen(0, "127.0.0.1");
    const db = app.get(PrismaService);
    const author = await actor(db, "author", "ADMIN"); const reviewer = await actor(db, "reviewer", "ADMIN");
    const customer = await actor(db, "customer", "CUSTOMER"); const other = await actor(db, "other", "CUSTOMER");
    const authorAuth = await session(db, author.id, true); const reviewerAuth = await session(db, reviewer.id, true);
    const customerAuth = await session(db, customer.id, false); const otherAuth = await session(db, other.id, false);
    const category = await db.examCategory.findUniqueOrThrow({ where: { code: "KSR_HIGHER" } });
    const exam = await db.exam.create({ data: { categoryId: category.id, code: "STAGE4", name: "Synthetic disposable exam", createdById: author.id } });
    const subject = await db.subject.create({ data: { examId: exam.id, code: "GENERAL", name: "General", createdById: author.id } });
    const src = await source(db, author.id, "source"); const answer = await source(db, author.id, "answer");
    const paper = await db.examinationPaper.create({ data: { subjectId: subject.id, paperYear: 2025, session: "Main", paperCode: "P1", bookletCode: "A", answerKeyType: "FINAL", sourceDocumentId: src.id, answerKeyDocumentId: answer.id, officialAnswerKeyRef: "Synthetic answer key", createdById: author.id, scoringPolicy: { create: { correctMarks: 1, incorrectMarks: -0.25, unansweredMarks: 0, policyReference: "Synthetic scoring" } }, booklets: { create: { code: "A" } } } });
    const booklet = await db.paperBooklet.findUniqueOrThrow({ where: { paperId_code: { paperId: paper.id, code: "A" } } });
    const question = await db.question.create({ data: { paperId: paper.id, originalQuestionNumber: "1", createdById: author.id, versions: { create: { version: 1, questionText: "Original question", questionTextMl: "മലയാളം ചോദ്യം", originalLanguage: "EN", sourceDocumentId: src.id, sourcePage: 1, officialAnswerKeyPage: 1, officialAnswerKeyRef: "Synthetic answer key", correctOptionKey: "A", options: { create: ["A", "B", "C", "D"].map((key, originalOrder) => ({ optionKey: key, originalOrder: originalOrder + 1, optionText: `Option ${key}`, optionTextMl: `ഉത്തരം ${key}` })) } } } } });
    const first = await db.questionVersion.findFirstOrThrow({ where: { questionId: question.id } });
    await db.bookletQuestionMapping.create({ data: { paperBookletId: booklet.id, questionVersionId: first.id, originalQuestionNumber: "1", optionOrder: ["A", "B", "C", "D"], officialCorrectOptionKey: "A", answerKeyPage: 1 } });
    const root = `http://127.0.0.1:${(app.getHttpServer().address() as { port: number }).port}`;
    const admin = `${root}/admin/question-bank`; const q = `${admin}/questions/${question.id}`;
    const post = (path: string, auth: { session: string; csrf: string }, body?: unknown) => fetch(path, { method: "POST", headers: headers(auth), body: body === undefined ? undefined : JSON.stringify(body) });
    assert.equal((await post(`${q}/validate`, authorAuth)).status, 201);
    assert.equal((await post(`${q}/submit-review`, authorAuth)).status, 201);
    assert.equal((await post(`${q}/approve`, reviewerAuth, {})).status, 201);
    const initialPublishes = await Promise.all([post(`${q}/publish`, authorAuth, { accessTier: "FREE_SAMPLE" }), post(`${q}/publish`, authorAuth, { accessTier: "FREE_SAMPLE" })]);
    assert.deepEqual(initialPublishes.map((result) => result.status).sort(), [201, 409]);
    await assert.rejects(() => db.questionVersion.update({ where: { id: first.id }, data: { questionText: "tampered" } }));
    const preview = await fetch(`${root}/question-bank/public/papers/${paper.id}/preview`).then((r) => r.json()) as { questions: Array<Record<string, unknown>> };
    assert.equal(preview.questions[0].questionVersionId, first.id);
    assert.equal(JSON.stringify(preview).includes("correctOptionKey"), false);
    assert.equal((await post(`${root}/question-bank/reports/questions/${question.id}`, customerAuth, { versionId: first.id, reason: "TRANSLATION_ERROR" })).status, 201);
    assert.equal((await post(`${root}/question-bank/reports/questions/${question.id}`, customerAuth, { versionId: first.id, reason: "OTHER" })).status, 409);
    const mine = await fetch(`${root}/question-bank/reports`, { headers: headers(customerAuth) }).then((r) => r.json()) as { items: Array<{ id: string }> };
    const others = await fetch(`${root}/question-bank/reports`, { headers: headers(otherAuth) }).then((r) => r.json()) as { items: unknown[] };
    assert.equal(mine.items.length, 1); assert.equal(others.items.length, 0);
    assert.equal((await fetch(`${root}/question-bank/reports/${mine.items[0].id}`, { headers: headers(otherAuth) })).status, 404);
    assert.equal((await fetch(`${admin}/reports`, { headers: headers(customerAuth) })).status, 403);
    assert.equal((await post(`${admin}/reports/${mine.items[0].id}/resolve`, reviewerAuth, { status: "RESOLVED", comment: "Corrected translation" })).status, 201);
    const corrections = await Promise.all([post(`${q}/corrections`, authorAuth, { reason: "Translation fix", evidence: "Source page 1" }), post(`${q}/corrections`, authorAuth, { reason: "Translation fix", evidence: "Source page 1" })]);
    const correctionResponses = await Promise.all(corrections.map(async (result) => ({ status: result.status, body: await result.text() })));
    assert.deepEqual(correctionResponses.map((result) => result.status).sort(), [201, 409], JSON.stringify(correctionResponses));
    const corrected = await db.questionVersion.findFirstOrThrow({ where: { questionId: question.id, version: 2 } });
    assert.equal(corrected.correctionOfVersionId, first.id); assert.equal(corrected.historicalAnswerKey, "A");
    assert.equal((await fetch(`${q}/draft`, { method: "PATCH", headers: headers(authorAuth), body: JSON.stringify({ questionTextMl: "തിരുത്തിയ മലയാളം ചോദ്യം", currentRuleAnswerKey: "B" }) })).status, 200);
    const revised = await db.questionVersion.findFirstOrThrow({ where: { questionId: question.id, version: 3 } });
    assert.equal((await db.questionVersion.findUniqueOrThrow({ where: { id: corrected.id } })).lifecycle, "SUPERSEDED");
    assert.equal(revised.correctionOfVersionId, first.id);
    assert.equal((await post(`${q}/validate`, authorAuth)).status, 201);
    assert.equal((await post(`${q}/submit-review`, authorAuth)).status, 201);
    assert.equal((await post(`${q}/approve`, authorAuth, {})).status, 409);
    assert.equal((await post(`${q}/approve`, reviewerAuth, {})).status, 201);
    const correctionPublishes = await Promise.all([post(`${q}/publish`, authorAuth, { accessTier: "FREE_SAMPLE" }), post(`${q}/publish`, authorAuth, { accessTier: "FREE_SAMPLE" })]);
    const correctionResults = await Promise.all(correctionPublishes.map(async (result) => ({ status: result.status, body: await result.text() })));
    assert.deepEqual(correctionResults.map((result) => result.status).sort(), [201, 409], JSON.stringify(correctionResults));
    const historical = await db.questionVersion.findUniqueOrThrow({ where: { id: first.id } });
    const current = await db.questionVersion.findUniqueOrThrow({ where: { id: revised.id } });
    assert.equal(historical.lifecycle, "SUPERSEDED"); assert.equal(historical.questionText, "Original question"); assert.equal(historical.correctOptionKey, "A");
    assert.equal(current.lifecycle, "PUBLISHED"); assert.equal(current.historicalAnswerKey, "A"); assert.equal(current.currentRuleAnswerKey, "B");
    await assert.rejects(() => db.questionVersion.update({ where: { id: first.id }, data: { questionText: "tampered" } }));
    const secondPreview = await fetch(`${root}/question-bank/public/papers/${paper.id}/preview`).then((r) => r.json()) as { questions: Array<Record<string, unknown>> };
    assert.equal(secondPreview.questions[0].questionVersionId, revised.id);
    assert.equal((await post(`${q}/withdraw`, reviewerAuth, { reason: "Source authorization withdrawn" })).status, 201);
    const withdrawn = await fetch(`${root}/question-bank/public/papers/${paper.id}/preview`).then((r) => r.json()) as { questions: unknown[] };
    assert.equal(withdrawn.questions.length, 0);
    assert.equal((await db.questionVersion.findUniqueOrThrow({ where: { id: first.id } })).lifecycle, "SUPERSEDED");
  } finally {
    if (app) { (app.getHttpServer() as unknown as { closeAllConnections(): void }).closeAllConnections(); await app.close(); }
    process.env.DATABASE_URL = originalUrl;
    if (priorKey === undefined) delete process.env.ADMIN_MFA_ENCRYPTION_KEY; else process.env.ADMIN_MFA_ENCRYPTION_KEY = priorKey;
    if (!/^stage4_[a-f0-9]{12}$/.test(schema)) throw new Error("Unsafe test schema name");
    await setup.query(`DROP SCHEMA "${schema}" CASCADE`); await setup.end();
  }
});

async function actor(db: PrismaService, label: string, role: "ADMIN" | "CUSTOMER") { return db.user.create({ data: { name: `Stage4 ${label}`, email: `stage4-${label}-${randomUUID()}@example.test`, passwordHash: await argon2.hash("disposable integration password"), role, emailVerifiedAt: new Date() } }); }
async function session(db: PrismaService, userId: string, admin: boolean) { const token = randomBytes(32).toString("base64url"); const csrf = randomBytes(32).toString("base64url"); await db.session.create({ data: { userId, tokenHash: hashSecret(token), csrfTokenHash: hashSecret(csrf), expiresAt: new Date(Date.now() + 120_000), mfaVerifiedAt: admin ? new Date() : null } }); return { session: token, csrf }; }
async function source(db: PrismaService, userId: string, label: string) { const bytes = Buffer.from(`synthetic ${label}`); return db.sourceDocument.create({ data: { originalFileName: `${label}.pdf`, mimeType: "application/pdf", sha256: createHash("sha256").update(bytes).digest("hex"), storageReference: `${randomUUID()}.pdf`, pageCount: 1, provenance: "Synthetic source", sourceOwner: "Test fixture", reproductionPermissionStatus: "CONFIRMED", permissionEvidenceRef: "synthetic-fixture", uploadedById: userId } }); }
function headers(auth: { session: string; csrf: string }) { return { Origin: configuredWebOrigin(), Cookie: `${sessionCookieName()}=${auth.session}; ${csrfCookieName()}=${auth.csrf}`, "X-CSRF-Token": auth.csrf, "Content-Type": "application/json" }; }
