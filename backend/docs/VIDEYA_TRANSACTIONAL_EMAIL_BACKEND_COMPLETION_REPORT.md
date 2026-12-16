# VIDEYA V1.0 — Transactional Email Backend Completion Report (Resend)

**Branch:** `backend`
**Starting Baseline Commit:** `2ec33246919e94bc50368a2215f7176550abf1bd`
**Implementation Commit:** `3e96a67e45b0af392ce476ea8ade8d1b0ddf8930`
**Runtime Verified:** Node.js `v24.18.0` (`>= 22.18`)
**Reference Spec:** `origin/testing:docs/DEV_TRANSACTIONAL_EMAIL_HANDOVER.md` (`8c3c1ed9cc739025d4d491b5d5e664e204f8092d`)

---

## 1. Executive Summary & Delivery Mode Distinction

All applicable V1.0 backend transactional email workflows, zero-dependency PDF GST invoice attachments, responsive VIDEYA-branded HTML/text templates, outbox relay enhancements, idempotency deduplication, retry safety, and Admin operational/dead-letter alerting have been implemented and verified on the `backend` branch exclusively inside `backend/`.

**Strict Verification Mode Distinction:**
- **Automated & Mocked Provider Verification (EXECUTED & PASSED):** All TypeScript checks, production build, and **32 test files / 141 automated tests** passed on `v24.18.0` using mocked Resend HTTP transport (`RESEND_BASE_URL` mock `fetch` + `sendTransactionalEmail` test doubles, including Resend sandbox test addresses `delivered@resend.dev` and `onboarding@resend.dev`).
- **Live Resend Inbox Delivery QA (NOT YET EXECUTED):** Zero live Resend API calls or real email inbox deliveries were triggered during this task because live `RESEND_API_KEY` credentials belong to Sadar (`integrations/`) and verified custom domain DNS (`SPF`/`DKIM`/`DMARC`) belongs to Vishal.

---

## 2. Previously Implemented Functionality (Baseline `2ec33246`)

From `2ec33246919e94bc50368a2215f7176550abf1bd` + `integrations/notifications/client.ts` (`ResendMsg91NotificationAdapter` inspected read-only on `origin/testing`):
1. **Customer Contact Verification OTP:** `CustomerAuthService.registerCustomer` (`POST /api/v1/auth/register`) -> `sendCustomerContactVerification` (Resend Email + MSG91 SMS).
2. **Customer & Admin Password Recovery:** `CustomerAuthService.requestPasswordRecovery` (`POST /api/v1/auth/forgot-password`) -> `sendCustomerRecoveryOtp`; `AdminAuthService.requestAdminRecovery` (`POST /api/v1/admin/auth/recover`) -> `sendAdminRecoveryNotice`.
3. **Admin Staff Invitation:** `AdminAuthService.inviteStaff` (`POST /api/v1/admin/staff/invite`) -> `sendAdminStaffInvite`.
4. **Prepaid Order Confirmation Outbox (SQL-only):** SQL `reconcile_cashfree_payment_atomic` inserted `order_confirmed` rows into `public.outbox_events`, dispatched by `OutboxRelayWorker` via `sendOrderConfirmedNotice` (plain/simple summary without PDF invoice attachment).
5. **Refund-Required / Duplicate Payment Ops Alerts:** `OutboxRelayWorker` dispatched `order_refund_required` and `duplicate_payment_refund_required` to `OPS_ALERT_EMAIL` via `sendOrderRefundRequiredNotice`.
6. **Delivery OTP & Delivery Confirmation SMS:** `DeliveryOtpService` called MSG91-only `sendDeliveryOtp` and `sendDeliveryConfirmedNotice`.

---

## 3. Newly Completed Functionality

### A. Resend Adapter Compatibility & Config (`backend/src/config/env.ts`, `auth/ports.ts`, `notifications/resendTransport.ts`, `integrations/providerLoader.ts`)
- Added optional env configuration with safe defaults: `SUPPORT_EMAIL` (default `videyastore@gmail.com`), `CUSTOMER_APP_URL` (default `http://localhost:5173`), `ADMIN_APP_URL` (default `http://localhost:5174`), plus existing `RESEND_BASE_URL` override.
- Extended `NotificationDispatcherPort` (`backend/src/modules/auth/ports.ts`) with optional `sendTransactionalEmail(payload: TransactionalEmailPayload): Promise<TransactionalEmailResult>` carrying `replyTo`, `idempotencyKey`, `attachments` (`filename`, `contentBase64`, `contentType`), and `tags` while keeping all 8 legacy methods unchanged.
- Upgraded `bridgeNotificationAdapter` (`backend/src/integrations/providerLoader.ts`) to delegate `sendTransactionalEmail` to Sadar's `integrations/notifications` adapter if present, or fall back seamlessly to `sendResendTransactionalEmail` (`POST ${resendBaseUrl}/emails` via native `fetch` with `Authorization: Bearer`, `Idempotency-Key`, bounded timeout, max 1 idempotent transient retry, strict email checks, and secret/OTP/PII redaction).
- Retained **Resend HTTPS REST only** (zero SMTP / `nodemailer`).

### B. Zero-Dependency PDF 1.4 GST Invoice Engine (`backend/src/modules/orders/invoicePdf.ts`)
- Added `generateGstInvoicePdfBuffer(invoice, options)` and `buildOrderInvoiceDtoForDocument(order)` using pure PDF Type 1 fonts (`Helvetica` / `Helvetica-Bold`, `/WinAnsiEncoding`), computing exact `xref` byte offsets, handling parenthesis/backslash escaping, supporting multi-page line-item overflow, and itemizing Seller GSTIN, Place of Supply, HSN codes, intra-state CGST+SGST or inter-state IGST, discounts, shipping/handling, and grand totals.
- Existing JSON endpoint `GET /api/v1/customer/orders/:orderId/invoice` remains 100% backward-compatible.

### C. Responsive VIDEYA Branded Template Engine (`backend/src/modules/notifications/templates.ts`)
- Built 19 XSS-escaped (`escapeHtml`), URL-sanitized (`http://`/`https://` only via `sanitizeActionUrl`) editorial templates (`max-width:600px` HTML + plain-text `text` fallback + `videyastore@gmail.com` support footer):
  1. `welcome`
  2. `email_verification_otp` (supports initial & profile email-change verification)
  3. `password_recovery`
  4. `password_changed`
  5. `account_security_alert`
  6. `order_confirmed` (COD provisional & Prepaid finalized GST invoice PDF attachments)
  7. `payment_confirmed`
  8. `order_cancelled`
  9. `order_packed_shipped`
  10. `order_out_for_delivery` (doorstep OTP reminder without ever leaking raw OTPs)
  11. `order_delivered`
  12. `return_requested`
  13. `return_decision` (approved/rejected + escaped rejection reason)
  14. `return_pickup_scheduled`
  15. `refund_initiated`
  16. `refund_completed`
  17. `admin_new_order_alert`
  18. `admin_failed_email_alert`
  19. `admin_operational_security_alert`

### D. Complete V1.0 Workflow Coverage Matrix (All Newly Wired Flows)

| Workflow | Trigger Location(s) | Email Behavior & Idempotency Key |
|---|---|---|
| Welcome Email | `CustomerAuthService.verifyContactWithOtp` | Sent once after contact verification (`welcome:${customerId}`) |
| Email Change Re-Verification OTP | `CustomerProfileService.updateProfile` | Issues fresh `contact_verify` OTP & dispatches Resend OTP email when `email` changes |
| Password Changed Notice | `CustomerAuthService.resetPasswordWithOtp`, `AdminAuthService.resetAdminPassword` | Non-blocking security notice (`pwd-changed:${portal}:${actorId}:${timestamp}`) |
| Account Security Alerts | Customer/Admin failed-login lockout + `AdminAuthService.updateStaffStatus` deactivation | Notifies affected user + `OPS_ALERT_EMAIL` (`cust-lockout:...`, `adm-lockout:...`, `adm-deactivated:...`) |
| COD & Prepaid Order Confirmation + PDF GST Invoice | `CheckoutService` (COD) + `OutboxRelayWorker` (`order_confirmed` prepaid) | Attaches `VIDEYA-Invoice-*.pdf` (`application/pdf`) + notifies `OPS_ALERT_EMAIL` (`admin-new-order:${orderId}`) |
| Order Cancellation | `OrderService.cancelCustomerOrder`, `AdminOrdersService.cancelOrder`, `expireStalePendingOrders`, Shiprocket `rto` | Customer cancellation email (`order-cancelled:${orderId}`) |
| Packed & Shipped Updates | `AdminOrdersService.transitionOrderStatus`, `createOrGetShipment`, Shiprocket `in_transit` webhook | Courier + AWB + safe tracking CTA (`shipment-status:${orderId}:${milestone}:${awb}`) |
| Out for Delivery | Shiprocket `out_for_delivery` webhook + `DeliveryOtpService.issueOrResendDeliveryOtp` | Customer doorstep reminder (`shipment-status:${orderId}:out_for_delivery:${awb}`; never includes/logs raw OTP) |
| Delivery Confirmation | `DeliveryOtpService.verifyDeliveryOtpByCourier` + Shiprocket `delivered` webhook | Deduplicated email companion alongside existing SMS (`order-delivered:${orderId}`) |
| Return Requested / Approved / Rejected / Pickup | `ReturnsService.createReturnRequest`, `approveReturn`, `rejectReturn`, `initiateReturnPickup`, `processReturnPickupWebhook` | Customer emails with sanitized reasons/AWBs (`return-requested:${id}`, `return-decision:${id}:${decision}`, `return-pickup:${id}:${status}:${awb}`) |
| Refund Initiated & Completed | `AdminOrdersService.refundOrder`, `ReturnsService.processReturnRefund`, `reconcilePendingReturnRefund`, `PaymentService.processCashfreeWebhook` (strictly post-settlement hook; zero Cashfree reconciliation/gateway modifications) | Deduplicated refund notices (`refund-initiated:${refundId}`, `refund-completed:${refundId}`) |
| Admin New Order, Low Stock, RTO & Dead-Letter Alerts | `CheckoutService`/`OutboxRelayWorker`, `AdminInventoryService.adjustVariantStock`, `AdminOrdersService.processShiprocketWebhook`, `OutboxRelayWorker.processEvent` (`dead_letter`) | Dispatched to `OPS_ALERT_EMAIL`; failed-email alerts carry sanitized errors + strict anti-recursion guard (`admin_failed_email_alert` never self-alerts) |

### E. Outbox Expansion & Failure Isolation (`backend/src/modules/outbox/**`, `notifications/transactionalEmailService.ts`)
- Expanded `OutboxAggregateType` and `OutboxEventType` cleanly; added `OutboxRepositoryPort.enqueueEvent` + `InMemoryOutboxRepository` + `SupabaseOutboxRepository.enqueueEvent` (`enqueue_outbox_event_atomic` RPC with clean fallback `{ enqueued: false, unsupportedBySchema: true }` if migration `0011` is not yet applied).
- Preserved `OutboxRelayWorker` `NOTIFICATION_SERVICE_UNCONFIGURED` deferral without burning attempts and wired `dead_letter` alerting.
- Wrapped every non-OTP notification hook inside `try/catch` / `sendDirectSafely` so Resend failures never break business transactions.

---

## 4. Pending / Deferred Functionality

1. **Customer Account Deletion Confirmation (Deferred V1.1):** Self-service account deletion/erasure endpoints do not exist in V1.0 customer/profile routes and were intentionally NOT invented.
2. **Replacement / Exchange Order Creation & Dispatch Updates (Deferred V1.1):** V1.0 `ReturnsService` records exchange preference (`requestedExchangeSize`), but full replacement order/shipment creation does not exist in V1.0 and was intentionally NOT invented.
3. **Marketing / Promotional Broadcasts & Support Ticket Queue (P2):** Out of V1.0 scope.
4. **Live Resend Delivery QA:** Pending Sadar's `integrations/notifications` update + API credentials and Vishal's Resend custom domain verification.

---

## 5. Test Results & Verification Evidence

| Check | Result | Scope & Mode |
|---|---|---|
| `node -v` | `v24.18.0` | Verified locally on `backend` |
| `npm --prefix backend run typecheck` | **PASS (exit 0)** | Strict TypeScript `--noEmit` across all `src/` & `tests/` |
| `npm --prefix backend run build` | **PASS (exit 0)** | Full ESM production compilation to `dist/` |
| `npm --prefix backend test` | **PASS — 32/32 files, 141/141 tests** | Existing 29 files (130 tests) + 3 new email/PDF suites (11 tests), **Mocked Resend HTTP / test doubles ONLY (zero live emails sent)** |

**New Dedicated Suites Created:**
- `backend/tests/invoicePdf.test.ts` (3 tests): PDF 1.4 structure, `xref` byte offsets, Seller GSTIN, HSN, intra-state CGST+SGST, inter-state IGST, multi-page pagination, and COD provisional summary PDF.
- `backend/tests/transactionalEmailTemplates.test.ts` (2 tests): All 19 HTML + plain-text templates, `videyastore@gmail.com` footer, HTML XSS neutralization, and `javascript:`/`data:` URL sanitization.
- `backend/tests/transactionalEmailWorkflows.test.ts` (6 tests): Resend REST transport + `Idempotency-Key` retry + secret redaction + `delivered@resend.dev`/`onboarding@resend.dev` validation, `providerLoader` bridge, full Auth/Security triggers, full COD/Prepaid Checkout + Invoice PDF + Shipped + Out-for-Delivery (no OTP leak) + Delivery dedup + Returns + Refunds + Low-stock Ops alerts, `InMemoryOutboxRepository` dead-letter + anti-recursion guard, and Resend-outage transaction survival.

---

## 6. Required Environment Variables (`backend/.env`)

```dotenv
# Notifications — Resend & Support Contact
RESEND_API_KEY=<resend-api-key>
RESEND_FROM_EMAIL=VIDEYA <noreply@yourdomain.com>
SUPPORT_EMAIL=videyastore@gmail.com
OPS_ALERT_EMAIL=ops-alerts@yourdomain.com
CUSTOMER_APP_URL=https://www.yourdomain.com
ADMIN_APP_URL=https://admin.yourdomain.com
# Optional Resend endpoint/timeout overrides (default https://api.resend.com, 8000ms)
# RESEND_BASE_URL=https://api.resend.com
# NOTIFICATION_TIMEOUT_MS=8000
```

---

## 7. Sadar's Integration & Database Requirements

### A. `integrations/notifications/` TypeScript Updates
1. Extend `sendResendEmail` in `integrations/notifications/client.ts` to forward optional `reply_to`, `attachments` (`Array<{ filename: string; content: string; content_type?: string }>`), and `tags` to `POST ${resendBaseUrl}/emails`.
2. Implement `sendTransactionalEmail` matching Dev's port in `backend/src/modules/auth/ports.ts`:
   ```ts
   sendTransactionalEmail?(payload: {
     to: string;
     subject: string;
     html: string;
     text: string;
     replyTo?: string;
     idempotencyKey?: string;
     attachments?: Array<{ filename: string; contentBase64: string; contentType: string }>;
     tags?: Array<{ name: string; value: string }>;
   }): Promise<{ provider: 'resend'; messageId: string | null; delivered: boolean; deduplicated?: boolean }>;
   ```
3. Add a Resend email companion fallback in `sendDeliveryConfirmedNotice` when MSG91 SMS template is unset (note: `backend` `DeliveryOtpService` already dispatches `order_delivered` via `TransactionalEmailService` without failing if MSG91 SMS is omitted).

### B. Suggested SQL Migration `0011` (`supabase/migrations/`) for Full Outbox Durability
Until Sadar ships migration `0011`, `SupabaseOutboxRepository.enqueueEvent` detects missing RPC / pre-0011 `CHECK` constraints cleanly and falls back to direct retry-safe Resend dispatch. To persist ALL lifecycle email events in PostgreSQL outbox:
1. Widen `public.outbox_events` `CHECK` constraints:
   - `aggregate_type IN ('order', 'payment', 'customer', 'return', 'shipment', 'admin_alert')`
   - `event_type IN ('order_confirmed', 'order_refund_required', 'duplicate_payment_refund_required', 'customer_welcome', 'customer_password_changed', 'admin_password_changed', 'account_security_alert', 'payment_confirmed', 'order_cancelled', 'order_packed_shipped', 'order_out_for_delivery', 'order_delivered', 'return_requested', 'return_decision', 'return_pickup_update', 'refund_initiated', 'refund_completed', 'admin_new_order_alert', 'admin_operational_security_alert')`
2. Add `SECURITY DEFINER` RPC (executable strictly by `service_role`):
   ```sql
   CREATE OR REPLACE FUNCTION public.enqueue_outbox_event_atomic(
     p_aggregate_type text,
     p_aggregate_id text,
     p_event_type text,
     p_dedup_key text,
     p_payload jsonb,
     p_max_attempts integer DEFAULT 5
   ) RETURNS TABLE(enqueued boolean, deduplicated boolean, event_id uuid)
   ```
   Using `INSERT ... ON CONFLICT (dedup_key) DO NOTHING RETURNING id` so replay returns `{ enqueued: false, deduplicated: true }`.
3. Optionally update `create_order_with_reservations` (`202612110004`) to insert `order_confirmed` into `public.outbox_events` when `p_payload->>'paymentMethod' = 'cod'` (note: avoid double-sending if `CheckoutService` already enqueues with identical `dedup_key`: `'order_confirmed:' || v_order_id`).

---

## 8. Vishal's Domain, DNS & Hosting Requirements

1. **Custom Sending Domain in Resend:** Purchase/select production domain (e.g., `videya.shop`), add it inside Resend Dashboard -> **Domains**, and configure exact DNS records (`SPF`, `DKIM` TXT records, and `DMARC` policy).
2. **Sender & Reply-To Alignment:** Configure `RESEND_FROM_EMAIL` on the verified domain (e.g., `VIDEYA <noreply@videya.shop>`), keep `SUPPORT_EMAIL=videyastore@gmail.com` for `reply_to` and email footers, and assign `OPS_ALERT_EMAIL` to the operations mailbox.
3. **Production App Links:** Set `CUSTOMER_APP_URL` and `ADMIN_APP_URL` in staging/production backend hosting env to the live Vercel Customer and Admin HTTPS origins so CTA links inside emails resolve to production portals.

---

## 9. Changed & Added Files (Strictly Under `backend/`)

### Modified (24 files)
- `backend/.env.example`
- `backend/src/config/env.ts`
- `backend/src/integrations/providerLoader.ts`
- `backend/src/modules/admin-auth/{routes.ts,service.ts}`
- `backend/src/modules/admin-inventory/service.ts`
- `backend/src/modules/admin-orders/service.ts`
- `backend/src/modules/auth/ports.ts`
- `backend/src/modules/checkout/service.ts`
- `backend/src/modules/customer-auth/{routes.ts,service.ts}`
- `backend/src/modules/customer-profile/{routes.ts,service.ts}`
- `backend/src/modules/delivery-otp/service.ts`
- `backend/src/modules/orders/{routes.ts,service.ts}`
- `backend/src/modules/outbox/{ports.ts,supabaseRepository.ts,types.ts,worker.ts}`
- `backend/src/modules/payments/{routes.ts,service.ts}`
- `backend/src/modules/returns/service.ts`
- `backend/src/routes/index.ts`

### Newly Added (9 files)
- `backend/src/modules/notifications/resendTransport.ts`
- `backend/src/modules/notifications/templates.ts`
- `backend/src/modules/notifications/transactionalEmailService.ts`
- `backend/src/modules/orders/invoicePdf.ts`
- `backend/src/modules/outbox/inMemoryRepository.ts`
- `backend/tests/invoicePdf.test.ts`
- `backend/tests/transactionalEmailTemplates.test.ts`
- `backend/tests/transactionalEmailWorkflows.test.ts`
- `backend/docs/VIDEYA_TRANSACTIONAL_EMAIL_BACKEND_COMPLETION_REPORT.md`

---

## 10. GitHub Branch, Commit Metadata & Remaining Blockers

- **Target Branch:** `backend` (`refs/heads/backend` ONLY; `testing`, `database`, `main`, and frontend branches untouched).
- **Verified Code & Test Commit SHA:** `3e96a67e45b0af392ce476ea8ade8d1b0ddf8930` (`feat(backend): complete V1.0 Resend transactional email workflows, PDF GST invoices, and outbox reliability`), followed immediately by this documentation report commit on `backend`.
- **Remaining Blockers Before Live Production Emails:**
  1. Sadar to deploy migration `0011` (`outbox_events` constraint widening + `enqueue_outbox_event_atomic` RPC) and `integrations/notifications` `sendTransactionalEmail` + `attachments`/`replyTo` update, plus supply live `RESEND_API_KEY` on backend host.
  2. Vishal to verify the sending domain DNS records (`SPF`/`DKIM`/`DMARC`) in Resend and supply final `RESEND_FROM_EMAIL`, `OPS_ALERT_EMAIL`, `CUSTOMER_APP_URL`, and `ADMIN_APP_URL` values.
