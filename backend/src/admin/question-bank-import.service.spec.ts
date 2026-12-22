import assert from "node:assert/strict";
import { test } from "node:test";
import { ImportBatchStatus } from "../generated/prisma/client";
import { QuestionBankImportService } from "./question-bank-import.service";

test("import source-document transaction rollback removes every uploaded private file", async () => {
  const removed: string[] = [];
  const updated: unknown[] = [];
  const prisma = {
    importBatch: { findFirst: async () => null, create: async () => ({ id: "batch-1" }), update: async (input: unknown) => { updated.push(input); return input; } },
    $transaction: async () => { throw new Error("simulated database transaction failure"); },
  };
  const documents = {
    persistBatchDocument: async (_file: unknown, _provenance: unknown, _actor: unknown, _batch: unknown, reference: string) => ({ storageReference: `${reference}.pdf`, create: {} }),
    removePrivate: async (reference: string) => { removed.push(reference); },
  };
  const service = new QuestionBankImportService(prisma as never, documents as never);
  (service as unknown as { inspectInputs: () => Promise<unknown> }).inspectInputs = async () => ({
    rawManifest: { schemaVersion: 1 }, manifest: { questions: [{ originalQuestionNumber: "1" }], sourceDocuments: { questionPaper: { provenance: "synthetic", sourceOwner: "test", reproductionPermissionStatus: "CONFIRMED", answerKeyUsesQuestionPaper: true } } },
    schemaVersion: 1, errors: [], json: { sha256: "json" }, question: { sha256: "question", pageCount: 1 }, answer: undefined,
    sourceReferences: { questionPaper: "question-paper", answerKey: null, manifest: "manifest" }, sourceDocumentUrls: { questionPaper: null, answerKey: null },
  });
  (service as unknown as { resolvePaper: () => Promise<unknown> }).resolvePaper = async () => ({ subjectId: "subject-1" });
  (service as unknown as { validateManifest: () => string[] }).validateManifest = () => [];
  (service as unknown as { validateRelationships: () => Promise<string[]> }).validateRelationships = async () => [];

  await assert.rejects(() => service.create({} as never, {} as never, undefined, "stage3-rollback-1", { id: "admin-1" } as never));
  assert.deepEqual(removed.sort(), ["manifest.pdf", "question-paper.pdf"].sort());
  assert.equal(updated.length, 1);
  assert.equal((updated[0] as { data: { status: ImportBatchStatus } }).data.status, ImportBatchStatus.FAILED);
});

test("cancel purges failed-batch files and retry leaves imported batches unchanged", async () => {
  let purged = "";
  let updated = false;
  const batch = { id: "batch-2", status: ImportBatchStatus.FAILED };
  const prisma = {
    importBatch: { findUnique: async () => batch, update: async () => { updated = true; return { ...batch, status: ImportBatchStatus.CANCELLED }; } },
    adminAuditLog: { create: async () => ({ id: "audit-1" }) },
  };
  const docs = { purgeBatch: async (id: string) => { purged = id; } };
  const service = new QuestionBankImportService(prisma as never, docs as never);
  const cancelled = await service.cancel("batch-2", { id: "admin-1" } as never);
  assert.equal(purged, "batch-2");
  assert.equal(updated, true);
  assert.equal(cancelled.status, ImportBatchStatus.CANCELLED);

  const imported = { id: "batch-3", status: ImportBatchStatus.IMPORTED, questions: [], documents: [], manifest: { schemaVersion: 1 } };
  const retryService = new QuestionBankImportService({ importBatch: { findUnique: async () => imported } } as never, {} as never);
  assert.equal(await retryService.retry("batch-3", { id: "admin-1" } as never), imported);
});
