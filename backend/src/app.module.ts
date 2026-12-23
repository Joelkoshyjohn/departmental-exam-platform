import { Module } from "@nestjs/common";
import { AppController } from "./app.controller";
import { PrismaModule } from "./prisma/prisma.module";
import { AuthModule } from "./auth/auth.module";
import { AdminModule } from "./admin/admin.module";
import { ExamsModule } from "./exams/exams.module";

@Module({
  imports: [PrismaModule, AuthModule, AdminModule, ExamsModule],
  controllers: [AppController],
})
export class AppModule {}
