# VIDEYA — Phase 2: Authentication, Sessions & RBAC Readiness Report

**Stage:** Phase 2 Stage 1 — Contract Finalization & Database Readiness Audit  
**Backend Branch Inspected:** `backend` @ `9b88e1e7519bb719ada22e9770619a82f6f21fff`  
**Frontend Baseline Inspected:** `feature/fe-stylish-3d-winterwear` @ `d2ca5854957330d521a215881f1e01f3661ff418`  
**Database Branch Inspected:** `database` @ `0dea171c48b35565e06dffb3e04e736ffd0484aa` (`origin/database` identical)  
**Status:** **BACKEND IMPLEMENTATION COMPLETE (DECOUPLED VIA PORTS) / AWAITING SADAR DB & NOTIFICATION WIRING** *(See [PHASE_2_IMPLEMENTATION.md](./PHASE_2_IMPLEMENTATION.md))*

---

## 1. Actual Frontend Contract Findings

### Customer Frontend (`apps/customer` @ `d2ca585`)
- **HTTP Client (`src/lib/apiClient.ts`):** Base URL defaults to `http://localhost:5000/api/v1`, parses `ApiEnvelope<T>`, invokes `setCustomerUnauthorizedHandler` on HTTP `401` (except `/auth/login` and `/admin/auth/login`), default timeout `8000ms` (`2000ms` for session hydration).
- **Auth Context (`src/context/CustomerAuthContext.tsx`):** Stores verified `CustomerUser` strictly in React memory (`0` `localStorage`/`sessionStorage` token storage). Calls `GET /api/v1/auth/session` on mount.
- **Auth Service (`src/services/authService.ts`) & `AuthPage.tsx`:**
  - `POST /auth/login`, `POST /auth/register`, `GET /auth/session`, `POST /auth/logout`, `POST /admin/auth/login` all pass `{ credentials: 'include' }`.
  - **Gap 1:** `requestPasswordRecovery` (`POST /auth/forgot-password`, `L165-173`) and `resetPasswordWithOtp` (`POST /auth/reset-password`, `L175-184`) omit `{ credentials: 'include' }` (acceptable for public recovery, though cookies won't clear/set on reset unless added).
  - **Gap 2:** `POST /api/v1/auth/verify-contact` is listed in `AUTHENTICATION_HANDOFF.md` (`L38`) and `AuthPage.tsx:162-165` handles `verificationRequired === true`, but no frontend UI or service function exists for `/auth/verify-contact` yet.
  - **Gap 3:** `AuthPage.tsx` (`L190-200`) handles Customer-to-Admin gateway login by calling `POST /api/v1/admin/auth/login` from port `5173` (`www.videya.shop/admin-access`) and redirecting via `window.location.assign()` to Admin port `5174` (`admin.videya.shop/`).

### Admin Frontend (`apps/admin` @ `d2ca585`)
- **HTTP Client (`src/services/adminApiClient.ts`):** Defaults `credentials: 'include'` on all requests (`L57`), handles `204`, triggers `setAdminUnauthorizedHandler` on HTTP `401` (except `/admin/auth/login`), locks `isDevFixtureModeEnabled()` strictly to `import.meta.env.DEV`.
- **Auth Context (`src/context/AdminAuthContext.tsx`):** Calls `GET /api/v1/admin/auth/session` on mount (`timeoutMs: 2000`). Derives `permissions` client-side from `ROLE_PERMISSIONS[backendSession.role] ?? []` (UI display helper only; server RBAC is authoritative).
- **Auth Service (`src/services/adminAuthService.ts`) & `AdminLoginPage.tsx`:**
  - Calls `POST /admin/auth/login`, `GET /admin/auth/session`, `POST /admin/auth/logout`, `POST /admin/auth/recover`, `POST /admin/auth/reset-password`.
  - **Gap 1:** `ADMIN_API_CONTRACT_REQUIREMENTS.md` (`§1, L30`) requires `Authorization: Bearer <supabase_jwt>`, whereas `adminApiClient.ts` sends `credentials: 'include'` with no Bearer header, and `ADMIN_AUTHENTICATION_HANDOFF.md` (`§3, L62`) specifies `HttpOnly` refresh cookies.
  - **Gap 2:** `AdminLoginPage.tsx` (`L110-113`) only checks `recoveryNewPassword.length < 10` on reset, whereas `ADMIN_AUTHENTICATION_HANDOFF.md` (`L68`) requires mixed case, digit, and special character.
  - **Gap 3:** `POST /api/v1/admin/staff/invite` (`OWNER` only) is required by `ADMIN_AUTHENTICATION_HANDOFF.md` (`L18, L70-72`), but `StaffRolesPage.tsx` currently has no invite UI or service call.
  - **Gap 4:** `AdminSessionPayload` (`apps/admin/src/types/auth.ts:12-18`) does not declare `redirectPath`, while `ADMIN_AUTHENTICATION_HANDOFF.md` (`L54`) and Customer `AdminGatewayAuthResponse` (`apps/customer/src/types/auth.ts:71`) include `redirectPath?: string`.

---

## 2. Database Readiness Audit (`database` @ `0dea171`)

Read-only inspection of `origin/database` (`0dea171`) confirms:
- **Migrations (`supabase/migrations/`):** Only `.gitkeep` (`0` SQL files).
- **Schemas (`supabase/schemas/`):** Only `.gitkeep` (`0` files).
- **Seeds (`supabase/seed/`):** Only `.gitkeep` (`0` files).
- **Integrations (`integrations/`):** Only `.gitkeep` in `cashfree/`, `cloudinary/`, `notifications/`, `shiprocket/`.
- **Supabase Auth Configuration:** Not present in repo (`SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` are placeholders in root `.env.example`).
- **Required Phase 2 Entities Missing:** `customers`, `admin_staff`, `user_sessions` (revocation/fixation store), `otp_challenges`, `admin_activity_logs`, RLS policies, and `integrations/notifications` email/SMS adapters.

**Conclusion:** Phase 2 cannot be wired against real persistence until Sadar delivers the Phase 2 Supabase Auth setup, schema migrations, RLS policies, initial `OWNER` bootstrap, and notification provider connectivity on `database`.

---

## 3. Authentication Transport Comparison & Recommendation

| Criteria | Option A: `HttpOnly` Cookie Sessions *(Recommended)* | Option B: Bearer JWT in Client Memory / Storage | Option C: Hybrid (`HttpOnly` Cookies for Browsers + Optional `Bearer` Header for API/CLI Clients) |
|---|---|---|---|
| **Customer/Admin Separation** | Separate cookie names (`videya_cust_session`, `videya_admin_session`), separate `Path` (`/api/v1` vs `/api/v1/admin`), separate JWT `aud` / session namespace | Requires separate storage keys or contexts; easy to leak across tabs if stored in `localStorage` | Browser uses Option A isolation; non-browser `Bearer` remains scoped by token `aud` |
| **Cross-Subdomain (`www.videya.shop`, `admin.videya.shop`, `api.videya.shop`)** | All share eTLD+1 `videya.shop` -> same-site first-party cookies (`SameSite=Lax; Secure; Domain=.videya.shop` in prod; host-only in `localhost`) | Works cross-origin cleanly if stored, **but breaks Customer `/admin-access` -> `admin.videya.shop` redirect** without unsafe URL tokens or `localStorage` | Same as Option A for browsers |
| **Existing Frontend Compatibility** | **100% compatible** with both `apiClient.ts` and `adminApiClient.ts` (`credentials: 'include'` already set; zero `localStorage` tokens) | **Incompatible** with current FE (zero `Authorization: Bearer` header injection; breaks `AuthPage.tsx:200` gateway redirect) | **100% compatible** with FE while unblocking Postman/automated API clients if needed |
| **XSS Token Theft Resistance** | **High** (`HttpOnly` prevents JS from reading session credentials) | **Low/Medium** (if persisted in `localStorage`/`sessionStorage`); in-memory only loses session on refresh unless backed by `HttpOnly` refresh cookie anyway | **High** for browser users |
| **CSRF Risk** | Requires explicit CSRF mitigation (`SameSite=Lax` + strict `Origin`/`Referer` allowlist + `Content-Type: application/json` check) | Immune to cookie CSRF | Requires Option A CSRF defenses on cookie-authenticated endpoints |
| **Supabase Auth Compatibility** | Fastify validates credentials via Supabase Auth (`signInWithPassword` / `admin.*`), stores session/refresh linkage in server `user_sessions` table, issues signed/opaque `HttpOnly` cookie | Direct Supabase JWT in `Authorization` header | Same as Option A for browsers |

### Recommendation for Team Approval
Adopt **Option A (`HttpOnly` Dual-Cookie Sessions)** as the canonical browser transport (with optional `Authorization: Bearer` acceptance strictly deferred/disabled in production browser flows unless explicitly needed for service/CLI testing — Option C only if justified for testing tools):
- **Customer cookie:** `videya_cust_session` (`HttpOnly`, `SameSite=Lax`, `Secure` in prod, `Path=/api/v1`, e.g. `7d` sliding TTL backed by `user_sessions`).
- **Admin cookie:** `videya_admin_session` (`HttpOnly`, `SameSite=Lax`, `Secure` in prod, `Path=/api/v1/admin`, strict `4h–8h` TTL backed by `user_sessions`).
- **Cross-Subdomain Design (`www.videya.shop`, `admin.videya.shop`, `api.videya.shop`):**
  - Because `api.videya.shop` is same-site with `www.videya.shop` and `admin.videya.shop`, `SameSite=Lax` cookies work in all modern browsers without requiring `SameSite=None` third-party cookie exemptions.
  - Note: Setting `Domain` vs host-only on `api.videya.shop`: keep cookies **host-only on `api.videya.shop`** (`Domain` omitted) so neither `www.videya.shop` nor `admin.videya.shop` JavaScript can even observe cookie metadata, while the browser still attaches `api.videya.shop` cookies on `fetch(..., { credentials: 'include' })` requests to `api.videya.shop`!
- **CORS & CSRF Requirements:**
  - CORS allowlist (`CORS_ORIGINS`): exact origins `https://www.videya.shop,https://admin.videya.shop` (prod) and `http://localhost:5173,http://localhost:5174` (dev), `credentials: true`.
  - CSRF defense on all state-changing (`POST`, `PUT`, `PATCH`, `DELETE`) cookie-authenticated routes:
    1. Reject missing or non-allowlisted `Origin` (falling back to `Referer` origin check if `Origin` absent on same-origin navigations; reject if neither matches `CORS_ORIGINS`).
    2. Require `Content-Type: application/json` (preventing HTML `<form>` simple-request CSRF).
    3. `SameSite=Lax` blocks cross-site `POST` cookies in modern browsers.

---

## 4. RBAC Permission Matrix & Conflict Resolution

**Authentication vs Authorization:**
- **Authentication** verifies *who* the caller is (`videya_cust_session` -> `customers`, or `videya_admin_session` -> `admin_staff` where `active = true`).
- **Authorization** verifies *what* the verified principal may do (`role === 'customer'` on `/api/v1/customer/*`, or `ROLE_PERMISSIONS[admin_staff.role]` containing the required `AdminPermission` on `/api/v1/admin/*`). Frontend route guards (`RequireCustomerAuth`, `PermissionRequired`, `AdminLayout` nav filtering) are UX helpers only and are **never** security boundaries.

### Observed 5 Roles & 36 Permissions (`apps/admin/src/context/AdminAuthContext.tsx:19-133`)
| Domain / Capability | `OWNER` | `MANAGER` | `INVENTORY_STAFF` | `ORDER_STAFF` | `CONTENT_STAFF` |
|---|---|---|---|---|---|
| **Dashboard (`dashboard:view`)** | Yes | Yes | Yes | Yes | Yes |
| **Products (`products:read` / `products:write`)** | R / W | R / W | R / — | — / — | R / W |
| **Cost Pricing (`products:cost_read`)** | **Yes** | No | **No** *(conflict)* | No | No |
| **Inventory (`inventory:read` / `inventory:write`)** | R / W | R / W | R / W | — / — | — / — |
| **Pre-Orders (`preorders:read` / `preorders:write`)** | R / W | R / W | R / — | R / — | R / — |
| **Collections & Drops (`collections:read` / `collections:write`)** | R / W | R / W | — / — | — / — | R / W |
| **Homepage (`homepage:read` / `homepage:write`)** | R / W | R / W | — / — | — / — | R / W |
| **Orders (`orders:read` / `orders:write`)** | R / W | R / W | — / — | R / W | — / — |
| **Shipping (`shipping:read` / `shipping:write`)** | R / W | R / W | — / — | R / W | — / — |
| **Returns (`returns:read` / `returns:write`)** | R / W | R / W | — / — | R / W | — / — |
| **Customers (`customers:read`)** | Yes | Yes | No | Yes | No |
| **Discounts (`discounts:read` / `discounts:write`)** | R / W | R / W | — / — | — / — | — / — |
| **Reviews (`reviews:read/moderate/respond/analytics`)** | All | All | None | R / Analytics | All |
| **Reviews PII & Perms (`reviews:customer_pii`, `reviews:permissions_manage`)** | **Yes** | No | No | No | No |
| **Analytics (`analytics:read`)** | Yes | Yes | No | No | No |
| **Financial Details / Profit (`analytics:financial_details`)** | **Yes** | No | No | No | No |
| **Finance (`finance:read` / `finance:export`)** | R / Export | R / Export | R / — | R / — | — / — |
| **Staff (`staff:read` / `staff:write`)** | **R / W** | — / — | — / — | — / — | — / — |
| **Audit Logs (`logs:read`)** | Yes | Yes | Yes | No | No |
| **Settings (`settings:read` / `settings:write`)** | **R / W** | — / — | — / — | — / — | — / — |

### Conflicting Permission Expectations Requiring Signoff
1. **Dashboard Endpoint (`GET /api/v1/admin/dashboard/summary`):** `ADMIN_API_CONTRACT_REQUIREMENTS.md` (`§2.A, L38`) lists `OWNER / MANAGER / dashboard:view`, whereas `AdminAuthContext.tsx` grants `dashboard:view` to **all 5 roles** and `DashboardPage.tsx` (`L33-42`) renders role-scoped widgets. **Proposal:** Allow all 5 roles with `dashboard:view` and filter/omit restricted KPI slices (`analytics`, `orders`, `customers`, `financial_details`) server-side based on caller permissions.
2. **Finance Overview (`GET /api/v1/admin/finance/overview`):** `sellingGstService.ts` (`L273-283`) requires `200 OK` on `/overview` for all 4 roles holding `finance:read` (`OWNER`, `MANAGER`, `ORDER_STAFF`, `INVENTORY_STAFF`), whereas `PHASE_4_SELLING_GST_BACKEND_HANDOFF.md` (`§4.2, L71-72`) restricts `ORDER_STAFF` to `/finance/orders` and `INVENTORY_STAFF` to `/finance/products`. **Proposal:** Allow `finance:read` roles on `/overview`, `/sales-trends`, `/gst-summary` with `totalExpensesInr: null` and `estimatedProfitInr: null` stripped unless `analytics:financial_details`, OR update `sellingGstService.ts` if `ORDER_STAFF`/`INVENTORY_STAFF` should get `403`.
3. **Inventory Cost (`products:cost_read`):** `ADMIN_API_CONTRACT_REQUIREMENTS.md` (`§2.B, L44`) and `AdminAuthContext.tsx` restrict `costPriceInr` strictly to `OWNER`, whereas `PHASE_4_SELLING_GST_BACKEND_HANDOFF.md` (`L72`) mentions inventory cost context for `INVENTORY_STAFF`. **Proposal:** Keep `products:cost_read` strictly `OWNER`-only across all endpoints.

---

## 5. Team Ownership Dependencies & Implementation Gate

### Sadar Dependencies (`database` branch — `supabase/*`, `integrations/*`)
1. Sync `database` with `main` (`0801429`) and configure Supabase Auth (email/password + Admin Service Role API).
2. Create SQL migrations + RLS policies + indexes for: `customers`, `admin_staff`, `user_sessions`, `otp_challenges`, `admin_activity_logs` (append-only).
3. Seed initial bootstrap `OWNER` staff account securely out-of-band (never hardcoded in source).
4. Implement `integrations/notifications/` email (SMTP/Resend/SendGrid) and SMS OTP provider adapters + update root `.env.example`.

### Vishal Dependencies (`feature/fe-stylish-3d-winterwear` / `frontend` — `apps/*`)
1. Confirm `HttpOnly` cookie transport (zero frontend changes needed for login/session/logout).
2. Fix `AdminLoginPage.tsx:110-113` password reset validation to enforce 4-class complexity (`>=10` chars, upper, lower, digit, symbol).
3. Add `POST /api/v1/auth/verify-contact` UI/service when contract is finalized, and `POST /api/v1/admin/staff/invite` UI in `StaffRolesPage.tsx`.
4. Confirm whether `AdminSessionPayload` should also accept `redirectPath?: string` (matching Customer `AdminGatewayAuthResponse`).

### Dev Responsibilities (`backend` branch — `backend/*`)
1. Implement Supabase server client (`service_role` in `backend/src/config/supabase.ts`), cookie signing/session store (`@fastify/cookie`), CSRF `Origin` guard, and `auth` / `admin-auth` / `rbac` modules once Sadar & team approve contracts.
2. Implement full Vitest + `fastify.inject()` integration tests (auth isolation, `401`/`403`/`423`/`429`, OTP hash/expiry/attempts, audit log emission).

### Unresolved Decisions Requiring Explicit Approval Before Phase 2 Coding
1. Approve **Option A (`HttpOnly` dual-cookie sessions)** vs Option B/C, plus cookie TTLs (`7d` Customer / `4–8h` Admin) and `SameSite=Lax` + `Origin` CSRF checks.
2. Confirm whether `POST /api/v1/auth/register` activates sessions immediately (`verificationRequired: false`) or blocks login until `/auth/verify-contact` completes.
3. Confirm lockout thresholds (e.g., Admin: 5 failures / 15 min -> temporary lock or Owner unlock; Customer: progressive rate-limit + temporary lock).
4. Resolve the 3 RBAC permission scope conflicts in §4 above (`dashboard:view`, `finance:read` on `/overview`, `INVENTORY_STAFF` cost access).
5. Confirm Sadar's Email & SMS OTP providers for `integrations/notifications/`.

---

## 6. Recommended Implementation Sequence & Testing Strategy

1. **Gate 0 (Approval + Database Ready):** Team signs off §5 decisions; Sadar merges Phase 2 Supabase migrations (`customers`, `admin_staff`, `user_sessions`, `otp_challenges`, `admin_activity_logs`) + `integrations/notifications` to `database` (and provides sandbox Supabase credentials).
2. **Step 2A — Core Auth Infrastructure (`backend`):** Add `@fastify/cookie` + `@supabase/supabase-js`, CSRF `Origin` middleware, session cookie helpers, `requireCustomerAuth`, `requireAdminAuth`, `requirePermission`.
3. **Step 2B — Customer Auth Endpoints:** Implement `/auth/{register,login,session,logout,forgot-password,reset-password}` (+ `/verify-contact` if approved) using Supabase Auth + `customers` + `otp_challenges` + `user_sessions`.
4. **Step 2C — Admin Auth & Staff Invite Endpoints:** Implement `/admin/auth/{login,session,logout,recover,reset-password}` + `OWNER`-only `/admin/staff/invite`, enforcing `admin_staff.active = true` and immutable `admin_activity_logs`.
5. **Step 2D — Verification Suite:** Unit tests (email/E.164 mobile normalization, password complexity, OTP hashing/attempts, RBAC permission matrix) + `fastify.inject()` tests (cross-portal cookie rejection `Customer -> Admin = 401/403`, `403 FORBIDDEN_ROLE` for all 5 roles, CSRF origin rejection, rate-limit `429`, lockout `423`, session revocation on logout & password reset, OpenAPI schema verification).
