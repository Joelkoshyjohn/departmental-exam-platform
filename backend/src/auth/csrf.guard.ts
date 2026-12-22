import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from "@nestjs/common";
import {
  constantTimeEqual,
  configuredWebOrigin,
  csrfCookieName,
  hashSecret,
  readCookie,
} from "./auth-cookies";
import { AuthenticatedRequest } from "./auth.types";

@Injectable()
export class CsrfGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    if (["GET", "HEAD", "OPTIONS"].includes(request.method)) {
      return true;
    }

    if (request.headers.origin !== configuredWebOrigin()) {
      throw new ForbiddenException("Request origin rejected");
    }

    if (request.auth) {
      const cookieToken = readCookie(request, csrfCookieName());
      const headerToken = request.headers["x-csrf-token"];
      if (
        typeof headerToken !== "string" ||
        !cookieToken ||
        !constantTimeEqual(cookieToken, headerToken) ||
        !constantTimeEqual(hashSecret(headerToken), request.auth.csrfTokenHash)
      ) {
        throw new ForbiddenException("CSRF token rejected");
      }
    }

    return true;
  }
}
