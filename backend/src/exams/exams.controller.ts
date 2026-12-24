import { BadRequestException, Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Put, Query, Req, UseGuards } from "@nestjs/common";
import { Throttle, ThrottlerGuard } from "@nestjs/throttler";
import { ExamAttemptMode, Role } from "../generated/prisma/client";
import { AuthenticatedRequest } from "../auth/auth.types";
import { CsrfGuard } from "../auth/csrf.guard";
import { Roles } from "../auth/roles.decorator";
import { RolesGuard } from "../auth/roles.guard";
import { SessionGuard } from "../auth/session.guard";
import { AttemptLanguageDto, SaveAnswerDto, StartAttemptDto } from "./exam.dto";
import { ExamService } from "./exam.service";

@Controller("public/examinations")
export class PublicExamsController {
  constructor(private readonly exams: ExamService) {}
  @Get("catalog") catalog() { return this.exams.catalog(); }
}

@Controller()
@UseGuards(SessionGuard, RolesGuard, CsrfGuard)
@Roles(Role.CUSTOMER)
export class ExamsController {
  constructor(private readonly exams: ExamService) {}

  @Get("examinations/catalog") catalog() { return this.exams.catalog(); }
  @Get("examinations/:examId/workspace") workspace(@Param("examId", ParseUUIDPipe) examId: string, @Req() req: AuthenticatedRequest) { return this.exams.workspace(examId, req.auth!.user.id); }
  @Get("examinations/:examId/papers") papers(@Param("examId", ParseUUIDPipe) examId: string, @Req() req: AuthenticatedRequest, @Query("year") year?: string, @Query("session") session?: string, @Query("subjectId") subjectId?: string, @Query("topicId") topicId?: string, @Query("paperCode") paperCode?: string) {
    const parsedYear = year === undefined ? undefined : Number(year);
    if (parsedYear !== undefined && (!Number.isInteger(parsedYear) || parsedYear < 1900 || parsedYear > 2200)) throw new BadRequestException("year is invalid");
    if ([subjectId, topicId].some(value => value !== undefined && !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value))) throw new BadRequestException("subjectId and topicId must be UUIDs");
    if (session && session.length > 80 || paperCode && paperCode.length > 80) throw new BadRequestException("Filter is too long");
    return this.exams.papers(examId, req.auth!.user.id, { year: parsedYear, session, subjectId, topicId, paperCode });
  }

  @Post("examinations/:examId/practice")
  @UseGuards(ThrottlerGuard)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  practice(@Param("examId", ParseUUIDPipe) examId: string, @Body() body: StartAttemptDto, @Req() req: AuthenticatedRequest) { return this.exams.start(req.auth!.user.id, examId, ExamAttemptMode.PRACTICE, body); }

  @Post("examinations/:examId/mock-exams")
  @UseGuards(ThrottlerGuard)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  mock(@Param("examId", ParseUUIDPipe) examId: string, @Body() body: StartAttemptDto, @Req() req: AuthenticatedRequest) { return this.exams.start(req.auth!.user.id, examId, ExamAttemptMode.MOCK, body); }

  @Get("examination-attempts/:id") attempt(@Param("id", ParseUUIDPipe) id: string, @Req() req: AuthenticatedRequest) { return this.exams.getAttempt(req.auth!.user.id, id); }
  @Patch("examination-attempts/:id/language") language(@Param("id", ParseUUIDPipe) id: string, @Body() body: AttemptLanguageDto, @Req() req: AuthenticatedRequest) { return this.exams.setLanguage(req.auth!.user.id, id, body.language); }
  @Put("examination-attempts/:id/questions/:questionId/answer") answer(@Param("id", ParseUUIDPipe) id: string, @Param("questionId", ParseUUIDPipe) questionId: string, @Body() body: SaveAnswerDto, @Req() req: AuthenticatedRequest) { return this.exams.answer(req.auth!.user.id, id, questionId, body.optionKey); }
  @Patch("examination-attempts/:id/questions/:questionId/mark-review") mark(@Param("id", ParseUUIDPipe) id: string, @Param("questionId", ParseUUIDPipe) questionId: string, @Req() req: AuthenticatedRequest) { return this.exams.mark(req.auth!.user.id, id, questionId); }
  @Post("examination-attempts/:id/submit") submit(@Param("id", ParseUUIDPipe) id: string, @Req() req: AuthenticatedRequest) { return this.exams.submit(req.auth!.user.id, id); }
  @Get("examination-attempts/:id/result") result(@Param("id", ParseUUIDPipe) id: string, @Req() req: AuthenticatedRequest) { return this.exams.result(req.auth!.user.id, id); }
  @Get("examination-attempts") history(@Req() req: AuthenticatedRequest, @Query("page") page?: string, @Query("pageSize") pageSize?: string, @Query("status") status?: string, @Query("examId") examId?: string) {
    if (status && status !== "IN_PROGRESS") throw new BadRequestException("Invalid attempt status");
    if (examId && !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(examId)) throw new BadRequestException("Invalid examination ID");
    return this.exams.history(req.auth!.user.id, integer(page, 1, 100000), integer(pageSize, 25, 100), status === "IN_PROGRESS", examId);
  }
}

function integer(raw: string | undefined, fallback: number, max: number) { if (raw === undefined) return fallback; const n = Number(raw); if (!Number.isInteger(n) || n < 1 || n > max) throw new BadRequestException("Pagination values are invalid"); return n; }
