# VIDEYA — Phase 6 Stage 7: Independent Security Audit, Code Review & Frontend Compatibility Report

> **Note:** Historical audit report capturing Phase 6 Stage 7 prior to live Supabase/Stage 6 integration readiness work. For authoritative database & RPC contracts, consult [`PHASE_4_DATABASE_HANDOFF.md`](file:///c:/Users/debas/VIDEYA/backend/docs/PHASE_4_DATABASE_HANDOFF.md), [`PHASE_5_DATABASE_HANDOFF.md`](file:///c:/Users/debas/VIDEYA/backend/docs/PHASE_5_DATABASE_HANDOFF.md), and [`PHASE_6_DATABASE_HANDOFF.md`](file:///c:/Users/debas/VIDEYA/backend/docs/PHASE_6_DATABASE_HANDOFF.md).

**Branch:** `backend`  
**Base Commit SHA:** `9b88e1e7519bb719ada22e9770619a82f6f21fff`  
**Frontend Reference Inspected (Read-Only):** `origin/feature/fe-stylish-3d-winterwear` (`d2ca5854957330d521a215881f1e01f3661ff418`)  
**Database Reference Inspected (Read-Only):** `origin/database` (`0dea171c48b35565e06dffb3e04e736ffd0484aa`) & `docs/DATABASE_SCHEMA.md`

---

## 1. Audit Scope
Independent source-code security audit, financial correctness audit, frontend API contract audit, Supabase schema dependency review, and automated regression verification across **VIDEYA Phase 6 (Customer Post-Order Workflows)**:
- Returns, partial/full returns, eligibility, state machine, reverse pickup & Shiprocket webhook
- Refund calculation, duplicate shipping/balance guards, Cashfree PG refunds & pending refund reconciliation
- Inventory restocking (`RESTOCK`) & idempotency
- Delivery OTP generation, keyed HMAC storage, resend cooldown & courier webhook verification
- Verified-purchase reviews, Cloudinary signed upload intent, Admin moderation RBAC, PII isolation & insights

---

## 2. Source Files Inspected
- **Phase 6 Modules:**
  - `backend/src/modules/returns/` (`types.ts`, `stateMachine.ts`, `ports.ts`, `supabaseRepository.ts`, `service.ts`, `routes.ts`)
  - `backend/src/modules/delivery-otp/` (`types.ts`, `ports.ts`, `supabaseRepository.ts`, `service.ts`, `routes.ts`)
  - `backend/src/modules/reviews/` (`types.ts`, `ports.ts`, `supabaseRepository.ts`, `service.ts`, `routes.ts`)
- **Shared Modules & Infrastructure:**
  - `backend/src/modules/auth/{ports.ts,crypto.ts}`, `backend/src/modules/rbac/permissions.ts`
  - `backend/src/modules/shipping/{ports.ts,types.ts}`, `backend/src/modules/payments/{ports.ts,cashfreeAdapter.ts,routes.ts,service.ts}`
  - `backend/src/modules/orders/{types.ts,stateMachine.ts,service.ts}`, `backend/src/modules/checkout/service.ts`
  - `backend/src/modules/admin-catalog/{ports.ts,supabaseRepository.ts}`, `backend/src/modules/admin-inventory/{ports.ts,supabaseRepository.ts}`, `backend/src/modules/admin-orders/service.ts`
  - `backend/src/middleware/{auth.ts,errorHandler.ts,security.ts,openapi.ts}`, `backend/src/config/env.ts`, `backend/src/utils/{errors.ts,adminAudit.ts}`, `backend/src/routes/index.ts`, `backend/src/app.ts`
- **Tests & Helpers:**
  - `backend/tests/{phase6Returns,phase6DeliveryOtp,phase6Reviews}.test.ts`, `backend/tests/helpers/{inMemoryPhase4Deps,inMemoryPhase5Deps,inMemoryPhase6Deps}.ts`
- **Frontend & Database Specs (Read-Only):**
  - `origin/feature/fe-stylish-3d-winterwear:apps/customer/{docs/PHASE_5_REVIEWS_BACKEND_HANDOFF.md,src/types/reviews.ts,src/services/reviewsService.ts,src/services/customerOrdersService.ts,src/pages/account/CustomerOrderDetailPage.tsx,src/components/account/OrderTrackingTimeline.tsx,src/components/reviews/OrderItemReviewAction.tsx}`
  - `origin/feature/fe-stylish-3d-winterwear:apps/admin/{docs/PHASE_6_REVIEW_MANAGEMENT_BACKEND_HANDOFF.md,src/types/reviews.ts,src/services/reviewsService.ts,src/pages/ReturnsPage.tsx,src/context/AdminAuthContext.tsx}`
  - `origin/database` (`supabase/**/.gitkeep`, `integrations/**/.gitkeep`) and `docs/DATABASE_SCHEMA.md`

---

## 3. Return Eligibility Findings
- **Verified Safe:** Customer identity is read strictly from `request.customerAuth.customer.id` (`requireCustomerAuth`), `orderRepo.findByIdForCustomer` isolates customer orders (`404` on mismatch), delivered-state and return-window expiry checks use `ReturnPolicyPort` (`503 RETURN_POLICY_NOT_CONFIGURED` when unconfigured), non-returnable categories block submission (`409`), evidence URLs are checked via `assertSafeMediaUrl` (`javascript:` rejected), and item/variant ownership is checked against immutable `order.items` snapshots.
- **Confirmed & Fixed Defect (Critical):** `calculatePreviouslyCommittedQtyMap` (`returns/service.ts`) ignored `'Closed'` returns, allowing units from a previously `'Refunded' -> 'Closed'` return to appear eligible again. **Fixed** so `'Closed'` returns with completed refunds or accepted units remain deducted.

---

## 4. Return Quantity & State-Machine Findings
- **Verified Safe:** Partial and multi-item returns enforce positive integers without duplicate `orderItemId` lines (`400`), `ALLOWED_RETURN_TRANSITIONS` (`returns/stateMachine.ts`) prevents arbitrary jumps (`409 INVALID_RETURN_TRANSITION`), Customer cancellation is restricted to `Requested | Approved`, and `Inspection Failed` cannot trigger refund or restock.
- **Confirmed & Fixed Defects:**
  - `confirmReturnReceived` and `inspectReturnedItems` lacked duplicate `returnItemId` rejection and completeness validation across received items (**Fixed**).
  - Production concurrent locking across partial returns depends on Sadar's `create_return_with_quantity_lock_atomic` RPC + parent row locking (documented in §17/§20; `SupabaseReturnRepository` fails closed `503 DATABASE_SERVICE_UNCONFIGURED`).

---

## 5. Admin Authorization Findings
- All `/admin/returns/*` routes enforce `requireAdminAuth` (including `admin_staff.active` verification & cross-portal session isolation), `returns:read` on reads, `returns:write` on approve/reject/receive/inspect, `returns:write + shipping:write` on pickup, `inventory:write` on restock, and `requireAdminRole('OWNER')` on Cashfree refund & refund reconciliation. Client-supplied roles/actor IDs are ignored.

---

## 6. Refund Calculation & Cashfree Findings
- **Verified Safe:** Integer-paise prorating uses frozen `order.items` snapshots (`lineTotalWithTaxPaise`, `totalTaxPaise`), rejects zero/over-cap refunds, preserves Cashfree `PENDING`/`ONHOLD` in `'Refund Pending'`, and rejects duplicate completed/pending refunds.
- **Confirmed & Fixed Defects (High):**
  1. `refundId` used `Date.now()`, breaking gateway idempotency across retries after a `504` timeout. **Fixed** to deterministic `RET-RFND-${ret.returnNumber}`.
  2. COD orders (`order.paymentMethod !== 'cashfree_online'`) were not blocked from calling Cashfree `/refunds`. **Fixed** with `409 REFUND_METHOD_UNSUPPORTED`.
  3. Multiple partial `defective_damaged` / `wrong_item_delivered` returns on one order could refund `deliveryFeePaise + packagingFeePaise` multiple times, and `committed` pending refunds were omitted when computing remaining balance. **Fixed** via `computeOrderRefundCommitments` deducting prior pending/completed product + shipping refunds and aligning capped breakdowns.
  4. Pending (`PENDING`/`ONHOLD`) refunds had no transition path to completion/failure. **Added** server-verified `POST /api/v1/admin/returns/:returnId/refund/reconcile` (`OWNER`-only) backed by `CashfreeHttpAdapter.fetchRefundStatus`.

---

## 7. Inventory Restocking Findings
- **Verified Safe:** Restock is blocked before `Inspection Passed` (`409 RESTOCK_REQUIRES_PASSED_INSPECTION`), excludes `defectClaimPassedQty` and `rejectedDamagedQty` (`restockablePassedQty` only), and routes strictly through `AdminInventoryRepositoryPort.adjustVariantStockAtomic` (`movementType: 'RESTOCK'`) with per-item `idempotencyKey`.
- **Confirmed & Fixed Defect (High):** Calling `markRestockedOnceAtomic` *before* `adjustVariantStockAtomic` permanently set `restockedAtIst` even if `adjustVariantStockAtomic` threw transiently, locking out retries. **Fixed** by running idempotent `adjustVariantStockAtomic` before `markRestockedOnceAtomic`.
- **DB Dependency:** True DB-level atomic cross-table restocking awaits Sadar's `mark_return_restocked_once_atomic` + `inventory_movements` idempotency constraint.

---

## 8. Return Pickup & Shiprocket Webhook Findings
- **Verified Safe:** Duplicate `POST /admin/returns/:returnId/pickup` returns `{ created: false }` cleanly, uses `order.shippingAddress` snapshot, fails closed `503` when Shiprocket is unconfigured, and `POST /webhooks/shiprocket/returns` captures untouched raw JSON (`request.rawWebhookBody`) for `ShippingProviderPort.verifyWebhookSignature`.
- **Confirmed & Fixed Defect (Medium/High):** Delayed `'failed'` or `'in_transit'` webhooks could mutate `ret.pickup.status` on returns already marked `'Received'`, `'Inspection Pending'`, or `'Refunded'`. **Fixed** by rejecting/ignoring webhooks idempotently (`processed: false`) once return status is `'Received'` or later or `pickup.status === payload.event`.

---

## 9. OTP Cryptography Findings
- **Verified Safe:** Reuses Phase 2 `generateNumericOtp()` (CSPRNG 6-digit), `hashWithSecret("${order.id}:${rawOtp}", env.auth.otpHashSecret)` (keyed HMAC-SHA256 — raw OTP never stored or logged), `safeEqualDigest` constant-time comparison, server-side `60s` cooldown (`429`), prior challenge invalidation on resend, `60m` expiry (`OTP_EXPIRED`), and `5`-attempt lockout (`OTP_ATTEMPTS_EXCEEDED`). Production fails closed (`503 AUTH_SERVICE_UNCONFIGURED` / `NOTIFICATIONS_NOT_CONFIGURED`) without secret or notification provider fallbacks.

---

## 10. Delivery Actor & Provider Authorization Findings
- **Verified Safe:** Customer endpoints expose only read-only OTP status (`GET /delivery-otp/status`) and resend (`POST /delivery-otp/resend`); Customers cannot self-confirm delivery. Courier verification (`POST /webhooks/delivery-otp/verify`) requires `ShippingProviderPort.verifyWebhookSignature` over untouched raw JSON (`401` on invalid/missing signature).
- **Confirmed & Fixed Defect (High):** `verifyDeliveryOtpByCourier` called `consumeChallengeAtomic` *before* checking valid order transition (`assertValidOrderTransition`), risking OTP consumption on `'cancelled'`/`'returned'`/`'processing'` orders, and ignored `awbCode` when `orderId` was also provided. **Fixed** by checking `awbCode`/`orderId` consistency + `assertOrderEligibleForDeliveryOtp(order.orderStatus)` (`shipped | out_for_delivery`) *before* `consumeChallengeAtomic`, and wrapping non-critical confirmation notice errors cleanly.

---

## 11. Review Eligibility Findings
- **Verified Safe:** Server computes `verifiedPurchase: true` strictly from delivered, non-refunded `order_items` owned by authenticated customer, enforces single active review per `orderItemId` (`409 DUPLICATE_REVIEW`), and checks `productId` against `matchedItem.productId`.
- **Confirmed & Fixed Defects (Medium):**
  1. `getInvalidatedQtyByOrderItem` missed `'Closed'` refunded returns (**Fixed**).
  2. Submitting a review without `orderId`/`orderItemId` failed on the first already-reviewed delivered order even when another delivered order for the same product was eligible (**Fixed**).
- **DB Dependency:** Production concurrent duplicate prevention requires `UNIQUE (order_item_id)` partial unique constraint in Sadar's schema (`product_reviews`).

---

## 12. Review Content & Media Security Findings
- **Verified Safe:** Rating `1..5`, `comment` `15..1000` chars, `title <= 100`, `<script>`/HTML tag rejection (`HTML_TAG_OR_SCRIPT_RE`), upload intent ownership check, max `4` files, allowed MIME (`image/jpeg|png|webp`), max `5 MB`, and fail-closed `503 MEDIA_STORAGE_UNCONFIGURED` without exposing Cloudinary secret.
- **Note:** Cloudinary webhook/confirm MIME magic-byte verification upon uploaded asset arrival belongs to the `integrations/cloudinary` + post-upload callback stage.

---

## 13. Review Moderation & Public Visibility Findings
- **Verified Safe:** Public endpoints return strictly `moderationStatus === 'Published'` and non-withdrawn reviews, masking `reviewerName` to `First L.`. Admin moderation preserves full `moderationHistory` without hard-deleting reviews.
- **Confirmed & Fixed Defects (High):**
  1. Customer review endpoints returned raw `StoredReviewRecord` containing `internalNote`, `reports`, and `moderationHistory` (internal staff notes & reporter refs). **Fixed** with `toCustomerReviewDto` stripping all Admin-only fields.
  2. Public `toPublicReviewDto` exposed `orderId` and `orderItemId`. **Fixed** by omitting both fields from public DTOs.
  3. Admin moderation/response endpoints could modify or re-publish customer-withdrawn reviews, and customers could edit `reported` reviews. **Fixed** (`409 REVIEW_WITHDRAWN`, `409 REVIEW_EDIT_FORBIDDEN`).

---

## 14. Rating Aggregation Findings
- **Verified Safe:** `computePublicRatingBreakdown` and Admin summary/insights exclude `Pending`/`Rejected`/`Hidden`/`withdrawn` reviews from public rating averages, compute 1-decimal averages cleanly, return `null` on empty datasets, and compute `trendStatus` safely without fabricated trend points.
- **Confirmed & Fixed Defect (High Frontend Mismatch):** `GET /api/v1/admin/review-insights` returned `trendStatus` without the `trend` array required by Admin `ProductReviewInsights`. **Fixed** by aggregating chronological IST monthly `trend` points over `published` reviews. Also aligned `/admin/reviews?status=reported` to include open reports.

---

## 15. Audit Logging & PII Redaction Findings
- Every Admin return action, restock, refund, refund reconciliation, delivery OTP issue/verify/fail, customer review submission/edit/withdrawal, and review moderation/response records an event via `adminAuditLogs` (`recordAdminMutationLog` + `redactAuditSnapshot` scrubbing `otp`, `otpCode`, `codeHash`, `token`, `secret`, `webhookSecret`, `costPriceInr`, etc.) with verified session actor ID/role and `request.id`.
- `customerEmail` is masked (`ma***@domain`) for all Admin roles lacking `reviews:customer_pii` (currently `OWNER`-only), verified across tests.

---

## 16. Customer & Admin Frontend Compatibility Matrix

| Feature / Endpoint | Classification | Notes |
| --- | --- | --- |
| `GET /api/v1/products/:productId/reviews` | **EXACT MATCH** | Matches `ProductReview` & `PaginatedProductReviewsResponse` (`PHASE_5_REVIEWS_BACKEND_HANDOFF.md`) |
| `GET /api/v1/products/:productId/reviews/summary` | **EXACT MATCH** | Matches `ReviewRatingBreakdown` |
| `GET /api/v1/customer/reviews/eligible-items` | **EXACT MATCH** | Matches `{ items: EligibleReviewOrderItem[] }` |
| `POST /api/v1/customer/reviews` | **EXACT MATCH** | Matches `submitProductReview` (`{ review, message }`, `201`) |
| `GET /api/v1/customer/reviews` | **EXACT MATCH** | Matches `{ reviews: CustomerReviewHistoryItem[] }` (now PII-stripped) |
| `GET /api/v1/customer/reviews/order-item/:orderItemId` | **EXACT MATCH** | Matches `{ review: CustomerReviewHistoryItem \| null }` |
| `POST /api/v1/customer/reviews/:reviewId/images/upload-intent` | **EXACT MATCH** | Matches signed upload payload (`files[]`), fail-closed `503` if unconfigured |
| `PATCH` / `DELETE /api/v1/customer/reviews/:reviewId` | **COMPATIBLE WITH OPTIONAL FIELDS** | Backend-ready customer edit/withdraw endpoints |
| `GET /api/v1/admin/reviews/summary` | **EXACT MATCH** | Matches `ReviewDashboardSummary` |
| `GET /api/v1/admin/reviews` | **EXACT MATCH** | Matches `{ reviews, summary, pagination }` & `status=reported` filter |
| `GET /api/v1/admin/reviews/:reviewId` & `/history` | **EXACT MATCH** | Matches `AdminProductReview` & `ReviewModerationHistory[]` |
| `POST /api/v1/admin/reviews/:reviewId/{approve,reject,hide,restore}` | **EXACT MATCH** | Matches `PHASE_6_REVIEW_MANAGEMENT_BACKEND_HANDOFF.md` & `reviewsService.ts` |
| `POST /api/v1/admin/review-reports/:reportId/dismiss` | **EXACT MATCH** | Matches `dismissReviewReport` |
| `POST\|PATCH\|DELETE /api/v1/admin/reviews/:reviewId/response` | **EXACT MATCH** | Matches official response create/edit/soft-delete |
| `GET /api/v1/admin/review-insights` | **EXACT MATCH** *(fixed during audit)* | Added missing `trend` array matching `ProductReviewInsights` |
| `GET/POST /api/v1/customer/orders/:orderId/delivery-otp/*` | **FRONTEND-OWNED GAP** | Order detail UI (`OrderTrackingTimeline.tsx`) displays `deliveryOtpStatus`; interactive resend button awaits Vishal wiring |
| `GET/POST /api/v1/customer/returns*` & `/customer/orders/:id/return-eligibility` | **FRONTEND-OWNED GAP** | Backend contract implemented; `/account/returns` UI & API service await Vishal |
| `GET/POST /api/v1/admin/returns*` | **FRONTEND-OWNED GAP** | `apps/admin/src/pages/ReturnsPage.tsx` still reads `AdminStoreContext` mock state (`pending_review`/`approved`) instead of live `/api/v1/admin/returns` API |
| `OrderLineItemDto.existingReviewId` on `/customer/orders/:id` | **COMPATIBLE WITH OPTIONAL FIELDS** | Phase 4 `orders/service.ts` still emits `null`; `CustomerOrderDetailPage` additionally queries `/customer/reviews/order-item/:orderItemId` |

---

## 17. Supabase Schema Dependency Matrix
All Supabase adapters (`SupabaseReturnRepository`, `SupabaseDeliveryOtpRepository`, `SupabaseReviewsRepository`) compile cleanly and **fail closed (`503 DATABASE_SERVICE_UNCONFIGURED`)** because `origin/database` (`0dea171c...`) currently contains only `.gitkeep` placeholders:

| Repository Dependency | Classification | Exact Requirement for Sadar (`supabase/`) |
| --- | --- | --- |
| `return_policy_configs` | **Missing table / config** | Store return policy table + active row (window days, non-returnable categories, evidence rules, restock grades) |
| `return_requests`, `return_items`, `return_timeline_events`, `return_pickups`, `return_refunds` | **Missing tables / constraints** | Tables with `UNIQUE (customer_id, idempotency_key)` on `return_requests`, `UNIQUE (awb_code)` on `return_pickups`, `UNIQUE (refund_id)` on `return_refunds` |
| `create_return_with_quantity_lock_atomic` | **Missing RPC** | Transactional RPC locking parent `orders`/`order_items` rows (`FOR UPDATE`) to bound active + `Closed` accepted quantities <= `purchased_qty` |
| `mark_return_restocked_once_atomic`, `record_return_inspection_atomic`, `record_return_refund_atomic` | **Missing RPCs** | Atomic Postgres functions + `inventory_movements` unique idempotency constraint (`return-restock:<returnId>:<itemId>`) |
| `delivery_otp_challenges`, `delivery_verification_events` | **Missing tables / RPCs** | Tables + atomic `create_delivery_otp_invalidate_prev` & `consume_delivery_otp_atomic` RPCs with cooldown guard |
| `product_reviews`, `product_review_images`, `review_reports`, `product_review_official_responses`, `review_moderation_audit_logs` | **Missing tables / constraints / RLS** | Partial unique `UNIQUE (order_item_id) WHERE withdrawn_at IS NULL`, append-only audit log trigger/RLS, public `SELECT` RLS restricted to `moderation_status = 'Published'` |
| Live `integrations/{notifications,shiprocket,cloudinary}` | **Missing provider config** | Real SMS/WhatsApp OTP sender, Shiprocket reverse-pickup & courier webhook credentials, Cloudinary review upload asset webhook verification |

---

## 18. Confirmed Vulnerabilities & Fixes Summary
1. **[Critical]** Closed refunded returns ignored in eligibility/quantity-lock & review-invalidation (`returns/service.ts`, `reviews/service.ts`, `inMemoryPhase6Deps.ts`) -> **Fixed**.
2. **[High]** Non-deterministic `refundId` on Cashfree retries, missing COD check, duplicate shipping-fee refunds across partial returns, uncapped breakdown fields, and missing pending-refund reconciliation (`returns/service.ts`, `stateMachine.ts`, `routes.ts`, `cashfreeAdapter.ts`, `payments/ports.ts`) -> **Fixed**.
3. **[High]** Delivery OTP consumed before checking order delivery transition eligibility & AWB/OrderId mismatch allowed (`delivery-otp/service.ts`) -> **Fixed**.
4. **[High]** Restock marked `restockedAtIst` before `adjustVariantStockAtomic` (blocking retries on transient error) + duplicate/missing `itemOutcomes` in inspection (`returns/service.ts`) -> **Fixed**.
5. **[High]** Customer review DTOs leaked Admin `internalNote`/`reports`/`moderationHistory`; public reviews leaked `orderId`/`orderItemId`; Admin could publish withdrawn reviews; `/admin/review-insights` omitted `trend` array (`reviews/service.ts`, `reviews/types.ts`) -> **Fixed**.
6. **[Medium]** Stale Shiprocket reverse-pickup `'failed'`/`'in_transit'` webhooks could mutate already-received returns; mismatched `?start` without `?end` silently ignored (`returns/service.ts`, `returns/routes.ts`) -> **Fixed**.

---

## 19. Regression Tests Added
- Added [phase6SecurityAuditRegression.test.ts](file:///C:/Users/debas/VIDEYA/backend/tests/phase6SecurityAuditRegression.test.ts) (4 comprehensive integration tests covering every confirmed defect above using real Fastify routing, cookies, RBAC, and fail-closed `503` runtime checks).

---

## 20. Remaining Sadar Dependencies
- Create all PostgreSQL tables, unique constraints, RLS policies, and atomic RPCs listed in §17 inside `supabase/` and implement the `Supabase*Repository` queries against them.
- Configure `ReturnPolicyPort`, `integrations/notifications` (`sendDeliveryOtp`, `sendDeliveryConfirmedNotice`), `integrations/shiprocket` (reverse pickup + webhook secret), `integrations/cloudinary`, and Cashfree `RECONCILE` / webhook credentials.

---

## 21. Remaining Vishal Frontend Gaps
- Wire Customer `/account/returns` UI & API service to `/api/v1/customer/orders/:orderId/return-eligibility` and `/api/v1/customer/returns*`.
- Wire interactive Delivery OTP status/resend controls in `CustomerOrderDetailPage.tsx` / `OrderTrackingTimeline.tsx`.
- Connect Admin `ReturnsPage.tsx` to live `/api/v1/admin/returns*` APIs (mapping UI statuses to canonical `ReturnStatus` values).

---

## 22. Final Security Audit Verdict
**SECURITY AUDIT CLEARED (Application Logic & API Layer — Mocked Persistence / Awaiting Database & Live Provider Wiring).**  
No known Critical or High security defects remain in `backend/` application logic. Production live deployment remains explicitly gated (and safely fails closed with HTTP `503`) until Sadar's `supabase/` migrations/RPCs and `integrations/` providers are wired and live-tested.
