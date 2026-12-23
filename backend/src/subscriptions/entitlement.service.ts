import { ForbiddenException, Injectable } from "@nestjs/common";
import { CustomerEntitlementStatus, CustomerEntitlementSource, QuestionAccessTier } from "../generated/prisma/client";
import { PrismaService } from "../prisma/prisma.service";

@Injectable()
export class SubscriptionEntitlementService {
  constructor(private readonly prisma: PrismaService) {}

  async hasExamAccess(customerId: string, examId: string) {
    const now = new Date();
    return (await this.prisma.customerEntitlement.count({
      where: {
        customerId,
        status: CustomerEntitlementStatus.ACTIVE,
        startsAt: { lte: now },
        endsAt: { gt: now },
        revokedAt: null,
        OR: [{ examId }, { category: { exams: { some: { id: examId } } } }],
        AND: [{ OR: [
          { source: CustomerEntitlementSource.ADMIN_OVERRIDE },
          { source: CustomerEntitlementSource.TRIAL, trial: { status: CustomerEntitlementStatus.ACTIVE, expiresAt: { gt: now } } },
          { source: CustomerEntitlementSource.SUBSCRIPTION, subscription: { status: { in: ["ACTIVE", "CANCELLED", "PAYMENT_FAILED"] }, accessEndsAt: { gt: now } } },
        ] }],
      },
    })) > 0;
  }

  async canAccess(customerId: string, tier: QuestionAccessTier, examId?: string) {
    return tier === QuestionAccessTier.FREE_SAMPLE || (!!examId && await this.hasExamAccess(customerId, examId));
  }

  async assertCanAccess(customerId: string, tier: QuestionAccessTier, examId?: string): Promise<void> {
    if (!(await this.canAccess(customerId, tier, examId))) throw new ForbiddenException("An active entitlement is required for this examination");
  }
}
