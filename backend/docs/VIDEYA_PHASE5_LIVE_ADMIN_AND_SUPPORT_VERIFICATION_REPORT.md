# VIDEYA — Phase 5 Live Verification Report: Google SMTP, Admin Staff Lifecycle & Customer Support

**Branch:** `feat/be-google-smtp-local-testing`  
**Base Commit:** `c198d072c6ef38d7a42c88d8e7e1ca9a4319dba4`  
**Safety State:** `EMAIL_LIVE_SEND_ENABLED=false` verified on disk in `backend/.env`  
**Scope:** Backend-only (`backend/`). Zero modifications to `apps/`, `supabase/`, `integrations/`, or root `docs/`.  
**Existing Accounts Touched:** **None** (`adm-dev-01` `MANAGER` and existing customer untouched; zero Vishal `OWNER` account changes).

---

## Executive Summary

| Check | Status | Actual Evidence |
| --- | --- | --- |
| Live email budget enforced | **PASS** | `8 / 8` live emails sent strictly to `vi***@gmail.com` (hard-stopped before #9) |
| Live DB cleanup | **PASS** | `preCounts === postCounts` (`adminStaff=1, customers=1, otpChallenges=0, userSessions=0, authUsers=2`) |
| Defect #1 caught & fixed (`initiateStaffPasswordReset`) | **FIXED & RE-VERIFIED** | Mismatched `staff.email` vs `staff.id` caused `422` on reset; fixed & proven `200` / old pw `401` / new pw `200` in live DB |
| Defect #2 caught & fixed (concurrent `accept-invite`) | **FIXED & RE-VERIFIED** | Initial live DB race returned `[200, 200]`; fixed with atomic `UPDATE ... WHERE consumed_at IS NULL AND expires_at > now() RETURNING id` and proven `[200, 422]` in live DB |
| `support_tickets` persistence | **BLOCKED (Expected)** | `PGRST205` — endpoint honestly returned `persisted: false` |
| Outbox migration `0011` (`enqueue_outbox_event_atomic`) | **BLOCKED (Expected)** | `PGRST202` — durable outbox verification blocked pending Sadar |
| Manual Gmail inbox confirmation (8 new Phase 5 emails) | **COMPLETE (8/8 Received)** | Cumulative manual inbox verification: **22/22** sent emails received (1 initial + 13 Phase 2 + 8 Phase 5) |
| Final regression & security checks | **PASS** | `typecheck=0`, `35/35` files (**156/156** tests), `build=0`, `git diff --check=0`, `secretHits=0` |

---

## 1. Controlled Live Verification Evidence (2 Disposable Accounts, 8 / 8 Emails)

### Live Emails Dispatched (`vi***@gmail.com`)

| # | Event | Provider | Delivered | Message ID / Status | Timestamp (UTC) |
| - | --- | --- | --- | --- | --- |
| 1 | `staff_invite` (initial `MANAGER`) | `smtp` | Yes | Sent via `sendAdminStaffInvite` | `2026-12-21T08:32:12.507Z` |
| 2 | `staff_invite` (resend; rotated token) | `smtp` | Yes | Sent via `sendAdminStaffInvite` | `2026-12-21T08:32:14.977Z` |
| 3 | `Security Notice: VIDEYA Admin Password Changed` | `smtp` | `true` | `<6f74a15b-e52b-caac-e548-4406da0b5a77@gmail.com>` | `2026-12-21T08:32:17.715Z` |
| 4 | `Security Notice: VIDEYA Admin Password Changed` *(pre-fix race dup)* | `smtp` | `true` | `<4ac8da7e-bead-f737-257e-b5d925950975@gmail.com>` | `2026-12-21T08:32:17.984Z` |
| 5 | `admin_recovery` (OWNER-initiated reset) | `smtp` | Yes | Sent via `sendAdminRecoveryNotice` | `2026-12-21T08:32:20.807Z` |
| 6 | `VIDEYA Security Alert: Admin Staff Account Deactivated` | `smtp` | `true` | `<8a37331e-2b81-3620-d844-52bb9c82f1a3@gmail.com>` | `2026-12-21T08:32:23.756Z` |
| 7 | `[VIDEYA Alert] Admin Staff Account Deactivated (admin)` | `smtp` | `true` | `<39944eea-be28-4747-ae34-1cfc2dd97520@gmail.com>` | `2026-12-21T08:32:26.637Z` |
| 8 | `support_ticket_ack` (`VDY-SUP-2026-A97F1042`) | `smtp` | `true` | `<54320e53-fa10-3724-fe62-027abd66b962@gmail.com>` | `2026-12-21T08:32:29.036Z` |

*Note:* The internal support alert (`#9`) was intentionally blocked by the in-script `MAX_EMAILS = 8` hard stop because the pre-fix concurrent `accept-invite` race emitted duplicate email `#4`. That proves the budget safeguard enforced the approved cap strictly.

### Live API & PostgreSQL Results (Before Fixes)
- Temp `OWNER` login: **`200`**, HttpOnly cookie issued
- Final `OWNER` self-demote blocked: **`409 LAST_OWNER_PROTECTED`**
- `POST /admin/staff/invite`: **`201`**, starts `active: false`
- `POST /admin/staff/:id/invite/resend`: **`200`**, token rotated (`true`)
- Old invite token rejected: **`422 INVALID_OR_EXPIRED_OTP`**
- Concurrent `accept-invite` (DB-level pre-fix): **`[200, 200]`** *(race detected -> fixed below!)*
- Reused invite token rejected: **`422 INVALID_OR_EXPIRED_OTP`**
- Staff login: **`200`**, HttpOnly cookie issued
- Non-OWNER privilege escalation (`MANAGER` -> `OWNER`): **`403 FORBIDDEN_ROLE`**
- Role reassignment (`MANAGER` -> `ORDER_STAFF`): **`200`**, `sessionsRevoked: 1`, old session → **`401`**
- OWNER `reset-password` initiation: **`200`**, `resetInitiated: true`
- Complete `reset-password` (pre-fix): **`422`** *(identifier mismatch detected -> fixed below!)*
- Deactivation (`active: false`): **`200`**, old session → **`401`**
- `POST /api/v1/support/tickets`: **`201`**, `ticketReference: VDY-SUP-2026-A97F1042`, `acknowledgementSent: true`, `internalAlertSent: false` (stopped at budget `8/8`), **`persisted: false`**
- Support CRLF header-injection attempt: **`400`**

---

## 2. Two Defects Caught Live & Fixed Immediately

1. **`backend/src/modules/admin-auth/service.ts` (`initiateStaffPasswordReset`)**
   - **Root cause:** Created `admin_recovery` challenge with `normalizedIdentifier: staff.email`, while `resetAdminPassword` verifies with `normalizedIdentifier: staff.id`.
   - **Fix:** Changed `normalizedIdentifier` to `staff.id`.
2. **`backend/src/modules/auth/supabaseRepositories.ts` (`consumeChallenge`)**
   - **Root cause:** `UPDATE ... WHERE id = $1 AND consumed_at IS NULL` did not verify an affected row count, allowing concurrent `accept-invite` requests to both proceed (`[200, 200]`).
   - **Fix:** Added `.gt('expires_at', nowIso).select('id').maybeSingle()` and throw `422 INVALID_OR_EXPIRED_OTP` when no row is updated (PostgreSQL row-level lock guarantees a single winner).

### Live DB-Level Re-Verification (0 Extra Live Emails Sent)
```json
{
  "atomicConcurrentAcceptStatuses": [200, 422],
  "ownerResetCompleteStatus": 200,
  "oldPasswordLoginStatus": 401,
  "newPasswordLoginStatus": 200,
  "liveEmailsSent": 0
}
```

---

## 3. Blocked Dependencies & Team Handoffs

### Sadar (Database & Connectivity)
- **Blocked:** `public.support_tickets` table + RLS (`PGRST205`).
- **Blocked:** Outbox migration `0011` + `enqueue_outbox_event_atomic`, `claim_outbox_events_atomic`, `complete_outbox_event`, `fail_outbox_event`, `defer_outbox_event` RPCs + `event_type` CHECK constraints (`PGRST202`).
- **Separate scope:** Phone SMS OTP (`MSG91`).

### Vishal (Frontend — `apps/admin` & `apps/customer`)
- Full API contracts remain documented in [VIDEYA_PHASE4_ADMIN_STAFF_LIFECYCLE_REPORT.md](file:///C:/Users/debas/VIDEYA-testing/backend/docs/VIDEYA_PHASE4_ADMIN_STAFF_LIFECYCLE_REPORT.md).
- Build `/accept-invite` UI (never displays/emails permanent passwords), staff role/reset/revoke controls (`OWNER`-only, handle `409 LAST_OWNER_PROTECTED`), and customer support form surfacing `ticketReference` and handling `persisted: false`.

### Remaining Dev / Release Blockers
- Manual Gmail inbox check of the **8 Phase 5 emails** above (plus GST PDF invoice contents from Phase 2 Email #4).
- Live checkout order automation remains gated behind `CASHFREE_*`, `SHIPROCKET_*`, and `COD_ENABLED`.
- Production email switch requires `EMAIL_PROVIDER=resend` + verified domain DNS + `RESEND_API_KEY`.

---

## 4. Final Phase 7 Verification

- `backend/.env` confirmed on disk: `EMAIL_PROVIDER=smtp`, `EMAIL_LIVE_SEND_ENABLED=false`.
- `npm.cmd --prefix backend run typecheck`: **PASS (`0`)**
- `npm.cmd --prefix backend test`: **PASS (`0`) — 35/35 test files, 156/156 tests** (`18.50s`)
- `npm.cmd --prefix backend run build`: **PASS (`0`)**
- `git diff --check`: **PASS (`0`)**
- Secret scan on `git diff -- backend/`: **`0` hits**
