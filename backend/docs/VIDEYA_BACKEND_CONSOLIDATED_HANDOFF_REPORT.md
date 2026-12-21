# VIDEYA — Backend Consolidated Handoff Report

**Date:** 2026-12-21  
**Active Branch:** `fix/be-gst-invoice-pdf-layout`  
**Live Email Safety:** `EMAIL_LIVE_SEND_ENABLED=false` verified on disk in `backend/.env`  
**Scope:** Backend-only (`backend/`). Zero changes to `apps/`, `supabase/`, `integrations/`, or root `docs/`.

---

## 1. Verified Remote Branches & PR Merge Order

Verified directly via `git ls-remote --heads origin`:

| Branch | Verified Remote SHA | Role | Ancestry / Order |
| --- | --- | --- | --- |
| `testing` | `6752ac36dcd3c9ba9fe61c40b78ea93b3325a998` | Integration base | Base branch |
| `feat/be-google-smtp-local-testing` | `d49ac218d8e4045b8278250a6c997f9435bb1106` | Google SMTP, Customer Auth OTP wiring, Support module, Admin Staff Lifecycle, Phase 2–5.1 reports (`23/23` Gmail verified) | **Merge #1** → `testing` |
| `fix/be-gst-invoice-pdf-layout` | *(this commit — see git push output)* | GST PDF layout/overlap fix, terminology, state codes, `TEST INVOICE` banner, shipping reconciliation test, visual verification | **Merge #2** → `testing` (descendant of SMTP branch) |
| `fix/be-gst-inclusive-rounding` | `ed76b1bdffc3d9b3596309e8d2d59f16239d04ad` | Independent GST rounding branch | **Merge #3** → `testing` (independent; coordinate if CA approves exact-paise display) |

*No branches were merged into `testing` or `main`.*

---

## 2. Final GST Shipping Discrepancy Audit

- **Question:** Why did synthetic `02-inter-state-shipping-test.pdf` show `Shipping & Handling Fees: INR 200.00` while `GRAND TOTAL` remained `INR 12,500.00`?
- **Verdict:** **Inconsistent synthetic scratch fixture only** — **NOT** a backend billing or invoice DTO defect.
  - `backend/src/modules/checkout/service.ts` lines `567–573` (quote) and `808–813` (order submit) correctly compute:
    - `shippingFeesPaise = deliveryFeePaise + packagingFeePaise + otherChargesPaise`
    - `finalPayablePaise = gstSummary.totalWithTaxPaise + shippingFeesPaise`
  - Added regression test in `backend/tests/invoicePdf.test.ts` computing inter-state GST via `GstCalculationService` + shipping (`12,500 + 200 = 12,700`) and verifying the PDF prints `INR 200.00` and `INR 12,700.00`.
- **Shipping Tax Policy Observed (Open for CA Approval):** Current `CheckoutService` runs `GstCalculationService` on **product lines only** and adds delivery/packaging/other fees after tax calculation. Whether shipping/packaging charges require composite-supply GST apportionment requires CA confirmation.

---

## 3. Monetary Display Policy Recommendation (Open for CA Approval)

- `OrderRecord` already stores **exact integer paise**:
  - Example (`MRP 14,000 - catalog 1,000 - coupon 500 = 12,500`, `12%` inclusive intra-state):
    - `taxableAmountPaise = 1,116,071` (`INR 11,160.71`)
    - `cgstPaise = 66,964` (`INR 669.64`)
    - `sgstPaise = 66,965` (`INR 669.65`)
    - **Sum = `1,250,000` (`INR 12,500.00`, 0 paise drift)**
- Independent whole-rupee rounding (`paiseToRoundedInr`) displays `11,161 + 670 + 670 = 12,501` (`+₹1` display drift).
- **Recommendation:** Switch invoice display formatting in `buildOrderInvoiceDtoForDocument()` to preserve **exact 2-decimal paise amounts (`paise / 100`)** — eliminating the `₹1` discrepancy without altering `GstCalculationService` business logic.
- **Status:** **NOT changed yet** — explicitly open pending CA approval of statutory rounding policy, HSN classifications, and GST rates.

---

## 4. Consolidated Achievements & Regression Baseline

- **Manual Gmail Inbox Verification:** **23/23** emails received (`1` initial welcome + `13` Phase 2 + `8` Phase 5 + `1` isolated internal support alert `VDY-SUP-2026-911F12E5`).
- **Live Bugs Caught & Fixed:**
  1. `providerLoader.ts` / `transactionalEmailService.ts`: routed auth OTP/recovery/invite/transactional emails through configured SMTP router when `EMAIL_PROVIDER=smtp`.
  2. `admin-auth/service.ts`: fixed missing `staff_invite:` hash prefix in `revokeStaffInvite` and fixed `initiateStaffPasswordReset` using `staff.email` instead of `staff.id`.
  3. `auth/supabaseRepositories.ts`: made `consumeChallenge` conditionally atomic (`consumed_at IS NULL AND expires_at > now() RETURNING id`), proven `[200, 422]` under concurrent live DB requests.
  4. `orders/invoicePdf.ts`: eliminated SGST/Grand Total overlap, dynamic summary height, `Taxable Value (Excluding GST)` label, state codes, readable IST date, `TEST INVOICE` banner, `Page X of Y` numbering.
- **Automated Regression Suite:** **36/36 test files, 163/163 tests PASS** (`typecheck=0`, `build=0`, `git diff --check=0` — see latest run output).

---

## 5. Vishal — Frontend API Integration Requirements (`apps/admin` & `apps/customer`)

| Method & Path | Permission | Body | Success | Key Error Codes |
| --- | --- | --- | --- | --- |
| `POST /api/v1/admin/staff/invite` | `OWNER` + `staff:write` | `{ name, email, role }` | `201 { staffId, email, role, inviteSent }` | `401`, `403`, `409 STAFF_EXISTS`, `503` |
| `POST /api/v1/admin/auth/accept-invite` | Public (`8/win`) | `{ email, inviteToken, newPassword }` | `200 { message, staffId, role }` | `400`, `404`, `409 STAFF_ALREADY_ACTIVE`, `422 INVALID_OR_EXPIRED_OTP`, `429` |
| `POST /api/v1/admin/staff/:staffId/invite/resend` | `OWNER` + `staff:write` | *(none)* | `200 { staffId, email, role, inviteSent }` | `401`, `403`, `404`, `409 STAFF_ALREADY_ACTIVE`, `503` |
| `POST /api/v1/admin/staff/:staffId/invite/revoke` | `OWNER` + `staff:write` | *(none)* | `200 { staffId, inviteRevoked }` | `401`, `403`, `404`, `409 STAFF_ALREADY_ACTIVE` |
| `POST /api/v1/admin/staff/:staffId/reset-password` | `OWNER` + `staff:write` | *(none)* | `200 { staffId, resetInitiated, sessionsRevoked }` | `400`, `401`, `403`, `404`, `503` |
| `PATCH /api/v1/admin/staff/:staffId/role` | `OWNER` + `staff:write` | `{ role }` (all 5 roles) | `200 { staff, sessionsRevoked }` | `401`, `403`, `404`, `409 LAST_OWNER_PROTECTED` |
| `POST /api/v1/admin/staff/:staffId/sessions/revoke` | `OWNER` + `staff:write` | *(none)* | `200 { staffId, sessionsRevoked }` | `401`, `403`, `404` |
| `PATCH /api/v1/admin/staff/:staffId/status` | `OWNER` + `staff:write` | `{ active: boolean }` | `200 AdminStaffSummary` | `400`, `401`, `403`, `404`, `409 LAST_OWNER_PROTECTED` |
| `POST /api/v1/support/tickets` | Public (`5/win`) | `{ name, email, category, subject, message, orderNumber? }` | `201 { ticketReference, category, acknowledgementSent, internalAlertSent, persisted, message }` | `400 VALIDATION_ERROR`, `429` |

---

## 6. Sadar — Database Migration & Atomic RPC Requirements (`supabase/migrations/`)

1. **`public.support_tickets` + RLS** (currently `PGRST205`):
   - `id`, `ticket_reference` (unique), `customer_id` (nullable FK → `customers.id`), `name`, `email`, `category`, `subject`, `message`, `order_number`, `status` (`'open'`), `ack_sent_at`, `alert_sent_at`, `created_at`, `updated_at`.
   - RLS: deny `anon`/`authenticated`; `service_role` only via backend.
2. **Outbox migration `0011`** (currently `PGRST202`):
   - RPCs: `enqueue_outbox_event_atomic`, `claim_outbox_events_atomic`, `complete_outbox_event`, `fail_outbox_event`, `defer_outbox_event`.
   - `UNIQUE (consumer_name, dedup_key)` on `outbox_consumer_receipts` (`service_role` only).
   - Extend `event_type` CHECK constraints for all 19 `OutboxEventType` values.
3. **Atomic final-`OWNER` protection RPCs:**
   - `set_admin_staff_role_atomic(p_staff_id, p_role)` & `set_admin_staff_active_atomic(p_staff_id, p_active)` using `FOR UPDATE` row lock on active `OWNER` rows.
4. **Separate scope:** Phone SMS OTP (`MSG91`).

---

## 7. Outstanding Production & Security Blockers

1. **CA Approval:** GST rates, HSN classifications, shipping fee tax treatment, legal seller address/GSTIN, and statutory rounding / 2-decimal paise display policy.
2. **Credential Rotation:** Rotate Google SMTP App Password and provider secrets before shared or production use.
3. **Production Email Switch:** `EMAIL_PROVIDER=resend` + DNS SPF/DKIM/DMARC + `RESEND_API_KEY`.
4. **Live Checkout Holds:** `CASHFREE_*`, `SHIPROCKET_*`, `COD_ENABLED`.
5. **Not Manually Tested on `VDY-SUP-2026-911F12E5`:** `Open Admin Center` CTA destination click-through & live reply-to routing.
