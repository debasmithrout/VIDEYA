# Phase 1 — Backend Foundation Implementation Details

## 1. Implemented Components

| Component | File | Purpose |
|---|---|---|
| Environment Validation | `src/config/env.ts` | Zod schema (`parseEnv`, `loadEnv`) validating server, CORS, body limit, and rate-limit config; rejects wildcard `*` CORS with credentials and requires explicit `CORS_ORIGINS` in `production` |
| Error Hierarchy | `src/utils/errors.ts` | `AppError`, `ValidationError` (400), `UnauthorizedError` (401), `ForbiddenError` (403), `NotFoundError` (404), `ConflictError` (409), `RateLimitError` (429), `InternalServerError` (500) |
| Response Envelopes | `src/utils/response.ts` | `buildSuccessEnvelope`, `buildErrorEnvelope`, `sendSuccess`, `sendError`, `PaginationMetaSchema`, `ErrorEnvelopeSchema`, `createSuccessEnvelopeSchema` |
| Error & 404 Handling | `src/middleware/errorHandler.ts` | Maps Zod validation issues (`400 VALIDATION_ERROR`), serialization errors, `AppError`, `429 RATE_LIMITED`, `413`, `400`, `404 NOT_FOUND`, and production-safe `500` responses |
| Security Foundation | `src/middleware/security.ts` | `@fastify/helmet`, `@fastify/cors` (explicit allowlist + `credentials: true` + `Idempotency-Key` allowed), `@fastify/rate-limit`, `X-Request-Id` response header |
| OpenAPI 3.0 | `src/middleware/openapi.ts` | `@fastify/swagger` + `@fastify/swagger-ui` at `/api/v1/docs` and `/api/v1/docs/json` |
| Health Endpoint | `src/routes/health.ts`, `src/services/healthService.ts` | `GET /api/v1/health` returning application liveness separately from unconfigured `database` & `auth` dependencies |
| App & Server | `src/app.ts`, `src/server.ts`, `src/routes/index.ts` | Separated `buildApp()` factory and `startServer()` lifecycle with `SIGINT`/`SIGTERM` graceful shutdown |

## 2. Environment Variables

### Required in Phase 1 (Safe Dev Defaults Provided When Not Production)
- `NODE_ENV` (`development` | `test` | `production`, default `development`)
- `HOST` (default `0.0.0.0`)
- `PORT` (default `5000`)
- `LOG_LEVEL` (default `info`)
- `API_PREFIX` (default `/api/v1`)
- `CORS_ORIGINS` (comma-separated origins; defaults to `http://localhost:5173,http://localhost:5174` in dev/test; **required** in `production`)
- `BODY_LIMIT_BYTES` (default `1048576`)
- `RATE_LIMIT_MAX` (default `100`)
- `RATE_LIMIT_WINDOW_MS` (default `60000`)
- `TRUST_PROXY` (default `false`)
- `ENABLE_OPENAPI` (`true` | `false`, optional; defaults to `true` in `development`/`test` and `false` in `production`)

### Deferred to Phase 2+ (Optional in Phase 1)
- Supabase: `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`
- Cashfree: `CASHFREE_APP_ID`, `CASHFREE_SECRET_KEY`, `CASHFREE_ENV`
- Shiprocket: `SHIPROCKET_EMAIL`, `SHIPROCKET_PASSWORD`
- Cloudinary: `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`
- Python service: `PYTHON_SERVICE_URL`
- Notifications / OTP (to be finalized with Sadar): Email/SMTP & SMS provider credentials

## 3. Code Review Findings & Fixes Applied
1. **Production OpenAPI & Strict CSP Hardening:** Disabled OpenAPI/Swagger UI by default when `NODE_ENV=production` (`ENABLE_OPENAPI` override available) and tightened Helmet CSP to `default-src 'none'; frame-ancestors 'none'` (zero `'unsafe-inline'`) when OpenAPI UI is disabled (`src/config/env.ts`, `src/middleware/security.ts`, `src/app.ts`).
2. **CORS Origin Normalization:** Normalized `CORS_ORIGINS` entries via `new URL(origin).origin` so trailing slashes in configuration never cause silent origin mismatches (`src/config/env.ts`).
3. **Request ID Sanitization & Log Redaction:** Added `genReqId` validation (`/^[A-Za-z0-9._-]{1,64}$/`) replacing unsafe `x-request-id` headers with UUIDs, and expanded Pino redaction (`passwordHash`, `accessToken`, `refreshToken`, `serviceRoleKey`, `x-webhook-signature`) (`src/app.ts`).
4. **Rate-Limit Error Envelope & 404 Protection:** Updated `@fastify/rate-limit` `errorResponseBuilder` to emit `RateLimitError` (`429 RATE_LIMITED`), registered `registerErrorHandlers()` after security plugins, and wired `app.rateLimit()` into `setNotFoundHandler()` so unmatched routes cannot bypass rate limiting or `X-Request-Id` headers (`src/middleware/security.ts`, `src/middleware/errorHandler.ts`, `src/app.ts`).

## 4. Verification Summary
- `npm run typecheck`: PASS (`0` errors)
- `npm test`: PASS (`5` test files, `25` tests passing)
- `npm run build`: PASS (compiled to `dist/`)

## 5. Remaining Limitations & Intentionally Deferred Scope
- **Not Production-Ready for Business Traffic:** Phase 1 delivers the server foundation only; Supabase PostgreSQL connectivity (`database` branch), auth/RBAC, and all business endpoints are deferred to Phase 2+.
- **In-Memory Rate Limiter:** `@fastify/rate-limit` uses in-memory per-instance counters in Phase 1; multi-instance horizontal scaling in production would require a shared store later if needed.
- All business routes (Customer/Admin auth, Supabase Auth, RBAC policies, Profile, Addresses, Catalog, Cart, Checkout, GST, Orders, Invoices, Cashfree, Shiprocket, Cloudinary, Reviews, Admin CRUD, Finance) and database migrations/RLS remain out of scope for Phase 1.
