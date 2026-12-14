# VIDEYA — ADMIN AUTHENTICATION & ACCESS SECURITY HANDOFF

**Target Owner:** Backend (`backend/*`, `services/python/*`) & Database/Auth (`supabase/*`)  
**Client App:** `apps/admin` (`src/services/adminAuthService.ts`, `src/context/AdminAuthContext.tsx`, `src/pages/AdminLoginPage.tsx`) + Customer Gateway entry (`apps/customer/src/pages/AuthPage.tsx`)  
**Envelope Standard:** `{ "success": boolean, "data": T | null, "error": { "code": string, "message": string } | null }`

---

## 1. Endpoint Verification Status

| Endpoint | Status | Purpose |
|---|---|---|
| `POST /api/v1/admin/auth/login` | **PROPOSED / MISSING** | Staff login verification & Admin JWT/cookie issuance |
| `GET /api/v1/admin/auth/session` | **PROPOSED / MISSING** | Verify active Admin session + authoritative role |
| `POST /api/v1/admin/auth/logout` | **PROPOSED / MISSING** | Revoke Admin session & audit logout |
| `POST /api/v1/admin/auth/recover` | **PROPOSED / MISSING** | Owner-controlled staff credential recovery request |
| `POST /api/v1/admin/auth/reset-password` | **PROPOSED / MISSING** | Verify Owner-approved token/OTP & rotate password |
| `POST /api/v1/admin/staff/invite` | **PROPOSED / MISSING** | `OWNER`-only pre-provisioned staff account creation/invite |

---

## 2. Core Admin Security Architecture Rules

1. **No Public Admin Registration:**
   - There MUST NEVER be a public `POST /api/v1/admin/auth/register` endpoint.
   - All Admin accounts (`OWNER`, `MANAGER`, `INVENTORY_STAFF`, `ORDER_STAFF`, `CONTENT_STAFF`) are created/invited exclusively by a verified `OWNER` via authenticated `POST /api/v1/admin/staff/invite`.
2. **Backend-Verified Role Enforcement:**
   - Selecting Admin mode on the Customer portal or switching roles in dev fixture mode NEVER confers privileges.
   - Backend middleware MUST extract `admin_id` from a verified server-side JWT/session cookie, query `admin_staff` in Supabase (`active = true`), and verify required permissions on EVERY `/api/v1/admin/*` call.
3. **Zero Hardcoded Passwords or Production Bypass:**
   - Initial `OWNER` seed/bootstrap must occur strictly via secure Supabase Admin provisioning or out-of-band CLI setup—never embedded in frontend source code.
   - In production builds (`!import.meta.env.DEV`), `apps/admin` strictly initializes unauthenticated and redirects to `/login`.

---

## 3. Endpoint Contracts

### `POST /api/v1/admin/auth/login`
- **Request:** `{ "identifier": "<adminId or email>", "password": "<secret>" }`
- **Validations & Security Controls:**
  - Strict rate limiting (`<= 5` failures per 15 min window -> `429 RATE_LIMITED`).
  - Temporary account lockout (`423 ACCOUNT_LOCKED`) after threshold exceeded; requires Owner unlock or cooldown + alerts audit log.
  - Check `admin_staff.active === true` AND verify password hash (`Argon2id` / `bcrypt`) AND role membership.
  - Append immutable security event to `admin_activity_logs` (`LOGIN_SUCCESS` / `LOGIN_FAILED` with IP/User-Agent hash, never logging passwords or OTPs).
- **Success Response (`200 OK`):**
  ```json
  {
    "success": true,
    "data": {
      "adminId": "adm-owner-01",
      "name": "Aarav Mehta",
      "email": "owner@videya-internal.example",
      "role": "OWNER",
      "redirectPath": "/",
      "expiresAt": "2026-12-04T14:30:00Z"
    },
    "error": null
  }
  ```

### `GET /api/v1/admin/auth/session` & `POST /api/v1/admin/auth/logout`
- Enforce shorter admin session lifetime (recommended: 4–8 hours sliding or 15m short-lived access token + HttpOnly secure refresh cookie) compared to storefront customers.
- `logout` revokes active token/refresh session and writes `LOGOUT` into `admin_activity_logs`.

### `POST /api/v1/admin/auth/recover` & `POST /api/v1/admin/auth/reset-password`
- **Owner-Controlled Recovery:**
  - `recover` takes `{ "identifier": "..." }`, validates active staff status without disclosing non-existent IDs, creates a short-lived signed recovery challenge, and notifies both registered staff contact AND Store `OWNER` alert channel where configured.
  - `reset-password` requires `{ "identifier", "recoveryToken", "newPassword" }` where admin password policy mandates >= 10 chars with upper, lower, digit, and special character. Revokes all active admin sessions upon completion and logs `PASSWORD_RESET`.

### `POST /api/v1/admin/staff/invite` (`OWNER` Only)
- Requires verified `OWNER` session + `staff:write`.
- Creates inactive or pending-activation row in `admin_staff`, issues single-use time-limited onboarding invite token, never sends plaintext permanent passwords over email.
