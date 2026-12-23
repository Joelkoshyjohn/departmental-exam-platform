import { BadRequestException, Body, Controller, Get, Param, ParseUUIDPipe, Post, Query, Req, UseGuards } from "@nestjs/common";
import { Throttle, ThrottlerGuard } from "@nestjs/throttler";
import { QuestionReportStatus, Role } from "../generated/prisma/client";
import { AuthenticatedRequest } from "../auth/auth.types";
import { SessionGuard } from "../auth/session.guard";
import { RolesGuard } from "../auth/roles.guard";
import { Roles } from "../auth/roles.decorator";
import { CsrfGuard } from "../auth/csrf.guard";
import { AdminMfaGuard } from "./admin-mfa.guard";
import { VerifiedEmailGuard } from "./verified-email.guard";
import { CreateCorrectionDto, CreateReportDto, ResolveReportDto } from "./question-corrections.dto";
import { QuestionCorrectionsService } from "./question-corrections.service";

@Controller("question-bank/reports")
@UseGuards(SessionGuard, VerifiedEmailGuard, RolesGuard, CsrfGuard)
@Roles(Role.CUSTOMER)
export class CustomerQuestionReportsController {
  constructor(private readonly service: QuestionCorrectionsService) {}
  @Post("questions/:questionId")
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @UseGuards(ThrottlerGuard, SessionGuard, VerifiedEmailGuard, RolesGuard, CsrfGuard)
  create(@Param("questionId", ParseUUIDPipe) questionId: string, @Body() body: CreateReportDto, @Req() req: AuthenticatedRequest) { return this.service.report(questionId, body, req.auth!.user); }
  @Get() list(@Req() req: AuthenticatedRequest, @Query("page") page?: string, @Query("pageSize") pageSize?: string) { return this.service.ownReports(req.auth!.user, integer(page, 1, 100000), integer(pageSize, 25, 100)); }
  @Get(":id") details(@Param("id", ParseUUIDPipe) id: string, @Req() req: AuthenticatedRequest) { return this.service.ownReport(id, req.auth!.user); }
}

@Controller("admin/question-bank")
@UseGuards(SessionGuard, VerifiedEmailGuard, RolesGuard, AdminMfaGuard, CsrfGuard)
@Roles(Role.ADMIN, Role.SUPER_ADMIN)
export class AdminQuestionCorrectionsController {
  constructor(private readonly service: QuestionCorrectionsService) {}
  @Get("reports") queue(@Query("page") page?: string, @Query("pageSize") pageSize?: string, @Query("status") status?: QuestionReportStatus, @Query("search") search?: string) {
    if (status && !Object.values(QuestionReportStatus).includes(status)) throw new BadRequestException("Invalid report status");
    if (search && search.length > 200) throw new BadRequestException("Search is too long");
    return this.service.queue(integer(page, 1, 100000), integer(pageSize, 25, 100), status, search);
  }
  @Get("reports/:id") details(@Param("id", ParseUUIDPipe) id: string) { return this.service.reportDetails(id); }
  @Post("reports/:id/resolve") resolve(@Param("id", ParseUUIDPipe) id: string, @Body() body: ResolveReportDto, @Req() req: AuthenticatedRequest) { return this.service.resolve(id, body, req.auth!.user); }
  @Post("questions/:id/corrections") correction(@Param("id", ParseUUIDPipe) id: string, @Body() body: CreateCorrectionDto, @Req() req: AuthenticatedRequest) { return this.service.createCorrection(id, body, req.auth!.user); }
  @Get("questions/:id/versions") versions(@Param("id", ParseUUIDPipe) id: string) { return this.service.versions(id); }
  @Get("questions/:id/versions/compare") compare(@Param("id", ParseUUIDPipe) id: string, @Query("previousId", ParseUUIDPipe) previousId: string, @Query("correctedId", ParseUUIDPipe) correctedId: string) { return this.service.compare(id, previousId, correctedId); }
}

function integer(raw: string | undefined, fallback: number, max: number) { if (raw === undefined) return fallback; const value = Number(raw); if (!Number.isInteger(value) || value < 1 || value > max) throw new BadRequestException("Pagination values are invalid"); return value; }
