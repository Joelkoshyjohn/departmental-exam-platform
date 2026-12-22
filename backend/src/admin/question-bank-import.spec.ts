import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { test } from "node:test";
import { normalizeQuestionBankImport, validateQuestionBankImportV1, validateQuestionBankImportV2 } from "./question-bank-import.contract";

const example = JSON.parse(readFileSync(resolve(process.cwd(), "../docs/examples/question-bank-import-v1.example.json"), "utf8"));
const exampleV2 = JSON.parse(readFileSync(resolve(process.cwd(), "../docs/examples/question-bank-import-v2.example.json"), "utf8"));

test("strict import schema accepts bilingual UTF-8, and rejects unknown fields and versions", () => {
  assert.equal(validateQuestionBankImportV1(example), true);
  assert.equal(example.questions[0].questionText.ml, "എഴുതിയ നിയമം എന്നർത്ഥമുള്ള വാക്ക് ഏത്?");
  assert.equal(validateQuestionBankImportV1({ ...example, schemaVersion: 2 }), false);
  assert.equal(validateQuestionBankImportV1({ ...example, privilegedReviewerId: "00000000-0000-4000-8000-000000000000" }), false);
});

test("strict import schema rejects missing answer options and malformed source references", () => {
  assert.equal(validateQuestionBankImportV1({ ...example, questions: [{ ...example.questions[0], options: example.questions[0].options.slice(0, 3) }] }), false);
  assert.equal(validateQuestionBankImportV1({ ...example, questions: [{ ...example.questions[0], assetReferences: [{ sourceDocumentId: "not-a-uuid", page: 1 }] }] }), false);
});

test("SRS Section 08 version 2.0 preserves language, source references, scoring and booklet evidence", () => {
  assert.equal(validateQuestionBankImportV2(exampleV2), true);
  const normalized = normalizeQuestionBankImport(exampleV2);
  assert.ok(normalized);
  assert.equal(normalized.schemaVersion, 2);
  assert.equal(normalized.answerKeyType, "FINAL");
  assert.equal(normalized.scoringPolicy?.reference, "SYNTHETIC-POLICY-1");
  assert.equal(normalized.questionMetadata["1"].originalLanguage, "ML");
  assert.equal(normalized.questionMetadata["1"].ruleEvidence[0].effectiveDate, "2025-01-01");
  assert.deepEqual(normalized.questionMetadata["1"].bookletMappings?.[1].optionOrder, ["B", "D", "A", "C"]);
  assert.deepEqual(normalized.manifest.questions[0].options.map((option) => option.originalOrder), [2, 4, 1, 3]);
});

test("version 2.0 rejects client supplied reviewer identity, approval, or verification timestamps", () => {
  assert.equal(validateQuestionBankImportV2({ ...exampleV2, reviewed_by_id: "00000000-0000-4000-8000-000000000000" }), false);
  assert.equal(validateQuestionBankImportV2({ ...exampleV2, questions: [{ ...exampleV2.questions[0], review_status: "VERIFIED" }] }), false);
  assert.equal(validateQuestionBankImportV2({ ...exampleV2, questions: [{ ...exampleV2.questions[0], source_verified_at: "2025-01-01T00:00:00Z" }] }), false);
});
