import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { test } from "node:test";
import * as argon2 from "argon2";
import { plainToInstance } from "class-transformer";
import { validate } from "class-validator";
import { BadRequestException } from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";
import { AuthService } from "./auth.service";
import { EmailService } from "./email.service";
import { ForgotPasswordDto } from "./forgot-password.dto";
import { ResetPasswordDto } from "./reset-password.dto";
import { Role } from "../generated/prisma/client";

test("password reset DTO normalizes email and enforces token and password policy", async () => {
  const forgot = plainToInstance(ForgotPasswordDto, { email: " Ada@Example.com " });
  assert.equal(forgot.email, "ada@example.com");
  assert.deepEqual(await validate(forgot), []);

  const invalid = plainToInstance(ResetPasswordDto, { token: "short", password: "short" });
  assert.deepEqual(new Set((await validate(invalid)).map((error) => error.property)), new Set(["token", "password"]));
});

test("reset hashes the password and atomically consumes token, revokes sessions, and invalidates other tokens", async () => {
  const token = randomBytes(32).toString("base64url");
  const userId = "c4f956a3-5226-45f1-8de6-174fc48bfe45";
  let newPasswordHash = "";
  let revokedSessionWhere: unknown;
  const deleteCalls: unknown[] = [];
  const tx = {
    $queryRaw: async () => [{ id: userId }],
    passwordResetToken: { deleteMany: async (args: unknown) => { deleteCalls.push(args); return { count: 1 }; } },
    user: { updateMany: async ({ data }: { data: { passwordHash: string } }) => { newPasswordHash = data.passwordHash; return { count: 1 }; } },
    session: { updateMany: async ({ where }: { where: unknown }) => { revokedSessionWhere = where; return { count: 1 }; } },
  };
  const prisma = {
    passwordResetToken: {
      findUnique: async () => ({
        id: "reset-token-id",
        userId,
        expiresAt: new Date(Date.now() + 60_000),
        user: { id: userId, email: "ada@example.test", emailVerifiedAt: new Date(), role: Role.CUSTOMER },
      }),
    },
    $transaction: async (operation: (client: typeof tx) => Promise<unknown>) => operation(tx),
  } as unknown as PrismaService;
  const notifications: string[] = [];
  const email = {
    sendPasswordChanged: async (address: string) => { notifications.push(address); },
  } as unknown as EmailService;
  const service = new AuthService(prisma, email, undefined, { check: async (_password, minimum) => assert.equal(minimum, 8) });
  const password = "a8tE3qLz";

  assert.deepEqual(await service.resetPassword({ token, password }), {
    message: "Password has been reset. Please log in.",
  });
  assert.match(newPasswordHash, /^\$argon2id\$/);
  assert.equal(await argon2.verify(newPasswordHash, password), true);
  assert.equal(deleteCalls.length, 2);
  assert.deepEqual(revokedSessionWhere, { userId, revokedAt: null });
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(notifications, ["ada@example.test"]);
  assert.notEqual(createHash("sha256").update(token).digest("hex"), token);
});

test("expired and unverified reset tokens are rejected", async () => {
  const expired = new AuthService({
    passwordResetToken: {
      findUnique: async () => ({
        id: "expired-id",
        userId: "c4f956a3-5226-45f1-8de6-174fc48bfe45",
        expiresAt: new Date(Date.now() - 1_000),
        user: { id: "user-id", email: "ada@example.test", emailVerifiedAt: null },
      }),
      deleteMany: async () => ({ count: 1 }),
    },
  } as unknown as PrismaService, { sendPasswordChanged: async () => undefined } as unknown as EmailService);
  await assert.rejects(
    expired.resetPassword({ token: randomBytes(32).toString("base64url"), password: "valid test password 123" }),
    BadRequestException,
  );

  const unverified = new AuthService({
    passwordResetToken: {
      findUnique: async () => ({
        id: "unverified-id",
        userId: "c4f956a3-5226-45f1-8de6-174fc48bfe45",
        expiresAt: new Date(Date.now() + 60_000),
        user: { id: "user-id", email: "ada@example.test", emailVerifiedAt: null },
      }),
      deleteMany: async () => ({ count: 1 }),
    },
  } as unknown as PrismaService, { sendPasswordChanged: async () => undefined } as unknown as EmailService);
  await assert.rejects(
    unverified.resetPassword({ token: randomBytes(32).toString("base64url"), password: "valid test password 123" }),
    BadRequestException,
  );
});
