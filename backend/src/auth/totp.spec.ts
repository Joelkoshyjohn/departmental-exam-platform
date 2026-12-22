import assert from "node:assert/strict";
import { test } from "node:test";
import { generate, generateSecret } from "otplib";
import { verifyTotp } from "./totp";

test("TOTP accepts the current code and rejects malformed codes", async () => {
  const secret = generateSecret();
  const now = Date.now();
  const code = await generate({ secret, epoch: Math.floor(now / 1000) });
  assert.equal((await verifyTotp(secret, code)).valid, true);
  assert.equal((await verifyTotp(secret, "000000")).valid && code !== "000000", false);
});

test("TOTP rejects a code after its time window and prevents accepted-step replay", async () => {
  const secret = generateSecret();
  const epoch = Date.now() - 120_000;
  const expiredCode = await generate({ secret, epoch: Math.floor(epoch / 1000) });
  assert.equal((await verifyTotp(secret, expiredCode)).valid, false);

  const current = Date.now();
  const currentCode = await generate({ secret, epoch: Math.floor(current / 1000) });
  const accepted = await verifyTotp(secret, currentCode);
  assert.equal(accepted.valid, true);
  const acceptedStep = Math.floor(current / 30_000) + accepted.delta;
  assert.equal((await verifyTotp(secret, currentCode, acceptedStep)).valid, false);
});
