import type { Request } from "express";
import type { Role } from "../generated/prisma/client";

export interface AuthenticatedUser {
  id: string;
  name: string;
  email: string;
  role: Role;
  emailVerifiedAt: Date | null;
}

export interface AuthenticatedRequest extends Request {
  auth?: {
    sessionId: string;
    csrfTokenHash: string;
    mfaVerifiedAt: Date | null;
    user: AuthenticatedUser;
  };
}
