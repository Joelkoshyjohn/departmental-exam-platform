import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { test } from "node:test";
import { Client } from "pg";
import { Role } from "../generated/prisma/client";
import { createApplication } from "../application";
import { configuredWebOrigin, csrfCookieName, hashSecret, sessionCookieName } from "../auth/auth-cookies";
import { PrismaService } from "../prisma/prisma.service";

test("admin dashboard and customer APIs return database values and enforce MFA RBAC", { timeout: 180_000 }, async () => {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) throw new Error("DATABASE_URL is required");
  const schema = `adminops_${randomBytes(6).toString("hex")}`;
  const setup = new Client({ connectionString: databaseUrl }); await setup.connect(); await setup.query(`CREATE SCHEMA "${schema}"`); await setup.end();
  const scoped = new URL(databaseUrl); scoped.searchParams.set("schema", schema); scoped.searchParams.set("options", `-csearch_path=${schema}`);
  const originalUrl = process.env.DATABASE_URL; const originalKey = process.env.ADMIN_MFA_ENCRYPTION_KEY;
  process.env.DATABASE_URL = scoped.toString(); process.env.ADMIN_MFA_ENCRYPTION_KEY = randomBytes(32).toString("base64");
  let app: Awaited<ReturnType<typeof createApplication>> | undefined;
    const sessionRows: string[] = []; const userIds: string[] = [];
  try {
    const migration = spawnSync(process.execPath, [join(process.cwd(), "node_modules", "prisma", "build", "index.js"), "migrate", "deploy"], { cwd: process.cwd(), env: process.env, encoding: "utf8", timeout: 90_000 });
    assert.equal(migration.status, 0, migration.stderr || migration.stdout);
    app = await createApplication(); app.useLogger(false); await app.listen(0, "127.0.0.1");
    const db = app.get(PrismaService);
    const admin = await db.user.create({ data: { name: "Synthetic admin", email: `admin-${randomUUID()}@example.test`, passwordHash: "test-only-hash", role: Role.ADMIN, emailVerifiedAt: new Date() }, select: { id: true } }); userIds.push(admin.id);
    const customer = await db.user.create({ data: { name: "Synthetic customer", email: `customer-${randomUUID()}@example.test`, passwordHash: "test-only-hash", role: Role.CUSTOMER, emailVerifiedAt: new Date() }, select: { id: true } }); userIds.push(customer.id);
    const session = async (userId: string, mfa: boolean) => {
      const token = randomBytes(32).toString("base64url"); const csrf = randomBytes(32).toString("base64url");
      const row = await db.session.create({ data: { userId, tokenHash: hashSecret(token), csrfTokenHash: hashSecret(csrf), expiresAt: new Date(Date.now() + 60_000), mfaVerifiedAt: mfa ? new Date() : null }, select: { id: true } }); sessionRows.push(row.id); return { token, csrf };
    };
    const adminSession = await session(admin.id, true); const customerSession = await session(customer.id, false);
    const base = `http://127.0.0.1:${(app.getHttpServer().address() as { port: number }).port}`;
    const headers = (value: typeof adminSession) => ({ Origin: configuredWebOrigin(), Cookie: `${sessionCookieName()}=${value.token}; ${csrfCookieName()}=${value.csrf}`, "X-CSRF-Token": value.csrf });
    assert.equal((await fetch(`${base}/admin/dashboard`)).status, 401);
    assert.equal((await fetch(`${base}/admin/dashboard`, { headers: headers(customerSession) })).status, 403);
    const dashboardResponse = await fetch(`${base}/admin/dashboard`, { headers: headers(adminSession) }); assert.equal(dashboardResponse.status, 200);
    const dashboard = await dashboardResponse.json() as { customers: { total: number; verified: number }; questions: { total: number }; payments: { grossPaise: number } };
    assert.equal(dashboard.customers.total, 1); assert.equal(dashboard.customers.verified, 1); assert.equal(dashboard.questions.total, 0); assert.equal(dashboard.payments.grossPaise, 0);
    const list = await fetch(`${base}/admin/customers?search=${encodeURIComponent("Synthetic customer")}`, { headers: headers(adminSession) }); assert.equal(list.status, 200);
    const listed = await list.json() as { items: Array<Record<string, unknown>>; total: number }; assert.equal(listed.total, 1);
    assert.equal("passwordHash" in listed.items[0], false); assert.equal("mfaSecretEncrypted" in listed.items[0], false);
    const detail = await fetch(`${base}/admin/customers/${customer.id}`, { headers: headers(adminSession) }); assert.equal(detail.status, 200);
    const details = await detail.json() as Record<string, unknown>; assert.equal("passwordHash" in details, false); assert.equal("mobileNumber" in details, false); assert.equal("mfaSecretEncrypted" in details, false);
    assert.equal((await fetch(`${base}/admin/audit-logs`, { headers: headers(adminSession) })).status, 200);
    const category = await db.examCategory.findUniqueOrThrow({ where: { code: "MOP" } });
    const pkg = await db.subscriptionPackage.create({ data: { code: `ADMIN-OPS-${randomUUID().slice(0, 8)}`, name: "Synthetic package", categories: { create: { categoryId: category.id } } }, select: { id: true } });
    const disabled = await fetch(`${base}/admin/subscription-packages/${pkg.id}/availability`, { method: "PATCH", headers: { ...headers(adminSession), "Content-Type": "application/json" }, body: JSON.stringify({ isActive: false }) }); assert.equal(disabled.status, 200);
    assert.equal((await db.subscriptionPackage.findUniqueOrThrow({ where: { id: pkg.id } })).isActive, false);
    assert.equal((await fetch(`${base}/admin/subscription-packages/${pkg.id}/availability`, { method: "PATCH", headers: { ...headers(customerSession), "Content-Type": "application/json" }, body: JSON.stringify({ isActive: true }) })).status, 403);
  } finally {
    await app?.close();
    const cleanup = new Client({ connectionString: databaseUrl }); await cleanup.connect();
    await cleanup.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`); await cleanup.end();
    process.env.DATABASE_URL = originalUrl;
    if (originalKey === undefined) delete process.env.ADMIN_MFA_ENCRYPTION_KEY; else process.env.ADMIN_MFA_ENCRYPTION_KEY = originalKey;
  }
});
