-- ==============================================================================
-- VIDEYA — Phase 6 (Stage 5): Returns, Delivery OTP & Verified-Purchase Reviews
-- Migration: 202612110007_phase6_returns_otp_reviews.sql
-- Branch: database (Sadar)
-- Dependencies:
--   - 202612110001_phase2_auth_rbac_audit.sql (customers, admin_staff, set_updated_at)
--   - 202612110002_phase3_catalog_addresses_cart.sql (products, product_variants)
--   - 202612110003_phase4_orders_gst_payments.sql (orders, order_items)
--   - 202612110005_phase5_admin_operations.sql (stock_movements, shipments, order_refunds)
-- Verified against: origin/backend @ 35886e715915e2833cf56540100704169a86d36e
--   - backend/docs/PHASE_6_DATABASE_HANDOFF.md
--   - backend/src/modules/{returns,delivery-otp,reviews}/
--
-- Approved Cross-Stage Corrections Applied:
--   1. Stage 1 `customers.id` & `admin_staff.id` are `text`; all FKs and actor IDs
--      referencing them use `text` (not `uuid`).
--   2. `return_policy_configs` has NO default seed row; missing active policy
--      preserves `503 RETURN_POLICY_NOT_CONFIGURED` until approved business config.
--   3. `product_reviews` uses partial unique `uq_product_reviews_active_order_item`
--      `(order_item_id) WHERE withdrawn_at IS NULL` so withdrawn reviews allow
--      customer re-submission matching `ReviewsService`.
--   4. Append-only ledgers (`return_timeline_events`, `delivery_verification_events`,
--      `review_moderation_history`) enforce SELECT/INSERT-only grants AND both
--      statement-level and row-level immutability triggers (`42501`) so parent
--      cascading deletes cannot silently erase ledger rows.
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 1. Append-Only Immutability Trigger Function (SQLSTATE 42501)
-- ------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.prevent_phase6_ledger_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
BEGIN
  RAISE EXCEPTION '%.% is append-only: % operations are prohibited.', TG_TABLE_SCHEMA, TG_TABLE_NAME, TG_OP
    USING ERRCODE = '42501';
END;
$$;

-- ------------------------------------------------------------------------------
-- 2. Return Policy Configs (No automatic seed; active singleton partial index)
-- ------------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.return_policy_configs (
  id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
  is_active boolean NOT NULL DEFAULT false,
  return_window_days integer NOT NULL CHECK (return_window_days > 0),
  non_returnable_categories text[] NOT NULL DEFAULT ARRAY['accessories']::text[],
  allow_exchange boolean NOT NULL DEFAULT true,
  require_evidence_for_reasons text[] NOT NULL DEFAULT ARRAY['defective_damaged', 'wrong_item_delivered']::text[],
  refund_shipping_fee_on_defect_only boolean NOT NULL DEFAULT true,
  restock_eligible_grades text[] NOT NULL DEFAULT ARRAY['seal_intact', 'like_new']::text[],
  refund_timeline_text text NOT NULL DEFAULT '5-7 business days after QC approval',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_return_policy_configs_one_active
  ON public.return_policy_configs (is_active)
  WHERE is_active = true;

DROP TRIGGER IF EXISTS trg_return_policy_configs_set_updated_at ON public.return_policy_configs;
CREATE TRIGGER trg_return_policy_configs_set_updated_at
  BEFORE UPDATE ON public.return_policy_configs
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- ------------------------------------------------------------------------------
-- 3. Return Requests Header Table
-- ------------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.return_requests (
  id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
  return_number text NOT NULL CONSTRAINT uq_return_requests_return_number UNIQUE,
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE RESTRICT,
  order_number text NOT NULL,
  customer_id text NOT NULL REFERENCES public.customers(id) ON DELETE RESTRICT,
  customer_name text NOT NULL,
  request_type text NOT NULL CHECK (request_type IN ('return', 'exchange')),
  reason text NOT NULL CHECK (
    reason IN (
      'size_fit',
      'defective_damaged',
      'wrong_item_delivered',
      'quality_expectation',
      'changed_mind',
      'other'
    )
  ),
  customer_note text NOT NULL DEFAULT '',
  evidence_urls jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (pg_catalog.jsonb_typeof(evidence_urls) = 'array'),
  status text NOT NULL CHECK (
    status IN (
      'Requested',
      'Approved',
      'Rejected',
      'Pickup Scheduled',
      'In Transit',
      'Received',
      'Inspection Pending',
      'Inspection Passed',
      'Inspection Failed',
      'Refund Pending',
      'Refunded',
      'Closed',
      'Cancelled'
    )
  ),
  rejection_reason text NULL,
  inspection_note text NULL,
  inspected_by_admin_id text NULL REFERENCES public.admin_staff(id) ON DELETE SET NULL,
  restocked_at_ist timestamptz NULL,
  idempotency_key text NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_return_requests_order_idempotency
  ON public.return_requests (order_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_return_requests_customer_idempotency
  ON public.return_requests (customer_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_return_requests_order_id
  ON public.return_requests (order_id);

CREATE INDEX IF NOT EXISTS idx_return_requests_customer_created
  ON public.return_requests (customer_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_return_requests_status_created
  ON public.return_requests (status, created_at DESC);

DROP TRIGGER IF EXISTS trg_return_requests_set_updated_at ON public.return_requests;
CREATE TRIGGER trg_return_requests_set_updated_at
  BEFORE UPDATE ON public.return_requests
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- ------------------------------------------------------------------------------
-- 4. Return Items Line Table
-- ------------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.return_items (
  id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
  return_id uuid NOT NULL REFERENCES public.return_requests(id) ON DELETE CASCADE,
  order_item_id uuid NOT NULL REFERENCES public.order_items(id) ON DELETE RESTRICT,
  product_id text NOT NULL REFERENCES public.products(id) ON DELETE RESTRICT,
  variant_id text NOT NULL REFERENCES public.product_variants(id) ON DELETE RESTRICT,
  sku text NOT NULL,
  title text NOT NULL,
  size text NOT NULL,
  color_name text NOT NULL,
  category text NOT NULL,
  purchased_qty integer NOT NULL CHECK (purchased_qty > 0),
  requested_qty integer NOT NULL CHECK (requested_qty > 0 AND requested_qty <= purchased_qty),
  approved_qty integer NOT NULL DEFAULT 0 CHECK (approved_qty >= 0 AND approved_qty <= requested_qty),
  received_qty integer NOT NULL DEFAULT 0 CHECK (received_qty >= 0),
  restockable_passed_qty integer NOT NULL DEFAULT 0 CHECK (restockable_passed_qty >= 0),
  defect_claim_passed_qty integer NOT NULL DEFAULT 0 CHECK (defect_claim_passed_qty >= 0),
  rejected_damaged_qty integer NOT NULL DEFAULT 0 CHECK (rejected_damaged_qty >= 0),
  condition_grade text NULL CHECK (
    condition_grade IS NULL OR condition_grade IN (
      'seal_intact',
      'like_new',
      'factory_defective',
      'customer_damaged',
      'missing_tags'
    )
  ),
  line_total_with_tax_paise bigint NOT NULL CHECK (line_total_with_tax_paise >= 0),
  taxable_amount_paise bigint NOT NULL CHECK (taxable_amount_paise >= 0),
  cgst_paise bigint NOT NULL CHECK (cgst_paise >= 0),
  sgst_paise bigint NOT NULL CHECK (sgst_paise >= 0),
  igst_paise bigint NOT NULL CHECK (igst_paise >= 0),
  total_tax_paise bigint NOT NULL CHECK (total_tax_paise >= 0),
  requested_exchange_size text NULL,
  CONSTRAINT uq_return_items_return_order_item UNIQUE (return_id, order_item_id),
  CONSTRAINT chk_return_items_qc_within_received CHECK (
    restockable_passed_qty + defect_claim_passed_qty + rejected_damaged_qty <= received_qty
  )
);

CREATE INDEX IF NOT EXISTS idx_return_items_order_item_id
  ON public.return_items (order_item_id);

-- ------------------------------------------------------------------------------
-- 5. Return Timeline Events (Append-Only Audit Ledger)
-- ------------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.return_timeline_events (
  id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
  return_id uuid NOT NULL REFERENCES public.return_requests(id) ON DELETE CASCADE,
  timestamp_ist timestamptz NOT NULL,
  status text NOT NULL,
  actor_type text NOT NULL CHECK (
    actor_type IN ('customer', 'admin', 'courier', 'payment_gateway', 'system')
  ),
  actor_id text NOT NULL,
  actor_name text NOT NULL,
  note text NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_return_timeline_return_ts
  ON public.return_timeline_events (return_id, timestamp_ist ASC);

DROP TRIGGER IF EXISTS trg_return_timeline_events_immutable_stmt ON public.return_timeline_events;
CREATE TRIGGER trg_return_timeline_events_immutable_stmt
  BEFORE UPDATE OR DELETE OR TRUNCATE ON public.return_timeline_events
  FOR EACH STATEMENT
  EXECUTE FUNCTION public.prevent_phase6_ledger_mutation();

DROP TRIGGER IF EXISTS trg_return_timeline_events_immutable_row ON public.return_timeline_events;
CREATE TRIGGER trg_return_timeline_events_immutable_row
  BEFORE UPDATE OR DELETE ON public.return_timeline_events
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_phase6_ledger_mutation();

-- ------------------------------------------------------------------------------
-- 6. Return Pickups (Reverse Shiprocket Logistics)
-- ------------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.return_pickups (
  id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
  return_id uuid NOT NULL CONSTRAINT uq_return_pickups_return_id UNIQUE REFERENCES public.return_requests(id) ON DELETE CASCADE,
  provider text NOT NULL CHECK (provider IN ('shiprocket')),
  provider_pickup_id text NOT NULL,
  awb_code text NOT NULL CONSTRAINT uq_return_pickups_awb_code UNIQUE,
  tracking_url text NOT NULL,
  courier_name text NOT NULL,
  status text NOT NULL CHECK (
    status IN ('scheduled', 'in_transit', 'delivered_to_warehouse', 'failed')
  ),
  scheduled_at_ist timestamptz NOT NULL,
  updated_at_ist timestamptz NOT NULL
);

-- ------------------------------------------------------------------------------
-- 7. Return Refunds (Single Active Refund per Return; Retry-Safe)
-- ------------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.return_refunds (
  id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
  return_id uuid NOT NULL REFERENCES public.return_requests(id) ON DELETE RESTRICT,
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE RESTRICT,
  refund_id text NOT NULL CONSTRAINT uq_return_refunds_refund_id UNIQUE,
  cf_refund_id text NULL,
  product_refund_paise bigint NOT NULL CHECK (product_refund_paise >= 0),
  gst_reversal_paise bigint NOT NULL CHECK (gst_reversal_paise >= 0),
  shipping_refund_paise bigint NOT NULL CHECK (shipping_refund_paise >= 0),
  total_refund_paise bigint NOT NULL CHECK (total_refund_paise > 0),
  status text NOT NULL CHECK (status IN ('pending', 'completed', 'failed')),
  initiated_by_admin_id text NOT NULL REFERENCES public.admin_staff(id) ON DELETE RESTRICT,
  created_at_ist timestamptz NOT NULL,
  confirmed_at_ist timestamptz NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_return_refunds_one_active_per_return
  ON public.return_refunds (return_id)
  WHERE status IN ('pending', 'completed');

CREATE INDEX IF NOT EXISTS idx_return_refunds_completed_confirmed
  ON public.return_refunds (confirmed_at_ist)
  WHERE status = 'completed';

CREATE INDEX IF NOT EXISTS idx_return_refunds_order_id
  ON public.return_refunds (order_id);

-- ------------------------------------------------------------------------------
-- 8. Delivery OTP Challenges & Verification Events (Append-Only Event Ledger)
-- ------------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.delivery_otp_challenges (
  id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE RESTRICT,
  order_number text NOT NULL,
  customer_id text NOT NULL REFERENCES public.customers(id) ON DELETE RESTRICT,
  recipient_mobile text NOT NULL,
  code_hash text NOT NULL,
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  max_attempts integer NOT NULL DEFAULT 5 CHECK (max_attempts > 0),
  status text NOT NULL CHECK (
    status IN ('generated', 'sent', 'expired', 'consumed', 'invalidated', 'verification_failed')
  ),
  expires_at timestamptz NOT NULL,
  sent_at timestamptz NULL,
  consumed_at timestamptz NULL,
  verified_by_actor text NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_delivery_otp_one_active_per_order
  ON public.delivery_otp_challenges (order_id)
  WHERE status IN ('generated', 'sent');

CREATE INDEX IF NOT EXISTS idx_delivery_otp_order_created
  ON public.delivery_otp_challenges (order_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.delivery_verification_events (
  id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE RESTRICT,
  challenge_id uuid NOT NULL REFERENCES public.delivery_otp_challenges(id) ON DELETE CASCADE,
  outcome text NOT NULL CHECK (
    outcome IN ('verified', 'failed_wrong_code', 'failed_expired', 'failed_attempts_exceeded')
  ),
  courier_actor text NOT NULL,
  occurred_at_ist timestamptz NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_delivery_verif_events_order
  ON public.delivery_verification_events (order_id, occurred_at_ist DESC);

DROP TRIGGER IF EXISTS trg_delivery_verification_events_immutable_stmt ON public.delivery_verification_events;
CREATE TRIGGER trg_delivery_verification_events_immutable_stmt
  BEFORE UPDATE OR DELETE OR TRUNCATE ON public.delivery_verification_events
  FOR EACH STATEMENT
  EXECUTE FUNCTION public.prevent_phase6_ledger_mutation();

DROP TRIGGER IF EXISTS trg_delivery_verification_events_immutable_row ON public.delivery_verification_events;
CREATE TRIGGER trg_delivery_verification_events_immutable_row
  BEFORE UPDATE OR DELETE ON public.delivery_verification_events
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_phase6_ledger_mutation();

-- ------------------------------------------------------------------------------
-- 9. Product Reviews, Media, Reports, Official Responses & Moderation History
-- ------------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.product_reviews (
  id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
  customer_id text NOT NULL REFERENCES public.customers(id) ON DELETE RESTRICT,
  customer_display_name text NOT NULL,
  customer_email text NOT NULL,
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE RESTRICT,
  order_number text NOT NULL,
  order_item_id uuid NOT NULL REFERENCES public.order_items(id) ON DELETE RESTRICT,
  purchase_date_ist timestamptz NOT NULL,
  product_id text NOT NULL REFERENCES public.products(id) ON DELETE RESTRICT,
  product_slug text NOT NULL,
  product_title text NOT NULL,
  product_sku text NOT NULL,
  product_category text NOT NULL,
  product_image_public_id text NOT NULL,
  purchased_size text NOT NULL,
  purchased_color text NOT NULL,
  rating integer NOT NULL CHECK (rating BETWEEN 1 AND 5),
  fabric_rating integer NULL CHECK (fabric_rating IS NULL OR fabric_rating BETWEEN 1 AND 5),
  quality_rating integer NULL CHECK (quality_rating IS NULL OR quality_rating BETWEEN 1 AND 5),
  fitting text NULL CHECK (fitting IS NULL OR fitting IN ('Runs Small', 'True to Fit', 'Runs Large')),
  title text NULL,
  comment text NOT NULL,
  verified_purchase boolean NOT NULL DEFAULT true,
  moderation_status text NOT NULL DEFAULT 'Submitted' CHECK (
    moderation_status IN ('Submitted', 'Pending Moderation', 'Published', 'Rejected', 'Hidden')
  ),
  admin_status text NOT NULL DEFAULT 'pending' CHECK (
    admin_status IN ('pending', 'published', 'rejected', 'hidden', 'reported')
  ),
  rejection_reason text NULL,
  internal_note text NULL,
  hide_reason text NULL,
  helpful_count integer NOT NULL DEFAULT 0 CHECK (helpful_count >= 0),
  withdrawn_at timestamptz NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Allows re-submission after customer withdrawal while blocking >1 active review per item.
CREATE UNIQUE INDEX IF NOT EXISTS uq_product_reviews_active_order_item
  ON public.product_reviews (order_item_id)
  WHERE withdrawn_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_product_reviews_customer_order_item
  ON public.product_reviews (customer_id, order_item_id)
  WHERE withdrawn_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_product_reviews_public_product
  ON public.product_reviews (product_id, created_at DESC)
  WHERE moderation_status = 'Published' AND withdrawn_at IS NULL;

DROP TRIGGER IF EXISTS trg_product_reviews_set_updated_at ON public.product_reviews;
CREATE TRIGGER trg_product_reviews_set_updated_at
  BEFORE UPDATE ON public.product_reviews
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.review_media (
  id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
  review_id uuid NOT NULL REFERENCES public.product_reviews(id) ON DELETE CASCADE,
  url text NOT NULL,
  alt text NOT NULL DEFAULT '',
  mime_type text NOT NULL CHECK (mime_type IN ('image/jpeg', 'image/png', 'image/webp')),
  uploaded_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_review_media_review_id
  ON public.review_media (review_id, uploaded_at ASC);

CREATE TABLE IF NOT EXISTS public.review_reports (
  id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
  review_id uuid NOT NULL REFERENCES public.product_reviews(id) ON DELETE CASCADE,
  reporter_customer_id text NULL REFERENCES public.customers(id) ON DELETE SET NULL,
  category text NOT NULL CHECK (
    category IN ('Spam or Bot', 'Offensive Language', 'Misleading Claim', 'Personal Info Leak', 'Other')
  ),
  reason_detail text NOT NULL,
  reported_by_ref text NOT NULL,
  reported_at timestamptz NOT NULL DEFAULT now(),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'dismissed', 'actioned')),
  dismiss_reason text NULL,
  resolved_by_admin_id text NULL REFERENCES public.admin_staff(id) ON DELETE SET NULL,
  CONSTRAINT uq_review_reports_review_reporter UNIQUE (review_id, reporter_customer_id)
);

CREATE INDEX IF NOT EXISTS idx_review_reports_review_status
  ON public.review_reports (review_id, status);

CREATE TABLE IF NOT EXISTS public.review_official_responses (
  id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
  review_id uuid NOT NULL CONSTRAINT uq_review_official_responses_review UNIQUE REFERENCES public.product_reviews(id) ON DELETE CASCADE,
  author_id text NOT NULL REFERENCES public.admin_staff(id) ON DELETE RESTRICT,
  author_name text NOT NULL,
  author_role text NOT NULL,
  message text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NULL,
  deleted_at timestamptz NULL
);

CREATE TABLE IF NOT EXISTS public.review_moderation_history (
  id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
  review_id uuid NOT NULL REFERENCES public.product_reviews(id) ON DELETE CASCADE,
  action text NOT NULL CHECK (
    action IN (
      'approve',
      'reject',
      'hide',
      'restore',
      'dismiss_report',
      'respond',
      'edit_response',
      'delete_response'
    )
  ),
  previous_status text NOT NULL,
  next_status text NOT NULL,
  actor_id text NOT NULL,
  actor_name text NOT NULL,
  actor_role text NOT NULL CHECK (
    actor_role IN ('OWNER', 'MANAGER', 'INVENTORY_STAFF', 'ORDER_STAFF', 'CONTENT_STAFF', 'SYSTEM')
  ),
  reason text NULL,
  internal_note text NULL,
  timestamp_ist timestamptz NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_review_moderation_history_review_ts
  ON public.review_moderation_history (review_id, timestamp_ist ASC);

DROP TRIGGER IF EXISTS trg_review_moderation_history_immutable_stmt ON public.review_moderation_history;
CREATE TRIGGER trg_review_moderation_history_immutable_stmt
  BEFORE UPDATE OR DELETE OR TRUNCATE ON public.review_moderation_history
  FOR EACH STATEMENT
  EXECUTE FUNCTION public.prevent_phase6_ledger_mutation();

DROP TRIGGER IF EXISTS trg_review_moderation_history_immutable_row ON public.review_moderation_history;
CREATE TRIGGER trg_review_moderation_history_immutable_row
  BEFORE UPDATE OR DELETE ON public.review_moderation_history
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_phase6_ledger_mutation();

-- ------------------------------------------------------------------------------
-- 10. Row Level Security, FORCE RLS & Least-Privilege Role Grants (13 Tables)
-- ------------------------------------------------------------------------------

ALTER TABLE public.return_policy_configs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.return_policy_configs FORCE ROW LEVEL SECURITY;
ALTER TABLE public.return_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.return_requests FORCE ROW LEVEL SECURITY;
ALTER TABLE public.return_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.return_items FORCE ROW LEVEL SECURITY;
ALTER TABLE public.return_timeline_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.return_timeline_events FORCE ROW LEVEL SECURITY;
ALTER TABLE public.return_pickups ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.return_pickups FORCE ROW LEVEL SECURITY;
ALTER TABLE public.return_refunds ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.return_refunds FORCE ROW LEVEL SECURITY;
ALTER TABLE public.delivery_otp_challenges ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.delivery_otp_challenges FORCE ROW LEVEL SECURITY;
ALTER TABLE public.delivery_verification_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.delivery_verification_events FORCE ROW LEVEL SECURITY;
ALTER TABLE public.product_reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_reviews FORCE ROW LEVEL SECURITY;
ALTER TABLE public.review_media ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.review_media FORCE ROW LEVEL SECURITY;
ALTER TABLE public.review_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.review_reports FORCE ROW LEVEL SECURITY;
ALTER TABLE public.review_official_responses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.review_official_responses FORCE ROW LEVEL SECURITY;
ALTER TABLE public.review_moderation_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.review_moderation_history FORCE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE
  public.return_policy_configs,
  public.return_requests,
  public.return_items,
  public.return_timeline_events,
  public.return_pickups,
  public.return_refunds,
  public.delivery_otp_challenges,
  public.delivery_verification_events,
  public.product_reviews,
  public.review_media,
  public.review_reports,
  public.review_official_responses,
  public.review_moderation_history
FROM PUBLIC;

DO $$
DECLARE
  v_role text;
  v_tbl text;
  v_mutable_tables text[] := ARRAY[
    'return_policy_configs',
    'return_requests',
    'return_items',
    'return_pickups',
    'return_refunds',
    'delivery_otp_challenges',
    'product_reviews',
    'review_media',
    'review_reports',
    'review_official_responses'
  ];
  v_append_only_tables text[] := ARRAY[
    'return_timeline_events',
    'delivery_verification_events',
    'review_moderation_history'
  ];
BEGIN
  -- 10a. Explicitly deny anon and authenticated across all 13 tables
  FOREACH v_role IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = v_role) THEN
      EXECUTE format(
        'REVOKE ALL ON TABLE
           public.return_policy_configs,
           public.return_requests,
           public.return_items,
           public.return_timeline_events,
           public.return_pickups,
           public.return_refunds,
           public.delivery_otp_challenges,
           public.delivery_verification_events,
           public.product_reviews,
           public.review_media,
           public.review_reports,
           public.review_official_responses,
           public.review_moderation_history
         FROM %I',
        v_role
      );
    END IF;
  END LOOP;

  -- 10b. Controlled service_role access: full CRUD on 10 tables, SELECT+INSERT on 3 ledgers
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
    FOREACH v_tbl IN ARRAY v_mutable_tables LOOP
      EXECUTE format(
        'GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.%I TO service_role',
        v_tbl
      );
      EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', v_tbl || '_service_role_all', v_tbl);
      EXECUTE format(
        'CREATE POLICY %I ON public.%I FOR ALL TO service_role USING (true) WITH CHECK (true)',
        v_tbl || '_service_role_all',
        v_tbl
      );
    END LOOP;

    FOREACH v_tbl IN ARRAY v_append_only_tables LOOP
      EXECUTE format(
        'GRANT SELECT, INSERT ON TABLE public.%I TO service_role',
        v_tbl
      );
      EXECUTE format(
        'REVOKE UPDATE, DELETE, TRUNCATE ON TABLE public.%I FROM service_role',
        v_tbl
      );
      EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', v_tbl || '_service_role_select', v_tbl);
      EXECUTE format(
        'CREATE POLICY %I ON public.%I FOR SELECT TO service_role USING (true)',
        v_tbl || '_service_role_select',
        v_tbl
      );
      EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', v_tbl || '_service_role_insert', v_tbl);
      EXECUTE format(
        'CREATE POLICY %I ON public.%I FOR INSERT TO service_role WITH CHECK (true)',
        v_tbl || '_service_role_insert',
        v_tbl
      );
    END LOOP;
  END IF;
END
$$;
