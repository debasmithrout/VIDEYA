# VIDEYA — CUSTOMER AUTHENTICATION BACKEND HANDOFF

**Target Owner:** Backend (`backend/*`, `services/python/*`) & Database/Auth (`supabase/*`)  
**Client App:** `apps/customer` (`src/services/authService.ts`, `src/context/CustomerAuthContext.tsx`, `src/pages/AuthPage.tsx`)  
**Standard Envelope (`docs/API_CONTRACTS.md`):**
```json
{
  "success": true,
  "data": {},
  "error": null
}
```
Error format:
```json
{
  "success": false,
  "data": null,
  "error": {
    "code": "VALIDATION_ERROR | INVALID_CREDENTIALS | ACCOUNT_LOCKED | RATE_LIMITED | EMAIL_OR_MOBILE_EXISTS | UNAUTHORIZED",
    "message": "Safe human-readable error message",
    "details": {}
  }
}
```

---

## 1. Endpoint Verification Status

| Endpoint | Implementation Status | Notes |
|---|---|---|
| `POST /api/v1/auth/register` | **PROPOSED / MISSING** | Customer self-registration |
| `POST /api/v1/auth/login` | **PROPOSED / MISSING** | Email or mobile + password verification |
| `GET /api/v1/auth/session` | **PROPOSED / MISSING** | Cookie/JWT session lookup for active client |
| `POST /api/v1/auth/logout` | **PROPOSED / MISSING** | Revoke session / clear HttpOnly cookie |
| `POST /api/v1/auth/forgot-password` | **PROPOSED / MISSING** | Issue verification OTP/link |
| `POST /api/v1/auth/reset-password` | **PROPOSED / MISSING** | Verify OTP/token + update password hash |
| `POST /api/v1/auth/verify-contact` | **PROPOSED / MISSING** | Verify email link or mobile OTP |

*Note: Zero backend authentication routes are currently deployed in `backend/`. Frontend shows honest API-unavailable error states rather than fabricating logins.*

---

## 2. Customer Authentication Requirements

### 2.1 Self-Registration (`POST /api/v1/auth/register`)
- **Auth Required:** Public (`anon`, strict IP/device rate limit).
- **Request Body:**
  ```json
  {
    "fullName": "Aarav Sharma",
    "email": "aarav@example.com",
    "mobile": "+919876543210",
    "password": "<plaintext over TLS only>",
    "acceptedTerms": true
  }
  ```
- **Server-Side Validation Rules:**
  - `fullName`: trimmed 2–100 chars.
  - `email`: normalized lowercase, valid RFC format, unique across `customers`.
  - `mobile`: E.164 / `+91` 10-digit normalized, unique across `customers`.
  - `password`: server MUST independently validate >= 8 chars, >= 1 uppercase, >= 1 lowercase, >= 1 digit, >= 1 special character (frontend `PasswordStrengthMeter` is advisory UI only). Hash using Argon2id or bcrypt (cost >= 12) or delegate to Supabase Auth.
  - `acceptedTerms`: strictly `true`, record timestamp + IP audit proof.
  - **Role Enforcement:** Hardcode role as `'customer'`. Ignore/reject any client-supplied role fields.
- **Response (`201 Created`):**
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
      "verificationRequired": true
    },
    "error": null
  }
  ```

### 2.2 Customer Login (`POST /api/v1/auth/login`)
- **Request Body:** `{ "identifier": "<email or mobile>", "password": "<secret>" }`
- **Validation & Security:**
  - Rate limit per IP + identifier; lock temporarily after repeated failed attempts (`429 RATE_LIMITED` / `423 ACCOUNT_LOCKED`).
  - Constant-time password hash verification. Never distinguish "email not found" vs "wrong password" (`401 INVALID_CREDENTIALS`: `"Invalid credentials."`).
  - Issue `HttpOnly`, `Secure`, `SameSite=Lax` session cookie (plus CSRF protection) or short-lived JWT + rotating refresh token.
- **Response (`200 OK`):**
  ```json
  {
    "success": true,
    "data": {
      "user": {
        "id": "cust_uuid",
        "fullName": "Aarav Sharma",
        "email": "aarav@example.com",
        "mobile": "+919876543210",
        "emailVerified": true,
        "mobileVerified": true,
        "role": "customer"
      },
      "expiresAt": "2026-12-04T18:00:00Z"
    },
    "error": null
  }
  ```

### 2.3 Session Lookup & Logout
- `GET /api/v1/auth/session` — Reads verified session cookie / Authorization token, associates with `customers` row (`id`), returns `{ user, expiresAt }` or `401 UNAUTHORIZED`.
- `POST /api/v1/auth/logout` — Invalidates server refresh session/token and clears `HttpOnly` auth cookie (`200 OK`).

### 2.4 Password Recovery (`POST /api/v1/auth/forgot-password` & `POST /api/v1/auth/reset-password`)
- `POST /api/v1/auth/forgot-password`
  - Request: `{ "identifier": "<email or mobile>" }`
  - Generates cryptographic single-use OTP/token hashed in DB (`expires_at <= 15 minutes`, max verify attempts = 5).
  - Sends via configured `integrations/notifications` SMTP/SMS provider.
  - Always returns generic `200 OK` (`{ "message": "If an account matches this contact, recovery instructions have been dispatched." }`) to prevent user enumeration.
- `POST /api/v1/auth/reset-password`
  - Request: `{ "identifier": "...", "verificationCode": "...", "newPassword": "..." }`
  - Verifies OTP/token hash, enforces password complexity policy, updates hash, revokes all active customer sessions, logs security event.

---

## 3. Security & Privacy Rules (Customer Auth)
1. **Zero Frontend Password Storage:** Client never persists passwords in `localStorage`, `sessionStorage`, analytics, or logs.
2. **Row-Level Isolation:** Supabase RLS policies MUST enforce `auth.uid() = customer_id` across customer profiles, addresses, orders, invoices, reviews, returns, support tickets, and VIP memberships.
3. **Cross-Portal Isolation:** Customer tokens MUST fail with `403 FORBIDDEN` on every `/api/v1/admin/*` route.
4. **Customer-Only Route Protection:** Profile, orders, invoices, returns, and support endpoints enforce verified `customer` identity on the server.
