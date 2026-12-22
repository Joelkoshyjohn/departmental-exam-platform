import { createHash, timingSafeEqual } from "node:crypto";
import type { CookieOptions, Request } from "express";

export function isProduction(): boolean {
  return process.env.NODE_ENV === "production";
}

export function sessionCookieName(): string {
  return isProduction() ? "__Host-dep_session" : "dep_session";
}

export function csrfCookieName(): string {
  return isProduction() ? "__Host-dep_csrf" : "dep_csrf";
}

export function authCookieOptions(): CookieOptions {
  return {
    httpOnly: true,
    secure: isProduction(),
    sameSite: "lax",
    path: "/",
  };
}

export function readCookie(request: Request, name: string): string | undefined {
  const cookies = request.headers.cookie?.split(";") ?? [];
  const prefix = `${name}=`;
  const entry = cookies.find((cookie) => cookie.trim().startsWith(prefix));
  return entry?.trim().slice(prefix.length);
}

export function hashSecret(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

export function constantTimeEqual(left: string, right: string): boolean {
  const leftBytes = Buffer.from(left);
  const rightBytes = Buffer.from(right);
  return (
    leftBytes.length === rightBytes.length && timingSafeEqual(leftBytes, rightBytes)
  );
}

export function configuredWebOrigin(): string {
  const configured = process.env.WEB_ORIGIN;
  if (!configured && isProduction()) {
    throw new Error("WEB_ORIGIN must be configured in production");
  }

  return new URL(configured ?? "http://localhost:3000").origin;
}

export function sessionTtlMs(): number {
  const hours = Number(process.env.SESSION_TTL_HOURS ?? 12);
  if (!Number.isInteger(hours) || hours < 1 || hours > 168) {
    throw new Error("SESSION_TTL_HOURS must be an integer between 1 and 168");
  }
  return hours * 60 * 60 * 1000;
}
