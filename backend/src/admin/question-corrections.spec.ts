import assert from "node:assert/strict";
import { NotFoundException } from "@nestjs/common";
import { test } from "node:test";
import { QuestionCorrectionsService } from "./question-corrections.service";

test("customer report lookup is scoped to the authenticated owner", async () => {
  let where: unknown;
  const service = new QuestionCorrectionsService({ questionErrorReport: { findFirst: async (input: { where: unknown }) => { where = input.where; return null; } } } as never, {} as never, {} as never);
  await assert.rejects(() => service.ownReport("report-id", { id: "customer-id" } as never), NotFoundException);
  assert.deepEqual(where, { id: "report-id", customerId: "customer-id" });
});

test("question version comparison scopes both immutable versions to one stable question", async () => {
  let where: unknown;
  const previous = { id: "old", version: 1, questionText: "Prior published text", correctOptionKey: "A" };
  const corrected = { id: "new", version: 2, questionText: "Corrected text", correctOptionKey: "B" };
  const service = new QuestionCorrectionsService({ questionVersion: { findMany: async (input: { where: unknown }) => { where = input.where; return [previous, corrected]; } } } as never, {} as never, {} as never);
  assert.deepEqual(await service.compare("question-id", "old", "new"), { previous, corrected });
  assert.deepEqual(where, { questionId: "question-id", id: { in: ["old", "new"] } });
});
