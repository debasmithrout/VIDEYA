-- ==============================================================================
-- VIDEYA — Phase 5 (Stage 4): Admin Catalog Extensions, Inventory Ledger,
--         Collections, Drops, Pre-Orders, Shipments, Refunds & Finance Tables
-- Migration: 202612110005_phase5_admin_operations.sql
-- Branch: database (Sadar)
-- Dependencies:
--   - 202612110001_phase2_auth_rbac_audit.sql (admin_staff, set_updated_at)
--   - 202612110002_phase3_catalog_addresses_cart.sql (products, product_variants, product_images)
--   - 202612110003_phase4_orders_gst_payments.sql (orders)
-- Verified against: origin/backend @ 35886e715915e2833cf56540100704169a86d36e
--   - backend/docs/PHASE_5_DATABASE_HANDOFF.md
--   - backend/src/modules/{admin-catalog,admin-inventory,admin-orders,
--     admin-collections,admin-preorders,admin-finance,admin-dashboard}/
--
-- Approved Cross-Stage Compatibility Resolutions:
--   1. Stage 1 `admin_staff.id` is `text` (`adm-...`); therefore FKs and admin_id
--      columns referencing `admin_staff` MUST use `text` (not `uuid`).
--   2. Stage 2 `product_images` (`tone`, `silhouette`, `variant`) nullable for
--      `SupabaseAdminCatalogRepository.addImage()` + `uq_product_images_one_primary`.
--   3. Enum CHECK constraints aligned with finalized backend TypeScript/Zod:
--      - `drop_schedules.phase`: upcoming | live | past
--      - `stock_movements.movement_type`: includes DAMAGE_WRITEOFF & runtime types
--      - `pre_order_campaigns.status`: full 8-state lifecycle
--      - `pre_order_reservations.size`: XXS..XXXL + FREE
--      - `pre_order_reservations.fulfillment_status`: reserved..cancelled
--   4. `stock_movements` enforces global `uq_stock_movements_idempotency_key`
--      across variants and strict append-only immutability (SQLSTATE 42501).
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 1. Immutability Trigger Function & Stage 2 Product Images Compatibility
-- ------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.prevent_stock_movements_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
BEGIN
  RAISE EXCEPTION '%.% is append-only: % operations are prohibited.', TG_TABLE_SCHEMA, TG_TABLE_NAME, TG_OP
    USING ERRCODE = '42501';
END;
$$;

-- Allow SupabaseAdminCatalogRepository.addImage() to insert without legacy
-- storefront tone/silhouette/variant attributes while keeping CHECK bounds.
ALTER TABLE public.product_images
  ALTER COLUMN tone DROP NOT NULL,
  ALTER COLUMN silhouette DROP NOT NULL,
  ALTER COLUMN variant DROP NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_product_images_one_primary
  ON public.product_images (product_id)
  WHERE is_primary = true;

-- ------------------------------------------------------------------------------
-- 2. Collections & Ordered Collection Product Links
-- ------------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.collections (
  id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
  slug text NOT NULL CONSTRAINT uq_collections_slug UNIQUE,
  title text NOT NULL,
  description text NOT NULL DEFAULT '',
  cover_image_url text NOT NULL DEFAULT '',
  sort_order integer NOT NULL DEFAULT 0,
  published boolean NOT NULL DEFAULT false,
  archived boolean NOT NULL DEFAULT false,
  launch_date_ist timestamptz NOT NULL,
  closing_date_ist timestamptz NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_collections_sort_published
  ON public.collections (sort_order ASC, published, archived);

DROP TRIGGER IF EXISTS trg_collections_set_updated_at ON public.collections;
CREATE TRIGGER trg_collections_set_updated_at
  BEFORE UPDATE ON public.collections
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.collection_products (
  collection_id uuid NOT NULL REFERENCES public.collections(id) ON DELETE CASCADE,
  product_id text NOT NULL REFERENCES public.products(id) ON DELETE RESTRICT,
  position integer NOT NULL DEFAULT 0,
  PRIMARY KEY (collection_id, product_id)
);

CREATE INDEX IF NOT EXISTS idx_collection_products_order
  ON public.collection_products (collection_id, position ASC);

-- ------------------------------------------------------------------------------
-- 3. Drop Schedules & Ordered Drop Product Links
-- ------------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.drop_schedules (
  id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
  code text NOT NULL CONSTRAINT uq_drop_schedules_code UNIQUE,
  title text NOT NULL,
  phase text NOT NULL CHECK (phase IN ('upcoming', 'live', 'past')),
  launch_date_ist timestamptz NOT NULL,
  end_date_ist timestamptz NOT NULL,
  campaign_banner_url text NOT NULL DEFAULT '',
  pre_order_enabled boolean NOT NULL DEFAULT false,
  published boolean NOT NULL DEFAULT false,
  auto_publish_blocked_reason text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_drop_schedules_launch_phase
  ON public.drop_schedules (launch_date_ist ASC, phase, published);

DROP TRIGGER IF EXISTS trg_drop_schedules_set_updated_at ON public.drop_schedules;
CREATE TRIGGER trg_drop_schedules_set_updated_at
  BEFORE UPDATE ON public.drop_schedules
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.drop_schedule_products (
  drop_schedule_id uuid NOT NULL REFERENCES public.drop_schedules(id) ON DELETE CASCADE,
  product_id text NOT NULL REFERENCES public.products(id) ON DELETE RESTRICT,
  position integer NOT NULL DEFAULT 0,
  PRIMARY KEY (drop_schedule_id, product_id)
);

CREATE INDEX IF NOT EXISTS idx_drop_schedule_products_order
  ON public.drop_schedule_products (drop_schedule_id, position ASC);

-- ------------------------------------------------------------------------------
-- 4. Pre-Order Campaigns & Isolated Customer Allocations
-- ------------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.pre_order_campaigns (
  id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
  product_id text NULL REFERENCES public.products(id) ON DELETE SET NULL,
  product_name text NOT NULL,
  sku_prefix text NOT NULL,
  is_new_draft boolean NOT NULL DEFAULT false,
  image_url text NOT NULL DEFAULT '',
  pre_order_price_inr integer NOT NULL CHECK (pre_order_price_inr >= 0),
  open_date_ist timestamptz NOT NULL,
  close_date_ist timestamptz NOT NULL,
  estimated_dispatch_date_ist timestamptz NOT NULL,
  max_quantity_limit integer NOT NULL CHECK (max_quantity_limit > 0),
  reserved_qty integer NOT NULL DEFAULT 0 CHECK (reserved_qty >= 0 AND reserved_qty <= max_quantity_limit),
  fulfilled_qty integer NOT NULL DEFAULT 0 CHECK (fulfilled_qty >= 0),
  pending_qty integer NOT NULL DEFAULT 0 CHECK (pending_qty >= 0),
  enabled boolean NOT NULL DEFAULT true,
  status text NOT NULL CHECK (
    status IN (
      'Draft',
      'Scheduled',
      'Open',
      'Sold Out',
      'Closed',
      'Fulfillment',
      'Completed',
      'Cancelled'
    )
  ),
  notes text NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_pre_order_campaigns_status_created
  ON public.pre_order_campaigns (status, enabled, created_at DESC);

DROP TRIGGER IF EXISTS trg_pre_order_campaigns_set_updated_at ON public.pre_order_campaigns;
CREATE TRIGGER trg_pre_order_campaigns_set_updated_at
  BEFORE UPDATE ON public.pre_order_campaigns
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.pre_order_reservations (
  id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
  pre_order_id uuid NOT NULL REFERENCES public.pre_order_campaigns(id) ON DELETE RESTRICT,
  order_number text NOT NULL,
  customer_name text NOT NULL,
  customer_email text NOT NULL,
  size text NOT NULL CHECK (size IN ('XXS', 'XS', 'S', 'M', 'L', 'XL', 'XXL', 'XXXL', 'FREE')),
  quantity integer NOT NULL CHECK (quantity > 0),
  reserved_at_ist timestamptz NOT NULL,
  fulfillment_status text NOT NULL DEFAULT 'reserved' CHECK (
    fulfillment_status IN ('reserved', 'in_production', 'ready', 'dispatched', 'delivered', 'cancelled')
  ),
  idempotency_key text NULL,
  CONSTRAINT uq_pre_order_reservations_campaign_order UNIQUE (pre_order_id, order_number)
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_pre_order_reservations_idempotency
  ON public.pre_order_reservations (idempotency_key)
  WHERE idempotency_key IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_pre_order_reservations_campaign_ts
  ON public.pre_order_reservations (pre_order_id, reserved_at_ist DESC);

-- ------------------------------------------------------------------------------
-- 5. Stock Movements (Append-Only Immutable Inventory Audit Ledger)
-- ------------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.stock_movements (
  id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
  product_id text NOT NULL REFERENCES public.products(id) ON DELETE RESTRICT,
  product_name text NOT NULL,
  variant_id text NOT NULL REFERENCES public.product_variants(id) ON DELETE RESTRICT,
  variant_sku text NOT NULL,
  size text NOT NULL,
  movement_type text NOT NULL CHECK (
    movement_type IN (
      'ADMIN_ADJUSTMENT',
      'RESTOCK',
      'DAMAGE_WRITEOFF',
      'ORDER_RESERVATION',
      'ORDER_RELEASE',
      'ORDER_CANCELLED',
      'ORDER_RESERVE',
      'ORDER_COMMIT'
    )
  ),
  delta_qty integer NOT NULL,
  before_qty integer NOT NULL CHECK (before_qty >= 0),
  after_qty integer NOT NULL CHECK (after_qty >= 0),
  reason text NOT NULL,
  reference_type text NULL,
  reference_id text NULL,
  admin_id text NULL,
  admin_name text NOT NULL,
  admin_role text NOT NULL CHECK (
    admin_role IN ('OWNER', 'MANAGER', 'INVENTORY_STAFF', 'ORDER_STAFF', 'CONTENT_STAFF', 'SYSTEM')
  ),
  idempotency_key text NULL,
  timestamp timestamptz NOT NULL DEFAULT now()
);

-- Global partial uniqueness enforces 409 IDEMPOTENCY_CONFLICT across variants even under concurrency.
CREATE UNIQUE INDEX IF NOT EXISTS uq_stock_movements_idempotency_key
  ON public.stock_movements (idempotency_key)
  WHERE idempotency_key IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_stock_movements_variant_timestamp
  ON public.stock_movements (variant_id, timestamp DESC);

CREATE INDEX IF NOT EXISTS idx_stock_movements_product_timestamp
  ON public.stock_movements (product_id, timestamp DESC);

DROP TRIGGER IF EXISTS trg_stock_movements_immutable ON public.stock_movements;
CREATE TRIGGER trg_stock_movements_immutable
  BEFORE UPDATE OR DELETE OR TRUNCATE ON public.stock_movements
  FOR EACH STATEMENT
  EXECUTE FUNCTION public.prevent_stock_movements_mutation();

-- ------------------------------------------------------------------------------
-- 6. Shipments (Single Active Shipment per Order via Partial Unique Index)
-- ------------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.shipments (
  id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE RESTRICT,
  order_number text NOT NULL,
  provider text NOT NULL CHECK (provider IN ('shiprocket')),
  provider_shipment_id text NOT NULL,
  courier_name text NOT NULL,
  awb_code text NOT NULL CONSTRAINT uq_shipments_awb_code UNIQUE,
  tracking_number text NOT NULL,
  tracking_url text NOT NULL,
  dispatch_status text NOT NULL CHECK (
    dispatch_status IN ('pending_pickup', 'manifested', 'dispatched', 'cancelled')
  ),
  delivery_status text NOT NULL CHECK (
    delivery_status IN ('not_shipped', 'in_transit', 'out_for_delivery', 'delivered', 'rto')
  ),
  verified_delivery_at timestamptz NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_shipments_one_active_per_order
  ON public.shipments (order_id)
  WHERE dispatch_status <> 'cancelled';

CREATE INDEX IF NOT EXISTS idx_shipments_delivery_created
  ON public.shipments (delivery_status, created_at DESC);

DROP TRIGGER IF EXISTS trg_shipments_set_updated_at ON public.shipments;
CREATE TRIGGER trg_shipments_set_updated_at
  BEFORE UPDATE ON public.shipments
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- ------------------------------------------------------------------------------
-- 7. Order Refunds (Multi-Capture Cashfree & Outbox-Safe Refund Ledger)
-- ------------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.order_refunds (
  id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE RESTRICT,
  order_number text NOT NULL,
  gateway_order_ref text NOT NULL,
  refund_id text NOT NULL CONSTRAINT uq_order_refunds_refund_id UNIQUE,
  cf_refund_id text NULL,
  cf_payment_id text NULL,
  outbox_dedup_key text NULL CONSTRAINT uq_order_refunds_outbox_dedup_key UNIQUE,
  amount_paise bigint NOT NULL CHECK (amount_paise > 0),
  status text NOT NULL CHECK (status IN ('pending', 'completed', 'failed')),
  reason text NOT NULL,
  initiated_by_admin_id text NOT NULL REFERENCES public.admin_staff(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_order_refunds_active_cf_payment
  ON public.order_refunds (cf_payment_id)
  WHERE cf_payment_id IS NOT NULL AND status IN ('pending', 'completed');

CREATE UNIQUE INDEX IF NOT EXISTS uq_order_refunds_active_order_unlinked
  ON public.order_refunds (order_id)
  WHERE cf_payment_id IS NULL AND status IN ('pending', 'completed');

CREATE INDEX IF NOT EXISTS idx_order_refunds_order_created
  ON public.order_refunds (order_id, created_at ASC);

-- ------------------------------------------------------------------------------
-- 8. Courier Webhook Events (Isolated Shiprocket Deduplication)
-- ------------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.courier_webhook_events (
  id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
  provider text NOT NULL CHECK (provider IN ('shiprocket')),
  event_key text NOT NULL,
  awb_code text NOT NULL,
  event_type text NOT NULL,
  payload_hash text NOT NULL,
  received_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_courier_webhook_events_provider_key UNIQUE (provider, event_key)
);

-- ------------------------------------------------------------------------------
-- 9. Financial Expenses & GST Credit Notes
-- ------------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.financial_expenses (
  id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
  expense_date_ist date NOT NULL,
  category text NOT NULL CHECK (
    category IN (
      'courier_shiprocket',
      'packaging_material',
      'cashfree_mdr',
      'marketing',
      'return_pickup',
      'refund_handling',
      'operating',
      'other'
    )
  ),
  amount_paise bigint NULL CHECK (amount_paise IS NULL OR amount_paise >= 0),
  source text NOT NULL,
  recording_status text NOT NULL CHECK (
    recording_status IN ('Recorded', 'Partial', 'Pending Reconciliation')
  ),
  reference_id text NULL,
  explanation text NOT NULL,
  created_by_admin_id text NULL REFERENCES public.admin_staff(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_financial_expenses_date_ist
  ON public.financial_expenses (expense_date_ist DESC);

CREATE TABLE IF NOT EXISTS public.credit_notes (
  id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
  credit_note_number text NOT NULL CONSTRAINT uq_credit_notes_number UNIQUE,
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE RESTRICT,
  taxable_reversal_paise bigint NOT NULL CHECK (taxable_reversal_paise >= 0),
  cgst_reversal_paise bigint NOT NULL CHECK (cgst_reversal_paise >= 0),
  sgst_reversal_paise bigint NOT NULL CHECK (sgst_reversal_paise >= 0),
  igst_reversal_paise bigint NOT NULL CHECK (igst_reversal_paise >= 0),
  issued_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_credit_notes_issued_at
  ON public.credit_notes (issued_at DESC);

-- ------------------------------------------------------------------------------
-- 10. Row Level Security, FORCE RLS & Least-Privilege Role Grants (All 12 Tables)
-- ------------------------------------------------------------------------------

ALTER TABLE public.collections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.collections FORCE ROW LEVEL SECURITY;
ALTER TABLE public.collection_products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.collection_products FORCE ROW LEVEL SECURITY;
ALTER TABLE public.drop_schedules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.drop_schedules FORCE ROW LEVEL SECURITY;
ALTER TABLE public.drop_schedule_products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.drop_schedule_products FORCE ROW LEVEL SECURITY;
ALTER TABLE public.pre_order_campaigns ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pre_order_campaigns FORCE ROW LEVEL SECURITY;
ALTER TABLE public.pre_order_reservations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pre_order_reservations FORCE ROW LEVEL SECURITY;
ALTER TABLE public.stock_movements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stock_movements FORCE ROW LEVEL SECURITY;
ALTER TABLE public.shipments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shipments FORCE ROW LEVEL SECURITY;
ALTER TABLE public.order_refunds ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_refunds FORCE ROW LEVEL SECURITY;
ALTER TABLE public.courier_webhook_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.courier_webhook_events FORCE ROW LEVEL SECURITY;
ALTER TABLE public.financial_expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.financial_expenses FORCE ROW LEVEL SECURITY;
ALTER TABLE public.credit_notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.credit_notes FORCE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE
  public.collections,
  public.collection_products,
  public.drop_schedules,
  public.drop_schedule_products,
  public.pre_order_campaigns,
  public.pre_order_reservations,
  public.stock_movements,
  public.shipments,
  public.order_refunds,
  public.courier_webhook_events,
  public.financial_expenses,
  public.credit_notes
FROM PUBLIC;

DO $$
DECLARE
  v_role text;
  v_mutable_tbl text;
  v_mutable_tables text[] := ARRAY[
    'collections',
    'collection_products',
    'drop_schedules',
    'drop_schedule_products',
    'pre_order_campaigns',
    'pre_order_reservations',
    'shipments',
    'order_refunds',
    'courier_webhook_events',
    'financial_expenses',
    'credit_notes'
  ];
BEGIN
  -- 10a. Deny anon and authenticated access completely across all 12 tables
  FOREACH v_role IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = v_role) THEN
      EXECUTE format(
        'REVOKE ALL ON TABLE
           public.collections,
           public.collection_products,
           public.drop_schedules,
           public.drop_schedule_products,
           public.pre_order_campaigns,
           public.pre_order_reservations,
           public.stock_movements,
           public.shipments,
           public.order_refunds,
           public.courier_webhook_events,
           public.financial_expenses,
           public.credit_notes
         FROM %I',
        v_role
      );
    END IF;
  END LOOP;

  -- 10b. Grant backend service_role access (CRUD on 11 mutable, append-only on stock_movements)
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

    GRANT SELECT, INSERT ON TABLE public.stock_movements TO service_role;
    REVOKE UPDATE, DELETE, TRUNCATE ON TABLE public.stock_movements FROM service_role;

    DROP POLICY IF EXISTS stock_movements_service_role_select ON public.stock_movements;
    CREATE POLICY stock_movements_service_role_select
      ON public.stock_movements
      FOR SELECT
      TO service_role
      USING (true);

    DROP POLICY IF EXISTS stock_movements_service_role_insert ON public.stock_movements;
    CREATE POLICY stock_movements_service_role_insert
      ON public.stock_movements
      FOR INSERT
      TO service_role
      WITH CHECK (true);
  END IF;
END
$$;
