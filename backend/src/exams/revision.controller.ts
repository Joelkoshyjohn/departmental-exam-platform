import { BadRequestException, Body, Controller, Delete, Get, Param, ParseUUIDPipe, Post, Query, Req, UseGuards } from "@nestjs/common";
import { Throttle, ThrottlerGuard } from "@nestjs/throttler";
import { Role } from "../generated/prisma/client";
import { AuthenticatedRequest } from "../auth/auth.types";
import { CsrfGuard } from "../auth/csrf.guard";
import { Roles } from "../auth/roles.decorator";
import { RolesGuard } from "../auth/roles.guard";
import { SessionGuard } from "../auth/session.guard";
import { BookmarkSearchDto, CreateBookmarkDto, StartRevisionDto, StartSavedRevisionDto } from "./revision.dto";
import { ExamService } from "./exam.service";
import { RevisionService } from "./revision.service";

@Controller()
@UseGuards(SessionGuard, RolesGuard, CsrfGuard)
@Roles(Role.CUSTOMER)
export class RevisionController {
  constructor(private readonly revision: RevisionService, private readonly exams: ExamService) {}

  @Post("revision/bookmarks") addBookmark(@Body() body: CreateBookmarkDto, @Req() req: AuthenticatedRequest) { return this.revision.addBookmark(req.auth!.user.id, body.questionId); }
  @Delete("revision/bookmarks/:id") removeBookmark(@Param("id", ParseUUIDPipe) id: string, @Req() req: AuthenticatedRequest) { return this.revision.removeBookmark(req.auth!.user.id, id); }
  @Get("revision/bookmarks") bookmarks(@Query() query: BookmarkSearchDto, @Req() req: AuthenticatedRequest) { return this.revision.bookmarks(req.auth!.user.id, query, query.page ?? 1, query.pageSize ?? 25); }

  @Get("revision/mistakes") mistakes(@Req() req: AuthenticatedRequest, @Query("examId") examId?: string, @Query("page") page?: string, @Query("pageSize") pageSize?: string, @Query("subjectId") subjectId?: string) {
    if (examId && !uuid(examId)) throw new BadRequestException("examId must be a UUID");
    if (subjectId && !uuid(subjectId)) throw new BadRequestException("subjectId must be a UUID");
    return this.revision.mistakes(req.auth!.user.id, examId, integer(page, 1, 100000), integer(pageSize, 25, 100), subjectId);
  }

  @Post("examinations/:examId/bookmarks/practice") @UseGuards(ThrottlerGuard) @Throttle({ default: { limit: 10, ttl: 60_000 } })
  bookmarkPractice(@Param("examId", ParseUUIDPipe) examId: string, @Body() body: StartSavedRevisionDto, @Req() req: AuthenticatedRequest) { return this.revision.startBookmarks(req.auth!.user.id, examId, body); }
  @Post("examinations/:examId/mistakes/practice") @UseGuards(ThrottlerGuard) @Throttle({ default: { limit: 10, ttl: 60_000 } })
  mistakePractice(@Param("examId", ParseUUIDPipe) examId: string, @Body() body: StartSavedRevisionDto, @Req() req: AuthenticatedRequest) { return this.revision.startMistakes(req.auth!.user.id, examId, body); }
  @Post("examinations/:examId/topics/:topicId/practice") @UseGuards(ThrottlerGuard) @Throttle({ default: { limit: 10, ttl: 60_000 } })
  topicPractice(@Param("examId", ParseUUIDPipe) examId: string, @Param("topicId", ParseUUIDPipe) topicId: string, @Body() body: StartRevisionDto, @Req() req: AuthenticatedRequest) { return this.revision.startTopic(req.auth!.user.id, examId, topicId, body); }
  @Post("examinations/:examId/unattempted/practice") @UseGuards(ThrottlerGuard) @Throttle({ default: { limit: 10, ttl: 60_000 } })
  unattemptedPractice(@Param("examId", ParseUUIDPipe) examId: string, @Body() body: StartRevisionDto, @Req() req: AuthenticatedRequest) { return this.revision.startUnattempted(req.auth!.user.id, examId, body); }

  @Get("examination-workspaces/:workspaceCode") workspace(@Param("workspaceCode") code: string, @Req() req: AuthenticatedRequest) { return this.exams.workspaceGroup(code, req.auth!.user.id); }
  @Get("examinations/:examId/topics/performance") topicPerformance(@Param("examId", ParseUUIDPipe) examId: string, @Req() req: AuthenticatedRequest) { return this.exams.topicPerformance(examId, req.auth!.user.id); }

}

function integer(raw: string | number | undefined, fallback: number, max: number) { if (raw === undefined) return fallback; const n = Number(raw); if (!Number.isInteger(n) || n < 1 || n > max) throw new BadRequestException("Pagination values are invalid"); return n; }
function uuid(value: string) { return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value); }
