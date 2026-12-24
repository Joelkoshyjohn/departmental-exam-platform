import { BadRequestException, ConflictException, ForbiddenException, Injectable, Optional, UnauthorizedException } from "@nestjs/common";
import * as argon2 from "argon2";
import { createHash, randomBytes } from "node:crypto";
import { Role } from "../generated/prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { hashSecret, sessionTtlMs } from "./auth-cookies";
import { LoginDto } from "./login.dto";
import { RegisterDto } from "./register.dto";
import { EmailService } from "./email.service";
import { ResendVerificationDto } from "./resend-verification.dto";
import { VerifyEmailDto } from "./verify-email.dto";
import { ForgotPasswordDto } from "./forgot-password.dto";
import { ResetPasswordDto } from "./reset-password.dto";
import { AdminMfaService } from "./admin-mfa.service";
import { CUSTOMER_PASSWORD_MIN, PasswordPolicy, STAFF_PASSWORD_MIN } from "./password-policy";

export const REGISTRATION_RESPONSE = {
  message: "Registration request received.",
} as const;
export const FORGOT_PASSWORD_RESPONSE = {
  message: "If an eligible account matches that address, password reset instructions will be sent.",
} as const;
const PASSWORD_RESET_TTL_MS = 60 * 60 * 1000;
const PASSWORD_RESET_WINDOW_MS = 15 * 60 * 1000;
const PASSWORD_RESET_ACCOUNT_LIMIT = 3;
const PASSWORD_RESET_MIN_RESPONSE_MS = 400;

export interface LoginResult {
  sessionToken: string;
  csrfToken: string;
  expiresAt: Date;
  user: {
    id: string;
    name: string;
    email: string;
    role: Role;
    emailVerifiedAt: Date | null;
  };
}

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly emailService: EmailService,
    @Optional() private readonly adminMfa?: AdminMfaService,
    private readonly passwordPolicy: PasswordPolicy = new PasswordPolicy(),
  ) {}

  async register(input: RegisterDto) {
    await this.passwordPolicy.check(input.password);
    const passwordHash = await this.hashPassword(input.password);

    let user: { id: string; email: string };
    try {
      user = await this.prisma.user.create({
        data: {
          name: input.name,
          email: input.email,
          passwordHash,
          role: Role.CUSTOMER,
        },
        select: { id: true, email: true },
      });
    } catch (error) {
      if (this.isUniqueConstraintError(error)) {
        return REGISTRATION_RESPONSE;
      }
      throw error;
    }
    await this.issueVerification(user.id, user.email);

    return REGISTRATION_RESPONSE;
  }

  async verifyEmail(input: VerifyEmailDto) {
    const tokenHash = this.hashVerificationToken(input.token);
    const now = new Date();
    const token = await this.prisma.verificationToken.findUnique({
      where: { tokenHash },
      select: { id: true, userId: true, expiresAt: true, user: { select: { emailVerifiedAt: true } } },
    });
    if (!token || token.expiresAt <= now || token.user.emailVerifiedAt) {
      if (token) await this.prisma.verificationToken.deleteMany({ where: { userId: token.userId } });
      throw new BadRequestException("Verification link is invalid or expired");
    }

    const verified = await this.prisma.$transaction(async (tx) => {
      const consumed = await tx.verificationToken.deleteMany({
        where: { id: token.id, tokenHash, expiresAt: { gt: now } },
      });
      if (consumed.count !== 1) return false;
      const updated = await tx.user.updateMany({
        where: { id: token.userId, emailVerifiedAt: null },
        data: { emailVerifiedAt: now },
      });
      if (updated.count !== 1) return false;
      await tx.verificationToken.deleteMany({ where: { userId: token.userId } });
      return true;
    });
    if (!verified) throw new BadRequestException("Verification link is invalid or expired");
    return { message: "Email verified successfully." };
  }

  async resendVerification(input: ResendVerificationDto) {
    const user = await this.prisma.user.findUnique({
      where: { email: input.email },
      select: { id: true, email: true, emailVerifiedAt: true },
    });
    if (user && !user.emailVerifiedAt) await this.issueVerification(user.id, user.email);
    return { message: "If the address can be verified, a verification email will be sent." };
  }

  async forgotPassword(input: ForgotPasswordDto) {
    const startedAt = Date.now();
    try {
      const allowed = await this.allowPasswordResetRequest(input.email);
      const user = await this.prisma.user.findUnique({
        where: { email: input.email },
        select: { id: true, email: true, emailVerifiedAt: true },
      });
      if (allowed && user?.emailVerifiedAt) {
        const token = randomBytes(32).toString("base64url");
        const tokenHash = this.hashVerificationToken(token);
        await this.prisma.$transaction(async (tx) => {
          await tx.passwordResetToken.upsert({
            where: { userId: user.id },
            create: {
              tokenHash,
              userId: user.id,
              expiresAt: new Date(Date.now() + PASSWORD_RESET_TTL_MS),
            },
            update: {
              tokenHash,
              expiresAt: new Date(Date.now() + PASSWORD_RESET_TTL_MS),
              createdAt: new Date(),
            },
            select: { id: true },
          });
        });
        void this.emailService.sendPasswordReset(user.email, token).catch(() => undefined);
      }
      return FORGOT_PASSWORD_RESPONSE;
    } finally {
      await waitForMinimumDuration(startedAt, PASSWORD_RESET_MIN_RESPONSE_MS);
    }
  }

  async resetPassword(input: ResetPasswordDto) {
    const tokenHash = this.hashVerificationToken(input.token);
    const now = new Date();
    const token = await this.prisma.passwordResetToken.findUnique({
      where: { tokenHash },
      select: {
        id: true,
        userId: true,
        expiresAt: true,
        user: { select: { id: true, email: true, emailVerifiedAt: true, role: true } },
      },
    });
    if (!token || token.expiresAt <= now || !token.user.emailVerifiedAt) {
      if (token) await this.prisma.passwordResetToken.deleteMany({ where: { id: token.id } });
      throw new BadRequestException("Password reset link is invalid or expired");
    }

    await this.passwordPolicy.check(input.password, token.user.role === Role.CUSTOMER ? CUSTOMER_PASSWORD_MIN : STAFF_PASSWORD_MIN);
    const passwordHash = await this.hashPassword(input.password);
    const reset = await this.prisma.$transaction(async (tx) => {
      // Serialize reset and session issuance on the user row before consuming a token.
      await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${token.userId}::uuid FOR UPDATE`;
      const consumed = await tx.passwordResetToken.deleteMany({
        where: { id: token.id, tokenHash, expiresAt: { gt: now } },
      });
      if (consumed.count !== 1) return false;
      const updated = await tx.user.updateMany({
        where: { id: token.userId, role: token.user.role, emailVerifiedAt: { not: null } },
        data: { passwordHash },
      });
      if (updated.count !== 1) return false;
      await tx.session.updateMany({
        where: { userId: token.userId, revokedAt: null },
        data: { revokedAt: now },
      });
      await tx.passwordResetToken.deleteMany({ where: { userId: token.userId } });
      return true;
    });
    if (!reset) throw new BadRequestException("Password reset link is invalid or expired");
    try {
      await this.emailService.sendPasswordChanged(token.user.email);
    } catch {
      // The password reset remains successful if notification delivery is unavailable.
    }
    return { message: "Password has been reset. Please log in." };
  }

  async login(input: LoginDto): Promise<LoginResult | { mfaRequired: true; purpose: string; challengeToken: string; expiresAt: Date }> {
    const email = input.email.trim().toLowerCase();
    const user = await this.prisma.user.findUnique({
      where: { email },
      select: {
        id: true,
        name: true,
        email: true,
        passwordHash: true,
        role: true,
        emailVerifiedAt: true,
        mfaEnabledAt: true,
        mfaSecretEncrypted: true,
        mfaEnrollmentAuthorizedAt: true,
      },
    });

    if (!user) {
      await this.hashPassword(input.password);
      throw new UnauthorizedException("Invalid email or password");
    }

    if (!(await argon2.verify(user.passwordHash, input.password))) {
      throw new UnauthorizedException("Invalid email or password");
    }

    if (!user.emailVerifiedAt && user.role !== Role.CUSTOMER) {
      throw new ForbiddenException("Email verification required");
    }
    if (user.role === Role.ADMIN || user.role === Role.SUPER_ADMIN) {
      if (!this.adminMfa) throw new UnauthorizedException("Administrator MFA is unavailable");
      return this.adminMfa.beginLogin(user);
    }

    const sessionToken = randomBytes(32).toString("base64url");
    const csrfToken = randomBytes(32).toString("base64url");
    const expiresAt = new Date(Date.now() + sessionTtlMs());
    await this.prisma.$transaction(async tx => {
      const [current] = await tx.$queryRaw<Array<{ passwordHash: string; role: Role }>>`
        SELECT "passwordHash", "role" FROM "User" WHERE "id" = ${user.id}::uuid FOR UPDATE
      `;
      if (current?.passwordHash !== user.passwordHash || current.role !== user.role) {
        throw new UnauthorizedException("Invalid email or password");
      }
      await tx.session.create({
        data: {
          tokenHash: hashSecret(sessionToken),
          csrfTokenHash: hashSecret(csrfToken),
          userId: user.id,
          expiresAt,
        },
        select: { id: true },
      });
    });

    return {
      sessionToken,
      csrfToken,
      expiresAt,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        emailVerifiedAt: user.emailVerifiedAt,
      },
    };
  }

  async revokeSession(sessionId: string): Promise<void> {
    await this.prisma.session.updateMany({
      where: { id: sessionId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  async changeCustomerPassword(userId: string, currentPassword: string, password: string) {
    const user = await this.prisma.user.findFirst({
      where: { id: userId, role: Role.CUSTOMER },
      select: { passwordHash: true, email: true, emailVerifiedAt: true },
    });
    if (!user || !(await argon2.verify(user.passwordHash, currentPassword))) {
      throw new BadRequestException("Current password is incorrect.");
    }
    if (currentPassword === password) throw new BadRequestException("Choose a different new password.");
    await this.passwordPolicy.check(password);
    const passwordHash = await this.hashPassword(password);
    await this.prisma.$transaction(async tx => {
      const changed = await tx.user.updateMany({
        where: { id: userId, role: Role.CUSTOMER, passwordHash: user.passwordHash },
        data: { passwordHash },
      });
      if (changed.count !== 1) throw new ConflictException("Your account changed. Sign in again and retry.");
      await tx.session.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: new Date() } });
      await tx.passwordResetToken.deleteMany({ where: { userId } });
    });
    if (user.emailVerifiedAt) await this.emailService.sendPasswordChanged(user.email).catch(() => {});
  }

  private hashPassword(password: string): Promise<string> {
    return argon2.hash(password, {
      type: argon2.argon2id,
      memoryCost: 65_536,
      timeCost: 3,
      parallelism: 4,
    });
  }

  private async issueVerification(userId: string, email: string): Promise<void> {
    const token = randomBytes(32).toString("base64url");
    const tokenHash = this.hashVerificationToken(token);
    await this.prisma.$transaction(async (tx) => {
      await tx.verificationToken.deleteMany({ where: { userId } });
      await tx.verificationToken.create({
        data: {
          tokenHash,
          userId,
          expiresAt: new Date(Date.now() + verificationTtlMs()),
        },
        select: { id: true },
      });
    });
    try {
      await this.emailService.sendVerification(email, token);
    } catch {
      // Keep the registration and token so the user can request another email.
      // Do not log SMTP errors because providers may include message details.
    }
  }

  private async allowPasswordResetRequest(email: string): Promise<boolean> {
    const accountKey = this.hashVerificationToken(email);
    const windowStartedAt = new Date(
      Math.floor(Date.now() / PASSWORD_RESET_WINDOW_MS) * PASSWORD_RESET_WINDOW_MS,
    );
    return this.prisma.$transaction(async (tx) => {
      await tx.passwordResetRateLimit.deleteMany({
        where: { windowStartedAt: { lt: new Date(windowStartedAt.getTime() - 24 * 60 * 60 * 1000) } },
      });
      await tx.passwordResetRateLimit.upsert({
        where: { accountKey_windowStartedAt: { accountKey, windowStartedAt } },
        create: { accountKey, windowStartedAt, attempts: 0 },
        update: {},
      });
      const counted = await tx.passwordResetRateLimit.updateMany({
        where: {
          accountKey,
          windowStartedAt,
          attempts: { lt: PASSWORD_RESET_ACCOUNT_LIMIT },
        },
        data: { attempts: { increment: 1 } },
      });
      return counted.count === 1;
    });
  }

  private hashVerificationToken(token: string): string {
    return createHash("sha256").update(token).digest("hex");
  }

  private isUniqueConstraintError(error: unknown): boolean {
    return (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === "P2002"
    );
  }
}

async function waitForMinimumDuration(startedAt: number, minimumDuration: number): Promise<void> {
  const remaining = minimumDuration - (Date.now() - startedAt);
  if (remaining > 0) await new Promise((resolve) => setTimeout(resolve, remaining));
}

function verificationTtlMs(): number {
  const hours = Number(process.env.EMAIL_VERIFICATION_TTL_HOURS ?? 24);
  if (!Number.isInteger(hours) || hours < 1 || hours > 168) {
    throw new Error("EMAIL_VERIFICATION_TTL_HOURS must be an integer between 1 and 168");
  }
  return hours * 60 * 60 * 1000;
}
