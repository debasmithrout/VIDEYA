-- ==============================================================================
-- VIDEYA — Phase 4 (Stage 3): Orders, GST, Payments, Coupons & Outbox Schema
-- Migration: 202612110003_phase4_orders_gst_payments.sql
-- Branch: database (Sadar)
-- Dependencies:
--   - 202612110001_phase2_auth_rbac_audit.sql (customers, set_updated_at)
--   - 202612110002_phase3_catalog_addresses_cart.sql (products, product_variants)
-- Verified against: origin/backend @ f1de22dc08f49affae5305997d0fbda1a912fd85
--   - backend/docs/PHASE_4_DATABASE_HANDOFF.md
--   - backend/src/modules/{orders,payments,checkout,gst,outbox}/
--
-- Stage 1/2 UUID Compatibility Decision (Approved Option A):
--   - All 16 new Stage 3 primary keys and internal Stage-3 FKs use native uuid.
--   - Stage 3 FK columns referencing Stage 1/2 tables (customers.id, products.id,
--     product_variants.id) MUST remain `text` to preserve existing verified schemas.
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 1. Immutability Trigger Function for Append-Only Financial & Webhook Ledgers
-- ------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.prevent_financial_snapshot_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
BEGIN
  RAISE EXCEPTION '%.% is immutable: % operations are prohibited.', TG_TABLE_SCHEMA, TG_TABLE_NAME, TG_OP
    USING ERRCODE = '42501';
END;
$$;

-- ------------------------------------------------------------------------------
-- 2. Coupons Table (Must precede orders for FK)
-- ------------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.coupons (
  id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
  code text NOT NULL CONSTRAINT uq_coupons_code UNIQUE CHECK (code = upper(code)),
  discount_type text NOT NULL CHECK (discount_type IN ('percent', 'fixed_inr')),
  discount_value numeric(10,2) NOT NULL CHECK (discount_value >= 0),
  max_discount_inr integer NULL CHECK (max_discount_inr IS NULL OR max_discount_inr >= 0),
  min_order_subtotal_inr integer NOT NULL DEFAULT 0 CHECK (min_order_subtotal_inr >= 0),
  active boolean NOT NULL DEFAULT true,
  starts_at timestamptz NULL,
  expires_at timestamptz NULL,
  max_global_uses integer NULL CHECK (max_global_uses IS NULL OR max_global_uses > 0),
  current_global_uses integer NOT NULL DEFAULT 0 CHECK (current_global_uses >= 0),
  max_uses_per_customer integer NOT NULL DEFAULT 1 CHECK (max_uses_per_customer >= 1),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trg_coupons_set_updated_at ON public.coupons;
CREATE TRIGGER trg_coupons_set_updated_at
  BEFORE UPDATE ON public.coupons
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- ------------------------------------------------------------------------------
-- 3. Orders Table (Authoritative Order Header & Lifecycle State)
-- ------------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.orders (
  id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
  order_number text NOT NULL CONSTRAINT uq_orders_order_number UNIQUE,
  gateway_order_ref text NOT NULL CONSTRAINT uq_orders_gateway_order_ref UNIQUE,
  customer_id text NOT NULL REFERENCES public.customers(id) ON DELETE RESTRICT,
  order_status text NOT NULL CHECK (
    order_status IN (
      'payment_pending', 'confirmed', 'processing', 'packed', 'shipped',
      'out_for_delivery', 'delivered', 'cancelled', 'failed', 'returned', 'refunded'
    )
  ),
  payment_status text NOT NULL CHECK (
    payment_status IN ('pending', 'paid', 'failed', 'refunded', 'refund_required')
  ),
  payment_method text NOT NULL CHECK (payment_method IN ('cashfree_online', 'cod')),
  estimated_delivery_text text NOT NULL,
  tracking_number text NULL,
  courier_name text NULL,
  delivery_otp_status text NOT NULL DEFAULT 'unavailable' CHECK (
    delivery_otp_status IN ('verification_pending', 'otp_verified', 'delivery_completed', 'unavailable')
  ),
  delivery_otp_verified_at timestamptz NULL,
  invoice_number text NULL CONSTRAINT uq_orders_invoice_number UNIQUE,
  invoice_issued_at timestamptz NULL,
  invoice_available boolean NOT NULL DEFAULT false,
  expires_at timestamptz NOT NULL,
  reservation_status text NOT NULL CHECK (reservation_status IN ('reserved', 'committed', 'released')),
  coupon_id uuid NULL REFERENCES public.coupons(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_orders_online_pending_expiry
  ON public.orders (expires_at)
  WHERE payment_method = 'cashfree_online'
    AND order_status = 'payment_pending'
    AND payment_status = 'pending';

CREATE INDEX IF NOT EXISTS idx_orders_customer_created
  ON public.orders (customer_id, created_at DESC);

DROP TRIGGER IF EXISTS trg_orders_set_updated_at ON public.orders;
CREATE TRIGGER trg_orders_set_updated_at
  BEFORE UPDATE ON public.orders
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- ------------------------------------------------------------------------------
-- 4. Order Items Snapshot Table (Strictly NO unit_cost_paise)
-- ------------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.order_items (
  id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE RESTRICT,
  product_id text NOT NULL REFERENCES public.products(id) ON DELETE RESTRICT,
  variant_id text NOT NULL REFERENCES public.product_variants(id) ON DELETE RESTRICT,
  slug text NOT NULL,
  title text NOT NULL,
  subtitle text NOT NULL,
  sku text NOT NULL,
  hsn_code text NOT NULL,
  size text NOT NULL,
  color_name text NOT NULL,
  quantity integer NOT NULL CHECK (quantity > 0),
  unit_mrp_paise bigint NOT NULL,
  unit_selling_paise bigint NOT NULL,
  unit_discount_paise bigint NOT NULL,
  coupon_discount_allocated_paise bigint NOT NULL,
  net_line_amount_paise bigint NOT NULL,
  gst_rate_percent numeric(5,2) NOT NULL,
  taxable_amount_paise bigint NOT NULL,
  cgst_paise bigint NOT NULL,
  sgst_paise bigint NOT NULL,
  igst_paise bigint NOT NULL,
  total_tax_paise bigint NOT NULL,
  line_total_with_tax_paise bigint NOT NULL,
  public_id text NOT NULL,
  tone text NULL,
  silhouette text NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_order_items_order_id_id UNIQUE (order_id, id),
  CONSTRAINT uq_order_items_order_variant UNIQUE (order_id, variant_id)
);

DROP TRIGGER IF EXISTS trg_order_items_immutable ON public.order_items;
CREATE TRIGGER trg_order_items_immutable
  BEFORE UPDATE OR DELETE OR TRUNCATE ON public.order_items
  FOR EACH STATEMENT
  EXECUTE FUNCTION public.prevent_financial_snapshot_mutation();

-- ------------------------------------------------------------------------------
-- 5. Order Item Cost Snapshots (Isolated COGS Ledger for Phase 5 Analytics)
-- ------------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.order_item_cost_snapshots (
  id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
  order_id uuid NOT NULL,
  order_item_id uuid NOT NULL CONSTRAINT uq_order_item_cost_snapshots_item UNIQUE,
  product_id text NOT NULL REFERENCES public.products(id) ON DELETE RESTRICT,
  variant_id text NOT NULL REFERENCES public.product_variants(id) ON DELETE RESTRICT,
  unit_cost_paise bigint NULL CHECK (unit_cost_paise IS NULL OR unit_cost_paise >= 0),
  captured_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT fk_order_item_cost_snapshots_order_item
    FOREIGN KEY (order_id, order_item_id)
    REFERENCES public.order_items(order_id, id)
    ON DELETE RESTRICT
);

DROP TRIGGER IF EXISTS trg_order_item_cost_snapshots_immutable ON public.order_item_cost_snapshots;
CREATE TRIGGER trg_order_item_cost_snapshots_immutable
  BEFORE UPDATE OR DELETE OR TRUNCATE ON public.order_item_cost_snapshots
  FOR EACH STATEMENT
  EXECUTE FUNCTION public.prevent_financial_snapshot_mutation();

-- ------------------------------------------------------------------------------
-- 6. Order Address Snapshots (Immutable Shipping Address Frozen at Checkout)
-- ------------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.order_address_snapshots (
  id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
  order_id uuid NOT NULL CONSTRAINT uq_order_address_snapshots_order UNIQUE REFERENCES public.orders(id) ON DELETE RESTRICT,
  source_address_id text NULL,
  full_name text NOT NULL,
  mobile_number text NOT NULL,
  house_flat_number text NOT NULL,
  street_area text NOT NULL,
  landmark text NULL,
  city text NOT NULL,
  state text NOT NULL,
  pin_code text NOT NULL,
  country text NOT NULL,
  address_type text NOT NULL CHECK (address_type IN ('Home', 'Work', 'Other')),
  is_default boolean NOT NULL DEFAULT false,
  lat double precision NULL,
  lng double precision NULL,
  selected_location_label text NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trg_order_address_snapshots_immutable ON public.order_address_snapshots;
CREATE TRIGGER trg_order_address_snapshots_immutable
  BEFORE UPDATE OR DELETE OR TRUNCATE ON public.order_address_snapshots
  FOR EACH STATEMENT
  EXECUTE FUNCTION public.prevent_financial_snapshot_mutation();

-- ------------------------------------------------------------------------------
-- 7. GST Tax Breakdowns (Immutable Order-Level Tax Snapshot in Paise)
-- ------------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.gst_tax_breakdowns (
  id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
  order_id uuid NOT NULL CONSTRAINT uq_gst_tax_breakdowns_order UNIQUE REFERENCES public.orders(id) ON DELETE RESTRICT,
  currency text NOT NULL DEFAULT 'INR' CHECK (currency = 'INR'),
  product_subtotal_paise bigint NOT NULL,
  product_discount_paise bigint NOT NULL,
  coupon_code text NULL,
  coupon_discount_paise bigint NOT NULL,
  delivery_fee_paise bigint NOT NULL,
  packaging_fee_paise bigint NOT NULL,
  other_fee_paise bigint NOT NULL,
  taxable_amount_paise bigint NOT NULL,
  cgst_paise bigint NOT NULL,
  sgst_paise bigint NOT NULL,
  igst_paise bigint NOT NULL,
  rounding_adjustment_inr integer NOT NULL DEFAULT 0,
  tax_inclusive boolean NOT NULL,
  tax_mode text NOT NULL CHECK (tax_mode IN ('intra_state_cgst_sgst', 'inter_state_igst')),
  seller_state text NOT NULL,
  seller_gstin text NOT NULL,
  supply_state text NOT NULL,
  final_payable_paise bigint NOT NULL CHECK (final_payable_paise >= 0),
  final_payable_inr integer NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trg_gst_tax_breakdowns_immutable ON public.gst_tax_breakdowns;
CREATE TRIGGER trg_gst_tax_breakdowns_immutable
  BEFORE UPDATE OR DELETE OR TRUNCATE ON public.gst_tax_breakdowns
  FOR EACH STATEMENT
  EXECUTE FUNCTION public.prevent_financial_snapshot_mutation();

-- ------------------------------------------------------------------------------
-- 8. Order Tracking Events
-- ------------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.order_tracking_events (
  id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE RESTRICT,
  key text NOT NULL CHECK (
    key IN (
      'order_placed', 'payment_confirmed', 'processing', 'packed',
      'shipped', 'out_for_delivery', 'delivered'
    )
  ),
  label text NOT NULL,
  status text NOT NULL CHECK (status IN ('completed', 'current', 'upcoming')),
  timestamp timestamptz NULL,
  description text NOT NULL,
  location_or_hub text NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_order_tracking_events_order_created
  ON public.order_tracking_events (order_id, created_at ASC, id ASC);

-- ------------------------------------------------------------------------------
-- 9. Inventory Reservations
-- ------------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.inventory_reservations (
  id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE RESTRICT,
  product_id text NOT NULL REFERENCES public.products(id) ON DELETE RESTRICT,
  variant_id text NOT NULL REFERENCES public.product_variants(id) ON DELETE RESTRICT,
  quantity integer NOT NULL CHECK (quantity > 0),
  status text NOT NULL CHECK (status IN ('reserved', 'committed', 'released')),
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_inventory_reservations_order_variant UNIQUE (order_id, variant_id)
);

CREATE INDEX IF NOT EXISTS idx_inventory_reservations_variant_status
  ON public.inventory_reservations (variant_id, status);

DROP TRIGGER IF EXISTS trg_inventory_reservations_set_updated_at ON public.inventory_reservations;
CREATE TRIGGER trg_inventory_reservations_set_updated_at
  BEFORE UPDATE ON public.inventory_reservations
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- ------------------------------------------------------------------------------
-- 10. Checkout Idempotency Keys
-- ------------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.idempotency_keys (
  id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
  customer_id text NOT NULL,
  idempotency_key text NOT NULL,
  request_hash text NOT NULL,
  status text NOT NULL CHECK (status IN ('in_progress', 'completed', 'failed')),
  order_id uuid NULL REFERENCES public.orders(id) ON DELETE RESTRICT,
  response_payload jsonb NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_idempotency_keys_customer_key UNIQUE (customer_id, idempotency_key)
);

DROP TRIGGER IF EXISTS trg_idempotency_keys_set_updated_at ON public.idempotency_keys;
CREATE TRIGGER trg_idempotency_keys_set_updated_at
  BEFORE UPDATE ON public.idempotency_keys
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- ------------------------------------------------------------------------------
-- 11. Payment Transactions Ledger
-- ------------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.payment_transactions (
  id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE RESTRICT,
  customer_id text NOT NULL,
  gateway_order_ref text NOT NULL,
  provider text NOT NULL CHECK (provider IN ('cashfree', 'cod')),
  cf_order_id text NULL,
  cf_payment_id text NULL,
  payment_session_id text NULL,
  payment_gateway_url text NULL,
  amount_paise bigint NOT NULL CHECK (amount_paise >= 0),
  currency text NOT NULL DEFAULT 'INR' CHECK (currency = 'INR'),
  status text NOT NULL CHECK (status IN ('pending', 'paid', 'failed', 'initiation_failed', 'refunded')),
  failure_reason text NULL,
  signature_verified boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_payment_tx_provider_cf_payment
  ON public.payment_transactions (provider, cf_payment_id)
  WHERE cf_payment_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_payment_transactions_order_created
  ON public.payment_transactions (order_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_payment_transactions_gateway_ref_created
  ON public.payment_transactions (gateway_order_ref, created_at DESC);

DROP TRIGGER IF EXISTS trg_payment_transactions_set_updated_at ON public.payment_transactions;
CREATE TRIGGER trg_payment_transactions_set_updated_at
  BEFORE UPDATE ON public.payment_transactions
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- ------------------------------------------------------------------------------
-- 12. Webhook Events Deduplication Ledger (Append-Only)
-- ------------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.webhook_events (
  id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
  provider text NOT NULL CHECK (provider = 'cashfree'),
  event_key text NOT NULL,
  event_type text NOT NULL,
  gateway_order_ref text NOT NULL,
  payload_hash text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_webhook_events_provider_key UNIQUE (provider, event_key)
);

DROP TRIGGER IF EXISTS trg_webhook_events_immutable ON public.webhook_events;
CREATE TRIGGER trg_webhook_events_immutable
  BEFORE UPDATE OR DELETE OR TRUNCATE ON public.webhook_events
  FOR EACH STATEMENT
  EXECUTE FUNCTION public.prevent_financial_snapshot_mutation();

-- ------------------------------------------------------------------------------
-- 13. Coupon Redemptions Ledger
-- ------------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.coupon_redemptions (
  id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
  coupon_id uuid NOT NULL REFERENCES public.coupons(id) ON DELETE RESTRICT,
  order_id uuid NOT NULL CONSTRAINT uq_coupon_redemptions_order UNIQUE REFERENCES public.orders(id) ON DELETE RESTRICT,
  customer_id text NOT NULL REFERENCES public.customers(id) ON DELETE RESTRICT,
  status text NOT NULL CHECK (status IN ('reserved', 'committed', 'released')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_coupon_redemptions_customer_active
  ON public.coupon_redemptions (coupon_id, customer_id)
  WHERE status IN ('reserved', 'committed');

DROP TRIGGER IF EXISTS trg_coupon_redemptions_set_updated_at ON public.coupon_redemptions;
CREATE TRIGGER trg_coupon_redemptions_set_updated_at
  BEFORE UPDATE ON public.coupon_redemptions
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- ------------------------------------------------------------------------------
-- 14. Seller Tax Settings & Product Tax Rules (GST Engine Authoritative Config)
-- ------------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.seller_tax_settings (
  id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
  seller_state text NOT NULL,
  seller_gstin text NOT NULL CHECK (
    seller_gstin ~ '^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$'
  ),
  tax_inclusive boolean NOT NULL,
  is_active boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_seller_tax_settings_one_active
  ON public.seller_tax_settings (is_active)
  WHERE is_active = true;

DROP TRIGGER IF EXISTS trg_seller_tax_settings_set_updated_at ON public.seller_tax_settings;
CREATE TRIGGER trg_seller_tax_settings_set_updated_at
  BEFORE UPDATE ON public.seller_tax_settings
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.product_tax_rules (
  id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
  product_id text NOT NULL CONSTRAINT uq_product_tax_rules_product UNIQUE REFERENCES public.products(id) ON DELETE RESTRICT,
  hsn_code text NOT NULL,
  gst_rate_percent numeric(5,2) NOT NULL CHECK (gst_rate_percent >= 0 AND gst_rate_percent <= 40),
  weight_grams integer NULL CHECK (weight_grams IS NULL OR weight_grams >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trg_product_tax_rules_set_updated_at ON public.product_tax_rules;
CREATE TRIGGER trg_product_tax_rules_set_updated_at
  BEFORE UPDATE ON public.product_tax_rules
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- ------------------------------------------------------------------------------
-- 15. Transactional Outbox & Post-Acceptance Consumer Receipts
-- ------------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.outbox_events (
  id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
  aggregate_type text NOT NULL CHECK (aggregate_type IN ('order', 'payment')),
  aggregate_id text NOT NULL,
  event_type text NOT NULL CHECK (
    event_type IN ('order_confirmed', 'order_refund_required', 'duplicate_payment_refund_required')
  ),
  dedup_key text NOT NULL CONSTRAINT uq_outbox_events_dedup_key UNIQUE,
  payload jsonb NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (
    status IN ('pending', 'processing', 'processed', 'dead_letter')
  ),
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  max_attempts integer NOT NULL DEFAULT 5 CHECK (max_attempts > 0),
  available_at timestamptz NOT NULL DEFAULT now(),
  lease_token uuid NULL,
  locked_until timestamptz NULL,
  last_error text NULL,
  processed_at timestamptz NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_outbox_events_claimable
  ON public.outbox_events (available_at, locked_until, created_at)
  WHERE status IN ('pending', 'processing');

DROP TRIGGER IF EXISTS trg_outbox_events_set_updated_at ON public.outbox_events;
CREATE TRIGGER trg_outbox_events_set_updated_at
  BEFORE UPDATE ON public.outbox_events
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.outbox_consumer_receipts (
  id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
  consumer_name text NOT NULL,
  dedup_key text NOT NULL,
  event_id uuid NULL REFERENCES public.outbox_events(id) ON DELETE SET NULL,
  provider_ref text NULL,
  processed_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_outbox_consumer_receipts_consumer_dedup UNIQUE (consumer_name, dedup_key)
);

-- ------------------------------------------------------------------------------
-- 16. Row Level Security, FORCE RLS & Least-Privilege Role Grants (All 16 Tables)
-- ------------------------------------------------------------------------------

ALTER TABLE public.coupons ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.coupons FORCE ROW LEVEL SECURITY;
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.orders FORCE ROW LEVEL SECURITY;
ALTER TABLE public.order_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_items FORCE ROW LEVEL SECURITY;
ALTER TABLE public.order_item_cost_snapshots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_item_cost_snapshots FORCE ROW LEVEL SECURITY;
ALTER TABLE public.order_address_snapshots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_address_snapshots FORCE ROW LEVEL SECURITY;
ALTER TABLE public.gst_tax_breakdowns ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.gst_tax_breakdowns FORCE ROW LEVEL SECURITY;
ALTER TABLE public.order_tracking_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_tracking_events FORCE ROW LEVEL SECURITY;
ALTER TABLE public.inventory_reservations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory_reservations FORCE ROW LEVEL SECURITY;
ALTER TABLE public.idempotency_keys ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.idempotency_keys FORCE ROW LEVEL SECURITY;
ALTER TABLE public.payment_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_transactions FORCE ROW LEVEL SECURITY;
ALTER TABLE public.webhook_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.webhook_events FORCE ROW LEVEL SECURITY;
ALTER TABLE public.coupon_redemptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.coupon_redemptions FORCE ROW LEVEL SECURITY;
ALTER TABLE public.seller_tax_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.seller_tax_settings FORCE ROW LEVEL SECURITY;
ALTER TABLE public.product_tax_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_tax_rules FORCE ROW LEVEL SECURITY;
ALTER TABLE public.outbox_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.outbox_events FORCE ROW LEVEL SECURITY;
ALTER TABLE public.outbox_consumer_receipts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.outbox_consumer_receipts FORCE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE
  public.coupons,
  public.orders,
  public.order_items,
  public.order_item_cost_snapshots,
  public.order_address_snapshots,
  public.gst_tax_breakdowns,
  public.order_tracking_events,
  public.inventory_reservations,
  public.idempotency_keys,
  public.payment_transactions,
  public.webhook_events,
  public.coupon_redemptions,
  public.seller_tax_settings,
  public.product_tax_rules,
  public.outbox_events,
  public.outbox_consumer_receipts
FROM PUBLIC;

DO $$
DECLARE
  v_role text;
  v_mutable_tbl text;
  v_immutable_tbl text;
  v_mutable_tables text[] := ARRAY[
    'coupons',
    'orders',
    'order_tracking_events',
    'inventory_reservations',
    'idempotency_keys',
    'payment_transactions',
    'coupon_redemptions',
    'seller_tax_settings',
    'product_tax_rules',
    'outbox_events',
    'outbox_consumer_receipts'
  ];
  v_immutable_tables text[] := ARRAY[
    'order_items',
    'order_item_cost_snapshots',
    'order_address_snapshots',
    'gst_tax_breakdowns',
    'webhook_events'
  ];
BEGIN
  -- 16a. Explicitly revoke all privileges from anon and authenticated across all 16 tables
  FOREACH v_role IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = v_role) THEN
      EXECUTE format(
        'REVOKE ALL ON TABLE
           public.coupons,
           public.orders,
           public.order_items,
           public.order_item_cost_snapshots,
           public.order_address_snapshots,
           public.gst_tax_breakdowns,
           public.order_tracking_events,
           public.inventory_reservations,
           public.idempotency_keys,
           public.payment_transactions,
           public.webhook_events,
           public.coupon_redemptions,
           public.seller_tax_settings,
           public.product_tax_rules,
           public.outbox_events,
           public.outbox_consumer_receipts
         FROM %I',
        v_role
      );
    END IF;
  END LOOP;

  -- 16b. Grant controlled backend service_role access + RLS policies
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
    FOREACH v_mutable_tbl IN ARRAY v_mutable_tables LOOP
      EXECUTE format(
        'GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.%I TO service_role',
        v_mutable_tbl
      );
      EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', v_mutable_tbl || '_service_role_all', v_mutable_tbl);
      EXECUTE format(
        'CREATE POLICY %I ON public.%I FOR ALL TO service_role USING (true) WITH CHECK (true)',
        v_mutable_tbl || '_service_role_all',
        v_mutable_tbl
      );
    END LOOP;

    FOREACH v_immutable_tbl IN ARRAY v_immutable_tables LOOP
      EXECUTE format(
        'GRANT SELECT, INSERT ON TABLE public.%I TO service_role',
        v_immutable_tbl
      );
      EXECUTE format(
        'REVOKE UPDATE, DELETE, TRUNCATE ON TABLE public.%I FROM service_role',
        v_immutable_tbl
      );
      EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', v_immutable_tbl || '_service_role_select', v_immutable_tbl);
      EXECUTE format(
        'CREATE POLICY %I ON public.%I FOR SELECT TO service_role USING (true)',
        v_immutable_tbl || '_service_role_select',
        v_immutable_tbl
      );
      EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', v_immutable_tbl || '_service_role_insert', v_immutable_tbl);
      EXECUTE format(
        'CREATE POLICY %I ON public.%I FOR INSERT TO service_role WITH CHECK (true)',
        v_immutable_tbl || '_service_role_insert',
        v_immutable_tbl
      );
    END LOOP;
  END IF;
END
$$;
