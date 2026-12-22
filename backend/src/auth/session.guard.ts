import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";
import { hashSecret, readCookie, sessionCookieName } from "./auth-cookies";
import { AuthenticatedRequest } from "./auth.types";

@Injectable()
export class SessionGuard implements CanActivate {
  constructor(private readonly prisma: PrismaService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const token = readCookie(request, sessionCookieName());
    if (!token) {
      throw new UnauthorizedException();
    }

    const session = await this.prisma.session.findUnique({
      where: { tokenHash: hashSecret(token) },
      select: {
        id: true,
        csrfTokenHash: true,
        expiresAt: true,
        revokedAt: true,
        mfaVerifiedAt: true,
        user: {
          select: {
            id: true,
            name: true,
            email: true,
            role: true,
            emailVerifiedAt: true,
          },
        },
      },
    });

    if (!session || session.revokedAt || session.expiresAt <= new Date()) {
      throw new UnauthorizedException();
    }

    request.auth = {
      sessionId: session.id,
      csrfTokenHash: session.csrfTokenHash,
      mfaVerifiedAt: session.mfaVerifiedAt,
      user: session.user,
    };
    return true;
  }
}
