import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { test } from "node:test";
import { validateQuestionBankImportV1 } from "./question-bank-import.contract";

const example = JSON.parse(readFileSync(resolve(process.cwd(), "../docs/examples/question-bank-import-v1.example.json"), "utf8"));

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
