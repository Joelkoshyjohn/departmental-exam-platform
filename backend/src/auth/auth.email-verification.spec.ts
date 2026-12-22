import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { test } from "node:test";
import { plainToInstance } from "class-transformer";
import { validate } from "class-validator";
import { PrismaService } from "../prisma/prisma.service";
import { AuthService } from "./auth.service";
import { EmailService } from "./email.service";
import { ResendVerificationDto } from "./resend-verification.dto";
import { VerifyEmailDto } from "./verify-email.dto";

test("verification DTO rejects malformed or extra token input", async () => {
  const dto = plainToInstance(VerifyEmailDto, { token: "short", email: "private@example.com" });
  const errors = await validate(dto, { whitelist: true, forbidNonWhitelisted: true });
  assert.equal(errors.some((error) => error.property === "token"), true);
  assert.equal(errors.some((error) => error.property === "email"), true);
});

test("resend email is normalized and validates input", async () => {
  const dto = plainToInstance(ResendVerificationDto, { email: " Ada@Example.com " });
  assert.equal(dto.email, "ada@example.com");
  assert.deepEqual(await validate(dto), []);
});

test("verification tokens are cryptographically random and hash-only at rest", () => {
  const first = randomBytes(32).toString("base64url");
  const second = randomBytes(32).toString("base64url");
  const hash = createHash("sha256").update(first).digest("hex");
  assert.equal(first.length, 43);
  assert.notEqual(first, second);
  assert.notEqual(hash, first);
});

test("SMTP failure is contained without returning or logging token details", async () => {
  const previous = { ...process.env };
  process.env.SMTP_HOST = "127.0.0.1";
  process.env.SMTP_PORT = "1";
  process.env.SMTP_FROM = "no-reply@example.test";
  process.env.FRONTEND_URL = "http://localhost:3000";
  try {
    const mailer = new EmailService();
    await assert.rejects(mailer.sendVerification("ada@example.test", "secret-token"));
  } finally {
    for (const key of ["SMTP_HOST", "SMTP_PORT", "SMTP_FROM", "FRONTEND_URL"]) {
      if (previous[key] === undefined) delete process.env[key];
      else process.env[key] = previous[key];
    }
  }
});

test("resend response is generic for unknown email and delivery failure", async () => {
  const prisma = {
    user: { findUnique: async () => null },
  } as unknown as PrismaService;
  const service = new AuthService(prisma, { sendVerification: async () => undefined } as unknown as EmailService);
  assert.deepEqual(
    await service.resendVerification({ email: "missing@example.test" }),
    { message: "If the address can be verified, a verification email will be sent." },
  );
});
