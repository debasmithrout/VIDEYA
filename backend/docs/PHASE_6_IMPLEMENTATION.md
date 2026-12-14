# VIDEYA Backend — Phase 6: Customer Post-Order Workflows Implementation

> **Note:** Historical summary written at Phase 6 completion. The authoritative database schema & RPC contracts reside in [`PHASE_4_DATABASE_HANDOFF.md`](file:///c:/Users/debas/VIDEYA/backend/docs/PHASE_4_DATABASE_HANDOFF.md), [`PHASE_5_DATABASE_HANDOFF.md`](file:///c:/Users/debas/VIDEYA/backend/docs/PHASE_5_DATABASE_HANDOFF.md), and [`PHASE_6_DATABASE_HANDOFF.md`](file:///c:/Users/debas/VIDEYA/backend/docs/PHASE_6_DATABASE_HANDOFF.md).

**Branch:** `backend`  
**Status:** Backend logic implemented & tested with in-memory repository doubles and fail-closed `503` runtime checks (awaiting Sadar's `supabase/` schema/RPC migrations & `integrations/notifications`/`shiprocket` live provider wiring).

---

## 1. Implemented Phase 6 Modules

1. **Returns & Refunds (`backend/src/modules/returns/`):**
   - `types.ts`, `stateMachine.ts`, `ports.ts`, `supabaseRepository.ts`, `service.ts`, `routes.ts`
   - Supports customer eligibility checks, partial & full multi-item returns, `ReturnPolicyPort` (fail-closed `503 RETURN_POLICY_NOT_CONFIGURED` when unconfigured), 13-state controlled lifecycle, reverse pickup boundary (`ShippingProviderPort.createReversePickup`), QC inspection outcomes (`restockablePassedQty`, `defectClaimPassedQty`, `rejectedDamagedQty`), sellable-only idempotent inventory restocking (`AdminInventoryRepositoryPort`), and `OWNER`-only Cashfree prorated refunds (`CashfreeHttpAdapter.initiateRefund`).
2. **Delivery OTP Verification (`backend/src/modules/delivery-otp/`):**
   - `types.ts`, `ports.ts`, `supabaseRepository.ts`, `service.ts`, `routes.ts`
   - Generates CSPRNG 6-digit OTPs, stores keyed HMAC-SHA256 digests via `OTP_HASH_SECRET`, dispatches solely through `NotificationDispatcherPort.sendDeliveryOtp`, enforces `60s` resend cooldown and `5`-attempt lockout, invalidates prior active OTPs on resend, blocks Customer self-confirmation, and verifies OTPs solely via signature-authenticated courier callbacks (`POST /api/v1/webhooks/delivery-otp/verify`), atomically advancing order status to `delivered`.
3. **Verified-Purchase Reviews & Moderation (`backend/src/modules/reviews/`):**
   - `types.ts`, `ports.ts`, `supabaseRepository.ts`, `service.ts`, `routes.ts`
   - Computes verified purchase strictly server-side from delivered, non-refunded, non-returned `order_items`, enforces one active review per `orderItemId`, rejects `<script>` / HTML injection, issues Cloudinary upload signatures via `MediaStorageProviderPort`, isolates public reads strictly to `Published` reviews with masked names, and exposes full Admin moderation queues, reports, official responses, insights, and role-gated PII protection.

---

## 2. Customer & Admin API Summary

### Customer & Public Routes
- `GET /api/v1/customer/orders/:orderId/return-eligibility`
- `GET /api/v1/customer/returns`, `GET /api/v1/customer/returns/:returnId`, `POST /api/v1/customer/returns`, `POST /api/v1/customer/returns/:returnId/cancel`
- `GET /api/v1/customer/orders/:orderId/delivery-otp/status`, `POST /api/v1/customer/orders/:orderId/delivery-otp/resend`
- `GET /api/v1/products/:productId/reviews`, `GET /api/v1/products/:productId/reviews/summary`
- `GET /api/v1/customer/reviews/eligible-items`, `GET /api/v1/customer/reviews`, `GET /api/v1/customer/reviews/order-item/:orderItemId`
- `POST /api/v1/customer/reviews`, `PATCH /api/v1/customer/reviews/:reviewId`, `DELETE /api/v1/customer/reviews/:reviewId`
- `POST /api/v1/customer/reviews/:reviewId/images/upload-intent`

### Admin & Courier Webhook Routes
- `GET /api/v1/admin/returns`, `GET /api/v1/admin/returns/:returnId` (`returns:read`)
- `POST /api/v1/admin/returns/:returnId/{approve,reject,receive,inspect}` (`returns:write`)
- `POST /api/v1/admin/returns/:returnId/pickup` (`returns:write` + `shipping:write`)
- `POST /api/v1/admin/returns/:returnId/restock` (`inventory:write`)
- `POST /api/v1/admin/returns/:returnId/refund` (`OWNER` role only)
- `POST /api/v1/admin/returns/:returnId/refund/reconcile` (`OWNER` role only — reconciles `Refund Pending` against Cashfree server status)
- `POST /api/v1/webhooks/shiprocket/returns` (raw-body `ShippingProviderPort.verifyWebhookSignature`)
- `POST /api/v1/admin/orders/:orderId/delivery-otp/issue` (`shipping:write` | `orders:write`)
- `POST /api/v1/webhooks/delivery-otp/verify` (raw-body `ShippingProviderPort.verifyWebhookSignature`)
- `GET /api/v1/admin/reviews/summary`, `GET /api/v1/admin/reviews`, `GET /api/v1/admin/reviews/:reviewId`, `GET /api/v1/admin/review-reports` (`reviews:read`)
- `GET /api/v1/admin/reviews/:reviewId/history`, `POST /api/v1/admin/reviews/:reviewId/{approve,reject,hide,restore}`, `POST /api/v1/admin/review-reports/:reportId/dismiss` (`reviews:moderate`)
- `POST|PATCH|DELETE /api/v1/admin/reviews/:reviewId/response` (`reviews:respond`)
- `GET /api/v1/admin/review-insights` (`reviews:analytics`)

---

## 3. Return State Machine, Refund Math & Restock Rules
- **Lifecycle:** `Requested -> Approved | Rejected | Cancelled`; `Approved -> Pickup Scheduled | Received | Cancelled`; `Pickup Scheduled -> In Transit | Received | Cancelled`; `In Transit -> Received -> Inspection Pending -> Inspection Passed | Inspection Failed`; `Inspection Passed -> Refund Pending | Refunded | Closed`; `Inspection Failed -> Closed`; `Refund Pending -> Refunded -> Closed`.
- **Refund Formula (Integer Paise):** Prorates immutable `order.items.lineTotalWithTaxPaise` and `totalTaxPaise` over `(restockablePassedQty + defectClaimPassedQty) / purchasedQty`, applies `ReturnPolicyConfig.refundShippingFeeOnDefectOnly` for shipping charges, caps strictly at `order.billing.finalPayablePaise - confirmedRefundedPaise`, and refuses to mark `Refunded` until Cashfree returns `SUCCESS` (`PENDING`/`ONHOLD` remain `Refund Pending`).
- **Inventory Restock:** Blocked prior to `Inspection Passed`; executes exclusively through `AdminInventoryRepositoryPort.adjustVariantStockAtomic` (`movementType: 'RESTOCK'`, durable idempotency key per `(returnId, returnItemId)`); only `restockablePassedQty` (`seal_intact` / `like_new`) is returned to sellable stock — `defectClaimPassedQty` and `rejectedDamagedQty` are never restocked.

---

## 4. Database & External Integration Dependencies (Reserved for Sadar / Vishal)
- **Supabase Tables / Constraints / RPCs Needed (`supabase/`):**
  - `return_policy_configs`, `return_requests` (`UNIQUE (customer_id, idempotency_key)`), `return_items`, `return_timeline_events`, `return_pickups` (`UNIQUE (awb_code)`), `return_refunds`
  - Atomic RPCs: `create_return_with_quantity_lock_atomic` (row-locks parent order/order items to enforce `requestedQty <= remainingQty`), `mark_return_restocked_once_atomic`, `record_return_inspection_atomic`, `record_return_refund_atomic`
  - `delivery_otp_challenges`, `delivery_verification_events`, atomic `create_delivery_otp_invalidate_prev` & `consume_delivery_otp_atomic` RPCs
  - `product_reviews` (`UNIQUE (order_item_id)` partial unique where `withdrawn_at IS NULL`), `product_review_images`, `review_reports`, `product_review_official_responses`, `review_moderation_audit_logs` (append-only RLS/triggers)
- **External Integrations (`integrations/`):**
  - `integrations/notifications` (`sendDeliveryOtp`, `sendDeliveryConfirmedNotice`)
  - `integrations/shiprocket` (`createReversePickup`, verified forward/reverse webhook HMAC & courier OTP verification auth)
  - `integrations/cloudinary` (`CLOUDINARY_*` credentials for signed customer review uploads)
  - Store `ReturnPolicyPort` table/configuration
- **Frontend Wiring (`apps/customer/` & `apps/admin/`):**
  - Customer & Admin review UI contracts are already matched; Customer `/account/returns`, Delivery OTP resend action in `CustomerOrderDetailPage`, and Admin `ReturnsPage` (`Pending -> ReturnStatus`) await Vishal's frontend wiring PR in `testing`.
