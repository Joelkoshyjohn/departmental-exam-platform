import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { Prisma, ContentLanguage, ExamAttemptMode, ExamAttemptStatus, QuestionAccessTier, QuestionLifecycle, QuestionSourceDisposition } from "../generated/prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { FreeOnlyEntitlementService } from "./entitlement.service";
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

@Injectable()
export class ExamService {
  constructor(private readonly prisma: PrismaService, private readonly entitlements: FreeOnlyEntitlementService) {}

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
    const result = new Map<string, { id: string; code: string; name: string; exams: unknown[] }>();
    for (const category of categories) {
      const code = category.code.toUpperCase();
      const key = code.startsWith("KSR") ? "KSR" : code;
      const workspace = result.get(key) ?? { id: key, code: key, name: key === "KSR" ? "KSR" : category.name, exams: [] };
      workspace.exams.push(...category.exams.map((exam) => ({
        id: exam.id, code: exam.code, name: exam.name,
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
    const [papers, questionCount, attempts, answered] = await Promise.all([
      this.prisma.examinationPaper.count({ where: { archivedAt: null, subject: { archivedAt: null, examId }, questions: { some: { lifecycle: QuestionLifecycle.PUBLISHED, archivedAt: null, withdrawnAt: null, sourceDisposition: QuestionSourceDisposition.ACTIVE, versions: { some: { lifecycle: QuestionLifecycle.PUBLISHED, publishedAt: { not: null }, accessTier: QuestionAccessTier.FREE_SAMPLE } } } } } }),
      this.prisma.questionVersion.count({ where: { ...publishedWhere, accessTier: QuestionAccessTier.FREE_SAMPLE, question: { ...publishedWhere.question, paper: { ...publishedWhere.question.paper, subject: { examId, archivedAt: null } } } } }),
      this.prisma.examAttempt.count({ where: { customerId, examId, status: ExamAttemptStatus.COMPLETED } }),
      this.prisma.attemptQuestion.count({ where: { attempt: { customerId, examId }, answeredAt: { not: null } } }),
    ]);
    const completedResults = await this.prisma.examAttempt.findMany({ where: { customerId, examId, status: ExamAttemptStatus.COMPLETED }, select: { correctCount: true, deletedCount: true, questions: { select: { id: true } } } });
    const total = completedResults.reduce((n, x) => n + x.questions.length - (x.deletedCount ?? 0), 0);
    const correct = completedResults.reduce((n, x) => n + (x.correctCount ?? 0), 0);
    return { exam, stats: { availablePapers: papers, availableQuestions: questionCount, completedExams: attempts, answeredQuestions: answered, accuracyPercent: total ? Number((100 * correct / total).toFixed(2)) : null } };
  }

  async papers(examId: string, query: { year?: number; session?: string; subjectId?: string; topicId?: string; paperCode?: string }) {
    const papers = await this.prisma.examinationPaper.findMany({
      where: { archivedAt: null, ...(query.year !== undefined ? { paperYear: query.year } : {}), ...(query.session ? { session: query.session } : {}), ...(query.paperCode ? { paperCode: { contains: query.paperCode, mode: "insensitive" as const } } : {}), subject: { examId, archivedAt: null, ...(query.subjectId ? { id: query.subjectId } : {}), exam: { archivedAt: null, category: { isActive: true, archivedAt: null } } }, questions: { some: { ...publishedQuestionWhere, ...(query.topicId ? { topics: { some: { topicId: query.topicId, topic: { archivedAt: null, subject: { examId } } } } } : {}) } } },
      orderBy: [{ paperYear: "desc" }, { session: "asc" }], include: { subject: { select: { id: true, name: true } } },
    });
    const withCounts = await Promise.all(papers.map(async paper => ({ ...paper, questionCount: await this.prisma.questionVersion.count({ where: { ...publishedWhere, accessTier: QuestionAccessTier.FREE_SAMPLE, question: { ...publishedWhere.question, paperId: paper.id } } }) })));
    return withCounts.filter(paper => paper.questionCount > 0);
  }

  async start(customerId: string, examId: string, mode: ExamAttemptMode, input: StartAttemptDto) {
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
      where: { ...publishedWhere, question: { ...publishedWhere.question, paper: { ...publishedWhere.question.paper, subject: { examId, archivedAt: null }, ...(input.paperId ? { id: input.paperId } : {}) } } },
      orderBy: [{ question: { paper: { paperYear: "desc" } } }, { question: { originalQuestionNumber: "asc" } }],
      include: { question: { select: { id: true, originalQuestionNumber: true, sourceDisposition: true, paper: { select: { id: true, paperCode: true, scoringPolicy: true } } } }, options: { orderBy: { originalOrder: "asc" } }, bookletMappings: input.bookletCode ? { where: { paperBooklet: { code: input.bookletCode } } } : false },
    });
    const eligible = versions.filter(v => v.accessTier === QuestionAccessTier.FREE_SAMPLE);
    if (!versions.length) throw new NotFoundException("No published questions are available");
    if (input.paperId && eligible.length !== versions.length) throw new ForbiddenException("This paper contains content that is not available to this account");
    if (!eligible.length) throw new ForbiddenException("Premium content is unavailable");
    if (input.bookletCode && eligible.some(version => !version.bookletMappings.length)) throw new BadRequestException("Booklet question mappings are incomplete");
    const ordered = input.bookletCode ? [...eligible].sort((a, b) => a.bookletMappings[0].originalQuestionNumber.localeCompare(b.bookletMappings[0].originalQuestionNumber, "en", { numeric: true })) : eligible;
    const selected = input.paperId ? ordered.slice(0, input.questionCount ?? ordered.length) : shuffle(eligible).slice(0, input.questionCount ?? Math.min(50, eligible.length));
    for (const version of selected) await this.entitlements.assertCanAccess(customerId, version.accessTier!);
    const scoringSnapshot = selected.map(v => ({ questionVersionId: v.id, questionId: v.question.id, paperId: v.question.paper.id, correctMarks: v.question.paper.scoringPolicy?.correctMarks.toFixed(3) ?? "0.000", incorrectMarks: v.question.paper.scoringPolicy?.incorrectMarks.toFixed(3) ?? "0.000", unansweredMarks: v.question.paper.scoringPolicy?.unansweredMarks.toFixed(3) ?? "0.000", accessTier: v.accessTier }));
    if (selected.some(v => !v.question.paper.scoringPolicy)) throw new BadRequestException("Every selected paper requires a scoring policy");
    const startedAt = new Date();
    const duration = Number(process.env.MOCK_EXAM_DURATION_MINUTES ?? 120);
    if (!Number.isInteger(duration) || duration < 1 || duration > 360) throw new BadRequestException("Mock exam duration configuration is invalid");
    const deadlineAt = mode === ExamAttemptMode.MOCK ? new Date(startedAt.getTime() + duration * 60_000) : null;
    const created = await this.prisma.examAttempt.create({ data: { customerId, examId, paperId: input.paperId ?? null, mode, language: input.language ?? ContentLanguage.EN, startedAt, deadlineAt, scoringSnapshot, questions: { create: selected.map((v, index) => ({ questionVersionId: v.id, position: index + 1, optionOrder: (input.bookletCode ? v.bookletMappings[0].optionOrder : v.options.map(o => o.optionKey)) as Prisma.InputJsonValue })) } }, include: { questions: { orderBy: { position: "asc" }, include: { questionVersion: { include: { question: true, options: { orderBy: { originalOrder: "asc" } } } } } } } });
    return this.serializeAttempt(created, false);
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
    let deadlineExpired = false;
    try {
      const savedState = await this.prisma.$transaction(async tx => {
        await tx.$queryRaw(Prisma.sql`SELECT "id" FROM "ExamAttempt" WHERE "id" = ${attemptId}::uuid AND "customerId" = ${customerId}::uuid FOR UPDATE`);
        const attempt = await tx.examAttempt.findFirst({ where: { id: attemptId, customerId }, include: { questions: { orderBy: { position: "asc" }, include: { questionVersion: { include: { question: true, options: { orderBy: { originalOrder: "asc" } } } } } } } });
        if (!attempt) throw new NotFoundException("Attempt not found");
        if (attempt.status !== ExamAttemptStatus.IN_PROGRESS) throw new BadRequestException("Attempt is already finalized");
        if (attempt.mode === ExamAttemptMode.MOCK && attempt.deadlineAt && attempt.deadlineAt <= new Date()) { deadlineExpired = true; throw new BadRequestException("Examination deadline has passed"); }
        const row = attempt.questions.find(q => q.id === attemptQuestionId);
        if (!row) throw new NotFoundException("Attempt question not found");
        if (attempt.mode === ExamAttemptMode.PRACTICE && row.revealedAt) throw new BadRequestException("Answered practice questions cannot be changed after feedback is revealed");
        if (optionKey !== undefined && optionKey !== null && !row.questionVersion.options.some(o => o.optionKey === optionKey)) throw new BadRequestException("Answer option is invalid");
        await tx.attemptQuestion.update({ where: { id: row.id }, data: { selectedOptionKey: optionKey ?? null, answeredAt: optionKey ? new Date() : null, revealedAt: attempt.mode === ExamAttemptMode.PRACTICE && optionKey ? new Date() : null } });
        const saved = { ...row, selectedOptionKey: optionKey ?? null, answeredAt: optionKey ? new Date() : null, revealedAt: attempt.mode === ExamAttemptMode.PRACTICE && optionKey ? new Date() : null };
        return { saved, mode: attempt.mode, language: attempt.language };
      });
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

  async history(customerId: string, page = 1, pageSize = 25) {
    const [items, total] = await Promise.all([this.prisma.examAttempt.findMany({ where: { customerId, status: { in: [ExamAttemptStatus.COMPLETED, ExamAttemptStatus.EXPIRED] } }, orderBy: { completedAt: "desc" }, skip: (page - 1) * pageSize, take: pageSize, select: { id: true, examId: true, paperId: true, mode: true, status: true, startedAt: true, completedAt: true, totalScore: true, maximumScore: true, correctCount: true, incorrectCount: true, skippedCount: true, deletedCount: true, accuracyPercent: true, durationSeconds: true } }), this.prisma.examAttempt.count({ where: { customerId, status: { in: [ExamAttemptStatus.COMPLETED, ExamAttemptStatus.EXPIRED] } } })]);
    return { items, page, pageSize, total };
  }

  private async finish(customerId: string, attemptId: string, expired: boolean) {
    try {
      return await this.prisma.$transaction(async tx => {
        const attempt = await tx.examAttempt.findFirst({ where: { id: attemptId, customerId }, include: { questions: { orderBy: { position: "asc" }, include: { questionVersion: { include: { question: true, options: true } } } } } });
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
        for (const row of questionResults) await tx.attemptQuestion.update({ where: { id: row.id }, data: { isCorrect: row.isCorrect, awardedScore: row.awardedScore, revealedAt: now } });
        return this.serializeAttempt({ ...attempt, status, completedAt: now, totalScore: fixedMills(score), maximumScore: fixedMills(max), correctCount: correct, incorrectCount: incorrect, skippedCount: skipped, deletedCount: deleted, accuracyPercent: total ? fixedMills(Math.round(correct * 100_000 / total)) : "0.000", durationSeconds, questions: questionResults }, true);
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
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
        questions: {
          orderBy: { position: "asc" },
          include: { questionVersion: { include: { question: true, options: { orderBy: { originalOrder: "asc" } } } } },
        },
      },
    });
    if (!attempt) throw new NotFoundException("Attempt not found");
    return attempt;
  }

  private serializeAttempt(attempt: any, finalReview: boolean) {
    const showAnswers = finalReview || (attempt.mode === ExamAttemptMode.PRACTICE && attempt.status === ExamAttemptStatus.IN_PROGRESS);
    return { id: attempt.id, examId: attempt.examId, paperId: attempt.paperId, mode: attempt.mode, status: attempt.status, language: attempt.language, startedAt: attempt.startedAt, deadlineAt: attempt.deadlineAt, completedAt: attempt.completedAt, result: attempt.status === ExamAttemptStatus.IN_PROGRESS ? null : { totalScore: attempt.totalScore, maximumScore: attempt.maximumScore, correctCount: attempt.correctCount, incorrectCount: attempt.incorrectCount, skippedCount: attempt.skippedCount, deletedCount: attempt.deletedCount, accuracyPercent: attempt.accuracyPercent, durationSeconds: attempt.durationSeconds }, questions: attempt.questions.map((q: any) => this.serializeQuestion(q, showAnswers && (finalReview || !!q.answeredAt), attempt.language)) };
  }

  private serializeQuestion(q: any, showAnswer: boolean, lang: ContentLanguage) {
    const optionsByKey = new Map(q.questionVersion.options.map((option: any) => [option.optionKey, option]));
    const orderedKeys = Array.isArray(q.optionOrder) ? q.optionOrder as string[] : q.questionVersion.options.map((option: any) => option.optionKey);
    return { id: q.id, questionId: q.questionVersion.questionId, questionVersionId: q.questionVersion.id, position: q.position, paperId: q.questionVersion.question.paperId, questionText: choose(q.questionVersion.questionText, q.questionVersion.questionTextMl, lang), options: orderedKeys.map((key: string) => optionsByKey.get(key)).filter(Boolean).map((o: any) => ({ key: o.optionKey, text: choose(o.optionText, o.optionTextMl, lang) })), selectedOptionKey: q.selectedOptionKey, markedForReview: q.markedForReview, answeredAt: q.answeredAt, ...(showAnswer ? { correctOptionKey: q.questionVersion.correctOptionKey, isCorrect: q.isCorrect ?? (q.selectedOptionKey ? q.selectedOptionKey === q.questionVersion.correctOptionKey : null), explanation: choose(q.questionVersion.explanation, q.questionVersion.explanationMl, lang) } : {}) };
  }
}

function choose(en: string | null, ml: string | null, lang: ContentLanguage) { return lang === ContentLanguage.ML ? (ml ?? en) : (en ?? ml); }
function shuffle<T>(items: T[]) { const copy = [...items]; for (let i = copy.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [copy[i], copy[j]] = [copy[j], copy[i]]; } return copy; }
function milli(value: string) { const [whole, frac = ""] = value.split("."); const sign = whole.startsWith("-") ? -1 : 1; return sign * (Math.abs(Number(whole)) * 1000 + Number(frac.padEnd(3, "0").slice(0, 3))); }
function fixed(value: string) { return fixedMills(milli(value)); }
function fixedMills(value: number) { const sign = value < 0 ? "-" : ""; const abs = Math.abs(Math.trunc(value)); return `${sign}${Math.floor(abs / 1000)}.${String(abs % 1000).padStart(3, "0")}`; }
