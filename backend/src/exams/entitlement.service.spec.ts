import assert from "node:assert/strict";
import { test } from "node:test";
import { ForbiddenException } from "@nestjs/common";
import { QuestionAccessTier } from "../generated/prisma/client";
import { SubscriptionEntitlementService } from "../subscriptions/entitlement.service";

test("free-only entitlement permits sample content and denies premium content", async () => {
  const prisma = { customerEntitlement: { count: async () => 0 } } as never;
  const access = new SubscriptionEntitlementService(prisma);
  await access.assertCanAccess("customer-id", QuestionAccessTier.FREE_SAMPLE);
  await assert.rejects(() => access.assertCanAccess("customer-id", QuestionAccessTier.PREMIUM, "exam-id"), ForbiddenException);
});
