# VIDEYA — Phase 2: Authentication, Sessions & RBAC Contracts (Draft for Approval)

**Target Prefix:** `/api/v1`  
**Envelope Standard:**
- Success: `{ "success": true, "data": T, "error": null, "meta"?: { ... } }`
- Error: `{ "success": false, "data": null, "error": { "code": string, "message": string, "details": object | array | null } }`

**Status:** **IMPLEMENTED IN BACKEND (PENDING DB MIGRATIONS & NOTIFICATION ADAPTER WIRING)** *(See [PHASE_2_IMPLEMENTATION.md](./PHASE_2_IMPLEMENTATION.md))*

---

## 1. Proposed Session & Cookie Architecture

| Property | Customer Session (`videya_cust_session`) | Admin Session (`videya_admin_session`) |
|---|---|---|
| **Cookie Name** | `videya_cust_session` | `videya_admin_session` |
| **Path Scope** | `/api/v1` | `/api/v1/admin` *(never sent to storefront routes)* |
| **Flags** | `HttpOnly`, `SameSite=Lax`, `Secure` (when `NODE_ENV=production`) | `HttpOnly`, `SameSite=Lax`, `Secure` (when `NODE_ENV=production`) |
| **Domain** | Host-only (`api.videya.shop` in prod, `localhost` in dev) | Host-only (`api.videya.shop` in prod, `localhost` in dev) |
| **TTL & Refresh** | `7d` sliding (or `15m` token + `7d` rotating `user_sessions` row) | `4h–8h` strict (shorter admin window; no auto-extend beyond max age) |
| **Token Audience** | `aud: 'customer'`, linked to `customers.id` & `user_sessions.id` | `aud: 'admin'`, linked to `admin_staff.id` & `user_sessions.id` |
| **Fixation Defense** | Always issue a fresh `user_sessions` ID & rotate cookie on login | Always issue a fresh `user_sessions` ID & rotate cookie on login |
| **CSRF Defense** | `SameSite=Lax` + strict `Origin`/`Referer` allowlist check + `Content-Type: application/json` on mutations | `SameSite=Lax` + strict `Origin`/`Referer` allowlist check + `Content-Type: application/json` on mutations |

---

## 2. Customer Authentication Contracts (Preserving `apps/customer/src/types/auth.ts`)

### 2.1 `POST /api/v1/auth/register`
- **Auth:** Public (`anon`, strict IP rate limit).
- **Request Body:**
  ```json
  {
    "fullName": "Aarav Sharma",
    "email": "aarav@example.com",
    "mobile": "+919876543210",
    "password": "<plaintext over TLS>",
    "acceptedTerms": true
  }
  ```
- **Server Rules:** Trim `fullName` (`2..100` chars); normalize `email` lowercase; normalize `mobile` to E.164 (`+91XXXXXXXXXX`); validate password (`>=8` chars, upper, lower, digit, special); require `acceptedTerms === true`; create user via Supabase Auth (`service_role` admin API); insert `customers` row with hardcoded `role = 'customer'`.
- **Success (`201 Created`):**
  ```json
  {
    "success": true,
    "data": {
      "user": {
        "id": "cust_uuid",
        "fullName": "Aarav Sharma",
        "email": "aarav@example.com",
        "mobile": "+919876543210",
        "emailVerified": false,
        "mobileVerified": false,
        "role": "customer"
      },
      "verificationRequired": true,
      "expiresAt": "2026-12-12T00:00:00.000Z"
    },
    "error": null
  }
  ```
- **Errors:** `400 VALIDATION_ERROR`, `409 EMAIL_OR_MOBILE_EXISTS` (or generic depending on enumeration policy), `429 RATE_LIMITED`.

### 2.2 `POST /api/v1/auth/login`
- **Auth:** Public (IP + identifier rate limit + temporary lockout).
- **Request Body:** `{ "identifier": "<email or mobile>", "password": "<secret>" }`
- **Server Rules:** Resolve email (via `customers` lookup if mobile); authenticate via Supabase Auth `signInWithPassword`; issue fresh `user_sessions` row + `Set-Cookie: videya_cust_session`. Never leak whether email/mobile exists (`401 INVALID_CREDENTIALS`).
- **Success (`200 OK`):** `{ "user": CustomerUser, "expiresAt": "ISO-8601" }`
- **Errors:** `400 VALIDATION_ERROR`, `401 INVALID_CREDENTIALS`, `423 ACCOUNT_LOCKED`, `429 RATE_LIMITED`.

### 2.3 `GET /api/v1/auth/session`
- **Auth:** `videya_cust_session` cookie required.
- **Success (`200 OK`):** `{ "user": CustomerUser, "expiresAt": "ISO-8601" }`
- **Errors:** `401 UNAUTHORIZED` (triggers FE `setCustomerUnauthorizedHandler`).

### 2.4 `POST /api/v1/auth/logout`
- **Auth:** `videya_cust_session` (clears cookie even if session already expired).
- **Request Body:** `{}`
- **Success (`200 OK`):** `{ "success": true, "data": null, "error": null }` + clears `videya_cust_session`.

### 2.5 `POST /api/v1/auth/forgot-password`
- **Auth:** Public (strict rate limit).
- **Request Body:** `{ "identifier": "<email or mobile>" }`
- **Server Rules:** Look up active customer silently; generate CSPRNG OTP (`6` digits / token), store SHA-256/HMAC hash in `otp_challenges` (`expires_at <= 15 min`, `max_attempts = 5`), dispatch via `integrations/notifications`. Never log plaintext OTP.
- **Success (`200 OK` — Always generic):**
  `{ "message": "If an account matches this contact, recovery instructions have been dispatched.", "channelHint": "Registered Email / SMS" }`

### 2.6 `POST /api/v1/auth/reset-password`
- **Auth:** Public.
- **Request Body:** `{ "identifier": "...", "verificationCode": "...", "newPassword": "..." }`
- **Server Rules:** Verify hashed challenge in `otp_challenges` (constant-time comparison, check `expires_at` & `attempts < 5`); validate new password policy; update password via Supabase Auth (`admin.updateUserById`); mark challenge used; **revoke all active `user_sessions` for customer**.
- **Success (`200 OK`):** `{ "message": "Password updated cleanly. Please sign in with your new credentials." }`
- **Errors:** `400 VALIDATION_ERROR`, `422 INVALID_OR_EXPIRED_OTP`, `429 RATE_LIMITED`.

### 2.7 `POST /api/v1/auth/verify-contact` *(Proposed — Needs FE Wiring)*
- **Auth:** Public / Customer.
- **Request Body:** `{ "identifier": "<email or mobile>", "verificationCode": "123456" }`
- **Success (`200 OK`):** `{ "verified": true, "emailVerified": boolean, "mobileVerified": boolean, "message": "..." }`

---

## 3. Admin Authentication & Staff Invite Contracts (Preserving `apps/admin/src/types/auth.ts` & Customer Gateway)

*Public Admin self-registration is strictly prohibited.*

### 3.1 `POST /api/v1/admin/auth/login`
- **Callers:** `apps/admin` (`AdminLoginPage`) AND `apps/customer` (`/admin-access` gateway).
- **Request Body:** `{ "identifier": "<adminId or email>", "password": "<secret>" }`
- **Server Rules:**
  - Strict rate limit (`<= 5` failures / `15 min` -> `429 RATE_LIMITED` / `423 ACCOUNT_LOCKED`).
  - Resolve `admin_staff` by `email` or `id`; require `active === true` and `role` in allowed 5 roles.
  - Verify password via Supabase Auth `signInWithPassword` (never trust client role).
  - Issue fresh `user_sessions` (`aud: 'admin'`) + `Set-Cookie: videya_admin_session` (`Path=/api/v1/admin`).
  - Append immutable `LOGIN_SUCCESS` / `LOGIN_FAILED` row to `admin_activity_logs` (with hashed IP/UA, never passwords).
- **Success (`200 OK` — compatible with both `AdminSessionPayload` and `AdminGatewayAuthResponse`):**
  ```json
  {
    "success": true,
    "data": {
      "adminId": "adm-owner-01",
      "name": "Aarav Mehta",
      "email": "owner@videya.in",
      "role": "OWNER",
      "redirectPath": "/",
      "expiresAt": "2026-12-05T19:00:00.000Z"
    },
    "error": null
  }
  ```
- **Errors:** `400/422 VALIDATION_ERROR`, `401 INVALID_CREDENTIALS`, `403 FORBIDDEN_ROLE` (if inactive/non-staff), `423 ACCOUNT_LOCKED`, `429 RATE_LIMITED`.

### 3.2 `GET /api/v1/admin/auth/session`
- **Auth:** `videya_admin_session` cookie required (`videya_cust_session` MUST be rejected with `401`/`403`).
- **Server Rules:** Verify `user_sessions` active + re-query `admin_staff` (`active === true`) so deactivated staff lose access immediately.
- **Success (`200 OK`):** `{ "adminId", "name", "email", "role", "expiresAt" }`

### 3.3 `POST /api/v1/admin/auth/logout`
- **Auth:** `videya_admin_session`.
- **Server Rules:** Revoke admin session in `user_sessions`, append `LOGOUT` to `admin_activity_logs`, clear `videya_admin_session`.
- **Success (`200 OK`):** `{ "success": true, "data": null, "error": null }`

### 3.4 `POST /api/v1/admin/auth/recover` & `POST /api/v1/admin/auth/reset-password`
- `POST /admin/auth/recover`: Body `{ "identifier": "..." }` -> verifies active `admin_staff` silently, writes hashed challenge (`purpose = 'admin_recovery'`), dispatches to staff contact + Owner alert channel, logs `ADMIN_RECOVERY_REQUESTED` in `admin_activity_logs`, returns generic `200 OK` `{ "message": "..." }`.
- `POST /admin/auth/reset-password`: Body `{ "identifier", "recoveryToken", "newPassword" }` -> verifies hashed token (`expires_at <= 15m`, `attempts < 5`), enforces 10-char 4-class password policy, updates Supabase Auth password, revokes all admin sessions for that staff member, logs `PASSWORD_RESET` in `admin_activity_logs`.

### 3.5 `POST /api/v1/admin/staff/invite` (`OWNER` Only)
- **Auth:** Verified `videya_admin_session` + `role === 'OWNER'` + `staff:write` permission.
- **Request Body:** `{ "name": "string", "email": "string", "role": "MANAGER | INVENTORY_STAFF | ORDER_STAFF | CONTENT_STAFF" }` (disallow creating duplicate `OWNER` without explicit policy or allow explicit `OWNER`).
- **Server Rules:** Create pending `auth.users` account via Supabase Admin API (never send plaintext permanent passwords via email); insert `admin_staff` (`active: false` / onboarding state until invite accepted); log `STAFF_INVITED` in `admin_activity_logs`.
- **Success (`201 Created`):** `{ "staffId": "string", "email": "string", "role": "...", "inviteSent": true }`

---

## 4. Required Database Tables & RLS Summary (Assigned to Sadar on `database`)

1. **`customers`**: `id (UUID PK)`, `auth_user_id (UUID UNIQUE NOT NULL REFERENCES auth.users(id))`, `full_name`, `email (CITEXT/LOWER UNIQUE)`, `mobile (UNIQUE)`, `avatar_url`, `email_verified (BOOLEAN DEFAULT false)`, `mobile_verified (BOOLEAN DEFAULT false)`, `accepted_terms_at (TIMESTAMPTZ NOT NULL)`, `failed_login_attempts`, `locked_until`, `created_at`, `updated_at`.
   - **RLS:** Customer `SELECT`/`UPDATE` limited to `auth_user_id = auth.uid()` (excluding security columns like `failed_login_attempts`, `locked_until` via view/column privileges).
2. **`admin_staff`**: `id (TEXT/UUID PK)`, `auth_user_id (UUID UNIQUE NOT NULL REFERENCES auth.users(id))`, `name`, `email (UNIQUE)`, `role (ENUM/CHECK: OWNER|MANAGER|INVENTORY_STAFF|ORDER_STAFF|CONTENT_STAFF)`, `active (BOOLEAN DEFAULT true)`, `mfa_enabled (BOOLEAN DEFAULT false)`, `failed_login_attempts`, `locked_until`, `last_active_at`, `created_at`, `updated_at`.
   - **RLS:** Deny ALL `anon` and customer JWTs; reads/writes via `service_role` or `OWNER` policy only.
3. **`user_sessions`**: `id (UUID PK)`, `principal_type ('customer' | 'admin')`, `principal_id (UUID/TEXT)`, `auth_user_id (UUID REFERENCES auth.users(id) ON DELETE CASCADE)`, `token_hash (TEXT UNIQUE NOT NULL)`, `ip_hash`, `user_agent_hash`, `expires_at (TIMESTAMPTZ NOT NULL)`, `revoked_at (TIMESTAMPTZ)`, `created_at`.
   - **RLS:** Strictly server/`service_role` only (deny `anon` and client JWTs).
4. **`otp_challenges`**: `id (UUID PK)`, `purpose ('customer_recovery'|'contact_verify'|'admin_recovery'|'staff_invite')`, `identifier_hash`, `principal_id`, `code_hash (TEXT NOT NULL)`, `attempts (SMALLINT DEFAULT 0)`, `max_attempts (SMALLINT DEFAULT 5)`, `expires_at (TIMESTAMPTZ NOT NULL)`, `consumed_at (TIMESTAMPTZ)`, `created_at`.
   - **RLS:** Strictly server/`service_role` only.
5. **`admin_activity_logs`**: `id (UUID PK)`, `admin_id`, `admin_name`, `admin_role`, `action`, `resource_type`, `resource_label`, `before_value`, `after_value`, `metadata_json (JSONB)`, `created_at (TIMESTAMPTZ DEFAULT now())`.
   - **RLS & Constraints:** Trigger/privilege revoking `UPDATE` and `DELETE`; deny `anon` & customers; read restricted to `logs:read`.
