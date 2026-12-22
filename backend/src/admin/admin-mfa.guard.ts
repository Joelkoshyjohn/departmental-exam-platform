import { CanActivate, ExecutionContext, Injectable, ServiceUnavailableException } from "@nestjs/common";

@Injectable()
export class AdminMfaGuard implements CanActivate {
  canActivate(_context: ExecutionContext): boolean {
    if (process.env.NODE_ENV === "production") {
      throw new ServiceUnavailableException(
        "Administrator access is disabled until MFA is implemented and enforced",
      );
    }
    return true;
  }
}
