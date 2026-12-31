import assert from "node:assert/strict";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { test } from "node:test";
import { Client } from "pg";
import { createApplication } from "../application";
import { configuredWebOrigin, csrfCookieName, hashSecret, sessionCookieName } from "../auth/auth-cookies";
import { PrismaService } from "../prisma/prisma.service";
import { SubscriptionService } from "../subscriptions/subscription.service";
import { RazorpayApi } from "../subscriptions/razorpay.api";
import { BillingNotificationService } from "../subscriptions/billing-notification.service";
import { ForbiddenException } from "@nestjs/common";

test("customer examination workspaces, practice, mock security, scoring and ownership", { timeout: 300_000 }, async () => {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) throw new Error("DATABASE_URL is required");
  const schema = `stage5_${randomBytes(6).toString("hex")}`;
  const setup = new Client({ connectionString: databaseUrl }); await setup.connect(); await setup.query(`CREATE SCHEMA "${schema}"`); await setup.end();
  const url = new URL(databaseUrl); url.searchParams.set("schema", schema); url.searchParams.set("options", `-csearch_path=${schema}`);
  const originalUrl = process.env.DATABASE_URL; process.env.DATABASE_URL = url.toString();
  const originalKey = process.env.ADMIN_MFA_ENCRYPTION_KEY; process.env.ADMIN_MFA_ENCRYPTION_KEY = randomBytes(32).toString("base64");
  let app: Awaited<ReturnType<typeof createApplication>> | undefined;
  try {
    const migration = spawnSync(process.execPath, [join(process.cwd(), "node_modules", "prisma", "build", "index.js"), "migrate", "deploy"], { cwd: process.cwd(), env: process.env, encoding: "utf8", timeout: 90_000 });
    assert.equal(migration.status, 0, migration.stderr || migration.stdout);
    app = await createApplication(); app.useLogger(false); await app.listen(0, "127.0.0.1");
    const db = app.get(PrismaService);
    const admin = await actor(db, "author", "ADMIN"); const reviewer = await actor(db, "reviewer", "ADMIN"); const superAdmin = await actor(db, "super", "SUPER_ADMIN"); const customer = await actor(db, "customer", "CUSTOMER"); const other = await actor(db, "other", "CUSTOMER");
    const auth = await session(db, customer.id); const otherAuth = await session(db, other.id); const adminAuth = await session(db, admin.id, true); const reviewerAuth = await session(db, reviewer.id, true); const superAuth = await session(db, superAdmin.id, true);
    const category = await db.examCategory.findUniqueOrThrow({ where: { code: "KSR_HIGHER" } });
    const exam = await db.exam.create({ data: { categoryId: category.id, code: `STAGE5-${randomUUID().slice(0, 7)}`, name: "Synthetic customer exam", createdById: admin.id } });
    const subject = await db.subject.create({ data: { examId: exam.id, code: "GEN", name: "General", createdById: admin.id } });
    const topic = await db.topic.create({ data: { subjectId: subject.id, code: "TOPIC-1", name: "Synthetic Topic", createdById: admin.id } });
    const source = await sourceDocument(db, admin.id, "question"); const answerSource = await sourceDocument(db, admin.id, "answer");
    const paper = await db.examinationPaper.create({ data: { subjectId: subject.id, paperYear: 2025, session: "Main", paperCode: "P1", answerKeyType: "FINAL", sourceDocumentId: source.id, answerKeyDocumentId: answerSource.id, officialAnswerKeyRef: "Synthetic official key", createdById: admin.id, scoringPolicy: { create: { correctMarks: 1, incorrectMarks: -0.25, unansweredMarks: 0 } }, booklets: { create: { code: "A" } } } });
    const booklet = await db.paperBooklet.findUniqueOrThrow({ where: { paperId_code: { paperId: paper.id, code: "A" } } });
    const questionIds: string[] = [];
    for (let index = 0; index < 3; index++) {
      const question = await db.question.create({ data: { paperId: paper.id, originalQuestionNumber: String(index + 1), createdById: admin.id, versions: { create: { version: 1, questionText: `Question ${index + 1}`, questionTextMl: `\u0d1a\u0d4b\u0d26\u0d4d\u0d2f\u0d02 ${index + 1}`, explanation: "Explanation", explanationMl: "\u0d35\u0d3f\u0d36\u0d26\u0d40\u0d15\u0d30\u0d23\u0d02", originalLanguage: "ML", sourceDocumentId: source.id, sourcePage: 1, officialAnswerKeyPage: 1, officialAnswerKeyRef: "Synthetic official key", correctOptionKey: "A", options: { create: ["A", "B", "C", "D"].map((key, position) => ({ optionKey: key, originalOrder: position + 1, optionText: `Option ${key}`, optionTextMl: `\u0d09\u0d24\u0d4d\u0d24\u0d30\u0d02 ${key}` })) } } } } }); questionIds.push(question.id);
      const version = await db.questionVersion.findFirstOrThrow({ where: { questionId: question.id } });
      await db.questionTopic.create({ data: { questionId: question.id, topicId: topic.id } });
      await db.bookletQuestionMapping.create({ data: { paperBookletId: booklet.id, questionVersionId: version.id, originalQuestionNumber: String(index + 1), optionOrder: ["D", "C", "B", "A"], officialCorrectOptionKey: "A", answerKeyPage: 1 } });
    }
    const root = `http://127.0.0.1:${(app.getHttpServer().address() as { port: number }).port}`;
    const headers = (value = auth) => ({ Origin: configuredWebOrigin(), Cookie: `${sessionCookieName()}=${value.token}; ${csrfCookieName()}=${value.csrf}`, "X-CSRF-Token": value.csrf, "Content-Type": "application/json" });
    const post = (path: string, body?: unknown, value = auth) => fetch(`${root}${path}`, { method: "POST", headers: headers(value), body: body === undefined ? undefined : JSON.stringify(body) });
    const put = (path: string, body: unknown) => fetch(`${root}${path}`, { method: "PUT", headers: headers(), body: JSON.stringify(body) });
    for (const questionId of questionIds) {
      const path = `/admin/question-bank/questions/${questionId}`;
      assert.equal((await post(`${path}/validate`, undefined, adminAuth)).status, 201);
      assert.equal((await post(`${path}/submit-review`, undefined, adminAuth)).status, 201);
      assert.equal((await post(`${path}/approve`, {}, reviewerAuth)).status, 201);
      assert.equal((await post(`${path}/publish`, { accessTier: "FREE_SAMPLE" }, adminAuth)).status, 201);
    }
    assert.equal((await fetch(`${root}/examinations/catalog`)).status, 401);
    const publicCatalogResponse = await fetch(`${root}/public/examinations/catalog`); assert.equal(publicCatalogResponse.status, 200);
    const publicCatalog = await publicCatalogResponse.json() as Array<{ code: string; exams: Array<{ id: string; subjects: Array<{ papers: Array<{ id: string }> }> }> }>;
    assert.ok(publicCatalog.some(group => group.exams.some(item => item.id === exam.id)), "the public catalog uses configured examination records");
    assert.equal(/correctOptionKey|questionText|passwordHash/.test(JSON.stringify(publicCatalog)), false, "public catalog does not contain answers or question content");
    const catalog = await fetch(`${root}/examinations/catalog`, { headers: headers() }).then(r => r.json()) as Array<{ code: string }>;
    assert.ok(catalog.some(c => c.code === "KSR"), "KSR Higher is exposed under the KSR workspace");
    const workspace = await fetch(`${root}/examinations/${exam.id}/workspace`, { headers: headers() }).then(r => r.json()) as { stats: { availablePapers: number; availableQuestions: number } };
    assert.equal(workspace.stats.availablePapers, 1); assert.equal(workspace.stats.availableQuestions, 3);
    const saved = await post("/revision/bookmarks", { questionId: questionIds[1] }); assert.equal(saved.status, 201);
    const bookmark = await saved.json() as { id: string };
    assert.equal((await post("/revision/bookmarks", { questionId: questionIds[1] })).status, 409, "duplicate bookmark is rejected");
    assert.equal((await fetch(`${root}/revision/bookmarks`, { headers: headers(otherAuth) }).then(r => r.json() as Promise<{ total: number }>)).total, 0, "bookmarks are private to their owner");
    assert.equal((await fetch(`${root}/revision/bookmarks/${bookmark.id}`, { method: "DELETE", headers: headers(otherAuth) })).status, 404);
    const bookmarkPracticeResponse = await post(`/examinations/${exam.id}/bookmarks/practice`, { questionCount: 1 }); assert.equal(bookmarkPracticeResponse.status, 201);
    const bookmarkPractice = await bookmarkPracticeResponse.json() as { id: string; questions: Array<{ questionId: string }> };
    assert.equal(bookmarkPractice.questions[0].questionId, questionIds[1]);
    await post(`/examination-attempts/${bookmarkPractice.id}/submit`);
    const topicPerformance = await fetch(`${root}/examinations/${exam.id}/topics/performance`, { headers: headers() }).then(r => r.json()) as Array<{ topicId: string; eligibleQuestions: number }>;
    assert.equal(topicPerformance[0].topicId, topic.id); assert.equal(topicPerformance[0].eligibleQuestions, 3);
    const papers = await fetch(`${root}/examinations/${exam.id}/papers?year=2025&paperCode=P1`, { headers: headers() }).then(r => r.json()) as Array<{ id: string; questionCount: number; sourceAttribution?: { owner: string; questionPaperUrl?: string } }>;
    assert.equal(papers[0].id, paper.id); assert.equal(papers[0].questionCount, 3);
    assert.deepEqual(papers[0].sourceAttribution, { owner: "Fixture owner" });
    assert.equal("officialAnswerKeyRef" in papers[0], false);
    assert.equal("answerKeyDocumentId" in papers[0], false);
    assert.equal("sourceDocumentId" in papers[0], false);
    const practiceResponse = await post(`/examinations/${exam.id}/practice`, { paperId: paper.id, bookletCode: "A", questionCount: 3, language: "ML" });
    assert.equal(practiceResponse.status, 201);
    const practice = await practiceResponse.json() as { id: string; questions: Array<{ id: string; questionText: string; selectedOptionKey: string | null; options: Array<{ key: string }> }> };
    assert.equal(practice.questions[0].questionText, "\u0d1a\u0d4b\u0d26\u0d4d\u0d2f\u0d02 1");
    assert.deepEqual(practice.questions[0].options.map(option => option.key), ["D", "C", "B", "A"]);
    assert.equal((await fetch(`${root}/examination-attempts/${practice.id}`, { headers: headers(otherAuth) })).status, 404);
    const ownPaper = (await fetch(`${root}/examinations/${exam.id}/papers`, { headers: headers() }).then(r => r.json())).find((item: { id: string }) => item.id === paper.id);
    const otherPaper = (await fetch(`${root}/examinations/${exam.id}/papers`, { headers: headers(otherAuth) }).then(r => r.json())).find((item: { id: string }) => item.id === paper.id);
    assert.equal(ownPaper.resumableAttemptId, practice.id);
    assert.equal(otherPaper.resumableAttemptId, null);
    assert.ok(ownPaper.mockDurationMinutes > 0);
    const answer = await put(`/examination-attempts/${practice.id}/questions/${practice.questions[0].id}/answer`, { optionKey: "A" });
    assert.equal(answer.status, 200);
    assert.equal((await put(`/examination-attempts/${practice.id}/questions/${practice.questions[0].id}/answer`, { optionKey: "B" })).status, 400, "practice feedback locks the scored answer");
    const language = await fetch(`${root}/examination-attempts/${practice.id}/language`, { method: "PATCH", headers: headers(), body: JSON.stringify({ language: "EN" }) }).then(r => r.json()) as { questions: Array<{ selectedOptionKey: string | null }> };
    assert.equal(language.questions[0].selectedOptionKey, "A", "language switching preserves answers");
    await put(`/examination-attempts/${practice.id}/questions/${practice.questions[1].id}/answer`, { optionKey: "B" });
    await db.question.update({ where: { id: questionIds[2] }, data: { sourceDisposition: "DELETED" } });
    const resultResponses = await Promise.all([post(`/examination-attempts/${practice.id}/submit`), post(`/examination-attempts/${practice.id}/submit`)]);
    assert.deepEqual(resultResponses.map(r => r.status), [201, 201]);
    const result = await fetch(`${root}/examination-attempts/${practice.id}/result`, { headers: headers() }).then(r => r.json()) as { paper: { sourceAttribution: { owner: string; questionPaperUrl: string; finalKeyUrl: string } }; result: { totalScore: string; maximumScore: string; correctCount: number; incorrectCount: number; deletedCount: number } };
    assert.equal(Number(result.result.totalScore), 0.75); assert.equal(Number(result.result.maximumScore), 2); assert.equal(result.result.correctCount, 1); assert.equal(result.result.incorrectCount, 1); assert.equal(result.result.deletedCount, 1);
    assert.deepEqual(result.paper.sourceAttribution, { owner: "Fixture owner", questionPaperUrl: "https://example.test/question.pdf", finalKeyUrl: "https://example.test/answer.pdf" });
    const completedPaper = (await fetch(`${root}/examinations/${exam.id}/papers`, { headers: headers() }).then(r => r.json())).find((item: { id: string }) => item.id === paper.id);
    assert.equal(completedPaper.latestResultId, practice.id);
    assert.equal(completedPaper.resumableAttemptId, null);
    const mistakeList = await fetch(`${root}/revision/mistakes?examId=${exam.id}`, { headers: headers() }).then(r => r.json()) as { items: Array<{ questionId: string; status: string }> };
    assert.ok(mistakeList.items.some(row => row.questionId === questionIds[1] && row.status === "UNRESOLVED"), "incorrect answers create unresolved mistakes");
    const retryResponse = await post(`/examinations/${exam.id}/mistakes/practice`, { questionCount: 1 }); assert.equal(retryResponse.status, 201);
    const retry = await retryResponse.json() as { id: string; questions: Array<{ id: string; questionId: string }> };
    assert.equal(retry.questions[0].questionId, questionIds[1]);
    await put(`/examination-attempts/${retry.id}/questions/${retry.questions[0].id}/answer`, { optionKey: "A" });
    await post(`/examination-attempts/${retry.id}/submit`);
    const resolved = await fetch(`${root}/revision/mistakes?examId=${exam.id}`, { headers: headers() }).then(r => r.json()) as { items: Array<{ questionId: string; status: string }> };
    assert.ok(resolved.items.some(row => row.questionId === questionIds[1] && row.status === "RESOLVED"), "correct retry resolves a mistake");
    const mock = await post(`/examinations/${exam.id}/mock-exams`, { paperId: paper.id, questionCount: 2 });
    assert.equal(mock.status, 201);
    const mockAttempt = await mock.json() as { id: string; questions: Array<{ id: string; correctOptionKey?: string }> };
    assert.equal(JSON.stringify(mockAttempt).includes("correctOptionKey"), false);
    const concurrentAnswers = await Promise.all([put(`/examination-attempts/${mockAttempt.id}/questions/${mockAttempt.questions[0].id}/answer`, { optionKey: "A" }), put(`/examination-attempts/${mockAttempt.id}/questions/${mockAttempt.questions[0].id}/answer`, { optionKey: "A" })]);
    assert.deepEqual(concurrentAnswers.map(r => r.status), [200, 200]);
    const resumed = await fetch(`${root}/examination-attempts/${mockAttempt.id}`, { headers: headers() }).then(r => r.json()) as { paper: { sourceAttribution: { owner: string; questionPaperUrl?: string; finalKeyUrl?: string } }; questions: Array<{ selectedOptionKey: string | null; correctOptionKey?: string }> };
    assert.equal(resumed.questions[0].selectedOptionKey, "A"); assert.equal(resumed.questions.some(q => "correctOptionKey" in q), false);
    assert.deepEqual(resumed.paper.sourceAttribution, { owner: "Fixture owner" }, "active mock responses do not expose source links that may contain answer keys");
    await db.examAttempt.update({ where: { id: mockAttempt.id }, data: { deadlineAt: new Date(Date.now() - 1000) } });
    const expired = await fetch(`${root}/examination-attempts/${mockAttempt.id}`, { headers: headers() }).then(r => r.json()) as { status: string; result: unknown };
    assert.equal(expired.status, "EXPIRED"); assert.ok(expired.result);
    assert.equal((await put(`/examination-attempts/${mockAttempt.id}/questions/${mockAttempt.questions[1].id}/answer`, { optionKey: "B" })).status, 400);
    const history = await fetch(`${root}/examination-attempts`, { headers: headers() }).then(r => r.json()) as { total: number };
    assert.equal(history.total, 4, "history includes the original, bookmark revision, mistake revision and mock attempts");
    const premiumPaper = await db.examinationPaper.create({ data: { subjectId: subject.id, paperYear: 2024, session: "Main", paperCode: "PREMIUM", answerKeyType: "FINAL", sourceDocumentId: source.id, answerKeyDocumentId: answerSource.id, officialAnswerKeyRef: "Synthetic official key", createdById: admin.id, scoringPolicy: { create: { correctMarks: 1, incorrectMarks: 0, unansweredMarks: 0 } }, questions: { create: { originalQuestionNumber: "1", createdById: admin.id, versions: { create: { version: 1, questionText: "Restricted premium question", questionTextMl: "Premium ML", originalLanguage: "EN", sourceDocumentId: source.id, sourcePage: 1, officialAnswerKeyPage: 1, officialAnswerKeyRef: "Synthetic official key", correctOptionKey: "A", options: { create: ["A", "B", "C", "D"].map((key, position) => ({ optionKey: key, originalOrder: position + 1, optionText: key, optionTextMl: key })) } } } } } } });
    const premiumQuestion = await db.question.findFirstOrThrow({ where: { paperId: premiumPaper.id } });
    await post(`/admin/question-bank/questions/${premiumQuestion.id}/validate`, undefined, adminAuth); await post(`/admin/question-bank/questions/${premiumQuestion.id}/submit-review`, undefined, adminAuth); await post(`/admin/question-bank/questions/${premiumQuestion.id}/approve`, {}, reviewerAuth); await post(`/admin/question-bank/questions/${premiumQuestion.id}/publish`, { accessTier: "PREMIUM" }, adminAuth);
    assert.equal((await post(`/examinations/${exam.id}/practice`, { paperId: premiumPaper.id })).status, 403);
    assert.equal((await post("/subscriptions/trial", { packageId: "10000000-0000-4000-8000-000000000001" }, otherAuth)).status, 403, "verified email without verified mobile cannot start a trial");
    const trialPackage = await db.subscriptionPackage.create({ data: { code: `TEST-${randomUUID().slice(0, 8)}`, name: "Synthetic trial package", categories: { create: { categoryId: category.id } }, plans: { create: { version: 1, regularPricePaise: 12900, offerPricePaise: 9900, accessDurationDays: 60, trialDurationHours: 24, trialEnabled: true, promoStartsAt: new Date(Date.now() + 24 * 60 * 60_000), categories: { create: { categoryId: category.id } }, billingMethods: { create: [{ mode: "ONE_TIME" }, { mode: "AUTO_RENEW" }] } } } }, include: { plans: true } });
    const publicPlansResponse = await fetch(`${root}/public/subscriptions/plans`); assert.equal(publicPlansResponse.status, 200);
    const publicPlans = await publicPlansResponse.json() as Array<{ package: { id: string }; regularPricePaise: number; offerPricePaise: number; accessDurationDays: number }>;
    const publicPlan = publicPlans.find(item => item.package.id === trialPackage.id); assert.ok(publicPlan); assert.equal(publicPlan?.regularPricePaise, 12900); assert.equal(publicPlan?.offerPricePaise, 12900, "inactive promotion is not shown as a current offer"); assert.equal(publicPlan?.accessDurationDays, 60);
    await db.verifiedMobileIdentity.create({ data: { userId: customer.id, phoneHash: randomBytes(32).toString("hex") } });
    const trialResponse = await post("/subscriptions/trial", { packageId: trialPackage.id });
    assert.equal(trialResponse.status, 201);
    const trial = await trialResponse.json() as { expiresAt: string; entitlementsCreated: number };
    assert.equal(trial.entitlementsCreated, 1);
    assert.ok(new Date(trial.expiresAt).getTime() - Date.now() <= 24 * 60 * 60_000 && new Date(trial.expiresAt).getTime() - Date.now() > 23 * 60 * 60_000);
    assert.equal((await post("/subscriptions/trial", { packageId: trialPackage.id })).status, 409, "one trial per customer is enforced by a unique database row");
    const premiumPractice = await post(`/examinations/${exam.id}/practice`, { paperId: premiumPaper.id });
    assert.equal(premiumPractice.status, 201, "a verified trial grants the package category entitlement");
    await post(`/examination-attempts/${(await premiumPractice.json() as { id: string }).id}/submit`);
    assert.equal((await post("/subscriptions/purchase-intents", { planId: trialPackage.plans[0].id, billingMode: "AUTO_RENEW" })).status, 400, "gateway is fail-closed without test credentials");
    const adminBillingToggle = await post("/admin/subscriptions/billing-methods", { mode: "ONE_TIME", isEnabled: true }, adminAuth);
    assert.equal(adminBillingToggle.status, 400, "admin cannot enable payments without TEST credentials");
    const recurringIntent = await post("/subscriptions/purchase-intents", { planId: trialPackage.plans[0].id, billingMode: "AUTO_RENEW", autoRenewConsent: true, termsVersion: "test-v1" });
    assert.equal(recurringIntent.status, 400, "AUTO_RENEW remains disabled without verified Razorpay TEST credentials");
    assert.equal(await db.billingConsent.count({ where: { subscription: { customerId: customer.id }, termsVersion: "test-v1" } }), 0);
    const paidIntent = await post("/subscriptions/purchase-intents", { planId: trialPackage.plans[0].id, billingMode: "ONE_TIME" });
    assert.equal(paidIntent.status, 400, "ONE_TIME remains disabled without verified Razorpay TEST credentials");
    assert.equal(await db.customerEntitlement.count({ where: { customerId: customer.id, source: "SUBSCRIPTION" } }), 0);

    const planBody = { categoryIds: [category.id], examIds: [exam.id], regularPricePaise: 24900, offerPricePaise: 19900, accessDurationDays: 60, trialDurationHours: 24, trialEnabled: true, billingMethods: ["ONE_TIME"], promoStartsAt: null, promoEndsAt: null };
    const createPackage = await post("/admin/subscription-packages", { ...planBody, code: `RACE_${randomUUID().slice(0, 8).toUpperCase()}`, name: "Version race fixture" }, adminAuth); assert.equal(createPackage.status, 201, await createPackage.clone().text());
    const createdPackage = await createPackage.json() as { package: { id: string } };
    const revisions = await Promise.all([post(`/admin/subscription-packages/${createdPackage.package.id}/plan-versions`, planBody, adminAuth), post(`/admin/subscription-packages/${createdPackage.package.id}/plan-versions`, planBody, adminAuth)]);
    assert.deepEqual(revisions.map(response => response.status).sort(), [201, 409], "concurrent revisions have one winner");
    assert.equal(await db.subscriptionPlan.count({ where: { packageId: createdPackage.package.id, isCurrent: true } }), 1, "only one plan version remains current");
    const override = await post("/admin/subscriptions/entitlements/overrides", { customerId: customer.id, categoryId: category.id, durationDays: 2, reason: "Integration test override" }, superAuth); assert.equal(override.status, 201);
    assert.equal(await db.adminAuditLog.count({ where: { actorUserId: superAdmin.id, action: "subscription.entitlement.override.created" } }), 1, "super-admin override writes an audit record");
    const paidSub = await db.customerSubscription.create({ data: { customerId: customer.id, planId: trialPackage.plans[0].id, billingMode: "ONE_TIME", status: "ACTIVE", amountPaise: 9900, paymentTransactions: { create: { mode: "ONE_TIME", status: "SUCCEEDED", amountPaise: 9900, gateway: "razorpay", gatewayPaymentId: `pay_stage7c_${randomUUID().replaceAll("-", "")}`, gatewayRef: `ref_stage7c_${randomUUID().replaceAll("-", "")}`, paymentMethod: "upi", capturedAt: new Date(), verifiedAt: new Date() } } }, include: { paymentTransactions: true } });
    const payment = paidSub.paymentTransactions[0];
    const ownPayments = await fetch(`${root}/subscriptions/transactions?page=1&pageSize=10`, { headers: headers(auth) }); assert.equal(ownPayments.status, 200); assert.ok((await ownPayments.json() as { items: Array<{ id: string }> }).items.some(item => item.id === payment.id));
    const otherPayments = await fetch(`${root}/subscriptions/transactions?page=1&pageSize=10`, { headers: headers(otherAuth) }); assert.equal(otherPayments.status, 200); assert.ok(!(await otherPayments.json() as { items: Array<{ id: string }> }).items.some(item => item.id === payment.id));
    assert.equal((await fetch(`${root}/admin/subscriptions/payments`, { headers: headers(auth) })).status, 403, "customers cannot access administrator payment reports");
    const remoteRefunds: Array<{ id: string; payment_id: string; amount: number; currency: string; receipt: string; status: string }> = [];
    class RefundGateway extends RazorpayApi {
      async fetchPaymentRefunds(paymentId: string) { return { items: remoteRefunds.filter(row => row.payment_id === paymentId) }; }
      async fetchSettlementRecon() { return { items: [] }; }
      async createRefund(paymentId: string, amount: number, receipt: string) { const row = { id: `rfnd_${randomUUID().replaceAll("-", "")}`, payment_id: paymentId, amount, currency: "INR", receipt, status: "pending" }; remoteRefunds.push(row); return row; }
      async fetchRefund(id: string) { return remoteRefunds.find(row => row.id === id)!; }
      async fetchPayment(id: string) { const amountRefunded = remoteRefunds.filter(row => row.payment_id === id && row.status === "processed").reduce((sum, row) => sum + row.amount, 0); return { id, amount: id === payment.gatewayPaymentId ? 9900 : 10000, currency: "INR", status: id === payment.gatewayPaymentId && amountRefunded === 9900 ? "refunded" : "captured" }; }
    }
    const paymentService = new SubscriptionService(db, new RefundGateway());
    const firstRefund = await paymentService.requestRefund(payment.id, 6000, "Customer duplicate payment request", admin);
    const secondRefund = await paymentService.requestRefund(payment.id, 3900, "Remaining approved refund", admin);
    await assert.rejects(paymentService.requestRefund(payment.id, 1, "Must not exceed captured amount", admin), /remaining refundable balance/);
    await assert.rejects(paymentService.approveRefund(firstRefund.id, admin), ForbiddenException);
    assert.equal((await paymentService.approveRefund(firstRefund.id, reviewer)).status, "PROCESSING");
    assert.equal((await paymentService.approveRefund(secondRefund.id, reviewer)).status, "PROCESSING");
    for (const remote of remoteRefunds) remote.status = "processed";
    await paymentService.retryRefund(firstRefund.id, reviewer); await paymentService.retryRefund(secondRefund.id, reviewer);
    const fullyRefunded = await db.subscriptionPaymentTransaction.findUniqueOrThrow({ where: { id: payment.id } });
    assert.equal(fullyRefunded.amountRefundedPaise, 9900); assert.equal(fullyRefunded.status, "REFUNDED");
    const concurrentPayment = await db.subscriptionPaymentTransaction.create({ data: { subscriptionId: paidSub.id, mode: "ONE_TIME", status: "SUCCEEDED", amountPaise: 10000, gateway: "razorpay", gatewayPaymentId: `pay_concurrent_${randomUUID().replaceAll("-", "")}`, gatewayRef: `ref_concurrent_${randomUUID().replaceAll("-", "")}`, capturedAt: new Date(), verifiedAt: new Date() } });
    const concurrentRefunds = await Promise.allSettled([paymentService.requestRefund(concurrentPayment.id, 7000, "Concurrent refund A", admin), paymentService.requestRefund(concurrentPayment.id, 7000, "Concurrent refund B", admin)]);
    assert.equal(concurrentRefunds.filter(result => result.status === "fulfilled").length, 1, "concurrent requests cannot reserve more than the captured balance");
    assert.equal(await db.paymentRefund.count({ where: { paymentTransactionId: concurrentPayment.id } }), 1);
    const reconciliation = await paymentService.runReconciliation(new Date(Date.now() - 60_000).toISOString(), new Date(Date.now() + 60_000).toISOString(), superAdmin);
    assert.equal(reconciliation.localPaymentsChecked, 2); assert.equal(reconciliation.discrepancies, 0, "verified provider amount and full refund reconcile with local records");
    const sentSubjects: string[] = [];
    const noticeService = new BillingNotificationService(db, { sendBillingNotification: async (_email: string, subject: string) => { sentSubjects.push(subject); } } as any);
    await noticeService.enqueue(customer.id, "PAYMENT_SUCCEEDED", `integration:${payment.id}:success`, "Payment confirmed", "Synthetic integration notification.", paidSub.id, payment.id);
    await noticeService.enqueue(customer.id, "PAYMENT_SUCCEEDED", `integration:${payment.id}:success`, "Payment confirmed", "Synthetic integration notification.", paidSub.id, payment.id);
    await noticeService.processDue();
    assert.equal(sentSubjects.filter(subject => subject === "Payment confirmed").length, 1, "notification dedupe sends the same in-app notice once");
    assert.equal((await noticeService.markRead(other.id, (await db.billingNotification.findFirstOrThrow({ where: { dedupeKey: `integration:${payment.id}:success` } })).id)).count, 0, "customers cannot change another customer's notice");
    assert.equal((await noticeService.markRead(customer.id, (await db.billingNotification.findFirstOrThrow({ where: { dedupeKey: `integration:${payment.id}:success` } })).id)).count, 1);
    assert.equal((await fetch(`${root}/examination-attempts/${practice.id}`, { headers: headers(otherAuth) })).status, 404);
  } catch (error) {
    console.error("Examination integration assertion failed", error);
    throw error;
  } finally {
    if (app) {
      const db = app.get(PrismaService);
      await db.customerMistake.deleteMany({ where: { customer: { email: { contains: "stage5-" } } } }).catch(() => undefined);
      await db.customerBookmark.deleteMany({ where: { customer: { email: { contains: "stage5-" } } } }).catch(() => undefined);
      const attempts = await db.examAttempt.findMany({ where: { customer: { email: { contains: "stage5-" } } }, select: { id: true } }).catch(() => []);
      if (attempts.length) await db.attemptQuestion.deleteMany({ where: { attemptId: { in: attempts.map(a => a.id) } } });
      await db.examAttempt.deleteMany({ where: { customer: { email: { contains: "stage5-" } } } }).catch(() => undefined);
      await db.bookletQuestionMapping.deleteMany({ where: { questionVersion: { question: { createdBy: { email: { contains: "stage5-author-" } } } } } }).catch(() => undefined);
      await db.answerOption.deleteMany({ where: { questionVersion: { question: { createdBy: { email: { contains: "stage5-author-" } } } } } }).catch(() => undefined);
      await db.questionVersion.deleteMany({ where: { question: { createdBy: { email: { contains: "stage5-author-" } } } } }).catch(() => undefined);
      await db.question.deleteMany({ where: { createdBy: { email: { contains: "stage5-author-" } } } }).catch(() => undefined);
      await db.paperScoringPolicy.deleteMany({ where: { paper: { subject: { exam: { createdBy: { email: { contains: "stage5-author-" } } } } } } }).catch(() => undefined);
      await db.examinationPaper.deleteMany({ where: { subject: { exam: { createdBy: { email: { contains: "stage5-author-" } } } } } }).catch(() => undefined);
      await db.subject.deleteMany({ where: { exam: { createdBy: { email: { contains: "stage5-author-" } } } } }).catch(() => undefined);
      await db.exam.deleteMany({ where: { createdBy: { email: { contains: "stage5-author-" } } } }).catch(() => undefined);
      await db.session.deleteMany({ where: { user: { email: { contains: "stage5-" } } } }).catch(() => undefined);
      await db.user.deleteMany({ where: { email: { contains: "stage5-" } } }).catch(() => undefined);
      (app.getHttpServer() as unknown as { closeAllConnections(): void }).closeAllConnections(); await app.close();
    }
    const cleanup = new Client({ connectionString: originalUrl }); await cleanup.connect(); await cleanup.query(`DROP SCHEMA "${schema}" CASCADE`); await cleanup.end();
    process.env.DATABASE_URL = originalUrl;
    if (originalKey === undefined) delete process.env.ADMIN_MFA_ENCRYPTION_KEY; else process.env.ADMIN_MFA_ENCRYPTION_KEY = originalKey;
  }
});

async function actor(prisma: PrismaService, label: string, role: "ADMIN" | "CUSTOMER" | "SUPER_ADMIN") { return prisma.user.create({ data: { name: label, email: `stage5-${label}-${randomUUID()}@example.test`, passwordHash: "synthetic", role, emailVerifiedAt: new Date() } }); }
async function session(prisma: PrismaService, userId: string, mfa = false) { const token = randomBytes(32).toString("base64url"); const csrf = randomBytes(32).toString("base64url"); await prisma.session.create({ data: { userId, tokenHash: hashSecret(token), csrfTokenHash: hashSecret(csrf), expiresAt: new Date(Date.now() + 60 * 60_000), mfaVerifiedAt: mfa ? new Date() : null } }); return { token, csrf }; }
async function sourceDocument(prisma: PrismaService, userId: string, label: string) { const bytes = Buffer.from(`Stage 5 synthetic ${label}`); return prisma.sourceDocument.create({ data: { originalFileName: `${label}.pdf`, mimeType: "application/pdf", sha256: createHash("sha256").update(bytes).digest("hex"), storageReference: `${randomUUID()}.pdf`, pageCount: 1, metadata: { officialUrl: `https://example.test/${label}.pdf` }, provenance: "Synthetic source", sourceOwner: "Fixture owner", reproductionPermissionStatus: "CONFIRMED", permissionEvidenceRef: "synthetic permission evidence", sourceReference: `s5-${randomUUID()}`, uploadedById: userId } }); }
