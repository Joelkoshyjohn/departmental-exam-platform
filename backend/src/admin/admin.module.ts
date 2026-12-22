import { Module } from "@nestjs/common";
import { PrismaModule } from "../prisma/prisma.module";
import { CsrfGuard } from "../auth/csrf.guard";
import { RolesGuard } from "../auth/roles.guard";
import { SessionGuard } from "../auth/session.guard";
import { AdminAuditService } from "./admin-audit.service";
import { AdminController } from "./admin.controller";
import { AdminMfaGuard } from "./admin-mfa.guard";
import { VerifiedEmailGuard } from "./verified-email.guard";
import { AdminMfaService } from "../auth/admin-mfa.service";
import { QuestionBankController } from "./question-bank.controller";
import { QuestionBankService } from "./question-bank.service";

@Module({
  imports: [PrismaModule],
  controllers: [AdminController, QuestionBankController],
  providers: [AdminAuditService, AdminMfaService, QuestionBankService, AdminMfaGuard, VerifiedEmailGuard, SessionGuard, RolesGuard, CsrfGuard],
})
export class AdminModule {}
