import assert from "node:assert/strict";
import { test } from "node:test";
import * as argon2 from "argon2";
import { plainToInstance } from "class-transformer";
import { validate } from "class-validator";
import { PrismaService } from "../prisma/prisma.service";
import { AuthService, REGISTRATION_RESPONSE } from "./auth.service";
import { RegisterDto } from "./register.dto";

const validInput = {
  name: "  Ada Lovelace  ",
  email: "  Ada@Example.com ",
  password: "correct horse battery staple",
};

function createDto(input: Record<string, unknown>) {
  return plainToInstance(RegisterDto, input);
}

function createService(create: (args: { data: Record<string, unknown> }) => Promise<unknown>) {
  const prisma = {
    user: { create },
  } as unknown as PrismaService;
  return new AuthService(prisma);
}

test("register normalizes input, stores an Argon2id hash, and assigns CUSTOMER", async () => {
  let createdData: Record<string, unknown> | undefined;
  const service = createService(async ({ data }) => {
    createdData = data;
    return data;
  });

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
