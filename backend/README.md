# VIDEYA Backend (`@videya/backend`)

Backend REST API server for the VIDEYA e-commerce platform, built with **Node.js**, **Fastify 5**, **TypeScript**, **Zod**, **Pino**, **OpenAPI/Swagger**, and **Vitest**.

---

## Preserved Repository Structure

```
backend/
├── .env.example                 # Sanitized Phase 1 + future-phase env template
├── .gitignore                   # Local backend ignores (node_modules, dist, .env)
├── package.json                 # @videya/backend manifest & scripts
├── package-lock.json            # npm lockfile
├── tsconfig.json                # Strict TypeScript configuration
├── vitest.config.ts             # Vitest test configuration
├── README.md                    # Backend overview & quickstart
├── docs/                        # Backend-owned architecture & compatibility docs
│   ├── ARCHITECTURE.md
│   ├── PHASE_1_FOUNDATION.md
│   ├── FRONTEND_COMPATIBILITY.md
│   └── UNRESOLVED_DECISIONS.md
├── src/
│   ├── app.ts                   # Importable Fastify app factory (buildApp)
│   ├── server.ts                # Network server startup & graceful shutdown
│   ├── config/
│   │   ├── .gitkeep
│   │   └── env.ts               # Zod-validated environment configuration
│   ├── middleware/
│   │   ├── .gitkeep
│   │   ├── errorHandler.ts      # Centralized ApiEnvelope error & 404 handlers
│   │   ├── openapi.ts           # OpenAPI 3.0 & Swagger UI registration
│   │   └── security.ts          # Helmet, explicit CORS, rate-limit, X-Request-Id
│   ├── modules/
│   │   └── .gitkeep             # Reserved for Phase 2+ domain modules
│   ├── routes/
│   │   ├── .gitkeep
│   │   ├── health.ts            # GET /api/v1/health
│   │   └── index.ts             # /api/v1 route plugin registry
│   ├── services/
│   │   ├── .gitkeep
│   │   └── healthService.ts     # Application liveness vs dependency state
│   └── utils/
│       ├── .gitkeep
│       ├── errors.ts            # Operational AppError hierarchy
│       └── response.ts          # Standard ApiEnvelope builders & Zod schemas
└── tests/
    ├── .gitkeep
    ├── app.test.ts              # App initialization, health, validation, prod error safety
    ├── env.test.ts              # Zod env validation & security guardrails
    ├── openapi.test.ts          # OpenAPI 3.0 JSON & Swagger UI verification
    ├── response.test.ts         # Success/error envelope & AppError tests
    └── security.test.ts         # CORS allowlist, disallowed origins, Helmet, rate limit
```

---

## Installation & Environment Setup

1. Install dependencies inside `backend/`:
   ```bash
   cd backend
   npm install
   ```
2. Copy `.env.example` to `.env` for local overrides (never commit `.env`):
   - Phase 1 starts and passes tests with safe development defaults (`PORT=5000`, `CORS_ORIGINS=http://localhost:5173,http://localhost:5174`) and **no production credentials**.
   - In `NODE_ENV=production`, `CORS_ORIGINS` is strictly required and wildcard `*` is rejected.

---

## Development, Build & Test Commands

| Script | Command | Purpose |
|---|---|---|
| `dev` | `npm run dev` | Run `tsx watch src/server.ts` with hot reload |
| `typecheck` | `npm run typecheck` | Run strict `tsc --noEmit -p tsconfig.json` |
| `test` | `npm test` | Run Vitest automated test suite (`vitest run`) |
| `test:watch` | `npm run test:watch` | Run Vitest in watch mode |
| `build` | `npm run build` | Compile TypeScript to `dist/` |
| `start` | `npm start` | Start compiled production server (`node dist/server.js`) |

---

## Implemented Endpoints (Phase 1)

- `GET /api/v1/health` — Returns `{ success: true, data: { status: "ok", ... }, error: null }`. Reports `dependencies.database: "not_configured"` and `dependencies.auth: "not_configured"` accurately until Supabase connectivity is wired in Phase 2+.
- `GET /api/v1/docs` — Swagger UI documentation.
- `GET /api/v1/docs/json` — OpenAPI 3.0.3 JSON specification.

---

## Further Documentation

- [Backend Architecture](file:///c:/Users/debas/VIDEYA/backend/docs/ARCHITECTURE.md)
- [Phase 1 Foundation Details](file:///c:/Users/debas/VIDEYA/backend/docs/PHASE_1_FOUNDATION.md)
- [Frontend Compatibility Report](file:///c:/Users/debas/VIDEYA/backend/docs/FRONTEND_COMPATIBILITY.md)
- [Unresolved Architectural Decisions](file:///c:/Users/debas/VIDEYA/backend/docs/UNRESOLVED_DECISIONS.md)
