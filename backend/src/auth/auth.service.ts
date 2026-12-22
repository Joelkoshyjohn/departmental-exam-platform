import { BadRequestException, ForbiddenException, Injectable, UnauthorizedException } from "@nestjs/common";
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

export const REGISTRATION_RESPONSE = {
  message: "Registration request received.",
} as const;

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
  ) {}

  async register(input: RegisterDto) {
    const passwordHash = await argon2.hash(input.password, {
      type: argon2.argon2id,
      memoryCost: 65_536,
      timeCost: 3,
      parallelism: 4,
    });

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

  async login(input: LoginDto): Promise<LoginResult> {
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
      },
    });

    if (!user) {
      await this.hashPassword(input.password);
      throw new UnauthorizedException("Invalid email or password");
    }

    if (!(await argon2.verify(user.passwordHash, input.password))) {
      throw new UnauthorizedException("Invalid email or password");
    }

    const allowUnverifiedLogin =
      process.env.NODE_ENV === "development" &&
      process.env.AUTH_ALLOW_UNVERIFIED_LOGIN === "true";
    if (!user.emailVerifiedAt && !allowUnverifiedLogin) {
      throw new ForbiddenException("Email verification required");
    }

    const sessionToken = randomBytes(32).toString("base64url");
    const csrfToken = randomBytes(32).toString("base64url");
    const expiresAt = new Date(Date.now() + sessionTtlMs());
    await this.prisma.session.create({
      data: {
        tokenHash: hashSecret(sessionToken),
        csrfTokenHash: hashSecret(csrfToken),
        userId: user.id,
        expiresAt,
      },
      select: { id: true },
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

function verificationTtlMs(): number {
  const hours = Number(process.env.EMAIL_VERIFICATION_TTL_HOURS ?? 24);
  if (!Number.isInteger(hours) || hours < 1 || hours > 168) {
    throw new Error("EMAIL_VERIFICATION_TTL_HOURS must be an integer between 1 and 168");
  }
  return hours * 60 * 60 * 1000;
}
