# VIDEYA — Phase 2: Authentication, Sessions & RBAC Implementation Report

**Branch:** `backend`  
**Frontend Contract Baseline:** `feature/fe-stylish-3d-winterwear` @ `d2ca5854957330d521a215881f1e01f3661ff418`  
**Database Branch Status:** `origin/database` @ `0dea171c48b35565e06dffb3e04e736ffd0484aa` *(scaffolds only; PostgreSQL migrations/RLS/notifications remain owned by Sadar)*

---

## 1. Architecture & Implemented Components

| Component | Source File | Responsibility |
|---|---|---|
| Environment Validation | `src/config/env.ts` | Validates Supabase settings, 32+ char `AUTH_COOKIE_SECRET` / `OTP_HASH_SECRET` (fail-closed if omitted in `production`), session/OTP TTLs, lockout settings, and `AUTH_COOKIE_SECURE` |
| Supabase Client Factory | `src/config/supabase.ts` | Creates stateless `adminClient` (`service_role`) and `authClient` (`anon`) without mutating privileged session headers |
| Operational Error Extensions | `src/utils/errors.ts` | Adds `UnprocessableEntityError` (`422`), `LockedError` (`423`), and `ServiceUnavailableError` (`503`) preserving `ApiEnvelope` formatting |
| Auth Types & Crypto | `src/modules/auth/types.ts`, `src/modules/auth/crypto.ts` | CSPRNG opaque tokens, 6-digit OTPs, HMAC-SHA256 keyed hashing, constant-time `timingSafeEqual` verification |
| Validators & Normalization | `src/modules/auth/validators.ts` | Zod body/params schemas, lowercase email normalization, E.164 `+91` mobile normalization, Customer (`>=8` 4-class) & Admin (`>=10` 4-class) password complexity rules |
| Repository & Provider Ports | `src/modules/auth/ports.ts`, `src/modules/auth/supabaseRepositories.ts` | Clean ports (`IdentityProviderPort`, `CustomerRepositoryPort`, `AdminStaffRepositoryPort`, `SessionRepositoryPort`, `OtpChallengeRepositoryPort`, `AdminAuditLogRepositoryPort`, `NotificationDispatcherPort`) + `@supabase/supabase-js` adapters & fail-closed `503` unconfigured guards |
| Cookie & CSRF Layer | `src/modules/auth/cookies.ts`, `src/middleware/csrf.ts` | Dual `HttpOnly; SameSite=Lax` cookies (`videya_cust_session` `Path=/api/v1`, `videya_admin_session` `Path=/api/v1/admin`) + `Origin`/`Referer` allowlist & JSON Content-Type CSRF guard |
| Session & OTP Lifecycle | `src/modules/auth/sessionService.ts` | Session rotation/minting, temporary lockout checks, keyed OTP creation & 5-attempt cap verification |
| RBAC Matrix & Guards | `src/modules/rbac/permissions.ts`, `src/middleware/auth.ts` | Canonical 5 roles & 36 `AdminPermission`s (`OWNER` 36, `MANAGER` 28, `INVENTORY_STAFF` 7, `ORDER_STAFF` 12, `CONTENT_STAFF` 12), isolated `requireCustomerAuth`, `requireAdminAuth`, `requireAdminRole`, `requireAdminPermission`, `requireAnyAdminPermission` |
| Customer Auth Module | `src/modules/customer-auth/service.ts`, `src/modules/customer-auth/routes.ts` | `/auth/register`, `/auth/login`, `/auth/session`, `/auth/logout`, `/auth/forgot-password`, `/auth/reset-password`, `/auth/verify-contact` |
| Admin Auth & RBAC Module | `src/modules/admin-auth/service.ts`, `src/modules/admin-auth/routes.ts` | `/admin/auth/login`, `/admin/auth/session`, `/admin/auth/logout`, `/admin/auth/recover`, `/admin/auth/reset-password`, `OWNER`-only `/admin/staff/invite`, `/admin/staff`, `/admin/staff/:staffId/status`, `/admin/logs` |

---

## 2. Security Controls Enforced

1. **Supabase Auth as Sole Credential Authority:** No application-level password hashes are stored or compared; all password registration, sign-in verification, and password resets delegate strictly to Supabase Auth (`authClient.auth.signInWithPassword` and `adminClient.auth.admin.*`).
2. **Strict Customer / Admin Cookie & Session Isolation:**
   - Customer routes read **only** `videya_cust_session` and validate `principal_type = 'customer'`.
   - Admin routes read **only** `videya_admin_session` (`Path=/api/v1/admin`) and validate `principal_type = 'admin'` plus live `admin_staff.active = true`.
   - Forging or sending a customer token inside `videya_admin_session` (or vice versa) fails with `401`.
3. **Server-Side Authorization Only:** Client payloads never determine roles or permissions; `requireAdminAuth` resolves `staff.role` and `ROLE_PERMISSIONS[staff.role]` strictly from persistent `admin_staff`. Public Admin self-registration (`/admin/auth/register`) does not exist.
4. **Registration Verification Alignment:** `POST /api/v1/auth/register` returns `verificationRequired: true` without minting an unverified session cookie (matching `CustomerAuthContext.tsx` and `AuthPage.tsx`). Note: whether `POST /api/v1/auth/login` should also block unverified email/mobile logins before `/auth/verify-contact` completes remains an explicit Gate 0 policy toggle until Vishal wires `/auth/verify-contact` UI and Sadar wires `integrations/notifications`.
5. **OTP Challenge & Lockout Hardening:** Issuing or consuming an OTP immediately invalidates all prior unconsumed challenges for that `(purpose, identifierHash)`, preventing old-OTP replay or brute-force attempt resets. Expired temporary lockouts reset failed-attempt counters back to `1` on subsequent failure.
6. **Session Revocation & Cookie Cleanup:**
   - `POST /auth/logout` and `POST /admin/auth/logout` revoke active DB sessions when configured and always clear cookies with exact matching `Path`/`HttpOnly`/`SameSite=Lax`/`Secure` attributes.
   - `POST /auth/reset-password` and `POST /admin/auth/reset-password` revoke **all** active sessions for the principal.
   - `PATCH /admin/staff/:staffId/status` (`{ active: false }`) immediately revokes all active sessions for that staff member and prevents subsequent access.
7. **Pino Secret & Code Redaction:** `src/app.ts` redacts `password`, `newPassword`, `passwordHash`, `verificationCode`, `recoveryToken`, `inviteToken`, `otpCode`, `cookieSecret`, `otpHashSecret`, `authorization`, `cookie`, and `set-cookie`.
8. **Fail-Closed Unconfigured Behavior:** No mock login or static production secret fallbacks exist in `src/`. Missing Supabase credentials, missing notification adapters (`forgot-password`, `recover`, `staff/invite`), or missing production secrets return `503` (`AUTH_SERVICE_UNCONFIGURED` / `NOTIFICATIONS_NOT_CONFIGURED`). Automated HTTP tests use explicit test-only in-memory dependency doubles (`tests/helpers/inMemoryAuthDeps.ts`); live Supabase Auth/PostgreSQL execution remains untested until Sadar's database deliverables are available.

---

## 3. Remaining External Dependencies (Sadar & Vishal)

### Sadar (`database` branch — `supabase/`, `integrations/`)
1. Deliver PostgreSQL migrations, indexes, and RLS policies for `customers`, `admin_staff`, `user_sessions`, `otp_challenges`, and append-only `admin_activity_logs`.
2. Configure Supabase Auth project settings and provide initial `OWNER` bootstrap record in `admin_staff`.
3. Implement `integrations/notifications/` email & SMS OTP delivery adapters and wire concrete `NotificationDispatcherPort` into `backend` composition once merged.
4. Provide live staging/local Supabase env credentials matching `backend/.env.example`.

### Vishal (`feature/fe-stylish-3d-winterwear` — `apps/*`)
1. Confirm dual `HttpOnly` cookie sessions (`credentials: 'include'` already active on both apps) and retire conflicting `Bearer` wording in `ADMIN_API_CONTRACT_REQUIREMENTS.md` §1.
2. Wire Customer UI for `POST /api/v1/auth/verify-contact` and Admin Owner UI for `POST /api/v1/admin/staff/invite` & staff status management (`StaffRolesPage.tsx` currently uses preview store `updateStaffRole`; align whether combined `PATCH /admin/staff/:staffId` role+status mutation is also desired in Phase 3+ Admin CRUD).
3. Align `AdminLoginPage.tsx` recovery reset validation (`>=10` chars + mixed case + digit + symbol) with backend enforcement.
