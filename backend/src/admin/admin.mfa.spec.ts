import assert from "node:assert/strict";
import { test } from "node:test";
import { ServiceUnavailableException } from "@nestjs/common";
import { AdminMfaGuard } from "./admin-mfa.guard";

test("administrator endpoints fail closed when the MFA encryption key is unavailable", () => {
  const previousNodeEnv = process.env.NODE_ENV;
  process.env.NODE_ENV = "production";
  try {
    assert.throws(() => new AdminMfaGuard({ encryptionConfigured: () => false } as never).canActivate({} as never), ServiceUnavailableException);
  } finally {
    if (previousNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previousNodeEnv;
  }
});
