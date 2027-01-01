import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { test } from "node:test";
import * as argon2 from "argon2";
import { Role } from "../generated/prisma/client";
import { createApplication } from "../application";
import { configuredWebOrigin, csrfCookieName, hashSecret, sessionCookieName } from "../auth/auth-cookies";
import { PrismaService } from "../prisma/prisma.service";

test("question bank APIs validate bilingual drafts, protect access, reject duplicates and archive safely", async () => {
  if (!new URL(process.env.DATABASE_URL ?? "postgresql://invalid/").searchParams.get("schema")?.startsWith("dep_test_")) throw new Error("This integration test requires a disposable dep_test schema");
  const previousKey = process.env.ADMIN_MFA_ENCRYPTION_KEY;
  process.env.ADMIN_MFA_ENCRYPTION_KEY = randomBytes(32).toString("base64");
  const app = await createApplication();
  const userIds: string[] = [];
  try {
    await app.listen(0, "127.0.0.1");
    const prisma = app.get(PrismaService);
    async function auth(role: Role, mfaVerified: boolean) {
      const user = await prisma.user.create({ data: { name: "CMS Integration", email: `cms-${randomUUID()}@example.test`, passwordHash: await argon2.hash("integration password"), role, emailVerifiedAt: new Date() }, select: { id: true } });
      userIds.push(user.id);
      const sessionToken = randomBytes(32).toString("base64url");
      const csrfToken = randomBytes(32).toString("base64url");
      await prisma.session.create({ data: { userId: user.id, tokenHash: hashSecret(sessionToken), csrfTokenHash: hashSecret(csrfToken), expiresAt: new Date(Date.now() + 60_000), mfaVerifiedAt: mfaVerified ? new Date() : null } });
      return { cookie: `${sessionCookieName()}=${sessionToken}; ${csrfCookieName()}=${csrfToken}`, csrfToken };
    }
    const admin = await auth(Role.ADMIN, true);
    const customer = await auth(Role.CUSTOMER, false);
    const base = `http://127.0.0.1:${(app.getHttpServer().address() as { port: number }).port}/admin/question-bank`;
    const headers = (credentials?: typeof admin) => ({ Origin: configuredWebOrigin(), ...(credentials ? { Cookie: credentials.cookie, "X-CSRF-Token": credentials.csrfToken } : {}) });
    const post = (path: string, body: unknown, credentials = admin) => fetch(`${base}${path}`, { method: "POST", headers: { ...headers(credentials), "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const patch = (path: string, body: unknown, credentials = admin) => fetch(`${base}${path}`, { method: "PATCH", headers: { ...headers(credentials), "Content-Type": "application/json" }, body: JSON.stringify(body) });

    assert.equal((await fetch(`${base}/categories`)).status, 401);
    assert.equal((await fetch(`${base}/categories`, { headers: headers(customer) })).status, 403);
    const categoriesResponse = await fetch(`${base}/categories`, { headers: headers(admin) });
    assert.equal(categoriesResponse.status, 200);
    const categories = await categoriesResponse.json() as { items: Array<{ id: string; code: string }> };
    const category = categories.items.find((item) => item.code === "KSR_HIGHER");
    assert.ok(category);
    assert.ok(["KSR_HIGHER", "KSR_LOWER", "KFC", "KTC", "MOP", "ACCOUNTS_AUDIT"].every((code) => categories.items.some((item) => item.code === code)));

    const examPayload = { categoryId: category.id, code: `EX-${randomUUID().slice(0, 8)}`, name: "KSR Higher Examination" };
    const examResponse = await post("/exams", examPayload);
    assert.equal(examResponse.status, 201);
    const exam = await examResponse.json() as { id: string };
    assert.equal((await post("/exams", examPayload)).status, 409);
    const subjectPayload = { code: "GENERAL", name: "General Knowledge" };
    const subjectResponse = await post(`/exams/${exam.id}/subjects`, subjectPayload);
    assert.equal(subjectResponse.status, 201);
    const subject = await subjectResponse.json() as { id: string };
    assert.equal((await post(`/exams/${exam.id}/subjects`, subjectPayload)).status, 409);
    const topicResponse = await post(`/subjects/${subject.id}/topics`, { code: "CONSTITUTION", name: "Constitution" });
    assert.equal(topicResponse.status, 201);
    const topic = await topicResponse.json() as { id: string };
    const paperResponse = await post(`/subjects/${subject.id}/papers`, { paperYear: 2025, session: "Main", paperCode: "PAPER-1", bookletCode: "A", additionalBookletCodes: ["B"], scoringPolicy: { correctMarks: 1, incorrectMarks: -0.25, unansweredMarks: 0 } });
    assert.equal(paperResponse.status, 201);
    const paper = await paperResponse.json() as { id: string; booklets: Array<{ id: string; code: string }> };
    assert.deepEqual(paper.booklets.map(({ code }) => code).sort(), ["A", "B"]);

    const draftBody = { originalQuestionNumber: "01", questionText: "മലയാളം ചോദ്യവും English text-ഉം?", explanation: "ശരിയായ വിശദീകരണം", correctOptionKey: "C", topicIds: [topic.id], bookletMappings: paper.booklets.map((booklet) => ({ paperBookletId: booklet.id, optionOrder: ["A", "B", "C", "D"], officialCorrectOptionKey: "C" })), options: [
      { key: "A", originalOrder: 1, text: "ഒന്ന്" }, { key: "B", originalOrder: 2, text: "രണ്ട്" }, { key: "C", originalOrder: 3, text: "Three" }, { key: "D", originalOrder: 4, text: "നാല്" },
    ] };
    const draftResponse = await post(`/papers/${paper.id}/questions`, draftBody);
    assert.equal(draftResponse.status, 201);
    const draft = await draftResponse.json() as { id: string; lifecycle: string; versions: Array<{ id: string; questionText: string; correctOptionKey: string; options: Array<{ originalOrder: number; optionText: string }> }> };
    assert.equal(draft.lifecycle, "DRAFT");
    assert.equal(draft.versions[0].questionText, draftBody.questionText);
    assert.equal(draft.versions[0].correctOptionKey, "C");
    assert.deepEqual(draft.versions[0].options.map(({ originalOrder }) => originalOrder), [1, 2, 3, 4]);
    assert.equal((await post(`/papers/${paper.id}/questions`, draftBody)).status, 409);
    assert.equal((await post(`/papers/${paper.id}/questions`, { ...draftBody, originalQuestionNumber: "02", options: draftBody.options.slice(0, 3) })).status, 400);
    assert.equal((await post(`/papers/${paper.id}/questions`, { ...draftBody, originalQuestionNumber: "03", correctOptionKey: undefined, unresolvedReason: "Official answer not confirmed" })).status, 201);

    const listResponse = await fetch(`${base}/questions?paperId=${paper.id}&lifecycle=DRAFT&page=1&pageSize=10`, { headers: headers(admin) });
    assert.equal(listResponse.status, 200);
    const list = await listResponse.json() as { items: unknown[]; total: number; page: number };
    assert.equal(list.total, 2);
    assert.equal(list.page, 1);
    const revisedText = "Corrected source text in Malayalam";
    const revisionResponse = await patch(`/questions/${draft.id}/draft`, { questionTextMl: revisedText, revisionReason: "Transcription correction", revisionEvidence: "Synthetic integration source page 1" });
    assert.equal(revisionResponse.status, 200);
    const revisions = await prisma.questionVersion.findMany({ where: { questionId: draft.id }, orderBy: { version: "asc" }, include: { options: true, bookletMappings: true } });
    assert.equal(revisions.length, 2);
    assert.equal(revisions[0].lifecycle, "SUPERSEDED");
    assert.equal(revisions[0].questionTextMl, null);
    assert.equal(revisions[1].lifecycle, "DRAFT");
    assert.equal(revisions[1].questionTextMl, revisedText);
    assert.equal(revisions[1].correctionOfVersionId, revisions[0].id);
    assert.equal(revisions[1].options.length, 4);
    assert.equal(revisions[0].bookletMappings.length, 2);
    assert.equal(revisions[1].bookletMappings.length, 2);
    assert.deepEqual(revisions[1].bookletMappings.map((mapping) => mapping.officialCorrectOptionKey).sort(), ["C", "C"]);
    assert.equal(await prisma.question.count({ where: { id: draft.id } }), 1);
    assert.equal((await patch(`/questions/${draft.id}/draft`, { questionTextMl: "unauthorized" }, customer)).status, 403);
    assert.equal((await fetch(`${base}/questions`)).status, 401);
    assert.equal((await fetch(`${new URL(base).origin}/questions`)).status, 404);
    await assert.rejects(prisma.$transaction(async (tx) => {
      await tx.questionVersion.update({ where: { id: draft.versions[0].id }, data: { lifecycle: "PUBLISHED" } });
      await tx.questionVersion.update({ where: { id: draft.versions[0].id }, data: { questionText: "Mutation after publish" } });
    }), /Published question versions are immutable/);

    assert.equal((await post(`/topics/${topic.id}/archive`, {})).status, 201);
    const activeTopics = await fetch(`${base}/subjects/${subject.id}/topics`, { headers: headers(admin) }).then((response) => response.json()) as { total: number };
    const archivedTopics = await fetch(`${base}/subjects/${subject.id}/topics?includeArchived=true`, { headers: headers(admin) }).then((response) => response.json()) as { total: number };
    assert.equal(activeTopics.total, 0);
    assert.equal(archivedTopics.total, 1);
    assert.equal(await prisma.adminAuditLog.count({ where: { actorUserId: userIds[0], targetType: "question", action: "question_bank.question.draft_created" } }), 2);
    assert.equal(await prisma.adminAuditLog.count({ where: { actorUserId: userIds[0], targetType: "topic", action: "question_bank.topic.archived" } }), 1);
    assert.equal((await fetch(`${base}/papers/${paper.id}`, { method: "DELETE", headers: headers(admin) })).status, 404);
  } finally {
    await app.close();
    if (previousKey === undefined) delete process.env.ADMIN_MFA_ENCRYPTION_KEY;
    else process.env.ADMIN_MFA_ENCRYPTION_KEY = previousKey;
  }
});
