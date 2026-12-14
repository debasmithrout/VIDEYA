# VIDEYA — Phase 4 Database Integration Handoff (`supabase/` & PostgreSQL RPC Contract)

**Backend Anchor Branch:** `backend`
**Audience:** Sadar (Database & Provider Connectivity Owner)
**Scope:** Canonical PostgreSQL schema, constraints, indexes, RLS/privileges, transactional RPCs, outbox tables, COGS snapshots, seller GST settings, and Phase 5/6 boundaries matching the finalized Phase 4 TypeScript codebase 1:1.

---

## 1. Required Phase 4 Tables Overview

| Table | Module / Reader / Writer | Purpose |
| :--- | :--- | :--- |
| `orders` | `orders` / `payments` / `admin-orders` | Authoritative order header, lifecycle & reservation state, invoice fields |
| `order_items` | `orders` (RPCs) | Immutable customer-safe line-item price/tax snapshot (`NO unit_cost_paise`) |
| `order_item_cost_snapshots` | `create_order_with_reservations` / Phase 5 analytics | Server-captured purchase-time COGS (`unit_cost_paise`) strictly isolated from `order_items` |
| `order_address_snapshots` | `orders` (RPCs) | Frozen shipping address JSON/columns captured at order creation |
| `gst_tax_breakdowns` | `orders` (RPCs) | Frozen order-level GST snapshot in integer paise (`tax_mode`, `seller_gstin`, CGST/SGST/IGST) |
| `order_tracking_events` | `orders` / `payments` / `admin-orders` (RPCs) | Chronological order timeline (`key`, `label`, `status`, `timestamp`, `description`, `location_or_hub`) |
| `inventory_reservations` | `orders` / `payments` (RPCs) | Per-order, per-variant stock holds (`'reserved' \| 'committed' \| 'released'`) |
| `idempotency_keys` | `SupabaseIdempotencyRepository` | Checkout `Idempotency-Key` deduplication & payload-hash conflict guard |
| `payment_transactions` | `SupabasePaymentRepository` + `reconcile_cashfree_payment_atomic` | Cashfree / COD payment session & transaction ledger |
| `webhook_events` | `SupabasePaymentRepository` | Post-reconciliation Cashfree webhook deduplication ledger |
| `coupons` | `SupabaseCouponRepository` + order/payment RPCs | Canonical discount coupons & authoritative `current_global_uses` counter |
| `coupon_redemptions` | `SupabaseCouponRepository` + order/payment RPCs | Per-order/per-customer coupon hold/commit/release ledger |
| `seller_tax_settings` | `SupabaseProductTaxRepository` | Active seller GST registration (`seller_state`, `seller_gstin`, `tax_inclusive`) |
| `product_tax_rules` | `SupabaseProductTaxRepository` | Authoritative per-product `hsn_code`, `gst_rate_percent`, `weight_grams` |
| `outbox_events` | `reconcile_cashfree_payment_atomic` / `SupabaseOutboxRepository` | Durable transactional outbox for async notifications & Phase 5 refund handoff |
| `outbox_consumer_receipts` | `SupabaseOutboxRepository` (`OutboxRelayWorker`) | Post-acceptance consumer deduplication receipts keyed by `(consumer_name, dedup_key)` |

*(Note: `products`, `product_variants`, `customers`, `customer_addresses` are Phase 2/3 prerequisites referenced by foreign keys.)*

---

## 2. Exact Table Schemas, Columns & PostgreSQL Types

### 2.1 `orders`
- `id uuid PRIMARY KEY DEFAULT gen_random_uuid()`
- `order_number text NOT NULL`
- `gateway_order_ref text NOT NULL`
- `customer_id uuid NOT NULL`
- `order_status text NOT NULL` — `'payment_pending' | 'confirmed' | 'processing' | 'packed' | 'shipped' | 'out_for_delivery' | 'delivered' | 'cancelled' | 'failed' | 'returned' | 'refunded'`
- `payment_status text NOT NULL` — `'pending' | 'paid' | 'failed' | 'refunded' | 'refund_required'`
- `payment_method text NOT NULL` — `'cashfree_online' | 'cod'`
- `estimated_delivery_text text NOT NULL`
- `tracking_number text NULL`
- `courier_name text NULL`
- `delivery_otp_status text NOT NULL DEFAULT 'unavailable'` — `'verification_pending' | 'otp_verified' | 'delivery_completed' | 'unavailable'`
- `delivery_otp_verified_at timestamptz NULL`
- `invoice_number text NULL`
- `invoice_issued_at timestamptz NULL`
- `invoice_available boolean NOT NULL DEFAULT false`
- `expires_at timestamptz NOT NULL`
- `reservation_status text NOT NULL` — `'reserved' | 'committed' | 'released'`
- `coupon_id uuid NULL`
- `created_at timestamptz NOT NULL DEFAULT now()`
- `updated_at timestamptz NOT NULL DEFAULT now()`

### 2.2 `order_items`
- `id uuid PRIMARY KEY DEFAULT gen_random_uuid()`
- `order_id uuid NOT NULL`
- `product_id uuid NOT NULL`
- `variant_id uuid NOT NULL`
- `slug text NOT NULL`
- `title text NOT NULL`
- `subtitle text NOT NULL`
- `sku text NOT NULL`
- `hsn_code text NOT NULL`
- `size text NOT NULL`
- `color_name text NOT NULL`
- `quantity integer NOT NULL`
- `unit_mrp_paise bigint NOT NULL`
- `unit_selling_paise bigint NOT NULL`
- `unit_discount_paise bigint NOT NULL`
- `coupon_discount_allocated_paise bigint NOT NULL`
- `net_line_amount_paise bigint NOT NULL`
- `gst_rate_percent numeric(5,2) NOT NULL`
- `taxable_amount_paise bigint NOT NULL`
- `cgst_paise bigint NOT NULL`
- `sgst_paise bigint NOT NULL`
- `igst_paise bigint NOT NULL`
- `total_tax_paise bigint NOT NULL`
- `line_total_with_tax_paise bigint NOT NULL`
- `public_id text NOT NULL`
- `tone text NULL`
- `silhouette text NULL`
- `created_at timestamptz NOT NULL DEFAULT now()`

### 2.3 `order_item_cost_snapshots`
- `id uuid PRIMARY KEY DEFAULT gen_random_uuid()`
- `order_id uuid NOT NULL`
- `order_item_id uuid NOT NULL`
- `product_id uuid NOT NULL`
- `variant_id uuid NOT NULL`
- `unit_cost_paise bigint NULL` *(nullable when `products.cost_price_inr IS NULL` — never synthesized as 0)*
- `captured_at timestamptz NOT NULL DEFAULT now()`

### 2.4 `order_address_snapshots`
- `id uuid PRIMARY KEY DEFAULT gen_random_uuid()`
- `order_id uuid NOT NULL`
- `source_address_id text NULL`
- `full_name text NOT NULL`
- `mobile_number text NOT NULL`
- `house_flat_number text NOT NULL`
- `street_area text NOT NULL`
- `landmark text NULL`
- `city text NOT NULL`
- `state text NOT NULL`
- `pin_code text NOT NULL`
- `country text NOT NULL`
- `address_type text NOT NULL` — `'Home' | 'Work' | 'Other'`
- `is_default boolean NOT NULL DEFAULT false`
- `lat double precision NULL`
- `lng double precision NULL`
- `selected_location_label text NULL`
- `created_at timestamptz NOT NULL DEFAULT now()`

### 2.5 `gst_tax_breakdowns`
- `id uuid PRIMARY KEY DEFAULT gen_random_uuid()`
- `order_id uuid NOT NULL`
- `currency text NOT NULL DEFAULT 'INR'`
- `product_subtotal_paise bigint NOT NULL`
- `product_discount_paise bigint NOT NULL`
- `coupon_code text NULL`
- `coupon_discount_paise bigint NOT NULL`
- `delivery_fee_paise bigint NOT NULL`
- `packaging_fee_paise bigint NOT NULL`
- `other_fee_paise bigint NOT NULL`
- `taxable_amount_paise bigint NOT NULL`
- `cgst_paise bigint NOT NULL`
- `sgst_paise bigint NOT NULL`
- `igst_paise bigint NOT NULL`
- `rounding_adjustment_inr integer NOT NULL DEFAULT 0`
- `tax_inclusive boolean NOT NULL`
- `tax_mode text NOT NULL` — `'intra_state_cgst_sgst' | 'inter_state_igst'`
- `seller_state text NOT NULL`
- `seller_gstin text NOT NULL`
- `supply_state text NOT NULL`
- `final_payable_paise bigint NOT NULL`
- `final_payable_inr integer NOT NULL`
- `created_at timestamptz NOT NULL DEFAULT now()`

### 2.6 `order_tracking_events`
- `id uuid PRIMARY KEY DEFAULT gen_random_uuid()`
- `order_id uuid NOT NULL`
- `key text NOT NULL` — `'order_placed' | 'payment_confirmed' | 'processing' | 'packed' | 'shipped' | 'out_for_delivery' | 'delivered'`
- `label text NOT NULL`
- `status text NOT NULL` — `'completed' | 'current' | 'upcoming'`
- `timestamp timestamptz NULL`
- `description text NOT NULL`
- `location_or_hub text NULL`
- `created_at timestamptz NOT NULL DEFAULT now()`

### 2.7 `inventory_reservations`
- `id uuid PRIMARY KEY DEFAULT gen_random_uuid()`
- `order_id uuid NOT NULL`
- `product_id uuid NOT NULL`
- `variant_id uuid NOT NULL`
- `quantity integer NOT NULL`
- `status text NOT NULL` — `'reserved' | 'committed' | 'released'`
- `expires_at timestamptz NOT NULL`
- `created_at timestamptz NOT NULL DEFAULT now()`
- `updated_at timestamptz NOT NULL DEFAULT now()`

### 2.8 `idempotency_keys`
- `id uuid PRIMARY KEY DEFAULT gen_random_uuid()`
- `customer_id text NOT NULL`
- `idempotency_key text NOT NULL`
- `request_hash text NOT NULL`
- `status text NOT NULL` — `'in_progress' | 'completed' | 'failed'`
- `order_id uuid NULL`
- `response_payload jsonb NULL`
- `created_at timestamptz NOT NULL DEFAULT now()`
- `updated_at timestamptz NOT NULL DEFAULT now()`

### 2.9 `payment_transactions`
- `id uuid PRIMARY KEY DEFAULT gen_random_uuid()`
- `order_id uuid NOT NULL`
- `customer_id text NOT NULL`
- `gateway_order_ref text NOT NULL`
- `provider text NOT NULL` — `'cashfree' | 'cod'`
- `cf_order_id text NULL`
- `cf_payment_id text NULL`
- `payment_session_id text NULL`
- `payment_gateway_url text NULL`
- `amount_paise bigint NOT NULL`
- `currency text NOT NULL DEFAULT 'INR'`
- `status text NOT NULL` — `'pending' | 'paid' | 'failed' | 'initiation_failed' | 'refunded'`
- `failure_reason text NULL`
- `signature_verified boolean NOT NULL DEFAULT false`
- `created_at timestamptz NOT NULL DEFAULT now()`
- `updated_at timestamptz NOT NULL DEFAULT now()`

### 2.10 `webhook_events`
- `id uuid PRIMARY KEY DEFAULT gen_random_uuid()`
- `provider text NOT NULL` — `'cashfree'`
- `event_key text NOT NULL`
- `event_type text NOT NULL`
- `gateway_order_ref text NOT NULL`
- `payload_hash text NOT NULL`
- `created_at timestamptz NOT NULL DEFAULT now()`

### 2.11 `coupons`
*(Canonical table name — do NOT name `discounts`)*
- `id uuid PRIMARY KEY DEFAULT gen_random_uuid()`
- `code text NOT NULL`
- `discount_type text NOT NULL` — `'percent' | 'fixed_inr'`
- `discount_value numeric(10,2) NOT NULL`
- `max_discount_inr integer NULL`
- `min_order_subtotal_inr integer NOT NULL DEFAULT 0`
- `active boolean NOT NULL DEFAULT true`
- `starts_at timestamptz NULL`
- `expires_at timestamptz NULL`
- `max_global_uses integer NULL`
- `current_global_uses integer NOT NULL DEFAULT 0`
- `max_uses_per_customer integer NOT NULL DEFAULT 1`
- `created_at timestamptz NOT NULL DEFAULT now()`
- `updated_at timestamptz NOT NULL DEFAULT now()`

### 2.12 `coupon_redemptions`
*(Canonical table name — do NOT name `coupon_usages`)*
- `id uuid PRIMARY KEY DEFAULT gen_random_uuid()`
- `coupon_id uuid NOT NULL`
- `order_id uuid NOT NULL`
- `customer_id uuid NOT NULL`
- `status text NOT NULL` — `'reserved' | 'committed' | 'released'`
- `created_at timestamptz NOT NULL DEFAULT now()`
- `updated_at timestamptz NOT NULL DEFAULT now()`

### 2.13 `seller_tax_settings`
- `id uuid PRIMARY KEY DEFAULT gen_random_uuid()`
- `seller_state text NOT NULL`
- `seller_gstin text NOT NULL`
- `tax_inclusive boolean NOT NULL`
- `is_active boolean NOT NULL DEFAULT false`
- `created_at timestamptz NOT NULL DEFAULT now()`
- `updated_at timestamptz NOT NULL DEFAULT now()`

### 2.14 `product_tax_rules`
- `id uuid PRIMARY KEY DEFAULT gen_random_uuid()`
- `product_id uuid NOT NULL`
- `hsn_code text NOT NULL`
- `gst_rate_percent numeric(5,2) NOT NULL`
- `weight_grams integer NULL`
- `created_at timestamptz NOT NULL DEFAULT now()`
- `updated_at timestamptz NOT NULL DEFAULT now()`

### 2.15 `outbox_events`
- `id uuid PRIMARY KEY DEFAULT gen_random_uuid()`
- `aggregate_type text NOT NULL` — `'order' | 'payment'`
- `aggregate_id text NOT NULL`
- `event_type text NOT NULL` — `'order_confirmed' | 'order_refund_required' | 'duplicate_payment_refund_required'`
- `dedup_key text NOT NULL`
- `payload jsonb NOT NULL`
- `status text NOT NULL DEFAULT 'pending'` — `'pending' | 'processing' | 'processed' | 'dead_letter'`
- `attempts integer NOT NULL DEFAULT 0`
- `max_attempts integer NOT NULL DEFAULT 5`
- `available_at timestamptz NOT NULL DEFAULT now()`
- `lease_token uuid NULL`
- `locked_until timestamptz NULL`
- `last_error text NULL`
- `processed_at timestamptz NULL`
- `created_at timestamptz NOT NULL DEFAULT now()`
- `updated_at timestamptz NOT NULL DEFAULT now()`

### 2.16 `outbox_consumer_receipts`
- `id uuid PRIMARY KEY DEFAULT gen_random_uuid()`
- `consumer_name text NOT NULL`
- `dedup_key text NOT NULL`
- `event_id uuid NULL`
- `provider_ref text NULL`
- `processed_at timestamptz NOT NULL DEFAULT now()`

---

## 3. Primary & Foreign Keys

- `orders.customer_id` → `customers(id) ON DELETE RESTRICT`
- `orders.coupon_id` → `coupons(id) ON DELETE RESTRICT`
- `order_items.order_id` → `orders(id) ON DELETE RESTRICT`
- `order_items.product_id` → `products(id) ON DELETE RESTRICT`
- `order_items.variant_id` → `product_variants(id) ON DELETE RESTRICT`
- **Composite Integrity on `order_items` & `order_item_cost_snapshots`:**
  - Add `UNIQUE (order_id, id)` on `order_items` so downstream snapshots can bind both order and line identity.
  - `order_item_cost_snapshots`: **composite foreign key `(order_id, order_item_id)` → `order_items(order_id, id) ON DELETE RESTRICT`** (plus `product_id` → `products(id) ON DELETE RESTRICT`, `variant_id` → `product_variants(id) ON DELETE RESTRICT`).
- `order_address_snapshots.order_id` → `orders(id) ON DELETE RESTRICT`
- `gst_tax_breakdowns.order_id` → `orders(id) ON DELETE RESTRICT`
- `order_tracking_events.order_id` → `orders(id) ON DELETE RESTRICT`
- `inventory_reservations.order_id` → `orders(id) ON DELETE RESTRICT`, `variant_id` → `product_variants(id) ON DELETE RESTRICT`, `product_id` → `products(id) ON DELETE RESTRICT`
- `payment_transactions.order_id` → `orders(id) ON DELETE RESTRICT`
- `coupon_redemptions.coupon_id` → `coupons(id) ON DELETE RESTRICT`, `order_id` → `orders(id) ON DELETE RESTRICT`, `customer_id` → `customers(id) ON DELETE RESTRICT`
- `product_tax_rules.product_id` → `products(id) ON DELETE RESTRICT`
- `outbox_consumer_receipts.event_id` → `outbox_events(id) ON DELETE SET NULL`

---

## 4. Unique & `CHECK` Constraints

- **`orders`:**
  - `UNIQUE (order_number)`
  - `UNIQUE (gateway_order_ref)`
  - `UNIQUE (invoice_number)` *(PostgreSQL allows multiple `NULL`s)*
  - `CHECK (order_status IN ('payment_pending','confirmed','processing','packed','shipped','out_for_delivery','delivered','cancelled','failed','returned','refunded'))`
  - `CHECK (payment_status IN ('pending','paid','failed','refunded','refund_required'))`
  - `CHECK (payment_method IN ('cashfree_online','cod'))`
  - `CHECK (reservation_status IN ('reserved','committed','released'))`
- **`order_items` & `order_item_cost_snapshots`:**
  - `order_items`: `UNIQUE (order_id, id)`, `UNIQUE (order_id, variant_id)`, `CHECK (quantity > 0)`
  - `order_item_cost_snapshots`: `UNIQUE (order_item_id)`, `CHECK (unit_cost_paise IS NULL OR unit_cost_paise >= 0)`
- **`order_address_snapshots` & `gst_tax_breakdowns`:**
  - `UNIQUE (order_id)` on both `order_address_snapshots` and `gst_tax_breakdowns`
  - `gst_tax_breakdowns`: `CHECK (final_payable_paise >= 0)` and `CHECK (tax_mode IN ('intra_state_cgst_sgst','inter_state_igst'))`
- **`inventory_reservations`:**
  - `UNIQUE (order_id, variant_id)`
  - `CHECK (quantity > 0)`
  - `CHECK (status IN ('reserved','committed','released'))`
- **`idempotency_keys`:**
  - `UNIQUE (customer_id, idempotency_key)` *(raises `23505`)*
  - `CHECK (status IN ('in_progress','completed','failed'))`
- **`payment_transactions`:**
  - `CHECK (provider IN ('cashfree','cod'))`
  - `CHECK (status IN ('pending','paid','failed','initiation_failed','refunded'))`
  - `CHECK (currency = 'INR')`
  - `CHECK (amount_paise >= 0)`
- **`webhook_events`:**
  - `UNIQUE (provider, event_key)` *(raises `23505`)*
- **`coupons` & `coupon_redemptions`:**
  - `coupons`: `UNIQUE (code)`, `CHECK (code = upper(code))`, `CHECK (discount_type IN ('percent','fixed_inr'))`, `CHECK (discount_value >= 0)`, `CHECK (max_global_uses IS NULL OR max_global_uses > 0)`, **`CHECK (current_global_uses >= 0)`** *(NEVER use `GREATEST(0, current_global_uses - 1)` in RPCs — let any bug fail loudly against this `CHECK` `23514`)*, `CHECK (max_uses_per_customer >= 1)`
  - `coupon_redemptions`: `UNIQUE (order_id)`, `CHECK (status IN ('reserved','committed','released'))`
- **`seller_tax_settings` & `product_tax_rules`:**
  - `seller_tax_settings`: `CHECK (seller_gstin ~ '^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$')`
  - `product_tax_rules`: `UNIQUE (product_id)`, `CHECK (gst_rate_percent >= 0 AND gst_rate_percent <= 40)`
- **`outbox_events` & `outbox_consumer_receipts`:**
  - `outbox_events`: `UNIQUE (dedup_key)`, `CHECK (status IN ('pending','processing','processed','dead_letter'))`, `CHECK (attempts >= 0)`, `CHECK (max_attempts > 0)`
  - `outbox_consumer_receipts`: `UNIQUE (consumer_name, dedup_key)`

---

## 5. Required Indexes

- **`uq_payment_tx_provider_cf_payment`:** `CREATE UNIQUE INDEX uq_payment_tx_provider_cf_payment ON public.payment_transactions (provider, cf_payment_id) WHERE cf_payment_id IS NOT NULL;`
- **`uq_seller_tax_settings_one_active`:** `CREATE UNIQUE INDEX uq_seller_tax_settings_one_active ON public.seller_tax_settings (is_active) WHERE is_active = true;`
- **`idx_orders_online_pending_expiry`:** `CREATE INDEX idx_orders_online_pending_expiry ON public.orders (expires_at) WHERE payment_method = 'cashfree_online' AND order_status = 'payment_pending' AND payment_status = 'pending';`
- **`idx_outbox_events_claimable`:** `CREATE INDEX idx_outbox_events_claimable ON public.outbox_events (available_at, locked_until, created_at) WHERE status IN ('pending', 'processing');`
- **`idx_coupon_redemptions_customer_active`:** `CREATE INDEX idx_coupon_redemptions_customer_active ON public.coupon_redemptions (coupon_id, customer_id) WHERE status IN ('reserved', 'committed');`
- **`idx_orders_customer_created`:** `CREATE INDEX idx_orders_customer_created ON public.orders (customer_id, created_at DESC);`
- **`idx_payment_transactions_order_created`:** `CREATE INDEX idx_payment_transactions_order_created ON public.payment_transactions (order_id, created_at DESC);`

---

## 6. RLS & Privilege Hardening Requirements

- Enable **and force** RLS on every Phase 4 table:
  ```sql
  ALTER TABLE public.<table_name> ENABLE ROW LEVEL SECURITY;
  ALTER TABLE public.<table_name> FORCE ROW LEVEL SECURITY;
  ```
- Revoke default privileges from untrusted roles on all Phase 4 tables (especially `order_item_cost_snapshots`, `seller_tax_settings`, `outbox_events`, `outbox_consumer_receipts`, `webhook_events`, `idempotency_keys`):
  ```sql
  REVOKE ALL ON public.<table_name> FROM PUBLIC, anon, authenticated;
  GRANT SELECT, INSERT, UPDATE, DELETE ON public.<table_name> TO service_role;
  ```
- Optional authenticated customer read policies (if PostgREST client reads are ever enabled later) must NEVER grant read access to `order_item_cost_snapshots`, `outbox_events`, `outbox_consumer_receipts`, or `seller_tax_settings` (except public-safe computed breakdowns).
- **RPC Function Security:**
  - All Phase 4 RPCs must be declared:
    ```sql
    SECURITY DEFINER
    SET search_path = pg_catalog, public
    ```
  - Qualify every table/type/function reference (`public.orders`, `pg_catalog.now()`, `pg_catalog.gen_random_uuid()`).
  - Lock down execution privileges explicitly:
    ```sql
    REVOKE ALL ON FUNCTION public.<rpc_name>(...) FROM PUBLIC, anon, authenticated;
    GRANT EXECUTE ON FUNCTION public.<rpc_name>(...) TO service_role;
    ```

---

## 7. Exact RPC Names & Signatures

| RPC Name | Parameter Signature | Return Type |
| :--- | :--- | :--- |
| `create_order_with_reservations` | `(p_payload jsonb)` | `jsonb` (`OrderRecord`) |
| `get_customer_order_detail` | `(p_order_ref text, p_customer_id uuid)` | `jsonb` (`OrderRecord \| null`) |
| `get_order_detail_internal` | `(p_order_id uuid)` | `jsonb` (`OrderRecord \| null`) |
| `get_order_by_gateway_ref` | `(p_gateway_order_ref text)` | `jsonb` (`OrderRecord \| null`) |
| `list_customer_orders` | `(p_customer_id uuid)` | `jsonb` (`OrderRecord[]`) |
| `update_order_state_and_reservation` | `(p_order_id uuid, p_next_order_status text, p_next_payment_status text, p_next_reservation_status text, p_release_reserved_stock boolean, p_invoice_number text, p_invoice_issued_at timestamptz, p_tracking_event jsonb)` | `jsonb` (`OrderRecord`) |
| `reconcile_cashfree_payment_atomic` | `(p_order_id uuid, p_gateway_order_ref text, p_verified_state text, p_cf_order_id text, p_cf_payment_id text, p_amount_paise bigint, p_currency text, p_invoice_number text, p_reconciled_at timestamptz, p_failure_reason text, p_from_webhook boolean, p_tracking_event jsonb)` | `jsonb` (`ReconcileCashfreePaymentResult`) |
| `re_reserve_order_for_retry` | `(p_order_id uuid)` | `jsonb` (`{ reserved: boolean, order: OrderRecord }`) |
| `list_expired_pending_orders` | `(p_now timestamptz)` | `jsonb` (`OrderRecord[]`) |
| `expire_online_pending_order_atomic` | `(p_order_id uuid, p_now timestamptz, p_tracking_event jsonb)` | `jsonb` (`{ expired: boolean, order: OrderRecord \| null }`) |
| `release_cod_order_reservations_atomic` | `(p_order_id uuid, p_release_reason text, p_next_order_status text, p_tracking_event jsonb)` | `jsonb` (`{ released: boolean, order: OrderRecord }`) |
| `claim_outbox_events_atomic` | `(p_limit integer, p_lease_seconds integer, p_now timestamptz)` | `SETOF public.outbox_events` |
| `complete_outbox_event` | `(p_event_id uuid, p_lease_token uuid, p_now timestamptz)` | `boolean` |
| `fail_outbox_event` | `(p_event_id uuid, p_lease_token uuid, p_error text, p_next_available_at timestamptz, p_now timestamptz)` | `jsonb` (`{ status: text, attempts: integer }`) |
| `defer_outbox_event` | `(p_event_id uuid, p_lease_token uuid, p_next_available_at timestamptz)` | `boolean` |

*(Retired RPC — do NOT create: `try_re_reserve_and_confirm_order` has been superseded completely by `reconcile_cashfree_payment_atomic`.)*

---

## 8 & 9. Exact JSONB Input and Return Structures

### 9.1 `OrderRecord` JSONB Shape (Returned by Order RPCs & Inside Reconciliation)
Notice exact **camelCase** keys expected by TypeScript (`orders/types.ts`):
```json
{
  "id": "uuid",
  "orderNumber": "VDY-2026-...",
  "gatewayOrderRef": "vdy_cf_...",
  "customerId": "uuid",
  "orderStatus": "payment_pending | confirmed | processing | packed | shipped | out_for_delivery | delivered | cancelled | failed | returned | refunded",
  "paymentStatus": "pending | paid | failed | refunded | refund_required",
  "paymentMethod": "cashfree_online | cod",
  "estimatedDeliveryText": "string",
  "trackingNumber": "string | null",
  "courierName": "string | null",
  "deliveryOtpStatus": "unavailable | verification_pending | otp_verified | delivery_completed",
  "deliveryOtpVerifiedAt": "iso8601 | null",
  "invoiceNumber": "INV-2026-... | null",
  "invoiceIssuedAt": "iso8601 | null",
  "invoiceAvailable": false,
  "expiresAt": "iso8601",
  "reservationStatus": "reserved | committed | released",
  "createdAt": "iso8601",
  "updatedAt": "iso8601",
  "shippingAddress": {
    "id": "string",
    "fullName": "string",
    "mobileNumber": "string",
    "houseFlatNumber": "string",
    "streetArea": "string",
    "landmark": "string (omit if null)",
    "city": "string",
    "state": "string",
    "pinCode": "string",
    "country": "string",
    "addressType": "Home | Work | Other",
    "isDefault": true,
    "mapCoordinates": { "lat": 0, "lng": 0 },
    "selectedLocationLabel": "string | null"
  },
  "billing": {
    "currency": "INR",
    "productSubtotalPaise": 0,
    "productDiscountPaise": 0,
    "couponCode": "string | null",
    "couponDiscountPaise": 0,
    "deliveryFeePaise": 0,
    "packagingFeePaise": 0,
    "otherFeePaise": 0,
    "taxableAmountPaise": 0,
    "cgstPaise": 0,
    "sgstPaise": 0,
    "igstPaise": 0,
    "roundingAdjustmentInr": 0,
    "taxInclusive": true,
    "taxMode": "intra_state_cgst_sgst | inter_state_igst",
    "sellerState": "string",
    "sellerGstin": "string",
    "supplyState": "string",
    "finalPayablePaise": 0,
    "finalPayableInr": 0
  },
  "items": [
    {
      "id": "uuid",
      "orderId": "uuid",
      "productId": "uuid",
      "variantId": "uuid",
      "slug": "string",
      "title": "string",
      "subtitle": "string",
      "sku": "string",
      "hsnCode": "string",
      "size": "M",
      "colorName": "string",
      "quantity": 1,
      "unitMrpPaise": 0,
      "unitSellingPaise": 0,
      "unitDiscountPaise": 0,
      "couponDiscountAllocatedPaise": 0,
      "netLineAmountPaise": 0,
      "gstRatePercent": 12,
      "taxableAmountPaise": 0,
      "cgstPaise": 0,
      "sgstPaise": 0,
      "igstPaise": 0,
      "totalTaxPaise": 0,
      "lineTotalWithTaxPaise": 0,
      "publicId": "string",
      "tone": "optional",
      "silhouette": "optional"
    }
  ],
  "timeline": [
    {
      "key": "order_placed",
      "label": "Order Placed",
      "status": "completed",
      "timestamp": "iso8601 | null",
      "description": "string",
      "locationOrHub": "string | null"
    }
  ]
}
```
*Strict Privacy Rule:* `unitCostPaise` / `costPriceInr` must **never** appear anywhere inside `OrderRecord` JSONB!

### 9.2 `create_order_with_reservations(p_payload)` Input JSONB
```json
{
  "orderNumber": "VDY-2026-...",
  "gatewayOrderRef": "vdy_cf_...",
  "customerId": "uuid",
  "orderStatus": "payment_pending",
  "paymentStatus": "pending",
  "paymentMethod": "cashfree_online | cod",
  "estimatedDeliveryText": "string",
  "expiresAt": "iso8601",
  "couponId": "uuid | null",
  "shippingAddress": { "...CustomerAddressDto..." },
  "billing": { "...OrderBillingSnapshot..." },
  "initialTimeline": [ { "...OrderTrackingStageDto..." } ],
  "items": [
    {
      "productId": "uuid",
      "variantId": "uuid",
      "quantity": 1,
      "snapshot": { "...Omit<OrderItemSnapshotRecord, 'id' | 'orderId'>..." }
    }
  ]
}
```

### 9.3 `reconcile_cashfree_payment_atomic(...)` Return JSONB
```json
{
  "outcome": "confirmed | already_reconciled | refund_required | failed | pending_no_op",
  "order": { "...OrderRecord..." },
  "paymentTransaction": { "...DbPaymentTransactionRow | null..." },
  "outboxEventQueued": true
}
```

---

## 10. Error Messages & SQLSTATE Mappings

| PostgreSQL Exception / SQLSTATE | Backend Repository Error Class & Code | HTTP Status |
| :--- | :--- | :--- |
| SQLSTATE `23505` on `idempotency_keys(customer_id, idempotency_key)` | Handled by `SupabaseIdempotencyRepository` (`replay` / `conflict` / `in_progress`) | `200` / `409` |
| SQLSTATE `23505` on `webhook_events(provider, event_key)` | Handled by `SupabasePaymentRepository.recordWebhookEventIfNew` → `{ inserted: false }` | `200` (`duplicate: true`) |
| `RAISE EXCEPTION 'insufficient_stock'` | `ConflictError(..., 'INSUFFICIENT_STOCK')` | `409` |
| `RAISE EXCEPTION 'coupon_limit_exceeded'` | `ConflictError(..., 'COUPON_LIMIT_EXCEEDED')` | `409` |
| `RAISE EXCEPTION 'invalid_variant'` | `UnprocessableEntityError(..., 'INVALID_VARIANT')` | `422` |
| `RAISE EXCEPTION 'invalid_reconciliation_state'` | `ConflictError(..., 'INVALID_RECONCILIATION_STATE')` | `409` |
| SQLSTATE `23514` (`CHECK (current_global_uses >= 0)`) | Never masked; bubbles as `500 InternalServerError` indicating invariant bug | `500` |

---

## 11. Locking Order & Transaction Boundaries

To prevent circular deadlocks across concurrent checkouts, webhooks, verify calls, retries, and expiry sweeps, enforce this strict lock acquisition hierarchy in every multi-table RPC:
1. **`orders` row (`SELECT ... FROM public.orders WHERE id = p_order_id FOR UPDATE`)** *(when mutating an existing order)*
2. **`product_variants` rows (`FOR UPDATE ORDER BY id`)** *(always lock variants sorted deterministically by `variant_id ASC`!)*
3. **`products` rows (`FOR SHARE ORDER BY id`)** *(to read `status = 'published'` & `cost_price_inr`)*
4. **`coupons` row (`FOR UPDATE`)** + existing `coupon_redemptions` rows for `(coupon_id, customer_id)` (`FOR UPDATE`)
5. **`inventory_reservations`**, **`payment_transactions`**, **`outbox_events`**

Never lock `coupons` before `product_variants` in one RPC and reverse that order in another.

---

## 12. Canonical Coupon Lifecycle (`coupons` + `coupon_redemptions`)

- **`create_order_with_reservations`:**
  1. If `couponId` is supplied, lock `coupons` row (`FOR UPDATE`) and active `coupon_redemptions` (`FOR UPDATE`).
  2. Check `active = true`, date window, `max_global_uses IS NULL OR current_global_uses < max_global_uses`, and customer count `WHERE coupon_id = v_coupon_id AND customer_id = v_customer_id AND status IN ('reserved', 'committed') < max_uses_per_customer`. If any fails, `RAISE EXCEPTION 'coupon_limit_exceeded'`.
  3. Increment `coupons.current_global_uses = current_global_uses + 1`.
  4. Insert `coupon_redemptions` with `status = CASE WHEN p_payment_method = 'cod' THEN 'committed' ELSE 'reserved' END`.
- **Releasing Coupon (`expire_online_pending_order_atomic`, online `FAILED`, unpaid online cancel, or `release_cod_order_reservations_atomic`):**
  - Only when existing `coupon_redemptions.status IN ('reserved', 'committed')`: update `status = 'released'` and decrement `coupons.current_global_uses = current_global_uses - 1` (guarded by `CHECK (current_global_uses >= 0)`).
- **Re-reserving (`re_reserve_order_for_retry` / `reconcile_cashfree_payment_atomic` Outcome 3):**
  - If `coupon_redemptions.status = 'released'`, re-check global and per-customer limits under `FOR UPDATE`; increment `current_global_uses + 1` and set `'reserved'` (for retry) or `'committed'` (for confirmed late payment).

---

## 13. Online Expiry vs COD Reservation Lifecycle

### Online Pending Expiry (`expire_online_pending_order_atomic`)
- `list_expired_pending_orders(p_now)` selects ONLY rows where:
  `payment_method = 'cashfree_online' AND order_status = 'payment_pending' AND payment_status = 'pending' AND expires_at <= p_now`.
- `expire_online_pending_order_atomic(p_order_id, p_now, p_tracking_event)`:
  1. Lock `orders` row `FOR UPDATE`. If not eligible (`payment_method <> 'cashfree_online'` or `order_status <> 'payment_pending'` or `payment_status <> 'pending'` or `expires_at > p_now`), return `{"expired": false, "order": <OrderRecord>}`.
  2. Release `'reserved'` `inventory_reservations` (`-> 'released'`) and restore `product_variants.stock_qty`.
  3. Release `'reserved'` `coupon_redemptions` (`-> 'released'`) and decrement `coupons.current_global_uses - 1`.
  4. Set `order_status = 'failed'`, `payment_status = 'failed'`, `reservation_status = 'released'`, append tracking event, return `{"expired": true, "order": <OrderRecord>}`.

### COD Lifecycle (`create_order_with_reservations` + `release_cod_order_reservations_atomic`)
- COD placement starts with `orders.reservation_status = 'committed'` and `coupon_redemptions.status = 'committed'`.
- `expire_online_pending_order_atomic` **never** modifies COD orders.
- `release_cod_order_reservations_atomic(p_order_id, p_release_reason, p_next_order_status, p_tracking_event)`:
  1. Lock `orders` row `FOR UPDATE`.
  2. Eligible **strictly** when `payment_method = 'cod' AND payment_status = 'pending' AND reservation_status <> 'released'`.
  3. Releases `'committed' -> 'released'` stock back to `product_variants.stock_qty`, releases `'committed' -> 'released'` coupon redemption (decrementing `current_global_uses`), transitions `order_status = p_next_order_status` (`'cancelled'` for pre-dispatch cancel or `'returned'` for courier RTO), sets `reservation_status = 'released'`.
  4. Paid & delivered COD orders (`payment_status IN ('paid', 'refunded')`) return `{"released": false, "order": <OrderRecord>}` and preserve `'committed'` coupon status permanently (including across post-delivery returns/refunds).

---

## 14. Payment Reconciliation Lifecycle (`reconcile_cashfree_payment_atomic`)

Both `POST /webhooks/cashfree` and `POST /api/v1/checkout/payments/verify` invoke `reconcile_cashfree_payment_atomic`:
1. **`p_verified_state IN ('PENDING', 'NOT_ATTEMPTED')`:** Returns `{"outcome": "pending_no_op", ...}`.
2. **`p_verified_state IN ('FAILED', 'USER_DROPPED')`:** Ignored idempotently if order is already paid or confirmed+ (`"already_reconciled"`). Otherwise releases reserved stock + reserved coupon redemption once, sets `order_status = 'failed'`, `payment_status = 'failed'`, `reservation_status = 'released'`, updates `payment_transactions.status = 'failed'`.
3. **`p_verified_state = 'PAID'` across all 5 outcomes:**
   - **Outcome 1 (Already Paid — `orders.payment_status = 'paid'`):**
     - Same/null `cf_payment_id`: idempotent no-op (`"already_reconciled"`), zero duplicate invoice/stock/coupon/outbox changes.
     - Different unseen `cf_payment_id`: insert duplicate `payment_transactions` row (`status = 'paid'`, enforcing `uq_payment_tx_provider_cf_payment`), leave confirmed order/invoice untouched, enqueue `outbox_events` (`event_type = 'duplicate_payment_refund_required'`, `dedup_key = 'duplicate_payment_refund_required:' || p_cf_payment_id`) → `{"outcome": "refund_required", ...}`.
   - **Outcome 2 (Active Online Reservation — `payment_pending`, `pending`, `reserved`):**
     - Commit `inventory_reservations` (`'committed'`) + `coupon_redemptions` (`'committed'`), set `order_status = 'confirmed'`, `payment_status = 'paid'`, `reservation_status = 'committed'`, set `invoice_number = COALESCE(invoice_number, p_invoice_number)` / `invoice_issued_at = COALESCE(invoice_issued_at, p_reconciled_at)` / `invoice_available = true`, mark `payment_transactions.status = 'paid'`, append tracking event, enqueue `'order_confirmed'` (`dedup_key = 'order_confirmed:' || p_order_id`) → `{"outcome": "confirmed", ...}`.
   - **Outcome 3 (Late Payment After Expiry/Failure — `order_status IN ('payment_pending','failed')`, `payment_status IN ('pending','failed')`, `reservation_status = 'released'`):**
     - Check variant stock & coupon capacity under lock.
     - If both available: re-deduct stock, commit stock & coupon (`+1` `current_global_uses`), confirm order + issue invoice + enqueue `'order_confirmed'` → `{"outcome": "confirmed", ...}`.
     - If either unavailable: preserve `payment_transactions.status = 'paid'` and `orders.payment_status = 'paid'` (no new status enum invented!), set `order_status = 'cancelled'`, keep `reservation_status = 'released'`, `invoice_available = false`, `invoice_number = NULL`, append tracking event, enqueue `'order_refund_required'` (`dedup_key = 'order_refund_required:' || p_order_id`) → `{"outcome": "refund_required", ...}`.
   - **Outcome 4 (Late Payment After Cancellation — `order_status = 'cancelled'`, `payment_status IN ('pending','failed')`):**
     - Never resurrect cancelled order! Preserve `payment_transactions.status = 'paid'` and `orders.payment_status = 'paid'`, keep `order_status = 'cancelled'`, `reservation_status = 'released'`, `invoice_available = false`, `invoice_number = NULL`, append tracking event, enqueue `'order_refund_required'` (`dedup_key = 'order_refund_required:' || p_order_id`) → `{"outcome": "refund_required", ...}`.
   - **Outcome 5 (Non-online Order — `payment_method <> 'cashfree_online'`):**
     - `RAISE EXCEPTION 'invalid_reconciliation_state';` → mapped to `409 INVALID_RECONCILIATION_STATE`.

---

## 15. Outbox Producer & Consumer Requirements

- **Producer:** Enqueue inside `reconcile_cashfree_payment_atomic` using `INSERT INTO public.outbox_events (...) ON CONFLICT (dedup_key) DO NOTHING`.
- **Webhook Deduplication Order (Enforced in `PaymentService.processCashfreeWebhook`):**
  1. Verify Cashfree HMAC signature & timestamp window, then validate payload.
  2. Load order & verify currency + `amount_paise`.
  3. Call `reconcile_cashfree_payment_atomic`.
  4. **Only after step 3 commits cleanly**, insert into `webhook_events (provider, event_key, ...)` (`23505` returns `200 OK { duplicate: true, processed: false }`).
- **Worker Lease & Retry RPCs (`OutboxRelayWorker`):**
  - `claim_outbox_events_atomic(p_limit, p_lease_seconds, p_now)`: Uses `FOR UPDATE SKIP LOCKED` on rows where `(status = 'pending' AND available_at <= p_now)` OR `(status = 'processing' AND locked_until <= p_now)`, sets `status = 'processing'`, `attempts = attempts + 1`, `lease_token = pg_catalog.gen_random_uuid()`, `locked_until = p_now + make_interval(secs => p_lease_seconds)`.
  - `complete_outbox_event(p_event_id, p_lease_token, p_now)`: Updates `status = 'processed'`, `processed_at = p_now`, `lease_token = NULL`, `locked_until = NULL` `WHERE id = p_event_id AND status = 'processing' AND lease_token = p_lease_token`. Returns `FOUND`.
  - `fail_outbox_event(p_event_id, p_lease_token, p_error, p_next_available_at, p_now)`: Incremented `attempts` already happened on claim; if `attempts >= max_attempts` sets `status = 'dead_letter'`, else sets `status = 'pending'` and `available_at = p_next_available_at`, clears `lease_token`/`locked_until`, records `last_error = p_error`.
  - `defer_outbox_event(p_event_id, p_lease_token, p_next_available_at)`: Used when `NotificationDispatcherPort` reports `NOTIFICATION_SERVICE_UNCONFIGURED`; resets `status = 'pending'`, clears `lease_token = NULL` and `locked_until = NULL`, sets `available_at = p_next_available_at`, and decrements the claim-time `attempts` increment back to `GREATEST(attempts - 1, 0)` (ZERO net `attempts` increment, ZERO `dead_letter` transition). Returns `FOUND`. Additionally, `OutboxRelayWorker.runOnce()` checks `notifications.isConfigured()` before calling `claimEvents` when relying on default notification handlers.
- **Consumer Execution & At-Least-Once Limitation:**
  1. Check `outbox_consumer_receipts` for `(consumer_name, dedup_key)` **before** calling provider.
  2. Call external provider passing `dedup_key` as `idempotencyKey`.
  3. Insert into `outbox_consumer_receipts` **only after** provider acceptance (never before).
  4. Complete outbox row under matching `lease_token`.
  5. *Documented Limitation:* This provides **at-least-once** delivery (not distributed 2PC). If a worker crashes after provider acceptance and before `outbox_consumer_receipts` / `complete_outbox_event` commits, the lease expires and another worker reclaims the row; providers honoring `dedup_key` deduplicate end-to-end, while providers without native idempotency keys retain a narrow duplicate window under mid-commit crash.

---

## 16. COGS Snapshot Contract (`order_item_cost_snapshots`)

- Captured atomically inside `create_order_with_reservations` for every inserted `order_items` row:
  ```sql
  CASE
    WHEN p.cost_price_inr IS NOT NULL THEN ROUND(p.cost_price_inr * 100)::bigint
    ELSE NULL
  END
  ```
- **Never** substitute `0` when `products.cost_price_inr IS NULL` (Phase 5 COGS profit waterfall relies on `NULL` to avoid overstating profit!).
- Attach an immutability trigger (`BEFORE UPDATE OR DELETE ON public.order_item_cost_snapshots`) raising an exception so historical COGS snapshots cannot be tampered with retroactively.

---

## 17. Seller Tax Configuration Contract (`seller_tax_settings`)

- Backend queries `public.seller_tax_settings WHERE is_active = true`.
- Enforce `uq_seller_tax_settings_one_active` (`UNIQUE (is_active) WHERE is_active = true`) so only one active row can exist.
- **Production Behavior (`NODE_ENV=production`):** If the DB query fails, times out, returns zero active rows, or contains a malformed GSTIN, `SupabaseProductTaxRepository` **fails closed with HTTP `503 TAX_CONFIGURATION_UNAVAILABLE`** — it never silently falls back to `SELLER_STATE`, `SELLER_GSTIN`, or `GST_TAX_INCLUSIVE`.
- **Non-Production Development/Test Fallback:** Env GST vars are consulted **only** when `NODE_ENV !== 'production'` and Supabase is unconfigured.

---

## 18. Deferred Phase 5 & Phase 6 Dependencies

- The following tables remain **Phase 5 / Phase 6 dependencies** (not written inside Phase 4 RPCs):
  - Phase 5: `order_refunds`, `shipments`, `stock_movements`, `financial_expenses`, `credit_notes`, `collections`, `drop_schedules`, `pre_order_campaigns`, `pre_order_reservations`
  - Phase 6: `return_requests`, `return_items`, `return_pickups`, `return_refunds`, `delivery_otp_challenges`, `product_reviews`
- **Phase 4 → Phase 5 Refund Handoff:** Phase 4 does **not** insert into `order_refunds`. Instead, `reconcile_cashfree_payment_atomic` enqueues durable `'order_refund_required'` and `'duplicate_payment_refund_required'` events into `outbox_events`, which Phase 5 refund orchestration and admin operational alerts consume deterministically.
