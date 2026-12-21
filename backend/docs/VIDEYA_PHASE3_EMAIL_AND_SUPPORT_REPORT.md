# VIDEYA — Phase 3 Report: Customer Support, Admin Staff Invite & Email Reliability

**Branch:** `feat/be-google-smtp-local-testing`  
**Base Commit:** `89e03f1583333373723c41cada067d21f33d4b91`  
**Safety State:** `EMAIL_LIVE_SEND_ENABLED=false` (zero live emails sent in Phase 3; zero staff/customer accounts created or modified)  
**Scope:** Backend-only (`backend/`). Zero modifications to `apps/customer/`, `apps/admin/`, `supabase/`, `integrations/`, or root `docs/`.

---

## Executive Summary

| Area | Status | Notes |
| --- | --- | --- |
| Phase 2 manual Gmail confirmation | **COMPLETE** | Initial welcome + all 13 Phase 2 emails visibly received; **GST PDF attachment contents still require manual review** |
| Customer Support backend & emails | **IMPLEMENTED** | `POST /api/v1/support/tickets` with rate limit (`max: 5`), CRLF/XSS hardening, secure `VDY-SUP-YYYY-<8 hex>` ref, customer ack + internal alert with correct `replyTo` |
| Admin Staff Invitation via email router | **IMPLEMENTED** | `buildAdminStaffInviteEmail` + `providerLoader.ts` wiring; preserves `OWNER`-only RBAC, `staff:write`, single-use expiring `otp_challenges` token; zero permanent passwords |
| Email Reliability / Outbox `0011` Audit | **AUDITED & HANDOFF READY** | Migration `0011` is not yet present in `supabase/migrations/` (stops at `0010`); backend cleanly falls back without breaking mutations |
| Order Automation (automated tests) | **PASS** | Verified via existing Vitest suites (`transactionalEmailWorkflows.test.ts`, `phase4Finalization.test.ts`); Cashfree/COD/Shiprocket restrictions preserved |
| All 19 logical email types & Resend switch | **PRESERVED** | Zero existing templates altered or removed; `EMAIL_PROVIDER=resend` remains untouched |
| Verification (`typecheck`, `test`, `build`, `diff`) | **PASS** | `typecheck=0`, `34/34` files (**153/153** tests), `build=0`, `git diff --check=0` |

---

## 1. Customer Support Backend & Frontend Contract Audit

- **Frontend Audit (`apps/customer/src/`):** No existing `support` / `contact` API client contract exists in the current `apps/customer` codebase. No frontend files were modified.
- **New Backend Module (`backend/src/modules/support/`):**
  - `validators.ts`: `CreateSupportTicketBodySchema` with strict Zod validation (`name`, `email`, `category`, `subject`, `message`, optional `orderNumber`) and CRLF header-injection rejection on all single-line fields.
  - `service.ts`:
    - Generates cryptographically random ticket references (`VDY-SUP-YYYY-<8 hex>` via `node:crypto` `randomBytes`).
    - Customer acknowledgement email (`buildSupportTicketAcknowledgementEmail`): `to: input.email`, `replyTo: env.notifications.supportEmail`, unique `idempotencyKey: support-ack:<ref>`.
    - Internal support alert email (`buildAdminSupportTicketAlertEmail`): `to: env.notifications.opsAlertEmail || supportEmail`, `replyTo: input.email`, unique `idempotencyKey: support-alert:<ref>`.
    - Dispatches strictly through the configured email router (`smtp` / `resend` / `mock`).
    - Reports `persisted: false` honestly until Sadar adds the `support_tickets` migration.
  - `routes.ts`: Registered at `POST /api/v1/support/tickets` with strict rate limiting (`Math.min(env.rateLimitMax, 5)` per window).
- **New Email Templates (`backend/src/modules/notifications/templates.ts`):**
  - `buildSupportTicketAcknowledgementEmail`
  - `buildAdminSupportTicketAlertEmail` (HTML-escapes all customer-submitted text including line breaks)

---

## 2. Admin Staff Invitation Integration

- Added `buildAdminStaffInviteEmail` in `backend/src/modules/notifications/templates.ts`:
  - Displays assigned role, token expiry window, single-use notice, activation link (`${env.notifications.adminAppUrl}/accept-invite`), and one-time setup token.
  - **Never** includes any permanent or default password.
  - Escapes all interpolated fields to prevent HTML injection.
- Wired `sendAdminStaffInvite` inside `createEmailRouterNotificationDispatcher()` in `backend/src/integrations/providerLoader.ts` so `EMAIL_PROVIDER=smtp` / `mock` routes staff invitations cleanly through the configured transport without modifying `integrations/`.
- Preserved existing `OWNER`-only RBAC, `staff:write` permission guard, `otp_challenges` (`purpose: 'staff_invite'`, single-use expiring token), and `STAFF_INVITED` audit logging in `admin-auth/routes.ts` and `admin-auth/service.ts`.

---

## 3. Email Reliability & Outbox Migration `0011` Audit

Current `supabase/migrations/` ends at `202612110010_stage6_integrations.sql`. Migration `0011` has **not** been applied (and was not created/applied here per ownership rules).

### Verified Backend Outbox Invariants (`backend/src/modules/outbox/worker.ts` & `supabaseRepository.ts`)
- **Pre-dispatch dedupe:** Checks `outbox_consumer_receipts(consumer_name, dedup_key)` before invoking the provider.
- **Post-acceptance receipt:** Writes `outbox_consumer_receipts` **only after** external provider acceptance; failures before acceptance never write a receipt.
- **Lease-safe completion & exponential backoff:** `completeEvent` / `failEvent` / `deferEvent` require matching `leaseToken`; backoff scales `baseBackoffMs * 2^(attempts-1)` capped at `maxBackoffMs`, escalating to `dead_letter` + ops alert after `maxAttempts`.
- **Safe unconfigured deferral:** When provider throws `NOTIFICATION_SERVICE_UNCONFIGURED`, `deferEvent` pauses delivery **without** consuming retry attempts or dead-lettering.
- **Schema-gap fallback:** `SupabaseOutboxRepository.enqueueEvent()` detects missing `enqueue_outbox_event_atomic` (`42883` / `PGRST202` / `23514`) and returns `{ enqueued: false, unsupportedBySchema: true }` cleanly so callers fall back to non-blocking direct dispatch.

### Database Handoff Required From Sadar (`supabase/migrations/202612110011_*.sql`)
1. **Outbox RPCs & constraints (`0011`):**
   - `enqueue_outbox_event_atomic(p_aggregate_type, p_aggregate_id, p_event_type, p_dedup_key, p_payload, p_max_attempts)`
   - `claim_outbox_events_atomic(p_limit, p_lease_seconds, p_now)`
   - `complete_outbox_event(p_event_id, p_lease_token, p_now)`
   - `fail_outbox_event(p_event_id, p_lease_token, p_error, p_next_available_at, p_now)`
   - `defer_outbox_event(p_event_id, p_lease_token, p_next_available_at)`
   - Extend `event_type` `CHECK` constraint to include all 19 logical `OutboxEventType` values in `backend/src/modules/outbox/types.ts`.
   - Ensure `UNIQUE (consumer_name, dedup_key)` on `outbox_consumer_receipts` with RLS enabled (`service_role` access only).
2. **Customer Support table (`support_tickets`):**
   - Columns: `id` (uuid PK), `ticket_reference` (text unique, `VDY-SUP-YYYY-XXXXXXXX`), `customer_id` (nullable uuid FK -> `customers.id`), `name` (text), `email` (text), `category` (text check enum matching `SUPPORT_CATEGORIES`), `subject` (text), `message` (text), `order_number` (nullable text), `status` (text default `'open'`), `ack_sent_at` (timestamptz), `alert_sent_at` (timestamptz), `created_at` / `updated_at` (timestamptz).
   - Enable RLS: deny public reads/writes; backend writes via `service_role`; Admin `OWNER`/`MANAGER`/`SUPPORT` read/update via server-side RBAC.

---

## 4. Order Automation Verification & Remaining Live Dependencies

- **Automated tests verified:**
  - `tests/transactionalEmailWorkflows.test.ts` (**6/6 PASS**): Welcome, profile email re-verify OTP, password changed, lockout, staff deactivation, order/payment/fulfillment/delivery/return/refund triggers, retries & deduplication.
  - `tests/phase4Finalization.test.ts` (**7/7 PASS**): Cashfree webhook + concurrent verify reconciling to 1 confirmation, 1 invoice, 1 outbox event, late-payment refund alerts, duplicate payment guards.
  - `tests/adminAuth.test.ts` (**6/6 PASS**): OWNER-only RBAC and cross-portal isolation.
  - `tests/phase3SupportAndStaffInvite.test.ts` (**5/5 PASS**, new): Admin staff invite template + router dispatch, support ack/alert templates + XSS escaping, `POST /api/v1/support/tickets` `replyTo` handling, CRLF header-injection rejection (`400`).
- **Live checkout dependencies (intentionally disabled, not bypassed):**
  - `CASHFREE_*` credentials absent (`CASHFREE_CONFIGURED=false`)
  - `SHIPROCKET_*` credentials absent (`SHIPROCKET_CONFIGURED=false`)
  - `COD_ENABLED` unset / disabled
  - GST PDF invoice attachment contents from Phase 2 Email #4 still require Dev's manual visual check.

---

## 5. Final Verification Results

- `backend/.env` confirmed on disk: `EMAIL_PROVIDER=smtp`, `EMAIL_LIVE_SEND_ENABLED=false`.
- `npm.cmd --prefix backend run typecheck`: **PASS (`0`)**
- `npm.cmd --prefix backend test`: **PASS (`0`) — 34/34 test files, 153/153 tests** (`11.49s`)
- `npm.cmd --prefix backend run build`: **PASS (`0`)**
- `git diff --check`: **PASS (`0`)**
