# VIDEYA — Phase 4: Checkout, Orders, GST & Payment Integration Report

**Branch:** `backend`  
**Frontend Baseline Referenced:** `feature/fe-stylish-3d-winterwear` @ `d2ca5854957330d521a215881f1e01f3661ff418`  
**Database Branch Status:** `origin/database` @ `0dea171c48b35565e06dffb3e04e736ffd0484aa` *(scaffolds only; PostgreSQL migrations, RPCs & RLS belong to Sadar)*

---

## 1. Implemented Modules & Route Inventory

| Module | Source Files | Routes & Endpoints |
|---|---|---|
| Environment Configuration | `src/config/env.ts`, `.env.example` | Validated `CASHFREE_*` (`APP_ID`, `SECRET_KEY`, `WEBHOOK_SECRET`, `ENV`, `API_VERSION`, `RETURN_URL`, `TIMEOUT_MS`, `WEBHOOK_TOLERANCE_SECONDS`) and `SELLER_STATE`, `SELLER_GSTIN`, `GST_TAX_INCLUSIVE` |
| GST Calculation Engine | `src/modules/gst/{types,ports,service}.ts` | Reusable integer-paise GST engine (`intra_state_cgst_sgst` vs `inter_state_igst`), explicit seller/product tax checks, fail-closed `TAX_CONFIGURATION_UNAVAILABLE` |
| Shipping Boundary | `src/modules/shipping/{types,ports}.ts` | `ShippingProviderPort` boundary for Shiprocket quote & COD serviceability; fail-closed when unconfigured |
| Checkout Orchestration | `src/modules/checkout/{types,ports,validators,service,routes}.ts` | `POST /api/v1/checkout/cart/validate`, `POST /api/v1/checkout/coupons/validate`, `POST /api/v1/checkout/quote`, `GET /api/v1/checkout/payment-methods`, `POST /api/v1/checkout/orders` |
| Orders, Inventory & Idempotency | `src/modules/orders/{types,stateMachine,ports,supabaseRepository,service,routes}.ts` | `GET /api/v1/customer/orders`, `GET /api/v1/customer/orders/:orderId`, `GET /api/v1/customer/orders/:orderId/invoice`, `POST /api/v1/customer/orders/:orderId/cancel`, plus typed expiration worker `expireStalePendingOrders` |
| Cashfree PG & Webhook Security | `src/modules/payments/{types,ports,cashfreeAdapter,supabaseRepository,service,routes}.ts` | `POST /api/v1/checkout/payments/verify`, `POST /api/v1/customer/orders/:orderId/retry-payment`, `POST /api/v1/webhooks/cashfree` |
| Error Extensions & Composition | `src/utils/errors.ts`, `src/app.ts`, `src/routes/index.ts`, `src/middleware/openapi.ts` | Added `BadGatewayError` (`502`) & `GatewayTimeoutError` (`504`), Pino secret/session redaction, `phase4Dependencies` composition |

---

## 2. Architecture, Calculation Rules & Lifecycle Guarantees

### GST Calculation Rules
- Seller configuration (`sellerState`, `sellerGstin` verified against 15-char GSTIN regex, explicit boolean `taxInclusive`) and per-product `hsnCode` + `gstRatePercent` are fetched exclusively from `ProductTaxRepositoryPort`. Zero default `18%` tax rates or guessed tax-inclusive modes exist.
- All computations run in **integer paise** (`bps = Math.round(gstRatePercent * 100)`):
  - Inclusive: `taxablePaise = Math.round((lineNetPaise * 10_000) / (10_000 + bps))`, `taxPaise = lineNetPaise - taxablePaise`.
  - Exclusive: `taxablePaise = lineNetPaise`, `taxPaise = Math.round((lineNetPaise * bps) / 10_000)`.
- Intra-state splits tax into `cgstPaise + sgstPaise === totalTaxPaise`; inter-state assigns `igstPaise === totalTaxPaise`. Coupon discounts are distributed across lines via deterministic integer remainder allocation.

### Order Lifecycle & State Machine (`src/modules/orders/stateMachine.ts`)
```text
payment_pending ─▶ confirmed ─▶ processing ─▶ packed ─▶ shipped ─▶ out_for_delivery ─▶ delivered ─▶ returned ─▶ refunded
       │               │             │           │           │              │
       ├──▶ cancelled  └──▶ cancelled/refunded  └───────────┴──────────────┘ (return/refund/cancel per rules)
       └──▶ failed ──(atomic retry re-reserve)──▶ payment_pending
```
- Arbitrary client state manipulation is impossible: customers have no endpoint to mutate `payment_status`, `order_status` (except pre-dispatch self-cancellation), totals, or inventory.

### Atomic Inventory Reservation & Cashfree Separation
1. **DB Transaction First:** `createOrderWithAtomicReservation` (backed by Supabase RPC `create_order_with_reservations`) verifies and locks variant stock, decrements `stock_qty`, creates `inventory_reservations`, and persists immutable `orders`, `order_items`, `order_address_snapshots`, and `gst_tax_breakdowns` BEFORE any HTTP call to Cashfree.
2. **External Payment Outside DB Transaction:** Cashfree `POST /pg/orders` executes only after the reservation transaction commits cleanly.
3. **Single-Release Idempotent Compensation:** On Cashfree timeout/failure, order expiry, or cancellation, `releaseReservedStock` transitions reservations `'reserved' -> 'released'` atomically so stock can never be released twice or go negative.
4. **Checkout Idempotency:** Persistent `IdempotencyRepositoryPort` (`(customer_id, idempotency_key)`) replays identical payloads (`200`), rejects mutated payloads (`409 IDEMPOTENCY_KEY_CONFLICT`), and blocks concurrent in-flight duplicates (`409 IDEMPOTENCY_IN_PROGRESS`).

### Cashfree Integration & Webhook Security
- Implements official Cashfree PG v2025-01-01 headers (`x-client-id`, `x-client-secret`, `x-api-version`, `Content-Type: application/json`), `POST /pg/orders`, and server-side verification (`GET /pg/orders/{order_id}` + `GET /pg/orders/{order_id}/payments`).
- **Webhook Verification (`POST /api/v1/webhooks/cashfree`):**
  - Registered inside an encapsulated Fastify plugin preserving exact untouched UTF-8 `rawWebhookBody`.
  - Computes HMAC-SHA256 Base64 over `${x-webhook-timestamp}${rawBody}` and compares with `crypto.timingSafeEqual`.
  - Rejects stale/replayed timestamps outside `CASHFREE_WEBHOOK_TOLERANCE_SECONDS` (`300s`).
  - Deduplicates events durably via `webhook_events (provider, event_key)` unique index.
  - Verifies amount (paise), currency (`INR`), and `gatewayOrderRef` before transitioning orders.
  - Ignores stale failure callbacks on already-paid orders; handles delayed success after cancellation/failure via atomic `tryReReserveAndConfirmDelayedPayment` (flagging `refund_required` if stock is exhausted rather than overselling).

---

## 3. Database Constraints, RPCs & External Dependencies (Reserved for Sadar)

### Required PostgreSQL Tables, Constraints & Indexes (`database` branch)
1. **`product_tax_profiles` (or `products.hsn_code` + `gst_rate_percent` + `weight_grams`):** Authoritative HSN & per-product GST rates (plus seller tax settings in secure config).
2. **`discounts` & `coupon_usages`:** Promo rules, IST validity windows, `UNIQUE(coupon_id, order_id)` / per-customer usage tracking.
3. **`orders`:** `id PK`, `order_number UNIQUE`, `gateway_order_ref UNIQUE`, `customer_id FK`, frozen billing/GST/shipping fields, `invoice_number UNIQUE`, `order_status`, `payment_status`, `reservation_status`, `expires_at`.
4. **`order_items` & `order_address_snapshots` & `gst_tax_breakdowns`:** Immutable purchase-time snapshots (plus internal COGS snapshot isolation outside customer DTOs).
5. **`inventory_reservations`:** `UNIQUE(order_id, variant_id)`, `status ('reserved' | 'committed' | 'released')` guarding against duplicate reservation or double release.
6. **`idempotency_keys`:** `UNIQUE(customer_id, idempotency_key)`, `request_hash`, `status ('in_progress' | 'completed' | 'failed')`, `response_payload JSONB`.
7. **`payment_transactions` & `webhook_events`:** Payment ledger + `UNIQUE(provider, event_key)` deduplication table.

### Required Atomic PostgreSQL RPCs & RLS Policies
- RPCs referenced by `SupabaseOrderRepository`: `create_order_with_reservations`, `get_customer_order_detail`, `get_order_detail_internal`, `get_order_by_gateway_ref`, `list_customer_orders`, `update_order_state_and_reservation`, `try_re_reserve_and_confirm_order`, `re_reserve_order_for_retry`, `list_expired_pending_orders`.
- Strict RLS isolating `orders`, `order_items`, `order_address_snapshots`, and `idempotency_keys` to owning `customer_id`, while locking `payment_transactions`, `webhook_events`, `inventory_reservations`, and RPC internals to `service_role` only.

### External Provider Configuration Dependencies
- **Cashfree:** Live/Sandbox credentials (`CASHFREE_APP_ID`, `CASHFREE_SECRET_KEY`, `CASHFREE_WEBHOOK_SECRET`, `CASHFREE_RETURN_URL`). Live Cashfree API calls were **not** executed against real sandbox servers here; automated tests validate HTTP headers/verification/webhooks via mocked provider boundaries and real HMAC-SHA256 verification.
- **Shiprocket (`integrations/shiprocket`):** Concrete `ShippingProviderPort` implementation for dynamic shipping charges, packaging fee, courier selection, and COD PIN serviceability.

---

## 4. Test Coverage & Verification Results
- `tests/gst.test.ts` (CGST/SGST, IGST, mixed rates, odd-paise conservation, tax-exclusive mode, missing config fail-closed)
- `tests/checkout.test.ts` (cart/coupon validation, quote calculations, unauthorized/cross-address/draft/inactive/low-stock blocking, unconfigured fail-closed checks)
- `tests/ordersAndInventory.test.ts` (immutable snapshots, history stability after catalog mutations, isolation, concurrent stock race, idempotency replay/conflict/concurrency, expiration release)
- `tests/cashfreeAndWebhooks.test.ts` (timeout/5xx stock release, HMAC raw-body verification, replay/tamper/mismatch blocking, duplicate deduplication, out-of-order ignore, delayed payment anti-oversell `refund_required`, payment verify/retry)
- Full Phase 1–4 regression run verified (`typecheck`, `vitest run`, `build`, `git diff --check`).
