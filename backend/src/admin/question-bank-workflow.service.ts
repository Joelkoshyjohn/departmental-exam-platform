import { BadRequestException, ConflictException, HttpException, Injectable, NotFoundException, UnprocessableEntityException } from "@nestjs/common";
import { QuestionAccessTier, QuestionLifecycle, QuestionReviewEventAction, QuestionReviewStatus, QuestionSourceDisposition } from "../generated/prisma/client";
import { AuthenticatedUser } from "../auth/auth.types";
import { PrismaService } from "../prisma/prisma.service";
import { BulkQuestionIdsDto, PaperReviewActionDto, PublishQuestionDto, RejectQuestionDto, ReviewCommentDto, WithdrawDto } from "./question-bank-workflow.dto";

const sourceEvidenceSelect = { id: true, originalFileName: true, mimeType: true, sha256: true, pageCount: true, metadata: true, provenance: true, sourceOwner: true, reproductionPermissionStatus: true, permissionEvidenceRef: true, sourceReference: true, createdAt: true };
const currentVersionInclude = {
  options: { orderBy: { originalOrder: "asc" as const } },
  bookletMappings: { include: { paperBooklet: true } },
  sourceDocument: { select: sourceEvidenceSelect },
  reviewEvents: { orderBy: { createdAt: "asc" as const }, include: { actor: { select: { id: true, name: true, role: true } } } },
};
const questionWithCurrentVersion = {
  paper: { include: { scoringPolicy: true, sourceDocument: { select: sourceEvidenceSelect }, answerKeyDocument: { select: sourceEvidenceSelect }, booklets: true, subject: { include: { exam: true } } } },
  versions: { orderBy: { version: "desc" as const }, take: 1, include: currentVersionInclude },
};

@Injectable()
export class QuestionBankWorkflowService {
  constructor(private readonly prisma: PrismaService) {}

  async reviewPapers(page = 1, search?: string) {
    const where = { archivedAt: null, ...(search ? { paperCode: { contains: search, mode: "insensitive" as const } } : {}) };
    const papers = await this.prisma.examinationPaper.findMany({ where, skip: (page - 1) * 50, take: 50,
        orderBy: [{ paperYear: "desc" }, { id: "asc" }],
        include: { subject: { include: { exam: true } }, questions: {
          where: { archivedAt: null }, select: { lifecycle: true, sourceDisposition: true, versions: {
            orderBy: { version: "desc" }, take: 1, select: { lifecycle: true },
          } },
        } },
      });
    const total = await this.prisma.examinationPaper.count({ where });
    return { total, page, pageSize: 50, items: papers.map(paper => {
      const count = (state: QuestionLifecycle) => paper.questions.filter(q => q.versions[0]?.lifecycle === state && (state !== QuestionLifecycle.PUBLISHED || q.lifecycle === QuestionLifecycle.PUBLISHED)).length;
      return { id: paper.id, paperCode: paper.paperCode, paperYear: paper.paperYear, session: paper.session,
        examName: paper.subject.exam.name, subjectName: paper.subject.name,
        total: paper.questions.length, draft: count(QuestionLifecycle.DRAFT), validated: count(QuestionLifecycle.VALIDATED),
        pending: count(QuestionLifecycle.PENDING_REVIEW), approved: count(QuestionLifecycle.APPROVED), published: count(QuestionLifecycle.PUBLISHED),
        deleted: paper.questions.filter(q => q.sourceDisposition === QuestionSourceDisposition.DELETED).length,
        unresolved: paper.questions.filter(q => q.sourceDisposition === QuestionSourceDisposition.UNRESOLVED).length };
    }) };
  }

  async paperReviewAction(paperId: string, dto: PaperReviewActionDto, actor: AuthenticatedUser) {
    const results: { questionId: string; number: string; status: "success" | "failed" | "skipped"; reason?: string }[] = [];
    await this.processPaperAction(paperId, dto, actor, event => {
      if (event.type === "result") results.push(event.result);
    });
    return { paperId, action: dto.action, results, success: results.filter(r => r.status === "success").length,
      failed: results.filter(r => r.status === "failed").length, skipped: results.filter(r => r.status === "skipped").length };
  }

  async paperReviewActionStream(paperId: string, dto: PaperReviewActionDto, actor: AuthenticatedUser, write: (event: any) => void) {
    const results: { questionId: string; number: string; status: "success" | "failed" | "skipped"; reason?: string }[] = [];
    await this.processPaperAction(paperId, dto, actor, event => {
      if (event.type === "result") results.push(event.result);
      write(event);
    });
    write({ type: "complete", paperId, action: dto.action, results, success: results.filter(r => r.status === "success").length,
      failed: results.filter(r => r.status === "failed").length, skipped: results.filter(r => r.status === "skipped").length });
  }

  private async processPaperAction(paperId: string, dto: PaperReviewActionDto, actor: AuthenticatedUser, emit: (event: any) => void) {
    if (dto.action === "publish" && !dto.accessTier) throw new BadRequestException("Choose a publication access tier");
    const paper = await this.prisma.examinationPaper.findUnique({ where: { id: paperId }, select: { archivedAt: true } });
    if (!paper || paper.archivedAt) throw new NotFoundException("Paper not found");
    const questions = await this.prisma.question.findMany({ where: { paperId, archivedAt: null },
      orderBy: { originalQuestionNumber: "asc" }, select: { id: true, originalQuestionNumber: true, sourceDisposition: true,
        versions: { orderBy: { version: "desc" }, take: 1, select: { lifecycle: true } } } });
    const required = { validate: "DRAFT", submit: "VALIDATED", approve: "PENDING_REVIEW", publish: "APPROVED" }[dto.action];
    const results: { questionId: string; number: string; status: "success" | "failed" | "skipped"; reason?: string }[] = [];
    emit({ type: "start", paperId, action: dto.action, total: questions.length });
    // Bounded concurrency protects the shared connection pool. Each existing operation
    // rechecks state, evidence and actor inside its own audited transaction.
    for (const question of questions) {
      const base = { questionId: question.id, number: question.originalQuestionNumber };
      if (question.sourceDisposition !== QuestionSourceDisposition.ACTIVE || question.versions[0]?.lifecycle !== required) {
        const result = { ...base, status: "skipped" as const, reason: question.sourceDisposition === QuestionSourceDisposition.UNRESOLVED ? "Unresolved source question" : question.sourceDisposition === QuestionSourceDisposition.DELETED ? "Officially deleted source question" : `Requires ${required}` };
        results.push(result); emit({ type: "result", paperId, result, done: results.length, total: questions.length });
        continue;
      }
      try {
        if (dto.action === "validate") await this.validate(question.id, actor);
        else if (dto.action === "submit") await this.submit(question.id, actor);
        else if (dto.action === "approve") await this.approve(question.id, actor);
        else await this.publishQuestion(question.id, { accessTier: dto.accessTier! }, actor);
        const result = { ...base, status: "success" as const };
        results.push(result); emit({ type: "result", paperId, result, done: results.length, total: questions.length });
      } catch (error) {
        const response = error instanceof HttpException ? error.getResponse() : null;
        const details = response && typeof response === "object" && "errors" in response && Array.isArray(response.errors) ? response.errors.filter((item): item is string => typeof item === "string").join("; ") : null;
        const result = { ...base, status: "failed" as const, reason: details || (error instanceof HttpException ? error.message : "Operation failed. Refresh the paper before retrying.") };
        results.push(result); emit({ type: "result", paperId, result, done: results.length, total: questions.length });
      }
    }
  }

  async pendingQueue(query: { page?: number; pageSize?: number; search?: string; paperId?: string; importedDrafts?: boolean }) {
    const page = Math.max(1, query.page ?? 1); const pageSize = Math.min(100, Math.max(1, query.pageSize ?? 25));
    const lifecycle = query.importedDrafts ? QuestionLifecycle.DRAFT : QuestionLifecycle.PENDING_REVIEW;
    const filter = { contains: query.search, mode: "insensitive" as const };
    const where = { versions: { some: { lifecycle } }, archivedAt: null,
      ...(query.importedDrafts ? { importBatchId: { not: null }, lifecycle: QuestionLifecycle.DRAFT } : {}),
      ...(query.paperId ? { paperId: query.paperId } : {}),
      ...(query.search ? { OR: [{ originalQuestionNumber: filter }, { paper: { paperCode: filter } },
        { versions: { some: { lifecycle, OR: [{ questionText: filter }, { questionTextMl: filter }] } } }] } : {}),
    };
    const items = await this.prisma.question.findMany({ where, orderBy: { updatedAt: "asc" }, skip: (page - 1) * pageSize, take: pageSize, include: questionWithCurrentVersion });
    const total = await this.prisma.question.count({ where });
    return { items, page, pageSize, total, pageCount: Math.ceil(total / pageSize) };
  }

  async details(questionId: string) {
    const question = await this.getQuestion(questionId);
    const version = question.versions[0];
    if (!version) throw new NotFoundException("Question version not found");
    return { ...question, currentVersion: version, versions: undefined, explanationAvailability: version.explanation || version.explanationMl ? "AVAILABLE" : "UNAVAILABLE" };
  }

  async paperDetails(paperId: string) {
    const paper = await this.prisma.examinationPaper.findUnique({ where: { id: paperId }, include: { scoringPolicy: true, sourceDocument: { select: sourceEvidenceSelect }, answerKeyDocument: { select: sourceEvidenceSelect }, booklets: true, questions: { where: { archivedAt: null }, orderBy: { originalQuestionNumber: "asc" }, include: questionWithCurrentVersion } } });
    if (!paper || paper.archivedAt) throw new NotFoundException("Paper not found");
    return { ...paper, questions: paper.questions.map((question) => ({ ...question, currentVersion: question.versions[0] ?? null, versions: undefined, explanationAvailability: question.versions[0]?.explanation || question.versions[0]?.explanationMl ? "AVAILABLE" : "UNAVAILABLE" })) };
  }

  async sourceComparison(questionId: string) {
    const detail = await this.details(questionId); const version = detail.currentVersion;
    return { questionId, paperId: detail.paperId, question: { originalQuestionNumber: detail.originalQuestionNumber, sourceDisposition: detail.sourceDisposition, text: { en: version.questionText, ml: version.questionTextMl }, options: version.options, officialAnswerKeyRef: version.officialAnswerKeyRef, sourcePage: version.sourcePage, answerKeyPage: version.officialAnswerKeyPage }, sourceDocuments: { question: version.sourceDocument, answerKey: detail.paper.answerKeyDocument }, authorizedDownloadRoutes: [version.sourceDocument?.id, detail.paper.answerKeyDocument?.id].filter(Boolean).map((id) => `/admin/question-bank/documents/${id}`) };
  }

  async validate(questionId: string, actor: AuthenticatedUser) {
    return this.transition(questionId, QuestionLifecycle.DRAFT, QuestionLifecycle.VALIDATED, QuestionReviewEventAction.VALIDATED, actor);
  }
  async submit(questionId: string, actor: AuthenticatedUser) {
    return this.transition(questionId, QuestionLifecycle.VALIDATED, QuestionLifecycle.PENDING_REVIEW, QuestionReviewEventAction.SUBMITTED, actor);
  }

  async approve(questionId: string, actor: AuthenticatedUser, comment?: string) {
    const question = await this.getQuestion(questionId);
    const version = question.versions[0];
    if (!version || ![QuestionLifecycle.PENDING_REVIEW, QuestionLifecycle.PUBLISHED].includes(question.lifecycle) || version.lifecycle !== QuestionLifecycle.PENDING_REVIEW) throw new ConflictException("Only a question pending review can be approved");
    if ((version.createdById ?? question.createdById) === actor.id) throw new ConflictException("Content preparers cannot approve their own questions");
    this.assertPublishable(question, version);
    await this.prisma.$transaction(async (tx) => {
      const verifiedAt = new Date();
      const evidenceSnapshot = (source: any) => source ? { id: source.id, sha256: source.sha256, sourceReference: source.sourceReference, provenance: source.provenance, sourceOwner: source.sourceOwner, reproductionPermissionStatus: source.reproductionPermissionStatus, permissionEvidenceRef: source.permissionEvidenceRef } : null;
      const changed = await tx.questionVersion.updateMany({ where: { id: version.id, lifecycle: QuestionLifecycle.PENDING_REVIEW }, data: { lifecycle: QuestionLifecycle.APPROVED, reviewStatus: QuestionReviewStatus.VERIFIED, reviewedAt: verifiedAt, reviewedById: actor.id, sourceVerifiedAt: verifiedAt, answerVerifiedAt: version.correctOptionKey ? verifiedAt : null, translationVerifiedAt: verifiedAt, reviewEvidence: { imported: version.reviewEvidence, verified: { verifiedAt: verifiedAt.toISOString(), reviewerUserId: actor.id, questionSource: evidenceSnapshot(version.sourceDocument), answerKeySource: evidenceSnapshot(question.paper.answerKeyDocument) } } as never } });
      if (changed.count !== 1) throw new ConflictException("Question changed while approval was being recorded");
      if (question.lifecycle === QuestionLifecycle.PENDING_REVIEW) await this.moveQuestion(tx, question.id, QuestionLifecycle.PENDING_REVIEW, QuestionLifecycle.APPROVED);
      await this.event(tx, version.id, actor.id, QuestionReviewEventAction.APPROVED, QuestionLifecycle.PENDING_REVIEW, QuestionLifecycle.APPROVED, comment);
      await this.audit(tx, actor.id, question.id, "question_bank.question.approved");
    }, { timeout: 30_000, maxWait: 30_000 });
    return this.getQuestion(questionId);
  }

  async reject(questionId: string, dto: RejectQuestionDto, actor: AuthenticatedUser) {
    const reason = dto.reason.trim();
    if (!reason) throw new BadRequestException("A rejection reason is required");
    const question = await this.getQuestion(questionId); const version = question.versions[0];
    if (!version || ![QuestionLifecycle.PENDING_REVIEW, QuestionLifecycle.PUBLISHED].includes(question.lifecycle) || version.lifecycle !== QuestionLifecycle.PENDING_REVIEW) throw new ConflictException("Only a question pending review can be rejected");
    if ((version.createdById ?? question.createdById) === actor.id) throw new ConflictException("Content preparers cannot review their own questions");
    await this.prisma.$transaction(async (tx) => {
      const changed = await tx.questionVersion.updateMany({ where: { id: version.id, lifecycle: QuestionLifecycle.PENDING_REVIEW }, data: { lifecycle: QuestionLifecycle.DRAFT, reviewStatus: QuestionReviewStatus.REJECTED, reviewedAt: new Date(), reviewedById: actor.id } });
      if (changed.count !== 1) throw new ConflictException("Question changed while rejection was being recorded");
      if (question.lifecycle === QuestionLifecycle.PENDING_REVIEW) await this.moveQuestion(tx, question.id, QuestionLifecycle.PENDING_REVIEW, QuestionLifecycle.DRAFT);
      await this.event(tx, version.id, actor.id, QuestionReviewEventAction.REJECTED, QuestionLifecycle.PENDING_REVIEW, QuestionLifecycle.DRAFT, dto.comment, reason);
      await this.audit(tx, actor.id, question.id, "question_bank.question.rejected");
    }, { timeout: 30_000, maxWait: 30_000 });
    return this.getQuestion(questionId);
  }

  async comment(questionId: string, dto: ReviewCommentDto, actor: AuthenticatedUser) {
    const question = await this.getQuestion(questionId); const version = question.versions[0];
    if (!version || [QuestionLifecycle.PUBLISHED, QuestionLifecycle.WITHDRAWN, QuestionLifecycle.SUPERSEDED].includes(version.lifecycle)) throw new ConflictException("Review comments cannot be added to this lifecycle state");
    const event = await this.prisma.questionReviewEvent.create({ data: { questionVersionId: version.id, actorUserId: actor.id, action: QuestionReviewEventAction.COMMENTED, fromLifecycle: question.lifecycle, toLifecycle: question.lifecycle, comment: dto.comment.trim() } });
    await this.audit(this.prisma, actor.id, questionId, "question_bank.review.comment_added");
    return event;
  }

  async bulkValidate(dto: BulkQuestionIdsDto, actor: AuthenticatedUser) { return this.bulk(dto.questionIds, (id) => this.validate(id, actor)); }
  async bulkApprove(dto: BulkQuestionIdsDto, actor: AuthenticatedUser) { return this.bulk(dto.questionIds, (id) => this.approve(id, actor)); }

  async publishQuestion(questionId: string, dto: PublishQuestionDto, actor: AuthenticatedUser) {
    const question = await this.getQuestion(questionId); const version = question.versions[0];
    if (!version || ![QuestionLifecycle.APPROVED, QuestionLifecycle.PUBLISHED].includes(question.lifecycle) || version.lifecycle !== QuestionLifecycle.APPROVED) throw new ConflictException("Only an approved question can be published");
    this.assertPublishable(question, version);
    try {
      await this.prisma.$transaction(async (tx) => {
      await this.publishVersion(tx, question, version, dto.accessTier, actor);
      }, { timeout: 30_000, maxWait: 30_000 });
      return this.getQuestion(questionId);
    } catch (error) { if (transactionConflict(error)) throw new ConflictException("Publication changed concurrently"); throw error; }
  }

  async publishPaper(paperId: string, dto: PublishQuestionDto, actor: AuthenticatedUser) {
    try { return await this.prisma.$transaction(async (tx) => {
      const paper = await tx.examinationPaper.findUnique({ where: { id: paperId }, include: { questions: { where: { archivedAt: null }, orderBy: { originalQuestionNumber: "asc" }, include: questionWithCurrentVersion } } });
      if (!paper || paper.archivedAt) throw new NotFoundException("Paper not found");
      if (!paper.questions.length) throw new ConflictException("A paper without questions cannot be published");
      for (const question of paper.questions) {
        const version = question.versions[0];
        const approvedCorrection = question.lifecycle === QuestionLifecycle.PUBLISHED && Boolean(version?.correctionOfVersionId);
        if (!version || (!approvedCorrection && question.lifecycle !== QuestionLifecycle.APPROVED) || version.lifecycle !== QuestionLifecycle.APPROVED) throw new ConflictException(`Question ${question.originalQuestionNumber} is not approved`);
        this.assertPublishable(question, version);
      }
      for (const question of paper.questions) await this.publishVersion(tx, question, question.versions[0], dto.accessTier, actor);
      await this.audit(tx, actor.id, paper.id, "question_bank.paper.published");
      return { paperId, publishedQuestionCount: paper.questions.length, accessTier: dto.accessTier };
    }, { timeout: 30_000, maxWait: 30_000 }); } catch (error) { if (transactionConflict(error)) throw new ConflictException("Publication changed concurrently"); throw error; }
  }

  async withdrawQuestion(questionId: string, dto: WithdrawDto, actor: AuthenticatedUser) {
    return this.prisma.$transaction(async (tx) => {
      const question = await this.getQuestion(questionId, tx);
      const version = await tx.questionVersion.findFirst({ where: { questionId, lifecycle: QuestionLifecycle.PUBLISHED } });
      if (!version || question.lifecycle !== QuestionLifecycle.PUBLISHED) throw new ConflictException("Only a published question can be withdrawn");
      const changed = await tx.question.updateMany({ where: { id: question.id, lifecycle: QuestionLifecycle.PUBLISHED }, data: { lifecycle: QuestionLifecycle.WITHDRAWN, withdrawnAt: new Date() } });
      if (changed.count !== 1) throw new ConflictException("Question changed while withdrawal was being recorded");
      await this.event(tx, version.id, actor.id, QuestionReviewEventAction.WITHDRAWN, QuestionLifecycle.PUBLISHED, QuestionLifecycle.WITHDRAWN, dto.reason.trim());
      await this.audit(tx, actor.id, question.id, "question_bank.question.withdrawn");
      return { id: question.id, lifecycle: QuestionLifecycle.WITHDRAWN };
    }, { timeout: 30_000, maxWait: 30_000 });
  }

  async withdrawPaper(paperId: string, dto: WithdrawDto, actor: AuthenticatedUser) {
    return this.prisma.$transaction(async (tx) => {
      const questions = await tx.question.findMany({ where: { paperId, lifecycle: QuestionLifecycle.PUBLISHED, archivedAt: null }, include: { versions: { where: { lifecycle: QuestionLifecycle.PUBLISHED }, take: 1 } } });
      if (!questions.length) throw new ConflictException("Paper has no published questions");
      for (const question of questions) {
        const version = question.versions[0];
        const changed = await tx.question.updateMany({ where: { id: question.id, lifecycle: QuestionLifecycle.PUBLISHED }, data: { lifecycle: QuestionLifecycle.WITHDRAWN, withdrawnAt: new Date() } });
        if (changed.count !== 1 || version?.lifecycle !== QuestionLifecycle.PUBLISHED) throw new ConflictException("Paper publication changed during withdrawal");
        await this.event(tx, version.id, actor.id, QuestionReviewEventAction.WITHDRAWN, QuestionLifecycle.PUBLISHED, QuestionLifecycle.WITHDRAWN, dto.reason.trim());
      }
      await this.audit(tx, actor.id, paperId, "question_bank.paper.withdrawn");
      return { paperId, withdrawnQuestionCount: questions.length };
    });
  }

  async adminPreview(paperId: string, accessTier?: QuestionAccessTier, bookletCode?: string) {
    const paper = await this.prisma.examinationPaper.findUnique({ where: { id: paperId }, include: { questions: { where: { lifecycle: QuestionLifecycle.PUBLISHED, archivedAt: null, sourceDisposition: QuestionSourceDisposition.ACTIVE }, orderBy: { originalQuestionNumber: "asc" }, include: { versions: { where: { lifecycle: QuestionLifecycle.PUBLISHED }, orderBy: { version: "desc" }, take: 1, include: { options: { orderBy: { originalOrder: "asc" } }, bookletMappings: { include: { paperBooklet: true } } } } } } } });
    if (!paper) throw new NotFoundException("Paper not found");
    return buildPreview(paper, accessTier, bookletCode);
  }

  async publicFreePreview(paperId: string, bookletCode?: string) {
    const paper = await this.prisma.examinationPaper.findUnique({ where: { id: paperId }, include: { questions: { where: { lifecycle: QuestionLifecycle.PUBLISHED, archivedAt: null, sourceDisposition: QuestionSourceDisposition.ACTIVE }, orderBy: { originalQuestionNumber: "asc" }, include: { versions: { where: { lifecycle: QuestionLifecycle.PUBLISHED, accessTier: QuestionAccessTier.FREE_SAMPLE }, orderBy: { version: "desc" }, take: 1, include: { options: { orderBy: { originalOrder: "asc" } }, bookletMappings: { include: { paperBooklet: true } } } } } } } });
    if (!paper) throw new NotFoundException("Paper not found");
    return buildPreview(paper, QuestionAccessTier.FREE_SAMPLE, bookletCode);
  }

  private async transition(questionId: string, from: QuestionLifecycle, to: QuestionLifecycle, action: QuestionReviewEventAction, actor: AuthenticatedUser) {
    const question = await this.getQuestion(questionId); const version = question.versions[0];
    if (!version || ![from, QuestionLifecycle.PUBLISHED].includes(question.lifecycle) || version.lifecycle !== from || question.lifecycle === QuestionLifecycle.PUBLISHED && !version.correctionOfVersionId) throw new ConflictException(`Question cannot transition from ${question.lifecycle} to ${to}`);
    if (to === QuestionLifecycle.VALIDATED) this.assertPublishable(question, version);
    await this.prisma.$transaction(async (tx) => {
      const changed = await tx.questionVersion.updateMany({ where: { id: version.id, lifecycle: from }, data: { lifecycle: to, ...(to === QuestionLifecycle.PENDING_REVIEW ? { reviewStatus: QuestionReviewStatus.PENDING_REVIEW } : to === QuestionLifecycle.VALIDATED ? { reviewStatus: QuestionReviewStatus.UNREVIEWED, reviewedAt: null, reviewedById: null, sourceVerifiedAt: null, answerVerifiedAt: null, translationVerifiedAt: null } : {}) } });
      if (changed.count !== 1) throw new ConflictException("Question changed during lifecycle transition");
      if (question.lifecycle === from) await this.moveQuestion(tx, question.id, from, to);
      await this.event(tx, version.id, actor.id, action, from, to);
      await this.audit(tx, actor.id, question.id, `question_bank.question.${action.toLowerCase()}`);
    }, { timeout: 30_000, maxWait: 30_000 });
    return this.getQuestion(questionId);
  }

  private assertPublishable(question: any, version: any): void {
    const errors: string[] = [];
    if (question.sourceDisposition === QuestionSourceDisposition.UNRESOLVED) errors.push("Question source disposition is unresolved");
    if (question.sourceDisposition === QuestionSourceDisposition.ACTIVE) {
      if (!version.questionText?.trim() || !version.questionTextMl?.trim()) errors.push("English and Malayalam question text are required");
      if (!version.originalLanguage) errors.push("Original question language is required");
      if (version.options.length !== 4 || new Set(version.options.map((option: any) => option.optionKey)).size !== 4 || new Set(version.options.map((option: any) => option.originalOrder)).size !== 4 || version.options.some((option: any) => !option.optionText?.trim() || !option.optionTextMl?.trim())) errors.push("Four bilingual answer options with original order are required");
      if (!version.correctOptionKey || !version.options.some((option: any) => option.optionKey === version.correctOptionKey)) errors.push("An official answer matching one of the options is required");
      if (question.paper.answerKeyType === "NONE") errors.push("The paper has no official answer key");
      if (!question.paper.scoringPolicy || ![question.paper.scoringPolicy.correctMarks, question.paper.scoringPolicy.incorrectMarks, question.paper.scoringPolicy.unansweredMarks].every((value: any) => Number.isFinite(Number(value)))) errors.push("A valid paper scoring policy is required");
      if (!question.paper.officialAnswerKeyRef || !version.officialAnswerKeyRef || !question.paper.answerKeyDocument) errors.push("Official answer-key source and reference are required");
      else this.checkSourceEvidence(question.paper.answerKeyDocument, "Official answer-key", errors);
      if (!Number.isInteger(version.officialAnswerKeyPage) || version.officialAnswerKeyPage < 1 || version.officialAnswerKeyPage > (question.paper.answerKeyDocument?.pageCount ?? 0)) errors.push("Official answer-key page reference is invalid");
    } else if (version.correctOptionKey) errors.push("Deleted questions cannot contain a correct answer");
    if (!version.sourceDocument || !Number.isInteger(version.sourcePage) || version.sourcePage < 1 || version.sourcePage > (version.sourceDocument.pageCount ?? 0)) errors.push("Question source document and valid source page are required");
    if (version.sourceDocument) this.checkSourceEvidence(version.sourceDocument, "Question", errors);
    for (const mapping of version.bookletMappings) {
      const order = mapping.optionOrder;
      if (!Array.isArray(order) || order.length !== 4 || new Set(order).size !== 4 || order.some((key) => !version.options.some((option: any) => option.optionKey === key))) errors.push(`Booklet ${mapping.paperBooklet.code} has invalid option ordering`);
      if (question.sourceDisposition === QuestionSourceDisposition.ACTIVE && (!mapping.officialCorrectOptionKey || !order.includes(mapping.officialCorrectOptionKey))) errors.push(`Booklet ${mapping.paperBooklet.code} has no valid official answer`);
      if (question.sourceDisposition === QuestionSourceDisposition.ACTIVE && (!Number.isInteger(mapping.answerKeyPage) || mapping.answerKeyPage < 1 || mapping.answerKeyPage > (question.paper.answerKeyDocument?.pageCount ?? 0))) errors.push(`Booklet ${mapping.paperBooklet.code} has an invalid answer-key page`);
    }
    const configuredBooklets = question.paper.booklets ?? [];
    if (question.sourceDisposition === QuestionSourceDisposition.ACTIVE && configuredBooklets.length) {
      const mapped = new Set(version.bookletMappings.map((mapping: any) => mapping.paperBookletId));
      if (mapped.size !== configuredBooklets.length || configuredBooklets.some((booklet: any) => !mapped.has(booklet.id))) errors.push("Every configured paper booklet needs an explicit option and official-answer mapping");
    }
    if (errors.length) throw new UnprocessableEntityException({ message: "Question is not ready for review or publication", errors });
  }

  private checkSourceEvidence(document: any, label: string, errors: string[]) {
    if (!document || !document.provenance?.trim() || !document.sourceOwner?.trim()) errors.push(`${label} source provenance is incomplete`);
    if (document?.reproductionPermissionStatus !== "CONFIRMED" || !document.permissionEvidenceRef?.trim()) errors.push(`${label} reproduction permission is not confirmed with evidence`);
  }

  private async publishVersion(tx: any, question: any, version: any, accessTier: QuestionAccessTier, actor: AuthenticatedUser) {
    if (question.lifecycle === QuestionLifecycle.PUBLISHED) {
      const previous = await tx.questionVersion.updateMany({ where: { questionId: question.id, lifecycle: QuestionLifecycle.PUBLISHED }, data: { lifecycle: QuestionLifecycle.SUPERSEDED } });
      if (previous.count !== 1) throw new ConflictException("Active published version changed during correction publication");
      await this.event(tx, version.correctionOfVersionId, actor.id, QuestionReviewEventAction.SUPERSEDED, QuestionLifecycle.PUBLISHED, QuestionLifecycle.SUPERSEDED);
    }
    const changedVersion = await tx.questionVersion.updateMany({ where: { id: version.id, lifecycle: QuestionLifecycle.APPROVED }, data: { lifecycle: QuestionLifecycle.PUBLISHED, accessTier, publishedAt: new Date() } });
    if (changedVersion.count !== 1) throw new ConflictException("Question was published concurrently or is no longer approved");
    const changedQuestion = await tx.question.updateMany({ where: { id: question.id, lifecycle: question.lifecycle }, data: { lifecycle: QuestionLifecycle.PUBLISHED } });
    if (changedQuestion.count !== 1) throw new ConflictException("Question lifecycle changed during publication");
    await this.event(tx, version.id, actor.id, QuestionReviewEventAction.PUBLISHED, QuestionLifecycle.APPROVED, QuestionLifecycle.PUBLISHED, accessTier);
    await this.audit(tx, actor.id, question.id, "question_bank.question.published");
  }

  private async moveQuestion(tx: any, id: string, from: QuestionLifecycle, to: QuestionLifecycle) {
    const changed = await tx.question.updateMany({ where: { id, lifecycle: from }, data: { lifecycle: to } });
    if (changed.count !== 1) throw new ConflictException("Question changed during lifecycle transition");
  }
  private async getQuestion(id: string, db: any = this.prisma) {
    const question = await db.question.findUnique({ where: { id }, include: questionWithCurrentVersion });
    if (!question || question.archivedAt) throw new NotFoundException("Question not found");
    return question;
  }
  private async event(db: any, versionId: string, actorId: string, action: QuestionReviewEventAction, from?: QuestionLifecycle, to?: QuestionLifecycle, comment?: string, rejectionReason?: string) {
    return db.questionReviewEvent.create({ data: { questionVersionId: versionId, actorUserId: actorId, action, fromLifecycle: from, toLifecycle: to, comment: comment?.trim() || undefined, rejectionReason: rejectionReason?.trim() || undefined } });
  }
  private async audit(db: any, actorUserId: string, targetRecordId: string, action: string) {
    return db.adminAuditLog.create({ data: { actorUserId, targetType: "question_bank", targetRecordId, action }, select: { id: true } });
  }
  private async bulk(ids: string[], operation: (id: string) => Promise<unknown>) {
    const unique = [...new Set(ids)];
    return { results: await Promise.all(unique.map(async (id) => { try { await operation(id); return { questionId: id, eligible: true }; } catch (error) { return { questionId: id, eligible: false, reason: error instanceof Error ? error.message : "Operation failed" }; } })) };
  }

}

function buildPreview(paper: any, accessTier?: QuestionAccessTier, bookletCode?: string) {
  const questions = paper.questions.flatMap((question: any) => {
    const version = question.versions[0];
    if (!version || accessTier && version.accessTier !== accessTier) return [];
    const mapping = version.bookletMappings.find((item: any) => !bookletCode || item.paperBooklet.code === bookletCode);
    if (bookletCode && !mapping) return [];
    const order: string[] = mapping?.optionOrder ?? version.options.sort((a: any, b: any) => a.originalOrder - b.originalOrder).map((option: any) => option.optionKey);
    const byKey = new Map(version.options.map((option: any) => [option.optionKey, option]));
    return [{ questionId: question.id, questionVersionId: version.id, originalQuestionNumber: question.originalQuestionNumber, originalLanguage: version.originalLanguage, questionText: { en: version.questionText, ml: version.questionTextMl }, options: order.map((key) => { const option = byKey.get(key) as any; return { key, en: option?.optionText, ml: option?.optionTextMl }; }), explanation: { en: version.explanation, ml: version.explanationMl, availability: version.explanation || version.explanationMl ? "AVAILABLE" : "UNAVAILABLE" }, accessTier: version.accessTier }];
  });
  return { paper: { id: paper.id, year: paper.paperYear, session: paper.session, paperCode: paper.paperCode }, bookletCode: bookletCode ?? null, questions };
}

function transactionConflict(error: unknown) { return typeof error === "object" && error !== null && "code" in error && ["P2028", "P2034", "P2002"].includes(String(error.code)); }
