import { BadRequestException, ConflictException, Injectable, NotFoundException, UnprocessableEntityException } from "@nestjs/common";
import { createHash, randomUUID } from "node:crypto";
import { ImportBatchStatus, Prisma, QuestionLifecycle, QuestionSourceDisposition } from "../generated/prisma/client";
import { AuthenticatedUser } from "../auth/auth.types";
import { PrismaService } from "../prisma/prisma.service";
import { CheckedUpload, DocumentSecurityService } from "./document-security.service";
import { ImportManifestV1, NormalizedImport, normalizeQuestionBankImport, QUESTION_BANK_IMPORT_SCHEMA, QUESTION_BANK_IMPORT_SCHEMA_V2 } from "./question-bank-import.contract";
import { SourceProvenanceDto } from "./question-bank-import.dto";

@Injectable()
export class QuestionBankImportService {
  constructor(private readonly prisma: PrismaService, private readonly documents: DocumentSecurityService) {}
  schema() { return { schemaVersion: 1, schema: QUESTION_BANK_IMPORT_SCHEMA, additionalSchemas: { "2.0": QUESTION_BANK_IMPORT_SCHEMA_V2 } }; }

  async inspectInputs(manifestFile: Express.Multer.File, questionPdf: Express.Multer.File, answerPdf?: Express.Multer.File) {
    const [json, question, answer] = await Promise.all([
      this.documents.inspect(manifestFile, "json"), this.documents.inspect(questionPdf, "pdf"),
      answerPdf ? this.documents.inspect(answerPdf, "pdf") : Promise.resolve(undefined),
    ]);
    if (answer && answer.sha256 === question.sha256) throw new UnprocessableEntityException("Question and answer-key uploads must be distinct source documents");
    let manifest: unknown;
    try { manifest = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(json.buffer)); }
    catch { throw new UnprocessableEntityException("Manifest is not valid UTF-8 JSON"); }
    const normalized = normalizeQuestionBankImport(manifest);
    if (!normalized) throw new UnprocessableEntityException("Manifest does not match supported integer version 1 or schema version 2.0");
    const errors = [...this.validateManifest(normalized.manifest, question.pageCount!, answer?.pageCount ?? undefined, normalized), ...await this.validateRelationships(normalized.manifest, normalized)];
    return { ...normalized, json, question, answer, errors };
  }

  async preview(manifestFile: Express.Multer.File, questionPdf: Express.Multer.File, answerPdf?: Express.Multer.File) {
    const input = await this.inspectInputs(manifestFile, questionPdf, answerPdf);
    return {
      valid: input.errors.length === 0,
      schemaVersion: input.schemaVersion,
      questionCount: input.manifest.questions.length,
      exam: input.manifest.exam,
      paper: input.manifest.paper,
      answerKeyUsesQuestionPaper: input.manifest.sourceDocuments.answerKeyUsesQuestionPaper,
      questions: input.errors.length === 0 ? input.manifest.questions.slice(0, 20).map(question => ({
        number: question.originalQuestionNumber,
        state: question.state,
        text: question.questionText,
        options: [...question.options].sort((a, b) => a.originalOrder - b.originalOrder),
        answer: question.correctAnswer,
      })) : [],
      errors: input.errors,
      duplicateQuestionNumbers: await this.findDuplicateNumbers(input.manifest),
      similarQuestionSuggestions: await this.similarSuggestions(input.manifest),
    };
  }

  async create(manifestFile: Express.Multer.File, questionPdf: Express.Multer.File, answerPdf: Express.Multer.File | undefined, idempotencyKey: string, actor: AuthenticatedUser) {
    if (!/^[\w.:-]{8,200}$/.test(idempotencyKey)) throw new BadRequestException("A valid Idempotency-Key header is required");
    const input = await this.inspectInputs(manifestFile, questionPdf, answerPdf);
    const fingerprint = createHash("sha256").update(JSON.stringify(input.rawManifest)).update(input.json.sha256).update(input.question.sha256).update(input.answer?.sha256 ?? "").digest("hex");
    const prior = await this.prisma.importBatch.findFirst({ where: { OR: [{ requestFingerprint: fingerprint }, { idempotencyKey }] } });
    if (prior) {
      if (prior.requestFingerprint !== fingerprint) throw new ConflictException("Idempotency key was already used for a different import");
      return prior;
    }
    if (input.errors.length) return this.prisma.importBatch.create({ data: { status: ImportBatchStatus.VALIDATION_FAILED, schemaVersion: input.schemaVersion, requestFingerprint: fingerprint, idempotencyKey, manifest: input.rawManifest as never, questionCount: input.manifest.questions.length, validationErrors: input.errors as never, createdById: actor.id } });

    const paperMeta = await this.resolvePaper(input.manifest);
    const saved: string[] = [];
    let batchId: string | undefined;
    let documentsPersisted = false;
    try {
      const batch = await this.prisma.importBatch.create({ data: { status: ImportBatchStatus.PROCESSING, schemaVersion: input.schemaVersion, requestFingerprint: fingerprint, idempotencyKey, manifest: input.rawManifest as never, questionCount: input.manifest.questions.length, createdById: actor.id } });
      batchId = batch.id;
      const questionDoc = await this.documents.persistBatchDocument(input.question, cleanProvenance(input.manifest.sourceDocuments.questionPaper), actor.id, batch.id, input.sourceReferences.questionPaper, input.sourceDocumentUrls.questionPaper); saved.push(questionDoc.storageReference);
      const answerDoc = input.answer && input.manifest.sourceDocuments.answerKey ? await this.documents.persistBatchDocument(input.answer, cleanProvenance(input.manifest.sourceDocuments.answerKey), actor.id, batch.id, input.sourceReferences.answerKey!, input.sourceDocumentUrls.answerKey) : undefined;
      if (answerDoc) saved.push(answerDoc.storageReference);
      const jsonDoc = await this.documents.persistBatchDocument(input.json, cleanProvenance(input.manifest.sourceDocuments.questionPaper), actor.id, batch.id, input.sourceReferences.manifest, null); saved.push(jsonDoc.storageReference);
      const docs = await this.prisma.$transaction(async (tx) => {
        const qd = await tx.sourceDocument.create({ data: questionDoc.create });
        const ad = answerDoc ? await tx.sourceDocument.create({ data: answerDoc.create }) : qd;
        const jd = await tx.sourceDocument.create({ data: jsonDoc.create });
        return { qd, ad, jd };
      });
      documentsPersisted = true;
      const imported = await this.importQuestions(input.manifest, input, paperMeta.subjectId, actor.id, batch.id, docs.qd.id, docs.ad.id);
      return await this.prisma.importBatch.update({ where: { id: batch.id }, data: { status: ImportBatchStatus.IMPORTED, paperId: imported.paperId }, include: { documents: { select: { id: true, originalFileName: true, mimeType: true, sha256: true } }, _count: { select: { questions: true } } } });
    } catch (error) {
      if ((error as { code?: string })?.code === "P2002") {
        const concurrent = await this.prisma.importBatch.findFirst({ where: { OR: [{ requestFingerprint: fingerprint }, { idempotencyKey }] } });
        if (concurrent?.requestFingerprint === fingerprint) return concurrent;
        if (concurrent) throw new ConflictException("Idempotency key was already used for a different import");
      }
      if (!batchId) { await Promise.all(saved.map((ref) => this.documents.removePrivate(ref))); throw error; }
      if (!documentsPersisted) await Promise.all(saved.map((ref) => this.documents.removePrivate(ref)));
      await this.prisma.importBatch.update({ where: { id: batchId }, data: { status: ImportBatchStatus.FAILED, failureCode: "IMPORT_FAILED" } }).catch(() => undefined);
      if (error instanceof ConflictException || error instanceof BadRequestException || error instanceof UnprocessableEntityException) throw error;
      throw new UnprocessableEntityException({ message: "Import failed; the batch can be retried", batchId });
    }
  }

  async list(page = 1, pageSize = 25, search?: string) {
    const where = search ? { OR: [{ id: { contains: search, mode: "insensitive" as const } }, { idempotencyKey: { contains: search, mode: "insensitive" as const } }] } : {};
    const [items, total] = await this.prisma.$transaction([this.prisma.importBatch.findMany({ where, orderBy: { createdAt: "desc" }, skip: (page - 1) * pageSize, take: pageSize, select: { id: true, status: true, schemaVersion: true, questionCount: true, validationErrors: true, failureCode: true, retryCount: true, paperId: true, createdAt: true, updatedAt: true } }), this.prisma.importBatch.count({ where })]);
    return { items, page, pageSize, total, pageCount: Math.ceil(total / pageSize) };
  }
  async get(id: string) { const batch = await this.prisma.importBatch.findUnique({ where: { id }, include: { documents: { select: { id: true, originalFileName: true, mimeType: true, sha256: true, pageCount: true } }, _count: { select: { questions: true } } } }); if (!batch) throw new NotFoundException("Import batch not found"); return batch; }
  async questions(id: string, page = 1, pageSize = 25) {
    await this.get(id);
    return this.prisma.question.findMany({ where: { importBatchId: id }, orderBy: { originalQuestionNumber: "asc" }, skip: (page - 1) * pageSize, take: pageSize, include: { versions: { where: { lifecycle: QuestionLifecycle.DRAFT }, orderBy: { version: "desc" }, take: 1, include: { options: { orderBy: { originalOrder: "asc" } } } } } });
  }
  async cancel(id: string, actor: AuthenticatedUser) {
    const batch = await this.get(id);
    if (batch.status !== ImportBatchStatus.FAILED && batch.status !== ImportBatchStatus.VALIDATION_FAILED) throw new ConflictException("Only failed or validation-failed batches can be cancelled");
    await this.documents.purgeBatch(id);
    await this.prisma.adminAuditLog.create({ data: { actorUserId: actor.id, targetType: "question_import", targetRecordId: id, action: "question_bank.import.cancelled" } });
    return this.prisma.importBatch.update({ where: { id }, data: { status: ImportBatchStatus.CANCELLED, cancelledAt: new Date() } });
  }

  async retry(id: string, actor: AuthenticatedUser) {
    const batch = await this.prisma.importBatch.findUnique({ where: { id }, include: { documents: { orderBy: { createdAt: "asc" } } } });
    if (!batch) throw new NotFoundException("Import batch not found");
    if (batch.status === ImportBatchStatus.IMPORTED) return batch;
    if (batch.status !== ImportBatchStatus.FAILED) throw new ConflictException("Only failed batches can be retried");
    const normalized = normalizeQuestionBankImport(batch.manifest);
    if (!normalized) throw new ConflictException("Stored import manifest is not supported");
    const manifest = normalized.manifest;
    const pdfs = batch.documents.filter((d) => d.mimeType === "application/pdf");
    const json = batch.documents.find((d) => d.sourceReference === normalized.sourceReferences.manifest) ?? batch.documents.find((d) => d.mimeType === "application/json");
    const qdoc = pdfs.find((d) => d.sourceReference === normalized.sourceReferences.questionPaper) ?? pdfs[0];
    const adoc = manifest.sourceDocuments.answerKeyUsesQuestionPaper ? qdoc : pdfs.find((d) => d.sourceReference === normalized.sourceReferences.answerKey) ?? pdfs[1];
    if (!qdoc || !adoc || !json) throw new ConflictException("This failed batch does not have a complete source set for retry");
    const qChecked = await this.documents.inspectStored(qdoc, "pdf");
    const aChecked = manifest.sourceDocuments.answerKeyUsesQuestionPaper ? undefined : await this.documents.inspectStored(adoc, "pdf");
    await this.documents.inspectStored(json, "json");
    const retryErrors = [...this.validateManifest(manifest, qChecked.pageCount ?? 0, aChecked?.pageCount ?? undefined, normalized), ...await this.validateRelationships(manifest, normalized)];
    if (retryErrors.length) throw new UnprocessableEntityException({ message: "Stored batch no longer passes validation", errors: retryErrors });
    const { subjectId } = await this.resolvePaper(manifest);
    await this.importQuestions(manifest, normalized, subjectId, actor.id, batch.id, qdoc.id, adoc.id);
    return this.prisma.importBatch.update({ where: { id }, data: { status: ImportBatchStatus.IMPORTED, retryCount: { increment: 1 }, failureCode: null } });
  }

  private validateManifest(m: ImportManifestV1, questionPages: number, answerPages?: number, normalized?: NormalizedImport): string[] {
    const errors: string[] = [];
    if (m.paper.questionCount !== m.questions.length) errors.push("paper.questionCount does not equal questions.length");
    if (m.questions.length > maxQuestions()) errors.push("Question count exceeds configured limit");
    if (!m.sourceDocuments.answerKeyUsesQuestionPaper && !answerPages) errors.push("Separate answer key PDF is required");
    if (m.sourceDocuments.answerKeyUsesQuestionPaper && answerPages) errors.push("Do not upload answerKey when answerKeyUsesQuestionPaper is true");
    if (normalized?.answerKeyType === "NONE" && m.questions.some((q) => q.state === "ACTIVE" || q.correctAnswer !== null)) errors.push("A paper without an answer key must not import scored answers");
    const questionRef = normalized?.sourceReferences.questionPaper;
    const answerRef = normalized?.sourceReferences.answerKey;
    if (m.questions.some((q) => normalized?.questionMetadata[q.originalQuestionNumber]?.sourceDocumentReference !== questionRef)) errors.push("Question source document references must point to the uploaded question-paper document");
    if (normalized?.schemaVersion === 2 && m.exam.examDate && (normalized.rawManifest as { paper: { exam_date: string | null } }).paper.exam_date && m.exam.examDate !== (normalized.rawManifest as { paper: { exam_date: string | null } }).paper.exam_date) errors.push("Exam date must match between exam and paper metadata");
    const configuredBooklets = new Set([m.paper.bookletCode, ...(m.paper.additionalBookletCodes ?? [])].filter((code): code is string => Boolean(code)));
    const numbers = new Set<string>();
    for (const q of m.questions) {
      if (numbers.has(q.originalQuestionNumber)) errors.push(`Duplicate question number ${q.originalQuestionNumber}`); numbers.add(q.originalQuestionNumber);
      if (q.options.length !== 4 || new Set(q.options.map((x) => x.key)).size !== 4 || new Set(q.options.map((x) => x.originalOrder)).size !== 4 || q.options.some((x) => x.originalOrder < 1 || x.originalOrder > 4)) errors.push(`Question ${q.originalQuestionNumber} must have four uniquely ordered A-D options`);
      if (q.questionPaperPage > questionPages || q.answerKeyPage !== null && q.answerKeyPage > (m.sourceDocuments.answerKeyUsesQuestionPaper ? questionPages : answerPages ?? 0)) errors.push(`Question ${q.originalQuestionNumber} references a page outside its source document`);
      if (q.state === "ACTIVE" && !q.correctAnswer) errors.push(`Active question ${q.originalQuestionNumber} requires the supplied official answer`);
      if (q.state !== "ACTIVE" && q.correctAnswer) errors.push(`Deleted or unresolved question ${q.originalQuestionNumber} cannot have a correct answer`);
      if (q.state === "ACTIVE" && !q.questionText.en && !q.questionText.ml) errors.push(`Active question ${q.originalQuestionNumber} requires text`);
      const questionMeta = normalized?.questionMetadata[q.originalQuestionNumber];
      if (questionMeta?.ruleEvidence.some((rule) => rule.sourceDocumentReference && ![questionRef, answerRef].includes(rule.sourceDocumentReference))) errors.push(`Question ${q.originalQuestionNumber} has an unknown rule source document reference`);
      if (questionMeta?.bookletMappings) {
        const mappedCodes = questionMeta.bookletMappings.map((mapping) => mapping.bookletCode);
        if (new Set(mappedCodes).size !== mappedCodes.length || mappedCodes.some((code) => !configuredBooklets.has(code))) errors.push(`Question ${q.originalQuestionNumber} has duplicate or unconfigured booklet mappings`);
        for (const mapping of questionMeta.bookletMappings) {
          if (mapping.optionOrder.length !== 4 || new Set(mapping.optionOrder).size !== 4 || mapping.optionOrder.some((key) => !["A", "B", "C", "D"].includes(key))) errors.push(`Question ${q.originalQuestionNumber} has invalid option order for booklet ${mapping.bookletCode}`);
          const maxPage = m.sourceDocuments.answerKeyUsesQuestionPaper ? questionPages : answerPages ?? 0;
          if (mapping.answerKeyPage !== null && mapping.answerKeyPage > maxPage) errors.push(`Question ${q.originalQuestionNumber} has an answer-key page outside booklet ${mapping.bookletCode}'s source`);
          if (mapping.officialCorrectOptionKey && !["A", "B", "C", "D"].includes(mapping.officialCorrectOptionKey)) errors.push(`Question ${q.originalQuestionNumber} has an invalid official answer for booklet ${mapping.bookletCode}`);
        }
        if (configuredBooklets.size && mappedCodes.length !== configuredBooklets.size) errors.push(`Question ${q.originalQuestionNumber} needs a mapping for every configured booklet`);
      }
    }
    return errors;
  }
  private async findDuplicateNumbers(m: ImportManifestV1) {
    const nums = [...new Set(m.questions.map((q) => q.originalQuestionNumber))];
    const exam = await this.prisma.exam.findFirst({ where: { code: m.exam.examCode, category: { code: m.exam.categoryCode } }, select: { id: true } });
    const subject = exam && await this.prisma.subject.findFirst({ where: { examId: exam.id, code: m.exam.subjectCode }, select: { id: true } });
    const paper = subject && await this.prisma.examinationPaper.findFirst({ where: { subjectId: subject.id, paperYear: m.exam.year, session: m.exam.session, paperCode: m.paper.paperCode }, select: { id: true } });
    return paper ? this.prisma.question.findMany({ where: { paperId: paper.id, originalQuestionNumber: { in: nums } }, select: { originalQuestionNumber: true } }).then((rows) => rows.map((r) => r.originalQuestionNumber)) : [];
  }
  private async similarSuggestions(m: ImportManifestV1) {
    const terms = new Set(m.questions.flatMap((q) => (q.questionText.en ?? q.questionText.ml ?? "").toLocaleLowerCase().split(/[^\p{L}\p{N}]+/u).filter((x) => x.length > 3)));
    if (!terms.size) return [];
    const candidates = await this.prisma.questionVersion.findMany({ where: { lifecycle: { in: [QuestionLifecycle.DRAFT, QuestionLifecycle.VALIDATED, QuestionLifecycle.PENDING_REVIEW, QuestionLifecycle.APPROVED, QuestionLifecycle.PUBLISHED] } }, select: { questionId: true, questionText: true, questionTextMl: true, question: { select: { originalQuestionNumber: true, paper: { select: { subjectId: true } } } } }, take: 500 });
    return candidates.flatMap((c) => { const text = c.questionText ?? c.questionTextMl ?? ""; const tokens = text.toLocaleLowerCase().split(/[^\p{L}\p{N}]+/u).filter((x) => x.length > 3); const common = tokens.filter((x) => terms.has(x)).length; return common >= 3 ? [{ questionId: c.questionId, originalQuestionNumber: c.question.originalQuestionNumber, score: Number((common / Math.max(terms.size, tokens.length)).toFixed(2)) }] : []; }).sort((a, b) => b.score - a.score).slice(0, 20);
  }
  private async resolvePaper(m: ImportManifestV1) {
    const exam = await this.prisma.exam.findFirst({ where: { archivedAt: null, code: m.exam.examCode, category: { code: m.exam.categoryCode, archivedAt: null } } });
    if (!exam) throw new BadRequestException("Exam category or exam does not exist or is archived");
    const subject = await this.prisma.subject.findFirst({ where: { archivedAt: null, examId: exam.id, code: m.exam.subjectCode } });
    if (!subject) throw new BadRequestException("Subject does not exist or is archived");
    return { subjectId: subject.id };
  }
  private async validateRelationships(m: ImportManifestV1, normalized?: NormalizedImport): Promise<string[]> {
    const errors: string[] = [];
    if (m.sourceDocuments.questionPaper.reproductionPermissionStatus === "NOT_GRANTED" || m.sourceDocuments.answerKey?.reproductionPermissionStatus === "NOT_GRANTED") errors.push("A source document marked NOT_GRANTED cannot be imported");
    const exam = await this.prisma.exam.findFirst({ where: { archivedAt: null, code: m.exam.examCode, category: { archivedAt: null, code: m.exam.categoryCode } }, select: { id: true } });
    const subject = exam && await this.prisma.subject.findFirst({ where: { archivedAt: null, examId: exam.id, code: m.exam.subjectCode }, select: { id: true } });
    if (!subject) { errors.push("Exam category, exam or subject is missing or archived"); return errors; }
    const codes = [...new Set(m.questions.flatMap((question) => question.topics))];
    if (codes.length) {
      const topics = await this.prisma.topic.findMany({ where: { subjectId: subject.id, archivedAt: null, code: { in: codes } }, select: { code: true } });
      const found = new Set(topics.map((topic) => topic.code));
      for (const code of codes) if (!found.has(code)) errors.push(`Unknown or archived topic code: ${code}`);
    }
    const existingPaper = await this.prisma.examinationPaper.findFirst({ where: { subjectId: subject.id, paperYear: m.exam.year, session: m.exam.session, paperCode: m.paper.paperCode }, select: { id: true, bookletCode: true, answerKeyType: true, scoringPolicy: true } });
    if (existingPaper) {
      if (existingPaper.bookletCode !== m.paper.bookletCode) errors.push("Existing paper bookletCode does not match the manifest");
      if (normalized?.answerKeyType && existingPaper.answerKeyType && normalized.answerKeyType !== existingPaper.answerKeyType) errors.push("Existing paper answer-key type does not match the manifest");
      if (normalized?.scoringPolicy) {
        const supplied = normalized.scoringPolicy;
        const configured = existingPaper.scoringPolicy;
        if (configured && (supplied.id && supplied.id !== configured.id || supplied.reference !== configured.policyReference || supplied.correctMarks !== Number(configured.correctMarks) || supplied.incorrectMarks !== Number(configured.incorrectMarks) || supplied.unansweredMarks !== Number(configured.unansweredMarks))) errors.push("Existing paper scoring policy does not match the manifest");
        if (!configured && supplied.id) errors.push("Scoring policy ID does not identify a policy already attached to this paper");
      }
      const duplicates = await this.prisma.question.findMany({ where: { paperId: existingPaper.id, originalQuestionNumber: { in: m.questions.map((question) => question.originalQuestionNumber) } }, select: { originalQuestionNumber: true } });
      for (const duplicate of duplicates) errors.push(`Question ${duplicate.originalQuestionNumber} already exists on this paper`);
    }
    if (normalized?.schemaVersion === 2) {
      const sourceRefs = [normalized.sourceReferences.questionPaper, normalized.sourceReferences.answerKey].filter((ref): ref is string => Boolean(ref));
      if (new Set(sourceRefs).size !== sourceRefs.length) errors.push("Question-paper and answer-key document references must be distinct");
    }
    const refs = [...new Set(m.questions.flatMap((question) => question.assetReferences.map((asset) => asset.sourceDocumentId)))];
    if (refs.length) {
      const docs = await this.prisma.sourceDocument.findMany({ where: { id: { in: refs } }, select: { id: true, pageCount: true } });
      const byId = new Map(docs.map((doc) => [doc.id, doc]));
      for (const question of m.questions) for (const asset of question.assetReferences) {
        const doc = byId.get(asset.sourceDocumentId);
        if (!doc || !doc.pageCount || asset.page > doc.pageCount) errors.push(`Question ${question.originalQuestionNumber} has an invalid asset document or page`);
      }
    }
    return errors;
  }

  private async importQuestions(m: ImportManifestV1, normalized: NormalizedImport, subjectId: string, actorId: string, batchId: string, sourceDocumentId: string, answerDocumentId: string) {
    return this.prisma.$transaction(async (tx) => {
      const paper = await tx.examinationPaper.upsert({ where: { subjectId_paperYear_session_paperCode: { subjectId, paperYear: m.exam.year, session: m.exam.session, paperCode: m.paper.paperCode } }, create: { subjectId, paperYear: m.exam.year, session: m.exam.session, paperCode: m.paper.paperCode, bookletCode: m.paper.bookletCode || null, examDate: m.exam.examDate ? new Date(`${m.exam.examDate}T00:00:00.000Z`) : null, answerKeyType: normalized.answerKeyType, sourceDocumentId, answerKeyDocumentId: m.sourceDocuments.answerKeyUsesQuestionPaper ? sourceDocumentId : answerDocumentId, officialAnswerKeyRef: m.paper.answerKeyReference, scoringPolicyReference: m.paper.scoringPolicyReference, createdById: actorId }, update: {} });
      const codes = [...new Set([m.paper.bookletCode, ...(m.paper.additionalBookletCodes ?? [])].filter((code): code is string => Boolean(code)))];
      const booklets = await Promise.all(codes.map((code) => tx.paperBooklet.upsert({ where: { paperId_code: { paperId: paper.id, code } }, create: { paperId: paper.id, code }, update: {} })));
      if (normalized.scoringPolicy) {
        const policy = normalized.scoringPolicy;
        const existing = await tx.paperScoringPolicy.findUnique({ where: { paperId: paper.id } });
        if (existing) {
          if (policy.id && existing.id !== policy.id || existing.policyReference !== policy.reference || Number(existing.correctMarks) !== policy.correctMarks || Number(existing.incorrectMarks) !== policy.incorrectMarks || Number(existing.unansweredMarks) !== policy.unansweredMarks) throw new ConflictException("The supplied scoring policy does not match the existing paper policy");
        } else {
          await tx.paperScoringPolicy.create({ data: { ...(policy.id ? { id: policy.id } : {}), paperId: paper.id, correctMarks: policy.correctMarks, incorrectMarks: policy.incorrectMarks, unansweredMarks: policy.unansweredMarks, policyReference: policy.reference } });
        }
      }
      const topicCodes = [...new Set(m.questions.flatMap(question => question.topics))];
      const topics = topicCodes.length ? await tx.topic.findMany({
        where: { subjectId, code: { in: topicCodes }, archivedAt: null }, select: { id: true, code: true },
      }) : [];
      const topicsByCode = new Map(topics.map(topic => [topic.code, topic.id]));
      const bookletsByCode = new Map(booklets.map(booklet => [booklet.code, booklet.id]));
      const candidates = m.questions.map(question => ({
        question, questionId: randomUUID(), versionId: randomUUID(), metadata: normalized.questionMetadata[question.originalQuestionNumber],
      }));
      const importedAt = new Date().toISOString();

      // Group the writes to keep paper-sized imports within the transaction deadline over the SSH tunnel.
      await tx.question.createMany({ data: candidates.map(({ question, questionId }) => ({
        id: questionId, paperId: paper.id, originalQuestionNumber: question.originalQuestionNumber,
        lifecycle: QuestionLifecycle.DRAFT, sourceDisposition: QuestionSourceDisposition[question.state],
        importBatchId: batchId, createdById: actorId,
      })) });
      await tx.questionVersion.createMany({ data: candidates.map(({ question: q, questionId, versionId, metadata }) => ({
        id: versionId, questionId, version: 1, lifecycle: QuestionLifecycle.DRAFT,
        questionText: q.questionText.en, questionTextMl: q.questionText.ml, explanation: q.explanation?.en,
        explanationMl: q.explanation?.ml, originalLanguage: metadata.originalLanguage, correctOptionKey: q.correctAnswer,
        unresolvedReason: q.unresolvedReason, sourceDocumentId, sourcePage: q.questionPaperPage,
        officialAnswerKeyPage: q.answerKeyPage, officialAnswerKeyRef: m.paper.answerKeyReference,
        officialAnswerMetadata: { source: "official_import", answerKeyType: normalized.answerKeyType },
        ruleReferences: q.ruleReferences, ruleEvidence: metadata.ruleEvidence as unknown as Prisma.InputJsonValue,
        reviewEvidence: { sourceDocumentReference: metadata.sourceDocumentReference, officialSourceUrl: metadata.officialSourceUrl, importedAt, verified: false },
        assets: q.assetReferences as unknown as Prisma.InputJsonValue,
      })) });
      await tx.answerOption.createMany({ data: candidates.flatMap(({ question, versionId }) => question.options.map(option => ({
        questionVersionId: versionId, optionKey: option.key, originalOrder: option.originalOrder,
        optionText: option.text.en, optionTextMl: option.text.ml,
      }))) });
      const topicLinks = candidates.flatMap(({ question, questionId }) => [...new Set(question.topics)].map(code => {
        const topicId = topicsByCode.get(code);
        if (!topicId) throw new BadRequestException(`Question ${question.originalQuestionNumber} references an unavailable topic`);
        return { questionId, topicId };
      }));
      if (topicLinks.length) await tx.questionTopic.createMany({ data: topicLinks });
      const bookletMappings = candidates.flatMap(({ question: q, versionId, metadata }) => {
        const mappings = metadata.bookletMappings ?? booklets.map(booklet => ({
          bookletCode: booklet.code, optionOrder: [...q.options].sort((a, b) => a.originalOrder - b.originalOrder).map(option => option.key),
          officialCorrectOptionKey: q.correctAnswer, answerKeyPage: q.answerKeyPage,
        }));
        return mappings.map(mapping => {
          const paperBookletId = bookletsByCode.get(mapping.bookletCode);
          if (!paperBookletId) throw new BadRequestException(`Question ${q.originalQuestionNumber} references an unavailable booklet`);
          return { paperBookletId, questionVersionId: versionId, originalQuestionNumber: q.originalQuestionNumber,
            optionOrder: mapping.optionOrder, officialCorrectOptionKey: mapping.officialCorrectOptionKey, answerKeyPage: mapping.answerKeyPage };
        });
      });
      if (bookletMappings.length) await tx.bookletQuestionMapping.createMany({ data: bookletMappings });
      await tx.importBatch.update({ where: { id: batchId }, data: { status: ImportBatchStatus.IMPORTED, paperId: paper.id } });
      await tx.adminAuditLog.create({ data: { actorUserId: actorId, targetType: "question_import", targetRecordId: batchId, action: "question_bank.import.completed" } });
      return { paperId: paper.id };
    }, { timeout: 30_000 });
  }
}
function maxQuestions() { const value = Number(process.env.IMPORT_MAX_QUESTIONS ?? 500); if (!Number.isInteger(value) || value < 1 || value > 5000) throw new BadRequestException("IMPORT_MAX_QUESTIONS is invalid"); return value; }
function cleanProvenance(input: ImportManifestV1["sourceDocuments"]["questionPaper"]) { return { ...input, permissionEvidenceRef: input.permissionEvidenceRef ?? undefined }; }
