import assert from "node:assert/strict";
import { ConflictException, UnprocessableEntityException } from "@nestjs/common";
import { test } from "node:test";
import { QuestionAccessTier, QuestionLifecycle, QuestionReviewStatus, QuestionSourceDisposition } from "../generated/prisma/client";
import { QuestionBankWorkflowService } from "./question-bank-workflow.service";
import { PaperReviewAction } from "./question-bank-workflow.dto";

test("paper actions exclude deleted and unresolved content, report failures and skip other stages", async () => {
  const questions = [
    { id: "active", sourceDisposition: "ACTIVE", lifecycle: "PENDING_REVIEW" },
    { id: "deleted", sourceDisposition: "DELETED", lifecycle: "PENDING_REVIEW" },
    { id: "unresolved", sourceDisposition: "UNRESOLVED", lifecycle: "PENDING_REVIEW" },
    { id: "draft", sourceDisposition: "ACTIVE", lifecycle: "DRAFT" },
    { id: "self", sourceDisposition: "ACTIVE", lifecycle: "PENDING_REVIEW" },
  ].map((q, i) => ({ ...q, originalQuestionNumber: String(i + 1), versions: [{ lifecycle: q.lifecycle }] }));
  const service = new QuestionBankWorkflowService({ examinationPaper: { findUnique: async () => ({ archivedAt: null }) }, question: { findMany: async () => questions } } as never);
  const processed: string[] = [];
  service.approve = async id => { processed.push(id); if (id === "self") throw new ConflictException("Content preparers cannot approve their own questions"); return {} as never; };
  const result = await service.paperReviewAction("paper", { action: PaperReviewAction.APPROVE }, {} as never);
  assert.deepEqual(processed, ["active", "self"]);
  assert.equal(result.success, 1); assert.equal(result.failed, 1); assert.equal(result.skipped, 3);
  assert.match(result.results[1].reason!, /Officially deleted/);
  assert.match(result.results[4].reason!, /cannot approve/);
  await assert.rejects(() => service.paperReviewAction("paper", { action: PaperReviewAction.PUBLISH }, {} as never), /access tier/);
});

const preparerId = "preparer-1"; const preparer = { id: preparerId } as never;
const reviewerId = "reviewer-2"; const reviewer = { id: reviewerId } as never;
const publisher = { id: "publisher-3" } as never;

test("DRAFT validates only with bilingual, answer, scoring and confirmed source evidence; invalid lifecycle transitions fail", async () => {
  const fixture = question(QuestionLifecycle.DRAFT);
  const h = harness(fixture);
  await h.service.validate(fixture.id, preparer);
  assert.equal(h.versionUpdates[0].data.lifecycle, QuestionLifecycle.VALIDATED);
  assert.equal(h.parentUpdates[0].data.lifecycle, QuestionLifecycle.VALIDATED);
  assert.equal(h.eventActions[0], "VALIDATED");
  await assert.rejects(() => h.service.validate(fixture.id, preparer), ConflictException);

  const incomplete = question(QuestionLifecycle.DRAFT); incomplete.versions[0].questionTextMl = null;
  await assert.rejects(() => harness(incomplete).service.validate(incomplete.id, preparer), UnprocessableEntityException);
  const deleted = question(QuestionLifecycle.DRAFT); deleted.sourceDisposition = QuestionSourceDisposition.DELETED; deleted.versions[0].correctOptionKey = null; deleted.versions[0].options = [];
  await harness(deleted).service.validate(deleted.id, preparer);
  const unresolved = question(QuestionLifecycle.DRAFT); unresolved.sourceDisposition = QuestionSourceDisposition.UNRESOLVED; unresolved.versions[0].correctOptionKey = null;
  await assert.rejects(() => harness(unresolved).service.validate(unresolved.id, preparer), UnprocessableEntityException);
});

test("VALIDATED submits to review; only a different administrator can approve pending content", async () => {
  const validated = question(QuestionLifecycle.VALIDATED);
  const submitted = harness(validated);
  await submitted.service.submit(validated.id, preparer);
  assert.equal(submitted.versionUpdates[0].data.lifecycle, QuestionLifecycle.PENDING_REVIEW);
  assert.equal(submitted.versionUpdates[0].data.reviewStatus, QuestionReviewStatus.PENDING_REVIEW);

  const pending = question(QuestionLifecycle.PENDING_REVIEW);
  await assert.rejects(() => harness(pending).service.approve(pending.id, preparer), ConflictException);
  const approved = harness(pending);
  await approved.service.approve(pending.id, reviewer, "Evidence checked");
  assert.equal(approved.versionUpdates[0].data.lifecycle, QuestionLifecycle.APPROVED);
  assert.equal(approved.versionUpdates[0].data.reviewedById, reviewerId);
  assert.equal(approved.versionUpdates[0].data.reviewStatus, QuestionReviewStatus.VERIFIED);
});

test("reviewers can reject pending content with a reason and return it to DRAFT", async () => {
  const pending = question(QuestionLifecycle.PENDING_REVIEW);
  const h = harness(pending);
  await h.service.reject(pending.id, { reason: "Answer evidence differs", comment: "Please correct" }, reviewer);
  assert.equal(h.versionUpdates[0].data.lifecycle, QuestionLifecycle.DRAFT);
  assert.equal(h.versionUpdates[0].data.reviewStatus, QuestionReviewStatus.REJECTED);
  assert.equal(h.eventInputs[0].rejectionReason, "Answer evidence differs");
  await assert.rejects(() => harness(question(QuestionLifecycle.APPROVED)).service.reject("question-1", { reason: "no" }, reviewer), ConflictException);
});

test("approved questions publish once with a tier and withdrawal hides the parent without mutating the published version", async () => {
  const approved = question(QuestionLifecycle.APPROVED);
  const publishing = harness(approved);
  const results = await Promise.allSettled([
    publishing.service.publishQuestion(approved.id, { accessTier: QuestionAccessTier.PREMIUM }, publisher),
    publishing.service.publishQuestion(approved.id, { accessTier: QuestionAccessTier.PREMIUM }, publisher),
  ]);
  assert.equal(results.filter((result) => result.status === "fulfilled").length, 1);
  assert.equal(results.filter((result) => result.status === "rejected").length, 1);
  assert.equal(publishing.versionUpdates[0].data.lifecycle, QuestionLifecycle.PUBLISHED);
  assert.equal(publishing.versionUpdates[0].data.accessTier, QuestionAccessTier.PREMIUM);
  assert.equal(publishing.parentUpdates[0].data.lifecycle, QuestionLifecycle.PUBLISHED);
  assert.equal(approved.versions[0].questionText, "English question", "publishing keeps the historical question version content unchanged");

  const published = question(QuestionLifecycle.PUBLISHED);
  const withdrawing = harness(published);
  await withdrawing.service.withdrawQuestion(published.id, { reason: "Source authorization withdrawn" }, publisher);
  assert.equal(withdrawing.parentUpdates[0].data.lifecycle, QuestionLifecycle.WITHDRAWN);
  assert.equal(withdrawing.versionUpdates.length, 0);
  assert.equal(withdrawing.eventActions[0], "WITHDRAWN");
});

test("public preview exposes only free-sample published questions and never includes official answers", async () => {
  const free = question(QuestionLifecycle.PUBLISHED); free.versions[0].accessTier = QuestionAccessTier.FREE_SAMPLE;
  const premium = question(QuestionLifecycle.PUBLISHED); premium.id = "question-2"; premium.versions[0].questionId = "question-2"; premium.versions[0].accessTier = QuestionAccessTier.PREMIUM;
  const h = harness(free);
  h.db.examinationPaper = { findUnique: async () => ({ id: "paper-1", paperYear: 2025, session: "Main", paperCode: "P1", questions: [free, premium] }) };
  const preview = await h.service.publicFreePreview("paper-1");
  assert.equal(preview.questions.length, 1);
  assert.equal(preview.questions[0].accessTier, QuestionAccessTier.FREE_SAMPLE);
  assert.equal(JSON.stringify(preview).includes("correctOptionKey"), false);
  assert.equal(preview.questions[0].explanation.availability, "UNAVAILABLE");
});

function question(lifecycle: QuestionLifecycle): any {
  const source = { id: "source-1", provenance: "Synthetic source", sourceOwner: "Fixture owner", reproductionPermissionStatus: "CONFIRMED", permissionEvidenceRef: "permission-fixture", pageCount: 3 };
  return {
    id: "question-1", originalQuestionNumber: "1", lifecycle, sourceDisposition: QuestionSourceDisposition.ACTIVE, archivedAt: null, createdById: preparerId,
    paper: { id: "paper-1", paperYear: 2025, session: "Main", paperCode: "P1", answerKeyType: "FINAL", officialAnswerKeyRef: "Official key", sourceDocument: source, answerKeyDocument: source, scoringPolicy: { correctMarks: 1, incorrectMarks: -0.25, unansweredMarks: 0 } },
    versions: [{ id: "version-1", version: 1, lifecycle, questionText: "English question", questionTextMl: "മലയാളം ചോദ്യം", originalLanguage: "ML", explanation: null, explanationMl: null, correctOptionKey: "A", officialAnswerKeyRef: "Official key", officialAnswerKeyPage: 1, sourcePage: 1, sourceDocument: source, reviewStatus: QuestionReviewStatus.UNREVIEWED, options: ["A", "B", "C", "D"].map((key, index) => ({ optionKey: key, originalOrder: index + 1, optionText: `Option ${key}`, optionTextMl: `ഉത്തരം ${key}` })), bookletMappings: [], reviewEvents: [] }],
  };
}

function harness(current: any) {
  const versionUpdates: any[] = []; const parentUpdates: any[] = []; const eventInputs: any[] = []; const eventActions: string[] = [];
  const state = new Map([[current.id, current]]);
  const db: any = {
    question: { findUnique: async (input: any) => state.get(input.where.id) ?? null, updateMany: async (input: any) => { parentUpdates.push(input); const row = state.get(input.where.id); if (row?.lifecycle === input.where.lifecycle) { row.lifecycle = input.data.lifecycle; if (input.data.withdrawnAt) row.withdrawnAt = input.data.withdrawnAt; return { count: 1 }; } return { count: 0 }; } },
    questionVersion: { findFirst: async () => current.versions[0], updateMany: async (input: any) => { versionUpdates.push(input); const row = [...state.values()].find((candidate) => candidate.versions[0].id === input.where.id); const version = row?.versions[0]; if (version?.lifecycle === input.where.lifecycle) { Object.assign(version, input.data); return { count: 1 }; } return { count: 0 }; } },
    questionReviewEvent: { create: async (input: any) => { eventInputs.push(input.data); eventActions.push(input.data.action); return input.data; } },
    adminAuditLog: { create: async () => ({ id: "audit-1" }) },
    $transaction: async (operation: any) => operation(db),
  };
  return { service: new QuestionBankWorkflowService(db), db, state, versionUpdates, parentUpdates, eventInputs, eventActions };
}
