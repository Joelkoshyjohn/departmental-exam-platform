import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module";
import { PrismaModule } from "../prisma/prisma.module";
import { VerifiedEmailGuard } from "../admin/verified-email.guard";
import { ExamsController } from "./exams.controller";
import { RevisionController } from "./revision.controller";
import { ExamService } from "./exam.service";
import { RevisionService } from "./revision.service";
import { SubscriptionsModule } from "../subscriptions/subscriptions.module";

@Module({ imports: [PrismaModule, AuthModule, SubscriptionsModule], controllers: [ExamsController, RevisionController], providers: [ExamService, RevisionService, VerifiedEmailGuard] })
export class ExamsModule {}
