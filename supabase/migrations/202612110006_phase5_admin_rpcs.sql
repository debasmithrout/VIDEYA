-- ==============================================================================
-- VIDEYA — Phase 5 (Stage 4): Admin Inventory, Pre-Orders, Orders, Finance &
--         Dashboard Atomic & IST Analytics RPCs
-- Migration: 202612110006_phase5_admin_rpcs.sql
-- Branch: database (Sadar)
-- Dependencies:
--   - 202612110004_phase4_order_rpcs.sql (_format_iso_utc, _build_order_record_jsonb)
--   - 202612110005_phase5_admin_operations.sql
-- Verified against: origin/backend @ 35886e715915e2833cf56540100704169a86d36e
--   - backend/docs/PHASE_5_DATABASE_HANDOFF.md
--   - backend/src/modules/{admin-inventory,admin-preorders,admin-orders,
--     admin-finance,admin-dashboard}/supabaseRepository.ts
--
-- Security & Compatibility Rules:
--   1. Exact 7-RPC registry matching finalized Stage 4 repositories 1:1.
--   2. Every function is SECURITY DEFINER, owned by `postgres`, hardened with
--      `SET search_path = pg_catalog, public`, and `EXECUTE` restricted to
--      `service_role` only. Internal helpers have EXECUTE revoked from all roles
--      including `service_role`.
--   3. `adjust_variant_stock_atomic` accepts `p_admin_id text DEFAULT NULL` (supporting
--      Stage 1 `adm-...` IDs and SYSTEM `NULL`), adds `DEFAULT NULL` on trailing
--      params for PostgreSQL 42P13 compliance with required non-empty validation,
--      and enforces global `idempotency_key` concurrency safety.
--   4. Stage 3 already decrements `product_variants.stock_qty` on reservation;
--      therefore `available_qty = product_variants.stock_qty` (never double-subtracted).
--   5. ZERO `cost_price_inr` leakage across inventory/orders/dashboard alert RPCs.
--   6. Exact Asia/Kolkata half-open `[start, end + 1 day)` UTC windows and strict
--      NULL preservation for unrecorded COGS/GST/courier/operating expenses.
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 1. Internal Helpers (Never directly callable via PostgREST or service_role)
-- ------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public._escape_like_pattern(p_input text)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path = pg_catalog, public
AS $$
  SELECT pg_catalog.replace(
    pg_catalog.replace(
      pg_catalog.replace(COALESCE(p_input, ''), '\', '\\'),
      '%',
      '\%'
    ),
    '_',
    '\_'
  );
$$;

-- Never selects products.cost_price_inr.
-- Stage 3 decrements product_variants.stock_qty at order reservation time,
-- so available_qty equals pv.stock_qty directly (reserved_qty is informational).
CREATE OR REPLACE FUNCTION public._build_inventory_variant_summary_jsonb(p_variant_id text)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  SELECT pg_catalog.jsonb_build_object(
    'variant_id', pv.id,
    'product_id', pv.product_id,
    'product_name', p.title,
    'sku_prefix', p.sku_prefix,
    'category', p.category,
    'product_status', p.status,
    'sku', pv.sku,
    'size', pv.size,
    'color_name', pv.color_name,
    'stock_qty', pv.stock_qty,
    'reserved_qty', COALESCE(res.reserved_qty, 0),
    'available_qty', pv.stock_qty,
    'low_stock_threshold', pv.low_stock_threshold,
    'low_stock', (pv.stock_qty > 0 AND pv.stock_qty <= pv.low_stock_threshold),
    'out_of_stock', (pv.stock_qty = 0),
    'active', pv.active,
    'updated_at', public._format_iso_utc(pv.updated_at)
  )
  FROM public.product_variants pv
  JOIN public.products p
    ON p.id = pv.product_id
  LEFT JOIN (
    SELECT ir.variant_id,
           SUM(ir.quantity)::integer AS reserved_qty
      FROM public.inventory_reservations ir
     WHERE ir.variant_id = p_variant_id
       AND ir.status = 'reserved'
     GROUP BY ir.variant_id
  ) res
    ON res.variant_id = pv.id
  WHERE pv.id = p_variant_id;
$$;

-- ------------------------------------------------------------------------------
-- 2. RPC 1: admin_list_inventory_variants_summary
-- ------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.admin_list_inventory_variants_summary(
  p_search text DEFAULT NULL,
  p_product_id text DEFAULT NULL,
  p_low_stock_only boolean DEFAULT false,
  p_out_of_stock_only boolean DEFAULT false,
  p_page integer DEFAULT 1,
  p_limit integer DEFAULT 25
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_search     text;
  v_like       text;
  v_product_id text;
  v_low_only   boolean := COALESCE(p_low_stock_only, false);
  v_oos_only   boolean := COALESCE(p_out_of_stock_only, false);
  v_page       integer := GREATEST(COALESCE(p_page, 1), 1);
  v_limit      integer := LEAST(GREATEST(COALESCE(p_limit, 25), 1), 500);
  v_offset     integer;
  v_total      integer;
  v_items      jsonb;
BEGIN
  v_search := NULLIF(pg_catalog.btrim(p_search), '');
  v_like := CASE WHEN v_search IS NOT NULL THEN '%' || public._escape_like_pattern(v_search) || '%' ELSE NULL END;
  v_product_id := NULLIF(pg_catalog.btrim(p_product_id), '');
  v_offset := (v_page - 1) * v_limit;

  SELECT COUNT(*)::integer
    INTO v_total
    FROM public.product_variants pv
    JOIN public.products p ON p.id = pv.product_id
   WHERE (v_product_id IS NULL OR pv.product_id = v_product_id)
     AND (NOT v_low_only OR pv.stock_qty <= pv.low_stock_threshold)
     AND (NOT v_oos_only OR pv.stock_qty = 0)
     AND (
       v_like IS NULL
       OR pv.sku ILIKE v_like ESCAPE '\'
       OR p.title ILIKE v_like ESCAPE '\'
       OR p.sku_prefix ILIKE v_like ESCAPE '\'
       OR pv.color_name ILIKE v_like ESCAPE '\'
     );

  WITH paged AS (
    SELECT pv.id AS variant_id
      FROM public.product_variants pv
      JOIN public.products p ON p.id = pv.product_id
     WHERE (v_product_id IS NULL OR pv.product_id = v_product_id)
       AND (NOT v_low_only OR pv.stock_qty <= pv.low_stock_threshold)
       AND (NOT v_oos_only OR pv.stock_qty = 0)
       AND (
         v_like IS NULL
         OR pv.sku ILIKE v_like ESCAPE '\'
         OR p.title ILIKE v_like ESCAPE '\'
         OR p.sku_prefix ILIKE v_like ESCAPE '\'
         OR pv.color_name ILIKE v_like ESCAPE '\'
       )
     ORDER BY p.title ASC, pv.sku ASC, pv.id ASC
     LIMIT v_limit
    OFFSET v_offset
  )
  SELECT COALESCE(
    pg_catalog.jsonb_agg(
      public._build_inventory_variant_summary_jsonb(paged.variant_id)
      ORDER BY p.title ASC, pv.sku ASC, pv.id ASC
    ),
    '[]'::jsonb
  )
    INTO v_items
    FROM paged
    JOIN public.product_variants pv ON pv.id = paged.variant_id
    JOIN public.products p ON p.id = pv.product_id;

  RETURN pg_catalog.jsonb_build_object(
    'items', v_items,
    'total', COALESCE(v_total, 0)
  );
END;
$$;

-- ------------------------------------------------------------------------------
-- 3. RPC 2: adjust_variant_stock_atomic
-- ------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.adjust_variant_stock_atomic(
  p_variant_id text,
  p_new_qty integer DEFAULT NULL,
  p_delta_qty integer DEFAULT NULL,
  p_low_stock_threshold integer DEFAULT NULL,
  p_reason text DEFAULT NULL,
  p_movement_type text DEFAULT 'ADMIN_ADJUSTMENT',
  p_idempotency_key text DEFAULT NULL,
  p_admin_id text DEFAULT NULL,
  p_admin_name text DEFAULT NULL,
  p_admin_role text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_variant_id    text;
  v_reason        text;
  v_movement_type text;
  v_idem_key      text;
  v_admin_id      text;
  v_admin_name    text;
  v_admin_role    text;
  v_existing_mv   public.stock_movements%ROWTYPE;
  v_pv            public.product_variants%ROWTYPE;
  v_prod_title    text;
  v_before_qty    integer;
  v_after_qty     integer;
  v_delta_qty     integer;
  v_next_thresh   integer;
  v_ref_type      text;
  v_ref_id        text;
  v_mv            public.stock_movements%ROWTYPE;
BEGIN
  v_variant_id := NULLIF(pg_catalog.btrim(p_variant_id), '');
  IF v_variant_id IS NULL THEN
    RAISE EXCEPTION 'variant_not_found';
  END IF;

  v_reason := NULLIF(pg_catalog.btrim(p_reason), '');
  IF v_reason IS NULL THEN
    RAISE EXCEPTION 'reason_required' USING ERRCODE = '22023';
  END IF;

  v_admin_name := NULLIF(pg_catalog.btrim(p_admin_name), '');
  IF v_admin_name IS NULL THEN
    RAISE EXCEPTION 'admin_name_required' USING ERRCODE = '22023';
  END IF;

  v_admin_role := NULLIF(pg_catalog.btrim(p_admin_role), '');
  IF v_admin_role IS NULL OR v_admin_role NOT IN (
    'OWNER', 'MANAGER', 'INVENTORY_STAFF', 'ORDER_STAFF', 'CONTENT_STAFF', 'SYSTEM'
  ) THEN
    RAISE EXCEPTION 'invalid_admin_role' USING ERRCODE = '22023';
  END IF;

  v_admin_id := NULLIF(pg_catalog.btrim(p_admin_id), '');
  IF v_admin_role <> 'SYSTEM' AND v_admin_id IS NULL THEN
    RAISE EXCEPTION 'admin_id_required' USING ERRCODE = '22023';
  END IF;

  v_movement_type := COALESCE(NULLIF(pg_catalog.btrim(p_movement_type), ''), 'ADMIN_ADJUSTMENT');
  IF v_movement_type NOT IN (
    'ADMIN_ADJUSTMENT',
    'RESTOCK',
    'DAMAGE_WRITEOFF',
    'ORDER_RESERVATION',
    'ORDER_RELEASE',
    'ORDER_CANCELLED',
    'ORDER_RESERVE',
    'ORDER_COMMIT'
  ) THEN
    RAISE EXCEPTION 'invalid_movement_type' USING ERRCODE = '22023';
  END IF;

  IF (p_new_qty IS NULL) = (p_delta_qty IS NULL) THEN
    RAISE EXCEPTION 'invalid_adjustment_quantities' USING ERRCODE = '22023';
  END IF;

  IF p_low_stock_threshold IS NOT NULL AND p_low_stock_threshold < 0 THEN
    RAISE EXCEPTION 'negative_stock_threshold' USING ERRCODE = '22023';
  END IF;

  v_idem_key := NULLIF(pg_catalog.btrim(p_idempotency_key), '');

  -- Serialize concurrent callers reusing the same idempotency_key before lookup/insert.
  IF v_idem_key IS NOT NULL THEN
    PERFORM pg_catalog.pg_advisory_xact_lock(
      pg_catalog.hashtext('public.stock_movements'),
      pg_catalog.hashtext(v_idem_key)
    );

    SELECT *
      INTO v_existing_mv
      FROM public.stock_movements sm
     WHERE sm.idempotency_key = v_idem_key;

    IF FOUND THEN
      IF v_existing_mv.variant_id <> v_variant_id
         OR v_existing_mv.movement_type <> v_movement_type
         OR v_existing_mv.reason <> v_reason
         OR (p_new_qty IS NOT NULL AND v_existing_mv.after_qty <> p_new_qty)
         OR (p_delta_qty IS NOT NULL AND v_existing_mv.delta_qty <> p_delta_qty) THEN
        RAISE EXCEPTION 'idempotency_conflict' USING ERRCODE = '23505';
      END IF;

      -- Ensure variant still exists cleanly while returning original movement
      PERFORM 1
        FROM public.product_variants pv
       WHERE pv.id = v_variant_id
       FOR SHARE;

      RETURN pg_catalog.jsonb_build_object(
        'variant', public._build_inventory_variant_summary_jsonb(v_variant_id),
        'movement', pg_catalog.jsonb_build_object(
          'id', v_existing_mv.id::text,
          'product_id', v_existing_mv.product_id,
          'product_name', v_existing_mv.product_name,
          'variant_id', v_existing_mv.variant_id,
          'variant_sku', v_existing_mv.variant_sku,
          'size', v_existing_mv.size,
          'movement_type', v_existing_mv.movement_type,
          'delta_qty', v_existing_mv.delta_qty,
          'before_qty', v_existing_mv.before_qty,
          'after_qty', v_existing_mv.after_qty,
          'reason', v_existing_mv.reason,
          'reference_type', v_existing_mv.reference_type,
          'reference_id', v_existing_mv.reference_id,
          'admin_id', v_existing_mv.admin_id,
          'admin_name', v_existing_mv.admin_name,
          'admin_role', v_existing_mv.admin_role,
          'idempotency_key', v_existing_mv.idempotency_key,
          'timestamp', public._format_iso_utc(v_existing_mv.timestamp)
        ),
        'replayed', true
      );
    END IF;
  END IF;

  -- Lock variant row first, then shared lock on product metadata (no cost_price_inr).
  SELECT *
    INTO v_pv
    FROM public.product_variants pv
   WHERE pv.id = v_variant_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'variant_not_found';
  END IF;

  SELECT p.title
    INTO v_prod_title
    FROM public.products p
   WHERE p.id = v_pv.product_id
   FOR SHARE;

  v_before_qty := v_pv.stock_qty;
  v_after_qty := COALESCE(p_new_qty, v_before_qty + p_delta_qty);

  IF v_after_qty < 0 THEN
    RAISE EXCEPTION 'negative_stock' USING ERRCODE = '22023';
  END IF;

  v_delta_qty := v_after_qty - v_before_qty;
  v_next_thresh := COALESCE(p_low_stock_threshold, v_pv.low_stock_threshold);

  UPDATE public.product_variants
     SET stock_qty = v_after_qty,
         low_stock_threshold = v_next_thresh
   WHERE id = v_pv.id;

  IF v_idem_key IS NOT NULL AND v_idem_key LIKE 'return-restock:%' THEN
    v_ref_type := 'return';
    v_ref_id := NULLIF(pg_catalog.split_part(v_idem_key, ':', 2), '');
  ELSE
    v_ref_type := 'admin_adjustment';
    v_ref_id := NULL;
  END IF;

  INSERT INTO public.stock_movements (
    id,
    product_id,
    product_name,
    variant_id,
    variant_sku,
    size,
    movement_type,
    delta_qty,
    before_qty,
    after_qty,
    reason,
    reference_type,
    reference_id,
    admin_id,
    admin_name,
    admin_role,
    idempotency_key,
    timestamp
  )
  VALUES (
    pg_catalog.gen_random_uuid(),
    v_pv.product_id,
    COALESCE(v_prod_title, ''),
    v_pv.id,
    v_pv.sku,
    v_pv.size,
    v_movement_type,
    v_delta_qty,
    v_before_qty,
    v_after_qty,
    v_reason,
    v_ref_type,
    v_ref_id,
    v_admin_id,
    v_admin_name,
    v_admin_role,
    v_idem_key,
    pg_catalog.now()
  )
  RETURNING * INTO v_mv;

  RETURN pg_catalog.jsonb_build_object(
    'variant', public._build_inventory_variant_summary_jsonb(v_pv.id),
    'movement', pg_catalog.jsonb_build_object(
      'id', v_mv.id::text,
      'product_id', v_mv.product_id,
      'product_name', v_mv.product_name,
      'variant_id', v_mv.variant_id,
      'variant_sku', v_mv.variant_sku,
      'size', v_mv.size,
      'movement_type', v_mv.movement_type,
      'delta_qty', v_mv.delta_qty,
      'before_qty', v_mv.before_qty,
      'after_qty', v_mv.after_qty,
      'reason', v_mv.reason,
      'reference_type', v_mv.reference_type,
      'reference_id', v_mv.reference_id,
      'admin_id', v_mv.admin_id,
      'admin_name', v_mv.admin_name,
      'admin_role', v_mv.admin_role,
      'idempotency_key', v_mv.idempotency_key,
      'timestamp', public._format_iso_utc(v_mv.timestamp)
    ),
    'replayed', false
  );
END;
$$;

-- ------------------------------------------------------------------------------
-- 4. RPC 3: reserve_preorder_allocation_atomic
-- ------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.reserve_preorder_allocation_atomic(
  p_preorder_id uuid,
  p_order_number text,
  p_customer_name text,
  p_customer_email text,
  p_size text,
  p_quantity integer,
  p_reserved_at_ist timestamptz,
  p_idempotency_key text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_order_number   text;
  v_customer_name  text;
  v_customer_email text;
  v_size           text;
  v_idem_key       text;
  v_camp           public.pre_order_campaigns%ROWTYPE;
  v_res            public.pre_order_reservations%ROWTYPE;
  v_next_reserved  integer;
BEGIN
  v_order_number := NULLIF(pg_catalog.btrim(p_order_number), '');
  v_customer_name := NULLIF(pg_catalog.btrim(p_customer_name), '');
  v_customer_email := NULLIF(pg_catalog.btrim(p_customer_email), '');
  v_size := NULLIF(pg_catalog.btrim(p_size), '');
  v_idem_key := NULLIF(pg_catalog.btrim(p_idempotency_key), '');

  IF v_order_number IS NULL OR v_customer_name IS NULL OR v_customer_email IS NULL THEN
    RAISE EXCEPTION 'invalid_preorder_customer_fields' USING ERRCODE = '22023';
  END IF;

  IF p_quantity IS NULL OR p_quantity <= 0 THEN
    RAISE EXCEPTION 'invalid_preorder_quantity' USING ERRCODE = '22023';
  END IF;

  IF v_size IS NULL OR v_size NOT IN ('XXS', 'XS', 'S', 'M', 'L', 'XL', 'XXL', 'XXXL', 'FREE') THEN
    RAISE EXCEPTION 'invalid_preorder_size' USING ERRCODE = '22023';
  END IF;

  IF p_reserved_at_ist IS NULL THEN
    RAISE EXCEPTION 'invalid_preorder_reserved_at' USING ERRCODE = '22023';
  END IF;

  IF v_idem_key IS NOT NULL THEN
    PERFORM pg_catalog.pg_advisory_xact_lock(
      pg_catalog.hashtext('public.pre_order_reservations'),
      pg_catalog.hashtext(v_idem_key)
    );
  END IF;

  SELECT *
    INTO v_camp
    FROM public.pre_order_campaigns pc
   WHERE pc.id = p_preorder_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'preorder_not_found';
  END IF;

  -- Check duplicate reservation by (pre_order_id, order_number) or global idempotency_key.
  IF EXISTS (
    SELECT 1
      FROM public.pre_order_reservations pr
     WHERE (pr.pre_order_id = p_preorder_id AND pr.order_number = v_order_number)
        OR (v_idem_key IS NOT NULL AND pr.idempotency_key = v_idem_key)
  ) THEN
    RAISE EXCEPTION 'duplicate_preorder_reservation' USING ERRCODE = '23505';
  END IF;

  IF NOT v_camp.enabled OR v_camp.status <> 'Open' THEN
    RAISE EXCEPTION 'preorder_not_open';
  END IF;

  v_next_reserved := v_camp.reserved_qty + p_quantity;
  IF v_next_reserved > v_camp.max_quantity_limit THEN
    RAISE EXCEPTION 'preorder_capacity_exceeded';
  END IF;

  -- Isolated strictly from regular product_variants.stock_qty.
  UPDATE public.pre_order_campaigns
     SET reserved_qty = v_next_reserved,
         pending_qty = pending_qty + p_quantity,
         status = CASE
           WHEN v_next_reserved >= max_quantity_limit THEN 'Sold Out'
           ELSE status
         END
   WHERE id = v_camp.id
   RETURNING * INTO v_camp;

  INSERT INTO public.pre_order_reservations (
    id,
    pre_order_id,
    order_number,
    customer_name,
    customer_email,
    size,
    quantity,
    reserved_at_ist,
    fulfillment_status,
    idempotency_key
  )
  VALUES (
    pg_catalog.gen_random_uuid(),
    v_camp.id,
    v_order_number,
    v_customer_name,
    v_customer_email,
    v_size,
    p_quantity,
    p_reserved_at_ist,
    'reserved',
    v_idem_key
  )
  RETURNING * INTO v_res;

  RETURN pg_catalog.jsonb_build_object(
    'campaign', pg_catalog.jsonb_build_object(
      'id', v_camp.id::text,
      'product_id', v_camp.product_id,
      'product_name', v_camp.product_name,
      'sku_prefix', v_camp.sku_prefix,
      'is_new_draft', v_camp.is_new_draft,
      'image_url', v_camp.image_url,
      'pre_order_price_inr', v_camp.pre_order_price_inr,
      'open_date_ist', public._format_iso_utc(v_camp.open_date_ist),
      'close_date_ist', public._format_iso_utc(v_camp.close_date_ist),
      'estimated_dispatch_date_ist', public._format_iso_utc(v_camp.estimated_dispatch_date_ist),
      'max_quantity_limit', v_camp.max_quantity_limit,
      'reserved_qty', v_camp.reserved_qty,
      'fulfilled_qty', v_camp.fulfilled_qty,
      'pending_qty', v_camp.pending_qty,
      'enabled', v_camp.enabled,
      'status', v_camp.status,
      'notes', v_camp.notes,
      'created_at', public._format_iso_utc(v_camp.created_at),
      'updated_at', public._format_iso_utc(v_camp.updated_at)
    ),
    'reservation', pg_catalog.jsonb_build_object(
      'id', v_res.id::text,
      'pre_order_id', v_res.pre_order_id::text,
      'order_number', v_res.order_number,
      'customer_name', v_res.customer_name,
      'customer_email', v_res.customer_email,
      'size', v_res.size,
      'quantity', v_res.quantity,
      'reserved_at_ist', public._format_iso_utc(v_res.reserved_at_ist),
      'fulfillment_status', v_res.fulfillment_status
    )
  );
END;
$$;

-- ------------------------------------------------------------------------------
-- 5. RPC 4: admin_list_orders
-- ------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.admin_list_orders(
  p_status text DEFAULT NULL,
  p_payment_status text DEFAULT NULL,
  p_search text DEFAULT NULL,
  p_start_utc timestamptz DEFAULT NULL,
  p_end_utc timestamptz DEFAULT NULL,
  p_page integer DEFAULT 1,
  p_limit integer DEFAULT 25
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_status         text := NULLIF(pg_catalog.btrim(p_status), '');
  v_payment_status text := NULLIF(pg_catalog.btrim(p_payment_status), '');
  v_search         text := NULLIF(pg_catalog.btrim(p_search), '');
  v_like           text;
  v_page           integer := GREATEST(COALESCE(p_page, 1), 1);
  v_limit          integer := LEAST(GREATEST(COALESCE(p_limit, 25), 1), 100);
  v_offset         integer;
  v_total          integer;
  v_items          jsonb;
BEGIN
  v_like := CASE WHEN v_search IS NOT NULL THEN '%' || public._escape_like_pattern(v_search) || '%' ELSE NULL END;
  v_offset := (v_page - 1) * v_limit;

  SELECT COUNT(*)::integer
    INTO v_total
    FROM public.orders o
    LEFT JOIN public.order_address_snapshots oa ON oa.order_id = o.id
   WHERE (v_status IS NULL OR o.order_status = v_status)
     AND (v_payment_status IS NULL OR o.payment_status = v_payment_status)
     AND (p_start_utc IS NULL OR o.created_at >= p_start_utc)
     AND (p_end_utc IS NULL OR o.created_at < p_end_utc)
     AND (
       v_like IS NULL
       OR o.order_number ILIKE v_like ESCAPE '\'
       OR o.gateway_order_ref ILIKE v_like ESCAPE '\'
       OR oa.full_name ILIKE v_like ESCAPE '\'
       OR oa.mobile_number ILIKE v_like ESCAPE '\'
     );

  WITH paged AS (
    SELECT o.id, o.created_at
      FROM public.orders o
      LEFT JOIN public.order_address_snapshots oa ON oa.order_id = o.id
     WHERE (v_status IS NULL OR o.order_status = v_status)
       AND (v_payment_status IS NULL OR o.payment_status = v_payment_status)
       AND (p_start_utc IS NULL OR o.created_at >= p_start_utc)
       AND (p_end_utc IS NULL OR o.created_at < p_end_utc)
       AND (
         v_like IS NULL
         OR o.order_number ILIKE v_like ESCAPE '\'
         OR o.gateway_order_ref ILIKE v_like ESCAPE '\'
         OR oa.full_name ILIKE v_like ESCAPE '\'
         OR oa.mobile_number ILIKE v_like ESCAPE '\'
       )
     ORDER BY o.created_at DESC, o.id DESC
     LIMIT v_limit
    OFFSET v_offset
  )
  SELECT COALESCE(
    pg_catalog.jsonb_agg(
      public._build_order_record_jsonb(paged.id)
      ORDER BY paged.created_at DESC, paged.id DESC
    ),
    '[]'::jsonb
  )
    INTO v_items
    FROM paged;

  RETURN pg_catalog.jsonb_build_object(
    'items', v_items,
    'total', COALESCE(v_total, 0)
  );
END;
$$;

-- ------------------------------------------------------------------------------
-- 6. RPC 5: admin_update_order_tracking_delivery
-- ------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.admin_update_order_tracking_delivery(
  p_order_id uuid,
  p_tracking_number text DEFAULT NULL,
  p_courier_name text DEFAULT NULL,
  p_delivery_otp_verified_at timestamptz DEFAULT NULL,
  p_delivery_completed boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_tracking text := NULLIF(pg_catalog.btrim(p_tracking_number), '');
  v_courier  text := NULLIF(pg_catalog.btrim(p_courier_name), '');
BEGIN
  PERFORM 1
    FROM public.orders o
   WHERE o.id = p_order_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'order_not_found';
  END IF;

  UPDATE public.orders
     SET tracking_number = COALESCE(v_tracking, tracking_number),
         courier_name = COALESCE(v_courier, courier_name),
         delivery_otp_verified_at = COALESCE(p_delivery_otp_verified_at, delivery_otp_verified_at),
         delivery_otp_status = CASE
           WHEN COALESCE(p_delivery_completed, false) THEN 'delivery_completed'
           ELSE delivery_otp_status
         END
   WHERE id = p_order_id;

  RETURN public._build_order_record_jsonb(p_order_id);
END;
$$;

-- ------------------------------------------------------------------------------
-- 7. RPC 6: admin_load_finance_dataset_ist
-- ------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.admin_load_finance_dataset_ist(
  p_start_date_ist date,
  p_end_date_ist date
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_start_utc             timestamptz;
  v_end_utc               timestamptz;
  v_days                  integer;
  v_prev_start_utc        timestamptz;
  v_prev_end_utc          timestamptz;
  v_return_qty_by_item    jsonb := '{}'::jsonb;
  v_return_refund_by_ord  jsonb := '{}'::jsonb;
  v_orders_json           jsonb;
  v_credit_notes_json     jsonb;
  v_expenses_json         jsonb;
  v_prev_summary_json     jsonb;
  v_prev_active_count     integer;
  v_prev_gross_paise      bigint;
  v_prev_discounts_paise  bigint;
  v_prev_fees_paise       bigint;
  v_prev_refunds_paise    bigint;
  v_prev_net_sales_paise  bigint;
  v_prev_net_rev_paise    bigint;
BEGIN
  IF p_start_date_ist IS NULL OR p_end_date_ist IS NULL OR p_end_date_ist < p_start_date_ist THEN
    RAISE EXCEPTION 'invalid_ist_date_range' USING ERRCODE = '22023';
  END IF;

  -- Exact Asia/Kolkata midnight boundaries converted to half-open UTC interval [start, end).
  v_start_utc := (p_start_date_ist::timestamp AT TIME ZONE 'Asia/Kolkata');
  v_end_utc := ((p_end_date_ist + 1)::timestamp AT TIME ZONE 'Asia/Kolkata');
  v_days := (p_end_date_ist - p_start_date_ist) + 1;
  v_prev_start_utc := ((p_start_date_ist - v_days)::timestamp AT TIME ZONE 'Asia/Kolkata');
  v_prev_end_utc := v_start_utc;

  -- Phase 6 forward compatibility without failing when return_items does not yet exist.
  IF pg_catalog.to_regclass('public.return_items') IS NOT NULL
     AND pg_catalog.to_regclass('public.return_requests') IS NOT NULL THEN
    EXECUTE $q$
      SELECT COALESCE(pg_catalog.jsonb_object_agg(s.order_item_id::text, s.qty), '{}'::jsonb)
        FROM (
          SELECT ri.order_item_id,
                 SUM(ri.restockable_passed_qty + ri.defect_claim_passed_qty)::integer AS qty
            FROM public.return_items ri
            JOIN public.return_requests rr ON rr.id = ri.return_id
            JOIN public.orders o ON o.id = rr.order_id
           WHERE rr.status IN ('Inspection Passed', 'Refund Pending', 'Refunded', 'Closed')
             AND o.created_at >= $1
             AND o.created_at < $2
           GROUP BY ri.order_item_id
        ) s
    $q$
    INTO v_return_qty_by_item
    USING v_start_utc, v_end_utc;
  END IF;

  IF pg_catalog.to_regclass('public.return_refunds') IS NOT NULL THEN
    EXECUTE $q$
      SELECT COALESCE(pg_catalog.jsonb_object_agg(s.order_id::text, s.amt), '{}'::jsonb)
        FROM (
          SELECT rrf.order_id,
                 SUM(rrf.total_refund_paise)::bigint AS amt
            FROM public.return_refunds rrf
            JOIN public.orders o ON o.id = rrf.order_id
           WHERE rrf.status = 'completed'
             AND o.created_at >= $1
             AND o.created_at < $2
           GROUP BY rrf.order_id
        ) s
    $q$
    INTO v_return_refund_by_ord
    USING v_start_utc, v_end_utc;
  END IF;

  SELECT COALESCE(
    pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object(
        'orderId', o.id::text,
        'orderNumber', o.order_number,
        'createdAt', public._format_iso_utc(o.created_at),
        'customerName', COALESCE(oa.full_name, 'Customer'),
        'orderStatus', o.order_status,
        'paymentStatus', o.payment_status,
        'paymentMethod', o.payment_method,
        'productSubtotalPaise', COALESCE(g.product_subtotal_paise, 0),
        'productDiscountPaise', COALESCE(g.product_discount_paise, 0),
        'couponDiscountPaise', COALESCE(g.coupon_discount_paise, 0),
        'deliveryFeePaise', COALESCE(g.delivery_fee_paise, 0),
        'packagingFeePaise', COALESCE(g.packaging_fee_paise, 0),
        'otherFeePaise', COALESCE(g.other_fee_paise, 0),
        'taxableAmountPaise', CASE WHEN g.id IS NOT NULL THEN g.taxable_amount_paise ELSE NULL END,
        'cgstPaise', CASE WHEN g.id IS NOT NULL THEN g.cgst_paise ELSE NULL END,
        'sgstPaise', CASE WHEN g.id IS NOT NULL THEN g.sgst_paise ELSE NULL END,
        'igstPaise', CASE WHEN g.id IS NOT NULL THEN g.igst_paise ELSE NULL END,
        'refundedPaise', COALESCE(rf.refunded_paise, 0) + COALESCE((v_return_refund_by_ord->>(o.id::text))::bigint, 0),
        'finalPayablePaise', COALESCE(g.final_payable_paise, 0),
        'gstSnapshotVerified', (g.id IS NOT NULL),
        'actualCourierExpensePaise', ce.courier_expense_paise,
        'items', COALESCE(it.items_json, '[]'::jsonb)
      )
      ORDER BY o.created_at ASC, o.id ASC
    ),
    '[]'::jsonb
  )
    INTO v_orders_json
    FROM public.orders o
    LEFT JOIN public.order_address_snapshots oa
      ON oa.order_id = o.id
    LEFT JOIN public.gst_tax_breakdowns g
      ON g.order_id = o.id
    LEFT JOIN (
      SELECT r.order_id,
             SUM(r.amount_paise)::bigint AS refunded_paise
        FROM public.order_refunds r
       WHERE r.status = 'completed'
       GROUP BY r.order_id
    ) rf
      ON rf.order_id = o.id
    LEFT JOIN LATERAL (
      SELECT CASE
               WHEN COUNT(*) = 0 THEN NULL::bigint
               WHEN BOOL_OR(fe.amount_paise IS NULL OR fe.recording_status <> 'Recorded') THEN NULL::bigint
               ELSE SUM(fe.amount_paise)::bigint
             END AS courier_expense_paise
        FROM public.financial_expenses fe
       WHERE fe.category = 'courier_shiprocket'
         AND fe.reference_id IN (o.id::text, o.order_number)
    ) ce
      ON true
    LEFT JOIN LATERAL (
      SELECT pg_catalog.jsonb_agg(
        pg_catalog.jsonb_build_object(
          'productId', oi.product_id,
          'name', oi.title,
          'skuPrefix', COALESCE(p.sku_prefix, oi.sku),
          'category', p.category,
          'imageUrl', img.url,
          'quantity', oi.quantity,
          'grossSalesPaise', (oi.unit_mrp_paise * oi.quantity),
          'discountsPaise', ((oi.unit_discount_paise * oi.quantity) + oi.coupon_discount_allocated_paise),
          'netSalesPaise', oi.net_line_amount_paise,
          'gstPaise', oi.total_tax_paise,
          'unitCostPaise', cs.unit_cost_paise,
          'returnQty', COALESCE((v_return_qty_by_item->>(oi.id::text))::integer, 0)
        )
        ORDER BY oi.created_at ASC, oi.id ASC
      ) AS items_json
        FROM public.order_items oi
        LEFT JOIN public.products p
          ON p.id = oi.product_id
        LEFT JOIN public.order_item_cost_snapshots cs
          ON cs.order_item_id = oi.id
        LEFT JOIN LATERAL (
          SELECT pi.url
            FROM public.product_images pi
           WHERE pi.product_id = oi.product_id
             AND pi.url IS NOT NULL
           ORDER BY pi.is_primary DESC, pi.sort_order ASC, pi.created_at ASC
           LIMIT 1
        ) img
          ON true
       WHERE oi.order_id = o.id
    ) it
      ON true
   WHERE o.created_at >= v_start_utc
     AND o.created_at < v_end_utc;

  SELECT COALESCE(
    pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object(
        'id', cn.id::text,
        'creditNoteNumber', cn.credit_note_number,
        'orderId', cn.order_id::text,
        'taxableReversalPaise', cn.taxable_reversal_paise,
        'cgstReversalPaise', cn.cgst_reversal_paise,
        'sgstReversalPaise', cn.sgst_reversal_paise,
        'igstReversalPaise', cn.igst_reversal_paise,
        'issuedAt', public._format_iso_utc(cn.issued_at)
      )
      ORDER BY cn.issued_at ASC, cn.id ASC
    ),
    '[]'::jsonb
  )
    INTO v_credit_notes_json
    FROM public.credit_notes cn
   WHERE cn.issued_at >= v_start_utc
     AND cn.issued_at < v_end_utc;

  SELECT COALESCE(
    pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object(
        'id', fe.id::text,
        'expenseDateIst', pg_catalog.to_char(fe.expense_date_ist, 'YYYY-MM-DD'),
        'category', fe.category,
        'amountPaise', fe.amount_paise,
        'source', fe.source,
        'recordingStatus', fe.recording_status,
        'referenceId', fe.reference_id,
        'explanation', fe.explanation,
        'createdByAdminId', fe.created_by_admin_id,
        'createdAt', public._format_iso_utc(fe.created_at)
      )
      ORDER BY fe.expense_date_ist DESC, fe.created_at DESC, fe.id ASC
    ),
    '[]'::jsonb
  )
    INTO v_expenses_json
    FROM public.financial_expenses fe
   WHERE fe.expense_date_ist >= p_start_date_ist
     AND fe.expense_date_ist <= p_end_date_ist;

  -- Immediately preceding equal-length IST period matching AdminFinanceService.computeAggregate
  SELECT COUNT(*) FILTER (WHERE o.order_status <> 'failed')::integer,
         COALESCE(SUM(COALESCE(g.product_subtotal_paise, 0)) FILTER (WHERE o.order_status NOT IN ('failed', 'cancelled')), 0)::bigint,
         COALESCE(SUM(COALESCE(g.product_discount_paise, 0) + COALESCE(g.coupon_discount_paise, 0)) FILTER (WHERE o.order_status NOT IN ('failed', 'cancelled')), 0)::bigint,
         COALESCE(SUM(COALESCE(g.delivery_fee_paise, 0) + COALESCE(g.packaging_fee_paise, 0) + COALESCE(g.other_fee_paise, 0)) FILTER (WHERE o.order_status NOT IN ('failed', 'cancelled')), 0)::bigint,
         COALESCE(SUM(COALESCE(rf.refunded_paise, 0)) FILTER (WHERE o.order_status NOT IN ('failed', 'cancelled')), 0)::bigint
    INTO v_prev_active_count,
         v_prev_gross_paise,
         v_prev_discounts_paise,
         v_prev_fees_paise,
         v_prev_refunds_paise
    FROM public.orders o
    LEFT JOIN public.gst_tax_breakdowns g ON g.order_id = o.id
    LEFT JOIN (
      SELECT r.order_id,
             SUM(r.amount_paise)::bigint AS refunded_paise
        FROM public.order_refunds r
       WHERE r.status = 'completed'
       GROUP BY r.order_id
    ) rf ON rf.order_id = o.id
   WHERE o.created_at >= v_prev_start_utc
     AND o.created_at < v_prev_end_utc;

  IF COALESCE(v_prev_active_count, 0) = 0 THEN
    v_prev_summary_json := pg_catalog.jsonb_build_object(
      'grossProductSalesPaise', NULL,
      'netProductSalesPaise', NULL,
      'netRevenuePaise', NULL,
      'totalOrders', NULL
    );
  ELSE
    v_prev_net_sales_paise := GREATEST(0::bigint, v_prev_gross_paise - v_prev_discounts_paise);
    v_prev_net_rev_paise := GREATEST(0::bigint, v_prev_net_sales_paise + v_prev_fees_paise - v_prev_refunds_paise);
    v_prev_summary_json := pg_catalog.jsonb_build_object(
      'grossProductSalesPaise', v_prev_gross_paise,
      'netProductSalesPaise', v_prev_net_sales_paise,
      'netRevenuePaise', v_prev_net_rev_paise,
      'totalOrders', v_prev_active_count
    );
  END IF;

  RETURN pg_catalog.jsonb_build_object(
    'orders', v_orders_json,
    'creditNotes', v_credit_notes_json,
    'expenses', v_expenses_json,
    'previousPeriodSummary', v_prev_summary_json
  );
END;
$$;

-- ------------------------------------------------------------------------------
-- 8. RPC 7: admin_load_dashboard_snapshot_ist
-- ------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.admin_load_dashboard_snapshot_ist(
  p_today_ist date,
  p_start_date_ist date,
  p_end_date_ist date
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_start_utc             timestamptz;
  v_end_utc               timestamptz;
  v_total_orders          integer := 0;
  v_pending_orders        integer := 0;
  v_confirmed_orders      integer := 0;
  v_shipped_orders        integer := 0;
  v_delivered_orders      integer := 0;
  v_cancelled_orders      integer := 0;
  v_gross_sales_paise     bigint := 0;
  v_net_revenue_paise     bigint := 0;
  v_active_products       integer := 0;
  v_low_stock_variants    integer := 0;
  v_oos_variants          integer := 0;
  v_low_stock_alerts      jsonb := '[]'::jsonb;
  v_active_preorders      integer := 0;
  v_upcoming_drops        integer := 0;
  v_live_drops            integer := 0;
  v_active_order_count    integer := 0;
  v_missing_cogs_count    integer := 0;
  v_cogs_paise            bigint := 0;
  v_cogs_complete         boolean := false;
  v_expense_count         integer := 0;
  v_incomplete_exp_count  integer := 0;
  v_shipping_paise        bigint := 0;
  v_other_exp_paise       bigint := 0;
  v_expenses_complete     boolean := false;
  v_product_cost_inr      numeric;
  v_shipping_cost_inr     numeric;
  v_other_expenses_inr    numeric;
  v_est_gross_profit_inr  numeric;
  v_coverage_note         text;
  v_trends_json           jsonb := '[]'::jsonb;
  v_best_selling_json     jsonb := '[]'::jsonb;
BEGIN
  IF p_today_ist IS NULL OR p_start_date_ist IS NULL OR p_end_date_ist IS NULL OR p_end_date_ist < p_start_date_ist THEN
    RAISE EXCEPTION 'invalid_ist_date_range' USING ERRCODE = '22023';
  END IF;

  v_start_utc := (p_start_date_ist::timestamp AT TIME ZONE 'Asia/Kolkata');
  v_end_utc := ((p_end_date_ist + 1)::timestamp AT TIME ZONE 'Asia/Kolkata');

  -- 1. Order metrics within exact IST window
  SELECT COUNT(*)::integer,
         COUNT(*) FILTER (WHERE o.order_status = 'payment_pending')::integer,
         COUNT(*) FILTER (WHERE o.order_status = 'confirmed')::integer,
         COUNT(*) FILTER (WHERE o.order_status = 'shipped')::integer,
         COUNT(*) FILTER (WHERE o.order_status = 'delivered')::integer,
         COUNT(*) FILTER (WHERE o.order_status = 'cancelled')::integer,
         COALESCE(SUM(COALESCE(g.product_subtotal_paise, 0)) FILTER (WHERE o.order_status NOT IN ('cancelled', 'failed')), 0)::bigint,
         COALESCE(SUM(GREATEST(0::bigint, COALESCE(g.final_payable_paise, 0) - COALESCE(rf.refunded_paise, 0))) FILTER (WHERE o.order_status NOT IN ('cancelled', 'failed')), 0)::bigint
    INTO v_total_orders,
         v_pending_orders,
         v_confirmed_orders,
         v_shipped_orders,
         v_delivered_orders,
         v_cancelled_orders,
         v_gross_sales_paise,
         v_net_revenue_paise
    FROM public.orders o
    LEFT JOIN public.gst_tax_breakdowns g ON g.order_id = o.id
    LEFT JOIN (
      SELECT r.order_id,
             SUM(r.amount_paise)::bigint AS refunded_paise
        FROM public.order_refunds r
       WHERE r.status = 'completed'
       GROUP BY r.order_id
    ) rf ON rf.order_id = o.id
   WHERE o.created_at >= v_start_utc
     AND o.created_at < v_end_utc;

  -- 2. Catalog & low-stock metrics (NEVER accesses cost_price_inr)
  SELECT COUNT(*)::integer
    INTO v_active_products
    FROM public.products p
   WHERE p.status = 'published';

  SELECT COUNT(*) FILTER (WHERE pv.stock_qty > 0 AND pv.stock_qty <= pv.low_stock_threshold)::integer,
         COUNT(*) FILTER (WHERE pv.stock_qty = 0)::integer
    INTO v_low_stock_variants,
         v_oos_variants
    FROM public.product_variants pv;

  SELECT COALESCE(
    pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object(
        'productId', sub.product_id,
        'productName', sub.product_name,
        'variantId', sub.variant_id,
        'sku', sub.sku,
        'size', sub.size,
        'stockQty', sub.stock_qty,
        'lowStockThreshold', sub.low_stock_threshold,
        'status', CASE WHEN sub.stock_qty <= 0 THEN 'out_of_stock' ELSE 'low_stock' END
      )
      ORDER BY sub.stock_qty ASC, sub.sku ASC, sub.variant_id ASC
    ),
    '[]'::jsonb
  )
    INTO v_low_stock_alerts
    FROM (
      SELECT pv.product_id,
             p.title AS product_name,
             pv.id AS variant_id,
             pv.sku,
             pv.size,
             pv.stock_qty,
             pv.low_stock_threshold
        FROM public.product_variants pv
        JOIN public.products p ON p.id = pv.product_id
       WHERE pv.stock_qty <= pv.low_stock_threshold
       ORDER BY pv.stock_qty ASC, pv.sku ASC, pv.id ASC
       LIMIT 50
    ) sub;

  -- 3. Campaign & Drop metrics aligned with runtime phases ('upcoming', 'live') and enabled=true
  SELECT COUNT(*)::integer
    INTO v_active_preorders
    FROM public.pre_order_campaigns pc
   WHERE pc.enabled = true;

  SELECT COUNT(*) FILTER (WHERE ds.phase = 'upcoming')::integer,
         COUNT(*) FILTER (WHERE ds.phase = 'live')::integer
    INTO v_upcoming_drops,
         v_live_drops
    FROM public.drop_schedules ds;

  -- 4. COGS & Operating Expense completeness with strict NULL preservation
  SELECT COUNT(DISTINCT o.id)::integer,
         COUNT(oi.id) FILTER (WHERE cs.unit_cost_paise IS NULL)::integer,
         COALESCE(SUM(cs.unit_cost_paise * oi.quantity) FILTER (WHERE cs.unit_cost_paise IS NOT NULL), 0)::bigint
    INTO v_active_order_count,
         v_missing_cogs_count,
         v_cogs_paise
    FROM public.orders o
    LEFT JOIN public.order_items oi ON oi.order_id = o.id
    LEFT JOIN public.order_item_cost_snapshots cs ON cs.order_item_id = oi.id
   WHERE o.created_at >= v_start_utc
     AND o.created_at < v_end_utc
     AND o.order_status NOT IN ('cancelled', 'failed');

  v_cogs_complete := (v_active_order_count > 0 AND v_missing_cogs_count = 0);

  SELECT COUNT(*)::integer,
         COUNT(*) FILTER (WHERE fe.amount_paise IS NULL OR fe.recording_status <> 'Recorded')::integer,
         COALESCE(SUM(fe.amount_paise) FILTER (WHERE fe.category = 'courier_shiprocket' AND fe.amount_paise IS NOT NULL), 0)::bigint,
         COALESCE(SUM(fe.amount_paise) FILTER (WHERE fe.category <> 'courier_shiprocket' AND fe.amount_paise IS NOT NULL), 0)::bigint
    INTO v_expense_count,
         v_incomplete_exp_count,
         v_shipping_paise,
         v_other_exp_paise
    FROM public.financial_expenses fe
   WHERE fe.expense_date_ist >= p_start_date_ist
     AND fe.expense_date_ist <= p_end_date_ist;

  v_expenses_complete := (v_expense_count > 0 AND v_incomplete_exp_count = 0);

  IF v_cogs_complete THEN
    v_product_cost_inr := ROUND((v_cogs_paise::numeric) / 100.0, 2);
  ELSE
    v_product_cost_inr := NULL;
  END IF;

  IF v_expenses_complete THEN
    v_shipping_cost_inr := ROUND((v_shipping_paise::numeric) / 100.0, 2);
    v_other_expenses_inr := ROUND((v_other_exp_paise::numeric) / 100.0, 2);
  ELSE
    v_shipping_cost_inr := NULL;
    v_other_expenses_inr := NULL;
  END IF;

  IF v_cogs_complete AND v_expenses_complete THEN
    v_est_gross_profit_inr := ROUND(
      ((v_net_revenue_paise - v_cogs_paise - v_shipping_paise - v_other_exp_paise)::numeric) / 100.0,
      2
    );
    v_coverage_note := 'Full COGS and expense reconciliation available.';
  ELSE
    v_est_gross_profit_inr := NULL;
    v_coverage_note := 'Cost/profit metrics pending complete COGS & expense reconciliation.';
  END IF;

  -- 5. Daily IST Trends
  SELECT COALESCE(
    pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object(
        'label', t.ist_day,
        'ordersCount', t.orders_count,
        'revenueInr', ROUND((t.rev_paise::numeric) / 100.0, 2)
      )
      ORDER BY t.ist_day ASC
    ),
    '[]'::jsonb
  )
    INTO v_trends_json
    FROM (
      SELECT pg_catalog.to_char(o.created_at AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD') AS ist_day,
             COUNT(*)::integer AS orders_count,
             COALESCE(SUM(GREATEST(0::bigint, COALESCE(g.final_payable_paise, 0) - COALESCE(rf.refunded_paise, 0))), 0)::bigint AS rev_paise
        FROM public.orders o
        LEFT JOIN public.gst_tax_breakdowns g ON g.order_id = o.id
        LEFT JOIN (
          SELECT r.order_id,
                 SUM(r.amount_paise)::bigint AS refunded_paise
            FROM public.order_refunds r
           WHERE r.status = 'completed'
           GROUP BY r.order_id
        ) rf ON rf.order_id = o.id
       WHERE o.created_at >= v_start_utc
         AND o.created_at < v_end_utc
         AND o.order_status NOT IN ('cancelled', 'failed')
       GROUP BY pg_catalog.to_char(o.created_at AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD')
    ) t;

  -- 6. Best-selling products within IST range
  SELECT COALESCE(
    pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object(
        'productId', b.product_id,
        'name', b.name,
        'skuPrefix', b.sku_prefix,
        'unitsSold', b.units_sold,
        'revenueInr', ROUND((b.rev_paise::numeric) / 100.0, 2)
      )
      ORDER BY b.rev_paise DESC, b.units_sold DESC, b.product_id ASC
    ),
    '[]'::jsonb
  )
    INTO v_best_selling_json
    FROM (
      SELECT oi.product_id,
             COALESCE(MAX(p.title), MAX(oi.title)) AS name,
             COALESCE(MAX(p.sku_prefix), MAX(oi.sku)) AS sku_prefix,
             SUM(oi.quantity)::integer AS units_sold,
             SUM(oi.line_total_with_tax_paise)::bigint AS rev_paise
        FROM public.orders o
        JOIN public.order_items oi ON oi.order_id = o.id
        LEFT JOIN public.products p ON p.id = oi.product_id
       WHERE o.created_at >= v_start_utc
         AND o.created_at < v_end_utc
         AND o.order_status NOT IN ('cancelled', 'failed')
       GROUP BY oi.product_id
       ORDER BY SUM(oi.line_total_with_tax_paise) DESC, SUM(oi.quantity) DESC, oi.product_id ASC
       LIMIT 10
    ) b;

  RETURN pg_catalog.jsonb_build_object(
    'orderMetrics', pg_catalog.jsonb_build_object(
      'totalOrders', v_total_orders,
      'pendingOrders', v_pending_orders,
      'confirmedOrders', v_confirmed_orders,
      'shippedOrders', v_shipped_orders,
      'deliveredOrders', v_delivered_orders,
      'cancelledOrders', v_cancelled_orders,
      'grossSalesInr', ROUND((v_gross_sales_paise::numeric) / 100.0, 2),
      'netRevenueInr', ROUND((v_net_revenue_paise::numeric) / 100.0, 2)
    ),
    'catalogMetrics', pg_catalog.jsonb_build_object(
      'activeProducts', v_active_products,
      'lowStockVariants', v_low_stock_variants,
      'outOfStockVariants', v_oos_variants,
      'lowStockAlerts', v_low_stock_alerts
    ),
    'campaignMetrics', pg_catalog.jsonb_build_object(
      'activePreOrders', v_active_preorders,
      'upcomingDrops', v_upcoming_drops,
      'liveDrops', v_live_drops
    ),
    'financialCosts', pg_catalog.jsonb_build_object(
      'cogsComplete', v_cogs_complete,
      'expensesComplete', v_expenses_complete,
      'productCostInr', v_product_cost_inr,
      'shippingCostInr', v_shipping_cost_inr,
      'otherExpensesInr', v_other_expenses_inr,
      'estimatedGrossProfitInr', v_est_gross_profit_inr,
      'costCoverageNote', v_coverage_note
    ),
    'trends', v_trends_json,
    'bestSelling', v_best_selling_json
  );
END;
$$;

-- ------------------------------------------------------------------------------
-- 9. Strict Ownership & EXECUTE Hardening (Service-Role Only on 7 Public RPCs)
-- ------------------------------------------------------------------------------

DO $$
DECLARE
  v_fn text;
  v_internal text[] := ARRAY[
    'public._escape_like_pattern(text)',
    'public._build_inventory_variant_summary_jsonb(text)'
  ];
  v_rpcs text[] := ARRAY[
    'public.admin_list_inventory_variants_summary(text, text, boolean, boolean, integer, integer)',
    'public.adjust_variant_stock_atomic(text, integer, integer, integer, text, text, text, text, text, text)',
    'public.reserve_preorder_allocation_atomic(uuid, text, text, text, text, integer, timestamptz, text)',
    'public.admin_list_orders(text, text, text, timestamptz, timestamptz, integer, integer)',
    'public.admin_update_order_tracking_delivery(uuid, text, text, timestamptz, boolean)',
    'public.admin_load_finance_dataset_ist(date, date)',
    'public.admin_load_dashboard_snapshot_ist(date, date, date)'
  ];
BEGIN
  FOREACH v_fn IN ARRAY v_internal LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', v_fn);
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
      EXECUTE format('REVOKE ALL ON FUNCTION %s FROM anon', v_fn);
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
      EXECUTE format('REVOKE ALL ON FUNCTION %s FROM authenticated', v_fn);
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
      EXECUTE format('REVOKE ALL ON FUNCTION %s FROM service_role', v_fn);
    END IF;
  END LOOP;

  FOREACH v_fn IN ARRAY v_rpcs LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'postgres') THEN
      EXECUTE format('ALTER FUNCTION %s OWNER TO postgres', v_fn);
    END IF;
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', v_fn);
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
      EXECUTE format('REVOKE ALL ON FUNCTION %s FROM anon', v_fn);
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
      EXECUTE format('REVOKE ALL ON FUNCTION %s FROM authenticated', v_fn);
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
      EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', v_fn);
    END IF;
  END LOOP;
END
$$;
