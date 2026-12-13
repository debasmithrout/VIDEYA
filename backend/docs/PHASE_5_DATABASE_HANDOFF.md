# VIDEYA — Phase 5 Database Integration Handoff (`supabase/` & PostgreSQL RPC Contract)

**Backend Anchor Branch:** `backend`
**Audience:** Sadar (Database & Provider Connectivity Owner)
**Scope:** Canonical PostgreSQL schema, constraints, partial unique indexes, RLS/privileges, transactional RPCs, IST boundary semantics, COGS/GST integrity, and Phase 6 `RESTOCK` compatibility matching all 7 finalized Phase 5 TypeScript repositories 1:1.

---

## 1. Required Phase 5 Tables & Cross-Phase Boundaries

| Table | Module / Reader / Writer | Purpose |
| :--- | :--- | :--- |
| `categories` | `admin-catalog` | Storefront category definitions (`slug`, `sort_order`, `active`) |
| `products` | `admin-catalog`, `catalog` | Canonical product catalog (`title`, `subtitle`, `price_inr`, `compare_at_price_inr`, `cost_price_inr`, `media`, `specs`) |
| `product_variants` | `admin-catalog`, `admin-inventory`, `orders` | Variant SKUs, sizes, colors, stock counters (`stock_qty`, `low_stock_threshold`) |
| `product_images` | `admin-catalog`, `catalog` | Ordered Cloudinary product gallery & primary image metadata |
| `stock_movements` | `admin-inventory` (`adjust_variant_stock_atomic`), `returns` (`RESTOCK`) | Immutable stock adjustment & restock audit ledger with `(variant_id, idempotency_key)` deduplication |
| `collections` | `admin-collections` | Curated editorial/seasonal collections (`slug`, `published`, `archived`, IST schedule) |
| `collection_products` | `admin-collections` | Ordered M:N product links (`position`) belonging to `collections` |
| `drop_schedules` | `admin-collections` | Timed drop campaigns (`code`, `phase`, IST windows, `auto_publish_blocked_reason`) |
| `drop_schedule_products` | `admin-collections` | Ordered M:N product links (`position`) belonging to `drop_schedules` |
| `pre_order_campaigns` | `admin-preorders` | Pre-order campaigns with strict capacity cap (`max_quantity_limit`, `reserved_qty`, independent of `product_variants`) |
| `pre_order_reservations` | `admin-preorders` (`reserve_preorder_allocation_atomic`) | Atomic per-order pre-order reservations (`order_number`, `idempotency_key`, `fulfillment_status`) |
| `shipments` | `admin-orders` | Shiprocket fulfilment records enforcing at most one active non-cancelled shipment per order |
| `order_refunds` | `admin-orders` | Gateway refund ledger supporting multi-capture partial/full refunds via `cf_payment_id` and `outbox_dedup_key` |
| `courier_webhook_events` | `admin-orders` | Isolated post-processing Shiprocket webhook deduplication table (Cashfree `webhook_events` remains separate) |
| `financial_expenses` | `admin-finance` | Operator-recorded logistics, MDR, marketing, and return expenses (`expense_date_ist`, nullable `amount_paise`) |
| `credit_notes` | `admin-finance` | GST credit-note reversal records (`taxable_reversal_paise`, CGST/SGST/IGST reversals) |

*(Referenced Phase 4 read dependencies: `orders`, `order_items`, `order_item_cost_snapshots`, `gst_tax_breakdowns`, `payment_transactions`, `inventory_reservations`, `admin_activity_logs`.)*

---

## 2. Canonical Table Schemas, Columns & PostgreSQL Types

### 2.1 `categories`
- `id text PRIMARY KEY` (or `uuid PRIMARY KEY DEFAULT gen_random_uuid()`, stringified in JSON)
- `slug text NOT NULL` — `'sweaters' | 'cardigans' | 'thermals' | 'outerwear' | 'accessories'`
- `name text NOT NULL`
- `description text NOT NULL DEFAULT ''`
- `image_url text NULL`
- `sort_order integer NOT NULL DEFAULT 0`
- `active boolean NOT NULL DEFAULT true`
- `created_at timestamptz NOT NULL DEFAULT now()`
- `updated_at timestamptz NOT NULL DEFAULT now()`
- Constraint: `UNIQUE (slug)`

### 2.2 `products`, `product_variants` & `product_images` (Phase 3/5 Shared Canonical Columns)

#### `products`
- `id text PRIMARY KEY` *(UUID string; if defined as `uuid`, `collection_products.product_id` and `drop_schedule_products.product_id` MUST match the exact type of `products.id`)*
- `slug text NOT NULL UNIQUE`
- `sku_prefix text NOT NULL UNIQUE`
- `title text NOT NULL` *(mapped <-> Admin `name`)*
- `subtitle text NOT NULL DEFAULT ''` *(mapped <-> Admin `description`)*
- `fabric_spec text NOT NULL DEFAULT ''` *(synced from `specs.fabric`)*
- `brand text NOT NULL DEFAULT 'VIDEYA'`
- `category text NOT NULL CHECK (category IN ('tailoring', 'streetwear', 'outerwear', 'trousers', 'knitwear', 'dresses', 'accessories'))`
- `collection text NOT NULL DEFAULT ''`
- `collection_tags text[] NOT NULL DEFAULT '{}'`
- `price_inr integer NOT NULL CHECK (price_inr >= 0)` *(mapped <-> Admin `regularPriceInr`)*
- `compare_at_price_inr integer NULL` *(mapped <-> Admin `salePriceInr`)*
- `cost_price_inr integer NULL CHECK (cost_price_inr IS NULL OR cost_price_inr >= 0)` *(OWNER-only sensitive column; NEVER exposed by `catalog` or `admin-inventory`)*
- `status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'archived'))`
- `pre_order_enabled boolean NOT NULL DEFAULT false`
- `media jsonb NOT NULL DEFAULT '{}'::jsonb` (`frontImage`, `backImage`, `gallery`, optional `videoUrl`, `model3DUrl`)
- `specs jsonb NOT NULL DEFAULT '{}'::jsonb` (`fabric`, `gsm`, `fit`, `color`, `material`, `careInstructions`)
- `assets3d jsonb NULL` *(preserved for public catalog compatibility)*
- `created_at timestamptz NOT NULL DEFAULT now()`
- `updated_at timestamptz NOT NULL DEFAULT now()`

#### `product_variants`
- `id text PRIMARY KEY`
- `product_id text NOT NULL REFERENCES public.products(id) ON DELETE CASCADE`
- `sku text NOT NULL UNIQUE`
- `size text NOT NULL CHECK (size IN ('XXS', 'XS', 'S', 'M', 'L', 'XL', 'XXL', 'XXXL'))`
- `color_name text NOT NULL`
- `color_hex text NOT NULL`
- `stock_qty integer NOT NULL DEFAULT 0 CHECK (stock_qty >= 0)`
- `low_stock_threshold integer NOT NULL DEFAULT 5 CHECK (low_stock_threshold >= 0)`
- `price_override_inr integer NULL CHECK (price_override_inr IS NULL OR price_override_inr >= 0)`
- `active boolean NOT NULL DEFAULT true`
- `created_at timestamptz NOT NULL DEFAULT now()`
- `updated_at timestamptz NOT NULL DEFAULT now()`

#### `product_images`
- `id text PRIMARY KEY`
- `product_id text NOT NULL REFERENCES public.products(id) ON DELETE CASCADE`
- `public_id text NOT NULL`
- `url text NOT NULL`
- `alt text NOT NULL DEFAULT ''`
- `is_primary boolean NOT NULL DEFAULT false`
- `sort_order integer NOT NULL DEFAULT 0`
- `variant_type text NOT NULL CHECK (variant_type IN ('front', 'back', 'detail', 'gallery'))`
- `created_at timestamptz NOT NULL DEFAULT now()`
- Partial unique index (recommended): `CREATE UNIQUE INDEX uq_product_images_one_primary ON public.product_images (product_id) WHERE is_primary = true;` *(backend clears `is_primary = false` before promoting a new primary image)*.

### 2.3 `stock_movements`
- `id uuid PRIMARY KEY DEFAULT gen_random_uuid()`
- `product_id text NOT NULL REFERENCES public.products(id) ON DELETE RESTRICT`
- `product_name text NOT NULL`
- `variant_id text NOT NULL REFERENCES public.product_variants(id) ON DELETE RESTRICT`
- `variant_sku text NOT NULL`
- `size text NOT NULL`
- `movement_type text NOT NULL CHECK (movement_type IN ('ADMIN_ADJUSTMENT', 'RESTOCK', 'ORDER_RESERVE', 'ORDER_RELEASE', 'ORDER_COMMIT'))`
- `delta_qty integer NOT NULL`
- `before_qty integer NOT NULL CHECK (before_qty >= 0)`
- `after_qty integer NOT NULL CHECK (after_qty >= 0)`
- `reason text NOT NULL`
- `reference_type text NULL`
- `reference_id text NULL`
- `admin_id uuid NULL` *(MUST allow `NULL` for `'SYSTEM'` Phase 6 automated return restocks)*
- `admin_name text NOT NULL`
- `admin_role text NOT NULL CHECK (admin_role IN ('OWNER', 'MANAGER', 'INVENTORY_STAFF', 'ORDER_STAFF', 'CONTENT_STAFF', 'SYSTEM'))`
- `idempotency_key text NULL`
- `timestamp timestamptz NOT NULL DEFAULT now()`

**Required Constraints & Indexes:**
- Partial unique index: `CREATE UNIQUE INDEX uq_stock_movements_variant_idempotency ON public.stock_movements (variant_id, idempotency_key) WHERE idempotency_key IS NOT NULL;`
- Index: `CREATE INDEX idx_stock_movements_variant_timestamp ON public.stock_movements (variant_id, timestamp DESC);`
- Index: `CREATE INDEX idx_stock_movements_product_timestamp ON public.stock_movements (product_id, timestamp DESC);`

### 2.4 `collections` & `collection_products`

#### `collections`
- `id uuid PRIMARY KEY DEFAULT gen_random_uuid()`
- `slug text NOT NULL UNIQUE`
- `title text NOT NULL`
- `description text NOT NULL DEFAULT ''`
- `cover_image_url text NOT NULL DEFAULT ''`
- `sort_order integer NOT NULL DEFAULT 0`
- `published boolean NOT NULL DEFAULT false`
- `archived boolean NOT NULL DEFAULT false`
- `launch_date_ist timestamptz NOT NULL`
- `closing_date_ist timestamptz NULL`
- `created_at timestamptz NOT NULL DEFAULT now()`
- `updated_at timestamptz NOT NULL DEFAULT now()`

#### `collection_products`
- `collection_id uuid NOT NULL REFERENCES public.collections(id) ON DELETE CASCADE`
- `product_id text NOT NULL REFERENCES public.products(id) ON DELETE RESTRICT` *(must match `public.products(id)` type)*
- `position integer NOT NULL DEFAULT 0`
- `PRIMARY KEY (collection_id, product_id)`
- Index: `CREATE INDEX idx_collection_products_order ON public.collection_products (collection_id, position ASC);`

### 2.5 `drop_schedules` & `drop_schedule_products`

#### `drop_schedules` *(canonical table name; do not rename)*
- `id uuid PRIMARY KEY DEFAULT gen_random_uuid()`
- `code text NOT NULL UNIQUE`
- `title text NOT NULL`
- `phase text NOT NULL CHECK (phase IN ('DRAFT', 'TEASER', 'LIVE', 'ENDED', 'ARCHIVED'))`
- `launch_date_ist timestamptz NOT NULL`
- `end_date_ist timestamptz NOT NULL`
- `campaign_banner_url text NOT NULL DEFAULT ''`
- `pre_order_enabled boolean NOT NULL DEFAULT false`
- `published boolean NOT NULL DEFAULT false`
- `auto_publish_blocked_reason text NOT NULL DEFAULT ''`
- `created_at timestamptz NOT NULL DEFAULT now()`
- `updated_at timestamptz NOT NULL DEFAULT now()`

#### `drop_schedule_products`
- `drop_schedule_id uuid NOT NULL REFERENCES public.drop_schedules(id) ON DELETE CASCADE`
- `product_id text NOT NULL REFERENCES public.products(id) ON DELETE RESTRICT` *(must match `public.products(id)` type)*
- `position integer NOT NULL DEFAULT 0`
- `PRIMARY KEY (drop_schedule_id, product_id)`
- Index: `CREATE INDEX idx_drop_schedule_products_order ON public.drop_schedule_products (drop_schedule_id, position ASC);`

### 2.6 `pre_order_campaigns` & `pre_order_reservations`

#### `pre_order_campaigns`
- `id uuid PRIMARY KEY DEFAULT gen_random_uuid()`
- `product_id text NULL REFERENCES public.products(id) ON DELETE SET NULL`
- `product_name text NOT NULL`
- `sku_prefix text NOT NULL`
- `is_new_draft boolean NOT NULL DEFAULT false`
- `image_url text NOT NULL DEFAULT ''`
- `pre_order_price_inr integer NOT NULL CHECK (pre_order_price_inr >= 0)`
- `open_date_ist timestamptz NOT NULL`
- `close_date_ist timestamptz NOT NULL`
- `estimated_dispatch_date_ist timestamptz NOT NULL`
- `max_quantity_limit integer NOT NULL CHECK (max_quantity_limit > 0)`
- `reserved_qty integer NOT NULL DEFAULT 0 CHECK (reserved_qty >= 0 AND reserved_qty <= max_quantity_limit)`
- `fulfilled_qty integer NOT NULL DEFAULT 0 CHECK (fulfilled_qty >= 0)`
- `pending_qty integer NOT NULL DEFAULT 0 CHECK (pending_qty >= 0)`
- `enabled boolean NOT NULL DEFAULT true`
- `status text NOT NULL CHECK (status IN ('Draft', 'Open', 'Sold Out', 'Closed', 'Fulfilled'))`
- `notes text NULL`
- `created_at timestamptz NOT NULL DEFAULT now()`
- `updated_at timestamptz NOT NULL DEFAULT now()`

#### `pre_order_reservations`
- `id uuid PRIMARY KEY DEFAULT gen_random_uuid()`
- `pre_order_id uuid NOT NULL REFERENCES public.pre_order_campaigns(id) ON DELETE RESTRICT`
- `order_number text NOT NULL`
- `customer_name text NOT NULL`
- `customer_email text NOT NULL`
- `size text NOT NULL CHECK (size IN ('S', 'M', 'L', 'XL', 'XXL', 'FREE'))`
- `quantity integer NOT NULL CHECK (quantity > 0)`
- `reserved_at_ist timestamptz NOT NULL`
- `fulfillment_status text NOT NULL DEFAULT 'reserved' CHECK (fulfillment_status IN ('reserved', 'in_production', 'ready', 'dispatched'))`
- `idempotency_key text NULL`

**Required Constraints:**
- `UNIQUE (pre_order_id, order_number)`
- `CREATE UNIQUE INDEX uq_pre_order_reservations_idempotency ON public.pre_order_reservations (idempotency_key) WHERE idempotency_key IS NOT NULL;`
- Business Invariant: Pre-order reservations operate strictly on `pre_order_campaigns` + `pre_order_reservations` and NEVER mutate `product_variants.stock_qty`.

### 2.7 `shipments`
- `id uuid PRIMARY KEY DEFAULT gen_random_uuid()`
- `order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE RESTRICT`
- `order_number text NOT NULL`
- `provider text NOT NULL CHECK (provider IN ('shiprocket'))`
- `provider_shipment_id text NOT NULL`
- `courier_name text NOT NULL`
- `awb_code text NOT NULL UNIQUE`
- `tracking_number text NOT NULL`
- `tracking_url text NOT NULL`
- `dispatch_status text NOT NULL CHECK (dispatch_status IN ('pending_pickup', 'manifested', 'dispatched', 'cancelled'))`
- `delivery_status text NOT NULL CHECK (delivery_status IN ('not_shipped', 'in_transit', 'out_for_delivery', 'delivered', 'rto'))`
- `verified_delivery_at timestamptz NULL`
- `created_at timestamptz NOT NULL DEFAULT now()`
- `updated_at timestamptz NOT NULL DEFAULT now()`

**Required Constraints:**
- Partial unique index (re-manifesting after cancellation MUST remain permitted):
  `CREATE UNIQUE INDEX uq_shipments_one_active_per_order ON public.shipments (order_id) WHERE dispatch_status <> 'cancelled';`
- Do NOT create a plain `UNIQUE (order_id)` constraint.

### 2.8 `order_refunds`
- `id uuid PRIMARY KEY DEFAULT gen_random_uuid()`
- `order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE RESTRICT`
- `order_number text NOT NULL`
- `gateway_order_ref text NOT NULL`
- `refund_id text NOT NULL UNIQUE`
- `cf_refund_id text NULL`
- `cf_payment_id text NULL`
- `outbox_dedup_key text NULL UNIQUE`
- `amount_paise bigint NOT NULL CHECK (amount_paise > 0)`
- `status text NOT NULL CHECK (status IN ('pending', 'completed', 'failed'))`
- `reason text NOT NULL`
- `initiated_by_admin_id uuid NOT NULL REFERENCES public.admin_staff(id) ON DELETE RESTRICT`
- `created_at timestamptz NOT NULL DEFAULT now()`

**Required Constraints (Multi-Capture & Outbox-Safe):**
- NEVER enforce a plain `UNIQUE (order_id)` constraint.
- Partial unique index per gateway payment capture:
  `CREATE UNIQUE INDEX uq_order_refunds_active_cf_payment ON public.order_refunds (cf_payment_id) WHERE cf_payment_id IS NOT NULL AND status IN ('pending', 'completed');`
- Partial unique index per unlinked order refund:
  `CREATE UNIQUE INDEX uq_order_refunds_active_order_unlinked ON public.order_refunds (order_id) WHERE cf_payment_id IS NULL AND status IN ('pending', 'completed');`

### 2.9 `courier_webhook_events` *(Isolated Shiprocket Deduplication)*
- `id uuid PRIMARY KEY DEFAULT gen_random_uuid()`
- `provider text NOT NULL CHECK (provider IN ('shiprocket'))`
- `event_key text NOT NULL`
- `awb_code text NOT NULL`
- `event_type text NOT NULL`
- `payload_hash text NOT NULL`
- `received_at timestamptz NOT NULL DEFAULT now()`
- Constraint: `UNIQUE (provider, event_key)`
- *(Cashfree `webhook_events` contract in Phase 4 remains untouched.)*

### 2.10 `financial_expenses`
- `id uuid PRIMARY KEY DEFAULT gen_random_uuid()`
- `expense_date_ist date NOT NULL`
- `category text NOT NULL CHECK (category IN ('courier_shiprocket', 'packaging_material', 'cashfree_mdr', 'marketing', 'return_pickup', 'refund_handling', 'operating', 'other'))`
- `amount_paise bigint NULL CHECK (amount_paise IS NULL OR amount_paise >= 0)`
- `source text NOT NULL`
- `recording_status text NOT NULL CHECK (recording_status IN ('Recorded', 'Partial', 'Pending Reconciliation'))`
- `reference_id text NULL`
- `explanation text NOT NULL`
- `created_by_admin_id uuid NULL REFERENCES public.admin_staff(id) ON DELETE SET NULL`
- `created_at timestamptz NOT NULL DEFAULT now()`
- Index: `CREATE INDEX idx_financial_expenses_date_ist ON public.financial_expenses (expense_date_ist DESC);`

### 2.11 `credit_notes`
- `id uuid PRIMARY KEY DEFAULT gen_random_uuid()`
- `credit_note_number text NOT NULL UNIQUE`
- `order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE RESTRICT`
- `taxable_reversal_paise bigint NOT NULL CHECK (taxable_reversal_paise >= 0)`
- `cgst_reversal_paise bigint NOT NULL CHECK (cgst_reversal_paise >= 0)`
- `sgst_reversal_paise bigint NOT NULL CHECK (sgst_reversal_paise >= 0)`
- `igst_reversal_paise bigint NOT NULL CHECK (igst_reversal_paise >= 0)`
- `issued_at timestamptz NOT NULL DEFAULT now()`
- Index: `CREATE INDEX idx_credit_notes_issued_at ON public.credit_notes (issued_at DESC);`

---

## 3. PostgreSQL Transactional & Analytics RPC Contracts

All RPC functions MUST be created with `SECURITY DEFINER SET search_path = pg_catalog, public`, locked down via `REVOKE ALL ON FUNCTION ... FROM PUBLIC, anon, authenticated; GRANT EXECUTE ON FUNCTION ... TO service_role;`.

### 3.1 `admin_list_inventory_variants_summary`
- **Parameters:**
  - `p_search text DEFAULT NULL`
  - `p_product_id text DEFAULT NULL`
  - `p_low_stock_only boolean DEFAULT false`
  - `p_out_of_stock_only boolean DEFAULT false`
  - `p_page integer DEFAULT 1`
  - `p_limit integer DEFAULT 25`
- **Returns `jsonb`:** `{ "items": [InventoryVariantSummaryRow...], "total": integer }`
- **Row Keys:** `variant_id`, `product_id`, `product_name`, `sku_prefix`, `category`, `product_status`, `sku`, `size`, `color_name`, `stock_qty`, `reserved_qty` (sum from active `inventory_reservations` where `status = 'reserved'`), `available_qty`, `low_stock_threshold`, `low_stock`, `out_of_stock`, `active`, `updated_at`.
- **Security Invariant:** MUST explicitly project non-sensitive columns ONLY and NEVER select or return `products.cost_price_inr`.

### 3.2 `adjust_variant_stock_atomic`
- **Parameters:**
  - `p_variant_id text`
  - `p_new_qty integer DEFAULT NULL`
  - `p_delta_qty integer DEFAULT NULL`
  - `p_low_stock_threshold integer DEFAULT NULL`
  - `p_reason text`
  - `p_movement_type text DEFAULT 'ADMIN_ADJUSTMENT'`
  - `p_idempotency_key text DEFAULT NULL`
  - `p_admin_id uuid DEFAULT NULL` *(nullable for `'SYSTEM'`)*
  - `p_admin_name text`
  - `p_admin_role text`
- **Atomic Steps:**
  1. If `p_idempotency_key IS NOT NULL`, check `stock_movements WHERE idempotency_key = p_idempotency_key`:
     - If row belongs to a different `variant_id`, `RAISE EXCEPTION 'idempotency_conflict'`.
     - If row matches `variant_id`, lock/load variant summary and return `{ "variant": ..., "movement": ..., "replayed": true }`.
  2. `SELECT * FROM public.product_variants WHERE id = p_variant_id FOR UPDATE`. If absent, `RAISE EXCEPTION 'variant_not_found'`.
  3. Compute `v_after_qty := COALESCE(p_new_qty, v_before_qty + COALESCE(p_delta_qty, 0))`. If `v_after_qty < 0`, `RAISE EXCEPTION 'negative_stock'`.
  4. Update `product_variants` (`stock_qty = v_after_qty`, optional `low_stock_threshold`, `updated_at = now()`).
  5. Insert into `stock_movements` (`admin_id`, `admin_role` supporting `'SYSTEM'`, `movement_type` supporting `'RESTOCK'`, `idempotency_key`).
  6. Return `{ "variant": InventoryVariantSummaryRow, "movement": StockMovementRow, "replayed": false }` (excluding `cost_price_inr`).
- **Exception Tokens Mapped by Backend:** `negative_stock` -> `400 ValidationError`, `idempotency_conflict` / SQLSTATE `23505` -> `409 ConflictError`, `variant_not_found` -> `404 NotFoundError`.

### 3.3 `reserve_preorder_allocation_atomic`
- **Parameters:**
  - `p_preorder_id uuid`
  - `p_order_number text`
  - `p_customer_name text`
  - `p_customer_email text`
  - `p_size text`
  - `p_quantity integer`
  - `p_reserved_at_ist timestamptz`
  - `p_idempotency_key text DEFAULT NULL`
- **Atomic Steps:**
  1. `SELECT * FROM public.pre_order_campaigns WHERE id = p_preorder_id FOR UPDATE`. If absent, `RAISE EXCEPTION 'preorder_not_found'`.
  2. Verify campaign `enabled = true` and `status = 'Open'`; else `RAISE EXCEPTION 'preorder_not_open'`.
  3. If `p_idempotency_key IS NOT NULL` and already exists in `pre_order_reservations`, or `(p_preorder_id, p_order_number)` already exists, `RAISE EXCEPTION 'duplicate_preorder_reservation'`.
  4. Check `reserved_qty + p_quantity <= max_quantity_limit`; else `RAISE EXCEPTION 'preorder_capacity_exceeded'`.
  5. Update `pre_order_campaigns`: `reserved_qty = reserved_qty + p_quantity`, `pending_qty = pending_qty + p_quantity`, and if `reserved_qty + p_quantity >= max_quantity_limit` set `status = 'Sold Out'`, `updated_at = now()`.
  6. Insert row into `pre_order_reservations`. NEVER modify `product_variants.stock_qty`.
  7. Return `{ "campaign": PreOrderCampaignRow, "reservation": PreOrderReservationRow }`.
- **Exception Tokens Mapped by Backend:** `preorder_capacity_exceeded`, `duplicate_preorder_reservation` (or SQLSTATE `23505`), `preorder_not_open` -> `409 ConflictError`; `preorder_not_found` -> `404 NotFoundError`.

### 3.4 `admin_list_orders`
- **Parameters:**
  - `p_status text DEFAULT NULL`
  - `p_payment_status text DEFAULT NULL`
  - `p_search text DEFAULT NULL`
  - `p_start_utc timestamptz DEFAULT NULL` *(inclusive IST day start `[startUtc, endUtc)`)*
  - `p_end_utc timestamptz DEFAULT NULL` *(exclusive next-day IST start)*
  - `p_page integer DEFAULT 1`
  - `p_limit integer DEFAULT 25`
- **Returns `jsonb`:** `{ "items": [OrderRecord...], "total": integer }` hydrated identically to `get_order_detail_internal`.

### 3.5 `admin_update_order_tracking_delivery`
- **Parameters:**
  - `p_order_id uuid`
  - `p_tracking_number text DEFAULT NULL`
  - `p_courier_name text DEFAULT NULL`
  - `p_delivery_otp_verified_at timestamptz DEFAULT NULL`
  - `p_delivery_completed boolean DEFAULT false`
- **Atomic Steps:** Lock `orders` row (`FOR UPDATE`). If missing, `RAISE EXCEPTION 'order_not_found'`. Update `tracking_number`, `courier_name`, optional `delivery_otp_verified_at`, set `delivery_otp_status = 'delivery_completed'` when `p_delivery_completed = true`, and return full `OrderRecord`.

### 3.6 `admin_load_finance_dataset_ist`
- **Parameters:**
  - `p_start_date_ist date` (accepts `'YYYY-MM-DD'`)
  - `p_end_date_ist date` (accepts `'YYYY-MM-DD'`)
- **IST Conversion Rule (CRITICAL):**
  - `v_start_utc := (p_start_date_ist::timestamp AT TIME ZONE 'Asia/Kolkata')`
  - `v_end_utc := ((p_end_date_ist + 1)::timestamp AT TIME ZONE 'Asia/Kolkata')`
  - Filter orders with `o.created_at >= v_start_utc AND o.created_at < v_end_utc` so `23:59:59+05:30` belongs to `p_end_date_ist` and `00:00:00+05:30` belongs to the next IST day.
- **Returns `jsonb`:** `{ "orders": [...], "creditNotes": [...], "expenses": [...], "previousPeriodSummary": { ... } }`
- **CRITICAL COGS & GST Nullability Rules:**
  - Read `unit_cost_paise` strictly from `order_item_cost_snapshots`.
  - If `order_item_cost_snapshots` has `NULL` (or no row) for a line item, return SQL `NULL` (`null` in JSON) — NEVER use `COALESCE(unit_cost_paise, 0)`. Zero (`0`) vs `NULL` changes `cogsComplete` and profit reporting (`INSUFFICIENT_DATA` vs fake `100%` margin).
  - Likewise keep missing `taxableAmountPaise`, `cgstPaise`, `sgstPaise`, `igstPaise`, item `gstPaise`, `actualCourierExpensePaise`, and expense `amountPaise` as SQL `NULL` when unrecorded.
  - Refunds: aggregate `refundedPaise` per order from `order_refunds` (`status = 'completed'`).

### 3.7 `admin_load_dashboard_snapshot_ist`
- **Parameters:**
  - `p_today_ist date`
  - `p_start_date_ist date`
  - `p_end_date_ist date`
- **Returns `jsonb`:** `{ "orderMetrics": {...}, "catalogMetrics": {...}, "campaignMetrics": {...}, "financialCosts": {...}, "trends": [...], "bestSelling": [...] }`
- Must use `[start_utc, end_utc)` derived from `AT TIME ZONE 'Asia/Kolkata'` and preserve `null` on `productCostInr`, `shippingCostInr`, `otherExpensesInr`, and `estimatedGrossProfitInr` when cost coverage is incomplete (`cogsComplete = false` or `expensesComplete = false`).

### 3.8 `process_shiprocket_forward_webhook_atomic`
- **Parameters:**
  - `p_awb_code text`
  - `p_event text` (`'in_transit' | 'out_for_delivery' | 'delivered' | 'rto'`)
  - `p_location text`
  - `p_event_timestamp timestamptz`
  - `p_event_key text`
  - `p_payload_hash text`
  - `p_tracking_event jsonb`
- **Atomic Steps:**
  1. Lock active `shipments` row matching `awb_code = p_awb_code` (`FOR UPDATE`), then lock parent `orders` row (`FOR UPDATE`). Return `order_not_found` / `shipment_not_found` if missing.
  2. Enforce monotonic rank & terminal-state idempotency (`in_transit < out_for_delivery < delivered/rto`) and return `{ "processed": false, "reason": "stale_or_duplicate", "shipment": ShipmentJson, "order": OrderJson }` if stale/already applied.
  3. **Delivery OTP Security Gate (CRITICAL):** If `p_event = 'delivered'` AND `orders.delivery_otp_status = 'verification_pending'` (or NOT IN `('otp_verified', 'delivery_completed', 'unavailable')`), do **NOT** advance `orders.order_status` to `'delivered'`, do **NOT** stamp `delivery_otp_verified_at`, and do **NOT** mark unpaid COD `payment_status = 'paid'`. Record dedupe row inside `courier_webhook_events` (`ON CONFLICT DO NOTHING`) and return `{ "processed": false, "reason": "delivery_otp_pending", "shipment": ShipmentJson, "order": OrderJson }`.
  4. When permitted, update `shipments` (`delivery_status`, `verified_delivery_at`), transition `orders` (`shipped` / `out_for_delivery` / `delivered` / `returned`; if `rto` + unpaid `cod`, atomically release reserved `inventory_reservations` + `product_variants.stock_qty` + `coupon_redemptions` just like `release_cod_order_reservations_atomic`; if `delivered`, set `delivery_otp_status = 'delivery_completed'` and `delivery_otp_verified_at = COALESCE(delivery_otp_verified_at, p_event_timestamp)`), append `order_tracking_events`, and insert into `courier_webhook_events` (`ON CONFLICT (provider, event_key) DO NOTHING`).
  5. Return `{ "processed": true, "shipment": ShipmentJson, "order": OrderJson }`.

### 3.9 `reconcile_order_refund_settlement_atomic`
- **Parameters:**
  - `p_refund_id text` *(Cashfree `RFND-...` identifier — NOT `RET-RFND-...`)*
  - `p_gateway_order_ref text`
  - `p_cf_refund_id text DEFAULT NULL`
  - `p_cf_payment_id text DEFAULT NULL`
  - `p_refund_status text` (`'SUCCESS' | 'FAILED' | 'CANCELLED'`)
  - `p_amount_paise bigint`
  - `p_settled_at timestamptz`
  - `p_tracking_event jsonb`
- **Atomic Steps:**
  1. Lock matching `order_refunds` row (`WHERE refund_id = p_refund_id`) and parent `orders` row (`WHERE id = order_refunds.order_id`) `FOR UPDATE`.
  2. If already settled cleanly (`status = 'completed'`), return `{ "settled": false, "replayed": true, "refundStatus": order_refunds.status, "order": OrderJson }`.
  3. If `p_refund_status = 'SUCCESS'`: set `order_refunds.status = 'completed'`, `cf_refund_id = COALESCE(p_cf_refund_id, cf_refund_id)`, update `orders.payment_status = 'refunded'`, append `order_tracking_events`, and return `{ "settled": true, "replayed": false, "refundStatus": 'completed', "order": OrderJson }`.
  4. If `p_refund_status IN ('FAILED', 'CANCELLED')`: set `order_refunds.status = 'failed'`, update `orders.payment_status = 'refund_required'` when currently `'refund_initiated'` / `'paid'`, append `order_tracking_events`, and return `{ "settled": true, "replayed": false, "refundStatus": 'failed', "order": OrderJson }`.

---

## 4. Row-Level Security (RLS) & Table Privileges

All 12 Phase 5 tables MUST enforce backend-only server access:
1. `ALTER TABLE public.<table> ENABLE ROW LEVEL SECURITY;`
2. `ALTER TABLE public.<table> FORCE ROW LEVEL SECURITY;`
3. `REVOKE ALL ON TABLE public.<table> FROM anon, authenticated;`
4. `GRANT ALL ON TABLE public.<table> TO service_role;` *(or explicit CRUD grants required for `service_role` PostgREST & RPC access)*.
5. Sensitive data isolation: `products.cost_price_inr`, `order_item_cost_snapshots`, and `financial_expenses` MUST NEVER be exposed to customer `anon`/`authenticated` sessions or public catalog views.

---

## 5. Error Mapping Summary (Postgres -> Backend HTTP)

| Postgres Error / SQLSTATE | Backend Repository Adapter | HTTP Error | Error Code |
| :--- | :--- | :--- | :--- |
| `negative_stock` | `SupabaseAdminInventoryRepository` | `400` | `VALIDATION_ERROR` |
| `idempotency_conflict` / `23505` | `SupabaseAdminInventoryRepository` | `409` | `IDEMPOTENCY_CONFLICT` |
| `variant_not_found` | `SupabaseAdminInventoryRepository` | `404` | `NOT_FOUND` |
| `preorder_capacity_exceeded` | `SupabaseAdminPreOrdersRepository` | `409` | `PREORDER_ALLOCATION_EXCEEDED` |
| `duplicate_preorder_reservation` / `23505` | `SupabaseAdminPreOrdersRepository` | `409` | `DUPLICATE_PREORDER_RESERVATION` |
| `preorder_not_open` | `SupabaseAdminPreOrdersRepository` | `409` | `PREORDER_NOT_OPEN` |
| `preorder_not_found` | `SupabaseAdminPreOrdersRepository` | `404` | `NOT_FOUND` |
| `23505` on `collections.slug` / `drop_schedules.code` | `SupabaseAdminCollectionsRepository` | `409` | `DUPLICATE_SLUG` / `DUPLICATE_DROP_CODE` |
| `23503` on collection/drop product links | `SupabaseAdminCollectionsRepository` | `400` | `VALIDATION_ERROR` |
| `23505` on `products` / `product_variants` | `SupabaseAdminCatalogRepository` | `409` | `DUPLICATE_PRODUCT` / `DUPLICATE_SKU` |
| `23505` on `shipments` (`uq_shipments_one_active_per_order` or `awb_code`) | `SupabaseAdminOrdersRepository` | `409` | `DUPLICATE_ACTIVE_SHIPMENT` |
| `23505` on `order_refunds` (`uq_order_refunds_active_*` or `outbox_dedup_key`) | `SupabaseAdminOrdersRepository` | `409` | `DUPLICATE_ACTIVE_REFUND` |
| `23505` on `courier_webhook_events` | `SupabaseAdminOrdersRepository` | `200` (idempotent skip) | `{ inserted: false }` |
| `order_not_found` | `SupabaseAdminOrdersRepository` | `404` | `NOT_FOUND` |

---

## 6. Phase 6 `RESTOCK` & Open Cross-Team Decisions Boundary

- **Phase 6 Return Restock Compatibility:** `ReturnService` invokes `AdminInventoryRepositoryPort.adjustVariantStockAtomic` with `movementType: 'RESTOCK'`, `adminId: null`, `adminRole: 'SYSTEM'`, and `idempotencyKey: 'return-restock:<returnId>:<returnItemId>'` prior to marking the return item restocked once. `stock_movements.admin_id` MUST remain nullable and `stock_movements.admin_role` MUST include `'SYSTEM'`.
- **Open Cross-Team Decisions:** Refer to `backend/docs/UNRESOLVED_DECISIONS.md` §7 regarding whether `ORDER_STAFF`/`INVENTORY_STAFF` scope on financial overview routes or `dashboard:view` across all 5 roles will be adjusted after frontend/team review. Backend RBAC remains strict server-side per Phase 2/5 audit signoff until changed.
