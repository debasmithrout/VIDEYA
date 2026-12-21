# VIDEYA — Phase 5.1 Backend Security Closeout Report

**Branch:** `feat/be-google-smtp-local-testing`  
**Base Commit:** `64628aab5152821d9df3a66bc26730dccc615110`  
**Safety State:** `EMAIL_LIVE_SEND_ENABLED=false` verified on disk in `backend/.env`  
**Live Emails Sent in Phase 5.1:** **0** (all new checks used mock transport / automated tests)  
**Scope:** Backend-only (`backend/`). Zero modifications to `apps/`, `supabase/`, `integrations/`, or root `docs/`.

---

## Executive Summary

| Area | Status | Notes |
| --- | --- | --- |
| 1. Atomic OTP consumption & `staff.id` recovery hash regression | **PASS** | Automated tests in `phase5SecurityCloseout.test.ts` (`[200, 422]` concurrent `accept-invite` & `reset-password`, expired/consumed token rejection, exact `admin_recovery:<staff.id>` hash verified) |
| 2. Partial failure recovery audit | **PASS** | Verified failed `updatePassword` returns `500` (never `200`), keeps staff `active: false`, keeps consumed token non-reusable, and supports clean `OWNER` recovery via `invite/resend` |
| 3. Final-`OWNER` protection audit | **APP-LEVEL ONLY (DB RPC Handoff)** | Current check (`assertNotLastActiveOwner`) is read-then-write (`listAllStaff()` → `UPDATE`), **not** DB-level atomic under simultaneous `OWNER-A` ↔ `OWNER-B` demotion/deactivation; exact atomic RPC handoff documented for Sadar |
| 4. Remaining internal support alert email | **COMPLETE (23/23 Received)** | Sent **1** isolated email (`VDY-SUP-2026-911F12E5`) to `vi***@gmail.com` via `smtp` (`<5ec5dff4-b714-d5d5-d930-6d50425a35a5@gmail.com>`); visibly received & opened in Gmail with escaped `<script>` text, ticket ref, customer details, category, subject, order ref, and `Open Admin Center` button (`persisted: false`) |
| 5. Database handoff (Sadar) | **CONSOLIDATED** | `support_tickets` + RLS, outbox `0011` RPCs/constraints, and atomic final-`OWNER` RPC |
| 6. Frontend handoff (Vishal) | **CONSOLIDATED** | Complete API contract matrix for Admin staff lifecycle & Customer support |
| 7. Regression suite | **PASS** | `36/36` test files, **160/160** tests passed |

---

## 1. Automated Regression Tests Added

- Updated `backend/tests/helpers/inMemoryAuthDeps.ts`: `consumeChallenge` now enforces single-winner consumption and throws `422 INVALID_OR_EXPIRED_OTP` if already consumed or expired — matching `SupabaseOtpChallengeRepository.consumeChallenge` in production.
- Added `backend/tests/phase5SecurityCloseout.test.ts` (**4/4 PASS**):
  1. Single-winner concurrent `accept-invite` (`[200, 422]`) + expired token rejection (`422`).
  2. `OWNER`-initiated password recovery hashes challenge with `admin_recovery:<staff.id>` (never `staff.email`) + single-winner concurrent `reset-password` (`[200, 422]`).
  3. Partial failure recovery: simulated Supabase Auth `updatePassword` failure returns `500`, leaves account `active: false`, keeps consumed token non-reusable (`422`), and recovers cleanly via `OWNER` `POST /api/v1/admin/staff/:staffId/invite/resend`.
  4. Customer support internal alert: verifies `to: opsAlertEmail`, `replyTo: customerEmail`, HTML escaping (`&lt;script&gt;`), unique `VDY-SUP-YYYY-XXXXXXXX`, `persisted: false`, and graceful failure isolation (`201` with `internalAlertSent: false` when alert send throws).

---

## 2. Final-`OWNER` Protection Audit

- **Current implementation:** `assertNotLastActiveOwner(targetStaffId)` in `backend/src/modules/admin-auth/service.ts` lists `admin_staff` rows, counts other active `OWNER`s, throws `409 LAST_OWNER_PROTECTED` when count is `0`, then calls `setStaffRole` / `setStaffActive`.
- **Risk under simultaneous mutations:** If `OWNER-A` and `OWNER-B` concurrently demote or deactivate each other, both reads can observe `otherActiveOwners.length === 1` before either write commits, potentially leaving `0` active `OWNER`s.
- **Required DB-level fix (Sadar):** Implement transactional RPCs taking `pg_advisory_xact_lock` (or `SELECT id FROM public.admin_staff WHERE role = 'OWNER' AND active = true FOR UPDATE`) before updating role or active flag.

---

## 3. Isolated Live Internal Support Alert Verification Result

Executed **1** approved live email strictly to `vi***@gmail.com` (in-memory `EMAIL_LIVE_SEND_ENABLED=true`; `backend/.env` remains `false` on disk). No customer acknowledgement email was sent, no accounts were created/modified, and no database writes occurred (`persisted: false` — distinct from durable ticket persistence, which awaits Sadar's `support_tickets` migration).

| Field | Verified Value |
| --- | --- |
| `ticketReference` | `VDY-SUP-2026-911F12E5` |
| `subject` | `[VIDEYA Support] VDY-SUP-2026-911F12E5 — general: [TEST EMAIL] Internal Support Alert Verification` |
| `to` | `vi***@gmail.com` |
| `replyTo` | `synthetic.customer@example.com` |
| `customerAckSent` | `false` |
| `htmlEscapedVerified` | `true` (`<script>` escaped to `&lt;script&gt;`) |
| `provider` / `delivered` | `smtp` / `true` |
| `messageId` | `<5ec5dff4-b714-d5d5-d930-6d50425a35a5@gmail.com>` |
| `timestamp` (UTC) | `2026-12-21T08:47:46.701Z` |
| `persisted` | `false` (`support_tickets` absent) |
| Manual Gmail inbox confirmation | **COMPLETE (Received & Opened)** — layout, ticket ref, customer details, category, subject, order ref, escaped script text, and `Open Admin Center` button visibly confirmed; **CTA destination & reply-to behavior not manually tested** |

---

## 4. Consolidated Database Requirements for Sadar (`supabase/migrations/`)

1. **`public.support_tickets` + RLS:**
   - Columns: `id` (uuid PK), `ticket_reference` (text unique not null), `customer_id` (uuid nullable FK → `customers.id`), `name`, `email`, `category` (check enum matching `SUPPORT_CATEGORIES`), `subject`, `message`, `order_number` (nullable text), `status` (text default `'open'`), `ack_sent_at` / `alert_sent_at` (timestamptz nullable), `created_at` / `updated_at` (timestamptz default `now()`).
   - RLS: deny `anon`/`authenticated` direct access; backend uses `service_role`.
2. **Outbox migration `0011`:**
   - RPCs: `enqueue_outbox_event_atomic`, `claim_outbox_events_atomic`, `complete_outbox_event`, `fail_outbox_event`, `defer_outbox_event`.
   - `UNIQUE (consumer_name, dedup_key)` on `outbox_consumer_receipts` (RLS `service_role` only).
   - Extend `event_type` CHECK constraint for all 19 `OutboxEventType` values (`backend/src/modules/outbox/types.ts`).
3. **Atomic final-`OWNER` protection RPCs (recommended):**
   - `set_admin_staff_role_atomic(p_staff_id text, p_role text)`
   - `set_admin_staff_active_atomic(p_staff_id text, p_active boolean)`
   - Lock active `OWNER` rows (`FOR UPDATE`) and raise `LAST_OWNER_PROTECTED` if the operation would leave `0` active `OWNER`s.
4. **Separate scope:** Phone SMS OTP (`MSG91`) remains Sadar's separate responsibility.

---

## 5. Consolidated Frontend API Contracts for Vishal (`apps/admin` & `apps/customer`)

| Method & Path | Permission | Body | Success | Key Error Codes |
| --- | --- | --- | --- | --- |
| `POST /api/v1/admin/staff/invite` | `OWNER` + `staff:write` | `{ name, email, role }` (non-OWNER) | `201 { staffId, email, role, inviteSent }` | `401`, `403`, `409 STAFF_EXISTS`, `503` |
| `POST /api/v1/admin/auth/accept-invite` | Public (rate-limited `8/win`) | `{ email, inviteToken, newPassword }` | `200 { message, staffId, role }` | `400`, `404`, `409 STAFF_ALREADY_ACTIVE`, `422 INVALID_OR_EXPIRED_OTP`, `429` |
| `POST /api/v1/admin/staff/:staffId/invite/resend` | `OWNER` + `staff:write` | *(none)* | `200 { staffId, email, role, inviteSent }` | `401`, `403`, `404`, `409 STAFF_ALREADY_ACTIVE`, `503` |
| `POST /api/v1/admin/staff/:staffId/invite/revoke` | `OWNER` + `staff:write` | *(none)* | `200 { staffId, inviteRevoked }` | `401`, `403`, `404`, `409 STAFF_ALREADY_ACTIVE` |
| `POST /api/v1/admin/staff/:staffId/reset-password` | `OWNER` + `staff:write` | *(none)* | `200 { staffId, resetInitiated, sessionsRevoked }` | `400`, `401`, `403`, `404`, `503` |
| `PATCH /api/v1/admin/staff/:staffId/role` | `OWNER` + `staff:write` | `{ role }` (all 5 roles) | `200 { staff, sessionsRevoked }` | `401`, `403`, `404`, `409 LAST_OWNER_PROTECTED` |
| `POST /api/v1/admin/staff/:staffId/sessions/revoke` | `OWNER` + `staff:write` | *(none)* | `200 { staffId, sessionsRevoked }` | `401`, `403`, `404` |
| `PATCH /api/v1/admin/staff/:staffId/status` | `OWNER` + `staff:write` | `{ active: boolean }` | `200 AdminStaffSummary` | `400`, `401`, `403`, `404`, `409 LAST_OWNER_PROTECTED` |
| `POST /api/v1/support/tickets` | Public (rate-limited `5/win`) | `{ name, email, category, subject, message, orderNumber? }` | `201 { ticketReference, category, acknowledgementSent, internalAlertSent, persisted, message }` | `400 VALIDATION_ERROR`, `429` |

---

## 6. Final Closeout & Pending External / Manual Items

- **Cumulative manual Gmail inbox verification:** **COMPLETE — 23/23** sent emails visibly received (`1` initial welcome + `13` Phase 2 + `8` Phase 5 + `1` isolated internal support alert `VDY-SUP-2026-911F12E5`).
- **Not manually tested on `VDY-SUP-2026-911F12E5`:** `Open Admin Center` CTA destination click-through and actual reply-to email routing behavior.
- **Separately pending items:**
  1. **GST PDF invoice attachment content review** (`INV-TEST-P2-001.pdf` from Phase 2 Email #4).
  2. **Credential rotation** (rotate Google SMTP App Password / provider secrets before shared or production deployment).
  3. **Durable outbox migration `0011`** (`enqueue_outbox_event_atomic` RPC & extended `event_type` constraints — Sadar).
  4. **Support ticket persistence** (`public.support_tickets` table + RLS — Sadar).
  5. **Atomic final-`OWNER` database protection** (`FOR UPDATE` RPCs — Sadar).
  6. Production email switch (`EMAIL_PROVIDER=resend` + DNS + `RESEND_API_KEY`) and live checkout holds (`CASHFREE_*`, `SHIPROCKET_*`, `COD_ENABLED`).
