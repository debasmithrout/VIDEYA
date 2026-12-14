-- ==============================================================================
-- VIDEYA — Phase 5 (Stage 4) Verification Test Suite
-- File: supabase/tests/04_phase5_admin_operations_test.sql
--
-- Runs inside a rolled-back transaction so test fixtures leave zero state.
-- Verifies:
--   1. All 12 Stage 4 tables, FORCE RLS, TEXT admin_staff FKs, approved enum
--      CHECKs, global stock_movements idempotency index, partial unique indexes,
--      product_images Stage 2 compatibility, and exact 7 SECURITY DEFINER RPCs.
--   2. Collections, Drop Schedules ('upcoming' | 'live' | 'past'), ordered product
--      links & ON DELETE RESTRICT.
--   3. Inventory & adjust_variant_stock_atomic (TEXT 'adm-owner-01', SYSTEM NULL
--      RESTOCK, DAMAGE_WRITEOFF, negative_stock, same-variant replay,
--      cross-variant/conflicting idempotency_conflict, no double-subtraction of
--      reserved stock, append-only 42501 protection, zero cost_price_inr leak).
--   4. Pre-orders (capacity cap, automatic Sold Out, XXS..XXXL + FREE sizes,
--      8-status + 6-fulfillment CHECKs, duplicate/idempotency blocks, zero
--      mutation on product_variants.stock_qty).
--   5. Orders, Shipments, Multi-Capture Cashfree Refunds & Shiprocket Webhooks
--      (admin_list_orders OrderRecord shape, tracking/OTP delivery updates,
--      single active shipment + re-manifest after cancel, courier_webhook_events
--      dedupe, order_refunds multi-capture cf_payment_id & outbox_dedup_key).
--   6. Finance & Dashboard IST RPCs (exact 23:59:59+05:30 vs 00:00:00+05:30
--      half-open [start, end+1) UTC boundaries, NULL COGS & NULL expenses
--      preservation, previousPeriodSummary, upcoming/live/enabled counts, zero
--      cost_price_inr leakage, & Phase 6 return_items/return_refunds to_regclass
--      forward compatibility both absent and present).
--   7. FORCE RLS, anon/authenticated denials, service_role append-only vs CRUD,
--      and RPC/helper EXECUTE privileges.
-- ==============================================================================

\set ON_ERROR_STOP on

BEGIN;

-- ------------------------------------------------------------------------------
-- 1. Metadata: 12 Tables, FORCE RLS, TEXT Admin FKs, Product Images, 7 RPCs
-- ------------------------------------------------------------------------------
DO $$
DECLARE
  v_missing   text[];
  v_bad       text[];
  v_count     integer;
  v_rpc_sigs  text[] := ARRAY[
    'public.admin_list_inventory_variants_summary(text, text, boolean, boolean, integer, integer)',
    'public.adjust_variant_stock_atomic(text, integer, integer, integer, text, text, text, text, text, text)',
    'public.reserve_preorder_allocation_atomic(uuid, text, text, text, text, integer, timestamptz, text)',
    'public.admin_list_orders(text, text, text, timestamptz, timestamptz, integer, integer)',
    'public.admin_update_order_tracking_delivery(uuid, text, text, timestamptz, boolean)',
    'public.admin_load_finance_dataset_ist(date, date)',
    'public.admin_load_dashboard_snapshot_ist(date, date, date)'
  ];
  v_sig       text;
BEGIN
  -- 1a. All 12 Stage 4 tables exist with ENABLE + FORCE ROW LEVEL SECURITY
  SELECT array_agg(t)
    INTO v_missing
    FROM unnest(ARRAY[
      'collections',
      'collection_products',
      'drop_schedules',
      'drop_schedule_products',
      'pre_order_campaigns',
      'pre_order_reservations',
      'stock_movements',
      'shipments',
      'order_refunds',
      'courier_webhook_events',
      'financial_expenses',
      'credit_notes'
    ]) AS t
   WHERE NOT EXISTS (
     SELECT 1
       FROM pg_class c
       JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public'
        AND c.relname = t
        AND c.relkind = 'r'
        AND c.relrowsecurity = true
        AND c.relforcerowsecurity = true
   );

  IF v_missing IS NOT NULL THEN
    RAISE EXCEPTION 'Missing Stage 4 tables or FORCE RLS disabled: %', v_missing;
  END IF;

  -- 1b. Admin ID columns referencing Stage 1 admin_staff MUST be text
  SELECT array_agg(tbl || '.' || col || ':' || data_type)
    INTO v_bad
    FROM (
      VALUES
        ('stock_movements', 'admin_id'),
        ('order_refunds', 'initiated_by_admin_id'),
        ('financial_expenses', 'created_by_admin_id'),
        ('collection_products', 'product_id'),
        ('drop_schedule_products', 'product_id'),
        ('stock_movements', 'product_id'),
        ('stock_movements', 'variant_id')
    ) AS req(tbl, col)
    JOIN information_schema.columns c
      ON c.table_schema = 'public'
     AND c.table_name = req.tbl
     AND c.column_name = req.col
   WHERE c.data_type <> 'text';

  IF v_bad IS NOT NULL THEN
    RAISE EXCEPTION 'Stage 1/2 TEXT ID compatibility failure: %', v_bad;
  END IF;

  -- 1c. Global stock_movements idempotency index exists on (idempotency_key) only
  IF NOT EXISTS (
    SELECT 1
      FROM pg_indexes
     WHERE schemaname = 'public'
       AND tablename = 'stock_movements'
       AND indexname = 'uq_stock_movements_idempotency_key'
       AND indexdef LIKE '%(idempotency_key) WHERE (idempotency_key IS NOT NULL)%'
  ) THEN
    RAISE EXCEPTION 'Missing global partial unique index uq_stock_movements_idempotency_key';
  END IF;

  -- 1d. product_images legacy columns are nullable + uq_product_images_one_primary exists
  IF EXISTS (
    SELECT 1
      FROM information_schema.columns
     WHERE table_schema = 'public'
       AND table_name = 'product_images'
       AND column_name IN ('tone', 'silhouette', 'variant')
       AND is_nullable = 'NO'
  ) THEN
    RAISE EXCEPTION 'product_images tone/silhouette/variant must allow NULL for admin-catalog';
  END IF;

  IF NOT EXISTS (
    SELECT 1
      FROM pg_indexes
     WHERE schemaname = 'public'
       AND tablename = 'product_images'
       AND indexname = 'uq_product_images_one_primary'
  ) THEN
    RAISE EXCEPTION 'Missing uq_product_images_one_primary partial unique index';
  END IF;

  -- 1e. Verify all 7 Stage 4 RPCs exist, are SECURITY DEFINER, owned by postgres, & hardened
  FOREACH v_sig IN ARRAY v_rpc_sigs LOOP
    IF to_regprocedure(v_sig) IS NULL THEN
      RAISE EXCEPTION 'Missing Stage 4 RPC: %', v_sig;
    END IF;
  END LOOP;

  SELECT COUNT(*)
    INTO v_count
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    JOIN pg_roles r ON r.oid = p.proowner
   WHERE n.nspname = 'public'
     AND p.proname IN (
       'admin_list_inventory_variants_summary',
       'adjust_variant_stock_atomic',
       'reserve_preorder_allocation_atomic',
       'admin_list_orders',
       'admin_update_order_tracking_delivery',
       'admin_load_finance_dataset_ist',
       'admin_load_dashboard_snapshot_ist'
     )
     AND p.prosecdef = true
     AND r.rolname = 'postgres'
     AND 'search_path=pg_catalog, public' = ANY(p.proconfig);

  IF v_count <> 7 THEN
    RAISE EXCEPTION 'Expected 7 hardened SECURITY DEFINER RPCs owned by postgres; found %', v_count;
  END IF;

  RAISE NOTICE 'PASS [1/7]: Schema, FORCE RLS, TEXT admin FKs, product_images & 7 RPCs verified.';
END
$$;

-- ------------------------------------------------------------------------------
-- Fixture Setup (Rolled Back at End): Customer, Staff, Products, Variants, Images
-- ------------------------------------------------------------------------------
DO $$
DECLARE
  v_cust1  text := '99999999-0000-4000-8000-000000000001';
  v_prod1  text := 'prod-s4-coat-01';
  v_prod2  text := 'prod-s4-knit-02';
  v_var1   text := 'var-s4-coat-m';
  v_var2   text := 'var-s4-knit-s';
  v_img1   text;
  v_img2   text;
BEGIN
  INSERT INTO auth.users (id, email)
  VALUES ('aaaaaaaa-0000-4000-8000-000000000001', 's4cust@videya.test')
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.customers (
    id, auth_user_id, full_name, email, mobile, accepted_terms_at
  ) VALUES (
    v_cust1, 'aaaaaaaa-0000-4000-8000-000000000001',
    'Aarav Mehta', 's4cust@videya.test', '+919820001122', now()
  ) ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.categories (id, slug, name, sort_order, active)
  VALUES ('cat-s4-outerwear', 'outerwear', 'Outerwear', 1, true)
  ON CONFLICT (slug) DO NOTHING;

  INSERT INTO public.categories (id, slug, name, sort_order, active)
  VALUES ('cat-s4-knitwear', 'knitwear', 'Knitwear', 2, true)
  ON CONFLICT (slug) DO NOTHING;

  -- Prod 1 WITH known cost_price_inr (for verified COGS + confidentiality test)
  INSERT INTO public.products (
    id, slug, sku_prefix, title, subtitle, fabric_spec, category,
    collection_tags, price_inr, compare_at_price_inr, cost_price_inr, status
  ) VALUES (
    v_prod1, 'atelier-coat-s4', 'VDY-S4-CT', 'Atelier Overcoat',
    'Wool Coat', 'Merino Wool', 'outerwear',
    ARRAY['aw26'], 10000, NULL, 4200, 'published'
  );

  -- Prod 2 WITHOUT cost_price_inr (NULL -> strictly NULL COGS, never 0)
  INSERT INTO public.products (
    id, slug, sku_prefix, title, subtitle, fabric_spec, category,
    collection_tags, price_inr, compare_at_price_inr, cost_price_inr, status
  ) VALUES (
    v_prod2, 'cashmere-knit-s4', 'VDY-S4-KN', 'Cashmere Crewneck',
    'Fine Knit', 'Cashmere', 'knitwear',
    ARRAY['aw26'], 6000, NULL, NULL, 'published'
  );

  INSERT INTO public.product_variants (
    id, product_id, sku, size, color_name, color_hex, stock_qty, low_stock_threshold, active
  ) VALUES
    (v_var1, v_prod1, 'VDY-S4-CT-M', 'M', 'Obsidian', '#111111', 10, 3, true),
    (v_var2, v_prod2, 'VDY-S4-KN-S', 'S', 'Ivory', '#F5F5DC', 2, 5, true);

  -- Admin-catalog style image insertion WITHOUT tone, silhouette, or variant!
  INSERT INTO public.product_images (
    id, product_id, public_id, url, alt, is_primary, sort_order, variant_type
  ) VALUES (
    gen_random_uuid()::text, v_prod1, 'videya/s4/front',
    'https://res.cloudinary.com/videya/image/upload/s4-front.jpg',
    'Atelier Overcoat Front', true, 0, 'front'
  ) RETURNING id INTO v_img1;

  INSERT INTO public.product_images (
    id, product_id, public_id, url, alt, is_primary, sort_order, variant_type
  ) VALUES (
    gen_random_uuid()::text, v_prod1, 'videya/s4/back',
    'https://res.cloudinary.com/videya/image/upload/s4-back.jpg',
    'Atelier Overcoat Back', false, 1, 'back'
  ) RETURNING id INTO v_img2;

  -- Duplicate is_primary = true on same product MUST fail with 23505
  BEGIN
    INSERT INTO public.product_images (
      id, product_id, public_id, url, alt, is_primary, sort_order, variant_type
    ) VALUES (
      gen_random_uuid()::text, v_prod1, 'videya/s4/dup',
      'https://res.cloudinary.com/videya/image/upload/s4-dup.jpg',
      'Dup', true, 2, 'gallery'
    );
    RAISE EXCEPTION 'Duplicate primary product image unexpectedly succeeded';
  EXCEPTION WHEN SQLSTATE '23505' THEN
    NULL;
  END;

  -- Safe primary replacement sequence (matching SupabaseAdminCatalogRepository.setPrimaryImage)
  UPDATE public.product_images SET is_primary = false WHERE product_id = v_prod1 AND is_primary = true;
  UPDATE public.product_images SET is_primary = true WHERE id = v_img2 AND product_id = v_prod1;
  IF NOT EXISTS (SELECT 1 FROM public.product_images WHERE id = v_img2 AND is_primary = true) THEN
    RAISE EXCEPTION 'Primary image replacement failed';
  END IF;

  PERFORM set_config('test.s4_cust1', v_cust1, true);
  PERFORM set_config('test.s4_prod1', v_prod1, true);
  PERFORM set_config('test.s4_prod2', v_prod2, true);
  PERFORM set_config('test.s4_var1', v_var1, true);
  PERFORM set_config('test.s4_var2', v_var2, true);
END
$$;

-- ------------------------------------------------------------------------------
-- 2. Collections, Drop Schedules & Product Link Restrictions
-- ------------------------------------------------------------------------------
DO $$
DECLARE
  v_col_id  uuid;
  v_drop_id uuid;
BEGIN
  INSERT INTO public.collections (
    slug, title, description, cover_image_url, sort_order, published, launch_date_ist
  ) VALUES (
    'winter-26', 'Winter Editorial', 'Heavy wool', 'https://cdn.videya.in/w26.jpg',
    1, true, '2026-12-01T00:00:00+05:30'::timestamptz
  ) RETURNING id INTO v_col_id;

  INSERT INTO public.collection_products (collection_id, product_id, position)
  VALUES
    (v_col_id, current_setting('test.s4_prod2'), 0),
    (v_col_id, current_setting('test.s4_prod1'), 1);

  -- Drop schedule valid runtime phases: upcoming | live | past
  INSERT INTO public.drop_schedules (
    code, title, phase, launch_date_ist, end_date_ist, published
  ) VALUES (
    'DRP-W26', 'Winter Drop 01', 'upcoming',
    '2026-12-20T10:00:00+05:30'::timestamptz,
    '2026-12-31T23:59:59+05:30'::timestamptz,
    false
  ) RETURNING id INTO v_drop_id;

  UPDATE public.drop_schedules SET phase = 'live', published = true WHERE id = v_drop_id;
  INSERT INTO public.drop_schedule_products (drop_schedule_id, product_id, position)
  VALUES (v_drop_id, current_setting('test.s4_prod1'), 0);

  INSERT INTO public.drop_schedules (
    code, title, phase, launch_date_ist, end_date_ist, published
  ) VALUES (
    'DRP-W25', 'Archive Drop', 'past',
    '2025-12-01T10:00:00+05:30'::timestamptz,
    '2025-12-10T23:59:59+05:30'::timestamptz,
    false
  );

  -- Stale uppercase handoff phase MUST fail 23514
  BEGIN
    UPDATE public.drop_schedules SET phase = 'LIVE' WHERE id = v_drop_id;
    RAISE EXCEPTION 'Uppercase drop phase LIVE unexpectedly accepted';
  EXCEPTION WHEN SQLSTATE '23514' THEN
    NULL;
  END;

  -- Deleting a product linked to collection_products or drop_schedule_products fails 23503
  BEGIN
    DELETE FROM public.products WHERE id = current_setting('test.s4_prod1');
    RAISE EXCEPTION 'Deleting referenced product unexpectedly succeeded';
  EXCEPTION WHEN SQLSTATE '23503' THEN
    NULL;
  END;

  RAISE NOTICE 'PASS [2/7]: Collections, drop_schedules phases & ON DELETE RESTRICT verified.';
END
$$;

-- ------------------------------------------------------------------------------
-- 3. Inventory RPCs, Stock Movements (Admin & SYSTEM RESTOCK), No Double-Sub
-- ------------------------------------------------------------------------------
DO $$
DECLARE
  v_ord_res   jsonb;
  v_ord_id    uuid;
  v_inv_res   jsonb;
  v_item      jsonb;
  v_adj1      jsonb;
  v_adj2      jsonb;
  v_adj_sys   jsonb;
  v_adj_dmg   jsonb;
  v_mv_id     uuid;
BEGIN
  -- Create an active pending online order reserving 2 units of var1 (stock_qty 10 -> 8)
  v_ord_res := public.create_order_with_reservations(jsonb_build_object(
    'orderNumber', 'VDY-S4-ORD-01',
    'gatewayOrderRef', 'gw-s4-ord-01',
    'customerId', current_setting('test.s4_cust1'),
    'orderStatus', 'payment_pending',
    'paymentStatus', 'pending',
    'paymentMethod', 'cashfree_online',
    'estimatedDeliveryText', '3-5 business days',
    'expiresAt', (now() + interval '1 hour')::text,
    'couponId', NULL,
    'shippingAddress', jsonb_build_object(
      'id', 'addr-s4-1', 'fullName', 'Aarav Mehta', 'mobileNumber', '9820001122',
      'houseFlatNumber', '12', 'streetArea', 'Colaba', 'city', 'Mumbai',
      'state', 'Maharashtra', 'pinCode', '400001', 'country', 'India',
      'addressType', 'Home', 'isDefault', true
    ),
    'billing', jsonb_build_object(
      'currency', 'INR', 'productSubtotalPaise', 2000000, 'productDiscountPaise', 0,
      'couponCode', NULL, 'couponDiscountPaise', 0, 'deliveryFeePaise', 0,
      'packagingFeePaise', 0, 'otherFeePaise', 0, 'taxableAmountPaise', 1785714,
      'cgstPaise', 107143, 'sgstPaise', 107143, 'igstPaise', 0,
      'roundingAdjustmentInr', 0, 'taxInclusive', true, 'taxMode', 'intra_state_cgst_sgst',
      'sellerState', 'Maharashtra', 'sellerGstin', '27AAACV1234F1Z5',
      'supplyState', 'Maharashtra', 'finalPayablePaise', 2000000, 'finalPayableInr', 20000
    ),
    'items', jsonb_build_array(jsonb_build_object(
      'productId', current_setting('test.s4_prod1'),
      'variantId', current_setting('test.s4_var1'),
      'quantity', 2,
      'snapshot', jsonb_build_object(
        'slug', 'atelier-coat-s4', 'title', 'Atelier Overcoat', 'subtitle', 'Wool Coat',
        'sku', 'VDY-S4-CT-M', 'hsnCode', '62019300', 'size', 'M', 'colorName', 'Obsidian',
        'quantity', 2, 'unitMrpPaise', 1000000, 'unitSellingPaise', 1000000,
        'unitDiscountPaise', 0, 'couponDiscountAllocatedPaise', 0, 'netLineAmountPaise', 2000000,
        'gstRatePercent', 12, 'taxableAmountPaise', 1785714,
        'cgstPaise', 107143, 'sgstPaise', 107143, 'igstPaise', 0,
        'totalTaxPaise', 214286, 'lineTotalWithTaxPaise', 2000000, 'publicId', 'videya/s4/front'
      )
    )),
    'timeline', jsonb_build_array(jsonb_build_object(
      'key', 'order_placed', 'label', 'Order Placed', 'status', 'completed',
      'timestamp', now()::text, 'description', 'Pending payment'
    ))
  ));
  v_ord_id := (v_ord_res->>'id')::uuid;
  PERFORM set_config('test.s4_ord1', v_ord_id::text, true);

  -- admin_list_inventory_variants_summary reports reserved_qty=2 AND available_qty=stock_qty=8 (NOT 6!)
  v_inv_res := public.admin_list_inventory_variants_summary(
    NULL, current_setting('test.s4_prod1'), false, false, 1, 25
  );
  IF (v_inv_res->>'total')::integer <> 1 THEN
    RAISE EXCEPTION 'Expected 1 variant for prod1, got %', v_inv_res;
  END IF;
  v_item := v_inv_res->'items'->0;
  IF (v_item->>'stock_qty')::integer <> 8
     OR (v_item->>'reserved_qty')::integer <> 2
     OR (v_item->>'available_qty')::integer <> 8 THEN
    RAISE EXCEPTION 'Inventory summary double-subtracted reserved stock: %', v_item;
  END IF;
  IF (v_item ? 'cost_price_inr') OR (v_item ? 'costPriceInr') THEN
    RAISE EXCEPTION 'PRIVACY VIOLATION: cost_price_inr leaked in admin_list_inventory_variants_summary';
  END IF;

  -- Low-stock filter matches var2 (stock_qty 2 <= threshold 5)
  v_inv_res := public.admin_list_inventory_variants_summary(NULL, NULL, true, false, 1, 25);
  IF (v_inv_res->>'total')::integer <> 1 OR (v_inv_res->'items'->0->>'variant_id') <> current_setting('test.s4_var2') THEN
    RAISE EXCEPTION 'Low stock filter mismatch: %', v_inv_res;
  END IF;

  -- Admin adjustment using Stage 1 TEXT ID 'adm-owner-01'
  v_adj1 := public.adjust_variant_stock_atomic(
    current_setting('test.s4_var1'),
    NULL,
    4,
    2,
    'Physical count addition',
    'ADMIN_ADJUSTMENT',
    's4-inv-key-01',
    'adm-owner-01',
    'Owner',
    'OWNER'
  );
  IF (v_adj1->'variant'->>'stock_qty')::integer <> 12
     OR (v_adj1->'movement'->>'before_qty')::integer <> 8
     OR (v_adj1->'movement'->>'after_qty')::integer <> 12
     OR (v_adj1->'movement'->>'admin_id') <> 'adm-owner-01'
     OR (v_adj1->>'replayed')::boolean <> false THEN
    RAISE EXCEPTION 'Unexpected admin adjustment result: %', v_adj1;
  END IF;
  IF (v_adj1->'variant' ? 'cost_price_inr') THEN
    RAISE EXCEPTION 'PRIVACY VIOLATION: cost_price_inr leaked in adjust_variant_stock_atomic';
  END IF;

  -- Idempotent replay on same variant & params returns replayed=true without mutating stock_qty
  v_adj2 := public.adjust_variant_stock_atomic(
    current_setting('test.s4_var1'),
    NULL,
    4,
    2,
    'Physical count addition',
    'ADMIN_ADJUSTMENT',
    's4-inv-key-01',
    'adm-owner-01',
    'Owner',
    'OWNER'
  );
  IF (v_adj2->>'replayed')::boolean <> true
     OR (v_adj2->'variant'->>'stock_qty')::integer <> 12
     OR (v_adj2->'movement'->>'id') <> (v_adj1->'movement'->>'id') THEN
    RAISE EXCEPTION 'Expected idempotent replay, got: %', v_adj2;
  END IF;

  -- Same idempotency_key on DIFFERENT variant must fail idempotency_conflict
  BEGIN
    PERFORM public.adjust_variant_stock_atomic(
      current_setting('test.s4_var2'),
      NULL,
      1,
      NULL,
      'Physical count addition',
      'ADMIN_ADJUSTMENT',
      's4-inv-key-01',
      'adm-owner-01',
      'Owner',
      'OWNER'
    );
    RAISE EXCEPTION 'Cross-variant idempotency key reuse unexpectedly succeeded';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM NOT ILIKE '%idempotency_conflict%' AND SQLSTATE <> '23505' THEN
      RAISE;
    END IF;
  END;

  -- SYSTEM return RESTOCK with NULL admin_id and admin_role = 'SYSTEM'
  v_adj_sys := public.adjust_variant_stock_atomic(
    current_setting('test.s4_var1'),
    NULL,
    2,
    NULL,
    'Return restock (RET-S4-01)',
    'RESTOCK',
    'return-restock:ret-s4-01:item-s4-01',
    NULL,
    'VIDEYA Return Worker',
    'SYSTEM'
  );
  IF (v_adj_sys->'variant'->>'stock_qty')::integer <> 14
     OR (v_adj_sys->'movement'->>'admin_id') IS NOT NULL
     OR (v_adj_sys->'movement'->>'admin_role') <> 'SYSTEM'
     OR (v_adj_sys->'movement'->>'reference_type') <> 'return'
     OR (v_adj_sys->'movement'->>'reference_id') <> 'ret-s4-01' THEN
    RAISE EXCEPTION 'SYSTEM RESTOCK failed: %', v_adj_sys;
  END IF;

  -- DAMAGE_WRITEOFF movement_type supported
  v_adj_dmg := public.adjust_variant_stock_atomic(
    current_setting('test.s4_var1'),
    NULL,
    -1,
    NULL,
    'Damaged garment write-off',
    'DAMAGE_WRITEOFF',
    NULL,
    'adm-owner-01',
    'Owner',
    'OWNER'
  );
  IF (v_adj_dmg->'variant'->>'stock_qty')::integer <> 13 THEN
    RAISE EXCEPTION 'DAMAGE_WRITEOFF failed: %', v_adj_dmg;
  END IF;

  -- Negative stock rejection
  BEGIN
    PERFORM public.adjust_variant_stock_atomic(
      current_setting('test.s4_var2'),
      NULL,
      -99,
      NULL,
      'Impossible decrement',
      'ADMIN_ADJUSTMENT',
      NULL,
      'adm-owner-01',
      'Owner',
      'OWNER'
    );
    RAISE EXCEPTION 'Negative stock adjustment unexpectedly succeeded';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM NOT ILIKE '%negative_stock%' THEN
      RAISE;
    END IF;
  END;

  -- Empty reason rejected
  BEGIN
    PERFORM public.adjust_variant_stock_atomic(
      current_setting('test.s4_var2'), NULL, 1, NULL, '   ', 'ADMIN_ADJUSTMENT',
      NULL, 'adm-owner-01', 'Owner', 'OWNER'
    );
    RAISE EXCEPTION 'Empty reason unexpectedly succeeded';
  EXCEPTION WHEN SQLSTATE '22023' THEN
    NULL;
  END;

  -- Append-only stock_movements blocks UPDATE and DELETE with 42501
  v_mv_id := (v_adj1->'movement'->>'id')::uuid;
  BEGIN
    UPDATE public.stock_movements SET delta_qty = 999 WHERE id = v_mv_id;
    RAISE EXCEPTION 'UPDATE on stock_movements unexpectedly succeeded';
  EXCEPTION WHEN SQLSTATE '42501' THEN
    NULL;
  END;
  BEGIN
    DELETE FROM public.stock_movements WHERE id = v_mv_id;
    RAISE EXCEPTION 'DELETE on stock_movements unexpectedly succeeded';
  EXCEPTION WHEN SQLSTATE '42501' THEN
    NULL;
  END;

  RAISE NOTICE 'PASS [3/7]: Inventory summary, TEXT/SYSTEM adjust_variant_stock_atomic & append-only ledger verified.';
END
$$;

-- ------------------------------------------------------------------------------
-- 4. Pre-Orders: Capacity, Sold Out, All 9 Sizes & 8/6 Enums, No Stock Mutation
-- ------------------------------------------------------------------------------
DO $$
DECLARE
  v_po_id      uuid;
  v_po_draft   uuid;
  v_res1       jsonb;
  v_res2       jsonb;
  v_var1_qty   integer;
  v_st         text;
  v_sz         text;
  v_fst        text;
BEGIN
  SELECT stock_qty INTO v_var1_qty FROM public.product_variants WHERE id = current_setting('test.s4_var1');

  INSERT INTO public.pre_order_campaigns (
    product_id, product_name, sku_prefix, pre_order_price_inr,
    open_date_ist, close_date_ist, estimated_dispatch_date_ist,
    max_quantity_limit, enabled, status
  ) VALUES (
    current_setting('test.s4_prod1'), 'Atelier Overcoat Batch 2', 'VDY-S4-CT-B2', 11000,
    now() - interval '1 day', now() + interval '5 days', now() + interval '15 days',
    5, true, 'Open'
  ) RETURNING id INTO v_po_id;

  -- Reserve XXS (valid per backend SizeEnum)
  v_res1 := public.reserve_preorder_allocation_atomic(
    v_po_id, 'VDY-PO-001', 'Diya Sen', 'diya@example.com', 'XXS', 2, now(), 'po-ik-1'
  );
  IF (v_res1->'campaign'->>'reserved_qty')::integer <> 2
     OR (v_res1->'campaign'->>'status') <> 'Open' THEN
    RAISE EXCEPTION 'Unexpected first pre-order reservation: %', v_res1;
  END IF;

  -- Reserve remaining 3 units with XXXL -> triggers automatic 'Sold Out'
  v_res2 := public.reserve_preorder_allocation_atomic(
    v_po_id, 'VDY-PO-002', 'Kabir Rao', 'kabir@example.com', 'XXXL', 3, now(), 'po-ik-2'
  );
  IF (v_res2->'campaign'->>'reserved_qty')::integer <> 5
     OR (v_res2->'campaign'->>'pending_qty')::integer <> 5
     OR (v_res2->'campaign'->>'status') <> 'Sold Out' THEN
    RAISE EXCEPTION 'Expected Sold Out at capacity exhaustion: %', v_res2;
  END IF;

  -- Regular product_variants.stock_qty must remain completely unchanged
  IF (SELECT stock_qty FROM public.product_variants WHERE id = current_setting('test.s4_var1')) <> v_var1_qty THEN
    RAISE EXCEPTION 'Pre-order unexpectedly mutated product_variants.stock_qty';
  END IF;

  -- Duplicate order_number on exhausted campaign raises duplicate_preorder_reservation
  BEGIN
    PERFORM public.reserve_preorder_allocation_atomic(
      v_po_id, 'VDY-PO-001', 'Diya Sen', 'diya@example.com', 'M', 1, now(), 'po-ik-3'
    );
    RAISE EXCEPTION 'Duplicate pre-order order_number unexpectedly succeeded';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM NOT ILIKE '%duplicate_preorder_reservation%' AND SQLSTATE <> '23505' THEN
      RAISE;
    END IF;
  END;

  -- Open another campaign & verify capacity overflow + Draft block
  INSERT INTO public.pre_order_campaigns (
    product_id, product_name, sku_prefix, pre_order_price_inr,
    open_date_ist, close_date_ist, estimated_dispatch_date_ist,
    max_quantity_limit, enabled, status
  ) VALUES (
    NULL, 'Draft Item', 'DRFT-01', 5000,
    now(), now() + interval '3 days', now() + interval '10 days',
    3, true, 'Open'
  ) RETURNING id INTO v_po_draft;

  BEGIN
    PERFORM public.reserve_preorder_allocation_atomic(
      v_po_draft, 'VDY-PO-BIG', 'Test', 'test@example.com', 'FREE', 4, now(), NULL
    );
    RAISE EXCEPTION 'Capacity overflow unexpectedly succeeded';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM NOT ILIKE '%preorder_capacity_exceeded%' THEN
      RAISE;
    END IF;
  END;

  -- Verify all 8 campaign statuses + 9 sizes + 6 fulfillment statuses accepted cleanly
  FOREACH v_st IN ARRAY ARRAY['Draft','Scheduled','Open','Sold Out','Closed','Fulfillment','Completed','Cancelled'] LOOP
    UPDATE public.pre_order_campaigns SET status = v_st WHERE id = v_po_draft;
  END LOOP;
  BEGIN
    PERFORM public.reserve_preorder_allocation_atomic(
      v_po_draft, 'VDY-PO-CLS', 'Test', 'test@example.com', 'M', 1, now(), NULL
    );
    RAISE EXCEPTION 'Cancelled pre-order unexpectedly allowed reservation';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM NOT ILIKE '%preorder_not_open%' THEN
      RAISE;
    END IF;
  END;

  FOREACH v_fst IN ARRAY ARRAY['reserved','in_production','ready','dispatched','delivered','cancelled'] LOOP
    UPDATE public.pre_order_reservations SET fulfillment_status = v_fst WHERE id = (v_res1->'reservation'->>'id')::uuid;
  END LOOP;
  FOREACH v_sz IN ARRAY ARRAY['XXS','XS','S','M','L','XL','XXL','XXXL','FREE'] LOOP
    UPDATE public.pre_order_reservations SET size = v_sz WHERE id = (v_res1->'reservation'->>'id')::uuid;
  END LOOP;

  RAISE NOTICE 'PASS [4/7]: Pre-orders capacity, Sold Out, enums & stock isolation verified.';
END
$$;

-- ------------------------------------------------------------------------------
-- 5. Orders RPCs, Shipments, Multi-Capture Cashfree Refunds & Courier Webhooks
-- ------------------------------------------------------------------------------
DO $$
DECLARE
  v_ord_id    uuid := current_setting('test.s4_ord1')::uuid;
  v_list      jsonb;
  v_updated   jsonb;
  v_shp1_id   uuid;
  v_shp2_id   uuid;
  v_rf1_id    uuid;
BEGIN
  -- 5a. admin_list_orders returns full OrderRecord shape via _build_order_record_jsonb
  v_list := public.admin_list_orders('payment_pending', 'pending', 'Aarav', NULL, NULL, 1, 25);
  IF (v_list->>'total')::integer <> 1
     OR (v_list->'items'->0->'shippingAddress'->>'fullName') <> 'Aarav Mehta'
     OR (v_list->'items'->0->'billing'->>'finalPayableInr')::integer <> 20000
     OR jsonb_array_length(v_list->'items'->0->'items') <> 1 THEN
    RAISE EXCEPTION 'admin_list_orders payload mismatch: %', v_list;
  END IF;

  -- 5b. admin_update_order_tracking_delivery preserves tracking on delivery completion
  v_updated := public.admin_update_order_tracking_delivery(v_ord_id, 'TRK-S4-01', 'Delhivery', NULL, false);
  IF (v_updated->>'trackingNumber') <> 'TRK-S4-01'
     OR (v_updated->>'courierName') <> 'Delhivery'
     OR (v_updated->>'deliveryOtpStatus') <> 'unavailable' THEN
    RAISE EXCEPTION 'Tracking update mismatch: %', v_updated;
  END IF;

  v_updated := public.admin_update_order_tracking_delivery(v_ord_id, NULL, NULL, '2026-12-10T10:00:00Z'::timestamptz, true);
  IF (v_updated->>'trackingNumber') <> 'TRK-S4-01'
     OR (v_updated->>'deliveryOtpStatus') <> 'delivery_completed' THEN
    RAISE EXCEPTION 'Delivery completion unexpectedly wiped tracking or failed status: %', v_updated;
  END IF;

  -- Missing order_id raises order_not_found
  BEGIN
    PERFORM public.admin_update_order_tracking_delivery(gen_random_uuid(), 'TRK-X', 'BlueDart', NULL, false);
    RAISE EXCEPTION 'Missing order_id unexpectedly succeeded';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM NOT ILIKE '%order_not_found%' THEN
      RAISE;
    END IF;
  END;

  -- 5c. Shipments: one active non-cancelled per order; re-manifest permitted after cancel
  INSERT INTO public.shipments (
    order_id, order_number, provider, provider_shipment_id, courier_name,
    awb_code, tracking_number, tracking_url, dispatch_status, delivery_status
  ) VALUES (
    v_ord_id, 'VDY-S4-ORD-01', 'shiprocket', 'SR-01', 'Delhivery',
    'AWB-S4-01', 'AWB-S4-01', 'https://shiprocket.co/AWB-S4-01', 'manifested', 'not_shipped'
  ) RETURNING id INTO v_shp1_id;

  BEGIN
    INSERT INTO public.shipments (
      order_id, order_number, provider, provider_shipment_id, courier_name,
      awb_code, tracking_number, tracking_url, dispatch_status, delivery_status
    ) VALUES (
      v_ord_id, 'VDY-S4-ORD-01', 'shiprocket', 'SR-02', 'BlueDart',
      'AWB-S4-02', 'AWB-S4-02', 'https://shiprocket.co/AWB-S4-02', 'manifested', 'not_shipped'
    );
    RAISE EXCEPTION 'Duplicate active shipment unexpectedly allowed';
  EXCEPTION WHEN SQLSTATE '23505' THEN
    NULL;
  END;

  UPDATE public.shipments SET dispatch_status = 'cancelled' WHERE id = v_shp1_id;

  INSERT INTO public.shipments (
    order_id, order_number, provider, provider_shipment_id, courier_name,
    awb_code, tracking_number, tracking_url, dispatch_status, delivery_status
  ) VALUES (
    v_ord_id, 'VDY-S4-ORD-01', 'shiprocket', 'SR-03', 'BlueDart',
    'AWB-S4-03', 'AWB-S4-03', 'https://shiprocket.co/AWB-S4-03', 'dispatched', 'in_transit'
  ) RETURNING id INTO v_shp2_id;

  -- 5d. Courier webhook deduplication separate from Cashfree webhook_events
  INSERT INTO public.courier_webhook_events (
    provider, event_key, awb_code, event_type, payload_hash
  ) VALUES (
    'shiprocket', 'AWB-S4-03:in_transit:t1', 'AWB-S4-03', 'in_transit', 'hash-sr-1'
  );
  BEGIN
    INSERT INTO public.courier_webhook_events (
      provider, event_key, awb_code, event_type, payload_hash
    ) VALUES (
      'shiprocket', 'AWB-S4-03:in_transit:t1', 'AWB-S4-03', 'in_transit', 'hash-sr-1'
    );
    RAISE EXCEPTION 'Duplicate courier webhook event unexpectedly succeeded';
  EXCEPTION WHEN SQLSTATE '23505' THEN
    NULL;
  END;

  -- 5e. Order refunds: multi-capture distinct cf_payment_id & duplicate blocks
  INSERT INTO public.order_refunds (
    order_id, order_number, gateway_order_ref, refund_id, cf_refund_id,
    cf_payment_id, outbox_dedup_key, amount_paise, status, reason, initiated_by_admin_id
  ) VALUES (
    v_ord_id, 'VDY-S4-ORD-01', 'gw-s4-ord-01', 'RFND-S4-1', 'cf_rf_1',
    'cf_pay_cap_1', 'ob-rf-1', 1000000, 'completed', 'Partial capture 1', 'adm-owner-01'
  ) RETURNING id INTO v_rf1_id;

  INSERT INTO public.order_refunds (
    order_id, order_number, gateway_order_ref, refund_id, cf_refund_id,
    cf_payment_id, outbox_dedup_key, amount_paise, status, reason, initiated_by_admin_id
  ) VALUES (
    v_ord_id, 'VDY-S4-ORD-01', 'gw-s4-ord-01', 'RFND-S4-2', 'cf_rf_2',
    'cf_pay_cap_2', 'ob-rf-2', 1000000, 'pending', 'Partial capture 2', 'adm-owner-01'
  );

  -- Same active cf_payment_id blocked (23505)
  BEGIN
    INSERT INTO public.order_refunds (
      order_id, order_number, gateway_order_ref, refund_id, cf_refund_id,
      cf_payment_id, outbox_dedup_key, amount_paise, status, reason, initiated_by_admin_id
    ) VALUES (
      v_ord_id, 'VDY-S4-ORD-01', 'gw-s4-ord-01', 'RFND-S4-DUP1', 'cf_rf_dup',
      'cf_pay_cap_1', 'ob-rf-dup1', 50000, 'pending', 'Dup cap 1', 'adm-owner-01'
    );
    RAISE EXCEPTION 'Duplicate active cf_payment_id refund unexpectedly succeeded';
  EXCEPTION WHEN SQLSTATE '23505' THEN
    NULL;
  END;

  -- Duplicate outbox_dedup_key blocked (23505)
  BEGIN
    INSERT INTO public.order_refunds (
      order_id, order_number, gateway_order_ref, refund_id, cf_refund_id,
      cf_payment_id, outbox_dedup_key, amount_paise, status, reason, initiated_by_admin_id
    ) VALUES (
      v_ord_id, 'VDY-S4-ORD-01', 'gw-s4-ord-01', 'RFND-S4-DUP2', 'cf_rf_dup2',
      'cf_pay_cap_3', 'ob-rf-1', 50000, 'pending', 'Dup ob', 'adm-owner-01'
    );
    RAISE EXCEPTION 'Duplicate outbox_dedup_key unexpectedly succeeded';
  EXCEPTION WHEN SQLSTATE '23505' THEN
    NULL;
  END;

  -- Failed refund does NOT block subsequent retry for same unlinked order
  DELETE FROM public.order_refunds WHERE id = v_rf1_id; -- not append-only table; clear test rows for unlinked check
  DELETE FROM public.order_refunds WHERE order_id = v_ord_id;

  INSERT INTO public.order_refunds (
    order_id, order_number, gateway_order_ref, refund_id, cf_refund_id,
    cf_payment_id, outbox_dedup_key, amount_paise, status, reason, initiated_by_admin_id
  ) VALUES (
    v_ord_id, 'VDY-S4-ORD-01', 'gw-s4-ord-01', 'RFND-S4-FAIL', NULL,
    NULL, NULL, 2000000, 'failed', 'Failed attempt', 'adm-owner-01'
  );

  INSERT INTO public.order_refunds (
    order_id, order_number, gateway_order_ref, refund_id, cf_refund_id,
    cf_payment_id, outbox_dedup_key, amount_paise, status, reason, initiated_by_admin_id
  ) VALUES (
    v_ord_id, 'VDY-S4-ORD-01', 'gw-s4-ord-01', 'RFND-S4-UNL1', NULL,
    NULL, NULL, 2000000, 'completed', 'Retry unlinked succeeds', 'adm-owner-01'
  );

  BEGIN
    INSERT INTO public.order_refunds (
      order_id, order_number, gateway_order_ref, refund_id, cf_refund_id,
      cf_payment_id, outbox_dedup_key, amount_paise, status, reason, initiated_by_admin_id
    ) VALUES (
      v_ord_id, 'VDY-S4-ORD-01', 'gw-s4-ord-01', 'RFND-S4-UNL2', NULL,
      NULL, NULL, 10000, 'pending', 'Dup unlinked fails', 'adm-owner-01'
    );
    RAISE EXCEPTION 'Duplicate active unlinked order refund unexpectedly succeeded';
  EXCEPTION WHEN SQLSTATE '23505' THEN
    NULL;
  END;

  RAISE NOTICE 'PASS [5/7]: Admin orders RPCs, partial shipment uniqueness, courier dedupe & multi-capture refunds verified.';
END
$$;

-- ------------------------------------------------------------------------------
-- 6. Finance & Dashboard IST RPCs, NULL COGS/Expenses & Phase 6 Compatibility
-- ------------------------------------------------------------------------------
DO $$
DECLARE
  v_ord_dec4   uuid;
  v_ord_dec5   uuid;
  v_ord_dec6   uuid;
  v_ord_dec5_i uuid;
  v_fin_dec5   jsonb;
  v_fin_dec6   jsonb;
  v_fin_empty  jsonb;
  v_dash_dec5  jsonb;
  v_dash_dec6  jsonb;
  v_fin_p6     jsonb;
  v_ret_id     uuid := gen_random_uuid();
BEGIN
  -- Helper orders across exact IST midnight boundaries using create_order_with_reservations
  v_ord_dec4 := (public.create_order_with_reservations(jsonb_build_object(
    'orderNumber', 'VDY-IST-DEC4', 'gatewayOrderRef', 'gw-ist-dec4',
    'customerId', current_setting('test.s4_cust1'),
    'orderStatus', 'confirmed', 'paymentStatus', 'paid', 'paymentMethod', 'cashfree_online',
    'estimatedDeliveryText', '3-5 days', 'expiresAt', (now() + interval '1 day')::text,
    'couponId', NULL,
    'shippingAddress', jsonb_build_object(
      'id', 'a1', 'fullName', 'Buyer Dec4', 'mobileNumber', '9820001122',
      'houseFlatNumber', '1', 'streetArea', 'Fort', 'city', 'Mumbai',
      'state', 'Maharashtra', 'pinCode', '400001', 'country', 'India',
      'addressType', 'Home', 'isDefault', true
    ),
    'billing', jsonb_build_object(
      'currency', 'INR', 'productSubtotalPaise', 1000000, 'productDiscountPaise', 0,
      'couponCode', NULL, 'couponDiscountPaise', 0, 'deliveryFeePaise', 0,
      'packagingFeePaise', 0, 'otherFeePaise', 0, 'taxableAmountPaise', 892857,
      'cgstPaise', 53571, 'sgstPaise', 53572, 'igstPaise', 0,
      'roundingAdjustmentInr', 0, 'taxInclusive', true, 'taxMode', 'intra_state_cgst_sgst',
      'sellerState', 'Maharashtra', 'sellerGstin', '27AAACV1234F1Z5',
      'supplyState', 'Maharashtra', 'finalPayablePaise', 1000000, 'finalPayableInr', 10000
    ),
    'items', jsonb_build_array(jsonb_build_object(
      'productId', current_setting('test.s4_prod1'), 'variantId', current_setting('test.s4_var1'),
      'quantity', 1,
      'snapshot', jsonb_build_object(
        'slug', 'atelier-coat-s4', 'title', 'Atelier Overcoat', 'subtitle', 'Wool Coat',
        'sku', 'VDY-S4-CT-M', 'hsnCode', '62019300', 'size', 'M', 'colorName', 'Obsidian',
        'quantity', 1, 'unitMrpPaise', 1000000, 'unitSellingPaise', 1000000,
        'unitDiscountPaise', 0, 'couponDiscountAllocatedPaise', 0, 'netLineAmountPaise', 1000000,
        'gstRatePercent', 12, 'taxableAmountPaise', 892857,
        'cgstPaise', 53571, 'sgstPaise', 53572, 'igstPaise', 0,
        'totalTaxPaise', 107143, 'lineTotalWithTaxPaise', 1000000, 'publicId', 'videya/s4/front'
      )
    )),
    'timeline', '[]'::jsonb
  ))->>'id')::uuid;

  -- Dec 5 23:59:59+05:30 order WITH NULL cost_price_inr (prod2/var2) -> NULL COGS!
  v_ord_dec5 := (public.create_order_with_reservations(jsonb_build_object(
    'orderNumber', 'VDY-IST-DEC5', 'gatewayOrderRef', 'gw-ist-dec5',
    'customerId', current_setting('test.s4_cust1'),
    'orderStatus', 'confirmed', 'paymentStatus', 'paid', 'paymentMethod', 'cashfree_online',
    'estimatedDeliveryText', '3-5 days', 'expiresAt', (now() + interval '1 day')::text,
    'couponId', NULL,
    'shippingAddress', jsonb_build_object(
      'id', 'a1', 'fullName', 'Buyer Dec5', 'mobileNumber', '9820001122',
      'houseFlatNumber', '1', 'streetArea', 'Fort', 'city', 'Mumbai',
      'state', 'Maharashtra', 'pinCode', '400001', 'country', 'India',
      'addressType', 'Home', 'isDefault', true
    ),
    'billing', jsonb_build_object(
      'currency', 'INR', 'productSubtotalPaise', 600000, 'productDiscountPaise', 0,
      'couponCode', NULL, 'couponDiscountPaise', 0, 'deliveryFeePaise', 0,
      'packagingFeePaise', 0, 'otherFeePaise', 0, 'taxableAmountPaise', 535714,
      'cgstPaise', 32143, 'sgstPaise', 32143, 'igstPaise', 0,
      'roundingAdjustmentInr', 0, 'taxInclusive', true, 'taxMode', 'intra_state_cgst_sgst',
      'sellerState', 'Maharashtra', 'sellerGstin', '27AAACV1234F1Z5',
      'supplyState', 'Maharashtra', 'finalPayablePaise', 600000, 'finalPayableInr', 6000
    ),
    'items', jsonb_build_array(jsonb_build_object(
      'productId', current_setting('test.s4_prod2'), 'variantId', current_setting('test.s4_var2'),
      'quantity', 1,
      'snapshot', jsonb_build_object(
        'slug', 'cashmere-knit-s4', 'title', 'Cashmere Crewneck', 'subtitle', 'Fine Knit',
        'sku', 'VDY-S4-KN-S', 'hsnCode', '61109000', 'size', 'S', 'colorName', 'Ivory',
        'quantity', 1, 'unitMrpPaise', 600000, 'unitSellingPaise', 600000,
        'unitDiscountPaise', 0, 'couponDiscountAllocatedPaise', 0, 'netLineAmountPaise', 600000,
        'gstRatePercent', 12, 'taxableAmountPaise', 535714,
        'cgstPaise', 32143, 'sgstPaise', 32143, 'igstPaise', 0,
        'totalTaxPaise', 64286, 'lineTotalWithTaxPaise', 600000, 'publicId', 'videya/s4/knit'
      )
    )),
    'timeline', '[]'::jsonb
  ))->>'id')::uuid;

  -- Dec 6 00:00:00+05:30 order WITH known COGS (prod1/var1 -> 420000 paise)
  v_ord_dec6 := (public.create_order_with_reservations(jsonb_build_object(
    'orderNumber', 'VDY-IST-DEC6', 'gatewayOrderRef', 'gw-ist-dec6',
    'customerId', current_setting('test.s4_cust1'),
    'orderStatus', 'delivered', 'paymentStatus', 'paid', 'paymentMethod', 'cashfree_online',
    'estimatedDeliveryText', 'Delivered', 'expiresAt', (now() + interval '1 day')::text,
    'couponId', NULL,
    'shippingAddress', jsonb_build_object(
      'id', 'a1', 'fullName', 'Buyer Dec6', 'mobileNumber', '9820001122',
      'houseFlatNumber', '1', 'streetArea', 'Fort', 'city', 'Mumbai',
      'state', 'Maharashtra', 'pinCode', '400001', 'country', 'India',
      'addressType', 'Home', 'isDefault', true
    ),
    'billing', jsonb_build_object(
      'currency', 'INR', 'productSubtotalPaise', 1000000, 'productDiscountPaise', 0,
      'couponCode', NULL, 'couponDiscountPaise', 0, 'deliveryFeePaise', 10000,
      'packagingFeePaise', 0, 'otherFeePaise', 0, 'taxableAmountPaise', 892857,
      'cgstPaise', 53571, 'sgstPaise', 53572, 'igstPaise', 0,
      'roundingAdjustmentInr', 0, 'taxInclusive', true, 'taxMode', 'intra_state_cgst_sgst',
      'sellerState', 'Maharashtra', 'sellerGstin', '27AAACV1234F1Z5',
      'supplyState', 'Maharashtra', 'finalPayablePaise', 1010000, 'finalPayableInr', 10100
    ),
    'items', jsonb_build_array(jsonb_build_object(
      'productId', current_setting('test.s4_prod1'), 'variantId', current_setting('test.s4_var1'),
      'quantity', 1,
      'snapshot', jsonb_build_object(
        'slug', 'atelier-coat-s4', 'title', 'Atelier Overcoat', 'subtitle', 'Wool Coat',
        'sku', 'VDY-S4-CT-M', 'hsnCode', '62019300', 'size', 'M', 'colorName', 'Obsidian',
        'quantity', 1, 'unitMrpPaise', 1000000, 'unitSellingPaise', 1000000,
        'unitDiscountPaise', 0, 'couponDiscountAllocatedPaise', 0, 'netLineAmountPaise', 1000000,
        'gstRatePercent', 12, 'taxableAmountPaise', 892857,
        'cgstPaise', 53571, 'sgstPaise', 53572, 'igstPaise', 0,
        'totalTaxPaise', 107143, 'lineTotalWithTaxPaise', 1000000, 'publicId', 'videya/s4/front'
      )
    )),
    'timeline', '[]'::jsonb
  ))->>'id')::uuid;

  UPDATE public.orders SET created_at = '2026-12-04T12:00:00+05:30'::timestamptz WHERE id = v_ord_dec4;
  UPDATE public.orders SET created_at = '2026-12-05T23:59:59+05:30'::timestamptz WHERE id = v_ord_dec5;
  UPDATE public.orders SET created_at = '2026-12-06T00:00:00+05:30'::timestamptz WHERE id = v_ord_dec6;

  -- Expenses on Dec 5 (incomplete) and Dec 6 (complete with courier ref + operating)
  INSERT INTO public.financial_expenses (
    expense_date_ist, category, amount_paise, source, recording_status, reference_id, explanation, created_by_admin_id
  ) VALUES
    ('2026-12-05'::date, 'courier_shiprocket', NULL, 'Shiprocket', 'Pending Reconciliation', v_ord_dec5::text, 'Awaiting invoice', 'adm-owner-01'),
    ('2026-12-06'::date, 'courier_shiprocket', 15000, 'Shiprocket', 'Recorded', v_ord_dec6::text, 'Verified shipping', 'adm-owner-01'),
    ('2026-12-06'::date, 'packaging_material', 5000, 'Vendor', 'Recorded', NULL, 'Box & tissue', 'adm-owner-01');

  INSERT INTO public.credit_notes (
    credit_note_number, order_id, taxable_reversal_paise, cgst_reversal_paise, sgst_reversal_paise, igst_reversal_paise, issued_at
  ) VALUES (
    'CN-S4-DEC5', v_ord_dec5, 10000, 600, 600, 0, '2026-12-05T23:59:59+05:30'::timestamptz
  );

  -- 6a. admin_load_finance_dataset_ist for 2026-12-05: exact midnight split, NULL COGS & NULL courier expense
  v_fin_dec5 := public.admin_load_finance_dataset_ist('2026-12-05'::date, '2026-12-05'::date);
  IF jsonb_array_length(v_fin_dec5->'orders') <> 1
     OR (v_fin_dec5->'orders'->0->>'orderNumber') <> 'VDY-IST-DEC5' THEN
    RAISE EXCEPTION 'IST Dec 5 boundary failed: %', v_fin_dec5->'orders';
  END IF;
  IF jsonb_typeof(v_fin_dec5->'orders'->0->'items'->0->'unitCostPaise') <> 'null' THEN
    RAISE EXCEPTION 'NULL COGS coerced to non-null: %', v_fin_dec5->'orders'->0->'items'->0;
  END IF;
  IF jsonb_typeof(v_fin_dec5->'orders'->0->'actualCourierExpensePaise') <> 'null' THEN
    RAISE EXCEPTION 'Pending courier expense coerced to non-null: %', v_fin_dec5->'orders'->0;
  END IF;
  IF (v_fin_dec5->'orders'->0->'items'->0->>'returnQty')::integer <> 0 THEN
    RAISE EXCEPTION 'Expected returnQty = 0 pre-Phase-6: %', v_fin_dec5->'orders'->0->'items'->0;
  END IF;
  IF jsonb_array_length(v_fin_dec5->'creditNotes') <> 1
     OR (v_fin_dec5->'previousPeriodSummary'->>'totalOrders')::integer <> 1
     OR (v_fin_dec5->'previousPeriodSummary'->>'grossProductSalesPaise')::bigint <> 1000000 THEN
    RAISE EXCEPTION 'Dec 5 creditNotes or previousPeriodSummary mismatch: %', v_fin_dec5;
  END IF;

  -- Empty previous period (2026-12-02..2026-12-02) yields NULL previousPeriodSummary fields
  v_fin_empty := public.admin_load_finance_dataset_ist('2026-12-02'::date, '2026-12-02'::date);
  IF jsonb_array_length(v_fin_empty->'orders') <> 0
     OR jsonb_typeof(v_fin_empty->'previousPeriodSummary'->'totalOrders') <> 'null' THEN
    RAISE EXCEPTION 'Empty period previousPeriodSummary mismatch: %', v_fin_empty;
  END IF;

  -- 6b. admin_load_finance_dataset_ist for 2026-12-06: includes 00:00:00+05:30, real COGS 420000 & courier 15000
  v_fin_dec6 := public.admin_load_finance_dataset_ist('2026-12-06'::date, '2026-12-06'::date);
  IF jsonb_array_length(v_fin_dec6->'orders') <> 1
     OR (v_fin_dec6->'orders'->0->>'orderNumber') <> 'VDY-IST-DEC6'
     OR (v_fin_dec6->'orders'->0->'items'->0->>'unitCostPaise')::bigint <> 420000
     OR (v_fin_dec6->'orders'->0->>'actualCourierExpensePaise')::bigint <> 15000 THEN
    RAISE EXCEPTION 'Dec 6 finance dataset mismatch: %', v_fin_dec6;
  END IF;

  -- 6c. Dashboard snapshot on Dec 5 (incomplete COGS/expenses -> strictly NULL financial costs!)
  -- Section 4 created two pre_order_campaigns both with enabled = true (matching activePreOrders = COUNT(*) WHERE enabled = true)
  v_dash_dec5 := public.admin_load_dashboard_snapshot_ist('2026-12-05'::date, '2026-12-05'::date, '2026-12-05'::date);
  IF (v_dash_dec5->'orderMetrics'->>'totalOrders')::integer <> 1
     OR (v_dash_dec5->'campaignMetrics'->>'activePreOrders')::integer <> 2
     OR (v_dash_dec5->'campaignMetrics'->>'upcomingDrops')::integer <> 0
     OR (v_dash_dec5->'campaignMetrics'->>'liveDrops')::integer <> 1
     OR (v_dash_dec5->'financialCosts'->>'cogsComplete')::boolean <> false
     OR (v_dash_dec5->'financialCosts'->>'expensesComplete')::boolean <> false
     OR jsonb_typeof(v_dash_dec5->'financialCosts'->'productCostInr') <> 'null'
     OR jsonb_typeof(v_dash_dec5->'financialCosts'->'shippingCostInr') <> 'null'
     OR jsonb_typeof(v_dash_dec5->'financialCosts'->'estimatedGrossProfitInr') <> 'null' THEN
    RAISE EXCEPTION 'Dashboard Dec 5 NULL/campaign invariant failed: %', v_dash_dec5;
  END IF;
  IF (v_dash_dec5::text LIKE '%cost_price_inr%') THEN
    RAISE EXCEPTION 'PRIVACY VIOLATION: cost_price_inr referenced in dashboard snapshot';
  END IF;

  -- 6d. Dashboard snapshot on Dec 6 (complete COGS 4200 INR & complete expenses 150 + 50 INR)
  v_dash_dec6 := public.admin_load_dashboard_snapshot_ist('2026-12-06'::date, '2026-12-06'::date, '2026-12-06'::date);
  IF (v_dash_dec6->'financialCosts'->>'cogsComplete')::boolean <> true
     OR (v_dash_dec6->'financialCosts'->>'expensesComplete')::boolean <> true
     OR (v_dash_dec6->'financialCosts'->>'productCostInr')::numeric <> 4200.00
     OR (v_dash_dec6->'financialCosts'->>'shippingCostInr')::numeric <> 150.00
     OR (v_dash_dec6->'financialCosts'->>'otherExpensesInr')::numeric <> 50.00
     OR (v_dash_dec6->'financialCosts'->>'estimatedGrossProfitInr')::numeric <> 5700.00 THEN
    RAISE EXCEPTION 'Dashboard Dec 6 complete financial breakdown mismatch: %', v_dash_dec6->'financialCosts';
  END IF;

  -- 6e. Verify Phase 6 forward compatibility when return_requests/return_items/return_refunds exist
  SELECT oi.id INTO v_ord_dec5_i FROM public.order_items oi WHERE oi.order_id = v_ord_dec6 LIMIT 1;
  CREATE TABLE public.return_requests (
    id uuid PRIMARY KEY,
    order_id uuid NOT NULL,
    status text NOT NULL
  );
  CREATE TABLE public.return_items (
    id uuid PRIMARY KEY,
    return_id uuid NOT NULL REFERENCES public.return_requests(id),
    order_item_id uuid NOT NULL REFERENCES public.order_items(id),
    restockable_passed_qty integer NOT NULL DEFAULT 0,
    defect_claim_passed_qty integer NOT NULL DEFAULT 0
  );
  CREATE TABLE public.return_refunds (
    id uuid PRIMARY KEY,
    order_id uuid NOT NULL,
    total_refund_paise bigint NOT NULL,
    status text NOT NULL
  );

  INSERT INTO public.return_requests (id, order_id, status) VALUES (v_ret_id, v_ord_dec6, 'Refunded');
  INSERT INTO public.return_items (id, return_id, order_item_id, restockable_passed_qty, defect_claim_passed_qty)
  VALUES (gen_random_uuid(), v_ret_id, v_ord_dec5_i, 1, 0);
  INSERT INTO public.return_refunds (id, order_id, total_refund_paise, status)
  VALUES (gen_random_uuid(), v_ord_dec6, 1000000, 'completed');

  v_fin_p6 := public.admin_load_finance_dataset_ist('2026-12-06'::date, '2026-12-06'::date);
  IF (v_fin_p6->'orders'->0->'items'->0->>'returnQty')::integer <> 1
     OR (v_fin_p6->'orders'->0->>'refundedPaise')::bigint <> 1000000 THEN
    RAISE EXCEPTION 'Phase 6 dynamic return_items / return_refunds integration failed: %', v_fin_p6;
  END IF;

  DROP TABLE public.return_refunds;
  DROP TABLE public.return_items;
  DROP TABLE public.return_requests;

  RAISE NOTICE 'PASS [6/7]: Finance IST boundaries, NULL COGS/expenses, dashboard & Phase 6 return_items dynamic hook verified.';
END
$$;

-- ------------------------------------------------------------------------------
-- 7. Security: FORCE RLS, anon/authenticated Denials & service_role Privileges
-- ------------------------------------------------------------------------------
DO $$
DECLARE
  v_role     text;
  v_tbl      text;
  v_cnt      integer;
  v_tables   text[] := ARRAY[
    'collections', 'collection_products', 'drop_schedules', 'drop_schedule_products',
    'pre_order_campaigns', 'pre_order_reservations', 'stock_movements',
    'shipments', 'order_refunds', 'courier_webhook_events', 'financial_expenses', 'credit_notes'
  ];
  v_rpcs     text[] := ARRAY[
    'public.admin_list_inventory_variants_summary(text, text, boolean, boolean, integer, integer)',
    'public.adjust_variant_stock_atomic(text, integer, integer, integer, text, text, text, text, text, text)',
    'public.reserve_preorder_allocation_atomic(uuid, text, text, text, text, integer, timestamptz, text)',
    'public.admin_list_orders(text, text, text, timestamptz, timestamptz, integer, integer)',
    'public.admin_update_order_tracking_delivery(uuid, text, text, timestamptz, boolean)',
    'public.admin_load_finance_dataset_ist(date, date)',
    'public.admin_load_dashboard_snapshot_ist(date, date, date)'
  ];
  v_sig      text;
BEGIN
  FOREACH v_role IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    FOREACH v_tbl IN ARRAY v_tables LOOP
      IF pg_catalog.has_table_privilege(v_role, 'public.' || v_tbl, 'SELECT')
         OR pg_catalog.has_table_privilege(v_role, 'public.' || v_tbl, 'INSERT')
         OR pg_catalog.has_table_privilege(v_role, 'public.' || v_tbl, 'UPDATE')
         OR pg_catalog.has_table_privilege(v_role, 'public.' || v_tbl, 'DELETE') THEN
        RAISE EXCEPTION 'Role % unexpectedly has privilege on public.%', v_role, v_tbl;
      END IF;
    END LOOP;

    FOREACH v_sig IN ARRAY v_rpcs LOOP
      IF pg_catalog.has_function_privilege(v_role, v_sig, 'EXECUTE') THEN
        RAISE EXCEPTION 'Role % unexpectedly has EXECUTE on %', v_role, v_sig;
      END IF;
    END LOOP;

    EXECUTE format('SET LOCAL ROLE %I', v_role);
    BEGIN
      SELECT count(*) INTO v_cnt FROM public.collections;
      RAISE EXCEPTION 'Role % unexpectedly read public.collections', v_role;
    EXCEPTION WHEN SQLSTATE '42501' THEN
      NULL;
    END;
    BEGIN
      SELECT count(*) INTO v_cnt FROM public.financial_expenses;
      RAISE EXCEPTION 'Role % unexpectedly read public.financial_expenses', v_role;
    EXCEPTION WHEN SQLSTATE '42501' THEN
      NULL;
    END;
    BEGIN
      PERFORM public.admin_list_orders();
      RAISE EXCEPTION 'Role % unexpectedly executed admin_list_orders', v_role;
    EXCEPTION WHEN SQLSTATE '42501' THEN
      NULL;
    END;
    RESET ROLE;
  END LOOP;

  -- Verify service_role CRUD on mutable tables and SELECT+INSERT only on stock_movements
  IF NOT pg_catalog.has_table_privilege('service_role', 'public.collections', 'INSERT')
     OR NOT pg_catalog.has_table_privilege('service_role', 'public.collections', 'UPDATE')
     OR NOT pg_catalog.has_table_privilege('service_role', 'public.collections', 'DELETE')
     OR NOT pg_catalog.has_table_privilege('service_role', 'public.stock_movements', 'SELECT')
     OR NOT pg_catalog.has_table_privilege('service_role', 'public.stock_movements', 'INSERT')
     OR pg_catalog.has_table_privilege('service_role', 'public.stock_movements', 'UPDATE')
     OR pg_catalog.has_table_privilege('service_role', 'public.stock_movements', 'DELETE') THEN
    RAISE EXCEPTION 'service_role privilege matrix mismatch on Stage 4 tables';
  END IF;

  SET LOCAL ROLE service_role;
  SELECT count(*) INTO v_cnt FROM public.stock_movements;
  BEGIN
    UPDATE public.stock_movements SET reason = 'tamper';
    RAISE EXCEPTION 'service_role unexpectedly updated public.stock_movements';
  EXCEPTION WHEN SQLSTATE '42501' THEN
    NULL;
  END;
  BEGIN
    DELETE FROM public.stock_movements;
    RAISE EXCEPTION 'service_role unexpectedly deleted public.stock_movements';
  EXCEPTION WHEN SQLSTATE '42501' THEN
    NULL;
  END;
  PERFORM public.admin_list_orders();
  RESET ROLE;

  FOREACH v_sig IN ARRAY v_rpcs LOOP
    IF NOT pg_catalog.has_function_privilege('service_role', v_sig, 'EXECUTE') THEN
      RAISE EXCEPTION 'service_role missing EXECUTE on %', v_sig;
    END IF;
  END LOOP;

  IF pg_catalog.has_function_privilege('service_role', 'public._escape_like_pattern(text)', 'EXECUTE')
     OR pg_catalog.has_function_privilege('service_role', 'public._build_inventory_variant_summary_jsonb(text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'Internal Stage 4 helpers unexpectedly callable by service_role';
  END IF;

  RAISE NOTICE 'PASS [7/7]: FORCE RLS, anon/authenticated denials & service_role RPC privileges verified.';
END
$$;

ROLLBACK;
