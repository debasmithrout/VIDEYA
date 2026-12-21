# VIDEYA — Phase 4 Report: Admin Staff Lifecycle & Support Persistence

**Branch:** `feat/be-google-smtp-local-testing`  
**Base Commit:** `15a6016374c329c2f6212b369a3dd86337856b5c`  
**Safety State:** `EMAIL_LIVE_SEND_ENABLED=false` (zero live emails sent; zero real OWNER/MANAGER/customer accounts modified)  
**Scope:** Backend-only (`backend/`). Zero modifications to `apps/`, `supabase/`, `integrations/`, or root `docs/`.

---

## Executive Summary

| Phase | Status | Key Outcome |
| --- | --- | --- |
| Phase 1 — Existing module audit | **PASS** | Reused `admin_staff`, `otp_challenges`, `user_sessions`, `admin_audit_logs`, `sessionService.ts`, and `emailTransportRouter.ts` with zero duplication |
| Phase 2 — Secure staff onboarding | **IMPLEMENTED & TESTED** | Added `accept-invite`, `invite/resend`, `invite/revoke`; caught & fixed missing `staff_invite:` prefix in `revokeStaffInvite` hash |
| Phase 3 — Staff password lifecycle | **IMPLEMENTED & TESTED** | Added OWNER-authorized `reset-password` (recovery token + immediate session revocation; never reads hashes or sends permanent passwords) & final-`OWNER` deactivation guard |
| Phase 4 — Role management | **IMPLEMENTED & TESTED** | Added `PATCH /api/v1/admin/staff/:staffId/role` across all 5 roles with `LAST_OWNER_PROTECTED` (`409`) & immediate session revocation; added `POST /api/v1/admin/staff/:staffId/sessions/revoke` |
| Phase 5 — Customer support persistence | **IMPLEMENTED & TESTED** | Added `SupportTicketRepositoryPort` + `SupabaseSupportTicketRepository`; honestly returns `persisted: false` until Sadar applies `support_tickets` migration |
| Phase 6 — Email security & reliability | **PRESERVED** | All 19 existing email types, 3 Phase 3 templates, Google SMTP, Resend switching, allowlist, and `EMAIL_LIVE_SEND_ENABLED=false` preserved |
| Phase 7 — Team handoffs | **INCLUDED BELOW** | Exact frontend API contracts for Vishal and database migration requirements for Sadar |
| Phase 8 — Verification & GitHub | **PASS** | `typecheck=0`, `35/35` files (**156/156** tests), `build=0`, `git diff --check=0` |

---

## 1. Implemented Backend Endpoints & Changes

### Modified Files
- `backend/src/modules/auth/ports.ts` — added `setStaffRole(adminId, role)` to `AdminStaffRepositoryPort` and unconfigured stub.
- `backend/src/modules/auth/supabaseRepositories.ts` — implemented `SupabaseAdminStaffRepository.setStaffRole`.
- `backend/src/modules/auth/validators.ts` — added `AdminStaffAcceptInviteBodySchema`, `ALL_ADMIN_ROLES`, and `AdminStaffRoleUpdateBodySchema`.
- `backend/src/modules/admin-auth/service.ts` — added `assertNotLastActiveOwner`, `acceptStaffInvite`, `resendStaffInvite`, `revokeStaffInvite`, `initiateStaffPasswordReset`, `updateStaffRole`, `revokeStaffSessions`, and final-`OWNER` check in `updateStaffStatus`.
- `backend/src/modules/admin-auth/routes.ts` — registered all 6 new endpoints with strict RBAC and rate limits.
- `backend/src/modules/support/service.ts` & `routes.ts` — wired optional `SupportTicketRepositoryPort` so `persisted: true` is returned **only** when a DB insert succeeds.
- `backend/src/routes/index.ts` — injected `SupabaseSupportTicketRepository` when Supabase is configured.
- `backend/tests/helpers/inMemoryAuthDeps.ts` — implemented `setStaffRole`.

### New Files
- `backend/src/modules/support/ports.ts`
- `backend/src/modules/support/supabaseRepository.ts`
- `backend/tests/phase4AdminStaffLifecycle.test.ts` (**3/3 PASS**, covering invite → resend → old-token rejection → accept → reuse rejection → login → revoke → non-OWNER `403` → final-`OWNER` `409` → role change session revocation → OWNER reset-password session revocation → explicit session revoke → `PGRST205` graceful fallback)

### Defect Caught & Fixed During Verification
- `revokeStaffInvite` initially hashed only the normalized email instead of `staff_invite:${email}` as required by `sessionService.ts` (`createOtpChallenge` / `verifyAndConsumeOtpChallenge`). Caught immediately by `phase4AdminStaffLifecycle.test.ts` and fixed before final commit.

---

## 2. Frontend API Contracts for Vishal (`apps/admin` & `apps/customer`)

All responses use VIDEYA's standard envelope: `{ success: boolean, data: T | null, error: { code, message, details? } | null }`.

### Admin Staff Lifecycle (`apps/admin`)

| Method & Path | Auth / Permission | Request Body | Success (`200`/`201`) `data` | Key Error Codes |
| --- | --- | --- | --- | --- |
| `POST /api/v1/admin/staff/invite` | `OWNER` + `staff:write` | `{ name, email, role: 'MANAGER' \| 'INVENTORY_STAFF' \| 'ORDER_STAFF' \| 'CONTENT_STAFF' }` | `{ staffId, email, role, inviteSent: true }` | `401`, `403`, `409 STAFF_EXISTS`, `503 NOTIFICATIONS_NOT_CONFIGURED` |
| `POST /api/v1/admin/auth/accept-invite` | Public (rate-limited `8/win`, single-use token required) | `{ email, inviteToken, newPassword }` (`>=10` chars, upper/lower/num/special) | `{ message, staffId, role }` | `400`, `404`, `409 STAFF_ALREADY_ACTIVE`, `422 INVALID_OR_EXPIRED_OTP`, `429` |
| `POST /api/v1/admin/staff/:staffId/invite/resend` | `OWNER` + `staff:write` | *(none)* | `{ staffId, email, role, inviteSent: true }` | `401`, `403`, `404`, `409 STAFF_ALREADY_ACTIVE`, `503` |
| `POST /api/v1/admin/staff/:staffId/invite/revoke` | `OWNER` + `staff:write` | *(none)* | `{ staffId, inviteRevoked: true }` | `401`, `403`, `404`, `409 STAFF_ALREADY_ACTIVE` |
| `POST /api/v1/admin/staff/:staffId/reset-password` | `OWNER` + `staff:write` | *(none)* | `{ staffId, resetInitiated: true, sessionsRevoked }` | `400` (other `OWNER`), `401`, `403`, `404`, `503` |
| `PATCH /api/v1/admin/staff/:staffId/role` | `OWNER` + `staff:write` | `{ role: 'OWNER' \| 'MANAGER' \| 'INVENTORY_STAFF' \| 'ORDER_STAFF' \| 'CONTENT_STAFF' }` | `{ staff: AdminStaffSummary, sessionsRevoked }` | `401`, `403`, `404`, `409 LAST_OWNER_PROTECTED` |
| `POST /api/v1/admin/staff/:staffId/sessions/revoke` | `OWNER` + `staff:write` | *(none)* | `{ staffId, sessionsRevoked }` | `401`, `403`, `404` |
| `PATCH /api/v1/admin/staff/:staffId/status` | `OWNER` + `staff:write` | `{ active: boolean }` | `AdminStaffSummary` | `400` (self-deactivate), `401`, `403`, `404`, `409 LAST_OWNER_PROTECTED` |

### Customer Support (`apps/customer`)

| Method & Path | Auth | Request Body | Success (`201`) `data` | Key Error Codes |
| --- | --- | --- | --- | --- |
| `POST /api/v1/support/tickets` | Public (rate-limited `5/win`) | `{ name, email, category, subject, message, orderNumber? }` | `{ ticketReference, category, acknowledgementSent, internalAlertSent, persisted, message }` | `400 VALIDATION_ERROR` (incl. CRLF), `429` |

`category` enum: `order_issue | shipping_delivery | returns_refunds | payment_billing | sizing_product | account_access | general`.

### Acceptance Criteria for Frontend
1. `/accept-invite` page collects `email`, `inviteToken`, and `newPassword` (never sends/displays a permanent password) and redirects to `/login` after `200`.
2. Staff management UI hides/disables destructive controls for non-`OWNER` roles and surfaces `LAST_OWNER_PROTECTED` (`409`) cleanly.
3. After `role` change or `reset-password`, UI informs the `OWNER` how many active sessions were revoked (`sessionsRevoked`).
4. Customer support form displays `ticketReference` (`VDY-SUP-YYYY-XXXXXXXX`) and handles `persisted: false` without claiming long-term ticket history is available yet.

---

## 3. Database Migration Requirements for Sadar (`supabase/migrations/`)

1. **No migration required for Admin Staff Lifecycle:** Uses existing `admin_staff`, `otp_challenges`, `user_sessions`, and `admin_audit_logs` from migration `0001`.
2. **Required — `support_tickets` migration:**
   - Table `public.support_tickets`: `id` uuid PK default `gen_random_uuid()`, `ticket_reference` text unique not null, `customer_id` uuid nullable FK `customers(id)`, `name` text not null, `email` text not null, `category` text not null check enum matching `SUPPORT_CATEGORIES`, `subject` text not null, `message` text not null, `order_number` text nullable, `status` text not null default `'open'`, `ack_sent_at` timestamptz nullable, `alert_sent_at` timestamptz nullable, `created_at` / `updated_at` timestamptz default `now()`.
   - RLS enabled: deny anon/authenticated direct access; `service_role` inserts/updates via backend.
3. **Required — Outbox migration `0011`:**
   - RPCs: `enqueue_outbox_event_atomic`, `claim_outbox_events_atomic`, `complete_outbox_event`, `fail_outbox_event`, `defer_outbox_event`.
   - `UNIQUE (consumer_name, dedup_key)` on `outbox_consumer_receipts` (RLS `service_role` only).
   - Extend `event_type` CHECK constraint to cover all 19 `OutboxEventType` values in `backend/src/modules/outbox/types.ts`.
4. **Separate scope:** Phone SMS OTP (`MSG91`) remains Sadar's separate responsibility.

---

## 4. Verification Results & Remaining Live Dependencies

- `backend/.env` confirmed on disk: `EMAIL_PROVIDER=smtp`, `EMAIL_LIVE_SEND_ENABLED=false`.
- `npm.cmd --prefix backend run typecheck`: **PASS (`0`)**
- `npm.cmd --prefix backend test`: **PASS (`0`) — 35/35 test files, 156/156 tests** (`12.56s`)
- `npm.cmd --prefix backend run build`: **PASS (`0`)**
- `git diff --check`: **PASS (`0`)**

### Remaining External / Manual Items
- Manual visual check of Phase 2 Email #4 GST PDF invoice attachment contents (`INV-TEST-P2-001.pdf`).
- Live test of `accept-invite` / `reset-password` / `support/tickets` emails requires explicit approval to temporarily set `EMAIL_LIVE_SEND_ENABLED=true`.
- Live checkout order automation remains gated behind `CASHFREE_*`, `SHIPROCKET_*`, and `COD_ENABLED`.
