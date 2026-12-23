import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module";
import { PrismaModule } from "../prisma/prisma.module";
import { VerifiedEmailGuard } from "../admin/verified-email.guard";
import { ExamsController } from "./exams.controller";
import { RevisionController } from "./revision.controller";
import { ExamService } from "./exam.service";
import { RevisionService } from "./revision.service";
import { FreeOnlyEntitlementService } from "./entitlement.service";

@Module({ imports: [PrismaModule, AuthModule], controllers: [ExamsController, RevisionController], providers: [ExamService, RevisionService, FreeOnlyEntitlementService, VerifiedEmailGuard] })
export class ExamsModule {}
