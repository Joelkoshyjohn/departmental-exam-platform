import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module";
import { PrismaModule } from "../prisma/prisma.module";
import { VerifiedEmailGuard } from "../admin/verified-email.guard";
import { ExamsController } from "./exams.controller";
import { ExamService } from "./exam.service";
import { FreeOnlyEntitlementService } from "./entitlement.service";

@Module({ imports: [PrismaModule, AuthModule], controllers: [ExamsController], providers: [ExamService, FreeOnlyEntitlementService, VerifiedEmailGuard] })
export class ExamsModule {}
