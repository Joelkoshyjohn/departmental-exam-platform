# Departmental Exam Platform

This repository contains a Next.js frontend and a NestJS API. The backend uses Prisma with PostgreSQL.

## Backend setup

```powershell
cd backend
npm install
Copy-Item .env.example .env
# Skip this when using the SSH-tunneled PostgreSQL connection
npm run db:up
npm run db:generate
npm run db:migrate:deploy
npm run dev
```

Set `DATABASE_URL` in `backend/.env` to the PostgreSQL connection. For the local Docker Compose database, the host port is `5433` and the container port is `5432`. For the shared development database, point it at the SSH tunnel's local forwarded port. Never commit `.env`.

Useful migration commands from `backend/`:

- `npm run db:migrate:dev` creates and applies a development migration.
- `npm run db:migrate:deploy` applies committed migrations.
- `npm run db:migrate:status` reports migration state.
- `npm run db:generate` regenerates Prisma Client.

## Authentication API

All state-changing auth requests require an exact `Origin` matching `WEB_ORIGIN`. The API allows credentialed CORS only from that origin. In production, set `WEB_ORIGIN` to the HTTPS frontend origin; startup fails if it is missing.

- `POST /auth/register` accepts `{ "name", "email", "password" }`. Email is trimmed and lowercased, passwords are Argon2id hashed, and the role is always `CUSTOMER`. Duplicate addresses receive the same generic `202` response as new registrations.
- `POST /auth/login` accepts `{ "email", "password" }`. Invalid credentials return a generic `401`. A successful login sets an opaque, revocable session cookie and a session-bound CSRF cookie; response JSON contains only the user profile. Login attempts are limited to five per IP in 15 minutes.
- `GET /auth/me` returns the current user's id, name, email, role, and verification timestamp. It requires a valid session cookie and a role present in the database enum.
- `POST /auth/logout` revokes the current session and clears both cookies. Send the readable CSRF cookie value in the `X-CSRF-Token` header. A matching Origin is also required.

Session records store only SHA-256 hashes of random session and CSRF tokens. Sessions expire after `SESSION_TTL_HOURS` (default 12, maximum 168 hours). Production cookies use the `__Host-` prefix, `Secure`, `HttpOnly` for the session cookie, `SameSite=Lax`, and `Path=/`.

Email verification is required by default. The project does not yet send verification messages; for local development only, `AUTH_ALLOW_UNVERIFIED_LOGIN=true` permits unverified accounts when `NODE_ENV` is not `production`. This flag is ignored in production and must not be enabled there.

The reusable `@Roles(...)` metadata and `RolesGuard` enforce database-backed roles on protected routes. `/auth/me` permits every defined role; the current API has no administrative route.

The Nest throttler currently uses in-process storage. For a multi-instance production deployment, configure a shared throttler store or enforce the same limits at the trusted edge so limits remain consistent across API instances. Set `TRUST_PROXY_HOPS` to the exact number of trusted reverse-proxy hops when deployed behind a proxy; keep backend access restricted to that proxy.

## Postman login flow

1. Send `POST http://localhost:4000/auth/login` with `Origin: http://localhost:3000`, `Content-Type: application/json`, and a verified user's email/password JSON body. Postman stores both response cookies.
2. Send `GET http://localhost:4000/auth/me`; Postman sends the session cookie and the response contains the current profile only.
3. Send `POST http://localhost:4000/auth/logout` with `Origin: http://localhost:3000` and `X-CSRF-Token` set to the value of the `dep_csrf` cookie. Postman sends both cookies automatically. Expect `204`; a later `/auth/me` should return `401`.

Use `__Host-dep_csrf` instead of `dep_csrf` when testing production HTTPS settings. Do not copy the HttpOnly session cookie into response JSON or logs.

## Verification

From `backend/`:

- `npm test` runs registration and login unit tests.
- `npm run test:integration` runs the PostgreSQL-backed cookie/session lifecycle test. It requires the database migration to be applied and the PostgreSQL connection (including the SSH tunnel, if used) to be reachable.
- `npm run build` generates Prisma Client and compiles NestJS.

## Frontend

From `frontend/`, use `npm run dev` for port 3000, `npm run build` for a production build, and `npm run start` to serve it.
