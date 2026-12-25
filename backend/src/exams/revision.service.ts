import { ConflictException, ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { ExamAttemptMode, ExamAttemptStatus, MistakeStatus, QuestionAccessTier, QuestionLifecycle, QuestionSourceDisposition, RevisionSessionSource, Prisma } from "../generated/prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { ExamService } from "./exam.service";
import { SubscriptionEntitlementService } from "../subscriptions/entitlement.service";
import { StartRevisionDto, StartSavedRevisionDto } from "./revision.dto";

const currentAccessible = {
  lifecycle: QuestionLifecycle.PUBLISHED,
  publishedAt: { not: null },
  question: {
    lifecycle: QuestionLifecycle.PUBLISHED,
    archivedAt: null,
    withdrawnAt: null,
    sourceDisposition: QuestionSourceDisposition.ACTIVE,
    paper: { archivedAt: null, subject: { archivedAt: null, exam: { archivedAt: null, category: { isActive: true, archivedAt: null } } } },
  },
};

@Injectable()
export class RevisionService {
  constructor(private readonly prisma: PrismaService, private readonly exams: ExamService, private readonly entitlements: SubscriptionEntitlementService) {}

  async addBookmark(customerId: string, questionId: string) {
    const version = await this.prisma.questionVersion.findFirst({ where: { ...currentAccessible, questionId }, select: { id: true, accessTier: true, question: { select: { paper: { select: { subject: { select: { examId: true } } } } } } } });
    if (!version) throw new NotFoundException("Eligible question not found");
    await this.entitlements.assertCanAccess(customerId, version.accessTier!, version.question.paper.subject.examId);
    try {
      return await this.prisma.customerBookmark.create({ data: { customerId, questionId, savedVersionId: version.id }, select: { id: true, questionId: true, savedVersionId: true, createdAt: true } });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") throw new ConflictException("Question is already bookmarked");
      throw error;
    }
  }

  async removeBookmark(customerId: string, bookmarkId: string) {
    const deleted = await this.prisma.customerBookmark.deleteMany({ where: { id: bookmarkId, customerId } });
    if (!deleted.count) throw new NotFoundException("Bookmark not found");
    return { removed: true };
  }

  async bookmarks(customerId: string, filters: { search?: string; examId?: string; subjectId?: string; topicId?: string }, page = 1, pageSize = 25) {
    const where: Prisma.CustomerBookmarkWhereInput = {
      customerId,
      question: {
        ...(filters.examId || filters.subjectId ? { paper: { subject: { ...(filters.examId ? { examId: filters.examId } : {}), ...(filters.subjectId ? { id: filters.subjectId } : {}) } } } : {}),
        ...(filters.topicId ? { topics: { some: { topicId: filters.topicId } } } : {}),
        ...(filters.search ? { versions: { some: { lifecycle: QuestionLifecycle.PUBLISHED, accessTier: QuestionAccessTier.FREE_SAMPLE, OR: [{ questionText: { contains: filters.search, mode: "insensitive" } }, { questionTextMl: { contains: filters.search, mode: "insensitive" } }] } } } : {}),
      },
    };
    const [rows, total] = await Promise.all([
      this.prisma.customerBookmark.findMany({ where, orderBy: { createdAt: "desc" }, skip: (page - 1) * pageSize, take: pageSize, include: { question: { include: { paper: { include: { subject: { include: { exam: true } } } }, versions: { where: { lifecycle: QuestionLifecycle.PUBLISHED, publishedAt: { not: null } }, take: 1, select: { id: true, questionText: true, questionTextMl: true, accessTier: true } } } }, savedVersion: { select: { id: true } } } }),
      this.prisma.customerBookmark.count({ where }),
    ]);
    return { items: await Promise.all(rows.map(async row => {
      const current = row.question.versions[0];
      const active = row.question.lifecycle === QuestionLifecycle.PUBLISHED && !row.question.archivedAt && !row.question.withdrawnAt && row.question.sourceDisposition === QuestionSourceDisposition.ACTIVE && !!current && await this.entitlements.canAccess(customerId, current.accessTier!, row.question.paper.subject.examId);
      return { id: row.id, questionId: row.questionId, savedVersionId: row.savedVersionId, createdAt: row.createdAt, available: !!active, ...(active && current ? { currentVersionId: current.id, questionText: current.questionText, questionTextMl: current.questionTextMl, exam: { id: row.question.paper.subject.exam.id, code: row.question.paper.subject.exam.code, name: row.question.paper.subject.exam.name }, subject: { id: row.question.paper.subject.id, name: row.question.paper.subject.name }, paperId: row.question.paperId } : {}) };
    })), page, pageSize, total };
  }

  async startBookmarks(customerId: string, examId: string, input: StartSavedRevisionDto) {
    const bookmarks = await this.prisma.customerBookmark.findMany({
      where: { customerId, questionId: input.questionId, question: { paper: { subject: { examId, id: input.subjectId } } } },
      select: { questionId: true }, orderBy: { createdAt: "asc" }, take: 500,
    });
    return this.startForQuestions(customerId, examId, bookmarks.map(row => row.questionId), RevisionSessionSource.BOOKMARKS, input);
  }

  async mistakes(customerId: string, examId?: string, page = 1, pageSize = 25, subjectId?: string) {
    const where: Prisma.CustomerMistakeWhereInput = { customerId, ...(examId || subjectId ? { question: { paper: { subject: { examId, id: subjectId } } } } : {}) };
    const [items, total] = await Promise.all([
      this.prisma.customerMistake.findMany({
        where, orderBy: [{ status: "asc" }, { lastIncorrectAt: "desc" }], skip: (page - 1) * pageSize, take: pageSize,
        include: {
          question: { include: { paper: { include: { subject: { include: { exam: true } } } }, versions: { where: { lifecycle: QuestionLifecycle.PUBLISHED, publishedAt: { not: null } }, take: 1, select: { id: true, questionText: true, questionTextMl: true, accessTier: true } } } },
          lastIncorrectAttemptQuestion: { select: { id: true, selectedOptionKey: true, answeredAt: true, attempt: { select: { id: true, mode: true, completedAt: true } } } },
        },
      }),
      this.prisma.customerMistake.count({ where }),
    ]);
    return { items: await Promise.all(items.map(async row => {
      const current = row.question.versions[0];
      const available = row.question.lifecycle === QuestionLifecycle.PUBLISHED && !row.question.archivedAt && !row.question.withdrawnAt && row.question.sourceDisposition === QuestionSourceDisposition.ACTIVE && !!current && await this.entitlements.canAccess(customerId, current.accessTier!, row.question.paper.subject.examId);
      return { id: row.id, questionId: row.questionId, status: row.status, lastIncorrectAt: row.lastIncorrectAt, resolvedAt: row.resolvedAt, lastIncorrectAttemptQuestionId: row.lastIncorrectAttemptQuestionId, available, ...(available && current ? { currentVersionId: current.id, questionText: current.questionText, questionTextMl: current.questionTextMl, exam: { id: row.question.paper.subject.exam.id, name: row.question.paper.subject.exam.name }, subject: { id: row.question.paper.subject.id, name: row.question.paper.subject.name } } : {}) };
    })), page, pageSize, total };
  }

  async startMistakes(customerId: string, examId: string, input: StartSavedRevisionDto) {
    const rows = await this.prisma.customerMistake.findMany({
      where: { customerId, status: MistakeStatus.UNRESOLVED, questionId: input.questionId, question: { paper: { subject: { examId, id: input.subjectId } } } },
      select: { questionId: true }, orderBy: { lastIncorrectAt: "asc" }, take: 500,
    });
    return this.startForQuestions(customerId, examId, rows.map(row => row.questionId), RevisionSessionSource.MISTAKES, input);
  }

  async startTopic(customerId: string, examId: string, topicId: string, input: StartRevisionDto) {
    const topic = await this.prisma.topic.findFirst({ where: { id: topicId, archivedAt: null, subject: { examId, archivedAt: null, exam: { archivedAt: null } } }, select: { id: true } });
    if (!topic) throw new NotFoundException("Topic not found for this examination");
    const versions = await this.prisma.questionVersion.findMany({ where: { ...currentAccessible, question: { ...currentAccessible.question, topics: { some: { topicId } } } }, select: { id: true }, orderBy: [{ question: { originalQuestionNumber: "asc" } }], take: 1000 });
    return this.exams.start(customerId, examId, ExamAttemptMode.PRACTICE, { questionCount: input.questionCount, language: input.language }, { source: RevisionSessionSource.TOPIC, topicId, versionIds: versions.map(row => row.id) });
  }

  async startUnattempted(customerId: string, examId: string, input: StartRevisionDto) {
    const versions = await this.prisma.questionVersion.findMany({ where: { ...currentAccessible, question: { ...currentAccessible.question, paper: { ...currentAccessible.question.paper, subject: { examId, archivedAt: null } } } }, select: { id: true, questionId: true }, orderBy: [{ question: { paper: { paperYear: "desc" } } }, { question: { originalQuestionNumber: "asc" } }], take: 2000 });
    const seen = await this.prisma.attemptQuestion.findMany({ where: { selectedOptionKey: { not: null }, attempt: { customerId, examId }, questionVersion: { questionId: { in: versions.map(row => row.questionId) } } }, select: { questionVersion: { select: { questionId: true } } }, distinct: ["questionVersionId"] });
    const attemptedQuestionIds = new Set(seen.map(row => row.questionVersion.questionId));
    const unattempted = versions.filter(row => !attemptedQuestionIds.has(row.questionId));
    return this.exams.start(customerId, examId, ExamAttemptMode.PRACTICE, { questionCount: input.questionCount, language: input.language }, { source: RevisionSessionSource.UNATTEMPTED, versionIds: unattempted.map(row => row.id) });
  }

  private async startForQuestions(customerId: string, examId: string, questionIds: string[], source: RevisionSessionSource, input: StartRevisionDto) {
    const ids = [...new Set(questionIds)];
    const versions = ids.length ? await this.prisma.questionVersion.findMany({ where: { ...currentAccessible, questionId: { in: ids }, question: { ...currentAccessible.question, paper: { ...currentAccessible.question.paper, subject: { examId, archivedAt: null } } } }, select: { id: true }, take: 500 }) : [];
    return this.exams.start(customerId, examId, ExamAttemptMode.PRACTICE, { questionCount: input.questionCount, language: input.language }, { source, versionIds: versions.map(row => row.id) });
  }
}
