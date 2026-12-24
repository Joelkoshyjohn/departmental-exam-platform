import assert from "node:assert/strict";
import { test } from "node:test";
import * as argon2 from "argon2";
import { plainToInstance } from "class-transformer";
import { validate } from "class-validator";
import { PrismaService } from "../prisma/prisma.service";
import { AuthService, REGISTRATION_RESPONSE } from "./auth.service";
import { RegisterDto } from "./register.dto";
import { EmailService } from "./email.service";
import { createHash } from "node:crypto";
import { PasswordPolicy } from "./password-policy";
import { BadRequestException, ServiceUnavailableException } from "@nestjs/common";

const validInput = {
  name: "  Ada Lovelace  ",
  email: "  Ada@Example.com ",
  password: "uP7y9zKE",
};

function createDto(input: Record<string, unknown>) {
  return plainToInstance(RegisterDto, input);
}

function createService(
  create: (args: { data: Record<string, unknown> }) => Promise<unknown>,
  sendVerification: (email: string, token: string) => Promise<void> = async () => undefined,
  onTokenCreate: (data: Record<string, unknown>) => void = () => undefined,
) {
  let prisma: Record<string, unknown>;
  const tx = {
    verificationToken: {
      deleteMany: async () => ({ count: 0 }),
      create: async ({ data }: { data: Record<string, unknown> }) => {
        onTokenCreate(data);
        return { id: "token-id" };
      },
    },
  };
  prisma = {
    user: { create },
    verificationToken: tx.verificationToken,
    $transaction: async (operation: (client: typeof tx) => Promise<unknown>) => operation(tx),
  };
  return new AuthService(
    prisma as unknown as PrismaService,
    { sendVerification } as unknown as EmailService,
    undefined,
    { check: async () => undefined },
  );
}

test("register normalizes input, stores an Argon2id hash, and assigns CUSTOMER", async () => {
  let createdData: Record<string, unknown> | undefined;
  let sent: { email: string; token: string } | undefined;
  let verificationRecord: Record<string, unknown> | undefined;
  const service = createService(
    async ({ data }) => {
      createdData = data;
      return { id: "user-id", email: data.email };
    },
    async (email, token) => { sent = { email, token }; },
    (data) => { verificationRecord = data; },
  );

  const result = await service.register(createDto(validInput));

  assert.deepEqual(result, REGISTRATION_RESPONSE);
  assert.equal(createdData?.name, "Ada Lovelace");
  assert.equal(createdData?.email, "ada@example.com");
  assert.equal(createdData?.role, "CUSTOMER");
  assert.equal(typeof createdData?.passwordHash, "string");
  assert.notEqual(createdData?.passwordHash, validInput.password);
  assert.match(createdData?.passwordHash as string, /^\$argon2id\$/);
  assert.equal(
    await argon2.verify(createdData?.passwordHash as string, validInput.password),
    true,
  );
  assert.equal("password" in result, false);
  assert.equal("passwordHash" in result, false);
  assert.equal(sent?.email, "ada@example.com");
  assert.equal(sent?.token.length, 43);
  assert.equal(
    verificationRecord?.tokenHash,
    createHash("sha256").update(sent!.token).digest("hex"),
  );
  assert.ok((verificationRecord?.expiresAt as Date).getTime() > Date.now());
});

test("password screening uses a padded prefix lookup, rejects leaked passwords and fails closed", async context => {
  const password = "password";
  const digest = createHash("sha1").update(password).digest("hex").toUpperCase();
  const request = context.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    assert.equal(url, `https://api.pwnedpasswords.com/range/${digest.slice(0, 5)}`);
    assert.equal(new Headers(init.headers).get("Add-Padding"), "true");
    return new Response(`${digest.slice(5)}:100\r\n`);
  });
  const policy = new PasswordPolicy();
  await assert.rejects(policy.check(password), BadRequestException);
  request.mock.mockImplementation(async () => new Response(`${digest.slice(5)}:0\r\n`));
  await policy.check(password);
  request.mock.mockImplementation(async () => new Response("Unavailable", { status: 503 }));
  await assert.rejects(policy.check(password), ServiceUnavailableException);
});

test("email delivery failure does not lose the registration", async () => {
  const service = createService(
    async ({ data }) => ({ id: "user-id", email: data.email }),
    async () => { throw new Error("SMTP unavailable"); },
  );
  assert.deepEqual(await service.register(createDto(validInput)), REGISTRATION_RESPONSE);
});

test("invalid name, email, and password are rejected", async () => {
  const dto = createDto({ name: "  ", email: "invalid", password: "short" });
  const errors = await validate(dto, {
    whitelist: true,
    forbidNonWhitelisted: true,
  });

  assert.deepEqual(
    new Set(errors.map((error) => error.property)),
    new Set(["name", "email", "password"]),
  );
});

test("duplicate email returns the same generic response as a new registration", async () => {
  const service = createService(async () => {
    throw Object.assign(new Error("unique constraint"), { code: "P2002" });
  });

  assert.deepEqual(await service.register(createDto(validInput)), REGISTRATION_RESPONSE);
});

test("role injection is rejected by the registration DTO", async () => {
  const dto = createDto({ ...validInput, role: "ADMIN" });
  const errors = await validate(dto, {
    whitelist: true,
    forbidNonWhitelisted: true,
  });

  assert.equal(errors.some((error) => error.property === "role"), true);
});
