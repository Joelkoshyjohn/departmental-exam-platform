import { BadRequestException, ConflictException, HttpException, Injectable, NotFoundException } from "@nestjs/common";
import { QuestionLifecycle, QuestionReportStatus } from "../generated/prisma/client";
import { AuthenticatedUser } from "../auth/auth.types";
import { EmailService } from "../auth/email.service";
import { PrismaService } from "../prisma/prisma.service";
import { CreateCorrectionDto, CreateReportDto, ResolveReportDto } from "./question-corrections.dto";
import { SubscriptionEntitlementService } from "../subscriptions/entitlement.service";

@Injectable()
export class QuestionCorrectionsService {
  constructor(private readonly prisma: PrismaService, private readonly email: EmailService, private readonly entitlements: SubscriptionEntitlementService) {}

  async report(questionId: string, dto: CreateReportDto, user: AuthenticatedUser) {
    const version = await this.prisma.questionVersion.findUnique({ where: { id: dto.versionId }, select: { id: true, questionId: true, lifecycle: true, accessTier: true, question: { select: { lifecycle: true, archivedAt: true, paper: { select: { subject: { select: { examId: true } } } } } } } });
    if (!version || version.questionId !== questionId || version.lifecycle !== QuestionLifecycle.PUBLISHED || version.question.lifecycle !== QuestionLifecycle.PUBLISHED || version.question.archivedAt || !version.accessTier || !(await this.entitlements.canAccess(user.id, version.accessTier, version.question.paper.subject.examId))) throw new NotFoundException("Accessible question version not found");
    const since = new Date(Date.now() - 60 * 60_000);
    try {
      const report = await this.prisma.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${user.id}))`;
        if (await tx.questionErrorReport.count({ where: { customerId: user.id, submittedAt: { gte: since } } }) >= 5) throw new HttpException("Report limit reached", 429);
        return tx.questionErrorReport.create({ data: { customerId: user.id, questionId, questionVersionId: dto.versionId, reason: dto.reason, detail: dto.detail?.trim() || null }, select: { id: true, questionId: true, questionVersionId: true, reason: true, status: true, submittedAt: true } });
      }, { timeout: 30_000, maxWait: 30_000 });
      const admins = await this.prisma.user.findMany({ where: { role: { in: ["ADMIN", "SUPER_ADMIN"] }, emailVerifiedAt: { not: null } }, select: { email: true } });
      await Promise.allSettled(admins.map(({ email }) => this.email.sendQuestionReportNotice(email, report.id, report.reason)));
      return report;
    } catch (error) { if (uniqueConflict(error)) throw new ConflictException("A report for this question version already exists"); throw error; }
  }

  async ownReports(user: AuthenticatedUser, page: number, pageSize: number) {
    const where = { customerId: user.id };
    const [items, total] = await this.prisma.$transaction([this.prisma.questionErrorReport.findMany({ where, orderBy: { submittedAt: "desc" }, skip: (page - 1) * pageSize, take: pageSize, select: { id: true, questionId: true, questionVersionId: true, reason: true, detail: true, status: true, resolutionComment: true, submittedAt: true, resolvedAt: true } }), this.prisma.questionErrorReport.count({ where })]);
    return { items, total, page, pageSize };
  }

  async ownReport(id: string, user: AuthenticatedUser) {
    const report = await this.prisma.questionErrorReport.findFirst({ where: { id, customerId: user.id }, select: { id: true, questionId: true, questionVersionId: true, reason: true, detail: true, status: true, resolutionComment: true, submittedAt: true, resolvedAt: true } });
    if (!report) throw new NotFoundException("Report not found");
    return report;
  }

  async queue(page: number, pageSize: number, status?: QuestionReportStatus, search?: string) {
    const where = { ...(status ? { status } : {}), ...(search ? { OR: [{ detail: { contains: search, mode: "insensitive" as const } }, { question: { originalQuestionNumber: { contains: search, mode: "insensitive" as const } } }] } : {}) };
    const [items, total] = await this.prisma.$transaction([this.prisma.questionErrorReport.findMany({ where, orderBy: { submittedAt: "desc" }, skip: (page - 1) * pageSize, take: pageSize, include: { customer: { select: { id: true, name: true, email: true } }, question: { select: { id: true, originalQuestionNumber: true, paperId: true } } } }), this.prisma.questionErrorReport.count({ where })]);
    return { items, total, page, pageSize };
  }

  async reportDetails(id: string) {
    const report = await this.prisma.questionErrorReport.findUnique({ where: { id }, include: { customer: { select: { id: true, name: true, email: true } }, resolvedBy: { select: { id: true, name: true } }, question: { select: { id: true, originalQuestionNumber: true, paperId: true } } } });
    if (!report) throw new NotFoundException("Report not found");
    return report;
  }

  async resolve(id: string, dto: ResolveReportDto, actor: AuthenticatedUser) {
    if (dto.status === QuestionReportStatus.OPEN || dto.status !== QuestionReportStatus.UNDER_REVIEW && !dto.comment?.trim()) throw new BadRequestException("A final resolution requires a comment");
    return this.prisma.$transaction(async (tx) => {
      const changed = await tx.questionErrorReport.updateMany({ where: { id, status: { in: [QuestionReportStatus.OPEN, QuestionReportStatus.UNDER_REVIEW] } }, data: { status: dto.status, resolutionComment: dto.comment?.trim() || null, resolvedById: actor.id, reviewedAt: new Date(), resolvedAt: dto.status === QuestionReportStatus.UNDER_REVIEW ? null : new Date() } });
      if (changed.count !== 1) throw new ConflictException("Report is missing or already closed");
      await tx.adminAuditLog.create({ data: { actorUserId: actor.id, targetType: "question_report", targetRecordId: id, action: `question_bank.report.${dto.status.toLowerCase()}` } });
      return tx.questionErrorReport.findUniqueOrThrow({ where: { id } });
    });
  }

  async createCorrection(questionId: string, dto: CreateCorrectionDto, actor: AuthenticatedUser) {
    try { return await this.prisma.$transaction(async (tx) => {
      const question = await tx.question.findUnique({ where: { id: questionId } });
      if (!question || question.archivedAt) throw new NotFoundException("Question not found");
      if (question.lifecycle !== QuestionLifecycle.PUBLISHED) throw new ConflictException("Only a currently published question can be corrected");
      const latest = await tx.questionVersion.findFirst({ where: { questionId }, orderBy: { version: "desc" }, include: { options: true, bookletMappings: true } });
      if (!latest) throw new ConflictException("Question version not found");
      if (([QuestionLifecycle.DRAFT, QuestionLifecycle.VALIDATED, QuestionLifecycle.PENDING_REVIEW, QuestionLifecycle.APPROVED] as QuestionLifecycle[]).includes(latest.lifecycle)) throw new ConflictException("An active correction already exists");
      const prior = await tx.questionVersion.findFirst({ where: { questionId, lifecycle: QuestionLifecycle.PUBLISHED }, orderBy: { version: "desc" }, include: { options: true, bookletMappings: true } });
      if (!prior) throw new ConflictException("Published version not found");
      const next = await tx.questionVersion.create({ data: {
        questionId, version: latest.version + 1, lifecycle: QuestionLifecycle.DRAFT, createdById: actor.id, correctionOfVersionId: prior.id, correctionReason: dto.reason.trim(), correctionEvidence: dto.evidence.trim(),
        historicalAnswerKey: prior.historicalAnswerKey ?? prior.correctOptionKey, currentRuleAnswerKey: dto.currentRuleAnswerKey ?? prior.currentRuleAnswerKey,
        questionText: prior.questionText, questionTextMl: prior.questionTextMl, explanation: prior.explanation, explanationMl: prior.explanationMl, originalLanguage: prior.originalLanguage,
        assets: prior.assets as never, ruleReferences: prior.ruleReferences as never, ruleEvidence: prior.ruleEvidence as never, correctOptionKey: prior.correctOptionKey, unresolvedReason: prior.unresolvedReason,
        sourceDocumentId: prior.sourceDocumentId, sourcePage: prior.sourcePage, officialAnswerKeyPage: prior.officialAnswerKeyPage, officialAnswerKeyRef: prior.officialAnswerKeyRef, officialAnswerMetadata: prior.officialAnswerMetadata as never,
        options: { create: prior.options.map((option) => ({ optionKey: option.optionKey, originalOrder: option.originalOrder, optionText: option.optionText, optionTextMl: option.optionTextMl })) },
        bookletMappings: { create: prior.bookletMappings.map((mapping) => ({ paperBookletId: mapping.paperBookletId, originalQuestionNumber: mapping.originalQuestionNumber, optionOrder: mapping.optionOrder as never, officialCorrectOptionKey: mapping.officialCorrectOptionKey, answerKeyPage: mapping.answerKeyPage })) },
      } });
      await tx.questionReviewEvent.create({ data: { questionVersionId: next.id, actorUserId: actor.id, action: "CORRECTION_CREATED", comment: dto.reason.trim() } });
      await tx.adminAuditLog.create({ data: { actorUserId: actor.id, targetType: "question_version", targetRecordId: next.id, action: "question_bank.correction.created" } });
      return { id: next.id, questionId, version: next.version, lifecycle: next.lifecycle, correctionOfVersionId: prior.id };
    }, { timeout: 120_000, maxWait: 120_000 }); } catch (error) { if (uniqueConflict(error)) throw new ConflictException("A correction was created concurrently"); if (transactionConflict(error)) throw new ConflictException("A correction transaction conflicted"); throw error; }
  }

  async versions(questionId: string) {
    const question = await this.prisma.question.findUnique({ where: { id: questionId }, select: { id: true, archivedAt: true } });
    if (!question || question.archivedAt) throw new NotFoundException("Question not found");
    return this.prisma.questionVersion.findMany({ where: { questionId }, orderBy: { version: "desc" }, include: { options: { orderBy: { originalOrder: "asc" } }, bookletMappings: true, reviewEvents: { orderBy: { createdAt: "asc" } } } });
  }
  async compare(questionId: string, previousId: string, correctedId: string) {
    const versions = await this.prisma.questionVersion.findMany({ where: { questionId, id: { in: [previousId, correctedId] } }, include: { options: { orderBy: { originalOrder: "asc" } }, bookletMappings: true } });
    if (versions.length !== 2) throw new NotFoundException("Question versions not found");
    return { previous: versions.find((version) => version.id === previousId), corrected: versions.find((version) => version.id === correctedId) };
  }
}

function uniqueConflict(error: unknown) { return typeof error === "object" && error !== null && "code" in error && error.code === "P2002"; }
function transactionConflict(error: unknown) { return typeof error === "object" && error !== null && "code" in error && ["P2028", "P2034"].includes(String(error.code)); }
