# VIDEYA Backend Architecture

## 1. Design Principles
- **App / Server Separation:** `src/app.ts` exports `buildApp()` which configures Fastify, plugins, error handlers, and routes without calling `.listen()`. `src/server.ts` handles network binding (`PORT`, `HOST`) and `SIGINT`/`SIGTERM` graceful shutdown. This guarantees deterministic `app.inject()` integration testing.
- **Preserved Directory Boundaries:**
  - `src/config/` — Startup configuration & environment validation (`env.ts`).
  - `src/middleware/` — Cross-cutting security, OpenAPI, and error/404 handling.
  - `src/routes/` — Thin HTTP route definitions bound with Zod schemas via `fastify-type-provider-zod`.
  - `src/services/` — Pure business logic decoupled from HTTP transport.
  - `src/modules/` — Domain module plugins (Phase 2+: Auth, Catalog, Customer, Checkout, Orders, Payments, Shipping, Reviews, Admin).
  - `src/utils/` — Shared envelopes, operational error hierarchy, and helpers.
- **Ownership Boundaries:**
  - Dev owns `backend/` (and future `services/python/`).
  - Vishal owns `apps/customer/` and `apps/admin/`.
  - Sadar owns `supabase/` migrations/RLS and provider connectivity in `integrations/`.

## 2. Request Lifecycle & Validation
1. Incoming request arrives with `X-Request-Id` propagation (`requestIdHeader: 'x-request-id'`).
2. `@fastify/helmet` sets security headers; `@fastify/cors` validates origin against an explicit allowlist (`credentials: true`); `@fastify/rate-limit` enforces global request limits.
3. Fastify Pino logger automatically redacts `authorization`, `cookie`, `set-cookie`, `password`, `token`, `secret`, and `apiKey`.
4. `validatorCompiler` / `serializerCompiler` validate requests & serialize responses via Zod.
5. Unmatched routes return JSON `404 NOT_FOUND`; thrown `AppError`s, Zod validation errors, and rate-limit errors map deterministically to `{ success: false, data: null, error: { code, message, details } }`.
