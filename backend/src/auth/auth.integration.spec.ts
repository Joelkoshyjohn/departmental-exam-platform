import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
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

test("database-backed login, current-user, and revocable logout flow", async () => {
  const app = await createApplication();
  let userId: string | undefined;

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
    if (userId) {
      const prisma = app.get(PrismaService);
      await prisma.user.delete({ where: { id: userId } });
    }
    await app.close();
  }
});
