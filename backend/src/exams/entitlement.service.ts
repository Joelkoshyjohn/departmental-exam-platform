import { ForbiddenException, Injectable } from "@nestjs/common";
import { QuestionAccessTier } from "../generated/prisma/client";

/** Extension point for a future subscription entitlement provider. */
export interface EntitlementChecker {
  assertCanAccess(customerId: string, tier: QuestionAccessTier): Promise<void>;
}

@Injectable()
export class FreeOnlyEntitlementService implements EntitlementChecker {
  async assertCanAccess(_customerId: string, tier: QuestionAccessTier): Promise<void> {
    if (tier !== QuestionAccessTier.FREE_SAMPLE) throw new ForbiddenException("Premium content is unavailable");
  }
}
