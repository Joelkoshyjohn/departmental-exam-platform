import { CanActivate, ExecutionContext, ForbiddenException, Injectable, ServiceUnavailableException } from "@nestjs/common";
import { AdminMfaService } from "../auth/admin-mfa.service";
import { AuthenticatedRequest } from "../auth/auth.types";

@Injectable()
export class AdminMfaGuard implements CanActivate {
  constructor(private readonly mfa: AdminMfaService) {}
  canActivate(context: ExecutionContext): boolean {
    if (!this.mfa.encryptionConfigured()) throw new ServiceUnavailableException("Administrator MFA is unavailable");
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    if (!request.auth?.mfaVerifiedAt) throw new ForbiddenException("Administrator MFA verification required");
    return true;
  }
}
