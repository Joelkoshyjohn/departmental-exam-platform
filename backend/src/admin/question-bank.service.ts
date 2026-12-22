import { BadRequestException, ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import { QuestionLifecycle } from "../generated/prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { AuthenticatedUser } from "../auth/auth.types";
import { CategoryDto, CreateDraftQuestionDto, CreatePaperDto, DraftOptionDto, EntityDto, PageQueryDto, UpdateCategoryDto, UpdateDraftQuestionDto, UpdateEntityDto, UpdatePaperDto } from "./question-bank.dto";

type Page<T> = { items: T[]; page: number; pageSize: number; total: number; pageCount: number };
const optionKeys = ["A", "B", "C", "D"];

@Injectable()
export class QuestionBankService {
  constructor(private readonly prisma: PrismaService) {}

  async listCategories(query: PageQueryDto) {
    const where = { ...(query.includeArchived ? {} : { archivedAt: null }), ...(query.search ? { OR: [{ name: { contains: query.search, mode: "insensitive" as const } }, { code: { contains: query.search, mode: "insensitive" as const } }] } : {}) };
    return this.page(this.prisma.examCategory, where, query);
  }
  async createCategory(dto: CategoryDto, actor: AuthenticatedUser) {
    return this.write("category", "created", async () => this.prisma.examCategory.create({ data: { ...dto, code: normalizeCode(dto.code) } }), undefined, actor.id);
  }
  async updateCategory(id: string, dto: UpdateCategoryDto, actor: AuthenticatedUser) {
    return this.write("category", "updated", async () => {
      await this.requireActive(this.prisma.examCategory, id);
      return this.prisma.examCategory.update({ where: { id }, data: { ...dto, ...(dto.code ? { code: normalizeCode(dto.code) } : {}) } });
    }, id, actor.id);
  }
  async archiveCategory(id: string, actor: AuthenticatedUser) { return this.archive(this.prisma.examCategory, "category", id, actor.id); }

  async listExams(query: PageQueryDto) {
    const where = { ...(query.includeArchived ? {} : { archivedAt: null }), ...(query.search ? { OR: [{ name: { contains: query.search, mode: "insensitive" as const } }, { code: { contains: query.search, mode: "insensitive" as const } }] } : {}) };
    return this.page(this.prisma.exam, where, query, { category: { select: { id: true, code: true, name: true } }, _count: { select: { subjects: true } } });
  }
  async getExam(id: string) {
    const item = await this.prisma.exam.findUnique({ where: { id }, include: { category: true, subjects: { where: { archivedAt: null }, orderBy: { name: "asc" } } } });
    if (!item || item.archivedAt) throw new NotFoundException("Exam not found");
    return item;
  }
  async createExam(dto: EntityDto & { categoryId: string }, actor: AuthenticatedUser) {
    await this.requireActive(this.prisma.examCategory, dto.categoryId);
    return this.write("exam", "created", () => this.prisma.exam.create({ data: { categoryId: dto.categoryId, code: normalizeCode(dto.code), name: dto.name.trim(), description: dto.description, createdById: actor.id }, include: { category: true } }), undefined, actor.id);
  }
  async updateExam(id: string, dto: UpdateEntityDto & { categoryId?: string }, actor: AuthenticatedUser) {
    if (dto.categoryId) await this.requireActive(this.prisma.examCategory, dto.categoryId);
    return this.write("exam", "updated", async () => {
      await this.requireActive(this.prisma.exam, id);
      return this.prisma.exam.update({ where: { id }, data: { ...dto, ...(dto.code ? { code: normalizeCode(dto.code) } : {}), ...(dto.name ? { name: dto.name.trim() } : {}) } });
    }, id, actor.id);
  }
  async archiveExam(id: string, actor: AuthenticatedUser) { return this.archive(this.prisma.exam, "exam", id, actor.id); }

  async listSubjects(examId: string, query: PageQueryDto) {
    await this.requireActive(this.prisma.exam, examId);
    const where = { examId, ...(query.includeArchived ? {} : { archivedAt: null }), ...(query.search ? { OR: [{ name: { contains: query.search, mode: "insensitive" as const } }, { code: { contains: query.search, mode: "insensitive" as const } }] } : {}) };
    return this.page(this.prisma.subject, where, query, { _count: { select: { topics: true, papers: true } } });
  }
  async createSubject(examId: string, dto: EntityDto, actor: AuthenticatedUser) {
    await this.requireActive(this.prisma.exam, examId);
    return this.write("subject", "created", () => this.prisma.subject.create({ data: { examId, code: normalizeCode(dto.code), name: dto.name.trim(), description: dto.description, createdById: actor.id } }), undefined, actor.id);
  }
  async updateSubject(id: string, dto: UpdateEntityDto, actor: AuthenticatedUser) {
    return this.write("subject", "updated", async () => { await this.requireActive(this.prisma.subject, id); return this.prisma.subject.update({ where: { id }, data: { ...dto, ...(dto.code ? { code: normalizeCode(dto.code) } : {}), ...(dto.name ? { name: dto.name.trim() } : {}) } }); }, id, actor.id);
  }
  async archiveSubject(id: string, actor: AuthenticatedUser) { return this.archive(this.prisma.subject, "subject", id, actor.id); }

  async listTopics(subjectId: string, query: PageQueryDto) {
    await this.requireActive(this.prisma.subject, subjectId);
    const where = { subjectId, ...(query.includeArchived ? {} : { archivedAt: null }), ...(query.search ? { OR: [{ name: { contains: query.search, mode: "insensitive" as const } }, { code: { contains: query.search, mode: "insensitive" as const } }] } : {}) };
    return this.page(this.prisma.topic, where, query);
  }
  async createTopic(subjectId: string, dto: EntityDto, actor: AuthenticatedUser) {
    await this.requireActive(this.prisma.subject, subjectId);
    return this.write("topic", "created", () => this.prisma.topic.create({ data: { subjectId, code: normalizeCode(dto.code), name: dto.name.trim(), description: dto.description, createdById: actor.id } }), undefined, actor.id);
  }
  async updateTopic(id: string, dto: UpdateEntityDto, actor: AuthenticatedUser) {
    return this.write("topic", "updated", async () => { await this.requireActive(this.prisma.topic, id); return this.prisma.topic.update({ where: { id }, data: { ...dto, ...(dto.code ? { code: normalizeCode(dto.code) } : {}), ...(dto.name ? { name: dto.name.trim() } : {}) } }); }, id, actor.id);
  }
  async archiveTopic(id: string, actor: AuthenticatedUser) { return this.archive(this.prisma.topic, "topic", id, actor.id); }

  async listPapers(subjectId: string, query: PageQueryDto) {
    await this.requireActive(this.prisma.subject, subjectId);
    const where = { subjectId, ...(query.includeArchived ? {} : { archivedAt: null }), ...(query.search ? { OR: [{ paperCode: { contains: query.search, mode: "insensitive" as const } }, { session: { contains: query.search, mode: "insensitive" as const } }, { bookletCode: { contains: query.search, mode: "insensitive" as const } }] } : {}) };
    return this.page(this.prisma.examinationPaper, where, query, { scoringPolicy: true, _count: { select: { questions: true, booklets: true } } });
  }
  async createPaper(subjectId: string, dto: CreatePaperDto, actor: AuthenticatedUser) {
    await this.requireActive(this.prisma.subject, subjectId);
    await this.validateSourceDocuments([dto.sourceDocumentId, dto.answerKeyDocumentId]);
    const booklets = [...new Set([dto.bookletCode, ...(dto.additionalBookletCodes ?? [])].map(normalizeCode))];
    if (booklets.length !== 1 + (dto.additionalBookletCodes?.length ?? 0)) throw new BadRequestException("Booklet codes must be unique");
    return this.write("paper", "created", () => this.prisma.examinationPaper.create({ data: {
      subjectId, paperYear: dto.paperYear, session: dto.session.trim(), paperCode: normalizeCode(dto.paperCode), bookletCode: normalizeCode(dto.bookletCode), examDate: dto.examDate ? new Date(dto.examDate) : undefined,
      sourceDocumentId: dto.sourceDocumentId, answerKeyDocumentId: dto.answerKeyDocumentId, officialAnswerKeyRef: dto.officialAnswerKeyRef, officialAnswerKeyMetadata: dto.officialAnswerKeyMetadata as never, createdById: actor.id,
      scoringPolicy: { create: { correctMarks: dto.scoringPolicy.correctMarks, incorrectMarks: dto.scoringPolicy.incorrectMarks, unansweredMarks: dto.scoringPolicy.unansweredMarks, policyReference: dto.scoringPolicy.policyReference, metadata: dto.scoringPolicy.metadata as never } },
      booklets: { create: booklets.map((code) => ({ code })) },
    }, include: { scoringPolicy: true, booklets: true } }), undefined, actor.id);
  }
  async updatePaper(id: string, dto: UpdatePaperDto, actor: AuthenticatedUser) {
    await this.validateSourceDocuments([dto.sourceDocumentId, dto.answerKeyDocumentId]);
    return this.write("paper", "updated", async () => {
      await this.requireActive(this.prisma.examinationPaper, id);
      return this.prisma.examinationPaper.update({ where: { id }, data: {
        paperYear: dto.paperYear, session: dto.session?.trim(), paperCode: dto.paperCode ? normalizeCode(dto.paperCode) : undefined,
        bookletCode: dto.bookletCode ? normalizeCode(dto.bookletCode) : undefined, examDate: dto.examDate ? new Date(dto.examDate) : undefined,
        sourceDocumentId: dto.sourceDocumentId, answerKeyDocumentId: dto.answerKeyDocumentId, officialAnswerKeyRef: dto.officialAnswerKeyRef, officialAnswerKeyMetadata: dto.officialAnswerKeyMetadata as never,
        ...(dto.scoringPolicy ? { scoringPolicy: { upsert: { create: dto.scoringPolicy as never, update: dto.scoringPolicy as never } } } : {}),
      }, include: { scoringPolicy: true, booklets: true } });
    }, id, actor.id);
  }
  async archivePaper(id: string, actor: AuthenticatedUser) { return this.archive(this.prisma.examinationPaper, "paper", id, actor.id); }

  async listQuestions(query: PageQueryDto & { paperId?: string; lifecycle?: QuestionLifecycle }) {
    if (query.paperId) await this.requireActive(this.prisma.examinationPaper, query.paperId);
    const where = { ...(query.includeArchived ? {} : { archivedAt: null }), ...(query.paperId ? { paperId: query.paperId } : {}), ...(query.lifecycle ? { lifecycle: query.lifecycle } : {}), ...(query.search ? { OR: [{ originalQuestionNumber: { contains: query.search, mode: "insensitive" as const } }, { versions: { some: { questionText: { contains: query.search, mode: "insensitive" as const } } } }] } : {}) };
    return this.page(this.prisma.question, where, query, { paper: { select: { id: true, paperYear: true, paperCode: true, session: true } }, topics: { include: { topic: true } }, versions: { orderBy: { version: "desc" }, take: 1, include: { options: { orderBy: { originalOrder: "asc" } } } } });
  }
  async createDraftQuestion(paperId: string, dto: CreateDraftQuestionDto, actor: AuthenticatedUser) {
    await this.requireActive(this.prisma.examinationPaper, paperId);
    this.validateOptions(dto.options, dto.correctOptionKey, dto.unresolvedReason);
    await this.validateSourceDocuments([dto.sourceDocumentId]);
    await this.validateTopics(paperId, dto.topicIds ?? []);
    return this.write("question", "draft_created", () => this.prisma.question.create({ data: {
      paperId, originalQuestionNumber: dto.originalQuestionNumber.trim(), lifecycle: QuestionLifecycle.DRAFT, createdById: actor.id,
      topics: { create: (dto.topicIds ?? []).map((topicId) => ({ topicId })) },
      versions: { create: { version: 1, lifecycle: QuestionLifecycle.DRAFT, questionText: dto.questionText, explanation: dto.explanation, correctOptionKey: dto.correctOptionKey, unresolvedReason: dto.correctOptionKey ? undefined : dto.unresolvedReason,
        sourceDocumentId: dto.sourceDocumentId, sourcePage: dto.sourcePage, officialAnswerKeyPage: dto.officialAnswerKeyPage, officialAnswerKeyRef: dto.officialAnswerKeyRef, officialAnswerMetadata: dto.officialAnswerMetadata as never,
        options: { create: dto.options.map(optionData) },
      } },
    }, include: { topics: { include: { topic: true } }, versions: { include: { options: { orderBy: { originalOrder: "asc" } } } } } }), undefined, actor.id);
  }
  async updateDraftQuestion(id: string, dto: UpdateDraftQuestionDto, actor: AuthenticatedUser) {
    return this.write("question", "draft_updated", async () => {
      const question = await this.prisma.question.findUnique({ where: { id }, include: { versions: { orderBy: { version: "desc" }, take: 1 } } });
      const version = question?.versions[0];
      if (!question || question.archivedAt) throw new NotFoundException("Question not found");
      if (!version || version.lifecycle !== QuestionLifecycle.DRAFT || question.lifecycle !== QuestionLifecycle.DRAFT) throw new ConflictException("Only the current draft question can be edited");
      if (dto.options) this.validateOptions(dto.options, dto.correctOptionKey ?? version.correctOptionKey ?? undefined, dto.unresolvedReason ?? version.unresolvedReason ?? undefined);
      if (dto.correctOptionKey && !dto.options) {
        const existing = await this.prisma.answerOption.findMany({ where: { questionVersionId: version.id }, select: { optionKey: true } });
        if (!existing.some((option) => option.optionKey === dto.correctOptionKey)) throw new BadRequestException("Correct answer must match one of the four options");
      }
      if (dto.sourceDocumentId) await this.validateSourceDocuments([dto.sourceDocumentId]);
      if (dto.topicIds) await this.validateTopics(question.paperId, dto.topicIds);
      return this.prisma.$transaction(async (tx) => {
        await tx.questionVersion.update({ where: { id: version.id }, data: { questionText: dto.questionText, explanation: dto.explanation, correctOptionKey: dto.correctOptionKey, unresolvedReason: dto.correctOptionKey ? null : dto.unresolvedReason, sourceDocumentId: dto.sourceDocumentId, sourcePage: dto.sourcePage, officialAnswerKeyPage: dto.officialAnswerKeyPage, officialAnswerKeyRef: dto.officialAnswerKeyRef, officialAnswerMetadata: dto.officialAnswerMetadata as never,
          ...(dto.options ? { options: { deleteMany: {}, create: dto.options.map(optionData) } } : {}) } });
        if (dto.topicIds) {
          await tx.questionTopic.deleteMany({ where: { questionId: id } });
          await tx.questionTopic.createMany({ data: dto.topicIds.map((topicId) => ({ questionId: id, topicId })) });
        }
        return tx.question.findUniqueOrThrow({ where: { id }, include: { topics: { include: { topic: true } }, versions: { include: { options: { orderBy: { originalOrder: "asc" } } } } } });
      });
    }, id, actor.id);
  }
  async archiveQuestion(id: string, actor?: AuthenticatedUser) { return this.archive(this.prisma.question, "question", id, actor?.id); }

  private validateOptions(options: DraftOptionDto[], correctOptionKey?: string, unresolvedReason?: string) {
    const keys = options.map((item) => item.key);
    const orders = options.map((item) => item.originalOrder);
    if (new Set(keys).size !== 4 || optionKeys.some((key) => !keys.includes(key)) || new Set(orders).size !== 4 || orders.some((order) => order < 1 || order > 4)) throw new BadRequestException("A question requires four uniquely keyed options in original order");
    if (correctOptionKey && !keys.includes(correctOptionKey)) throw new BadRequestException("Correct answer must match one of the four options");
    if (!correctOptionKey && !unresolvedReason?.trim()) throw new BadRequestException("An unresolved draft requires a reason");
  }
  private async validateTopics(paperId: string, topicIds: string[]) {
    if (new Set(topicIds).size !== topicIds.length) throw new BadRequestException("Topic IDs must be unique");
    if (!topicIds.length) return;
    const paper = await this.prisma.examinationPaper.findUnique({ where: { id: paperId }, select: { subjectId: true } });
    const count = await this.prisma.topic.count({ where: { id: { in: topicIds }, subjectId: paper!.subjectId, archivedAt: null } });
    if (count !== topicIds.length) throw new BadRequestException("Every topic must be active and belong to this paper's subject");
  }
  private async validateSourceDocuments(ids: (string | undefined)[]) {
    const distinct = [...new Set(ids.filter((id): id is string => Boolean(id)))];
    if (!distinct.length) return;
    const count = await this.prisma.sourceDocument.count({ where: { id: { in: distinct } } });
    if (count !== distinct.length) throw new BadRequestException("Source document does not exist");
  }
  private async requireActive(delegate: { findUnique(args: never): Promise<unknown> }, id: string) {
    const item = await (delegate as { findUnique(args: { where: { id: string } }): Promise<{ id: string; archivedAt: Date | null } | null> }).findUnique({ where: { id } });
    if (!item || item.archivedAt) throw new NotFoundException("Record not found or archived");
    return item;
  }
  private async archive(delegate: { updateMany(args: never): Promise<{ count: number }> }, type: string, id: string, actor?: string) {
    const target = delegate as { updateMany(args: { where: { id: string; archivedAt: null }; data: { archivedAt: Date } }): Promise<{ count: number }> };
    const result = await target.updateMany({ where: { id, archivedAt: null }, data: { archivedAt: new Date() } });
    if (!result.count) throw new NotFoundException("Record not found or already archived");
    await this.audit(this.prisma, actor, type, "archived", id);
    return { id, archived: true };
  }
  private async page<T>(delegate: { findMany(args: never): Promise<T[]>; count(args: never): Promise<number> }, where: object, query: PageQueryDto, include?: object): Promise<Page<T>> {
    const page = Math.max(1, query.page || 1); const pageSize = Math.min(100, Math.max(1, query.pageSize || 25));
    const model = delegate as { findMany(args: object): Promise<T[]>; count(args: object): Promise<number> };
    const [items, total] = await Promise.all([model.findMany({ where, include, orderBy: { createdAt: "desc" }, skip: (page - 1) * pageSize, take: pageSize }), model.count({ where })]);
    return { items, page, pageSize, total, pageCount: Math.ceil(total / pageSize) };
  }
  private async write<T>(type: string, action: string, operation: () => Promise<T>, id?: string, actor?: string): Promise<T> {
    try {
      const result = await operation();
      const targetId = id ?? (result as { id?: string }).id;
      if (targetId) await this.audit(this.prisma, actor, type, action, targetId);
      return result;
    } catch (error) {
      if (typeof error === "object" && error !== null && "code" in error && error.code === "P2002") throw new ConflictException("A record with these identifiers already exists");
      if (typeof error === "object" && error !== null && "code" in error && error.code === "P2003") throw new BadRequestException("A referenced record does not exist");
      throw error;
    }
  }
  private async audit(db: PrismaService | Parameters<Parameters<PrismaService["$transaction"]>[0]>[0], actorUserId: string | undefined, type: string, action: string, id: string) {
    await (db as PrismaService).adminAuditLog.create({ data: { actorUserId, targetType: type, targetRecordId: id, action: `question_bank.${type}.${action}` }, select: { id: true } });
  }
}

function normalizeCode(value: string): string { return value.trim().toUpperCase(); }
function optionData(option: DraftOptionDto) { return { optionKey: option.key, originalOrder: option.originalOrder, optionText: option.text }; }
