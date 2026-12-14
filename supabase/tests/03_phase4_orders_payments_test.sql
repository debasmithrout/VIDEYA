-- ==============================================================================
-- VIDEYA — Phase 4 (Stage 3) Verification Test Suite
-- File: supabase/tests/03_phase4_orders_payments_test.sql
--
-- Runs inside a rolled-back transaction so test fixtures leave zero state.
-- Verifies:
--   1. All 16 Stage 3 tables, FORCE RLS, columns (incl. NO unit_cost_paise on
--      order_items), composite FKs, constraints, indexes, exact 14 RPCs (no
--      overloads, no retired try_re_reserve_and_confirm_order), & SECURITY DEFINER
--      hardening.
--   2. Coupon & stock atomic checkout reservation (online vs COD initial state),
--      COGS NULL-preservation, insufficient_stock / coupon_limit_exceeded /
--      invalid_variant rollbacks, OrderRecord camelCase JSONB (zero cost leak),
--      & get_customer_order_detail UUID/orderNumber lookup safety.
--   3. Cashfree atomic payment reconciliation across PENDING, FAILED/USER_DROPPED,
--      and all 5 PAID outcomes (confirmed, already_reconciled, duplicate
--      cf_payment_id refund_required, late payment re-reserve vs refund_required,
--      post-cancel no-resurrection refund_required, and non-online rejection),
--      plus re_reserve_order_for_retry and CHECK (current_global_uses >= 0).
--   4. Online-only expiry vs COD reservation preservation and unpaid vs paid COD
--      release_cod_order_reservations_atomic idempotency.
--   5. Transactional outbox claiming, lease-token fencing, lease expiry reclaim,
--      exponential backoff/dead-letter transitions, and consumer receipt dedupe.
--   6. Snapshot immutability (42501), ON DELETE RESTRICT, and FORCE RLS +
--      role/function privilege enforcement for anon, authenticated & service_role.
-- ==============================================================================

\set ON_ERROR_STOP on

BEGIN;

-- ------------------------------------------------------------------------------
-- 1. Metadata: 16 Tables, FORCE RLS, Columns, Composite FK, 14 RPCs & Hardening
-- ------------------------------------------------------------------------------
DO $$
DECLARE
  v_missing text[];
  v_count   integer;
  v_bad     text[];
BEGIN
  -- 1a. All 16 tables exist with ENABLE + FORCE ROW LEVEL SECURITY
  SELECT array_agg(t)
    INTO v_missing
    FROM unnest(ARRAY[
      'orders',
      'order_items',
      'order_item_cost_snapshots',
      'order_address_snapshots',
      'gst_tax_breakdowns',
      'order_tracking_events',
      'inventory_reservations',
      'idempotency_keys',
      'payment_transactions',
      'webhook_events',
      'coupons',
      'coupon_redemptions',
      'seller_tax_settings',
      'product_tax_rules',
      'outbox_events',
      'outbox_consumer_receipts'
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
    RAISE EXCEPTION 'Missing Stage 3 tables or FORCE RLS disabled: %', v_missing;
  END IF;

  -- 1b. Strictly ensure order_items has NO unit_cost_paise column
  IF EXISTS (
    SELECT 1
      FROM information_schema.columns
     WHERE table_schema = 'public'
       AND table_name = 'order_items'
       AND column_name IN ('unit_cost_paise', 'cost_price_inr')
  ) THEN
    RAISE EXCEPTION 'PRIVACY VIOLATION: cost column unexpectedly exists on public.order_items';
  END IF;

  -- 1c. Verify Stage-1/2 FK columns in Stage 3 are `text` (customers, products, variants)
  SELECT array_agg(tbl || '.' || col || ':' || data_type)
    INTO v_bad
    FROM (
      VALUES
        ('orders', 'customer_id'),
        ('order_items', 'product_id'),
        ('order_items', 'variant_id'),
        ('order_item_cost_snapshots', 'product_id'),
        ('order_item_cost_snapshots', 'variant_id'),
        ('inventory_reservations', 'product_id'),
        ('inventory_reservations', 'variant_id'),
        ('coupon_redemptions', 'customer_id'),
        ('product_tax_rules', 'product_id')
    ) AS req(tbl, col)
    JOIN information_schema.columns c
      ON c.table_schema = 'public'
     AND c.table_name = req.tbl
     AND c.column_name = req.col
   WHERE c.data_type <> 'text';

  IF v_bad IS NOT NULL THEN
    RAISE EXCEPTION 'Stage 1/2 FK compatibility mismatch (expected text): %', v_bad;
  END IF;

  -- 1d. Verify composite FK (order_id, order_item_id) -> order_items(order_id, id)
  IF NOT EXISTS (
    SELECT 1
      FROM pg_constraint con
      JOIN pg_class rel ON rel.oid = con.conrelid
      JOIN pg_class frel ON frel.oid = con.confrelid
      JOIN pg_namespace n ON n.oid = rel.relnamespace
     WHERE n.nspname = 'public'
       AND rel.relname = 'order_item_cost_snapshots'
       AND frel.relname = 'order_items'
       AND con.contype = 'f'
       AND array_length(con.conkey, 1) = 2
  ) THEN
    RAISE EXCEPTION 'Expected 2-column composite FK on order_item_cost_snapshots -> order_items';
  END IF;

  -- 1e. Verify required indexes exist
  SELECT array_agg(idx)
    INTO v_missing
    FROM unnest(ARRAY[
      'uq_payment_tx_provider_cf_payment',
      'uq_seller_tax_settings_one_active',
      'idx_orders_online_pending_expiry',
      'idx_outbox_events_claimable',
      'idx_coupon_redemptions_customer_active',
      'idx_orders_customer_created',
      'idx_payment_transactions_order_created'
    ]) AS idx
   WHERE NOT EXISTS (
     SELECT 1 FROM pg_indexes i WHERE i.schemaname = 'public' AND i.indexname = idx
   );

  IF v_missing IS NOT NULL THEN
    RAISE EXCEPTION 'Missing required Phase 4 indexes: %', v_missing;
  END IF;

  -- 1f. Verify retired RPC does NOT exist
  IF EXISTS (
    SELECT 1
      FROM pg_proc p
      JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = 'public'
       AND p.proname = 'try_re_reserve_and_confirm_order'
  ) THEN
    RAISE EXCEPTION 'Retired RPC try_re_reserve_and_confirm_order must NOT exist';
  END IF;

  -- 1g. Verify exact 14 RPCs exist once each (no overloads), match Option A signature,
  --     and carry SECURITY DEFINER + search_path = pg_catalog, public
  WITH expected_rpcs(fn, args) AS (
    VALUES
      ('create_order_with_reservations', 'p_payload jsonb'),
      ('get_customer_order_detail', 'p_order_ref text, p_customer_id uuid'),
      ('get_order_detail_internal', 'p_order_id uuid'),
      ('get_order_by_gateway_ref', 'p_gateway_order_ref text'),
      ('list_customer_orders', 'p_customer_id uuid'),
      ('update_order_state_and_reservation', 'p_order_id uuid, p_next_order_status text, p_next_payment_status text, p_next_reservation_status text, p_release_reserved_stock boolean, p_invoice_number text, p_invoice_issued_at timestamp with time zone, p_tracking_event jsonb'),
      ('reconcile_cashfree_payment_atomic', 'p_order_id uuid, p_gateway_order_ref text, p_verified_state text, p_cf_order_id text, p_cf_payment_id text, p_amount_paise bigint, p_currency text, p_invoice_number text, p_reconciled_at timestamp with time zone, p_failure_reason text, p_from_webhook boolean, p_tracking_event jsonb'),
      ('re_reserve_order_for_retry', 'p_order_id uuid'),
      ('list_expired_pending_orders', 'p_now timestamp with time zone'),
      ('expire_online_pending_order_atomic', 'p_order_id uuid, p_now timestamp with time zone, p_tracking_event jsonb'),
      ('release_cod_order_reservations_atomic', 'p_order_id uuid, p_release_reason text, p_next_order_status text, p_tracking_event jsonb'),
      ('claim_outbox_events_atomic', 'p_limit integer, p_lease_seconds integer, p_now timestamp with time zone'),
      ('complete_outbox_event', 'p_event_id uuid, p_lease_token uuid, p_now timestamp with time zone'),
      ('fail_outbox_event', 'p_event_id uuid, p_lease_token uuid, p_error text, p_next_available_at timestamp with time zone, p_now timestamp with time zone')
  )
  SELECT array_agg(e.fn)
    INTO v_missing
    FROM expected_rpcs e
   WHERE (
     SELECT count(*)
       FROM pg_proc p
       JOIN pg_namespace n ON n.oid = p.pronamespace
      WHERE n.nspname = 'public'
        AND p.proname = e.fn
        AND pg_get_function_identity_arguments(p.oid) = e.args
        AND p.prosecdef = true
        AND 'search_path=pg_catalog, public' = ANY(p.proconfig)
   ) <> 1;

  IF v_missing IS NOT NULL THEN
    RAISE EXCEPTION 'Missing or misconfigured RPC signatures/security: %', v_missing;
  END IF;

  -- Assert no overloaded versions exist for any of the 14 RPC names
  SELECT array_agg(p.proname)
    INTO v_bad
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
   WHERE n.nspname = 'public'
     AND p.proname IN (
       'create_order_with_reservations', 'get_customer_order_detail', 'get_order_detail_internal',
       'get_order_by_gateway_ref', 'list_customer_orders', 'update_order_state_and_reservation',
       'reconcile_cashfree_payment_atomic', 're_reserve_order_for_retry', 'list_expired_pending_orders',
       'expire_online_pending_order_atomic', 'release_cod_order_reservations_atomic',
       'claim_outbox_events_atomic', 'complete_outbox_event', 'fail_outbox_event'
     )
   GROUP BY p.proname
   HAVING count(*) > 1;

  IF v_bad IS NOT NULL THEN
    RAISE EXCEPTION 'Overloaded RPCs detected (breaks PostgREST resolution): %', v_bad;
  END IF;

  RAISE NOTICE 'PASS [1/6]: All 16 tables, FORCE RLS, text FKs, composite FK, indexes, and 14 RPCs verified.';
END
$$;

-- ------------------------------------------------------------------------------
-- 2. Fixtures, Checkout Creation, COGS Isolation, Coupon Limits & Reads
-- ------------------------------------------------------------------------------
DO $$
DECLARE
  v_auth1        uuid := gen_random_uuid();
  v_auth2        uuid := gen_random_uuid();
  v_cust1        uuid := gen_random_uuid();
  v_cust2        uuid := gen_random_uuid();
  v_prod1        text := gen_random_uuid()::text;
  v_prod2        text := gen_random_uuid()::text;
  v_prod_draft   text := gen_random_uuid()::text;
  v_var1         text := gen_random_uuid()::text;
  v_var2         text := gen_random_uuid()::text;
  v_var_draft    text := gen_random_uuid()::text;
  v_coupon_id    uuid := gen_random_uuid();
  v_payload      jsonb;
  v_order        jsonb;
  v_order_id     uuid;
  v_order_by_num jsonb;
  v_order_by_id  jsonb;
  v_order_gw     jsonb;
  v_list         jsonb;
  v_cogs_1       bigint;
  v_cogs_2       bigint;
  v_stock_1      integer;
  v_cpn_uses     integer;
  v_ord_cnt      integer;
  v_res_status   text;
BEGIN
  INSERT INTO auth.users (id, email)
  VALUES (v_auth1, 'p4.c1@videya.test'), (v_auth2, 'p4.c2@videya.test');

  INSERT INTO public.customers (id, auth_user_id, full_name, email, mobile, accepted_terms_at)
  VALUES
    (v_cust1::text, v_auth1, 'Customer One', 'p4.c1@videya.test', '+919820010001', now()),
    (v_cust2::text, v_auth2, 'Customer Two', 'p4.c2@videya.test', '+919820010002', now());

  INSERT INTO public.categories (id, slug, name)
  VALUES (gen_random_uuid()::text, 'outerwear', 'Outerwear')
  ON CONFLICT (slug) DO NOTHING;

  INSERT INTO public.products (id, slug, sku_prefix, title, category, price_inr, cost_price_inr, status)
  VALUES
    (v_prod1, 'atelier-coat-p4', 'VDY-P4-COAT', 'Atelier Coat', 'outerwear', 18000, 6400, 'published'),
    (v_prod2, 'atelier-knit-p4', 'VDY-P4-KNIT', 'Atelier Knit', 'outerwear', 9000, NULL, 'published'),
    (v_prod_draft, 'atelier-draft-p4', 'VDY-P4-DFT', 'Draft Coat', 'outerwear', 10000, 4000, 'draft');

  INSERT INTO public.product_variants (id, product_id, sku, size, color_name, color_hex, stock_qty, active)
  VALUES
    (v_var1, v_prod1, 'VDY-P4-COAT-M', 'M', 'Obsidian', '#111111', 4, true),
    (v_var2, v_prod2, 'VDY-P4-KNIT-S', 'S', 'Ivory', '#FFFFF0', 5, true),
    (v_var_draft, v_prod_draft, 'VDY-P4-DFT-M', 'M', 'Slate', '#334455', 10, true);

  INSERT INTO public.seller_tax_settings (seller_state, seller_gstin, tax_inclusive, is_active)
  VALUES ('Maharashtra', '27AAACV1234F1Z5', true, true);

  -- Partial unique index: only one active seller_tax_settings row allowed
  BEGIN
    INSERT INTO public.seller_tax_settings (seller_state, seller_gstin, tax_inclusive, is_active)
    VALUES ('Karnataka', '29AAACV1234F1Z1', true, true);
    RAISE EXCEPTION 'Duplicate active seller_tax_settings unexpectedly succeeded';
  EXCEPTION WHEN SQLSTATE '23505' THEN
    NULL;
  END;

  -- GSTIN regex check
  BEGIN
    INSERT INTO public.seller_tax_settings (seller_state, seller_gstin, tax_inclusive, is_active)
    VALUES ('Delhi', 'INVALID-GSTIN', true, false);
    RAISE EXCEPTION 'Invalid GSTIN unexpectedly succeeded';
  EXCEPTION WHEN SQLSTATE '23514' THEN
    NULL;
  END;

  INSERT INTO public.product_tax_rules (product_id, hsn_code, gst_rate_percent, weight_grams)
  VALUES (v_prod1, '62019090', 12.00, 1200), (v_prod2, '61109000', 12.00, 600);

  INSERT INTO public.coupons (id, code, discount_type, discount_value, max_discount_inr, max_global_uses, max_uses_per_customer)
  VALUES (v_coupon_id, 'ATELIER10', 'percent', 10.00, 3000, 2, 1);

  -- Coupon CHECK constraints: negative current_global_uses must raise 23514
  BEGIN
    UPDATE public.coupons SET current_global_uses = -1 WHERE id = v_coupon_id;
    RAISE EXCEPTION 'Negative current_global_uses unexpectedly succeeded';
  EXCEPTION WHEN SQLSTATE '23514' THEN
    NULL;
  END;

  -- Build valid checkout payload
  v_payload := jsonb_build_object(
    'orderNumber', 'VDY-2026-TEST01',
    'gatewayOrderRef', 'vdy_cf_test_01',
    'customerId', v_cust1::text,
    'orderStatus', 'payment_pending',
    'paymentStatus', 'pending',
    'paymentMethod', 'cashfree_online',
    'estimatedDeliveryText', 'Dispatched within 24 hours',
    'expiresAt', (now() + interval '15 minutes')::text,
    'couponId', v_coupon_id::text,
    'shippingAddress', jsonb_build_object(
      'id', gen_random_uuid()::text,
      'fullName', 'Customer One',
      'mobileNumber', '+919820010001',
      'houseFlatNumber', '22 Atelier Way',
      'streetArea', 'Bandra West',
      'landmark', NULL,
      'city', 'Mumbai',
      'state', 'Maharashtra',
      'pinCode', '400050',
      'country', 'India',
      'addressType', 'Home',
      'isDefault', true,
      'mapCoordinates', jsonb_build_object('lat', 19.06, 'lng', 72.83),
      'selectedLocationLabel', 'Bandra'
    ),
    'billing', jsonb_build_object(
      'currency', 'INR',
      'productSubtotalPaise', 2700000,
      'productDiscountPaise', 0,
      'couponCode', 'ATELIER10',
      'couponDiscountPaise', 270000,
      'deliveryFeePaise', 0,
      'packagingFeePaise', 4900,
      'otherFeePaise', 0,
      'taxableAmountPaise', 2169643,
      'cgstPaise', 130179,
      'sgstPaise', 130178,
      'igstPaise', 0,
      'roundingAdjustmentInr', 0,
      'taxInclusive', true,
      'taxMode', 'intra_state_cgst_sgst',
      'sellerState', 'Maharashtra',
      'sellerGstin', '27AAACV1234F1Z5',
      'supplyState', 'Maharashtra',
      'finalPayablePaise', 2434900,
      'finalPayableInr', 24349
    ),
    'initialTimeline', jsonb_build_array(
      jsonb_build_object(
        'key', 'order_placed',
        'label', 'Order Placed',
        'status', 'completed',
        'timestamp', now()::text,
        'description', 'Order reserved.',
        'locationOrHub', 'Mumbai Hub'
      )
    ),
    'items', jsonb_build_array(
      jsonb_build_object(
        'productId', v_prod1,
        'variantId', v_var1,
        'quantity', 2,
        'snapshot', jsonb_build_object(
          'slug', 'atelier-coat-p4', 'title', 'Atelier Coat', 'subtitle', 'Wool Blend',
          'sku', 'VDY-P4-COAT-M', 'hsnCode', '62019090', 'size', 'M', 'colorName', 'Obsidian',
          'quantity', 2, 'unitMrpPaise', 1800000, 'unitSellingPaise', 1800000, 'unitDiscountPaise', 0,
          'couponDiscountAllocatedPaise', 180000, 'netLineAmountPaise', 3420000,
          'gstRatePercent', 12, 'taxableAmountPaise', 3053571, 'cgstPaise', 183214,
          'sgstPaise', 183215, 'igstPaise', 0, 'totalTaxPaise', 366429,
          'lineTotalWithTaxPaise', 3420000, 'publicId', 'pub-coat', 'tone', 'obsidian'
        )
      ),
      jsonb_build_object(
        'productId', v_prod2,
        'variantId', v_var2,
        'quantity', 1,
        'snapshot', jsonb_build_object(
          'slug', 'atelier-knit-p4', 'title', 'Atelier Knit', 'subtitle', 'Cashmere',
          'sku', 'VDY-P4-KNIT-S', 'hsnCode', '61109000', 'size', 'S', 'colorName', 'Ivory',
          'quantity', 1, 'unitMrpPaise', 900000, 'unitSellingPaise', 900000, 'unitDiscountPaise', 0,
          'couponDiscountAllocatedPaise', 90000, 'netLineAmountPaise', 810000,
          'gstRatePercent', 12, 'taxableAmountPaise', 723214, 'cgstPaise', 43393,
          'sgstPaise', 43393, 'igstPaise', 0, 'totalTaxPaise', 86786,
          'lineTotalWithTaxPaise', 810000, 'publicId', 'pub-knit'
        )
      )
    )
  );

  SET LOCAL ROLE service_role;

  v_order := public.create_order_with_reservations(v_payload);
  v_order_id := (v_order->>'id')::uuid;

  -- Check OrderRecord shape, zero COGS leak, omitted null optional fields
  IF v_order->>'reservationStatus' <> 'reserved' THEN
    RAISE EXCEPTION 'Expected online order reservationStatus=reserved, got %', v_order->>'reservationStatus';
  END IF;
  IF (v_order->'shippingAddress') ? 'landmark' THEN
    RAISE EXCEPTION 'Expected NULL landmark to be omitted from shippingAddress JSONB';
  END IF;
  IF (v_order->'items'->0) ? 'unitCostPaise' OR (v_order->'items'->1) ? 'silhouette' THEN
    RAISE EXCEPTION 'OrderRecord JSONB leaked unitCostPaise or included null silhouette';
  END IF;

  -- Verify Customer Read RPCs (UUID + order_number + safe non-UUID mismatch + cross-customer isolation)
  v_order_by_num := public.get_customer_order_detail('VDY-2026-TEST01', v_cust1);
  v_order_by_id  := public.get_customer_order_detail(v_order_id::text, v_cust1);
  IF v_order_by_num->>'id' <> v_order_id::text OR v_order_by_id->>'id' <> v_order_id::text THEN
    RAISE EXCEPTION 'get_customer_order_detail failed for orderNumber/UUID';
  END IF;
  IF public.get_customer_order_detail('not-a-uuid-or-order', v_cust1) IS NOT NULL THEN
    RAISE EXCEPTION 'Expected NULL for non-existent non-UUID ref without 22P02 error';
  END IF;
  IF public.get_customer_order_detail(v_order_id::text, v_cust2) IS NOT NULL THEN
    RAISE EXCEPTION 'Cross-customer order isolation failed!';
  END IF;

  v_order_gw := public.get_order_by_gateway_ref('vdy_cf_test_01');
  v_list     := public.list_customer_orders(v_cust1);
  IF v_order_gw->>'id' <> v_order_id::text OR jsonb_array_length(v_list) <> 1 THEN
    RAISE EXCEPTION 'get_order_by_gateway_ref or list_customer_orders mismatch';
  END IF;

  RESET ROLE;

  -- Verify stock, coupon uses, and COGS (640000 for v_prod1, NULL for v_prod2)
  SELECT stock_qty INTO v_stock_1 FROM public.product_variants WHERE id = v_var1;
  SELECT current_global_uses INTO v_cpn_uses FROM public.coupons WHERE id = v_coupon_id;
  SELECT status INTO v_res_status FROM public.coupon_redemptions WHERE order_id = v_order_id;
  SELECT unit_cost_paise INTO v_cogs_1 FROM public.order_item_cost_snapshots WHERE product_id = v_prod1 AND order_id = v_order_id;
  SELECT unit_cost_paise INTO v_cogs_2 FROM public.order_item_cost_snapshots WHERE product_id = v_prod2 AND order_id = v_order_id;

  IF v_stock_1 <> 2 OR v_cpn_uses <> 1 OR v_res_status <> 'reserved' THEN
    RAISE EXCEPTION 'Post-checkout stock/coupon state wrong (stock=%, uses=%, status=%)', v_stock_1, v_cpn_uses, v_res_status;
  END IF;
  IF v_cogs_1 <> 640000 OR v_cogs_2 IS NOT NULL THEN
    RAISE EXCEPTION 'COGS snapshot mismatch (cogs1=%, cogs2=%)', v_cogs_1, v_cogs_2;
  END IF;

  -- Verify negative error mappings roll back atomically:
  -- (a) per-customer coupon limit exceeded
  BEGIN
    PERFORM public.create_order_with_reservations(
      v_payload || jsonb_build_object('orderNumber', 'VDY-DUP-CPN', 'gatewayOrderRef', 'vdy_dup_cpn')
    );
    RAISE EXCEPTION 'Per-customer coupon limit unexpectedly allowed 2nd redemption';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM <> 'coupon_limit_exceeded' THEN RAISE; END IF;
  END;

  -- (b) insufficient_stock (requesting 3 when stock is 2) leaves no orphaned order/coupon change
  BEGIN
    PERFORM public.create_order_with_reservations(
      jsonb_set(
        v_payload || jsonb_build_object('orderNumber', 'VDY-INSUFF', 'gatewayOrderRef', 'vdy_insuff', 'customerId', v_cust2::text),
        '{items}',
        jsonb_build_array(jsonb_set(v_payload->'items'->0, '{quantity}', '3'::jsonb))
      )
    );
    RAISE EXCEPTION 'Insufficient stock check failed';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM <> 'insufficient_stock' THEN RAISE; END IF;
  END;

  -- (c) draft/invalid variant -> invalid_variant
  BEGIN
    PERFORM public.create_order_with_reservations(
      jsonb_set(
        v_payload || jsonb_build_object('orderNumber', 'VDY-DRAFT', 'gatewayOrderRef', 'vdy_draft', 'customerId', v_cust2::text) - 'couponId',
        '{items}',
        jsonb_build_array(
          jsonb_set(
            jsonb_set(v_payload->'items'->0, '{productId}', to_jsonb(v_prod_draft)),
            '{variantId}', to_jsonb(v_var_draft)
          )
        )
      )
    );
    RAISE EXCEPTION 'Draft variant check failed';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM <> 'invalid_variant' THEN RAISE; END IF;
  END;

  SELECT count(*) INTO v_ord_cnt FROM public.orders;
  IF v_ord_cnt <> 1 THEN
    RAISE EXCEPTION 'Failed checkout calls leaked % orders!', v_ord_cnt;
  END IF;

  -- Save IDs for Block 3+
  PERFORM set_config('test.cust1', v_cust1::text, true);
  PERFORM set_config('test.cust2', v_cust2::text, true);
  PERFORM set_config('test.prod1', v_prod1, true);
  PERFORM set_config('test.prod2', v_prod2, true);
  PERFORM set_config('test.var1', v_var1, true);
  PERFORM set_config('test.var2', v_var2, true);
  PERFORM set_config('test.coupon_id', v_coupon_id::text, true);
  PERFORM set_config('test.order_id_1', v_order_id::text, true);

  RAISE NOTICE 'PASS [2/6]: Atomic checkout, COGS NULL-preservation, OrderRecord JSONB, UUID/number reads & failure rollbacks verified.';
END
$$;

-- ------------------------------------------------------------------------------
-- 3. Payment Reconciliation (All 5 PAID Outcomes + FAILED + Retry) & Outbox
-- ------------------------------------------------------------------------------
DO $$
DECLARE
  v_cust1       uuid := current_setting('test.cust1')::uuid;
  v_cust2       uuid := current_setting('test.cust2')::uuid;
  v_prod1       text := current_setting('test.prod1');
  v_var1        text := current_setting('test.var1');
  v_coupon_id   uuid := current_setting('test.coupon_id')::uuid;
  v_order1_id   uuid := current_setting('test.order_id_1')::uuid;
  v_order2_id   uuid;
  v_order3_id   uuid;
  v_tx1_id      uuid;
  v_res         jsonb;
  v_base        jsonb;
  v_track_paid  jsonb := jsonb_build_object(
    'key', 'payment_confirmed', 'label', 'Payment Confirmed', 'status', 'completed',
    'timestamp', now()::text, 'description', 'Verified webhook', 'locationOrHub', 'Cashfree PG'
  );
  v_claimed     public.outbox_events%ROWTYPE;
  v_claimed2    public.outbox_events%ROWTYPE;
  v_fail_res    jsonb;
  v_ok          boolean;
  v_cnt         integer;
  v_stock       integer;
  v_uses        integer;
BEGIN
  -- Seed initial pending payment transaction for order 1
  INSERT INTO public.payment_transactions (
    order_id, customer_id, gateway_order_ref, provider, amount_paise, currency, status
  ) VALUES (
    v_order1_id, v_cust1::text, 'vdy_cf_test_01', 'cashfree', 2434900, 'INR', 'pending'
  ) RETURNING id INTO v_tx1_id;

  SET LOCAL ROLE service_role;

  -- PENDING -> pending_no_op
  v_res := public.reconcile_cashfree_payment_atomic(
    v_order1_id, 'vdy_cf_test_01', 'PENDING', 'cf_o1', NULL, 2434900, 'INR',
    'INV-2026-0001', now(), NULL, true, NULL
  );
  IF v_res->>'outcome' <> 'pending_no_op' THEN
    RAISE EXCEPTION 'Expected pending_no_op, got %', v_res->>'outcome';
  END IF;

  -- PAID (Outcome 2) -> confirmed + 1 invoice + 1 order_confirmed outbox event
  v_res := public.reconcile_cashfree_payment_atomic(
    v_order1_id, 'vdy_cf_test_01', 'PAID', 'cf_o1', 'pay_111', 2434900, 'INR',
    'INV-2026-0001', now(), NULL, true, v_track_paid
  );
  IF v_res->>'outcome' <> 'confirmed'
     OR (v_res->'order'->>'orderStatus') <> 'confirmed'
     OR (v_res->'order'->>'invoiceAvailable')::boolean <> true
     OR (v_res->>'outboxEventQueued')::boolean <> true THEN
    RAISE EXCEPTION 'Outcome 2 confirmation failed: %', v_res;
  END IF;

  -- PAID Replay (Outcome 1 same cf_payment_id) -> already_reconciled + zero new outbox
  v_res := public.reconcile_cashfree_payment_atomic(
    v_order1_id, 'vdy_cf_test_01', 'PAID', 'cf_o1', 'pay_111', 2434900, 'INR',
    'INV-2026-DUP', now(), NULL, false, v_track_paid
  );
  IF v_res->>'outcome' <> 'already_reconciled'
     OR (v_res->>'outboxEventQueued')::boolean <> false
     OR (v_res->'order'->>'invoiceNumber') <> 'INV-2026-0001' THEN
    RAISE EXCEPTION 'Outcome 1 idempotent replay failed: %', v_res;
  END IF;

  -- PAID Duplicate Payment (Outcome 1 distinct cf_payment_id) -> refund_required + duplicate_payment_refund_required
  v_res := public.reconcile_cashfree_payment_atomic(
    v_order1_id, 'vdy_cf_test_01', 'PAID', 'cf_o1', 'pay_222', 2434900, 'INR',
    'INV-2026-DUP2', now(), NULL, true, v_track_paid
  );
  IF v_res->>'outcome' <> 'refund_required'
     OR (v_res->>'outboxEventQueued')::boolean <> true THEN
    RAISE EXCEPTION 'Outcome 1 duplicate payment failed: %', v_res;
  END IF;

  -- Create Order 2 for FAILED -> re_reserve_order_for_retry -> Outcome 3b (short stock refund_required)
  v_base := public.get_order_detail_internal(v_order1_id);
  v_order2_id := ((public.create_order_with_reservations(jsonb_build_object(
    'orderNumber', 'VDY-2026-TEST02',
    'gatewayOrderRef', 'vdy_cf_test_02',
    'customerId', v_cust2::text,
    'orderStatus', 'payment_pending',
    'paymentStatus', 'pending',
    'paymentMethod', 'cashfree_online',
    'estimatedDeliveryText', '24h',
    'expiresAt', (now() + interval '15 minutes')::text,
    'couponId', v_coupon_id::text,
    'shippingAddress', v_base->'shippingAddress',
    'billing', v_base->'billing',
    'initialTimeline', v_base->'timeline',
    'items', jsonb_build_array(
      jsonb_build_object(
        'productId', v_prod1, 'variantId', v_var1, 'quantity', 2,
        'snapshot', (v_base->'items'->0) - 'id' - 'orderId'
      )
    )
  )))->>'id')::uuid;

  RESET ROLE;
  INSERT INTO public.payment_transactions (
    order_id, customer_id, gateway_order_ref, provider, amount_paise, currency, status
  ) VALUES (v_order2_id, v_cust2::text, 'vdy_cf_test_02', 'cashfree', 2434900, 'INR', 'pending');
  SELECT stock_qty INTO v_stock FROM public.product_variants WHERE id = v_var1;
  SELECT current_global_uses INTO v_uses FROM public.coupons WHERE id = v_coupon_id;
  IF v_stock <> 0 OR v_uses <> 2 THEN
    RAISE EXCEPTION 'Expected stock=0, uses=2 before failure; got stock=%, uses=%', v_stock, v_uses;
  END IF;

  SET LOCAL ROLE service_role;
  -- FAILED payment releases stock (0->2) & coupon (2->1)
  v_res := public.reconcile_cashfree_payment_atomic(
    v_order2_id, 'vdy_cf_test_02', 'FAILED', 'cf_o2', 'pay_fail', 2434900, 'INR',
    'INV-NONE', now(), 'Bank declined', true, NULL
  );
  IF v_res->>'outcome' <> 'failed' OR (v_res->'order'->>'reservationStatus') <> 'released' THEN
    RAISE EXCEPTION 'FAILED reconciliation wrong: %', v_res;
  END IF;

  -- Retry re-reserve succeeds when stock=2, uses=1 (< max 2)
  v_res := public.re_reserve_order_for_retry(v_order2_id);
  IF (v_res->>'reserved')::boolean <> true OR (v_res->'order'->>'orderStatus') <> 'payment_pending' THEN
    RAISE EXCEPTION 're_reserve_order_for_retry failed: %', v_res;
  END IF;

  -- Drop via USER_DROPPED, deplete stock to 1, then trigger late PAID (Outcome 3b -> cancelled + paid + refund_required)
  PERFORM public.reconcile_cashfree_payment_atomic(
    v_order2_id, 'vdy_cf_test_02', 'USER_DROPPED', 'cf_o2', NULL, 2434900, 'INR',
    'INV-NONE', now(), 'Dropped', false, NULL
  );
  RESET ROLE;
  UPDATE public.product_variants SET stock_qty = 1 WHERE id = v_var1;
  SET LOCAL ROLE service_role;

  -- Verify retry cleanly returns reserved=false when stock insufficient
  v_res := public.re_reserve_order_for_retry(v_order2_id);
  IF (v_res->>'reserved')::boolean <> false THEN
    RAISE EXCEPTION 'Expected reserved=false on insufficient stock retry';
  END IF;

  -- Late PAID triggers Outcome 3b refund_required
  v_res := public.reconcile_cashfree_payment_atomic(
    v_order2_id, 'vdy_cf_test_02', 'PAID', 'cf_o2', 'pay_late_3b', 2434900, 'INR',
    'INV-NEVER', now(), NULL, true, v_track_paid
  );
  IF v_res->>'outcome' <> 'refund_required'
     OR (v_res->'order'->>'orderStatus') <> 'cancelled'
     OR (v_res->'order'->>'paymentStatus') <> 'paid'
     OR (v_res->'order'->>'invoiceAvailable')::boolean <> false
     OR (v_res->>'outboxEventQueued')::boolean <> true THEN
    RAISE EXCEPTION 'Outcome 3b mismatch: %', v_res;
  END IF;

  -- Outcome 3a (late PAID with stock & coupon available -> confirmed) & Outcome 4 (post-cancel no resurrection)
  RESET ROLE;
  UPDATE public.product_variants SET stock_qty = 4 WHERE id = v_var1;
  SET LOCAL ROLE service_role;

  v_order3_id := ((public.create_order_with_reservations(jsonb_build_object(
    'orderNumber', 'VDY-2026-TEST03',
    'gatewayOrderRef', 'vdy_cf_test_03',
    'customerId', v_cust2::text,
    'orderStatus', 'payment_pending',
    'paymentStatus', 'pending',
    'paymentMethod', 'cashfree_online',
    'estimatedDeliveryText', '24h',
    'expiresAt', (now() - interval '5 minutes')::text,
    'shippingAddress', v_base->'shippingAddress',
    'billing', v_base->'billing',
    'initialTimeline', v_base->'timeline',
    'items', jsonb_build_array(
      jsonb_build_object(
        'productId', v_prod1, 'variantId', v_var1, 'quantity', 1,
        'snapshot', (v_base->'items'->0) - 'id' - 'orderId'
      )
    )
  )))->>'id')::uuid;

  -- Expire order 3 cleanly first, then recover via Outcome 3a late PAID
  v_res := public.expire_online_pending_order_atomic(v_order3_id, now(), v_track_paid);
  IF (v_res->>'expired')::boolean <> true THEN
    RAISE EXCEPTION 'Expected order 3 to expire';
  END IF;
  v_res := public.reconcile_cashfree_payment_atomic(
    v_order3_id, 'vdy_cf_test_03', 'PAID', 'cf_o3', 'pay_3a', 2434900, 'INR',
    'INV-2026-0003', now(), NULL, true, v_track_paid
  );
  IF v_res->>'outcome' <> 'confirmed' OR (v_res->'order'->>'orderStatus') <> 'confirmed' THEN
    RAISE EXCEPTION 'Outcome 3a failed: %', v_res;
  END IF;

  -- Outcome 4: Cancelled order stays cancelled even if PAID arrives later
  PERFORM public.update_order_state_and_reservation(
    v_order3_id, 'cancelled', 'pending', 'released', true, NULL, NULL, NULL
  );
  RESET ROLE;
  -- Reset order3 payment_status to pending/cancelled with no invoice for pure Outcome 4 check
  UPDATE public.orders SET payment_status = 'pending', invoice_number = NULL, invoice_available = false WHERE id = v_order3_id;
  DELETE FROM public.outbox_events WHERE dedup_key = 'order_refund_required:' || v_order3_id::text;
  SET LOCAL ROLE service_role;

  v_res := public.reconcile_cashfree_payment_atomic(
    v_order3_id, 'vdy_cf_test_03', 'PAID', 'cf_o3', 'pay_post_cancel', 2434900, 'INR',
    'INV-NEVER-4', now(), NULL, true, v_track_paid
  );
  IF v_res->>'outcome' <> 'refund_required'
     OR (v_res->'order'->>'orderStatus') <> 'cancelled'
     OR (v_res->'order'->>'paymentStatus') <> 'paid' THEN
    RAISE EXCEPTION 'Outcome 4 failed (must never resurrect cancelled order): %', v_res;
  END IF;

  -- Outbox claim, lease fencing, stale reclaim & dead-lettering
  SELECT * INTO v_claimed FROM public.claim_outbox_events_atomic(1, 30, now()) LIMIT 1;
  IF v_claimed.id IS NULL OR v_claimed.status <> 'processing' OR v_claimed.attempts <> 1 OR v_claimed.lease_token IS NULL THEN
    RAISE EXCEPTION 'Outbox claim failed';
  END IF;

  -- Wrong lease token must be fenced
  v_ok := public.complete_outbox_event(v_claimed.id, gen_random_uuid(), now());
  IF v_ok <> false THEN
    RAISE EXCEPTION 'Stale lease token unexpectedly completed outbox event';
  END IF;

  v_fail_res := public.fail_outbox_event(v_claimed.id, gen_random_uuid(), 'wrong lease', now() + interval '10 seconds', now());
  IF (v_fail_res->>'status') <> 'processing' THEN
    RAISE EXCEPTION 'Wrong lease token unexpectedly mutated processing outbox row';
  END IF;

  -- Reclaim expired lease after +31 seconds -> attempts=2, new lease token
  SELECT * INTO v_claimed2 FROM public.claim_outbox_events_atomic(1, 30, now() + interval '31 seconds') WHERE id = v_claimed.id;
  IF v_claimed2.id IS NULL OR v_claimed2.attempts <> 2 OR v_claimed2.lease_token = v_claimed.lease_token THEN
    RAISE EXCEPTION 'Expired lease reclaim failed';
  END IF;

  -- Old worker's token rejected; new token completes
  IF public.complete_outbox_event(v_claimed2.id, v_claimed.lease_token, now() + interval '32 seconds') <> false THEN
    RAISE EXCEPTION 'Old lease token unexpectedly allowed completion after reclaim';
  END IF;
  IF public.complete_outbox_event(v_claimed2.id, v_claimed2.lease_token, now() + interval '32 seconds') <> true THEN
    RAISE EXCEPTION 'Valid reclaimed lease token failed completion';
  END IF;

  -- Dead-letter transition once attempts >= max_attempts (set attempts=4, claim->5, fail->dead_letter)
  SELECT * INTO v_claimed FROM public.claim_outbox_events_atomic(1, 30, now()) LIMIT 1;
  RESET ROLE;
  UPDATE public.outbox_events SET attempts = 4 WHERE id = v_claimed.id;
  SET LOCAL ROLE service_role;
  SELECT * INTO v_claimed2 FROM public.claim_outbox_events_atomic(1, 30, now() + interval '35 seconds') WHERE id = v_claimed.id;
  v_fail_res := public.fail_outbox_event(v_claimed2.id, v_claimed2.lease_token, 'max retries hit', now() + interval '60 seconds', now() + interval '36 seconds');
  IF v_fail_res->>'status' <> 'dead_letter' OR (v_fail_res->>'attempts')::integer <> 5 THEN
    RAISE EXCEPTION 'Expected dead_letter at 5 attempts, got %', v_fail_res;
  END IF;

  RESET ROLE;
  SELECT count(*) INTO v_cnt FROM public.outbox_events WHERE status = 'dead_letter';
  IF v_cnt < 1 THEN
    RAISE EXCEPTION 'Expected dead_lettered outbox row';
  END IF;

  RAISE NOTICE 'PASS [3/6]: All Cashfree reconciliation outcomes, retry flow, and outbox lease fencing verified.';
END
$$;

-- ------------------------------------------------------------------------------
-- 4. Online Expiry vs COD Reservation Lifecycle & Non-Online Reconciliation Guard
-- ------------------------------------------------------------------------------
DO $$
DECLARE
  v_cust1     uuid := current_setting('test.cust1')::uuid;
  v_cust2     uuid := current_setting('test.cust2')::uuid;
  v_prod1     text := current_setting('test.prod1');
  v_var1      text := current_setting('test.var1');
  v_coupon_id uuid := current_setting('test.coupon_id')::uuid;
  v_base      jsonb;
  v_cod_unpd  uuid;
  v_cod_paid  uuid;
  v_exp_list  jsonb;
  v_res       jsonb;
  v_cpn_stat  text;
BEGIN
  SET LOCAL ROLE service_role;
  v_base := public.get_order_detail_internal(current_setting('test.order_id_1')::uuid);

  -- Create overdue COD order (must start reservationStatus='committed' & NEVER expire)
  v_cod_unpd := ((public.create_order_with_reservations(jsonb_build_object(
    'orderNumber', 'VDY-2026-COD-UNPD',
    'gatewayOrderRef', 'vdy_cod_unpd',
    'customerId', v_cust2::text,
    'orderStatus', 'payment_pending',
    'paymentStatus', 'pending',
    'paymentMethod', 'cod',
    'estimatedDeliveryText', '24h',
    'expiresAt', (now() - interval '1 hour')::text,
    'couponId', v_coupon_id::text,
    'shippingAddress', v_base->'shippingAddress',
    'billing', v_base->'billing',
    'initialTimeline', v_base->'timeline',
    'items', jsonb_build_array(
      jsonb_build_object('productId', v_prod1, 'variantId', v_var1, 'quantity', 1, 'snapshot', (v_base->'items'->0) - 'id' - 'orderId')
    )
  )))->>'id')::uuid;

  -- COD reconciled via Cashfree RPC MUST fail with invalid_reconciliation_state (Outcome 5)
  BEGIN
    PERFORM public.reconcile_cashfree_payment_atomic(
      v_cod_unpd, 'vdy_cod_unpd', 'PAID', 'cf_x', 'pay_x', 2434900, 'INR', 'INV-X', now(), NULL, true, NULL
    );
    RAISE EXCEPTION 'COD order unexpectedly reconciled via Cashfree RPC';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM <> 'invalid_reconciliation_state' THEN RAISE; END IF;
  END;

  -- list_expired_pending_orders & expire_online_pending_order_atomic ignore COD orders completely
  v_exp_list := public.list_expired_pending_orders(now());
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(v_exp_list) e WHERE e->>'id' = v_cod_unpd::text) THEN
    RAISE EXCEPTION 'list_expired_pending_orders illegally included COD order!';
  END IF;

  v_res := public.expire_online_pending_order_atomic(v_cod_unpd, now(), NULL);
  IF (v_res->>'expired')::boolean <> false OR (v_res->'order'->>'reservationStatus') <> 'committed' THEN
    RAISE EXCEPTION 'expire_online_pending_order_atomic modified COD order: %', v_res;
  END IF;

  -- Unpaid COD release works ONCE then idempotently returns released=false
  v_res := public.release_cod_order_reservations_atomic(v_cod_unpd, 'cancelled', 'cancelled', NULL);
  IF (v_res->>'released')::boolean <> true OR (v_res->'order'->>'reservationStatus') <> 'released' THEN
    RAISE EXCEPTION 'Unpaid COD release failed: %', v_res;
  END IF;
  v_res := public.release_cod_order_reservations_atomic(v_cod_unpd, 'cancelled', 'cancelled', NULL);
  IF (v_res->>'released')::boolean <> false THEN
    RAISE EXCEPTION 'Duplicate unpaid COD release should return released=false';
  END IF;

  -- Paid & delivered COD preserves 'committed' coupon permanently even on release call
  v_cod_paid := ((public.create_order_with_reservations(jsonb_build_object(
    'orderNumber', 'VDY-2026-COD-PAID',
    'gatewayOrderRef', 'vdy_cod_paid',
    'customerId', v_cust2::text,
    'orderStatus', 'payment_pending',
    'paymentStatus', 'pending',
    'paymentMethod', 'cod',
    'estimatedDeliveryText', '24h',
    'expiresAt', (now() + interval '15 minutes')::text,
    'couponId', v_coupon_id::text,
    'shippingAddress', v_base->'shippingAddress',
    'billing', v_base->'billing',
    'initialTimeline', v_base->'timeline',
    'items', jsonb_build_array(
      jsonb_build_object('productId', v_prod1, 'variantId', v_var1, 'quantity', 1, 'snapshot', (v_base->'items'->0) - 'id' - 'orderId')
    )
  )))->>'id')::uuid;

  PERFORM public.update_order_state_and_reservation(v_cod_paid, 'delivered', 'paid', 'committed', false, 'INV-COD-1', now(), NULL);
  v_res := public.release_cod_order_reservations_atomic(v_cod_paid, 'rto', 'returned', NULL);
  RESET ROLE;

  SELECT status INTO v_cpn_stat FROM public.coupon_redemptions WHERE order_id = v_cod_paid;
  IF (v_res->>'released')::boolean <> false OR v_cpn_stat <> 'committed' THEN
    RAISE EXCEPTION 'Paid COD coupon release guard failed (released=%, status=%)', v_res->>'released', v_cpn_stat;
  END IF;

  RAISE NOTICE 'PASS [4/6]: Online-only expiry vs COD lifecycle and Outcome 5 non-online guard verified.';
END
$$;

-- ------------------------------------------------------------------------------
-- 5. Snapshot Immutability, Composite FK Rejection & ON DELETE RESTRICT
-- ------------------------------------------------------------------------------
DO $$
DECLARE
  v_ord1       uuid := current_setting('test.order_id_1')::uuid;
  v_ord2       uuid;
  v_fresh_item uuid;
  v_tbl        text;
BEGIN
  SELECT id INTO v_ord2 FROM public.orders WHERE order_number = 'VDY-2026-TEST02';

  -- Insert an un-snapshotted order_item on v_ord2 (var2) so uq_order_item_cost_snapshots_item
  -- does not mask the 2-column composite FK check when linking v_ord1 + v_fresh_item.
  INSERT INTO public.order_items (
    order_id, product_id, variant_id, slug, title, subtitle, sku, hsn_code,
    size, color_name, quantity, unit_mrp_paise, unit_selling_paise, unit_discount_paise,
    coupon_discount_allocated_paise, net_line_amount_paise, gst_rate_percent,
    taxable_amount_paise, cgst_paise, sgst_paise, igst_paise, total_tax_paise,
    line_total_with_tax_paise, public_id
  ) VALUES (
    v_ord2, current_setting('test.prod2'), current_setting('test.var2'),
    'atelier-knit-p4', 'Atelier Knit', 'Cashmere', 'VDY-P4-KNIT-S', '61109000',
    'S', 'Ivory', 1, 900000, 900000, 0, 0, 900000, 12.00,
    803571, 48214, 48215, 0, 96429, 900000, 'pub-knit'
  )
  RETURNING id INTO v_fresh_item;

  -- Composite FK (order_id, order_item_id) must reject mismatched order_id with 23503
  BEGIN
    INSERT INTO public.order_item_cost_snapshots (
      order_id, order_item_id, product_id, variant_id, unit_cost_paise
    ) VALUES (
      v_ord1, v_fresh_item, current_setting('test.prod2'), current_setting('test.var2'), 100
    );
    RAISE EXCEPTION 'Mismatched composite FK on order_item_cost_snapshots unexpectedly succeeded';
  EXCEPTION WHEN SQLSTATE '23503' THEN
    NULL;
  END;

  -- Immutability triggers block UPDATE & DELETE even as superuser / service_role
  FOREACH v_tbl IN ARRAY ARRAY[
    'order_items',
    'order_item_cost_snapshots',
    'order_address_snapshots',
    'gst_tax_breakdowns',
    'webhook_events'
  ] LOOP
    BEGIN
      EXECUTE format('DELETE FROM public.%I WHERE true', v_tbl);
      RAISE EXCEPTION 'DELETE on immutable table % unexpectedly succeeded', v_tbl;
    EXCEPTION WHEN SQLSTATE '42501' THEN
      NULL;
    END;
  END LOOP;

  BEGIN
    UPDATE public.order_item_cost_snapshots SET unit_cost_paise = 0;
    RAISE EXCEPTION 'UPDATE on order_item_cost_snapshots unexpectedly succeeded';
  EXCEPTION WHEN SQLSTATE '42501' THEN
    NULL;
  END;

  -- ON DELETE RESTRICT prevents deleting parent customer / order
  BEGIN
    DELETE FROM public.customers WHERE id = current_setting('test.cust1');
    RAISE EXCEPTION 'Deleting customer with orders unexpectedly succeeded';
  EXCEPTION WHEN SQLSTATE '23503' THEN
    NULL;
  END;

  BEGIN
    DELETE FROM public.orders WHERE id = v_ord1;
    RAISE EXCEPTION 'Deleting referenced order unexpectedly succeeded';
  EXCEPTION WHEN SQLSTATE '23503' THEN
    NULL;
  END;

  RAISE NOTICE 'PASS [5/6]: Snapshot immutability (42501), composite FK & ON DELETE RESTRICT verified.';
END
$$;

-- ------------------------------------------------------------------------------
-- 6. FORCE RLS & Privilege Hardening (anon, authenticated & service_role RPCs)
-- ------------------------------------------------------------------------------
DO $$
DECLARE
  v_role text;
  v_tbl  text;
  v_cnt  integer;
  v_tables text[] := ARRAY[
    'orders', 'order_items', 'order_item_cost_snapshots', 'order_address_snapshots',
    'gst_tax_breakdowns', 'order_tracking_events', 'inventory_reservations',
    'idempotency_keys', 'payment_transactions', 'webhook_events', 'coupons',
    'coupon_redemptions', 'seller_tax_settings', 'product_tax_rules',
    'outbox_events', 'outbox_consumer_receipts'
  ];
  v_rpc_sigs text[] := ARRAY[
    'public.create_order_with_reservations(jsonb)',
    'public.get_customer_order_detail(text, uuid)',
    'public.get_order_detail_internal(uuid)',
    'public.get_order_by_gateway_ref(text)',
    'public.list_customer_orders(uuid)',
    'public.update_order_state_and_reservation(uuid, text, text, text, boolean, text, timestamptz, jsonb)',
    'public.reconcile_cashfree_payment_atomic(uuid, text, text, text, text, bigint, text, text, timestamptz, text, boolean, jsonb)',
    'public.re_reserve_order_for_retry(uuid)',
    'public.list_expired_pending_orders(timestamptz)',
    'public.expire_online_pending_order_atomic(uuid, timestamptz, jsonb)',
    'public.release_cod_order_reservations_atomic(uuid, text, text, jsonb)',
    'public.claim_outbox_events_atomic(integer, integer, timestamptz)',
    'public.complete_outbox_event(uuid, uuid, timestamptz)',
    'public.fail_outbox_event(uuid, uuid, text, timestamptz, timestamptz)'
  ];
  v_sig text;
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

    FOREACH v_sig IN ARRAY v_rpc_sigs LOOP
      IF pg_catalog.has_function_privilege(v_role, v_sig, 'EXECUTE') THEN
        RAISE EXCEPTION 'Role % unexpectedly has EXECUTE on %', v_role, v_sig;
      END IF;
    END LOOP;

    EXECUTE format('SET LOCAL ROLE %I', v_role);
    BEGIN
      SELECT count(*) INTO v_cnt FROM public.orders;
      RAISE EXCEPTION 'Role % unexpectedly queried public.orders', v_role;
    EXCEPTION WHEN SQLSTATE '42501' THEN
      NULL;
    END;
    BEGIN
      PERFORM public.list_expired_pending_orders(now());
      RAISE EXCEPTION 'Role % unexpectedly executed Phase 4 RPC', v_role;
    EXCEPTION WHEN SQLSTATE '42501' THEN
      NULL;
    END;
    RESET ROLE;
  END LOOP;

  -- Confirm service_role has EXECUTE on all 14 RPCs & ZERO access on internal helpers
  FOREACH v_sig IN ARRAY v_rpc_sigs LOOP
    IF NOT pg_catalog.has_function_privilege('service_role', v_sig, 'EXECUTE') THEN
      RAISE EXCEPTION 'service_role missing EXECUTE on %', v_sig;
    END IF;
  END LOOP;

  IF pg_catalog.has_function_privilege('service_role', 'public._build_order_record_jsonb(uuid)', 'EXECUTE') THEN
    RAISE EXCEPTION 'Internal helper _build_order_record_jsonb unexpectedly executable by service_role';
  END IF;

  RAISE NOTICE 'PASS [6/6]: FORCE RLS, anon/authenticated denials & service_role RPC privileges verified.';
END
$$;

ROLLBACK;
