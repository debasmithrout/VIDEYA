# VIDEYA — Phase 6 Database Integration Handoff (`supabase/` & PostgreSQL RPC Contract)

**Backend Anchor Branch:** `backend`
**Audience:** Sadar (Database & Provider Connectivity Owner)
**Scope:** Canonical PostgreSQL schema, constraints, partial unique indexes, RLS/privileges, transactional RPCs, idempotent `RESTOCK` & Cashfree return refund guarantees, Delivery OTP challenge lifecycle, verified-purchase reviews with public PII isolation, and `existingReviewId` batch lookup matching the finalized Phase 6 TypeScript repositories 1:1.

---

## 1. Required Phase 6 Tables & Cross-Phase Dependencies

| Table | Module / Reader / Writer | Purpose |
| :--- | :--- | :--- |
| `return_policy_configs` | `SupabaseReturnPolicyRepository` | Store return window, non-returnable categories, exchange toggle, evidence-required reasons, restock grades (`uq_return_policy_configs_one_active`) |
| `return_requests` | `SupabaseReturnRepository` | Authoritative customer return/exchange header (`status`, `restocked_at_ist`, `idempotency_key`, QC audit) |
| `return_items` | `SupabaseReturnRepository` | Per-order-item requested, approved, received, restockable, defect-passed, and damaged quantities + frozen paise snapshot |
| `return_timeline_events` | `SupabaseReturnRepository` | Chronological audit events (`timestamp_ist`, `status`, `actor_type`, `actor_id`, `actor_name`, `note`) |
| `return_pickups` | `SupabaseReturnRepository` | Shiprocket reverse-pickup dispatch & AWB tracking (`awb_code`, `status`) |
| `return_refunds` | `SupabaseReturnRepository` | Single-active Cashfree return refund ledger (`uq_return_refunds_one_active_per_return`, prorated product/GST/shipping paise) |
| `delivery_otp_challenges` | `SupabaseDeliveryOtpRepository` | Hashed 6-digit delivery OTP challenges (`code_hash`, `attempts`, `max_attempts`, `status`, `uq_delivery_otp_one_active_per_order`) |
| `delivery_verification_events` | `SupabaseDeliveryOtpRepository` | Append-only courier verification & failure events (`verified \| failed_wrong_code \| failed_expired \| failed_attempts_exceeded`) |
| `product_reviews` | `SupabaseReviewsRepository`, `OrderService` | Verified-purchase customer product reviews (`UNIQUE (order_item_id)`, dual customer/admin moderation states, `withdrawn_at`) |
| `review_media` | `SupabaseReviewsRepository` | Uploaded review image attachments (`url`, `alt`, `mime_type`, `uploaded_at`) |
| `review_reports` | `SupabaseReviewsRepository` | Customer abuse reports & admin dismissal state (`UNIQUE (review_id, reporter_customer_id)`) |
| `review_official_responses` | `SupabaseReviewsRepository` | Soft-deletable brand response per review (`deleted_at`) |
| `review_moderation_history` | `SupabaseReviewsRepository` | Immutable moderation & response audit history |

*(Referenced Phase 3/4/5 tables: `orders`, `order_items`, `order_tracking_events`, `payment_transactions`, `product_variants`, `stock_movements`.)*

---

## 2. Canonical Table Schemas, Columns & PostgreSQL Types

### 2.1 `return_policy_configs`
- `id uuid PRIMARY KEY DEFAULT gen_random_uuid()`
- `is_active boolean NOT NULL DEFAULT false`
- `return_window_days integer NOT NULL CHECK (return_window_days > 0)`
- `non_returnable_categories text[] NOT NULL DEFAULT ARRAY['accessories']::text[]`
- `allow_exchange boolean NOT NULL DEFAULT true`
- `require_evidence_for_reasons text[] NOT NULL DEFAULT ARRAY['defective_damaged', 'wrong_item_delivered']::text[]`
- `refund_shipping_fee_on_defect_only boolean NOT NULL DEFAULT true`
- `restock_eligible_grades text[] NOT NULL DEFAULT ARRAY['seal_intact', 'like_new']::text[]`
- `refund_timeline_text text NOT NULL DEFAULT '5-7 business days after QC approval'`
- `created_at timestamptz NOT NULL DEFAULT now()`
- `updated_at timestamptz NOT NULL DEFAULT now()`
- Partial unique index: `CREATE UNIQUE INDEX uq_return_policy_configs_one_active ON public.return_policy_configs (is_active) WHERE is_active = true;`
- Runtime rule: Production (`NODE_ENV=production`) fails closed with `503 RETURN_POLICY_NOT_CONFIGURED` if no active row exists.

### 2.2 `return_requests`
- `id uuid PRIMARY KEY DEFAULT gen_random_uuid()`
- `return_number text NOT NULL UNIQUE`
- `order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE RESTRICT`
- `order_number text NOT NULL`
- `customer_id uuid NOT NULL`
- `customer_name text NOT NULL`
- `request_type text NOT NULL CHECK (request_type IN ('return', 'exchange'))`
- `reason text NOT NULL CHECK (reason IN ('size_fit', 'defective_damaged', 'wrong_item_delivered', 'quality_expectation', 'changed_mind', 'other'))`
- `customer_note text NOT NULL DEFAULT ''`
- `evidence_urls jsonb NOT NULL DEFAULT '[]'::jsonb`
- `status text NOT NULL CHECK (status IN ('Requested', 'Approved', 'Rejected', 'Pickup Scheduled', 'In Transit', 'Received', 'Inspection Pending', 'Inspection Passed', 'Inspection Failed', 'Refund Pending', 'Refunded', 'Closed', 'Cancelled'))`
- `rejection_reason text NULL`
- `inspection_note text NULL`
- `inspected_by_admin_id uuid NULL REFERENCES public.admin_staff(id) ON DELETE SET NULL`
- `restocked_at_ist timestamptz NULL`
- `idempotency_key text NULL`
- `created_at timestamptz NOT NULL DEFAULT now()`
- `updated_at timestamptz NOT NULL DEFAULT now()`
- Partial unique indexes:
  - `CREATE UNIQUE INDEX uq_return_requests_order_idempotency ON public.return_requests (order_id, idempotency_key) WHERE idempotency_key IS NOT NULL;`
  - `CREATE UNIQUE INDEX uq_return_requests_customer_idempotency ON public.return_requests (customer_id, idempotency_key) WHERE idempotency_key IS NOT NULL;`
- Indexes: `idx_return_requests_order_id (order_id)`, `idx_return_requests_customer_created (customer_id, created_at DESC)`, `idx_return_requests_status_created (status, created_at DESC)`.

### 2.3 `return_items`
- `id uuid PRIMARY KEY DEFAULT gen_random_uuid()`
- `return_id uuid NOT NULL REFERENCES public.return_requests(id) ON DELETE CASCADE`
- `order_item_id uuid NOT NULL REFERENCES public.order_items(id) ON DELETE RESTRICT`
- `product_id text NOT NULL`
- `variant_id text NOT NULL`
- `sku text NOT NULL`
- `title text NOT NULL`
- `size text NOT NULL`
- `color_name text NOT NULL`
- `category text NOT NULL`
- `purchased_qty integer NOT NULL CHECK (purchased_qty > 0)`
- `requested_qty integer NOT NULL CHECK (requested_qty > 0 AND requested_qty <= purchased_qty)`
- `approved_qty integer NOT NULL DEFAULT 0 CHECK (approved_qty >= 0 AND approved_qty <= requested_qty)`
- `received_qty integer NOT NULL DEFAULT 0 CHECK (received_qty >= 0)`
- `restockable_passed_qty integer NOT NULL DEFAULT 0 CHECK (restockable_passed_qty >= 0)`
- `defect_claim_passed_qty integer NOT NULL DEFAULT 0 CHECK (defect_claim_passed_qty >= 0)`
- `rejected_damaged_qty integer NOT NULL DEFAULT 0 CHECK (rejected_damaged_qty >= 0)`
- `condition_grade text NULL CHECK (condition_grade IS NULL OR condition_grade IN ('seal_intact', 'like_new', 'factory_defective', 'customer_damaged', 'missing_tags'))`
- `line_total_with_tax_paise bigint NOT NULL`
- `taxable_amount_paise bigint NOT NULL`
- `cgst_paise bigint NOT NULL`
- `sgst_paise bigint NOT NULL`
- `igst_paise bigint NOT NULL`
- `total_tax_paise bigint NOT NULL`
- `requested_exchange_size text NULL`
- Constraint: `UNIQUE (return_id, order_item_id)`

### 2.4 `return_timeline_events`
- `id uuid PRIMARY KEY DEFAULT gen_random_uuid()`
- `return_id uuid NOT NULL REFERENCES public.return_requests(id) ON DELETE CASCADE`
- `timestamp_ist timestamptz NOT NULL`
- `status text NOT NULL`
- `actor_type text NOT NULL CHECK (actor_type IN ('customer', 'admin', 'courier', 'payment_gateway', 'system'))`
- `actor_id text NOT NULL`
- `actor_name text NOT NULL`
- `note text NOT NULL`
- Index: `idx_return_timeline_return_ts (return_id, timestamp_ist ASC)`

### 2.5 `return_pickups`
- `id uuid PRIMARY KEY DEFAULT gen_random_uuid()`
- `return_id uuid NOT NULL UNIQUE REFERENCES public.return_requests(id) ON DELETE CASCADE`
- `provider text NOT NULL CHECK (provider IN ('shiprocket'))`
- `provider_pickup_id text NOT NULL`
- `awb_code text NOT NULL UNIQUE`
- `tracking_url text NOT NULL`
- `courier_name text NOT NULL`
- `status text NOT NULL CHECK (status IN ('scheduled', 'in_transit', 'delivered_to_warehouse', 'failed'))`
- `scheduled_at_ist timestamptz NOT NULL`
- `updated_at_ist timestamptz NOT NULL`

### 2.6 `return_refunds`
- `id uuid PRIMARY KEY DEFAULT gen_random_uuid()`
- `return_id uuid NOT NULL REFERENCES public.return_requests(id) ON DELETE RESTRICT`
- `order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE RESTRICT`
- `refund_id text NOT NULL UNIQUE`
- `cf_refund_id text NULL`
- `product_refund_paise bigint NOT NULL CHECK (product_refund_paise >= 0)`
- `gst_reversal_paise bigint NOT NULL CHECK (gst_reversal_paise >= 0)`
- `shipping_refund_paise bigint NOT NULL CHECK (shipping_refund_paise >= 0)`
- `total_refund_paise bigint NOT NULL CHECK (total_refund_paise > 0)`
- `status text NOT NULL CHECK (status IN ('pending', 'completed', 'failed'))`
- `initiated_by_admin_id uuid NOT NULL REFERENCES public.admin_staff(id) ON DELETE RESTRICT`
- `created_at_ist timestamptz NOT NULL`
- `confirmed_at_ist timestamptz NULL`
- Partial unique index: `CREATE UNIQUE INDEX uq_return_refunds_one_active_per_return ON public.return_refunds (return_id) WHERE status IN ('pending', 'completed');`

### 2.7 `delivery_otp_challenges` & `delivery_verification_events`

#### `delivery_otp_challenges`
- `id uuid PRIMARY KEY DEFAULT gen_random_uuid()`
- `order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE RESTRICT`
- `order_number text NOT NULL`
- `customer_id uuid NOT NULL`
- `recipient_mobile text NOT NULL`
- `code_hash text NOT NULL` *(HMAC-SHA256 keyed digest with `OTP_HASH_SECRET`; NEVER plaintext OTP)*
- `attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0)`
- `max_attempts integer NOT NULL DEFAULT 5 CHECK (max_attempts > 0)`
- `status text NOT NULL CHECK (status IN ('generated', 'sent', 'expired', 'consumed', 'invalidated', 'verification_failed'))`
- `expires_at timestamptz NOT NULL`
- `sent_at timestamptz NULL`
- `consumed_at timestamptz NULL`
- `verified_by_actor text NULL`
- `created_at timestamptz NOT NULL DEFAULT now()`
- Partial unique index:
  `CREATE UNIQUE INDEX uq_delivery_otp_one_active_per_order ON public.delivery_otp_challenges (order_id) WHERE status IN ('generated', 'sent');`

#### `delivery_verification_events`
- `id uuid PRIMARY KEY DEFAULT gen_random_uuid()`
- `order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE RESTRICT`
- `challenge_id uuid NOT NULL REFERENCES public.delivery_otp_challenges(id) ON DELETE CASCADE`
- `outcome text NOT NULL CHECK (outcome IN ('verified', 'failed_wrong_code', 'failed_expired', 'failed_attempts_exceeded'))`
- `courier_actor text NOT NULL`
- `occurred_at_ist timestamptz NOT NULL`
- Index: `idx_delivery_verif_events_order (order_id, occurred_at_ist DESC)`

### 2.8 `product_reviews`, `review_media`, `review_reports`, `review_official_responses` & `review_moderation_history`

#### `product_reviews`
- `id uuid PRIMARY KEY DEFAULT gen_random_uuid()`
- `customer_id uuid NOT NULL`
- `customer_display_name text NOT NULL`
- `customer_email text NOT NULL`
- `order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE RESTRICT`
- `order_number text NOT NULL`
- `order_item_id uuid NOT NULL UNIQUE REFERENCES public.order_items(id) ON DELETE RESTRICT`
- `purchase_date_ist timestamptz NOT NULL`
- `product_id text NOT NULL`
- `product_slug text NOT NULL`
- `product_title text NOT NULL`
- `product_sku text NOT NULL`
- `product_category text NOT NULL`
- `product_image_public_id text NOT NULL`
- `purchased_size text NOT NULL`
- `purchased_color text NOT NULL`
- `rating integer NOT NULL CHECK (rating BETWEEN 1 AND 5)`
- `fabric_rating integer NULL CHECK (fabric_rating IS NULL OR fabric_rating BETWEEN 1 AND 5)`
- `quality_rating integer NULL CHECK (quality_rating IS NULL OR quality_rating BETWEEN 1 AND 5)`
- `fitting text NULL CHECK (fitting IS NULL OR fitting IN ('Runs Small', 'True to Fit', 'Runs Large'))`
- `title text NULL`
- `comment text NOT NULL`
- `verified_purchase boolean NOT NULL DEFAULT true`
- `moderation_status text NOT NULL DEFAULT 'Submitted' CHECK (moderation_status IN ('Submitted', 'Pending Moderation', 'Published', 'Rejected', 'Hidden'))`
- `admin_status text NOT NULL DEFAULT 'pending' CHECK (admin_status IN ('pending', 'published', 'rejected', 'hidden', 'reported'))`
- `rejection_reason text NULL`
- `internal_note text NULL`
- `hide_reason text NULL`
- `helpful_count integer NOT NULL DEFAULT 0 CHECK (helpful_count >= 0)`
- `withdrawn_at timestamptz NULL`
- `created_at timestamptz NOT NULL DEFAULT now()`
- `updated_at timestamptz NOT NULL DEFAULT now()`
- Indexes:
  - `UNIQUE (order_item_id)` + `CREATE INDEX idx_product_reviews_customer_order_item ON public.product_reviews (customer_id, order_item_id) WHERE withdrawn_at IS NULL;` *(used by `OrderService` `findReviewIdsByOrderItemIds` batch lookup)*
  - `CREATE INDEX idx_product_reviews_public_product ON public.product_reviews (product_id, created_at DESC) WHERE moderation_status = 'Published' AND withdrawn_at IS NULL;`

#### `review_media`
- `id uuid PRIMARY KEY DEFAULT gen_random_uuid()`
- `review_id uuid NOT NULL REFERENCES public.product_reviews(id) ON DELETE CASCADE`
- `public_id text NULL`
- `url text NOT NULL`
- `alt text NOT NULL DEFAULT ''`
- `mime_type text NOT NULL CHECK (mime_type IN ('image/jpeg', 'image/png', 'image/webp'))`
- `size_bytes integer NULL CHECK (size_bytes IS NULL OR (size_bytes > 0 AND size_bytes <= 5242880))`
- `uploaded_at timestamptz NOT NULL DEFAULT now()`

#### `review_reports`
- `id uuid PRIMARY KEY DEFAULT gen_random_uuid()`
- `review_id uuid NOT NULL REFERENCES public.product_reviews(id) ON DELETE CASCADE`
- `reporter_customer_id uuid NULL`
- `category text NOT NULL CHECK (category IN ('Spam or Bot', 'Offensive Language', 'Misleading Claim', 'Personal Info Leak', 'Other'))`
- `reason_detail text NOT NULL`
- `reported_by_ref text NOT NULL`
- `reported_at timestamptz NOT NULL DEFAULT now()`
- `status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'dismissed', 'actioned'))`
- `dismiss_reason text NULL`
- `resolved_by_admin_id uuid NULL REFERENCES public.admin_staff(id) ON DELETE SET NULL`
- Unique constraint: `UNIQUE (review_id, reporter_customer_id)`

#### `review_official_responses`
- `id uuid PRIMARY KEY DEFAULT gen_random_uuid()`
- `review_id uuid NOT NULL UNIQUE REFERENCES public.product_reviews(id) ON DELETE CASCADE`
- `author_id uuid NOT NULL REFERENCES public.admin_staff(id) ON DELETE RESTRICT`
- `author_name text NOT NULL`
- `author_role text NOT NULL`
- `message text NOT NULL`
- `created_at timestamptz NOT NULL DEFAULT now()`
- `updated_at timestamptz NULL`
- `deleted_at timestamptz NULL`

#### `review_moderation_history`
- `id uuid PRIMARY KEY DEFAULT gen_random_uuid()`
- `review_id uuid NOT NULL REFERENCES public.product_reviews(id) ON DELETE CASCADE`
- `action text NOT NULL CHECK (action IN ('approve', 'reject', 'hide', 'restore', 'dismiss_report', 'respond', 'edit_response', 'delete_response'))`
- `previous_status text NOT NULL`
- `next_status text NOT NULL`
- `actor_id uuid NOT NULL`
- `actor_name text NOT NULL`
- `actor_role text NOT NULL`
- `reason text NULL`
- `internal_note text NULL`
- `timestamp_ist timestamptz NOT NULL`

---

## 3. PostgreSQL Transactional RPC Contracts (1:1 with Backend Code)

All RPC functions MUST be declared `SECURITY DEFINER SET search_path = pg_catalog, public` with schema-qualified references (`public.*`, `pg_catalog.*`) and locked down via `REVOKE ALL ON FUNCTION ... FROM PUBLIC, anon, authenticated; GRANT EXECUTE ON FUNCTION ... TO service_role;`.

### 3.1 `create_return_request_atomic(p_payload jsonb)`
- **Locking & Guarantees:**
  1. Checks `(order_id, idempotency_key)` / `(customer_id, idempotency_key)` for idempotent replay (`{ "record": ..., "replayed": true }`).
  2. `SELECT * FROM public.orders WHERE id = (p_payload->>'orderId')::uuid FOR UPDATE` + lock `public.order_items`.
  3. Verifies `order_status = 'delivered'` (else `RAISE EXCEPTION 'order_not_delivered'`) and `payment_status <> 'refunded'` (else `RAISE EXCEPTION 'order_already_refunded'`).
  4. Sums committed quantities across active non-terminal returns (`Requested` uses `requested_qty`; `Approved`/`Pickup Scheduled`/`In Transit`/`Received`/`Inspection Pending`/`Inspection Passed`/`Refund Pending`/`Refunded` uses `approved_qty` or passed qty) AND `Closed` returns with accepted items (`restockable_passed_qty + defect_claim_passed_qty > 0` or `refund.status = 'completed'`). Terminal `Rejected` / `Cancelled` / `Closed` without accepted outcomes do NOT block re-submission. If exceeded -> `RAISE EXCEPTION 'return_quantity_exceeded'`.
  5. Inserts `return_requests`, `return_items`, and initial `return_timeline_events`, returning `{ "record": ReturnRequestJson, "replayed": false }`.

### 3.2 `transition_return_request_atomic`
- **Signature:** `(p_return_id uuid, p_expected_from_status text, p_next_status text, p_rejection_reason text, p_approved_quantities_by_item_id jsonb, p_received_quantities_by_item_id jsonb, p_event jsonb)`
- **Locking & Guarantees:** `SELECT * FROM public.return_requests WHERE id = p_return_id FOR UPDATE`. If absent -> `RAISE EXCEPTION 'return_not_found'`. If `status <> p_expected_from_status` -> `RAISE EXCEPTION 'return_status_conflict'`. Updates header + optional item `approved_qty` / `received_qty`, inserts `return_timeline_events`, returns hydrated `ReturnRequestRecord`.

### 3.3 `schedule_return_pickup_atomic` & `update_return_pickup_status_atomic`
- **`schedule_return_pickup_atomic(p_return_id uuid, p_pickup jsonb, p_event jsonb)`:** Locks `return_requests` (`FOR UPDATE`), inserts into `return_pickups` (`awb_code` unique), updates `return_requests.status = 'Pickup Scheduled'`, appends `return_timeline_events`.
- **`update_return_pickup_status_atomic(p_return_id uuid, p_pickup_status text, p_next_return_status text, p_event jsonb)`:** Locks `return_requests` and `return_pickups` (`FOR UPDATE`). Rejects stale webhook updates (`RAISE EXCEPTION 'stale_pickup_webhook'`) if `return_requests.status` is already in `'Received'`, `'Inspection Pending'`, `'Inspection Passed'`, `'Inspection Failed'`, `'Refund Pending'`, `'Refunded'`, `'Closed'`, `'Rejected'`, or `'Cancelled'`, or `return_pickups.status = 'delivered_to_warehouse'`.

### 3.4 `record_return_qc_atomic`
- **Signature:** `(p_return_id uuid, p_next_status text, p_inspected_by_admin_id uuid, p_inspection_note text, p_item_outcomes jsonb, p_event jsonb)`
- **Locking & Guarantees:** Locks `return_requests` (`FOR UPDATE`), enforces `status = 'Inspection Pending'`, verifies `restockable_passed_qty + defect_claim_passed_qty + rejected_damaged_qty <= received_qty` per item (else `RAISE EXCEPTION 'inspection_qty_exceeded'`), updates `return_items` QC fields and `return_requests` (`status`, `inspected_by_admin_id`, `inspection_note`), inserts `return_timeline_events`, returns hydrated `ReturnRequestRecord`.

### 3.5 `restock_return_items_atomic`
- **Signature:** `(p_return_id uuid, p_restocked_at_ist timestamptz, p_event jsonb)`
- **Locking & Idempotent `RESTOCK` Invariant:**
  1. `SELECT * FROM public.return_requests WHERE id = p_return_id FOR UPDATE`.
  2. If `restocked_at_ist IS NOT NULL`, immediately return `{ "alreadyRestocked": true, "record": ReturnRequestJson }`.
  3. Loop `return_items` where `restockable_passed_qty > 0`: check if `public.stock_movements` already recorded `(variant_id, idempotency_key = 'return-restock:' || p_return_id || ':' || return_item.id)` (written immediately prior by `ReturnsService` via `adjust_variant_stock_atomic`). Only if missing, atomically lock `product_variants`, increment `stock_qty += restockable_passed_qty`, and insert `stock_movements` (`movement_type = 'RESTOCK'`, `admin_id = NULL`, `admin_name = 'SYSTEM'`, `admin_role = 'SYSTEM'`). Prevents double-restock both when invoked after `adjust_variant_stock_atomic` and when invoked standalone!
  4. Update `return_requests SET restocked_at_ist = p_restocked_at_ist, updated_at = now()`, insert `return_timeline_events`, return `{ "alreadyRestocked": false, "record": ReturnRequestJson }`.

### 3.6 `initiate_return_refund_atomic` & `reconcile_return_refund_atomic`
- **Signature (shared shape):** `(p_return_id uuid, p_next_return_status text, p_refund jsonb, p_event jsonb)`
- **`initiate_return_refund_atomic`:** Locks `return_requests` (`FOR UPDATE`), enforces `uq_return_refunds_one_active_per_return` (`status IN ('pending', 'completed')`), inserts `return_refunds` (`RET-RFND-...`), updates `return_requests.status` (`'Refund Pending' | 'Refunded'`), appends `return_timeline_events`.
- **`reconcile_return_refund_atomic`:** Locks `return_requests` and `return_refunds` (`FOR UPDATE`), updates `return_refunds` (`status = 'completed' | 'failed'`, `cf_refund_id`, `confirmed_at_ist`), transitions `return_requests.status` to `'Refunded'` or reverts `'Refund Pending' -> 'Inspection Passed'` on gateway `'failed'`/`CANCELLED`, appends `return_timeline_events`.

### 3.7 `issue_delivery_otp_atomic`
- **Signature:** `(p_order_id uuid, p_order_number text, p_customer_id uuid, p_recipient_mobile text, p_code_hash text, p_max_attempts integer, p_expires_at timestamptz)`
- **Locking & Guarantees:**
  1. `SELECT * FROM public.orders WHERE id = p_order_id FOR UPDATE`. Must be in `shipped | out_for_delivery` (else `RAISE EXCEPTION 'order_not_eligible_for_delivery_otp'`).
  2. Enforce 60-second resend cooldown on latest challenge's `sent_at` (else `RAISE EXCEPTION 'otp_cooldown_active'`).
  3. Supersede prior active challenge(s): `UPDATE public.delivery_otp_challenges SET status = 'invalidated' WHERE order_id = p_order_id AND status IN ('generated', 'sent')`.
  4. Insert new row (`status = 'generated'`) obeying `uq_delivery_otp_one_active_per_order`, return challenge row.

### 3.8 `verify_delivery_otp_atomic`
- **Signature:** `(p_action text, p_challenge_id uuid, p_next_status text, p_consumed_at timestamptz, p_verified_by_actor text, p_event jsonb, p_tracking_event jsonb DEFAULT NULL)`
- **Locking & Single-Transaction Atomic Guarantees:**
  1. Locks `delivery_otp_challenges` (`FOR UPDATE`), parent `orders` (`FOR UPDATE`), and active `shipments` row (`FOR UPDATE`, if present).
  2. Validates `orders.order_status IN ('shipped', 'out_for_delivery')` BEFORE mutating attempts or consuming OTP (else `RAISE EXCEPTION 'order_not_eligible_for_delivery_otp'`).
  3. For `p_action = 'record_failure'`: increments `attempts = attempts + 1`, marks `status = COALESCE(p_next_status, CASE WHEN attempts + 1 >= max_attempts THEN 'verification_failed' ELSE status END)`, inserts `delivery_verification_events`, returns `{ "attempts": integer, "exhausted": boolean }`.
  4. For `p_action = 'consume'`: if `status = 'consumed'`, returns `{ "consumed": false, "challenge": row, "order": OrderJson }`; else atomically in the **same transaction**:
     - sets `delivery_otp_challenges`: `status = 'consumed'`, `consumed_at = p_consumed_at`, `verified_by_actor = p_verified_by_actor`;
     - inserts `delivery_verification_events`;
     - updates `orders`: `order_status = 'delivered'`, `delivery_otp_status = 'delivery_completed'`, `delivery_otp_verified_at = p_consumed_at`, and `payment_status = CASE WHEN payment_method = 'cod' AND payment_status = 'pending' THEN 'paid' ELSE payment_status END` (keeping committed `coupon_redemptions` as `'committed'`);
     - updates active `shipments` (where `dispatch_status <> 'cancelled'`): `delivery_status = 'delivered'`, `verified_delivery_at = p_consumed_at`;
     - appends `order_tracking_events` (`p_tracking_event` if provided);
     - returns `{ "consumed": true, "challenge": row, "order": OrderJson }`.

### 3.9 `moderate_product_review_atomic`
- **Signature:** `(p_action text, p_review_id uuid, p_moderation_status text, p_admin_status text, p_rejection_reason text, p_hide_reason text, p_internal_note text, p_report_id uuid, p_dismiss_reason text, p_resolved_by_admin_id uuid, p_response jsonb, p_response_id uuid, p_deleted_at timestamptz, p_history_entry jsonb)`
- **Actions (`p_action`):**
  - `'moderate'`: Locks `product_reviews` (`FOR UPDATE`), rejects withdrawn reviews (`RAISE EXCEPTION 'review_withdrawn'`), updates `moderation_status`, `admin_status`, reason/note fields, inserts `review_moderation_history`, returns hydrated review.
  - `'dismiss_report'`: Locks `review_reports` (`FOR UPDATE`) and `product_reviews` (`FOR UPDATE`), enforces `status = 'open'` (else `RAISE EXCEPTION 'report_already_resolved'`), marks report `'dismissed'`, restores review to `'Published'`/`'published'` if no other open reports remain, inserts `review_moderation_history`, returns `{ "report": ..., "review": ... }`.
  - `'upsert_response'`: Locks `product_reviews` (`FOR UPDATE`), upserts `review_official_responses`, inserts `review_moderation_history`, returns hydrated review.
  - `'soft_delete_response'`: Locks `review_official_responses` and `product_reviews` (`FOR UPDATE`), sets `deleted_at = p_deleted_at`, inserts `review_moderation_history`, returns hydrated review.

---

## 4. Security, RLS & Server-Side RBAC Matrix

1. **Database Table Hardening (All 13 Phase 6 Tables):**
   - `ALTER TABLE public.<table> ENABLE ROW LEVEL SECURITY;`
   - `ALTER TABLE public.<table> FORCE ROW LEVEL SECURITY;`
   - `REVOKE ALL ON TABLE public.<table> FROM PUBLIC, anon, authenticated;`
   - `GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.<table> TO service_role;`
2. **Public Zero-PII Review Projection:** `SupabaseReviewsRepository.listPublicPublishedByProduct` strictly projects non-PII columns (`REVIEW_PUBLIC_SAFE_COLUMNS`), omitting `customer_email`, `internal_note`, `hide_reason`, `rejection_reason`, `review_reports`, and `review_moderation_history`.
3. **Strict 5-Role Admin Permissions Enforced Server-Side:**
   - Return initiation/approval/pickup/QC (`returns:read`, `returns:write`), restock (`inventory:write`), return refund & Cashfree reconciliation (`OWNER`-only role / `orders:refund`), Delivery OTP admin issue/resend (`shipping:write`), courier webhook verification (`x-api-key` Shiprocket secret header), and review moderation/responses (`reviews:read`, `reviews:moderate`, `reviews:respond`, `reviews:customer_pii` for unmasked customer email).

---

## 5. Error Mapping Summary (Postgres -> Backend HTTP)

| Postgres Error / SQLSTATE | Backend Repository Adapter | HTTP Error | Error Code |
| :--- | :--- | :--- | :--- |
| `return_quantity_exceeded` | `SupabaseReturnRepository` | `409` | `RETURN_QUANTITY_EXCEEDED` |
| `order_not_delivered` / `return_window_expired` | `SupabaseReturnRepository` | `409` | `RETURN_ORDER_NOT_DELIVERED` / `RETURN_WINDOW_EXPIRED` |
| `inspection_qty_exceeded` / `stale_pickup_webhook` | `SupabaseReturnRepository` | `409` | `INSPECTION_QTY_EXCEEDED` / `STALE_PICKUP_WEBHOOK` |
| `return_status_conflict` / `invalid_return_transition` | `SupabaseReturnRepository` | `409` | `INVALID_RETURN_TRANSITION` |
| `return_not_found` / `order_not_found` / `return_pickup_not_found` | `SupabaseReturnRepository` | `404` | `NOT_FOUND` |
| Missing `return_policy_configs` active row in production | `SupabaseReturnPolicyRepository` | `503` | `RETURN_POLICY_NOT_CONFIGURED` |
| `otp_cooldown_active` | `SupabaseDeliveryOtpRepository` | `429` | `RATE_LIMIT_EXCEEDED` |
| `order_not_eligible_for_delivery_otp` / `otp_already_consumed` / `23505` | `SupabaseDeliveryOtpRepository` | `409` | `ORDER_NOT_ELIGIBLE_FOR_DELIVERY_OTP` / `OTP_ALREADY_CONSUMED` |
| `challenge_not_found` | `SupabaseDeliveryOtpRepository` | `404` | `NOT_FOUND` |
| `23505` on `product_reviews (order_item_id)` | `SupabaseReviewsRepository` | `409` | `DUPLICATE_REVIEW` |
| `review_withdrawn` / `report_already_resolved` | `SupabaseReviewsRepository` | `409` | `REVIEW_WITHDRAWN` / `REPORT_ALREADY_RESOLVED` |
| `review_not_found` / `report_not_found` / `response_not_found` | `SupabaseReviewsRepository` | `404` | `NOT_FOUND` |

---

## 6. Unresolved Decisions Reference (`backend/docs/UNRESOLVED_DECISIONS.md`)

- **§3/§4 Cloudinary Review Media Upload & Confirmation:** Backend provides both `POST /api/v1/customer/reviews/:reviewId/images/upload-intent` and `POST /api/v1/customer/reviews/media/sign` (folder `videya/reviews`) plus `POST /api/v1/customer/reviews/media/confirm` to persist validated Cloudinary URLs, `public_id`, and `size_bytes` in `review_media` (max 4 images per review, max 5 MB, JPEG/PNG/WebP).
- **§8 Notification / SMS Providers:** `NotificationDispatcherPort` abstracts SMS delivery OTP dispatch and post-delivery confirmation notices until Sadar wires credentials inside `integrations/notifications/`.
- **`existingReviewId` Order Item Snapshot Hydration:** `OrderService` safely executes a single batched `.in('order_item_id', ...)` query via `ReviewsRepositoryPort.findReviewIdsByOrderItemIds` and gracefully returns `existingReviewId: null` if the reviews repository is unconfigured or not injected.
