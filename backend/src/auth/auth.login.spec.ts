import assert from "node:assert/strict";
import { test } from "node:test";
import * as argon2 from "argon2";
import { plainToInstance } from "class-transformer";
import { ForbiddenException, ServiceUnavailableException, UnauthorizedException } from "@nestjs/common";
import { validate } from "class-validator";
import { ExecutionContext } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { Role } from "../generated/prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { AuthService } from "./auth.service";
import { EmailService } from "./email.service";
import {
  authCookieOptions,
  csrfCookieName,
  sessionCookieName,
} from "./auth-cookies";
import { LoginDto } from "./login.dto";
import { RolesGuard } from "./roles.guard";
import { ROLES_METADATA } from "./roles.decorator";

const password = "correct horse battery staple";
type TestUser = {
  id: string;
  name: string;
  email: string;
  passwordHash: string;
  role: Role;
  emailVerifiedAt: Date | null;
};

const verifiedUser: TestUser = {
  id: "d2f7e1dd-2b6d-4dc6-8e04-13fc9397aa02",
  name: "Ada Lovelace",
  email: "ada@example.com",
  passwordHash: "",
  role: Role.CUSTOMER,
  emailVerifiedAt: new Date(),
};

function loginDto(email = " ADA@Example.com ") {
  return plainToInstance(LoginDto, { email, password });
}

function service(
  user: TestUser | null,
  createSession: (args: { data: Record<string, unknown> }) => Promise<{ id: string }> =
    async () => ({ id: "session-id" }),
  current = user,
) {
  const tx = { $queryRaw: async () => current ? [current] : [], session: { create: createSession } };
  const prisma = {
    user: { findUnique: async () => user },
    $transaction: async (operation: (client: typeof tx) => Promise<unknown>) => operation(tx),
  } as unknown as PrismaService;
  return new AuthService(prisma, { sendVerification: async () => undefined } as unknown as EmailService);
}

test("login normalizes email and creates a hashed, expiring revocable session", async () => {
  const user = { ...verifiedUser, passwordHash: await argon2.hash(password) };
  let sessionData: Record<string, unknown> | undefined;
  const auth = service(user, async ({ data }: { data: Record<string, unknown> }) => {
    sessionData = data;
    return { id: "session-id" };
  });

  const result = await auth.login(loginDto());
  assert.equal("mfaRequired" in result, false);
  if (!("user" in result)) throw new Error("Expected customer session");

  assert.equal(result.user.email, "ada@example.com");
  assert.equal(result.user.role, Role.CUSTOMER);
  assert.equal("passwordHash" in result.user, false);
  assert.equal(result.sessionToken.length, 43);
  assert.equal(result.csrfToken.length, 43);
  assert.equal(sessionData?.tokenHash, (await import("node:crypto")).createHash("sha256").update(result.sessionToken).digest("hex"));
  assert.notEqual(sessionData?.tokenHash, result.sessionToken);
  assert.notEqual(sessionData?.csrfTokenHash, result.csrfToken);
  assert.ok((sessionData?.expiresAt as Date).getTime() > Date.now());
});

test("login cannot create a session after the validated password changes", async () => {
  const user = { ...verifiedUser, passwordHash: await argon2.hash(password) };
  const auth = service(user, async () => assert.fail("Session must not be issued"), { ...user, passwordHash: "updated" });
  await assert.rejects(auth.login(loginDto()), UnauthorizedException);
});

test("unknown user and wrong password receive the same generic 401", async () => {
  const missingAuth = service(null);
  await assert.rejects(missingAuth.login(loginDto()), (error: unknown) => {
    assert.ok(error instanceof UnauthorizedException);
    assert.equal(error.message, "Invalid email or password");
    return true;
  });

  const user = { ...verifiedUser, passwordHash: await argon2.hash("a different password") };
  const wrongPasswordAuth = service(user);
  await assert.rejects(wrongPasswordAuth.login(loginDto()), (error: unknown) => {
    assert.ok(error instanceof UnauthorizedException);
    assert.equal(error.message, "Invalid email or password");
    return true;
  });
});

test("login rejects malformed email and empty passwords", async () => {
  const dto = plainToInstance(LoginDto, { email: "not-an-email", password: "" });
  const errors = await validate(dto, {
    whitelist: true,
    forbidNonWhitelisted: true,
  });
  assert.deepEqual(
    new Set(errors.map((error) => error.property)),
    new Set(["email", "password"]),
  );
});

test("login accepts an existing password below the current registration minimum", async () => {
  const dto = plainToInstance(LoginDto, { email: " Existing@Example.com ", password: "short" });
  assert.deepEqual(await validate(dto), []);
  assert.equal(dto.email, "existing@example.com");
});

test("unverified customers can sign in but unverified staff cannot", async () => {
  const user = { ...verifiedUser, passwordHash: await argon2.hash(password), emailVerifiedAt: null };
  const result = await service(user).login(loginDto());
  if (!("user" in result)) throw new Error("Expected a customer session");
  assert.equal(result.user.emailVerifiedAt, null);
  await assert.rejects(service({ ...user, role: Role.ADMIN }).login(loginDto()), ForbiddenException);
});

test("verified administrator login returns a restricted MFA challenge without creating a session", async () => {
  const admin = { ...verifiedUser, role: Role.ADMIN, passwordHash: await argon2.hash(password) };
  const prisma = { user: { findUnique: async () => ({ ...admin, mfaEnabledAt: new Date(), mfaSecretEncrypted: "v1.test", mfaEnrollmentAuthorizedAt: null }) }, session: { create: async () => { throw new Error("administrator session must wait for MFA"); } } } as unknown as PrismaService;
  const auth = new AuthService(prisma, {} as EmailService, { beginLogin: async () => ({ mfaRequired: true as const, purpose: "LOGIN", challengeToken: "x".repeat(43), expiresAt: new Date(Date.now() + 60_000) }) } as never);
  const result = await auth.login(loginDto());
  assert.equal("mfaRequired" in result, true);
  if ("mfaRequired" in result) assert.equal(result.purpose, "LOGIN");
});

test("server-side role guard rejects users without the required role", () => {
  const handler = () => undefined;
  Reflect.defineMetadata(ROLES_METADATA, [Role.ADMIN], handler);
  const context = {
    getHandler: () => handler,
    getClass: () => class AdminController {},
    switchToHttp: () => ({
      getRequest: () => ({ auth: { user: { role: Role.CUSTOMER } } }),
    }),
  } as unknown as ExecutionContext;

  assert.throws(() => new RolesGuard(new Reflector()).canActivate(context), ForbiddenException);
});

test("production cookies use Secure HttpOnly host-only session settings", () => {
  const previousNodeEnv = process.env.NODE_ENV;
  process.env.NODE_ENV = "production";
  try {
    const options = authCookieOptions();
    assert.equal(sessionCookieName(), "__Host-dep_session");
    assert.equal(csrfCookieName(), "__Host-dep_csrf");
    assert.equal(options.secure, true);
    assert.equal(options.httpOnly, true);
    assert.equal(options.path, "/");
    assert.equal(options.sameSite, "lax");
    assert.equal("domain" in options, false);
  } finally {
    if (previousNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previousNodeEnv;
  }
});
