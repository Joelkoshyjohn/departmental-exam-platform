import Ajv2020 from "ajv/dist/2020";
import addFormats from "ajv-formats";
import schema from "./schemas/question-bank-import-v1.schema.json";
import schemaV2 from "./schemas/question-bank-import-v2.schema.json";

const ajv = new Ajv2020({ allErrors: true, strict: true, coerceTypes: false, removeAdditional: false });
addFormats(ajv, ["date", "uuid", "uri"]);
export const validateQuestionBankImportV1 = ajv.compile(schema);
export const validateQuestionBankImportV2 = ajv.compile(schemaV2);
export const QUESTION_BANK_IMPORT_SCHEMA = schema;
export const QUESTION_BANK_IMPORT_SCHEMA_V2 = schemaV2;

export interface ImportManifestV1 {
  schemaVersion: 1;
  exam: { categoryCode: string; examCode: string; subjectCode: string; year: number; session: string; examDate: string | null };
  paper: { paperCode: string; bookletCode: string | null; questionCount: number; scoringPolicyReference: string | null; answerKeyReference: string | null; additionalBookletCodes?: string[] };
  sourceDocuments: {
    questionPaper: Provenance;
    answerKey?: Provenance;
    answerKeyUsesQuestionPaper: boolean;
  };
  questions: ImportedQuestion[];
}

export interface Provenance {
  provenance: string;
  sourceOwner: string;
  reproductionPermissionStatus: "UNKNOWN" | "CONFIRMED" | "NOT_GRANTED";
  permissionEvidenceRef?: string | null;
}

export interface ImportedQuestion {
  originalQuestionNumber: string;
  state: "ACTIVE" | "DELETED" | "UNRESOLVED";
  questionText: { en: string | null; ml: string | null };
  options: Array<{ key: "A" | "B" | "C" | "D"; originalOrder: number; text: { en: string | null; ml: string | null } }>;
  correctAnswer: "A" | "B" | "C" | "D" | null;
  unresolvedReason?: string | null;
  explanation: { en: string | null; ml: string | null } | null;
  topics: string[];
  ruleReferences: string[];
  questionPaperPage: number;
  answerKeyPage: number | null;
  assetReferences: Array<{ sourceDocumentId: string; page: number }>;
}

export interface ImportManifestV2 {
  schema_version: "2.0";
  exam: { category_code: string; exam_code: string; subject_code: string; year: number; session: string; exam_date: string | null };
  paper: { paper_code: string; booklet_code: string | null; additional_booklet_codes: string[]; exam_date: string | null; question_count: number; answer_key_type: "FINAL" | "PROVISIONAL" | "NONE"; answer_key_reference: string | null };
  scoring_policy: null | { id: string | null; reference: string | null; correct_marks: number; incorrect_marks: number; unanswered_marks: number };
  source_documents: { question_paper: SourceDocumentV2; answer_key: SourceDocumentV2 | null; answer_key_uses_question_paper: boolean };
  questions: QuestionV2[];
}

export interface SourceDocumentV2 {
  reference: string; provenance: string; source_owner: string;
  reproduction_permission_status: "UNKNOWN" | "CONFIRMED" | "NOT_GRANTED";
  permission_evidence_ref?: string | null; official_url?: string | null;
}
export interface QuestionV2 {
  number: string; original_language: "en" | "ml"; question_en: string | null; question_ml: string | null;
  options: Record<"A" | "B" | "C" | "D", { en: string | null; ml: string | null }>;
  option_order: Array<"A" | "B" | "C" | "D">; official_answer: "A" | "B" | "C" | "D" | null;
  status: "ACTIVE" | "DELETED" | "UNRESOLVED"; unresolved_reason?: string | null;
  explanation_en: string | null; explanation_ml: string | null; topics: string[];
  question_source_page: number; answer_key_source_page: number | null; source_document_reference: string;
  official_source_url: string | null; rule_references: Array<{ reference: string; effective_date: string | null; source_document_reference: string | null }>;
  booklet_mappings: Array<{ booklet_code: string; option_order: Array<"A" | "B" | "C" | "D">; official_answer: "A" | "B" | "C" | "D" | null; answer_key_source_page: number | null }>;
  asset_references: Array<{ source_document_id: string; page: number }>;
}

export interface NormalizedImport {
  schemaVersion: 1 | 2;
  rawManifest: ImportManifestV1 | ImportManifestV2;
  manifest: ImportManifestV1;
  sourceReferences: { questionPaper: string; answerKey: string | null; manifest: string };
  sourceDocumentUrls: { questionPaper: string | null; answerKey: string | null };
  answerKeyType: "FINAL" | "PROVISIONAL" | "NONE" | null;
  scoringPolicy: null | { id: string | null; reference: string | null; correctMarks: number; incorrectMarks: number; unansweredMarks: number };
  questionMetadata: Record<string, { originalLanguage: "EN" | "ML" | null; ruleEvidence: Array<{ reference: string; effectiveDate: string | null; sourceDocumentReference: string | null }>; officialSourceUrl: string | null; sourceDocumentReference: string; bookletMappings: Array<{ bookletCode: string; optionOrder: string[]; officialCorrectOptionKey: string | null; answerKeyPage: number | null }> | null }>;
}

export function normalizeQuestionBankImport(raw: unknown): NormalizedImport | null {
  if (validateQuestionBankImportV1(raw)) {
    const manifest = raw as unknown as ImportManifestV1;
    return {
      schemaVersion: 1, rawManifest: manifest, manifest,
      sourceReferences: { questionPaper: "question-paper", answerKey: manifest.sourceDocuments.answerKeyUsesQuestionPaper ? null : "answer-key", manifest: "manifest" },
      sourceDocumentUrls: { questionPaper: null, answerKey: null },
      answerKeyType: manifest.paper.answerKeyReference ? "FINAL" : null, scoringPolicy: null,
      questionMetadata: Object.fromEntries(manifest.questions.map((q) => [q.originalQuestionNumber, { originalLanguage: null, ruleEvidence: q.ruleReferences.map((reference) => ({ reference, effectiveDate: null, sourceDocumentReference: null })), officialSourceUrl: null, sourceDocumentReference: "question-paper", bookletMappings: null }])),
    };
  }
  if (!validateQuestionBankImportV2(raw)) return null;
  const v2 = raw as unknown as ImportManifestV2;
  const v1: ImportManifestV1 = {
    schemaVersion: 1,
    exam: { categoryCode: v2.exam.category_code, examCode: v2.exam.exam_code, subjectCode: v2.exam.subject_code, year: v2.exam.year, session: v2.exam.session, examDate: v2.exam.exam_date ?? v2.paper.exam_date },
    paper: { paperCode: v2.paper.paper_code, bookletCode: v2.paper.booklet_code, additionalBookletCodes: v2.paper.additional_booklet_codes, questionCount: v2.paper.question_count, scoringPolicyReference: v2.scoring_policy?.reference ?? null, answerKeyReference: v2.paper.answer_key_reference },
    sourceDocuments: { questionPaper: fromV2Provenance(v2.source_documents.question_paper), ...(v2.source_documents.answer_key ? { answerKey: fromV2Provenance(v2.source_documents.answer_key) } : {}), answerKeyUsesQuestionPaper: v2.source_documents.answer_key_uses_question_paper },
    questions: v2.questions.map((q) => ({
      originalQuestionNumber: q.number, state: q.status,
      questionText: { en: q.question_en, ml: q.question_ml },
      options: (["A", "B", "C", "D"] as const).map((key) => ({ key, originalOrder: q.option_order.indexOf(key) + 1, text: q.options[key] })),
      correctAnswer: q.official_answer, ...(q.unresolved_reason !== undefined ? { unresolvedReason: q.unresolved_reason } : {}),
      explanation: q.explanation_en === null && q.explanation_ml === null ? null : { en: q.explanation_en, ml: q.explanation_ml },
      topics: q.topics, ruleReferences: q.rule_references.map((item) => item.reference), questionPaperPage: q.question_source_page,
      answerKeyPage: q.answer_key_source_page, assetReferences: q.asset_references.map((asset) => ({ sourceDocumentId: asset.source_document_id, page: asset.page })),
    })),
  };
  return {
    schemaVersion: 2, rawManifest: v2, manifest: v1,
    sourceReferences: { questionPaper: v2.source_documents.question_paper.reference, answerKey: v2.source_documents.answer_key?.reference ?? null, manifest: "manifest" },
    sourceDocumentUrls: { questionPaper: v2.source_documents.question_paper.official_url ?? null, answerKey: v2.source_documents.answer_key?.official_url ?? null },
    answerKeyType: v2.paper.answer_key_type,
    scoringPolicy: v2.scoring_policy ? { id: v2.scoring_policy.id, reference: v2.scoring_policy.reference, correctMarks: v2.scoring_policy.correct_marks, incorrectMarks: v2.scoring_policy.incorrect_marks, unansweredMarks: v2.scoring_policy.unanswered_marks } : null,
    questionMetadata: Object.fromEntries(v2.questions.map((q) => [q.number, { originalLanguage: q.original_language === "en" ? "EN" : "ML", ruleEvidence: q.rule_references.map((r) => ({ reference: r.reference, effectiveDate: r.effective_date, sourceDocumentReference: r.source_document_reference })), officialSourceUrl: q.official_source_url, sourceDocumentReference: q.source_document_reference, bookletMappings: q.booklet_mappings.map((mapping) => ({ bookletCode: mapping.booklet_code, optionOrder: mapping.option_order, officialCorrectOptionKey: mapping.official_answer, answerKeyPage: mapping.answer_key_source_page })) }])),
  };
}

function fromV2Provenance(input: SourceDocumentV2): Provenance {
  return { provenance: input.provenance, sourceOwner: input.source_owner, reproductionPermissionStatus: input.reproduction_permission_status, permissionEvidenceRef: input.permission_evidence_ref };
}
