# VIDEYA Admin Panel — Database Schema & RLS Handoff Requirements

**Owner Handoff:** Database & Integrations (`supabase/*`, `integrations/*`)  
**Target Platform:** Supabase PostgreSQL with Row Level Security (`RLS`) enabled on every table.

---

## 1. Required Core Tables & Columns

### `products` & `product_variants` (Canonical Storefront + Admin Extensions)
- `products`: `id` (`prod-vdy-01..16` preserved), `slug`, `sku_prefix`, `title`, `description`, `brand`, `category`, `collection_name`, `regular_price_inr`, `sale_price_inr`, **`cost_price_inr` (nullable numeric — restricted column!)**, `status` (`published | draft | archived`), `pre_order_enabled`, `media_json` (front, back, gallery[], video_url, model_3d_url), `specs_json`, `updated_at`.
- `product_variants`: `id`, `product_id (FK)`, `sku (UNIQUE)`, `size` (`XXS|XS|S|M|L|XL|XXL|XXXL`), `color_name`, `color_hex`, `stock_qty (CHECK >= 0)`, `low_stock_threshold`, `price_override_inr`.

### `stock_movements` (Append-Only Inventory Ledger)
- `id`, `product_id`, `variant_id`, `variant_sku`, `size`, `delta_qty`, `before_qty`, `after_qty`, `reason (NOT NULL)`, `admin_id`, `admin_name`, `admin_role`, `created_at (TIMESTAMPTZ)`.
- Requires database trigger/RLS denying `UPDATE` and `DELETE`.

### `pre_order_campaigns` & `pre_order_reservations` (Isolated from Ready Warehouse Stock)
- `pre_order_campaigns`: `id`, `product_id (NULLABLE FK)`, `product_name`, `sku_prefix`, `is_new_draft`, `image_url`, `pre_order_price_inr`, `open_at (TIMESTAMPTZ)`, `close_at (TIMESTAMPTZ)`, `estimated_dispatch_date (DATE)`, `max_quantity_limit`, `reserved_qty`, `fulfilled_qty`, `enabled`, `status` (`Draft|Scheduled|Open|Sold Out|Closed|Fulfillment|Completed|Cancelled`).
- `pre_order_reservations`: `id`, `campaign_id (FK)`, `order_id (FK)`, `customer_id`, `size`, `quantity`, `fulfillment_status`, `reserved_at`.
- **Constraint:** Never decrement `product_variants.stock_qty` when reserving `pre_order_reservations`.

### `collections`, `drop_schedules`, & `homepage_schemas`
- `collections`: `id`, `slug`, `title`, `description`, `cover_image_url`, `product_ids (jsonb)`, `sort_order`, `published`, `launch_at`, `closing_at`.
- `drop_schedules`: `id`, `code`, `title`, `phase` (`upcoming|live|past`), `launch_at`, `end_at`, `banner_url`, `product_ids (jsonb)`, `pre_order_enabled`, `auto_publish_ready (boolean default false)`.
- `homepage_schemas`: `id`, `schema_version`, `status` (`draft|published`), `payload (JSONB matching HomepageContentSchema)`, `updated_by`, `saved_at`, `published_at`.

### `orders`, `order_items`, `order_timeline`, `shipments`, `return_requests`
- `orders`: `id`, `order_number (UNIQUE)`, `customer_id`, `shipping_address`, `order_date`, `payment_provider`, `payment_status`, `payment_ref_id`, `order_status`, `shipping_status`, `tracking_number`, `courier_name`, `total_amount_inr`, `discount_applied_inr`, `refund_status`.
- `shipments`: `id`, `order_id (FK)`, `courier_name`, `tracking_number`, `shiprocket_shipment_id`, `dispatch_status`, `delivery_status`, `updated_at`.
- `return_requests`: `id`, `order_id (FK)`, `product_id`, `original_size`, `request_type` (`return|exchange`), `requested_size`, `reason`, `status`, `requested_at`.

### `discounts`, `financial_expenses`, `admin_staff`, `admin_activity_logs`, `store_settings`
- `discounts`: `id`, `code (UNIQUE UPPER)`, `title`, `type`, `value`, `scope`, `target_ids (jsonb)`, `min_order_inr`, `start_at`, `end_at`, `usage_limit`, `usage_count`, `active`.
- `financial_expenses`: Needed by Profit Analytics (`date`, `shipping_cost_inr`, `gateway_fee_inr`, `other_expense_inr`, `note`) so net profit is never inferred from revenue alone.
- `admin_staff`: `id (auth.users FK)`, `name`, `email`, `role` (`OWNER|MANAGER|INVENTORY_STAFF|ORDER_STAFF|CONTENT_STAFF`), `active`, `mfa_enabled`, `last_active_at`.
- `admin_activity_logs`: **Immutable append-only (`INSERT` allowed by backend service/trigger, `UPDATE`/`DELETE` revoked)**.
- `store_settings`: Non-secret store config only (NO API keys/secrets).

---

## 2. Row Level Security (RLS) Summary

- **Never** expose `cost_price_inr`, `financial_expenses`, `admin_staff`, `admin_activity_logs`, or `customer_pii` to `anon` or storefront customer JWTs.
- `homepage_schemas` where `status = 'published'` may be read publicly via backend API or read-only published view; writes restricted to `OWNER | MANAGER | CONTENT_STAFF`.
- Customer accounts view MUST strip `password_hash`, `otp_secret`, and payment tokens via explicit column projection or SQL view.
