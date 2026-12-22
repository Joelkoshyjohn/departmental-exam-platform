import { BadRequestException, Body, Controller, Get, Headers, Param, ParseUUIDPipe, Patch, Post, Query, Req, Res, UploadedFiles, UseGuards, UseInterceptors } from "@nestjs/common";
import { FileFieldsInterceptor } from "@nestjs/platform-express";
import { Throttle, ThrottlerGuard } from "@nestjs/throttler";
import { memoryStorage } from "multer";
import { Response } from "express";
import { Role } from "../generated/prisma/client";
import { AuthenticatedRequest } from "../auth/auth.types";
import { AdminMfaGuard } from "./admin-mfa.guard";
import { VerifiedEmailGuard } from "./verified-email.guard";
import { DocumentSecurityService } from "./document-security.service";
import { QuestionBankImportService } from "./question-bank-import.service";
import { SourceEvidenceDto } from "./question-bank-workflow.dto";
import { SourceProvenanceDto } from "./question-bank-import.dto";
import { CsrfGuard } from "../auth/csrf.guard";
import { Roles } from "../auth/roles.decorator";
import { RolesGuard } from "../auth/roles.guard";
import { SessionGuard } from "../auth/session.guard";

const uploads = FileFieldsInterceptor([{ name: "manifest", maxCount: 1 }, { name: "questionPaper", maxCount: 1 }, { name: "answerKey", maxCount: 1 }], {
  storage: memoryStorage(), limits: { files: 3, fields: 8, parts: 12, fileSize: Math.min(Number(process.env.DOCUMENT_MAX_PDF_BYTES ?? 25 * 1024 * 1024), 100 * 1024 * 1024) },
});

@Controller("admin/question-bank")
@UseGuards(SessionGuard, VerifiedEmailGuard, RolesGuard, AdminMfaGuard, CsrfGuard)
@Roles(Role.ADMIN, Role.SUPER_ADMIN)
export class QuestionBankImportController {
  constructor(private readonly imports: QuestionBankImportService, private readonly documents: DocumentSecurityService) {}

  @Post("imports/preview") @Throttle({ default: { limit: 3, ttl: 60_000 } }) @UseGuards(SessionGuard, VerifiedEmailGuard, RolesGuard, AdminMfaGuard, CsrfGuard, ThrottlerGuard)
  @UseInterceptors(uploads)
  preview(@UploadedFiles() files: Record<string, Express.Multer.File[]>) { return this.imports.preview(required(files, "manifest"), required(files, "questionPaper"), files.answerKey?.[0]); }

  @Post("imports") @Throttle({ default: { limit: 5, ttl: 60_000 } }) @UseGuards(SessionGuard, VerifiedEmailGuard, RolesGuard, AdminMfaGuard, CsrfGuard, ThrottlerGuard)
  @UseInterceptors(uploads)
  create(@UploadedFiles() files: Record<string, Express.Multer.File[]>, @Headers("idempotency-key") key: string, @Req() request: AuthenticatedRequest) { return this.imports.create(required(files, "manifest"), required(files, "questionPaper"), files.answerKey?.[0], key, request.auth!.user); }

  @Post("documents") @Throttle({ default: { limit: 5, ttl: 60_000 } }) @UseGuards(SessionGuard, VerifiedEmailGuard, RolesGuard, AdminMfaGuard, CsrfGuard, ThrottlerGuard)
  @UseInterceptors(FileFieldsInterceptor([{ name: "file", maxCount: 1 }], { storage: memoryStorage(), limits: { files: 1, fields: 5, parts: 6, fileSize: Math.min(Number(process.env.DOCUMENT_MAX_PDF_BYTES ?? 25 * 1024 * 1024), 100 * 1024 * 1024) } }))
  async uploadDocument(@UploadedFiles() files: Record<string, Express.Multer.File[]>, @Req() request: AuthenticatedRequest) {
    const file = required(files, "file");
    const provenance = request.body as SourceProvenanceDto;
    if (!provenance || typeof provenance !== "object" || !["UNKNOWN", "CONFIRMED", "NOT_GRANTED"].includes(provenance.reproductionPermissionStatus)) throw new BadRequestException("Document provenance and reproduction permission are required");
    const checked = await this.documents.inspect(file, file.originalname.toLowerCase().endsWith(".pdf") ? "pdf" : "json");
    return this.documents.persistUpload(checked, provenance, request.auth!.user);
  }

  @Get("documents/:id")
  async retrieveDocument(@Param("id", ParseUUIDPipe) id: string, @Req() request: AuthenticatedRequest, @Res() response: Response) {
    const result = await this.documents.retrieve(id, request.auth!.user);
    response.setHeader("Cache-Control", "private, no-store"); response.setHeader("X-Content-Type-Options", "nosniff");
    response.setHeader("Content-Type", result.document.mimeType); response.setHeader("Content-Disposition", `attachment; filename="${result.document.id}.${result.document.mimeType === "application/pdf" ? "pdf" : "json"}"`);
    response.send(result.buffer);
  }

  @Patch("documents/:id/permission-evidence") updateSourceEvidence(@Param("id", ParseUUIDPipe) id: string, @Body() body: SourceEvidenceDto, @Req() request: AuthenticatedRequest) { return this.documents.updateSourceEvidence(id, body, request.auth!.user); }

  @Get("imports/schema") schema() { return this.imports.schema(); }
  @Get("imports") list(@Query("page") page?: string, @Query("pageSize") pageSize?: string, @Query("search") search?: string) { return this.imports.list(numberQuery(page, 1, 100_000), numberQuery(pageSize, 25, 100), search); }
  @Get("imports/:id") get(@Param("id", ParseUUIDPipe) id: string) { return this.imports.get(id); }
  @Get("imports/:id/questions") questions(@Param("id", ParseUUIDPipe) id: string, @Query("page") page?: string, @Query("pageSize") pageSize?: string) { return this.imports.questions(id, numberQuery(page, 1, 100_000), numberQuery(pageSize, 25, 100)); }
  @Post("imports/:id/retry") @Throttle({ default: { limit: 2, ttl: 60_000 } }) @UseGuards(SessionGuard, VerifiedEmailGuard, RolesGuard, AdminMfaGuard, CsrfGuard, ThrottlerGuard)
  retry(@Param("id", ParseUUIDPipe) id: string, @Req() request: AuthenticatedRequest) { return this.imports.retry(id, request.auth!.user); }
  @Post("imports/:id/cancel") cancel(@Param("id", ParseUUIDPipe) id: string, @Req() request: AuthenticatedRequest) { return this.imports.cancel(id, request.auth!.user); }
}

function required(files: Record<string, Express.Multer.File[]>, name: string): Express.Multer.File { const value = files?.[name]?.[0]; if (!value) throw new BadRequestException(`${name} file is required`); return value; }
function numberQuery(raw: string | undefined, fallback: number, max: number) { if (raw === undefined) return fallback; const value = Number(raw); if (!Number.isInteger(value) || value < 1 || value > max) throw new BadRequestException("Pagination values are invalid"); return value; }
