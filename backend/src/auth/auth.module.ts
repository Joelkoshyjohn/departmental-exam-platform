import { Module } from "@nestjs/common";
import { ThrottlerModule } from "@nestjs/throttler";
import { AuthController } from "./auth.controller";
import { AuthService } from "./auth.service";
import { CsrfGuard } from "./csrf.guard";
import { RolesGuard } from "./roles.guard";
import { SessionGuard } from "./session.guard";
import { EmailService } from "./email.service";
import { AdminMfaService } from "./admin-mfa.service";
import { PasswordPolicy } from "./password-policy";

@Module({
  imports: [ThrottlerModule.forRoot([{ ttl: 60_000, limit: 5 }])],
  controllers: [AuthController],
  providers: [AuthService, EmailService, AdminMfaService, CsrfGuard, RolesGuard, SessionGuard, PasswordPolicy],
  exports: [EmailService, AdminMfaService],
})
export class AuthModule {}
