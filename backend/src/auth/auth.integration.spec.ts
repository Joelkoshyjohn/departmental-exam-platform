import assert from "node:assert/strict";
import { createCipheriv, randomUUID } from "node:crypto";
import { test } from "node:test";
import * as argon2 from "argon2";
import { Role } from "../generated/prisma/client";
import { createApplication } from "../application";
import { AuthenticatedUser } from "./auth.types";
import {
  csrfCookieName,
  configuredWebOrigin,
  hashSecret,
  sessionCookieName,
} from "./auth-cookies";
import { PrismaService } from "../prisma/prisma.service";
import { createHash, randomBytes } from "node:crypto";
import { plainToInstance } from "class-transformer";
import { generate } from "otplib";

test("database-backed login, current-user, and revocable logout flow", async () => {
  const previousSmtpPort = process.env.SMTP_PORT;
  const previousSmtpHost = process.env.SMTP_HOST;
  process.env.SMTP_HOST = "127.0.0.1";
  process.env.SMTP_PORT = "1";
  const app = await createApplication();
  let userId: string | undefined;
  const verificationUserIds: string[] = [];

  try {
    await app.listen(0, "127.0.0.1");
    const prisma = app.get(PrismaService);
    const password = "integration test password";
    const email = `auth-${randomUUID()}@example.test`;
    const user = await prisma.user.create({
      data: {
        name: "Auth Integration",
        email,
        passwordHash: await argon2.hash(password, { type: argon2.argon2id }),
        role: Role.CUSTOMER,
        emailVerifiedAt: new Date(),
      },
      select: { id: true },
    });
    userId = user.id;

    const verificationUser = await prisma.user.create({
      data: {
        name: "Verification Integration",
        email: `verify-${randomUUID()}@example.test`,
        passwordHash: await argon2.hash(password),
        role: Role.CUSTOMER,
      },
      select: { id: true, email: true },
    });
    verificationUserIds.push(verificationUser.id);
    const rawVerificationToken = randomBytes(32).toString("base64url");
    const verificationHash = createHash("sha256").update(rawVerificationToken).digest("hex");
    await prisma.verificationToken.create({
      data: {
        tokenHash: verificationHash,
        userId: verificationUser.id,
        expiresAt: new Date(Date.now() + 60_000),
      },
    });
    const verify = await fetch(`${baseUrlFor(app)}/auth/verify-email`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: configuredWebOrigin() },
      body: JSON.stringify({ token: rawVerificationToken }),
    });
    assert.equal(verify.status, 200);
    const verified = await prisma.user.findUnique({
      where: { id: verificationUser.id },
      select: { emailVerifiedAt: true },
    });
    assert.ok(verified?.emailVerifiedAt);
    assert.equal(await prisma.verificationToken.count({ where: { userId: verificationUser.id } }), 0);
    const replay = await fetch(`${baseUrlFor(app)}/auth/verify-email`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: configuredWebOrigin() },
      body: JSON.stringify({ token: rawVerificationToken }),
    });
    assert.equal(replay.status, 400);

    const expiredUser = await prisma.user.create({
      data: {
        name: "Expired Integration",
        email: `expired-${randomUUID()}@example.test`,
        passwordHash: await argon2.hash(password),
        role: Role.CUSTOMER,
      },
      select: { id: true },
    });
    verificationUserIds.push(expiredUser.id);
    const expiredToken = randomBytes(32).toString("base64url");
    await prisma.verificationToken.create({
      data: {
        tokenHash: createHash("sha256").update(expiredToken).digest("hex"),
        userId: expiredUser.id,
        expiresAt: new Date(Date.now() - 1_000),
      },
    });
    const expired = await fetch(`${baseUrlFor(app)}/auth/verify-email`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: configuredWebOrigin() },
      body: JSON.stringify({ token: expiredToken }),
    });
    assert.equal(expired.status, 400);
    const stillUnverified = await prisma.user.findUnique({
      where: { id: expiredUser.id },
      select: { emailVerifiedAt: true },
    });
    assert.equal(stillUnverified?.emailVerifiedAt, null);

    const resendUser = await prisma.user.create({
      data: {
        name: "Resend Integration",
        email: `resend-${randomUUID()}@example.test`,
        passwordHash: await argon2.hash(password),
        role: Role.CUSTOMER,
      },
      select: { id: true, email: true },
    });
    verificationUserIds.push(resendUser.id);
    const previousHash = createHash("sha256").update(randomUUID()).digest("hex");
    await prisma.verificationToken.create({
      data: { tokenHash: previousHash, userId: resendUser.id, expiresAt: new Date(Date.now() + 60_000) },
    });
    const resend = await fetch(`${baseUrlFor(app)}/auth/resend-verification`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: configuredWebOrigin() },
      body: JSON.stringify({ email: resendUser.email }),
    });
    assert.equal(resend.status, 202);
    assert.deepEqual(await resend.json(), {
      message: "If the address can be verified, a verification email will be sent.",
    });
    const currentTokens = await prisma.verificationToken.findMany({
      where: { userId: resendUser.id },
      select: { tokenHash: true, expiresAt: true },
    });
    assert.equal(currentTokens.length, 1);
    assert.notEqual(currentTokens[0].tokenHash, previousHash);
    assert.ok(currentTokens[0].expiresAt.getTime() > Date.now());

    for (let attempt = 0; attempt < 2; attempt += 1) {
      const unknown = await fetch(`${baseUrlFor(app)}/auth/resend-verification`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Origin: configuredWebOrigin() },
        body: JSON.stringify({ email: `unknown-${attempt}@example.test` }),
      });
      assert.equal(unknown.status, 202);
    }
    const limitedResend = await fetch(`${baseUrlFor(app)}/auth/resend-verification`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: configuredWebOrigin() },
      body: JSON.stringify({ email: "unknown-last@example.test" }),
    });
    assert.equal(limitedResend.status, 429);

    const address = app.getHttpServer().address();
    assert.ok(address && typeof address === "object");
    const baseUrl = `http://127.0.0.1:${address.port}`;
    const origin = configuredWebOrigin();
    const login = await fetch(`${baseUrl}/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: origin },
      body: JSON.stringify({ email: email.toUpperCase(), password }),
    });
    assert.equal(login.status, 200);
    const loginBody = (await login.json()) as { user: AuthenticatedUser };
    assert.equal(loginBody.user.email, email);
    assert.equal("passwordHash" in loginBody.user, false);
    assert.equal("sessionToken" in loginBody, false);
    assert.equal("csrfToken" in loginBody, false);

    const cookies = login.headers.getSetCookie();
    const sessionCookie = cookies.find((cookie) =>
      cookie.startsWith(`${sessionCookieName()}=`),
    )?.split(";", 1)[0];
    const csrfCookie = cookies.find((cookie) =>
      cookie.startsWith(`${csrfCookieName()}=`),
    )?.split(";", 1)[0];
    assert.ok(sessionCookie);
    assert.ok(csrfCookie);
    const sessionSetCookie = cookies.find((cookie) =>
      cookie.startsWith(`${sessionCookieName()}=`),
    )!;
    const csrfSetCookie = cookies.find((cookie) =>
      cookie.startsWith(`${csrfCookieName()}=`),
    )!;
    assert.equal(/httponly/i.test(sessionSetCookie), true);
    assert.equal(/samesite=lax/i.test(sessionSetCookie), true);
    assert.equal(/; secure/i.test(sessionSetCookie), process.env.NODE_ENV === "production");
    assert.equal(/httponly/i.test(csrfSetCookie), false);
    const rawSession = sessionCookie.slice(sessionCookieName().length + 1);
    const session = await prisma.session.findUnique({
      where: { tokenHash: hashSecret(rawSession) },
      select: { tokenHash: true, csrfTokenHash: true, revokedAt: true },
    });
    assert.ok(session);
    assert.notEqual(session.tokenHash, rawSession);

    const cookieHeader = `${sessionCookie}; ${csrfCookie}`;
    const me = await fetch(`${baseUrl}/auth/me`, {
      headers: { Cookie: cookieHeader },
    });
    assert.equal(me.status, 200);
    const meBody = (await me.json()) as { user: AuthenticatedUser };
    assert.equal(meBody.user.id, user.id);
    assert.equal("passwordHash" in meBody.user, false);

    const csrfToken = csrfCookie.slice(csrfCookieName().length + 1);
    const rejectedLogout = await fetch(`${baseUrl}/auth/logout`, {
      method: "POST",
      headers: {
        Origin: origin,
        Cookie: cookieHeader,
        "X-CSRF-Token": "invalid-csrf-token",
      },
    });
    assert.equal(rejectedLogout.status, 403);

    const logout = await fetch(`${baseUrl}/auth/logout`, {
      method: "POST",
      headers: {
        Origin: origin,
        Cookie: cookieHeader,
        "X-CSRF-Token": csrfToken,
      },
    });
    assert.equal(logout.status, 204);
    const clearedCookies = logout.headers.getSetCookie();
    assert.ok(
      clearedCookies.some(
        (cookie) =>
          cookie.startsWith(`${sessionCookieName()}=`) &&
          /expires=thu, 01 jan 1970/i.test(cookie),
      ),
    );
    assert.ok(
      clearedCookies.some(
        (cookie) =>
          cookie.startsWith(`${csrfCookieName()}=`) &&
          /expires=thu, 01 jan 1970/i.test(cookie),
      ),
    );

    const revokedMe = await fetch(`${baseUrl}/auth/me`, {
      headers: { Cookie: sessionCookie },
    });
    assert.equal(revokedMe.status, 401);
    const revokedSession = await prisma.session.findUnique({
      where: { tokenHash: hashSecret(rawSession) },
      select: { revokedAt: true },
    });
    assert.ok(revokedSession?.revokedAt);

    for (let attempt = 0; attempt < 4; attempt += 1) {
      const invalidLogin = await fetch(`${baseUrl}/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Origin: origin },
        body: JSON.stringify({
          email: `missing-${attempt}@example.test`,
          password,
        }),
      });
      assert.equal(invalidLogin.status, 401);
    }
    const rateLimited = await fetch(`${baseUrl}/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: origin },
      body: JSON.stringify({ email: "missing-last@example.test", password }),
    });
    assert.equal(rateLimited.status, 429);
  } finally {
    if (verificationUserIds.length) {
      const prisma = app.get(PrismaService);
      await prisma.user.deleteMany({ where: { id: { in: verificationUserIds } } });
    }
    if (userId) {
      const prisma = app.get(PrismaService);
      await prisma.user.delete({ where: { id: userId } });
    }
    await app.close();
    if (previousSmtpPort === undefined) delete process.env.SMTP_PORT;
    else process.env.SMTP_PORT = previousSmtpPort;
    if (previousSmtpHost === undefined) delete process.env.SMTP_HOST;
    else process.env.SMTP_HOST = previousSmtpHost;
  }
});

function baseUrlFor(app: Awaited<ReturnType<typeof createApplication>>): string {
  const address = app.getHttpServer().address();
  assert.ok(address && typeof address === "object");
  return `http://127.0.0.1:${address.port}`;
}

test("database-backed password reset is generic, single-use, and revokes existing sessions", async () => {
  const previousSmtpPort = process.env.SMTP_PORT;
  const previousSmtpHost = process.env.SMTP_HOST;
  process.env.SMTP_HOST = "127.0.0.1";
  process.env.SMTP_PORT = "1";
  const app = await createApplication();
  let userId: string | undefined;
  const rateLimitKeys = new Set<string>();

  try {
    await app.listen(0, "127.0.0.1");
    const prisma = app.get(PrismaService);
    const address = `reset-${randomUUID()}@example.test`;
    const currentPassword = "original password 123";
    const user = await prisma.user.create({
      data: {
        name: "Reset Integration",
        email: address,
        passwordHash: await argon2.hash(currentPassword),
        role: Role.CUSTOMER,
        emailVerifiedAt: new Date(),
      },
      select: { id: true },
    });
    userId = user.id;
    const origin = configuredWebOrigin();
    const login = await fetch(`${baseUrlFor(app)}/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: origin },
      body: JSON.stringify({ email: address, password: currentPassword }),
    });
    assert.equal(login.status, 200);
    const cookie = login.headers.getSetCookie().find((value) => value.startsWith(`${sessionCookieName()}=`))?.split(";", 1)[0];
    assert.ok(cookie);

    const postForgot = (email: string) => fetch(`${baseUrlFor(app)}/auth/forgot-password`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: origin },
      body: JSON.stringify({ email }),
    });
    const knownResponse = await postForgot(address);
    const unknownEmail = `missing-${randomUUID()}@example.test`;
    const unknownResponse = await postForgot(unknownEmail);
    assert.equal(knownResponse.status, 202);
    assert.equal(unknownResponse.status, 202);
    assert.equal(await knownResponse.text(), await unknownResponse.text());

    for (const email of [address, unknownEmail]) {
      rateLimitKeys.add(createHash("sha256").update(email).digest("hex"));
    }
    let current = await prisma.passwordResetToken.findFirst({ where: { userId: user.id }, select: { tokenHash: true } });
    assert.ok(current?.tokenHash);
    for (let attempt = 0; attempt < 2; attempt += 1) assert.equal((await postForgot(address)).status, 202);
    const beforeAccountLimit = await prisma.passwordResetToken.findFirst({ where: { userId: user.id }, select: { tokenHash: true } });
    assert.ok(beforeAccountLimit?.tokenHash);
    assert.notEqual(beforeAccountLimit.tokenHash, current.tokenHash);
    assert.equal((await postForgot(address)).status, 202);
    current = await prisma.passwordResetToken.findFirst({ where: { userId: user.id }, select: { tokenHash: true } });
    assert.equal(current?.tokenHash, beforeAccountLimit.tokenHash);
    assert.equal((await postForgot(`ip-limit-${randomUUID()}@example.test`)).status, 429);

    const rawToken = randomBytes(32).toString("base64url");
    await prisma.passwordResetToken.deleteMany({ where: { userId: user.id } });
    await prisma.passwordResetToken.create({
      data: {
        tokenHash: createHash("sha256").update(rawToken).digest("hex"),
        userId: user.id,
        expiresAt: new Date(Date.now() + 60_000),
      },
    });
    const resetPassword = randomBytes(6).toString("base64url");
    const reset = await fetch(`${baseUrlFor(app)}/auth/reset-password`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: origin },
      body: JSON.stringify({ token: rawToken, password: resetPassword }),
    });
    assert.equal(reset.status, 200);
    assert.equal(reset.headers.getSetCookie().length, 0);
    assert.equal(await prisma.passwordResetToken.count({ where: { userId: user.id } }), 0);
    const oldSession = await fetch(`${baseUrlFor(app)}/auth/me`, { headers: { Cookie: cookie } });
    assert.equal(oldSession.status, 401);
    const oldPasswordLogin = await fetch(`${baseUrlFor(app)}/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: origin },
      body: JSON.stringify({ email: address, password: currentPassword }),
    });
    assert.equal(oldPasswordLogin.status, 401);
    const newPasswordLogin = await fetch(`${baseUrlFor(app)}/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: origin },
      body: JSON.stringify({ email: address, password: resetPassword }),
    });
    assert.equal(newPasswordLogin.status, 200);
    const replay = await fetch(`${baseUrlFor(app)}/auth/reset-password`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: origin },
      body: JSON.stringify({ token: rawToken, password: "another new password 789" }),
    });
    assert.equal(replay.status, 400);
  } finally {
    const prisma = app.get(PrismaService);
    if (rateLimitKeys.size) {
      await prisma.passwordResetRateLimit.deleteMany({ where: { accountKey: { in: [...rateLimitKeys] } } });
    }
    if (userId) await prisma.user.delete({ where: { id: userId } });
    await app.close();
    if (previousSmtpPort === undefined) delete process.env.SMTP_PORT;
    else process.env.SMTP_PORT = previousSmtpPort;
    if (previousSmtpHost === undefined) delete process.env.SMTP_HOST;
    else process.env.SMTP_HOST = previousSmtpHost;
  }
});

test("admin profile enforces sessions, verified status, and server-side roles", async () => {
  const previousNodeEnv = process.env.NODE_ENV;
  const previousMfaKey = process.env.ADMIN_MFA_ENCRYPTION_KEY;
  process.env.NODE_ENV = "development";
  process.env.ADMIN_MFA_ENCRYPTION_KEY = randomBytes(32).toString("base64");
  const app = await createApplication();
  const users: string[] = [];
  try {
    await app.listen(0, "127.0.0.1");
    const prisma = app.get(PrismaService);
    async function createSession(role: Role, verified: boolean, expiresAt = new Date(Date.now() + 60_000)) {
      const user = await prisma.user.create({
        data: {
          name: `${role} Admin Test`,
          email: `admin-${randomUUID()}@example.test`,
          passwordHash: await argon2.hash("integration password"),
          role,
          emailVerifiedAt: verified ? new Date() : null,
        },
        select: { id: true },
      });
      users.push(user.id);
      const token = randomBytes(32).toString("base64url");
      await prisma.session.create({
        data: {
          tokenHash: hashSecret(token),
          csrfTokenHash: hashSecret(randomBytes(32).toString("base64url")),
          userId: user.id,
          expiresAt,
          mfaVerifiedAt: role === Role.ADMIN && verified && expiresAt > new Date() ? new Date() : null,
        },
      });
      return { user, cookie: `${sessionCookieName()}=${token}` };
    }

    const customer = await createSession(Role.CUSTOMER, true);
    const admin = await createSession(Role.ADMIN, true);
    const expired = await createSession(Role.ADMIN, true, new Date(Date.now() - 1_000));
    const unverifiedAdmin = await createSession(Role.ADMIN, false);
    const baseUrl = baseUrlFor(app);
    const unauthenticated = await fetch(`${baseUrl}/admin/profile`);
    assert.equal(unauthenticated.status, 401);
    const customerAccess = await fetch(`${baseUrl}/admin/profile`, { headers: { Cookie: customer.cookie } });
    assert.equal(customerAccess.status, 403);
    const expiredAccess = await fetch(`${baseUrl}/admin/profile`, { headers: { Cookie: expired.cookie } });
    assert.equal(expiredAccess.status, 401);
    const unverifiedAccess = await fetch(`${baseUrl}/admin/profile`, { headers: { Cookie: unverifiedAdmin.cookie } });
    assert.equal(unverifiedAccess.status, 403);
    const allowed = await fetch(`${baseUrl}/admin/profile`, { headers: { Cookie: admin.cookie } });
    assert.equal(allowed.status, 200);
    const body = (await allowed.json()) as { user: { id: string; role: string; emailVerifiedAt: string | null } };
    assert.equal(body.user.id, admin.user.id);
    assert.equal(body.user.role, Role.ADMIN);
    assert.ok(body.user.emailVerifiedAt);
    assert.equal("passwordHash" in body.user, false);
    assert.equal("sessionToken" in body.user, false);
    assert.equal(await prisma.adminAuditLog.count({ where: { actorUserId: admin.user.id, action: "admin.profile.viewed" } }), 1);

    const roleInjection = await fetch(`${baseUrl}/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: configuredWebOrigin() },
      body: JSON.stringify({
        name: "Injected Admin",
        email: `inject-${randomUUID()}@example.test`,
        password: "long enough password 123",
        role: Role.ADMIN,
      }),
    });
    assert.equal(roleInjection.status, 400);
  } finally {
    if (users.length) {
      const prisma = app.get(PrismaService);
      await prisma.adminAuditLog.deleteMany({ where: { actorUserId: { in: users } } });
      await prisma.user.deleteMany({ where: { id: { in: users } } });
    }
    await app.close();
    if (previousNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previousNodeEnv;
    if (previousMfaKey === undefined) delete process.env.ADMIN_MFA_ENCRYPTION_KEY;
    else process.env.ADMIN_MFA_ENCRYPTION_KEY = previousMfaKey;
  }
});

test("administrator MFA challenges verify TOTP once and consume recovery codes once", async () => {
  const previousKey = process.env.ADMIN_MFA_ENCRYPTION_KEY;
  process.env.ADMIN_MFA_ENCRYPTION_KEY = randomBytes(32).toString("base64");
  const app = await createApplication();
  let userId: string | undefined;
  try {
    await app.listen(0, "127.0.0.1");
    const prisma = app.get(PrismaService);
    const key = Buffer.from(process.env.ADMIN_MFA_ENCRYPTION_KEY!, "base64");
    const secret = "JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP";
    const iv = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", key, iv);
    const encrypted = Buffer.concat([cipher.update(secret, "utf8"), cipher.final()]);
    const encryptedSecret = `v1.${iv.toString("base64url")}.${cipher.getAuthTag().toString("base64url")}.${encrypted.toString("base64url")}`;
    const email = `mfa-${randomUUID()}@example.test`;
    const password = "MFA integration password 123";
    const user = await prisma.user.create({ data: { name: "MFA Integration", email, passwordHash: await argon2.hash(password), role: Role.ADMIN, emailVerifiedAt: new Date(), mfaSecretEncrypted: encryptedSecret, mfaEnabledAt: new Date() }, select: { id: true } });
    userId = user.id;
    const rawRecoveryCode = randomBytes(12).toString("hex").toUpperCase();
    await prisma.adminMfaRecoveryCode.create({ data: { userId, codeHash: hashSecret(rawRecoveryCode) } });
    const post = (path: string, body: unknown) => fetch(`${baseUrlFor(app)}${path}`, { method: "POST", headers: { "Content-Type": "application/json", Origin: configuredWebOrigin() }, body: JSON.stringify(body) });
    const login = await post("/auth/login", { email, password });
    const challenge = await login.json() as { purpose: string; challengeToken: string };
    assert.equal(login.status, 200);
    assert.equal(challenge.purpose, "LOGIN");
    assert.equal(login.headers.getSetCookie().length, 0);
    const code = await generate({ secret });
    const verified = await post("/auth/admin/mfa/verify", { challengeToken: challenge.challengeToken, code });
    assert.equal(verified.status, 200);
    assert.ok(verified.headers.getSetCookie().some((value) => value.startsWith(`${sessionCookieName()}=`)));
    const nextLogin = await post("/auth/login", { email, password });
    const nextChallenge = await nextLogin.json() as { challengeToken: string };
    const replay = await post("/auth/admin/mfa/verify", { challengeToken: nextChallenge.challengeToken, code });
    assert.equal(replay.status, 400);

    const recoveryLogin = await post("/auth/login", { email, password });
    const recoveryChallenge = await recoveryLogin.json() as { challengeToken: string };
    const recovery = await post("/auth/admin/mfa/recover", { challengeToken: recoveryChallenge.challengeToken, recoveryCode: rawRecoveryCode });
    assert.equal(recovery.status, 200);
    assert.equal(await prisma.adminMfaRecoveryCode.count({ where: { userId } }), 0);
    const reuseLogin = await post("/auth/login", { email, password });
    const reuseChallenge = await reuseLogin.json() as { challengeToken: string };
    const reuse = await post("/auth/admin/mfa/recover", { challengeToken: reuseChallenge.challengeToken, recoveryCode: rawRecoveryCode });
    assert.equal(reuse.status, 400);
  } finally {
    if (userId) await app.get(PrismaService).user.delete({ where: { id: userId } });
    await app.close();
    if (previousKey === undefined) delete process.env.ADMIN_MFA_ENCRYPTION_KEY;
    else process.env.ADMIN_MFA_ENCRYPTION_KEY = previousKey;
  }
});

test("administrator enrollment fails closed without a valid key, then stores encrypted TOTP and hash-only recovery codes", async () => {
  const previousKey = process.env.ADMIN_MFA_ENCRYPTION_KEY;
  delete process.env.ADMIN_MFA_ENCRYPTION_KEY;
  const app = await createApplication();
  let userId: string | undefined;
  try {
    await app.listen(0, "127.0.0.1");
    const prisma = app.get(PrismaService);
    const email = `enroll-${randomUUID()}@example.test`;
    const password = "administrator enrollment password";
    const user = await prisma.user.create({ data: { name: "Enrollment Integration", email, passwordHash: await argon2.hash(password), role: Role.ADMIN, emailVerifiedAt: new Date(), mfaEnrollmentAuthorizedAt: new Date() }, select: { id: true } });
    userId = user.id;
    const post = (path: string, body: unknown) => fetch(`${baseUrlFor(app)}${path}`, { method: "POST", headers: { "Content-Type": "application/json", Origin: configuredWebOrigin() }, body: JSON.stringify(body) });
    for (const key of [undefined, "invalid-key"]) {
      if (key === undefined) delete process.env.ADMIN_MFA_ENCRYPTION_KEY;
      else process.env.ADMIN_MFA_ENCRYPTION_KEY = key;
      const blocked = await post("/auth/login", { email, password });
      assert.equal(blocked.status, 503);
      assert.equal(blocked.headers.getSetCookie().length, 0);
      assert.deepEqual(await blocked.json(), { statusCode: 503, message: "Administrator MFA is unavailable", error: "Service Unavailable" });
    }
    assert.equal(await prisma.adminMfaChallenge.count({ where: { userId } }), 0);
    process.env.ADMIN_MFA_ENCRYPTION_KEY = randomBytes(32).toString("base64");
    const login = await post("/auth/login", { email, password });
    assert.equal(login.status, 200);
    const challenge = await login.json() as { purpose: string; challengeToken: string };
    assert.equal(challenge.purpose, "ENROLLMENT");
    const started = await post("/auth/admin/mfa/enrollment/start", { challengeToken: challenge.challengeToken });
    assert.equal(started.status, 200);
    const setup = await started.json() as { secret: string; otpauthUri: string };
    assert.ok(setup.otpauthUri.startsWith("otpauth://totp/"));
    const storedChallenge = await prisma.adminMfaChallenge.findUnique({ where: { tokenHash: hashSecret(challenge.challengeToken) } });
    assert.notEqual(storedChallenge?.pendingSecretEncrypted, setup.secret);
    const code = await generate({ secret: setup.secret });
    const invalidCode = code === "000000" ? "000001" : "000000";
    const invalid = await post("/auth/admin/mfa/enrollment/confirm", { challengeToken: challenge.challengeToken, code: invalidCode });
    assert.equal(invalid.status, 400);
    const confirmed = await post("/auth/admin/mfa/enrollment/confirm", { challengeToken: challenge.challengeToken, code });
    assert.equal(confirmed.status, 200);
    const result = await confirmed.json() as { recoveryCodes: string[] };
    assert.equal(result.recoveryCodes.length, 10);
    const saved = await prisma.user.findUnique({ where: { id: user.id }, select: { mfaSecretEncrypted: true, mfaEnabledAt: true } });
    assert.ok(saved?.mfaEnabledAt);
    assert.ok(saved?.mfaSecretEncrypted);
    assert.notEqual(saved?.mfaSecretEncrypted, setup.secret);
    const hashes = await prisma.adminMfaRecoveryCode.findMany({ where: { userId: user.id }, select: { codeHash: true } });
    assert.equal(hashes.length, 10);
    assert.equal(hashes.some(({ codeHash }) => result.recoveryCodes.includes(codeHash)), false);
    assert.ok(confirmed.headers.getSetCookie().some((value) => value.startsWith(`${sessionCookieName()}=`)));
  } finally {
    if (userId) await app.get(PrismaService).user.delete({ where: { id: userId } });
    await app.close();
    if (previousKey === undefined) delete process.env.ADMIN_MFA_ENCRYPTION_KEY;
    else process.env.ADMIN_MFA_ENCRYPTION_KEY = previousKey;
  }
});

test("administrator MFA fails closed for unauthorized enrollment and expired challenges", async () => {
  const previousKey = process.env.ADMIN_MFA_ENCRYPTION_KEY;
  process.env.ADMIN_MFA_ENCRYPTION_KEY = randomBytes(32).toString("base64");
  const app = await createApplication();
  const users: string[] = [];
  try {
    await app.listen(0, "127.0.0.1");
    const prisma = app.get(PrismaService);
    const password = "administrator integration password";
    const unauthorized = await prisma.user.create({ data: { name: "Unauthorized MFA", email: `unauthorized-${randomUUID()}@example.test`, passwordHash: await argon2.hash(password), role: Role.ADMIN, emailVerifiedAt: new Date() }, select: { id: true, email: true } });
    users.push(unauthorized.id);
    const orphanChallenge = randomBytes(32).toString("base64url");
    await prisma.adminMfaChallenge.create({ data: { userId: unauthorized.id, tokenHash: hashSecret(orphanChallenge), purpose: "ENROLLMENT", expiresAt: new Date(Date.now() + 60_000) } });
    const origin = configuredWebOrigin();
    const enrollment = await fetch(`${baseUrlFor(app)}/auth/admin/mfa/enrollment/start`, { method: "POST", headers: { "Content-Type": "application/json", Origin: origin }, body: JSON.stringify({ challengeToken: orphanChallenge }) });
    assert.equal(enrollment.status, 403);
    const deniedLogin = await fetch(`${baseUrlFor(app)}/auth/login`, { method: "POST", headers: { "Content-Type": "application/json", Origin: origin }, body: JSON.stringify({ email: unauthorized.email, password }) });
    assert.equal(deniedLogin.status, 403);
    assert.equal(deniedLogin.headers.getSetCookie().length, 0);

    const secret = "JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP";
    const key = Buffer.from(process.env.ADMIN_MFA_ENCRYPTION_KEY!, "base64");
    const iv = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", key, iv);
    const encrypted = Buffer.concat([cipher.update(secret, "utf8"), cipher.final()]);
    const encryptedSecret = `v1.${iv.toString("base64url")}.${cipher.getAuthTag().toString("base64url")}.${encrypted.toString("base64url")}`;
    const enabled = await prisma.user.create({ data: { name: "Expired MFA", email: `expired-mfa-${randomUUID()}@example.test`, passwordHash: await argon2.hash(password), role: Role.ADMIN, emailVerifiedAt: new Date(), mfaEnabledAt: new Date(), mfaSecretEncrypted: encryptedSecret }, select: { id: true, email: true } });
    users.push(enabled.id);
    const login = await fetch(`${baseUrlFor(app)}/auth/login`, { method: "POST", headers: { "Content-Type": "application/json", Origin: origin }, body: JSON.stringify({ email: enabled.email, password }) });
    const challenge = await login.json() as { challengeToken: string };
    await prisma.adminMfaChallenge.update({ where: { tokenHash: hashSecret(challenge.challengeToken) }, data: { expiresAt: new Date(Date.now() - 1_000) } });
    const expired = await fetch(`${baseUrlFor(app)}/auth/admin/mfa/verify`, { method: "POST", headers: { "Content-Type": "application/json", Origin: origin }, body: JSON.stringify({ challengeToken: challenge.challengeToken, code: "123456" }) });
    assert.equal(expired.status, 400);
  } finally {
    if (users.length) await app.get(PrismaService).user.deleteMany({ where: { id: { in: users } } });
    await app.close();
    if (previousKey === undefined) delete process.env.ADMIN_MFA_ENCRYPTION_KEY;
    else process.env.ADMIN_MFA_ENCRYPTION_KEY = previousKey;
  }
});
