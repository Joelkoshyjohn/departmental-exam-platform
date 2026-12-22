import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query, Req, UseGuards } from "@nestjs/common";
import { Role } from "../generated/prisma/client";
import { AuthenticatedRequest } from "../auth/auth.types";
import { CsrfGuard } from "../auth/csrf.guard";
import { Roles } from "../auth/roles.decorator";
import { RolesGuard } from "../auth/roles.guard";
import { SessionGuard } from "../auth/session.guard";
import { AdminMfaGuard } from "./admin-mfa.guard";
import { VerifiedEmailGuard } from "./verified-email.guard";
import { CategoryDto, CreateDraftQuestionDto, CreateExamDto, CreatePaperDto, EntityDto, PageQueryDto, QuestionQueryDto, UpdateCategoryDto, UpdateDraftQuestionDto, UpdateEntityDto, UpdateExamDto, UpdatePaperDto } from "./question-bank.dto";
import { QuestionBankService } from "./question-bank.service";

@Controller("admin/question-bank")
@UseGuards(SessionGuard, VerifiedEmailGuard, RolesGuard, AdminMfaGuard, CsrfGuard)
@Roles(Role.ADMIN, Role.SUPER_ADMIN)
export class QuestionBankController {
  constructor(private readonly bank: QuestionBankService) {}

  @Get("categories") categories(@Query() query: PageQueryDto) { return this.bank.listCategories(query); }
  @Post("categories") createCategory(@Body() body: CategoryDto, @Req() request: AuthenticatedRequest) { return this.bank.createCategory(body, request.auth!.user); }
  @Patch("categories/:id") updateCategory(@Param("id", ParseUUIDPipe) id: string, @Body() body: UpdateCategoryDto, @Req() request: AuthenticatedRequest) { return this.bank.updateCategory(id, body, request.auth!.user); }
  @Post("categories/:id/archive") archiveCategory(@Param("id", ParseUUIDPipe) id: string, @Req() request: AuthenticatedRequest) { return this.bank.archiveCategory(id, request.auth!.user); }

  @Get("exams") exams(@Query() query: PageQueryDto) { return this.bank.listExams(query); }
  @Post("exams") createExam(@Body() body: CreateExamDto, @Req() request: AuthenticatedRequest) { return this.bank.createExam(body, request.auth!.user); }
  @Get("exams/:id") exam(@Param("id", ParseUUIDPipe) id: string) { return this.bank.getExam(id); }
  @Patch("exams/:id") updateExam(@Param("id", ParseUUIDPipe) id: string, @Body() body: UpdateExamDto, @Req() request: AuthenticatedRequest) { return this.bank.updateExam(id, body, request.auth!.user); }
  @Post("exams/:id/archive") archiveExam(@Param("id", ParseUUIDPipe) id: string, @Req() request: AuthenticatedRequest) { return this.bank.archiveExam(id, request.auth!.user); }

  @Get("exams/:examId/subjects") subjects(@Param("examId", ParseUUIDPipe) examId: string, @Query() query: PageQueryDto) { return this.bank.listSubjects(examId, query); }
  @Post("exams/:examId/subjects") createSubject(@Param("examId", ParseUUIDPipe) examId: string, @Body() body: EntityDto, @Req() request: AuthenticatedRequest) { return this.bank.createSubject(examId, body, request.auth!.user); }
  @Patch("subjects/:id") updateSubject(@Param("id", ParseUUIDPipe) id: string, @Body() body: UpdateEntityDto, @Req() request: AuthenticatedRequest) { return this.bank.updateSubject(id, body, request.auth!.user); }
  @Post("subjects/:id/archive") archiveSubject(@Param("id", ParseUUIDPipe) id: string, @Req() request: AuthenticatedRequest) { return this.bank.archiveSubject(id, request.auth!.user); }

  @Get("subjects/:subjectId/topics") topics(@Param("subjectId", ParseUUIDPipe) id: string, @Query() query: PageQueryDto) { return this.bank.listTopics(id, query); }
  @Post("subjects/:subjectId/topics") createTopic(@Param("subjectId", ParseUUIDPipe) id: string, @Body() body: EntityDto, @Req() request: AuthenticatedRequest) { return this.bank.createTopic(id, body, request.auth!.user); }
  @Patch("topics/:id") updateTopic(@Param("id", ParseUUIDPipe) id: string, @Body() body: UpdateEntityDto, @Req() request: AuthenticatedRequest) { return this.bank.updateTopic(id, body, request.auth!.user); }
  @Post("topics/:id/archive") archiveTopic(@Param("id", ParseUUIDPipe) id: string, @Req() request: AuthenticatedRequest) { return this.bank.archiveTopic(id, request.auth!.user); }

  @Get("subjects/:subjectId/papers") papers(@Param("subjectId", ParseUUIDPipe) id: string, @Query() query: PageQueryDto) { return this.bank.listPapers(id, query); }
  @Post("subjects/:subjectId/papers") createPaper(@Param("subjectId", ParseUUIDPipe) id: string, @Body() body: CreatePaperDto, @Req() request: AuthenticatedRequest) { return this.bank.createPaper(id, body, request.auth!.user); }
  @Patch("papers/:id") updatePaper(@Param("id", ParseUUIDPipe) id: string, @Body() body: UpdatePaperDto, @Req() request: AuthenticatedRequest) { return this.bank.updatePaper(id, body, request.auth!.user); }
  @Post("papers/:id/archive") archivePaper(@Param("id", ParseUUIDPipe) id: string, @Req() request: AuthenticatedRequest) { return this.bank.archivePaper(id, request.auth!.user); }

  @Get("questions") questions(@Query() query: QuestionQueryDto) { return this.bank.listQuestions(query); }
  @Post("papers/:paperId/questions") createDraftQuestion(@Param("paperId", ParseUUIDPipe) id: string, @Body() body: CreateDraftQuestionDto, @Req() request: AuthenticatedRequest) { return this.bank.createDraftQuestion(id, body, request.auth!.user); }
  @Patch("questions/:id/draft") updateDraftQuestion(@Param("id", ParseUUIDPipe) id: string, @Body() body: UpdateDraftQuestionDto, @Req() request: AuthenticatedRequest) { return this.bank.updateDraftQuestion(id, body, request.auth!.user); }
  @Post("questions/:id/archive") archiveQuestion(@Param("id", ParseUUIDPipe) id: string, @Req() request: AuthenticatedRequest) { return this.bank.archiveQuestion(id, request.auth!.user); }
}
