import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  Res,
  UseGuards,
} from "@nestjs/common";
import { Throttle, ThrottlerGuard } from "@nestjs/throttler";
import { Role } from "../generated/prisma/client";
import type { Response } from "express";
import { AuthService } from "./auth.service";
import {
  authCookieOptions,
  csrfCookieName,
  sessionCookieName,
  sessionTtlMs,
} from "./auth-cookies";
import { AuthenticatedRequest } from "./auth.types";
import { CsrfGuard } from "./csrf.guard";
import { LoginDto } from "./login.dto";
import { RegisterDto } from "./register.dto";
import { Roles } from "./roles.decorator";
import { RolesGuard } from "./roles.guard";
import { SessionGuard } from "./session.guard";
import { VerifyEmailDto } from "./verify-email.dto";
import { ResendVerificationDto } from "./resend-verification.dto";
import { ForgotPasswordDto } from "./forgot-password.dto";
import { ChangePasswordDto, ResetPasswordDto } from "./reset-password.dto";
import { AdminMfaService } from "./admin-mfa.service";
import { AdminMfaChallengeDto, AdminMfaCodeDto, AdminMfaRecoveryDto } from "./admin-mfa.dto";

@Controller("auth")
export class AuthController {
  constructor(private readonly authService: AuthService, private readonly adminMfa: AdminMfaService) {}

  @Post("register")
  @HttpCode(HttpStatus.ACCEPTED)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @UseGuards(ThrottlerGuard, CsrfGuard)
  register(@Body() body: RegisterDto) {
    return this.authService.register(body);
  }

  @Post("verify-email")
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 5, ttl: 15 * 60_000 } })
  @UseGuards(ThrottlerGuard, CsrfGuard)
  verifyEmail(@Body() body: VerifyEmailDto) {
    return this.authService.verifyEmail(body);
  }

  @Post("resend-verification")
  @HttpCode(HttpStatus.ACCEPTED)
  @Throttle({ default: { limit: 3, ttl: 15 * 60_000 } })
  @UseGuards(ThrottlerGuard, CsrfGuard)
  resendVerification(@Body() body: ResendVerificationDto) {
    return this.authService.resendVerification(body);
  }

  @Post("forgot-password")
  @HttpCode(HttpStatus.ACCEPTED)
  @Throttle({ default: { limit: 5, ttl: 15 * 60_000 } })
  @UseGuards(ThrottlerGuard, CsrfGuard)
  forgotPassword(@Body() body: ForgotPasswordDto) {
    return this.authService.forgotPassword(body);
  }

  @Post("reset-password")
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 5, ttl: 15 * 60_000 } })
  @UseGuards(ThrottlerGuard, CsrfGuard)
  resetPassword(@Body() body: ResetPasswordDto) {
    return this.authService.resetPassword(body);
  }

  @Post("login")
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 5, ttl: 15 * 60_000 } })
  @UseGuards(ThrottlerGuard, CsrfGuard)
  async login(
    @Body() body: LoginDto,
    @Res({ passthrough: true }) response: Response,
  ) {
    const result = await this.authService.login(body);
    if ("mfaRequired" in result) {
      response.setHeader("Cache-Control", "no-store");
      return result;
    }
    const maxAge = Math.max(0, result.expiresAt.getTime() - Date.now());
    response.setHeader("Cache-Control", "no-store");
    response.cookie(sessionCookieName(), result.sessionToken, {
      ...authCookieOptions(),
      maxAge,
    });
    response.cookie(csrfCookieName(), result.csrfToken, {
      ...authCookieOptions(),
      httpOnly: false,
      maxAge,
    });
    return { user: result.user };
  }

  @Post("admin/mfa/enrollment/start")
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 5, ttl: 15 * 60_000 } })
  @UseGuards(ThrottlerGuard, CsrfGuard)
  @Header("Cache-Control", "no-store")
  startAdminMfa(@Body() body: AdminMfaChallengeDto) { return this.adminMfa.startEnrollment(body.challengeToken); }

  @Post("admin/mfa/enrollment/confirm")
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 5, ttl: 15 * 60_000 } })
  @UseGuards(ThrottlerGuard, CsrfGuard)
  @Header("Cache-Control", "no-store")
  async confirmAdminMfa(@Body() body: AdminMfaCodeDto, @Res({ passthrough: true }) response: Response) {
    const result = await this.adminMfa.confirmEnrollment(body.challengeToken, body.code);
    this.setMfaCookies(response, result);
    const { sessionToken: _s, csrfToken: _c, expiresAt: _e, ...publicResult } = result;
    return publicResult;
  }

  @Post("admin/mfa/verify")
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 5, ttl: 15 * 60_000 } })
  @UseGuards(ThrottlerGuard, CsrfGuard)
  @Header("Cache-Control", "no-store")
  async verifyAdminMfa(@Body() body: AdminMfaCodeDto, @Res({ passthrough: true }) response: Response) {
    const result = await this.adminMfa.verifyLogin(body.challengeToken, body.code);
    this.setMfaCookies(response, result);
    const { sessionToken: _s, csrfToken: _c, expiresAt: _e, ...publicResult } = result;
    return publicResult;
  }

  @Post("admin/mfa/recover")
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 5, ttl: 15 * 60_000 } })
  @UseGuards(ThrottlerGuard, CsrfGuard)
  @Header("Cache-Control", "no-store")
  async recoverAdminMfa(@Body() body: AdminMfaRecoveryDto, @Res({ passthrough: true }) response: Response) {
    const result = await this.adminMfa.recover(body.challengeToken, body.recoveryCode);
    this.setMfaCookies(response, result);
    const { sessionToken: _s, csrfToken: _c, expiresAt: _e, ...publicResult } = result;
    return publicResult;
  }

  private setMfaCookies(response: Response, result: { sessionToken: string; csrfToken: string; expiresAt: Date }) {
    const maxAge = Math.max(0, result.expiresAt.getTime() - Date.now());
    response.cookie(sessionCookieName(), result.sessionToken, { ...authCookieOptions(), maxAge });
    response.cookie(csrfCookieName(), result.csrfToken, { ...authCookieOptions(), httpOnly: false, maxAge });
  }

  @Get("me")
  @Header("Cache-Control", "no-store")
  @Roles(
    Role.CUSTOMER,
    Role.EDITOR,
    Role.REVIEWER,
    Role.SUPPORT,
    Role.ADMIN,
    Role.SUPER_ADMIN,
  )
  @UseGuards(SessionGuard, RolesGuard)
  me(@Req() request: AuthenticatedRequest) {
    return { user: request.auth!.user };
  }

  @Post("logout")
  @HttpCode(HttpStatus.NO_CONTENT)
  @UseGuards(ThrottlerGuard, SessionGuard, CsrfGuard)
  async logout(
    @Req() request: AuthenticatedRequest,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    await this.authService.revokeSession(request.auth!.sessionId);
    this.clearSessionCookies(response);
  }

  @Post("change-password")
  @HttpCode(HttpStatus.NO_CONTENT)
  @Roles(Role.CUSTOMER)
  @Throttle({ default: { limit: 5, ttl: 15 * 60_000 } })
  @UseGuards(SessionGuard, RolesGuard, CsrfGuard, ThrottlerGuard)
  async changePassword(@Body() body: ChangePasswordDto, @Req() request: AuthenticatedRequest, @Res({ passthrough: true }) response: Response) {
    await this.authService.changeCustomerPassword(request.auth!.user.id, body.currentPassword, body.password);
    this.clearSessionCookies(response);
  }

  private clearSessionCookies(response: Response) {
    response.clearCookie(sessionCookieName(), authCookieOptions());
    response.clearCookie(csrfCookieName(), {
      ...authCookieOptions(),
      httpOnly: false,
    });
  }
}
