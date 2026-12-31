import { BadRequestException, Body, Controller, Get, Header, Param, ParseUUIDPipe, Post, Query, Req, Res, UseGuards } from "@nestjs/common";
import { Response } from "express";
import { Role } from "../generated/prisma/client";
import { AuthenticatedRequest } from "../auth/auth.types";
import { CsrfGuard } from "../auth/csrf.guard";
import { Roles } from "../auth/roles.decorator";
import { RolesGuard } from "../auth/roles.guard";
import { SessionGuard } from "../auth/session.guard";
import { AdminMfaGuard } from "./admin-mfa.guard";
import { VerifiedEmailGuard } from "./verified-email.guard";
import { ApproveQuestionDto, BulkQuestionIdsDto, PaperPreviewQueryDto, PaperReviewActionDto, PublishQuestionDto, RejectQuestionDto, ReviewCommentDto, WithdrawDto } from "./question-bank-workflow.dto";
import { QuestionBankWorkflowService } from "./question-bank-workflow.service";

@Controller("admin/question-bank")
@UseGuards(SessionGuard, VerifiedEmailGuard, RolesGuard, AdminMfaGuard, CsrfGuard)
@Roles(Role.ADMIN, Role.SUPER_ADMIN)
export class QuestionBankWorkflowController {
  constructor(private readonly workflow: QuestionBankWorkflowService) {}

  @Get("review/papers") papers(@Query("page") page?: string, @Query("search") search?: string) {
    return this.workflow.reviewPapers(integer(page, 1, 100_000), search);
  }
  @Post("papers/:id/review-action") paperAction(@Param("id", ParseUUIDPipe) id: string, @Body() body: PaperReviewActionDto, @Req() req: AuthenticatedRequest) {
    return this.workflow.paperReviewAction(id, body, req.auth!.user);
  }
  @Post("papers/:id/review-action-stream") async paperActionStream(@Param("id", ParseUUIDPipe) id: string, @Body() body: PaperReviewActionDto, @Req() req: AuthenticatedRequest, @Res({ passthrough: true }) response: Response) {
    response.setHeader("Content-Type", "application/x-ndjson");
    response.setHeader("Cache-Control", "no-store");
    await this.workflow.paperReviewActionStream(id, body, req.auth!.user, event => response.write(`${JSON.stringify(event)}\n`));
    response.end();
  }

  @Get("review/queue") queue(@Query("page") page?: string, @Query("pageSize") pageSize?: string, @Query("search") search?: string, @Query("paperId") paperId?: string, @Query("stage") stage?: string) {
    if (paperId && !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(paperId)) throw new BadRequestException("paperId must be a UUID");
    if (stage !== undefined && stage !== "imported-drafts") throw new BadRequestException("Unsupported review queue stage");
    return this.workflow.pendingQueue({ page: integer(page, 1, 100_000), pageSize: integer(pageSize, 25, 100), search, paperId, importedDrafts: stage === "imported-drafts" });
  }
  @Get("questions/:id/review") details(@Param("id", ParseUUIDPipe) id: string) { return this.workflow.details(id); }
  @Get("questions/:id/source-comparison") sourceComparison(@Param("id", ParseUUIDPipe) id: string) { return this.workflow.sourceComparison(id); }
  @Get("papers/:id/review") paperDetails(@Param("id", ParseUUIDPipe) id: string) { return this.workflow.paperDetails(id); }
  @Post("questions/:id/validate") validate(@Param("id", ParseUUIDPipe) id: string, @Req() req: AuthenticatedRequest) { return this.workflow.validate(id, req.auth!.user); }
  @Post("questions/:id/submit-review") submit(@Param("id", ParseUUIDPipe) id: string, @Req() req: AuthenticatedRequest) { return this.workflow.submit(id, req.auth!.user); }
  @Post("questions/:id/approve") approve(@Param("id", ParseUUIDPipe) id: string, @Body() body: ApproveQuestionDto, @Req() req: AuthenticatedRequest) { return this.workflow.approve(id, req.auth!.user, body?.comment); }
  @Post("questions/:id/reject") reject(@Param("id", ParseUUIDPipe) id: string, @Body() body: RejectQuestionDto, @Req() req: AuthenticatedRequest) { return this.workflow.reject(id, body, req.auth!.user); }
  @Post("questions/:id/comments") comment(@Param("id", ParseUUIDPipe) id: string, @Body() body: ReviewCommentDto, @Req() req: AuthenticatedRequest) { return this.workflow.comment(id, body, req.auth!.user); }
  @Post("review/bulk/validate") bulkValidate(@Body() body: BulkQuestionIdsDto, @Req() req: AuthenticatedRequest) { return this.workflow.bulkValidate(body, req.auth!.user); }
  @Post("review/bulk/approve") bulkApprove(@Body() body: BulkQuestionIdsDto, @Req() req: AuthenticatedRequest) { return this.workflow.bulkApprove(body, req.auth!.user); }
  @Post("questions/:id/publish") publishQuestion(@Param("id", ParseUUIDPipe) id: string, @Body() body: PublishQuestionDto, @Req() req: AuthenticatedRequest) { return this.workflow.publishQuestion(id, body, req.auth!.user); }
  @Post("papers/:id/publish") publishPaper(@Param("id", ParseUUIDPipe) id: string, @Body() body: PublishQuestionDto, @Req() req: AuthenticatedRequest) { return this.workflow.publishPaper(id, body, req.auth!.user); }
  @Post("questions/:id/withdraw") withdrawQuestion(@Param("id", ParseUUIDPipe) id: string, @Body() body: WithdrawDto, @Req() req: AuthenticatedRequest) { return this.workflow.withdrawQuestion(id, body, req.auth!.user); }
  @Post("papers/:id/withdraw") withdrawPaper(@Param("id", ParseUUIDPipe) id: string, @Body() body: WithdrawDto, @Req() req: AuthenticatedRequest) { return this.workflow.withdrawPaper(id, body, req.auth!.user); }
  @Get("papers/:id/preview") preview(@Param("id", ParseUUIDPipe) id: string, @Query() query: PaperPreviewQueryDto) { return this.workflow.adminPreview(id, query.accessTier, query.bookletCode); }
}

@Controller("question-bank/public")
export class PublicQuestionBankController {
  constructor(private readonly workflow: QuestionBankWorkflowService) {}
  @Header("Cache-Control", "private, no-store")
  @Get("papers/:id/preview") preview(@Param("id", ParseUUIDPipe) id: string, @Query("bookletCode") bookletCode?: string) { return this.workflow.publicFreePreview(id, bookletCode); }
}

function integer(raw: string | undefined, fallback: number, max: number) { if (raw === undefined) return fallback; const value = Number(raw); if (!Number.isInteger(value) || value < 1 || value > max) throw new BadRequestException("Pagination values are invalid"); return value; }
