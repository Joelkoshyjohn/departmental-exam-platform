import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { Prisma, ContentLanguage, ExamAttemptMode, ExamAttemptStatus, MistakeStatus, QuestionAccessTier, QuestionLifecycle, QuestionSourceDisposition, RevisionSessionSource } from "../generated/prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { SubscriptionEntitlementService } from "../subscriptions/entitlement.service";
import { StartAttemptDto } from "./exam.dto";

const publishedWhere = {
  lifecycle: QuestionLifecycle.PUBLISHED,
  publishedAt: { not: null },
  question: {
    lifecycle: QuestionLifecycle.PUBLISHED,
    archivedAt: null,
    withdrawnAt: null,
    sourceDisposition: QuestionSourceDisposition.ACTIVE,
    paper: { archivedAt: null },
  },
};
const publishedQuestionWhere = {
  lifecycle: QuestionLifecycle.PUBLISHED,
  archivedAt: null,
  withdrawnAt: null,
  sourceDisposition: QuestionSourceDisposition.ACTIVE,
  versions: { some: { lifecycle: QuestionLifecycle.PUBLISHED, publishedAt: { not: null }, accessTier: QuestionAccessTier.FREE_SAMPLE } },
};
const attemptDetails = {
  exam: { select: { name: true } },
  paper: { select: { paperCode: true, paperYear: true, session: true, sourceDocument: { select: { sourceOwner: true, metadata: true } }, answerKeyDocument: { select: { metadata: true } } } },
} satisfies Prisma.ExamAttemptInclude;
const attemptTransaction = { maxWait: 5_000, timeout: 30_000 };

@Injectable()
export class ExamService {
  constructor(private readonly prisma: PrismaService, private readonly entitlements: SubscriptionEntitlementService) {}

  async catalog() {
    const categories = await this.prisma.examCategory.findMany({
      where: { isActive: true, archivedAt: null }, orderBy: { name: "asc" },
      include: { exams: { where: { archivedAt: null }, orderBy: { name: "asc" }, include: { subjects: { where: { archivedAt: null }, orderBy: { name: "asc" }, include: { topics: { where: { archivedAt: null }, orderBy: { name: "asc" } } } } } } },
    });
    const papers = await this.prisma.examinationPaper.findMany({
      where: { archivedAt: null, subject: { archivedAt: null, exam: { archivedAt: null, category: { isActive: true, archivedAt: null } } } },
      orderBy: [{ paperYear: "desc" }, { session: "asc" }, { paperCode: "asc" }], include: { subject: { select: { id: true, examId: true } } },
    });
    const publishedVersions = await this.prisma.questionVersion.findMany({
      where: { ...publishedWhere, accessTier: QuestionAccessTier.FREE_SAMPLE, question: { ...publishedWhere.question, paper: { ...publishedWhere.question.paper, subject: { archivedAt: null, exam: { archivedAt: null, category: { isActive: true, archivedAt: null } } } } } },
      select: { question: { select: { paperId: true } } },
    });
    const questionCounts = new Map<string, number>();
    for (const version of publishedVersions) questionCounts.set(version.question.paperId, (questionCounts.get(version.question.paperId) ?? 0) + 1);
    const result = new Map<string, { id: string; code: string; name: string; categories: { code: string; name: string }[]; exams: unknown[] }>();
    for (const category of categories) {
      const code = category.code.toUpperCase();
      const key = code.startsWith("KSR") ? "KSR" : code;
      const workspace = result.get(key) ?? { id: key, code: key, name: key === "KSR" ? "KSR" : category.name, categories: [], exams: [] };
      workspace.categories.push({ code, name: category.name });
      workspace.exams.push(...category.exams.map((exam) => ({
        id: exam.id, code: exam.code, name: exam.name, categoryCode: code,
        subjects: exam.subjects.map((subject) => ({ id: subject.id, code: subject.code, name: subject.name,
          topics: subject.topics.map((topic) => ({ id: topic.id, code: topic.code, name: topic.name })),
          papers: papers.filter(paper => paper.subjectId === subject.id && questionCounts.has(paper.id)).map((paper) => ({ id: paper.id, year: paper.paperYear, session: paper.session, paperCode: paper.paperCode, questionCount: questionCounts.get(paper.id) ?? 0 })),
        })),
      })));
      result.set(key, workspace);
    }
    return [...result.values()];
  }

  async workspace(examId: string, customerId: string) {
    const exam = await this.prisma.exam.findFirst({ where: { id: examId, archivedAt: null, category: { isActive: true, archivedAt: null } }, select: { id: true, name: true, code: true } });
    if (!exam) throw new NotFoundException("Examination not found");
    const premiumAccess = await this.entitlements.hasExamAccess(customerId, examId);
    const tiers = premiumAccess ? [QuestionAccessTier.FREE_SAMPLE, QuestionAccessTier.PREMIUM] : [QuestionAccessTier.FREE_SAMPLE];
    const eligibleQuestionWhere = { ...publishedWhere, accessTier: { in: tiers }, question: { ...publishedWhere.question, paper: { ...publishedWhere.question.paper, subject: { examId, archivedAt: null } } } };
    const [availablePapers, availableQuestions, aggregate] = await Promise.all([
      this.prisma.examinationPaper.count({ where: { archivedAt: null, subject: { archivedAt: null, examId }, questions: { some: { ...publishedQuestionWhere, versions: { some: { lifecycle: QuestionLifecycle.PUBLISHED, publishedAt: { not: null }, accessTier: { in: tiers } } } } } } }),
      this.prisma.questionVersion.count({ where: eligibleQuestionWhere }),
      this.prisma.$queryRaw<Array<{ totalAttempts: bigint; completedAttempts: bigint; unfinishedAttempts: bigint; answeredQuestions: bigint; correctAnswers: bigint; incorrectAnswers: bigint; completedPapers: bigint; questionsAttempted: bigint }>>(Prisma.sql`
        SELECT COUNT(DISTINCT ea."id")::bigint AS "totalAttempts",
          COUNT(DISTINCT ea."id") FILTER (WHERE ea."status" IN ('COMPLETED','EXPIRED'))::bigint AS "completedAttempts",
          COUNT(DISTINCT ea."id") FILTER (WHERE ea."status" = 'IN_PROGRESS')::bigint AS "unfinishedAttempts",
          COUNT(aq."id") FILTER (WHERE aq."selectedOptionKey" IS NOT NULL)::bigint AS "answeredQuestions",
          COUNT(aq."id") FILTER (WHERE aq."isCorrect" = TRUE)::bigint AS "correctAnswers",
          COUNT(aq."id") FILTER (WHERE aq."isCorrect" = FALSE)::bigint AS "incorrectAnswers",
          COUNT(DISTINCT ea."paperId") FILTER (WHERE ea."status" = 'COMPLETED' AND ea."isFullPaper" = TRUE AND ea."paperId" IS NOT NULL)::bigint AS "completedPapers",
          COUNT(DISTINCT q."id") FILTER (WHERE aq."selectedOptionKey" IS NOT NULL AND EXISTS (
            SELECT 1 FROM "QuestionVersion" cv WHERE cv."questionId" = q."id" AND cv."lifecycle" = 'PUBLISHED' AND (cv."accessTier" = 'FREE_SAMPLE' OR ${premiumAccess}::boolean) AND cv."publishedAt" IS NOT NULL
          ))::bigint AS "questionsAttempted"
        FROM "ExamAttempt" ea
        LEFT JOIN "AttemptQuestion" aq ON aq."attemptId" = ea."id"
        LEFT JOIN "QuestionVersion" av ON av."id" = aq."questionVersionId"
        LEFT JOIN "Question" q ON q."id" = av."questionId"
        WHERE ea."customerId" = ${customerId}::uuid AND ea."examId" = ${examId}::uuid
          AND (${premiumAccess}::boolean OR NOT EXISTS (
            SELECT 1 FROM "AttemptQuestion" paq JOIN "QuestionVersion" pav ON pav."id" = paq."questionVersionId"
            WHERE paq."attemptId" = ea."id" AND pav."accessTier" = 'PREMIUM'
          ))
      `),
    ]);
    const [bookmarks, unresolvedMistakes, recentActivity] = await Promise.all([
      this.prisma.customerBookmark.count({ where: { customerId, question: { paper: { subject: { examId } } } } }),
      this.prisma.customerMistake.count({ where: { customerId, status: MistakeStatus.UNRESOLVED, question: { lifecycle: QuestionLifecycle.PUBLISHED, archivedAt: null, withdrawnAt: null, sourceDisposition: QuestionSourceDisposition.ACTIVE, paper: { subject: { examId }, archivedAt: null }, versions: { some: { lifecycle: QuestionLifecycle.PUBLISHED, publishedAt: { not: null }, accessTier: QuestionAccessTier.FREE_SAMPLE } } } } }),
      this.prisma.examAttempt.findMany({ where: { customerId, examId, ...(!premiumAccess ? { questions: { none: { questionVersion: { accessTier: QuestionAccessTier.PREMIUM } } } } : {}) }, orderBy: { updatedAt: "desc" }, take: 5, select: { id: true, paperId: true, mode: true, revisionSource: true, status: true, startedAt: true, completedAt: true, updatedAt: true, totalScore: true, correctCount: true, incorrectCount: true } }),
    ]);
    const stats = aggregate[0];
    const correctAnswers = Number(stats?.correctAnswers ?? 0n); const incorrectAnswers = Number(stats?.incorrectAnswers ?? 0n); const scoredAnswers = correctAnswers + incorrectAnswers;
    const questionsAttempted = Number(stats?.questionsAttempted ?? 0n);
    return { exam, stats: { availablePapers, availableQuestions, completedPapers: Number(stats?.completedPapers ?? 0n), totalAttempts: Number(stats?.totalAttempts ?? 0n), completedAttempts: Number(stats?.completedAttempts ?? 0n), unfinishedAttempts: Number(stats?.unfinishedAttempts ?? 0n), answeredQuestions: Number(stats?.answeredQuestions ?? 0n), questionsAttempted, correctAnswers, incorrectAnswers, accuracyPercent: scoredAnswers ? Number((100 * correctAnswers / scoredAnswers).toFixed(2)) : null, completionPercent: availableQuestions ? Number((100 * Math.min(questionsAttempted, availableQuestions) / availableQuestions).toFixed(2)) : null, savedBookmarks: bookmarks, unresolvedMistakes, recentActivity } };
  }

  async workspaceGroup(workspaceCode: string, customerId: string) {
    const code = workspaceCode.toUpperCase();
    const categories = await this.prisma.examCategory.findMany({ where: { isActive: true, archivedAt: null, ...(code === "KSR" ? { code: { in: ["KSR_HIGHER", "KSR_LOWER"] } } : { code }) }, select: { exams: { where: { archivedAt: null }, select: { id: true, code: true, name: true } } } });
    const exams = categories.flatMap(category => category.exams);
    if (!exams.length) throw new NotFoundException("Examination workspace not found");
    const workspaces = await Promise.all(exams.map(exam => this.workspace(exam.id, customerId)));
    const combined = workspaces.reduce<Record<string, number>>((totals, workspace) => {
      for (const [key, value] of Object.entries(workspace.stats)) if (typeof value === "number") totals[key] = (totals[key] ?? 0) + value;
      return totals;
    }, {});
    const scored = combined.correctAnswers + combined.incorrectAnswers;
    combined.accuracyPercent = scored ? Number((100 * combined.correctAnswers / scored).toFixed(2)) : 0;
    combined.completionPercent = combined.availableQuestions ? Number((100 * Math.min(combined.questionsAttempted, combined.availableQuestions) / combined.availableQuestions).toFixed(2)) : 0;
    return { workspaceCode: code, exams: workspaces, stats: combined };
  }

  async topicPerformance(examId: string, customerId: string) {
    const exam = await this.prisma.exam.findFirst({ where: { id: examId, archivedAt: null, category: { isActive: true, archivedAt: null } }, select: { id: true } });
    if (!exam) throw new NotFoundException("Examination not found");
    const premiumAccess = await this.entitlements.hasExamAccess(customerId, examId);
    const rows = await this.prisma.$queryRaw<Array<{ topicId: string; topicName: string; eligibleQuestions: bigint; correctAnswers: bigint; incorrectAnswers: bigint }>>(Prisma.sql`
      SELECT t."id" AS "topicId", t."name" AS "topicName", COUNT(DISTINCT q."id")::bigint AS "eligibleQuestions",
        COUNT(DISTINCT aq."id") FILTER (WHERE ea."id" IS NOT NULL AND aq."isCorrect" = TRUE)::bigint AS "correctAnswers",
        COUNT(DISTINCT aq."id") FILTER (WHERE ea."id" IS NOT NULL AND aq."isCorrect" = FALSE)::bigint AS "incorrectAnswers"
      FROM "Topic" t JOIN "Subject" s ON s."id" = t."subjectId"
      LEFT JOIN "QuestionTopic" qt ON qt."topicId" = t."id"
      LEFT JOIN "Question" q ON q."id" = qt."questionId" AND q."lifecycle" = 'PUBLISHED' AND q."archivedAt" IS NULL AND q."withdrawnAt" IS NULL AND q."sourceDisposition" = 'ACTIVE'
        AND EXISTS (SELECT 1 FROM "QuestionVersion" cv WHERE cv."questionId" = q."id" AND cv."lifecycle" = 'PUBLISHED' AND cv."publishedAt" IS NOT NULL AND cv."accessTier" = 'FREE_SAMPLE')
      LEFT JOIN "QuestionVersion" av ON av."questionId" = q."id" AND (av."accessTier" = 'FREE_SAMPLE' OR ${premiumAccess}::boolean)
      LEFT JOIN "AttemptQuestion" aq ON aq."questionVersionId" = av."id"
      LEFT JOIN "ExamAttempt" ea ON ea."id" = aq."attemptId" AND ea."customerId" = ${customerId}::uuid AND ea."examId" = ${examId}::uuid AND ea."status" IN ('COMPLETED','EXPIRED')
      WHERE s."examId" = ${examId}::uuid AND s."archivedAt" IS NULL AND t."archivedAt" IS NULL
      GROUP BY t."id", t."name" ORDER BY t."name"
    `);
    return rows.map(row => { const correctAnswers = Number(row.correctAnswers); const incorrectAnswers = Number(row.incorrectAnswers); const scored = correctAnswers + incorrectAnswers; return { topicId: row.topicId, topicName: row.topicName, eligibleQuestions: Number(row.eligibleQuestions), correctAnswers, incorrectAnswers, accuracyPercent: scored ? Number((100 * correctAnswers / scored).toFixed(2)) : null }; });
  }

  async papers(examId: string, customerId: string, query: { year?: number; session?: string; subjectId?: string; topicId?: string; paperCode?: string }) {
    const hasPremium = await this.entitlements.hasExamAccess(customerId, examId);
    const papers = await this.prisma.examinationPaper.findMany({
      where: { archivedAt: null, ...(query.year !== undefined ? { paperYear: query.year } : {}), ...(query.session ? { session: query.session } : {}), ...(query.paperCode ? { paperCode: { contains: query.paperCode, mode: "insensitive" as const } } : {}), subject: { examId, archivedAt: null, ...(query.subjectId ? { id: query.subjectId } : {}), exam: { archivedAt: null, category: { isActive: true, archivedAt: null } } }, questions: { some: { lifecycle: QuestionLifecycle.PUBLISHED, archivedAt: null, withdrawnAt: null, sourceDisposition: QuestionSourceDisposition.ACTIVE, ...(query.topicId ? { topics: { some: { topicId: query.topicId, topic: { archivedAt: null, subject: { examId } } } } } : {}), versions: { some: { lifecycle: QuestionLifecycle.PUBLISHED, publishedAt: { not: null } } } } } },
      orderBy: [{ paperYear: "desc" }, { session: "asc" }], include: { subject: { select: { id: true, name: true } }, sourceDocument: { select: { sourceOwner: true } } },
    });
    const withCounts = await Promise.all(papers.map(async paper => {
      const versions = await this.prisma.questionVersion.findMany({ where: { ...publishedWhere, question: { ...publishedWhere.question, paperId: paper.id } }, select: { accessTier: true } });
      const questionCount = versions.filter(version => version.accessTier === QuestionAccessTier.FREE_SAMPLE || (hasPremium && version.accessTier === QuestionAccessTier.PREMIUM)).length;
      return {
        id: paper.id, subjectId: paper.subjectId, subject: paper.subject,
        paperYear: paper.paperYear, session: paper.session, paperCode: paper.paperCode,
        bookletCode: paper.bookletCode, examDate: paper.examDate,
        sourceAttribution: paper.sourceDocument?.sourceOwner ? { owner: paper.sourceDocument.sourceOwner } : null,
        questionCount, canPracticeFullPaper: questionCount === versions.length,
      };
    }));
    const accessible = withCounts.filter(paper => paper.questionCount > 0);
    if (!accessible.length) return [];
    const attempts = await this.prisma.examAttempt.findMany({
      where: {
        customerId, examId, paperId: { in: accessible.map(paper => paper.id) },
        ...(hasPremium ? {} : { questions: { none: { questionVersion: { accessTier: QuestionAccessTier.PREMIUM } } } }),
      },
      orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
      distinct: ["paperId", "status"],
      select: { id: true, paperId: true, status: true, deadlineAt: true, completedAt: true, updatedAt: true },
    });
    const duration = this.mockDurationMinutes();
    const now = new Date();
    return accessible.map(paper => {
      const own = attempts.filter(attempt => attempt.paperId === paper.id);
      return {
        ...paper,
        mockDurationMinutes: duration,
        resumableAttemptId: own.find(attempt => attempt.status === ExamAttemptStatus.IN_PROGRESS && (!attempt.deadlineAt || attempt.deadlineAt > now))?.id ?? null,
        latestResultId: own.find(attempt => attempt.completedAt)?.id ?? null,
      };
    });
  }

  async start(customerId: string, examId: string, mode: ExamAttemptMode, input: StartAttemptDto, revision: { source?: RevisionSessionSource; topicId?: string; versionIds?: string[] } = {}) {
    const exam = await this.prisma.exam.findFirst({ where: { id: examId, archivedAt: null, category: { isActive: true, archivedAt: null } }, select: { id: true } });
    if (!exam) throw new NotFoundException("Examination not found");
    if (input.bookletCode && !input.paperId) throw new BadRequestException("bookletCode requires paperId");
    if (input.paperId) {
      const paper = await this.prisma.examinationPaper.findFirst({ where: { id: input.paperId, archivedAt: null, subject: { examId, archivedAt: null } }, select: { id: true, scoringPolicy: true, booklets: { select: { code: true } } } });
      if (!paper) throw new NotFoundException("Paper not found for this examination");
      if (!paper.scoringPolicy) throw new BadRequestException("Paper has no scoring policy");
      if (input.bookletCode && !paper.booklets.some(booklet => booklet.code === input.bookletCode)) throw new NotFoundException("Booklet not found for this paper");
    }
    const versions = await this.prisma.questionVersion.findMany({
      where: { ...publishedWhere, ...(revision.versionIds ? { id: { in: revision.versionIds } } : {}), question: { ...publishedWhere.question, paper: { ...publishedWhere.question.paper, subject: { examId, archivedAt: null }, ...(input.paperId ? { id: input.paperId } : {}) } } },
      orderBy: [{ question: { paper: { paperYear: "desc" } } }, { question: { originalQuestionNumber: "asc" } }],
      include: { question: { select: { id: true, originalQuestionNumber: true, sourceDisposition: true, paper: { select: { id: true, paperCode: true, scoringPolicy: true } } } }, options: { orderBy: { originalOrder: "asc" } }, bookletMappings: input.bookletCode ? { where: { paperBooklet: { code: input.bookletCode } } } : false },
    });
    const premiumEntitled = await this.entitlements.hasExamAccess(customerId, examId);
    const eligible = versions.filter(v => v.accessTier === QuestionAccessTier.FREE_SAMPLE || (v.accessTier === QuestionAccessTier.PREMIUM && premiumEntitled));
    if (!versions.length) throw new NotFoundException("No published questions are available");
    if (input.paperId && eligible.length !== versions.length) throw new ForbiddenException("This paper contains content that is not available to this account");
    if (!eligible.length) throw new ForbiddenException("Premium content is unavailable");
    if (input.bookletCode && eligible.some(version => !version.bookletMappings.length)) throw new BadRequestException("Booklet question mappings are incomplete");
    const ordered = input.bookletCode ? [...eligible].sort((a, b) => a.bookletMappings[0].originalQuestionNumber.localeCompare(b.bookletMappings[0].originalQuestionNumber, "en", { numeric: true })) : eligible;
    const selected = revision.versionIds
      ? revision.versionIds.map(id => eligible.find(version => version.id === id)).filter((version): version is typeof eligible[number] => Boolean(version)).slice(0, input.questionCount ?? revision.versionIds.length)
      : input.paperId ? ordered.slice(0, input.questionCount ?? ordered.length) : shuffle(eligible).slice(0, input.questionCount ?? Math.min(50, eligible.length));
    if (!selected.length || revision.versionIds && selected.length !== Math.min(revision.versionIds.length, input.questionCount ?? revision.versionIds.length)) throw new NotFoundException("No eligible questions are available for this revision session");
    for (const version of selected) await this.entitlements.assertCanAccess(customerId, version.accessTier!, examId);
    const scoringSnapshot = selected.map(v => ({ questionVersionId: v.id, questionId: v.question.id, paperId: v.question.paper.id, correctMarks: v.question.paper.scoringPolicy?.correctMarks.toFixed(3) ?? "0.000", incorrectMarks: v.question.paper.scoringPolicy?.incorrectMarks.toFixed(3) ?? "0.000", unansweredMarks: v.question.paper.scoringPolicy?.unansweredMarks.toFixed(3) ?? "0.000", accessTier: v.accessTier }));
    if (selected.some(v => !v.question.paper.scoringPolicy)) throw new BadRequestException("Every selected paper requires a scoring policy");
    const startedAt = new Date();
    const duration = this.mockDurationMinutes();
    if (mode === ExamAttemptMode.MOCK && duration === null) throw new BadRequestException("Mock exam duration configuration is invalid");
    const deadlineAt = mode === ExamAttemptMode.MOCK && duration !== null ? new Date(startedAt.getTime() + duration * 60_000) : null;
    const fullPaper = !!input.paperId && selected.length === eligible.length;
    const created = await this.prisma.examAttempt.create({ data: { customerId, examId, paperId: input.paperId ?? null, mode, revisionSource: revision.source ?? (input.paperId ? RevisionSessionSource.PAPER : RevisionSessionSource.RANDOM), revisionTopicId: revision.topicId ?? null, isFullPaper: fullPaper, language: input.language ?? ContentLanguage.EN, startedAt, deadlineAt, scoringSnapshot, questions: { create: selected.map((v, index) => ({ questionVersionId: v.id, position: index + 1, optionOrder: (input.bookletCode ? v.bookletMappings[0].optionOrder : v.options.map(o => o.optionKey)) as Prisma.InputJsonValue })) } }, include: { questions: { orderBy: { position: "asc" }, include: { questionVersion: { include: { question: true, options: { orderBy: { originalOrder: "asc" } } } } } } } });
    return this.serializeAttempt(created, false);
  }

  private mockDurationMinutes() {
    const duration = Number(process.env.MOCK_EXAM_DURATION_MINUTES ?? 120);
    return Number.isInteger(duration) && duration >= 1 && duration <= 360 ? duration : null;
  }

  async getAttempt(customerId: string, attemptId: string) {
    const attempt = await this.loadOwned(customerId, attemptId);
    if (attempt.mode === ExamAttemptMode.MOCK && attempt.status === ExamAttemptStatus.IN_PROGRESS && attempt.deadlineAt && attempt.deadlineAt <= new Date()) await this.finish(customerId, attemptId, true);
    return this.serializeAttempt(await this.loadOwned(customerId, attemptId), false);
  }

  async setLanguage(customerId: string, attemptId: string, language: ContentLanguage) {
    const attempt = await this.loadOwned(customerId, attemptId);
    if (attempt.status !== ExamAttemptStatus.IN_PROGRESS) throw new BadRequestException("Attempt is already finalized");
    await this.prisma.examAttempt.update({ where: { id: attempt.id }, data: { language } });
    return this.getAttempt(customerId, attemptId);
  }

  async answer(customerId: string, attemptId: string, attemptQuestionId: string, optionKey: string | null | undefined) {
    await this.loadOwned(customerId, attemptId);
    let deadlineExpired = false;
    try {
      const savedState = await this.prisma.$transaction(async tx => {
        await tx.$queryRaw(Prisma.sql`SELECT "id" FROM "ExamAttempt" WHERE "id" = ${attemptId}::uuid AND "customerId" = ${customerId}::uuid FOR UPDATE`);
        const attempt = await tx.examAttempt.findFirst({
          where: { id: attemptId, customerId },
          include: { questions: {
            where: { id: attemptQuestionId },
            include: { questionVersion: { include: {
              question: { select: { paperId: true } },
              options: { orderBy: { originalOrder: "asc" } },
            } } },
          } },
        });
        if (!attempt) throw new NotFoundException("Attempt not found");
        if (attempt.status !== ExamAttemptStatus.IN_PROGRESS) throw new BadRequestException("Attempt is already finalized");
        if (attempt.mode === ExamAttemptMode.MOCK && attempt.deadlineAt && attempt.deadlineAt <= new Date()) { deadlineExpired = true; throw new BadRequestException("Examination deadline has passed"); }
        const [row] = attempt.questions;
        if (!row) throw new NotFoundException("Attempt question not found");
        if (attempt.mode === ExamAttemptMode.PRACTICE && row.revealedAt) {
          if (optionKey === row.selectedOptionKey) return { saved: row, mode: attempt.mode, language: attempt.language };
          throw new BadRequestException("Answered practice questions cannot be changed after feedback is revealed");
        }
        if (optionKey !== undefined && optionKey !== null && !row.questionVersion.options.some(o => o.optionKey === optionKey)) throw new BadRequestException("Answer option is invalid");
        await tx.attemptQuestion.update({ where: { id: row.id }, data: { selectedOptionKey: optionKey ?? null, answeredAt: optionKey ? new Date() : null, revealedAt: attempt.mode === ExamAttemptMode.PRACTICE && optionKey ? new Date() : null } });
        const saved = { ...row, selectedOptionKey: optionKey ?? null, answeredAt: optionKey ? new Date() : null, revealedAt: attempt.mode === ExamAttemptMode.PRACTICE && optionKey ? new Date() : null };
        return { saved, mode: attempt.mode, language: attempt.language };
      }, attemptTransaction);
      const saved = savedState.saved;
      const feedback = savedState.mode === ExamAttemptMode.PRACTICE && optionKey ? { correctOptionKey: saved.questionVersion.correctOptionKey, isCorrect: saved.questionVersion.correctOptionKey === optionKey, explanation: choose(saved.questionVersion.explanation, saved.questionVersion.explanationMl, savedState.language) } : undefined;
      return { question: this.serializeQuestion(saved, savedState.mode === ExamAttemptMode.PRACTICE && !!optionKey, savedState.language), feedback };
    } catch (error) {
      if (deadlineExpired) await this.finish(customerId, attemptId, true);
      throw error;
    }
  }

  async mark(customerId: string, attemptId: string, attemptQuestionId: string) {
    const attempt = await this.loadOwned(customerId, attemptId);
    if (attempt.status !== ExamAttemptStatus.IN_PROGRESS) throw new BadRequestException("Attempt is already finalized");
    if (attempt.mode === ExamAttemptMode.MOCK && attempt.deadlineAt && attempt.deadlineAt <= new Date()) { await this.finish(customerId, attemptId, true); throw new BadRequestException("Examination deadline has passed"); }
    const row = attempt.questions.find(q => q.id === attemptQuestionId);
    if (!row) throw new NotFoundException("Attempt question not found");
    await this.prisma.attemptQuestion.update({ where: { id: row.id }, data: { markedForReview: !row.markedForReview } });
    return { id: row.id, markedForReview: !row.markedForReview };
  }

  async submit(customerId: string, attemptId: string) { return this.finish(customerId, attemptId, false); }

  async result(customerId: string, attemptId: string) {
    const attempt = await this.loadOwned(customerId, attemptId);
    if (attempt.status === ExamAttemptStatus.IN_PROGRESS) throw new BadRequestException("Result is not available before submission");
    return this.serializeAttempt(attempt, true);
  }

  async history(customerId: string, page = 1, pageSize = 25, inProgress = false, examId?: string) {
    const now = new Date();
    const all = await this.prisma.examAttempt.findMany({
      where: {
        customerId, examId,
        ...(inProgress
          ? { status: ExamAttemptStatus.IN_PROGRESS, OR: [{ deadlineAt: null }, { deadlineAt: { gt: now } }] }
          : { status: { in: [ExamAttemptStatus.COMPLETED, ExamAttemptStatus.EXPIRED] } }),
      },
      orderBy: inProgress ? { updatedAt: "desc" } : { completedAt: "desc" },
      include: {
        questions: {
          include: {
            questionVersion: {
              select: {
                accessTier: true,
                question: { select: { paper: { select: { subject: { select: { examId: true } } } } } },
              },
            },
          },
        },
      },
    });
    const visible = [];
    for (const attempt of all) if (await this.assertQuestionAccess(customerId, attempt.questions.map(q => ({ tier: q.questionVersion.accessTier, examId: q.questionVersion.question.paper.subject.examId })))) visible.push(attempt);
    const items = visible.slice((page - 1) * pageSize, page * pageSize).map(({ questions: _questions, ...attempt }) => attempt);
    const completedPapers = new Set(visible.flatMap(attempt => attempt.status === ExamAttemptStatus.COMPLETED && attempt.isFullPaper && attempt.paperId ? [attempt.paperId] : []));
    const correct = visible.reduce((total, attempt) => total + (attempt.correctCount ?? 0), 0);
    const incorrect = visible.reduce((total, attempt) => total + (attempt.incorrectCount ?? 0), 0);
    return {
      items, page, pageSize, total: visible.length,
      summary: { completedPapers: completedPapers.size, accuracyPercent: correct + incorrect ? Number((100 * correct / (correct + incorrect)).toFixed(2)) : null },
    };
  }

  private async finish(customerId: string, attemptId: string, expired: boolean) {
    await this.loadOwned(customerId, attemptId);
    try {
      return await this.prisma.$transaction(async tx => {
        await tx.$queryRaw(Prisma.sql`SELECT "id" FROM "ExamAttempt" WHERE "id" = ${attemptId}::uuid AND "customerId" = ${customerId}::uuid FOR UPDATE`);
        const attempt = await tx.examAttempt.findFirst({ where: { id: attemptId, customerId }, include: { ...attemptDetails, questions: { orderBy: { position: "asc" }, include: { questionVersion: { include: { question: true, options: true } } } } } });
        if (!attempt) throw new NotFoundException("Attempt not found");
        if (attempt.status !== ExamAttemptStatus.IN_PROGRESS) return this.serializeAttempt(attempt, true);
        if (!expired && attempt.mode === ExamAttemptMode.MOCK && attempt.deadlineAt && attempt.deadlineAt <= new Date()) expired = true;
        const snapshot = new Map((attempt.scoringSnapshot as Array<{ questionVersionId: string; correctMarks: string; incorrectMarks: string; unansweredMarks: string }>).map(s => [s.questionVersionId, s]));
        let correct = 0, incorrect = 0, skipped = 0, deleted = 0, score = 0, max = 0;
        const questionResults = attempt.questions.map(q => {
          const policy = snapshot.get(q.questionVersionId) ?? { correctMarks: "0", incorrectMarks: "0", unansweredMarks: "0" };
          if (q.questionVersion.question.sourceDisposition === QuestionSourceDisposition.DELETED) { deleted++; return { ...q, isCorrect: false, awardedScore: "0.000" }; }
          const key = q.questionVersion.correctOptionKey;
          const marks = q.selectedOptionKey ? (q.selectedOptionKey === key ? policy.correctMarks : policy.incorrectMarks) : policy.unansweredMarks;
          const correctAnswer = !!q.selectedOptionKey && q.selectedOptionKey === key;
          if (correctAnswer) correct++; else if (q.selectedOptionKey) incorrect++; else skipped++;
          max += milli(policy.correctMarks);
          score += milli(marks);
          return { ...q, isCorrect: correctAnswer, awardedScore: fixed(marks) };
        });
        const total = attempt.questions.length - deleted;
        const now = new Date();
        const durationSeconds = Math.max(0, Math.floor((Math.min(now.getTime(), attempt.deadlineAt?.getTime() ?? now.getTime()) - attempt.startedAt.getTime()) / 1000));
        const status = expired ? ExamAttemptStatus.EXPIRED : ExamAttemptStatus.COMPLETED;
        const claimed = await tx.examAttempt.updateMany({ where: { id: attempt.id, customerId, status: ExamAttemptStatus.IN_PROGRESS }, data: { status, completedAt: now, totalScore: fixedMills(score), maximumScore: fixedMills(max), correctCount: correct, incorrectCount: incorrect, skippedCount: skipped, deletedCount: deleted, accuracyPercent: total ? fixedMills(Math.round(correct * 100_000 / total)) : "0.000", durationSeconds } });
        if (!claimed.count) {
          const latest = await tx.examAttempt.findUniqueOrThrow({ where: { id: attempt.id }, include: { questions: { orderBy: { position: "asc" }, include: { questionVersion: { include: { question: true, options: true } } } } } });
          return this.serializeAttempt(latest, true);
        }
        const scoringGroups = new Map<string, { ids: string[]; isCorrect: boolean; awardedScore: string }>();
        for (const { id, isCorrect, awardedScore } of questionResults) {
          const key = `${isCorrect}:${awardedScore}`;
          const group = scoringGroups.get(key) ?? { ids: [], isCorrect, awardedScore };
          group.ids.push(id);
          scoringGroups.set(key, group);
        }
        for (const { ids, isCorrect, awardedScore } of scoringGroups.values()) {
          await tx.attemptQuestion.updateMany({ where: { attemptId, id: { in: ids } }, data: { isCorrect, awardedScore, revealedAt: now } });
        }
        const answered = questionResults.filter(row => row.selectedOptionKey && row.questionVersion.question.sourceDisposition !== QuestionSourceDisposition.DELETED);
        const resolvedIds = answered.filter(row => row.isCorrect).map(row => row.questionVersion.questionId);
        if (resolvedIds.length) {
          await tx.customerMistake.updateMany({ where: { customerId, questionId: { in: resolvedIds }, status: MistakeStatus.UNRESOLVED }, data: { status: MistakeStatus.RESOLVED, resolvedAt: now } });
        }
        for (const row of answered.filter(row => !row.isCorrect)) {
          await tx.customerMistake.upsert({
            where: { customerId_questionId: { customerId, questionId: row.questionVersion.questionId } },
            create: { customerId, questionId: row.questionVersion.questionId, status: MistakeStatus.UNRESOLVED, lastIncorrectAttemptQuestionId: row.id, lastIncorrectAt: now, resolvedAt: null },
            update: { status: MistakeStatus.UNRESOLVED, lastIncorrectAttemptQuestionId: row.id, lastIncorrectAt: now, resolvedAt: null },
          });
        }
        return this.serializeAttempt({ ...attempt, status, completedAt: now, totalScore: fixedMills(score), maximumScore: fixedMills(max), correctCount: correct, incorrectCount: incorrect, skippedCount: skipped, deletedCount: deleted, accuracyPercent: total ? fixedMills(Math.round(correct * 100_000 / total)) : "0.000", durationSeconds, questions: questionResults }, true);
      }, { ...attemptTransaction, isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2034") {
        const latest = await this.loadOwned(customerId, attemptId);
        if (latest.status !== ExamAttemptStatus.IN_PROGRESS) return this.serializeAttempt(latest, true);
      }
      throw error;
    }
  }

  private async loadOwned(customerId: string, attemptId: string) {
    const attempt = await this.prisma.examAttempt.findFirst({
      where: { id: attemptId, customerId },
      include: {
        ...attemptDetails,
        questions: {
          orderBy: { position: "asc" },
            include: { questionVersion: { include: { question: { include: { paper: { include: { subject: true } } } }, options: { orderBy: { originalOrder: "asc" } } } } },
        },
      },
    });
    if (!attempt) throw new NotFoundException("Attempt not found");
    const accessible = await this.assertQuestionAccess(customerId, attempt.questions.map(q => ({ tier: q.questionVersion.accessTier, examId: q.questionVersion.question.paper.subject.examId })));
    if (!accessible) throw new ForbiddenException("An active entitlement is required to access this attempt");
    return attempt;
  }

  private async assertQuestionAccess(customerId: string, questions: Array<{ tier: QuestionAccessTier | null; examId: string }>) {
    for (const question of questions) {
      if (!question.tier || !(await this.entitlements.canAccess(customerId, question.tier, question.examId))) return false;
    }
    return true;
  }

  private serializeAttempt(attempt: any, finalReview: boolean) {
    const showAnswers = finalReview || (attempt.mode === ExamAttemptMode.PRACTICE && attempt.status === ExamAttemptStatus.IN_PROGRESS);
    const snapshot = Array.isArray(attempt.scoringSnapshot) ? attempt.scoringSnapshot as { correctMarks: string; incorrectMarks: string; unansweredMarks: string }[] : [];
    const scoringRules = new Map(snapshot.map(({ correctMarks, incorrectMarks, unansweredMarks }) => [
      `${correctMarks}|${incorrectMarks}|${unansweredMarks}`, { correctMarks, incorrectMarks, unansweredMarks },
    ]));
    return {
      id: attempt.id, examId: attempt.examId, paperId: attempt.paperId, examName: attempt.exam?.name ?? null,
      paper: attempt.paper ? {
        paperCode: attempt.paper.paperCode, paperYear: attempt.paper.paperYear, session: attempt.paper.session,
        sourceAttribution: attempt.paper.sourceDocument?.sourceOwner ? {
          owner: attempt.paper.sourceDocument.sourceOwner,
          ...(finalReview ? {
            questionPaperUrl: safeOfficialUrl(attempt.paper.sourceDocument.metadata),
            finalKeyUrl: safeOfficialUrl(attempt.paper.answerKeyDocument?.metadata),
          } : {}),
        } : null,
      } : null, scoringRules: [...scoringRules.values()], serverTime: new Date(),
      mode: attempt.mode, status: attempt.status, language: attempt.language, startedAt: attempt.startedAt, deadlineAt: attempt.deadlineAt,
      completedAt: attempt.completedAt, result: attempt.status === ExamAttemptStatus.IN_PROGRESS ? null : { totalScore: attempt.totalScore, maximumScore: attempt.maximumScore, correctCount: attempt.correctCount, incorrectCount: attempt.incorrectCount, skippedCount: attempt.skippedCount, deletedCount: attempt.deletedCount, accuracyPercent: attempt.accuracyPercent, durationSeconds: attempt.durationSeconds },
      questions: attempt.questions.map((q: any) => this.serializeQuestion(q, showAnswers && (finalReview || !!q.answeredAt), attempt.language)),
    };
  }

  private serializeQuestion(q: any, showAnswer: boolean, lang: ContentLanguage) {
    const optionsByKey = new Map(q.questionVersion.options.map((option: any) => [option.optionKey, option]));
    const orderedKeys = Array.isArray(q.optionOrder) ? q.optionOrder as string[] : q.questionVersion.options.map((option: any) => option.optionKey);
    return { id: q.id, questionId: q.questionVersion.questionId, questionVersionId: q.questionVersion.id, position: q.position, paperId: q.questionVersion.question.paperId, questionText: choose(q.questionVersion.questionText, q.questionVersion.questionTextMl, lang), options: orderedKeys.map((key: string) => optionsByKey.get(key)).filter(Boolean).map((o: any) => ({ key: o.optionKey, text: choose(o.optionText, o.optionTextMl, lang) })), selectedOptionKey: q.selectedOptionKey, markedForReview: q.markedForReview, answeredAt: q.answeredAt, ...(showAnswer ? { correctOptionKey: q.questionVersion.correctOptionKey, isCorrect: q.isCorrect ?? (q.selectedOptionKey ? q.selectedOptionKey === q.questionVersion.correctOptionKey : null), explanation: choose(q.questionVersion.explanation, q.questionVersion.explanationMl, lang) } : {}) };
  }
}

function choose(en: string | null, ml: string | null, lang: ContentLanguage) { return lang === ContentLanguage.ML ? (ml ?? en) : (en ?? ml); }
function safeOfficialUrl(metadata: unknown): string | null {
  if (!metadata || typeof metadata !== "object" || Array.isArray(metadata) || !("officialUrl" in metadata) || typeof metadata.officialUrl !== "string") return null;
  try { const url = new URL(metadata.officialUrl); return url.protocol === "https:" ? url.toString() : null; }
  catch { return null; }
}
function shuffle<T>(items: T[]) { const copy = [...items]; for (let i = copy.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [copy[i], copy[j]] = [copy[j], copy[i]]; } return copy; }
function milli(value: string) { const [whole, frac = ""] = value.split("."); const sign = whole.startsWith("-") ? -1 : 1; return sign * (Math.abs(Number(whole)) * 1000 + Number(frac.padEnd(3, "0").slice(0, 3))); }
function fixed(value: string) { return fixedMills(milli(value)); }
function fixedMills(value: number) { const sign = value < 0 ? "-" : ""; const abs = Math.abs(Math.trunc(value)); return `${sign}${Math.floor(abs / 1000)}.${String(abs % 1000).padStart(3, "0")}`; }
