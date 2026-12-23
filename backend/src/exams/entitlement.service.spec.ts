import assert from "node:assert/strict";
import { test } from "node:test";
import { ForbiddenException } from "@nestjs/common";
import { QuestionAccessTier } from "../generated/prisma/client";
import { FreeOnlyEntitlementService } from "./entitlement.service";

test("free-only entitlement permits sample content and denies premium content", async () => {
  const access = new FreeOnlyEntitlementService();
  await access.assertCanAccess("customer-id", QuestionAccessTier.FREE_SAMPLE);
  await assert.rejects(() => access.assertCanAccess("customer-id", QuestionAccessTier.PREMIUM), ForbiddenException);
});
