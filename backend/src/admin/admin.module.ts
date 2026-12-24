import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module";
import { PrismaModule } from "../prisma/prisma.module";
import { CsrfGuard } from "../auth/csrf.guard";
import { RolesGuard } from "../auth/roles.guard";
import { SessionGuard } from "../auth/session.guard";
import { AdminAuditService } from "./admin-audit.service";
import { AdminController } from "./admin.controller";
import { AdminMfaGuard } from "./admin-mfa.guard";
import { VerifiedEmailGuard } from "./verified-email.guard";
import { QuestionBankController } from "./question-bank.controller";
import { QuestionBankService } from "./question-bank.service";
import { QuestionBankImportController } from "./question-bank-import.controller";
import { QuestionBankImportService } from "./question-bank-import.service";
import { ClamAvScannerService } from "./clamav-scanner.service";
import { PrivateDocumentStorageService } from "./private-document-storage.service";
import { DocumentSecurityService } from "./document-security.service";
import { QuestionBankWorkflowController, PublicQuestionBankController } from "./question-bank-workflow.controller";
import { QuestionBankWorkflowService } from "./question-bank-workflow.service";
import { AdminQuestionCorrectionsController, CustomerQuestionReportsController } from "./question-corrections.controller";
import { QuestionCorrectionsService } from "./question-corrections.service";
import { SubscriptionsModule } from "../subscriptions/subscriptions.module";
import { AdminOperationsController } from "./admin-operations.controller";
import { AdminOperationsService } from "./admin-operations.service";

@Module({
  imports: [PrismaModule, AuthModule, SubscriptionsModule],
  controllers: [AdminController, AdminOperationsController, QuestionBankController, QuestionBankImportController, QuestionBankWorkflowController, PublicQuestionBankController, CustomerQuestionReportsController, AdminQuestionCorrectionsController],
  providers: [AdminAuditService, AdminOperationsService, QuestionBankService, QuestionBankImportService, QuestionBankWorkflowService, QuestionCorrectionsService, ClamAvScannerService, PrivateDocumentStorageService, DocumentSecurityService, AdminMfaGuard, VerifiedEmailGuard, SessionGuard, RolesGuard, CsrfGuard],
})
export class AdminModule {}
