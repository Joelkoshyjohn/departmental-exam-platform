import { ForbiddenException, Injectable, UnauthorizedException } from "@nestjs/common";
import * as argon2 from "argon2";
import { randomBytes } from "node:crypto";
import { Role } from "../generated/prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { hashSecret, sessionTtlMs } from "./auth-cookies";
import { LoginDto } from "./login.dto";
import { RegisterDto } from "./register.dto";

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
  constructor(private readonly prisma: PrismaService) {}

  async register(input: RegisterDto) {
    const passwordHash = await argon2.hash(input.password, {
      type: argon2.argon2id,
      memoryCost: 65_536,
      timeCost: 3,
      parallelism: 4,
    });

    try {
      await this.prisma.user.create({
        data: {
          name: input.name,
          email: input.email,
          passwordHash,
          role: Role.CUSTOMER,
        },
      });
    } catch (error) {
      if (this.isUniqueConstraintError(error)) {
        return REGISTRATION_RESPONSE;
      }
      throw error;
    }

    return REGISTRATION_RESPONSE;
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

  private isUniqueConstraintError(error: unknown): boolean {
    return (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === "P2002"
    );
  }
}
