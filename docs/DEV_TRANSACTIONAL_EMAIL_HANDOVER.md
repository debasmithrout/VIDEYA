# VIDEYA — Dev Transactional Email & Notification Audit Handover

**Baseline Branch:** `testing`  
**Inspected Adapters & Modules:**
- `integrations/notifications/client.ts` (`ResendMsg91NotificationAdapter`)
- `integrations/notifications/types.ts` (`NotificationDispatcherPort`)
- `backend/src/modules/auth/ports.ts`
- `backend/src/modules/customer-auth/service.ts`
- `backend/src/modules/customer-profile/service.ts`
- `backend/src/modules/orders/routes.ts` (`GET /customer/orders/:orderId/invoice`)
- `backend/src/modules/admin-orders/service.ts`
- `backend/src/modules/delivery-otp/service.ts`
- `backend/src/modules/returns/service.ts`
- `backend/src/modules/outbox/worker.ts` & `backend/src/modules/outbox/types.ts`

---

## 1. Architecture Decision: Retain & Extend Resend HTTPS REST Adapter

Keep `ResendMsg91NotificationAdapter` (`POST ${resendBaseUrl}/emails` with `Authorization: Bearer ...` and `Idempotency-Key` support). Do **not** replace it with a custom SMTP/`nodemailer` client unless an explicit technical requirement demands SMTP relay later.

---

## 2. Currently Implemented Notification Methods (Verified)

| Capability | Provider Path | Caller / Status |
|---|---|---|
| Customer Contact Verification OTP | Resend Email + MSG91 SMS | `customer-auth/service.ts` (`registerCustomer`) |
| Customer Password Recovery OTP | Resend Email OR MSG91 SMS | `customer-auth/service.ts` (`requestPasswordRecovery`) |
| Admin Password Recovery Notice | Resend Email | `admin-auth/service.ts` |
| Admin Staff Invitation Notice | Resend Email | `admin-auth/service.ts` |
| Order Confirmed Notice | Resend Email (HTML/Text, fallback MSG91 SMS) | `outbox/worker.ts` (`order_confirmed`) |
| Order / Duplicate-Payment Refund Alert | Resend Email to `OPS_ALERT_EMAIL` (fallback customer) | `outbox/worker.ts` |
| Delivery OTP Challenge | MSG91 SMS only (`sendDeliveryOtp`) | `delivery-otp/service.ts` |
| Delivery Confirmed Notice | MSG91 SMS only (`sendDeliveryConfirmedNotice`) | `delivery-otp/service.ts` |

---

## 3. Confirmed Missing Functionality — Launch-Critical Transactional Emails (Priority P1 for Dev)

1. **Welcome Email After Account Verification:**
   - Currently `registerCustomer()` sends only an OTP verification email (`sendCustomerContactVerification`). No welcome/onboarding email is sent when verification succeeds (`verifyContactWithOtp`) or on social/verified completion.
2. **Password Changed & Security Event Notification:**
   - `resetPasswordWithOtp()` (`customer-auth/service.ts:267-300`) updates the password via `identityProvider.updatePassword` without sending a confirmation security notice to the customer's verified email address.
3. **Shipping & Tracking Update Emails (Warehouse Dispatch + Webhook Milestones):**
   - `AdminOrdersService` (`admin-orders/service.ts:77-86`) has no `notifications` or `outbox` dependency. Creating/manifesting a Shiprocket shipment (`POST /admin/shipping/manifest`, `POST /admin/orders/:id/fulfill`) and processing Shiprocket status webhooks (`in_transit`, `out_for_delivery`, `rto`) do not dispatch customer tracking emails.
4. **Delivery Confirmation Email Fallback / Companion:**
   - `DeliveryOtpService` (`delivery-otp/service.ts:435-447`) invokes `sendDeliveryConfirmedNotice`, which in `ResendMsg91NotificationAdapter` dispatches only via MSG91 SMS (`client.ts:521-537`) and throws if MSG91 template is unset — no email receipt path exists for delivered orders.
5. **Return & Refund Customer Lifecycle Emails:**
   - `ReturnsService` (`returns/service.ts:52-64`) has no `notifications` or `outbox` dependency. Customer actions/admin transitions (return requested, approved, rejected with reason, pickup scheduled, refund initiated, refund completed/closed) do not enqueue customer notification emails; only ops-targeted `order_refund_required` outbox alerts exist today.
6. **Invoice PDF Attachment Support in Resend Payload (`attachments`):**
   - `ResendMsg91NotificationAdapter.sendResendEmail` (`client.ts:181-187`) submits `{ from, to, subject, html, text }` without Resend's `attachments` array, and `orders/routes.ts` exposes only an authenticated JSON invoice summary (`GET /customer/orders/:orderId/invoice`), with no server-side PDF generator/attachment on order confirmation or delivery emails.
7. **Account Deletion / Erasure Request & Confirmation Notice:**
   - No customer self-service account deletion/erasure route exists in `customer-auth/routes.ts` or `customer-profile/routes.ts`, nor a confirmation email trigger when deletion completes.

---

## 4. Launch-Nice-to-Have / Post-Launch Email Improvements (Priority P2 — Separate from Critical Path)

1. **Customer Support Acknowledgement / Ticket Thread Emails:** No customer support ticket creation endpoint or auto-acknowledgement email exists in backend modules yet; direct mailbox routing (`OPS_ALERT_EMAIL` / support address) can bridge initial launch until an in-app ticket queue is added.
2. **Promotional Consent Flag & One-Click Unsubscribe (`List-Unsubscribe`):** Zero promotional email campaign endpoints or `List-Unsubscribe` / `marketing_opt_in` preference synchronization exist in `integrations/notifications/client.ts` or customer profile routes. Must remain separate from mandatory transactional email flows and must require explicit opt-in + RFC 8058 unsubscribe headers before any marketing broadcast is enabled.

---

## 5. Recommended Dev Implementation Pattern

- Extend `OutboxEventType` (`backend/src/modules/outbox/types.ts`) and `OutboxRelayWorker` (`backend/src/modules/outbox/worker.ts`) for durable asynchronous delivery of shipping, return/refund, security, and invoice-attached emails with `dedupKey` idempotency.
- Inject `NotificationDispatcherPort` / `OutboxRepositoryPort` into `AdminOrdersService`, `ReturnsService`, and `CustomerAuthService` security hooks without coupling transactional order/return commits to synchronous external HTTP timeouts.
- Support optional `attachments?: Array<{ filename: string; content: string }>` on `sendResendEmail` (`integrations/notifications/client.ts`) while keeping Resend `Idempotency-Key` headers intact.
