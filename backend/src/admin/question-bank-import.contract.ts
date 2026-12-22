import Ajv2020 from "ajv/dist/2020";
import addFormats from "ajv-formats";
import schema from "./schemas/question-bank-import-v1.schema.json";

const ajv = new Ajv2020({ allErrors: true, strict: true, coerceTypes: false, removeAdditional: false });
addFormats(ajv, ["date", "uuid"]);
export const validateQuestionBankImportV1 = ajv.compile(schema);
export const QUESTION_BANK_IMPORT_SCHEMA = schema;

export interface ImportManifestV1 {
  schemaVersion: 1;
  exam: { categoryCode: string; examCode: string; subjectCode: string; year: number; session: string; examDate: string | null };
  paper: { paperCode: string; bookletCode: string; questionCount: number; scoringPolicyReference: string | null; answerKeyReference: string | null; additionalBookletCodes?: string[] };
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
