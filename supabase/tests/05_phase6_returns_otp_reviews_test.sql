-- ==============================================================================
-- VIDEYA — Phase 6 (Stage 5) Comprehensive Verification Test Suite
-- File: supabase/tests/05_phase6_returns_otp_reviews_test.sql
--
-- Runs inside a single rolled-back transaction so all test fixtures leave zero
-- leftover rows. Covers all 13 Phase 6 tables, all 11 RPCs, Stage 4 RESTOCK &
-- Finance/Dashboard integration, return_policy_configs unconfigured/singleton
-- invariants, Delivery OTP lock & lifecycle invariants, review withdrawal +
-- resubmission, FORCE RLS, and append-only/cascade immutability protections.
-- ==============================================================================

\set ON_ERROR_STOP on

BEGIN;

-- ------------------------------------------------------------------------------
-- 1. Schema Metadata: 13 Tables, FORCE RLS, TEXT Customer/Admin FKs, Partial Index & 11 RPCs
-- ------------------------------------------------------------------------------
DO $$
DECLARE
  v_missing   text[];
  v_bad_types text[];
  v_rpc_sigs  text[] := ARRAY[
    'public.create_return_request_atomic(jsonb)',
    'public.transition_return_request_atomic(uuid, text, text, text, jsonb, jsonb, jsonb)',
    'public.schedule_return_pickup_atomic(uuid, jsonb, jsonb)',
    'public.update_return_pickup_status_atomic(uuid, text, text, jsonb)',
    'public.record_return_qc_atomic(uuid, text, text, text, jsonb, jsonb)',
    'public.restock_return_items_atomic(uuid, timestamptz, jsonb)',
    'public.initiate_return_refund_atomic(uuid, text, jsonb, jsonb)',
    'public.reconcile_return_refund_atomic(uuid, text, jsonb, jsonb)',
    'public.issue_delivery_otp_atomic(uuid, text, text, text, text, integer, timestamptz)',
    'public.verify_delivery_otp_atomic(text, uuid, text, timestamptz, text, jsonb, jsonb)',
    'public.moderate_product_review_atomic(text, uuid, text, text, text, text, text, uuid, text, text, jsonb, uuid, timestamptz, jsonb)'
  ];
  v_sig       text;
  v_secdef    boolean;
  v_owner     text;
BEGIN
  -- 1a. All 13 tables exist with ENABLE + FORCE ROW LEVEL SECURITY
  SELECT array_agg(t)
    INTO v_missing
    FROM unnest(ARRAY[
      'return_policy_configs',
      'return_requests',
      'return_items',
      'return_timeline_events',
      'return_pickups',
      'return_refunds',
      'delivery_otp_challenges',
      'delivery_verification_events',
      'product_reviews',
      'review_media',
      'review_reports',
      'review_official_responses',
      'review_moderation_history'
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
    RAISE EXCEPTION 'Missing Phase 6 tables or FORCE RLS disabled: %', v_missing;
  END IF;

  -- 1b. Mandatory Stage 1/2 TEXT columns
  SELECT array_agg(tbl || '.' || col || ':' || c.data_type)
    INTO v_bad_types
    FROM (
      VALUES
        ('return_requests', 'customer_id'),
        ('return_requests', 'inspected_by_admin_id'),
        ('return_items', 'product_id'),
        ('return_items', 'variant_id'),
        ('return_refunds', 'initiated_by_admin_id'),
        ('delivery_otp_challenges', 'customer_id'),
        ('product_reviews', 'customer_id'),
        ('product_reviews', 'product_id'),
        ('review_reports', 'reporter_customer_id'),
        ('review_reports', 'resolved_by_admin_id'),
        ('review_official_responses', 'author_id'),
        ('review_moderation_history', 'actor_id')
    ) AS req(tbl, col)
    JOIN information_schema.columns c
      ON c.table_schema = 'public'
     AND c.table_name = req.tbl
     AND c.column_name = req.col
   WHERE c.data_type <> 'text';

  IF v_bad_types IS NOT NULL THEN
    RAISE EXCEPTION 'Stage 1/2 TEXT FK compatibility failed: %', v_bad_types;
  END IF;

  -- 1c. Mandatory Stage 3/5 UUID columns
  SELECT array_agg(tbl || '.' || col || ':' || c.data_type)
    INTO v_bad_types
    FROM (
      VALUES
        ('return_requests', 'id'),
        ('return_requests', 'order_id'),
        ('return_items', 'order_item_id'),
        ('product_reviews', 'order_id'),
        ('product_reviews', 'order_item_id')
    ) AS req(tbl, col)
    JOIN information_schema.columns c
      ON c.table_schema = 'public'
     AND c.table_name = req.tbl
     AND c.column_name = req.col
   WHERE c.data_type <> 'uuid';

  IF v_bad_types IS NOT NULL THEN
    RAISE EXCEPTION 'Stage 3 UUID compatibility failed: %', v_bad_types;
  END IF;

  -- 1d. Partial unique index on product_reviews (active only) & NO unconditional unique on (order_item_id)
  IF NOT EXISTS (
    SELECT 1
      FROM pg_indexes
     WHERE schemaname = 'public'
       AND tablename = 'product_reviews'
       AND indexname = 'uq_product_reviews_active_order_item'
       AND indexdef LIKE '%(order_item_id) WHERE (withdrawn_at IS NULL)%'
  ) THEN
    RAISE EXCEPTION 'Missing partial unique index uq_product_reviews_active_order_item';
  END IF;

  IF EXISTS (
    SELECT 1
      FROM pg_constraint con
      JOIN pg_class rel ON rel.oid = con.conrelid
      JOIN pg_namespace n ON n.oid = rel.relnamespace
     WHERE n.nspname = 'public'
       AND rel.relname = 'product_reviews'
       AND con.contype = 'u'
  ) THEN
    RAISE EXCEPTION 'Unexpected unconditional UNIQUE constraint present on public.product_reviews';
  END IF;

  -- 1e. Required partial unique indexes on policy, returns, refunds, delivery OTP
  IF NOT EXISTS (
    SELECT 1 FROM pg_indexes
     WHERE schemaname = 'public'
       AND indexname IN (
         'uq_return_policy_configs_one_active',
         'uq_return_requests_order_idempotency',
         'uq_return_requests_customer_idempotency',
         'uq_return_refunds_one_active_per_return',
         'uq_delivery_otp_one_active_per_order'
       )
    HAVING COUNT(*) = 5
  ) THEN
    RAISE EXCEPTION 'One or more required Phase 6 partial unique indexes are missing';
  END IF;

  -- 1f. Verify all 11 RPCs exist with exact SECURITY DEFINER + postgres owner
  FOREACH v_sig IN ARRAY v_rpc_sigs LOOP
    SELECT p.prosecdef, pg_get_userbyid(p.proowner)
      INTO v_secdef, v_owner
      FROM pg_proc p
     WHERE p.oid = v_sig::regprocedure;

    IF NOT COALESCE(v_secdef, false) OR v_owner <> 'postgres' THEN
      RAISE EXCEPTION 'RPC % security hardening invalid (secdef=%, owner=%)', v_sig, v_secdef, v_owner;
    END IF;
  END LOOP;

  RAISE NOTICE 'PASS [1/7]: All 13 Phase 6 tables, FORCE RLS, TEXT/UUID FKs, partial indexes & 11 RPCs verified.';
END
$$;

-- ------------------------------------------------------------------------------
-- 2. Return Policy Configuration & Shared Text/UUID Fixtures
-- ------------------------------------------------------------------------------
DO $$
DECLARE
  v_active_cnt integer;
  v_cust_text  text := 'cust-s5-alpha-01';
  v_cust_other text := 'cust-s5-beta-02';
  v_auth_a     uuid := gen_random_uuid();
  v_auth_b     uuid := gen_random_uuid();
  v_auth_adm   uuid := gen_random_uuid();
  v_prod_ret   text := 'prod-s5-coat';
  v_var_ret    text := 'var-s5-coat-m';
  v_prod_acc   text := 'prod-s5-scarf';
  v_var_acc    text := 'var-s5-scarf-m';
BEGIN
  -- 2a. Initially zero active policies (preserves production 503 RETURN_POLICY_NOT_CONFIGURED)
  SELECT COUNT(*)::integer
    INTO v_active_cnt
    FROM public.return_policy_configs
   WHERE is_active = true;

  IF v_active_cnt <> 0 THEN
    RAISE EXCEPTION 'Expected 0 default active return_policy_configs rows (got %)', v_active_cnt;
  END IF;

  -- Multiple inactive rows are allowed, only 1 active row permitted
  INSERT INTO public.return_policy_configs (is_active, return_window_days)
  VALUES (false, 15), (false, 20), (true, 30);

  BEGIN
    INSERT INTO public.return_policy_configs (is_active, return_window_days)
    VALUES (true, 7);
    RAISE EXCEPTION 'Duplicate active return_policy_configs row unexpectedly succeeded';
  EXCEPTION WHEN SQLSTATE '23505' THEN
    NULL;
  END;

  -- Shared fixtures using explicit TEXT customer/admin IDs ('cust-...', 'adm-...')
  INSERT INTO auth.users (id, email)
  VALUES
    (v_auth_a, 'cust-s5-a@videya.test'),
    (v_auth_b, 'cust-s5-b@videya.test'),
    (v_auth_adm, 'admin-s5-mod@videya.test');

  INSERT INTO public.customers (id, auth_user_id, full_name, email, mobile, accepted_terms_at)
  VALUES
    (v_cust_text, v_auth_a, 'Aarav Sharma', 'cust-s5-a@videya.test', '+919810000101', now()),
    (v_cust_other, v_auth_b, 'Isha Verma', 'cust-s5-b@videya.test', '+919810000102', now());

  INSERT INTO public.admin_staff (id, auth_user_id, name, email, role, active)
  VALUES ('adm-s5-staff-01', v_auth_adm, 'Kavya Admin', 'admin-s5-mod@videya.test', 'OWNER', true)
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.categories (id, slug, name, sort_order, active)
  VALUES
    ('cat-s5-outer', 'outerwear', 'Outerwear', 1, true),
    ('cat-s5-acc', 'accessories', 'Accessories', 2, true)
  ON CONFLICT (slug) DO NOTHING;

  INSERT INTO public.products (
    id, slug, sku_prefix, title, subtitle, fabric_spec, category, price_inr, cost_price_inr, status, hsn_code, gst_rate_percent
  ) VALUES
    (v_prod_ret, 's5-melton-coat', 'VDY-S5-COAT', 'S5 Melton Overcoat', 'Italian Wool', 'Wool', 'outerwear', 4000, 1800, 'published', '62019300', 12.00),
    (v_prod_acc, 's5-cashmere-scarf', 'VDY-S5-SCRF', 'S5 Cashmere Scarf', 'Accessory', 'Cashmere', 'accessories', 2000, NULL, 'published', '62149000', 5.00);

  INSERT INTO public.product_variants (
    id, product_id, sku, size, color_name, color_hex, stock_qty, low_stock_threshold, active
  ) VALUES
    (v_var_ret, v_prod_ret, 'VDY-S5-COAT-M', 'M', 'Obsidian', '#111111', 10, 2, true),
    (v_var_acc, v_prod_acc, 'VDY-S5-SCRF-M', 'M', 'Ivory', '#F5F5DC', 10, 2, true);

  PERFORM set_config('test.s5_cust1', v_cust_text, true);
  PERFORM set_config('test.s5_cust2', v_cust_other, true);
  PERFORM set_config('test.s5_adm1', 'adm-s5-staff-01', true);
  PERFORM set_config('test.s5_prod1', v_prod_ret, true);
  PERFORM set_config('test.s5_var1', v_var_ret, true);
  PERFORM set_config('test.s5_prod2', v_prod_acc, true);
  PERFORM set_config('test.s5_var2', v_var_acc, true);

  RAISE NOTICE 'PASS [2/7]: return_policy_configs unconfigured check & active singleton verified.';
END
$$;

-- ------------------------------------------------------------------------------
-- 3. Returns Workflow: Quantity Locks, Pickup Retry, Stale Webhook, QC, RESTOCK & Refunds
-- ------------------------------------------------------------------------------
DO $$
DECLARE
  v_cust1         text := current_setting('test.s5_cust1');
  v_adm1          text := current_setting('test.s5_adm1');
  v_prod1         text := current_setting('test.s5_prod1');
  v_var1          text := current_setting('test.s5_var1');
  v_ord_deliv     uuid;
  v_oi_deliv      uuid;
  v_ord_ship      uuid;
  v_oi_ship       uuid;
  v_ord_standalone uuid;
  v_oi_standalone uuid;
  v_ret1_res      jsonb;
  v_ret1_replay   jsonb;
  v_ret1_id       uuid;
  v_ret1_item_id  uuid;
  v_ret1_doc      jsonb;
  v_ret2_id       uuid;
  v_ret2_item_id  uuid;
  v_ret3_res      jsonb;
  v_ret3_id       uuid;
  v_ret3_item_id  uuid;
  v_stock_now     integer;
  v_restock_res   jsonb;
BEGIN
  -- Create delivered paid Cashfree order (qty=3, variant stock 10 -> 7)
  v_ord_deliv := (public.create_order_with_reservations(jsonb_build_object(
    'orderNumber', 'VDY-S5-RET-01', 'gatewayOrderRef', 'gw-s5-ret-01',
    'customerId', v_cust1, 'orderStatus', 'delivered', 'paymentStatus', 'paid', 'paymentMethod', 'cashfree_online',
    'estimatedDeliveryText', 'Delivered', 'expiresAt', (now() + interval '1 day')::text, 'couponId', NULL,
    'shippingAddress', jsonb_build_object(
      'id', 'addr-1', 'fullName', 'Aarav Sharma', 'mobileNumber', '9810000101',
      'houseFlatNumber', '12', 'streetArea', 'GK-1', 'city', 'New Delhi',
      'state', 'Delhi', 'pinCode', '110048', 'country', 'India', 'addressType', 'Home', 'isDefault', true
    ),
    'billing', jsonb_build_object(
      'currency', 'INR', 'productSubtotalPaise', 1200000, 'productDiscountPaise', 0,
      'couponCode', NULL, 'couponDiscountPaise', 0, 'deliveryFeePaise', 10000,
      'packagingFeePaise', 0, 'otherFeePaise', 0, 'taxableAmountPaise', 1071429,
      'cgstPaise', 64285, 'sgstPaise', 64286, 'igstPaise', 0, 'roundingAdjustmentInr', 0,
      'taxInclusive', true, 'taxMode', 'intra_state_cgst_sgst', 'sellerState', 'Delhi',
      'sellerGstin', '07AAACV1234F1Z5', 'supplyState', 'Delhi', 'finalPayablePaise', 1210000, 'finalPayableInr', 12100
    ),
    'items', jsonb_build_array(jsonb_build_object(
      'productId', v_prod1, 'variantId', v_var1, 'quantity', 3,
      'snapshot', jsonb_build_object(
        'slug', 's5-melton-coat', 'title', 'S5 Melton Overcoat', 'subtitle', 'Italian Wool',
        'sku', 'VDY-S5-COAT-M', 'hsnCode', '62019300', 'size', 'M', 'colorName', 'Obsidian',
        'quantity', 3, 'unitMrpPaise', 400000, 'unitSellingPaise', 400000, 'unitDiscountPaise', 0,
        'couponDiscountAllocatedPaise', 0, 'netLineAmountPaise', 1200000, 'gstRatePercent', 12,
        'taxableAmountPaise', 1071429, 'cgstPaise', 64285, 'sgstPaise', 64286, 'igstPaise', 0,
        'totalTaxPaise', 128571, 'lineTotalWithTaxPaise', 1200000, 'publicId', 'front'
      )
    )),
    'timeline', '[]'::jsonb
  ))->>'id')::uuid;

  SELECT oi.id INTO v_oi_deliv FROM public.order_items oi WHERE oi.order_id = v_ord_deliv LIMIT 1;

  -- Undelivered shipped order (qty=1, variant stock 7 -> 6)
  v_ord_ship := (public.create_order_with_reservations(jsonb_build_object(
    'orderNumber', 'VDY-S5-SHIP-01', 'gatewayOrderRef', 'gw-s5-ship-01',
    'customerId', v_cust1, 'orderStatus', 'shipped', 'paymentStatus', 'paid', 'paymentMethod', 'cashfree_online',
    'estimatedDeliveryText', 'Shipped', 'expiresAt', (now() + interval '1 day')::text, 'couponId', NULL,
    'shippingAddress', jsonb_build_object(
      'id', 'addr-1', 'fullName', 'Aarav Sharma', 'mobileNumber', '9810000101',
      'houseFlatNumber', '12', 'streetArea', 'GK-1', 'city', 'New Delhi',
      'state', 'Delhi', 'pinCode', '110048', 'country', 'India', 'addressType', 'Home', 'isDefault', true
    ),
    'billing', jsonb_build_object(
      'currency', 'INR', 'productSubtotalPaise', 400000, 'productDiscountPaise', 0,
      'couponCode', NULL, 'couponDiscountPaise', 0, 'deliveryFeePaise', 0,
      'packagingFeePaise', 0, 'otherFeePaise', 0, 'taxableAmountPaise', 357143,
      'cgstPaise', 21428, 'sgstPaise', 21429, 'igstPaise', 0, 'roundingAdjustmentInr', 0,
      'taxInclusive', true, 'taxMode', 'intra_state_cgst_sgst', 'sellerState', 'Delhi',
      'sellerGstin', '07AAACV1234F1Z5', 'supplyState', 'Delhi', 'finalPayablePaise', 400000, 'finalPayableInr', 4000
    ),
    'items', jsonb_build_array(jsonb_build_object(
      'productId', v_prod1, 'variantId', v_var1, 'quantity', 1,
      'snapshot', jsonb_build_object(
        'slug', 's5-melton-coat', 'title', 'S5 Melton Overcoat', 'subtitle', 'Italian Wool',
        'sku', 'VDY-S5-COAT-M', 'hsnCode', '62019300', 'size', 'M', 'colorName', 'Obsidian',
        'quantity', 1, 'unitMrpPaise', 400000, 'unitSellingPaise', 400000, 'unitDiscountPaise', 0,
        'couponDiscountAllocatedPaise', 0, 'netLineAmountPaise', 400000, 'gstRatePercent', 12,
        'taxableAmountPaise', 357143, 'cgstPaise', 21428, 'sgstPaise', 21429, 'igstPaise', 0,
        'totalTaxPaise', 42857, 'lineTotalWithTaxPaise', 400000, 'publicId', 'front'
      )
    )),
    'timeline', '[]'::jsonb
  ))->>'id')::uuid;

  SELECT oi.id INTO v_oi_ship FROM public.order_items oi WHERE oi.order_id = v_ord_ship LIMIT 1;

  -- Second delivered order for standalone RPC restock + sync SUCCESS refund (qty=1, stock 6 -> 5)
  v_ord_standalone := (public.create_order_with_reservations(jsonb_build_object(
    'orderNumber', 'VDY-S5-RET-02', 'gatewayOrderRef', 'gw-s5-ret-02',
    'customerId', v_cust1, 'orderStatus', 'delivered', 'paymentStatus', 'paid', 'paymentMethod', 'cashfree_online',
    'estimatedDeliveryText', 'Delivered', 'expiresAt', (now() + interval '1 day')::text, 'couponId', NULL,
    'shippingAddress', jsonb_build_object(
      'id', 'addr-1', 'fullName', 'Aarav Sharma', 'mobileNumber', '9810000101',
      'houseFlatNumber', '12', 'streetArea', 'GK-1', 'city', 'New Delhi',
      'state', 'Delhi', 'pinCode', '110048', 'country', 'India', 'addressType', 'Home', 'isDefault', true
    ),
    'billing', jsonb_build_object(
      'currency', 'INR', 'productSubtotalPaise', 400000, 'productDiscountPaise', 0,
      'couponCode', NULL, 'couponDiscountPaise', 0, 'deliveryFeePaise', 0,
      'packagingFeePaise', 0, 'otherFeePaise', 0, 'taxableAmountPaise', 357143,
      'cgstPaise', 21428, 'sgstPaise', 21429, 'igstPaise', 0, 'roundingAdjustmentInr', 0,
      'taxInclusive', true, 'taxMode', 'intra_state_cgst_sgst', 'sellerState', 'Delhi',
      'sellerGstin', '07AAACV1234F1Z5', 'supplyState', 'Delhi', 'finalPayablePaise', 400000, 'finalPayableInr', 4000
    ),
    'items', jsonb_build_array(jsonb_build_object(
      'productId', v_prod1, 'variantId', v_var1, 'quantity', 1,
      'snapshot', jsonb_build_object(
        'slug', 's5-melton-coat', 'title', 'S5 Melton Overcoat', 'subtitle', 'Italian Wool',
        'sku', 'VDY-S5-COAT-M', 'hsnCode', '62019300', 'size', 'M', 'colorName', 'Obsidian',
        'quantity', 1, 'unitMrpPaise', 400000, 'unitSellingPaise', 400000, 'unitDiscountPaise', 0,
        'couponDiscountAllocatedPaise', 0, 'netLineAmountPaise', 400000, 'gstRatePercent', 12,
        'taxableAmountPaise', 357143, 'cgstPaise', 21428, 'sgstPaise', 21429, 'igstPaise', 0,
        'totalTaxPaise', 42857, 'lineTotalWithTaxPaise', 400000, 'publicId', 'front'
      )
    )),
    'timeline', '[]'::jsonb
  ))->>'id')::uuid;

  SELECT oi.id INTO v_oi_standalone FROM public.order_items oi WHERE oi.order_id = v_ord_standalone LIMIT 1;

  -- 3a. Undelivered order return blocked
  BEGIN
    PERFORM public.create_return_request_atomic(jsonb_build_object(
      'returnNumber', 'RET-BAD-01', 'orderId', v_ord_ship::text, 'orderNumber', 'VDY-S5-SHIP-01',
      'customerId', v_cust1, 'customerName', 'Aarav Sharma', 'requestType', 'return', 'reason', 'size_fit',
      'customerNote', 'Too big', 'evidenceUrls', '[]'::jsonb,
      'items', jsonb_build_array(jsonb_build_object(
        'orderItemId', v_oi_ship::text, 'productId', v_prod1, 'variantId', v_var1,
        'sku', 'VDY-S5-COAT-M', 'title', 'S5 Melton Overcoat', 'size', 'M', 'colorName', 'Obsidian',
        'category', 'outerwear', 'purchasedQty', 1, 'requestedQty', 1,
        'lineTotalWithTaxPaise', 400000, 'taxableAmountPaise', 357143,
        'cgstPaise', 21428, 'sgstPaise', 21429, 'igstPaise', 0, 'totalTaxPaise', 42857, 'requestedExchangeSize', NULL
      )),
      'initialEvent', jsonb_build_object(
        'id', 'ret-ev-bad1', 'timestampIst', now()::text, 'status', 'Requested',
        'actorType', 'customer', 'actorId', v_cust1, 'actorName', 'Aarav', 'note', 'Req'
      )
    ));
    RAISE EXCEPTION 'Return on undelivered order unexpectedly succeeded';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM NOT LIKE '%order_not_delivered%' THEN
      RAISE EXCEPTION 'Unexpected error on undelivered return: %', SQLERRM;
    END IF;
  END;

  -- 3b. Valid partial return (qty=2 of 3) + prefixed ret-ev-... timeline event ID
  v_ret1_res := public.create_return_request_atomic(jsonb_build_object(
    'returnNumber', 'RET-S5-01', 'orderId', v_ord_deliv::text, 'orderNumber', 'VDY-S5-RET-01',
    'customerId', v_cust1, 'customerName', 'Aarav Sharma', 'requestType', 'return', 'reason', 'defective_damaged',
    'customerNote', 'Seam loose on two coats', 'evidenceUrls', jsonb_build_array('https://cdn.example.com/ev1.jpg'),
    'idempotencyKey', 'idem-s5-ret-1',
    'items', jsonb_build_array(jsonb_build_object(
      'orderItemId', v_oi_deliv::text, 'productId', v_prod1, 'variantId', v_var1,
      'sku', 'VDY-S5-COAT-M', 'title', 'S5 Melton Overcoat', 'size', 'M', 'colorName', 'Obsidian',
      'category', 'outerwear', 'purchasedQty', 3, 'requestedQty', 2,
      'lineTotalWithTaxPaise', 1200000, 'taxableAmountPaise', 1071429,
      'cgstPaise', 64285, 'sgstPaise', 64286, 'igstPaise', 0, 'totalTaxPaise', 128571, 'requestedExchangeSize', NULL
    )),
    'initialEvent', jsonb_build_object(
      'id', 'ret-ev-1234abcd', 'timestampIst', '2026-12-06T10:00:00+05:30', 'status', 'Requested',
      'actorType', 'customer', 'actorId', v_cust1, 'actorName', 'Aarav Sharma', 'note', 'Submitted partial return'
    )
  ));

  IF (v_ret1_res->>'replayed')::boolean <> false THEN
    RAISE EXCEPTION 'Expected replayed=false on initial return creation';
  END IF;
  v_ret1_id := (v_ret1_res->'record'->>'id')::uuid;
  v_ret1_item_id := (v_ret1_res->'record'->'items'->0->>'id')::uuid;

  -- Idempotent replay & cross-order idempotency conflict
  v_ret1_replay := public.create_return_request_atomic(jsonb_build_object(
    'returnNumber', 'RET-S5-01-DUP', 'orderId', v_ord_deliv::text, 'orderNumber', 'VDY-S5-RET-01',
    'customerId', v_cust1, 'customerName', 'Aarav Sharma', 'requestType', 'return', 'reason', 'defective_damaged',
    'customerNote', 'Retry', 'evidenceUrls', '[]'::jsonb, 'idempotencyKey', 'idem-s5-ret-1',
    'items', jsonb_build_array(jsonb_build_object('orderItemId', v_oi_deliv::text, 'requestedQty', 2)),
    'initialEvent', jsonb_build_object(
      'id', 'ret-ev-9999', 'timestampIst', now()::text, 'status', 'Requested',
      'actorType', 'customer', 'actorId', v_cust1, 'actorName', 'Aarav', 'note', 'Retry'
    )
  ));
  IF (v_ret1_replay->>'replayed')::boolean <> true OR (v_ret1_replay->'record'->>'id')::uuid <> v_ret1_id THEN
    RAISE EXCEPTION 'Expected idempotent replay for return 1: %', v_ret1_replay;
  END IF;

  BEGIN
    PERFORM public.create_return_request_atomic(jsonb_build_object(
      'returnNumber', 'RET-S5-CONFLICT', 'orderId', v_ord_standalone::text, 'orderNumber', 'VDY-S5-RET-02',
      'customerId', v_cust1, 'customerName', 'Aarav Sharma', 'requestType', 'return', 'reason', 'size_fit',
      'customerNote', 'Cross-order idem', 'evidenceUrls', '[]'::jsonb, 'idempotencyKey', 'idem-s5-ret-1',
      'items', jsonb_build_array(jsonb_build_object('orderItemId', v_oi_standalone::text, 'requestedQty', 1)),
      'initialEvent', jsonb_build_object(
        'id', 'ret-ev-x', 'timestampIst', now()::text, 'status', 'Requested',
        'actorType', 'customer', 'actorId', v_cust1, 'actorName', 'Aarav', 'note', 'Conflict'
      )
    ));
    RAISE EXCEPTION 'Reusing idempotency key on different order unexpectedly succeeded';
  EXCEPTION WHEN SQLSTATE '23505' THEN
    NULL;
  END;

  -- Cumulative quantity exceeding purchased_qty (2 active + 2 new > 3) rejected
  BEGIN
    PERFORM public.create_return_request_atomic(jsonb_build_object(
      'returnNumber', 'RET-S5-OVER', 'orderId', v_ord_deliv::text, 'orderNumber', 'VDY-S5-RET-01',
      'customerId', v_cust1, 'customerName', 'Aarav Sharma', 'requestType', 'return', 'reason', 'size_fit',
      'customerNote', 'Over qty', 'evidenceUrls', '[]'::jsonb,
      'items', jsonb_build_array(jsonb_build_object('orderItemId', v_oi_deliv::text, 'requestedQty', 2)),
      'initialEvent', jsonb_build_object(
        'id', 'ret-ev-over', 'timestampIst', now()::text, 'status', 'Requested',
        'actorType', 'customer', 'actorId', v_cust1, 'actorName', 'Aarav', 'note', 'Over'
      )
    ));
    RAISE EXCEPTION 'Over-quantity return unexpectedly succeeded';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM NOT LIKE '%return_quantity_exceeded%' THEN
      RAISE EXCEPTION 'Unexpected error on over-quantity return: %', SQLERRM;
    END IF;
  END;

  -- Create secondary return for remaining qty=1 -> Reject -> verify qty=1 freed again
  v_ret2_id := ((public.create_return_request_atomic(jsonb_build_object(
    'returnNumber', 'RET-S5-REJ', 'orderId', v_ord_deliv::text, 'orderNumber', 'VDY-S5-RET-01',
    'customerId', v_cust1, 'customerName', 'Aarav Sharma', 'requestType', 'exchange', 'reason', 'size_fit',
    'customerNote', 'Exchange L', 'evidenceUrls', '[]'::jsonb,
    'items', jsonb_build_array(jsonb_build_object('orderItemId', v_oi_deliv::text, 'requestedQty', 1, 'requestedExchangeSize', 'L')),
    'initialEvent', jsonb_build_object(
      'id', 'ret-ev-rej1', 'timestampIst', now()::text, 'status', 'Requested',
      'actorType', 'customer', 'actorId', v_cust1, 'actorName', 'Aarav', 'note', 'Req exchange'
    )
  )))->'record'->>'id')::uuid;

  PERFORM public.transition_return_request_atomic(
    v_ret2_id, 'Requested', 'Rejected', 'Exchange disabled for promo batch', NULL, NULL,
    jsonb_build_object('id', 'ret-ev-rej2', 'timestampIst', now()::text, 'status', 'Rejected', 'actorType', 'admin', 'actorId', v_adm1, 'actorName', 'Kavya Admin', 'note', 'Rejected')
  );

  -- 3c. Transition ret1: Requested -> Approved (status conflict check first)
  BEGIN
    PERFORM public.transition_return_request_atomic(
      v_ret1_id, 'Approved', 'Pickup Scheduled', NULL, NULL, NULL,
      jsonb_build_object('id', 'ret-ev-badtr', 'timestampIst', now()::text, 'status', 'Pickup Scheduled', 'actorType', 'admin', 'actorId', v_adm1, 'actorName', 'Kavya Admin', 'note', 'Conflict')
    );
    RAISE EXCEPTION 'Status conflict check did not fail';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM NOT LIKE '%return_status_conflict%' THEN
      RAISE EXCEPTION 'Expected return_status_conflict, got: %', SQLERRM;
    END IF;
  END;

  v_ret1_doc := public.transition_return_request_atomic(
    v_ret1_id, 'Requested', 'Approved', NULL, jsonb_build_object(v_ret1_item_id::text, 2), NULL,
    jsonb_build_object('id', 'ret-ev-app1', 'timestampIst', now()::text, 'status', 'Approved', 'actorType', 'admin', 'actorId', v_adm1, 'actorName', 'Kavya Admin', 'note', 'Approved qty 2')
  );
  IF (v_ret1_doc->'items'->0->>'approved_qty')::integer <> 2 THEN
    RAISE EXCEPTION 'Expected approved_qty=2, got: %', v_ret1_doc;
  END IF;

  -- Schedule pickup -> simulate courier 'failed' -> retry schedule_return_pickup_atomic cleanly!
  PERFORM public.schedule_return_pickup_atomic(
    v_ret1_id,
    jsonb_build_object(
      'id', gen_random_uuid()::text, 'provider', 'shiprocket', 'providerPickupId', 'SR-PK-1',
      'awbCode', 'AWB-RET-S5-1', 'trackingUrl', 'https://sr/1', 'courierName', 'Delhivery',
      'status', 'scheduled', 'scheduledAtIst', now()::text, 'updatedAtIst', now()::text
    ),
    jsonb_build_object('id', 'ret-ev-pk1', 'timestampIst', now()::text, 'status', 'Pickup Scheduled', 'actorType', 'admin', 'actorId', v_adm1, 'actorName', 'Kavya Admin', 'note', 'Pickup 1')
  );

  -- Cannot overwrite non-failed active pickup
  BEGIN
    PERFORM public.schedule_return_pickup_atomic(
      v_ret1_id,
      jsonb_build_object(
        'id', gen_random_uuid()::text, 'provider', 'shiprocket', 'providerPickupId', 'SR-PK-DUP',
        'awbCode', 'AWB-RET-S5-DUP', 'trackingUrl', 'https://sr/dup', 'courierName', 'BlueDart',
        'status', 'scheduled', 'scheduledAtIst', now()::text, 'updatedAtIst', now()::text
      ),
      jsonb_build_object('id', 'ret-ev-pkdup', 'timestampIst', now()::text, 'status', 'Pickup Scheduled', 'actorType', 'admin', 'actorId', v_adm1, 'actorName', 'Kavya Admin', 'note', 'Dup')
    );
    RAISE EXCEPTION 'Active pickup overwrite unexpectedly succeeded';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM NOT LIKE '%invalid_return_transition%' THEN
      RAISE EXCEPTION 'Expected invalid_return_transition on active pickup overwrite, got: %', SQLERRM;
    END IF;
  END;

  -- Mark pickup 'failed' (with NULL p_next_return_status & NULL p_event matching ReturnsService), then retry with new AWB
  PERFORM public.update_return_pickup_status_atomic(v_ret1_id, 'failed', NULL, NULL);
  v_ret1_doc := public.schedule_return_pickup_atomic(
    v_ret1_id,
    jsonb_build_object(
      'id', gen_random_uuid()::text, 'provider', 'shiprocket', 'providerPickupId', 'SR-PK-2',
      'awbCode', 'AWB-RET-S5-2', 'trackingUrl', 'https://sr/2', 'courierName', 'BlueDart',
      'status', 'scheduled', 'scheduledAtIst', now()::text, 'updatedAtIst', now()::text
    ),
    jsonb_build_object('id', 'ret-ev-pk2', 'timestampIst', now()::text, 'status', 'Pickup Scheduled', 'actorType', 'admin', 'actorId', v_adm1, 'actorName', 'Kavya Admin', 'note', 'Retry pickup 2')
  );
  IF (v_ret1_doc->'pickup'->>'awb_code') <> 'AWB-RET-S5-2' THEN
    RAISE EXCEPTION 'Failed pickup retry upsert did not update AWB: %', v_ret1_doc->'pickup';
  END IF;

  -- Courier webhook: in_transit -> delivered_to_warehouse (moves return to Received), then stale rejected
  PERFORM public.update_return_pickup_status_atomic(
    v_ret1_id, 'in_transit', 'In Transit',
    jsonb_build_object('id', 'ret-ev-tr', 'timestampIst', now()::text, 'status', 'In Transit', 'actorType', 'courier', 'actorId', 'shiprocket', 'actorName', 'BlueDart', 'note', 'Picked up')
  );
  PERFORM public.update_return_pickup_status_atomic(
    v_ret1_id, 'delivered_to_warehouse', 'Received',
    jsonb_build_object('id', 'ret-ev-rc', 'timestampIst', now()::text, 'status', 'Received', 'actorType', 'courier', 'actorId', 'shiprocket', 'actorName', 'BlueDart', 'note', 'At hub')
  );
  BEGIN
    PERFORM public.update_return_pickup_status_atomic(v_ret1_id, 'failed', NULL, NULL);
    RAISE EXCEPTION 'Stale courier webhook was not rejected';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM NOT LIKE '%stale_pickup_webhook%' THEN
      RAISE EXCEPTION 'Expected stale_pickup_webhook, got: %', SQLERRM;
    END IF;
  END;

  -- Transition Received -> Inspection Pending -> QC Inspection (invalid qty over received rejected first)
  PERFORM public.transition_return_request_atomic(
    v_ret1_id, 'Received', 'Inspection Pending', NULL, NULL, jsonb_build_object(v_ret1_item_id::text, 2),
    jsonb_build_object('id', 'ret-ev-insp', 'timestampIst', now()::text, 'status', 'Inspection Pending', 'actorType', 'admin', 'actorId', v_adm1, 'actorName', 'Kavya Admin', 'note', 'To QC')
  );

  BEGIN
    PERFORM public.record_return_qc_atomic(
      v_ret1_id, 'Inspection Passed', v_adm1, 'Over qty QC',
      jsonb_build_array(jsonb_build_object(
        'returnItemId', v_ret1_item_id::text,
        'restockablePassedQty', 2, 'defectClaimPassedQty', 1, 'rejectedDamagedQty', 0, 'conditionGrade', 'seal_intact'
      )),
      jsonb_build_object('id', 'ret-ev-qcbad', 'timestampIst', now()::text, 'status', 'Inspection Passed', 'actorType', 'admin', 'actorId', v_adm1, 'actorName', 'Kavya Admin', 'note', 'Bad')
    );
    RAISE EXCEPTION 'QC exceeding received_qty succeeded unexpectedly';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM NOT LIKE '%inspection_qty_exceeded%' THEN
      RAISE EXCEPTION 'Expected inspection_qty_exceeded, got: %', SQLERRM;
    END IF;
  END;

  -- QC passes 1 restockable_passed_qty ('seal_intact') and 1 defect_claim_passed_qty -> stock only increments by 1!
  v_ret1_doc := public.record_return_qc_atomic(
    v_ret1_id, 'Inspection Passed', v_adm1, '1 seal_intact restockable + 1 factory defect passed',
    jsonb_build_array(jsonb_build_object(
      'returnItemId', v_ret1_item_id::text,
      'restockablePassedQty', 1, 'defectClaimPassedQty', 1, 'rejectedDamagedQty', 0, 'conditionGrade', 'seal_intact'
    )),
    jsonb_build_object('id', 'ret-ev-qcok', 'timestampIst', now()::text, 'status', 'Inspection Passed', 'actorType', 'admin', 'actorId', v_adm1, 'actorName', 'Kavya Admin', 'note', 'QC Passed')
  );

  -- 3d. Path A Restock: ReturnsService calls adjust_variant_stock_atomic first, then restock_return_items_atomic
  PERFORM public.adjust_variant_stock_atomic(
    v_var1, NULL, 1, NULL, 'Return restock RET-S5-01', 'RESTOCK',
    'return-restock:' || v_ret1_id::text || ':' || v_ret1_item_id::text,
    v_adm1, 'Kavya Admin', 'OWNER'
  );
  v_restock_res := public.restock_return_items_atomic(
    v_ret1_id, '2026-12-06T12:00:00+05:30'::timestamptz,
    jsonb_build_object('id', 'ret-ev-rst1', 'timestampIst', now()::text, 'status', 'Inspection Passed', 'actorType', 'admin', 'actorId', v_adm1, 'actorName', 'Kavya Admin', 'note', 'Restocked')
  );
  SELECT stock_qty INTO v_stock_now FROM public.product_variants WHERE id = v_var1;
  IF v_stock_now <> 6 OR (v_restock_res->>'alreadyRestocked')::boolean <> false THEN
    RAISE EXCEPTION 'Path A restock failed: stock=% restock_res=%', v_stock_now, v_restock_res;
  END IF;
  -- Second call is idempotent alreadyRestocked=true with zero double increment
  v_restock_res := public.restock_return_items_atomic(
    v_ret1_id, now(),
    jsonb_build_object('id', 'ret-ev-rst2', 'timestampIst', now()::text, 'status', 'Inspection Passed', 'actorType', 'admin', 'actorId', v_adm1, 'actorName', 'Kavya Admin', 'note', 'Dup')
  );
  SELECT stock_qty INTO v_stock_now FROM public.product_variants WHERE id = v_var1;
  IF v_stock_now <> 6 OR (v_restock_res->>'alreadyRestocked')::boolean <> true THEN
    RAISE EXCEPTION 'Restock idempotency failed: stock=% res=%', v_stock_now, v_restock_res;
  END IF;

  -- 3e. Return 1 Refund: pending -> duplicate active rejected -> failed -> retry deterministic refundId -> completed -> Closed
  PERFORM public.initiate_return_refund_atomic(
    v_ret1_id, 'Refund Pending',
    jsonb_build_object(
      'id', gen_random_uuid()::text, 'orderId', v_ord_deliv::text, 'refundId', 'RET-RFND-RET-S5-01',
      'cfRefundId', 'cf_ret_1', 'productRefundPaise', 800000, 'gstReversalPaise', 85714,
      'shippingRefundPaise', 10000, 'totalRefundPaise', 810000, 'status', 'pending',
      'initiatedByAdminId', v_adm1, 'createdAtIst', now()::text, 'confirmedAtIst', NULL
    ),
    jsonb_build_object('id', 'ret-ev-rf1', 'timestampIst', now()::text, 'status', 'Refund Pending', 'actorType', 'payment_gateway', 'actorId', 'cashfree', 'actorName', 'Cashfree PG', 'note', 'Pending')
  );

  BEGIN
    PERFORM public.initiate_return_refund_atomic(
      v_ret1_id, 'Refund Pending',
      jsonb_build_object(
        'id', gen_random_uuid()::text, 'orderId', v_ord_deliv::text, 'refundId', 'RET-RFND-DUP',
        'productRefundPaise', 800000, 'gstReversalPaise', 85714, 'shippingRefundPaise', 0,
        'totalRefundPaise', 800000, 'status', 'pending', 'initiatedByAdminId', v_adm1, 'createdAtIst', now()::text
      ),
      jsonb_build_object('id', 'ret-ev-rfdup', 'timestampIst', now()::text, 'status', 'Refund Pending', 'actorType', 'admin', 'actorId', v_adm1, 'actorName', 'Kavya', 'note', 'Dup')
    );
    RAISE EXCEPTION 'Duplicate active return refund unexpectedly succeeded';
  EXCEPTION WHEN SQLSTATE '23505' THEN
    NULL;
  END;

  -- Reconcile as failed -> status reverts cleanly to Inspection Passed
  v_ret1_doc := public.reconcile_return_refund_atomic(
    v_ret1_id, 'Inspection Passed',
    jsonb_build_object(
      'orderId', v_ord_deliv::text, 'refundId', 'RET-RFND-RET-S5-01',
      'cfRefundId', 'cf_ret_1', 'status', 'failed'
    ),
    jsonb_build_object('id', 'ret-ev-rffail', 'timestampIst', now()::text, 'status', 'Inspection Passed', 'actorType', 'payment_gateway', 'actorId', 'cashfree', 'actorName', 'Cashfree PG', 'note', 'Cancelled')
  );
  IF (v_ret1_doc->>'status') <> 'Inspection Passed' OR (v_ret1_doc->'refund'->>'status') <> 'failed' THEN
    RAISE EXCEPTION 'Failed refund revert mismatch: %', v_ret1_doc;
  END IF;

  -- Retry SAME deterministic refund_id cleanly & reconcile completed -> Refunded -> Closed
  PERFORM public.initiate_return_refund_atomic(
    v_ret1_id, 'Refund Pending',
    jsonb_build_object(
      'id', gen_random_uuid()::text, 'orderId', v_ord_deliv::text, 'refundId', 'RET-RFND-RET-S5-01',
      'cfRefundId', 'cf_ret_2', 'productRefundPaise', 800000, 'gstReversalPaise', 85714,
      'shippingRefundPaise', 10000, 'totalRefundPaise', 810000, 'status', 'pending',
      'initiatedByAdminId', v_adm1, 'createdAtIst', now()::text, 'confirmedAtIst', NULL
    ),
    jsonb_build_object('id', 'ret-ev-rf2', 'timestampIst', now()::text, 'status', 'Refund Pending', 'actorType', 'payment_gateway', 'actorId', 'cashfree', 'actorName', 'Cashfree PG', 'note', 'Retry pending')
  );
  v_ret1_doc := public.reconcile_return_refund_atomic(
    v_ret1_id, 'Refunded',
    jsonb_build_object(
      'orderId', v_ord_deliv::text, 'refundId', 'RET-RFND-RET-S5-01',
      'cfRefundId', 'cf_ret_2', 'status', 'completed', 'confirmedAtIst', '2026-12-06T15:00:00+05:30'
    ),
    jsonb_build_object('id', 'ret-ev-rfok', 'timestampIst', now()::text, 'status', 'Refunded', 'actorType', 'payment_gateway', 'actorId', 'cashfree', 'actorName', 'Cashfree PG', 'note', 'Confirmed')
  );
  PERFORM public.transition_return_request_atomic(
    v_ret1_id, 'Refunded', 'Closed', NULL, NULL, NULL,
    jsonb_build_object('id', 'ret-ev-cl1', 'timestampIst', now()::text, 'status', 'Closed', 'actorType', 'system', 'actorId', 'system', 'actorName', 'System', 'note', 'Closed')
  );

  -- Closed accepted return still blocks over-returning units (2 accepted + 2 requested > 3 purchased)
  BEGIN
    PERFORM public.create_return_request_atomic(jsonb_build_object(
      'returnNumber', 'RET-S5-CLOVER', 'orderId', v_ord_deliv::text, 'orderNumber', 'VDY-S5-RET-01',
      'customerId', v_cust1, 'customerName', 'Aarav Sharma', 'requestType', 'return', 'reason', 'size_fit',
      'customerNote', 'Retry after close', 'evidenceUrls', '[]'::jsonb,
      'items', jsonb_build_array(jsonb_build_object('orderItemId', v_oi_deliv::text, 'requestedQty', 2)),
      'initialEvent', jsonb_build_object(
        'id', 'ret-ev-clov', 'timestampIst', now()::text, 'status', 'Requested',
        'actorType', 'customer', 'actorId', v_cust1, 'actorName', 'Aarav', 'note', 'Over'
      )
    ));
    RAISE EXCEPTION 'Closed return committed qty check failed';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM NOT LIKE '%return_quantity_exceeded%' THEN
      RAISE EXCEPTION 'Expected return_quantity_exceeded after Closed return, got: %', SQLERRM;
    END IF;
  END;

  -- 3f. Standalone Path B RESTOCK (no prior adjust_variant_stock_atomic) + immediate synchronous SUCCESS refund
  v_ret3_res := public.create_return_request_atomic(jsonb_build_object(
    'returnNumber', 'RET-S5-SYNC', 'orderId', v_ord_standalone::text, 'orderNumber', 'VDY-S5-RET-02',
    'customerId', v_cust1, 'customerName', 'Aarav Sharma', 'requestType', 'return', 'reason', 'changed_mind',
    'customerNote', 'Sync path', 'evidenceUrls', '[]'::jsonb,
    'items', jsonb_build_array(jsonb_build_object(
      'orderItemId', v_oi_standalone::text, 'productId', v_prod1, 'variantId', v_var1,
      'sku', 'VDY-S5-COAT-M', 'title', 'S5 Melton Overcoat', 'size', 'M', 'colorName', 'Obsidian',
      'category', 'outerwear', 'purchasedQty', 1, 'requestedQty', 1,
      'lineTotalWithTaxPaise', 400000, 'taxableAmountPaise', 357143,
      'cgstPaise', 21428, 'sgstPaise', 21429, 'igstPaise', 0, 'totalTaxPaise', 42857, 'requestedExchangeSize', NULL
    )),
    'initialEvent', jsonb_build_object(
      'id', 'ret-ev-s1', 'timestampIst', now()::text, 'status', 'Requested',
      'actorType', 'customer', 'actorId', v_cust1, 'actorName', 'Aarav', 'note', 'Req'
    )
  ));
  v_ret3_id := (v_ret3_res->'record'->>'id')::uuid;
  v_ret3_item_id := (v_ret3_res->'record'->'items'->0->>'id')::uuid;

  PERFORM public.transition_return_request_atomic(
    v_ret3_id, 'Requested', 'Approved', NULL, jsonb_build_object(v_ret3_item_id::text, 1), NULL,
    jsonb_build_object('id', 'ret-ev-s2', 'timestampIst', now()::text, 'status', 'Approved', 'actorType', 'admin', 'actorId', v_adm1, 'actorName', 'Kavya', 'note', 'App')
  );
  PERFORM public.transition_return_request_atomic(
    v_ret3_id, 'Approved', 'Received', NULL, NULL, jsonb_build_object(v_ret3_item_id::text, 1),
    jsonb_build_object('id', 'ret-ev-s3', 'timestampIst', now()::text, 'status', 'Received', 'actorType', 'admin', 'actorId', v_adm1, 'actorName', 'Kavya', 'note', 'Rec')
  );
  PERFORM public.transition_return_request_atomic(
    v_ret3_id, 'Received', 'Inspection Pending', NULL, NULL, jsonb_build_object(v_ret3_item_id::text, 1),
    jsonb_build_object('id', 'ret-ev-s4', 'timestampIst', now()::text, 'status', 'Inspection Pending', 'actorType', 'admin', 'actorId', v_adm1, 'actorName', 'Kavya', 'note', 'IP')
  );
  PERFORM public.record_return_qc_atomic(
    v_ret3_id, 'Inspection Passed', v_adm1, 'Like new',
    jsonb_build_array(jsonb_build_object(
      'returnItemId', v_ret3_item_id::text, 'restockablePassedQty', 1, 'defectClaimPassedQty', 0, 'rejectedDamagedQty', 0, 'conditionGrade', 'like_new'
    )),
    jsonb_build_object('id', 'ret-ev-s5', 'timestampIst', now()::text, 'status', 'Inspection Passed', 'actorType', 'admin', 'actorId', v_adm1, 'actorName', 'Kavya', 'note', 'QC')
  );

  -- Standalone RPC RESTOCK: inserts SYSTEM RESTOCK row and updates stock_qty 6 -> 7
  v_restock_res := public.restock_return_items_atomic(
    v_ret3_id, now(),
    jsonb_build_object('id', 'ret-ev-s6', 'timestampIst', now()::text, 'status', 'Inspection Passed', 'actorType', 'admin', 'actorId', v_adm1, 'actorName', 'Kavya', 'note', 'System restock')
  );
  SELECT stock_qty INTO v_stock_now FROM public.product_variants WHERE id = v_var1;
  IF v_stock_now <> 7 OR NOT EXISTS (
    SELECT 1 FROM public.stock_movements
     WHERE idempotency_key = 'return-restock:' || v_ret3_id::text || ':' || v_ret3_item_id::text
       AND admin_id IS NULL AND admin_role = 'SYSTEM' AND movement_type = 'RESTOCK'
  ) THEN
    RAISE EXCEPTION 'Standalone SYSTEM RESTOCK verification failed: stock=%', v_stock_now;
  END IF;

  -- Direct synchronous SUCCESS refund (no prior pending row) via reconcile_return_refund_atomic
  v_ret1_doc := public.reconcile_return_refund_atomic(
    v_ret3_id, 'Refunded',
    jsonb_build_object(
      'id', gen_random_uuid()::text, 'orderId', v_ord_standalone::text, 'refundId', 'RET-RFND-RET-S5-SYNC',
      'cfRefundId', 'cf_sync_1', 'productRefundPaise', 400000, 'gstReversalPaise', 42857,
      'shippingRefundPaise', 0, 'totalRefundPaise', 400000, 'status', 'completed',
      'initiatedByAdminId', v_adm1, 'createdAtIst', now()::text, 'confirmedAtIst', '2026-12-06T16:00:00+05:30'
    ),
    jsonb_build_object('id', 'ret-ev-s7', 'timestampIst', now()::text, 'status', 'Refunded', 'actorType', 'payment_gateway', 'actorId', 'cashfree', 'actorName', 'Cashfree PG', 'note', 'Sync refund')
  );
  IF (v_ret1_doc->>'status') <> 'Refunded' OR (v_ret1_doc->'refund'->>'status') <> 'completed' THEN
    RAISE EXCEPTION 'Immediate sync SUCCESS refund failed: %', v_ret1_doc;
  END IF;

  PERFORM set_config('test.s5_ord_deliv', v_ord_deliv::text, true);
  PERFORM set_config('test.s5_oi_deliv', v_oi_deliv::text, true);
  PERFORM set_config('test.s5_ord_ship', v_ord_ship::text, true);
  PERFORM set_config('test.s5_ret1_id', v_ret1_id::text, true);

  RAISE NOTICE 'PASS [3/7]: Returns lifecycle, quantity lock, pickup retry, stale webhook, RESTOCK & sync/async refunds verified.';
END
$$;

-- ------------------------------------------------------------------------------
-- 4. Delivery OTP: Issuance, Cooldown, Invalidation, Attempt Lockout & Consume Guard
-- ------------------------------------------------------------------------------
DO $$
DECLARE
  v_cust1     text := current_setting('test.s5_cust1');
  v_prod1     text := current_setting('test.s5_prod1');
  v_var1      text := current_setting('test.s5_var1');
  v_ord_ship  uuid := current_setting('test.s5_ord_ship')::uuid;
  v_ord_deliv uuid := current_setting('test.s5_ord_deliv')::uuid;
  v_ord_pack  uuid;
  v_ch1       jsonb;
  v_ch1_id    uuid;
  v_ch2       jsonb;
  v_ch2_id    uuid;
  v_ch3_id    uuid;
  v_fail_res  jsonb;
  v_cons_res  jsonb;
  v_i         integer;
BEGIN
  -- Packed order ineligible
  v_ord_pack := (public.create_order_with_reservations(jsonb_build_object(
    'orderNumber', 'VDY-S5-PACK-01', 'gatewayOrderRef', 'gw-s5-pack-01',
    'customerId', v_cust1, 'orderStatus', 'packed', 'paymentStatus', 'paid', 'paymentMethod', 'cashfree_online',
    'estimatedDeliveryText', 'Packed', 'expiresAt', (now() + interval '1 day')::text, 'couponId', NULL,
    'shippingAddress', jsonb_build_object(
      'id', 'addr-1', 'fullName', 'Aarav', 'mobileNumber', '9810000101', 'houseFlatNumber', '12',
      'streetArea', 'GK-1', 'city', 'New Delhi', 'state', 'Delhi', 'pinCode', '110048', 'country', 'India', 'addressType', 'Home', 'isDefault', true
    ),
    'billing', jsonb_build_object(
      'currency', 'INR', 'productSubtotalPaise', 400000, 'productDiscountPaise', 0, 'couponCode', NULL, 'couponDiscountPaise', 0,
      'deliveryFeePaise', 0, 'packagingFeePaise', 0, 'otherFeePaise', 0, 'taxableAmountPaise', 357143,
      'cgstPaise', 21428, 'sgstPaise', 21429, 'igstPaise', 0, 'roundingAdjustmentInr', 0,
      'taxInclusive', true, 'taxMode', 'intra_state_cgst_sgst', 'sellerState', 'Delhi', 'sellerGstin', '07AAACV1234F1Z5',
      'supplyState', 'Delhi', 'finalPayablePaise', 400000, 'finalPayableInr', 4000
    ),
    'items', jsonb_build_array(jsonb_build_object(
      'productId', v_prod1, 'variantId', v_var1, 'quantity', 1,
      'snapshot', jsonb_build_object(
        'slug', 's5-melton-coat', 'title', 'S5 Melton Overcoat', 'subtitle', 'Wool', 'sku', 'VDY-S5-COAT-M',
        'hsnCode', '62019300', 'size', 'M', 'colorName', 'Obsidian', 'quantity', 1, 'unitMrpPaise', 400000,
        'unitSellingPaise', 400000, 'unitDiscountPaise', 0, 'couponDiscountAllocatedPaise', 0, 'netLineAmountPaise', 400000,
        'gstRatePercent', 12, 'taxableAmountPaise', 357143, 'cgstPaise', 21428, 'sgstPaise', 21429, 'igstPaise', 0,
        'totalTaxPaise', 42857, 'lineTotalWithTaxPaise', 400000, 'publicId', 'front'
      )
    )),
    'timeline', '[]'::jsonb
  ))->>'id')::uuid;

  BEGIN
    PERFORM public.issue_delivery_otp_atomic(v_ord_pack, 'VDY-S5-PACK-01', v_cust1, '9810000101', 'hmac_packed', 5, now() + interval '1 hour');
    RAISE EXCEPTION 'OTP issued on packed order unexpectedly';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM NOT LIKE '%order_not_eligible_for_delivery_otp%' THEN
      RAISE EXCEPTION 'Expected order_not_eligible_for_delivery_otp, got: %', SQLERRM;
    END IF;
  END;

  BEGIN
    PERFORM public.issue_delivery_otp_atomic(v_ord_deliv, 'VDY-S5-RET-01', v_cust1, '9810000101', 'hmac_deliv', 5, now() + interval '1 hour');
    RAISE EXCEPTION 'OTP issued on delivered order unexpectedly';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM NOT LIKE '%order_already_delivered%' THEN
      RAISE EXCEPTION 'Expected order_already_delivered, got: %', SQLERRM;
    END IF;
  END;

  -- Issue on shipped order -> mark sent -> cooldown blocks immediate resend -> past cooldown supersedes old challenge
  v_ch1 := public.issue_delivery_otp_atomic(v_ord_ship, 'VDY-S5-SHIP-01', v_cust1, '9810000101', 'hmac_hash_1', 3, now() + interval '1 hour');
  v_ch1_id := (v_ch1->>'id')::uuid;
  UPDATE public.delivery_otp_challenges SET status = 'sent', sent_at = clock_timestamp() WHERE id = v_ch1_id;

  BEGIN
    PERFORM public.issue_delivery_otp_atomic(v_ord_ship, 'VDY-S5-SHIP-01', v_cust1, '9810000101', 'hmac_hash_cd', 3, now() + interval '1 hour');
    RAISE EXCEPTION 'Cooldown did not block immediate OTP resend';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM NOT LIKE '%otp_cooldown_active%' THEN
      RAISE EXCEPTION 'Expected otp_cooldown_active, got: %', SQLERRM;
    END IF;
  END;

  -- Backdate sent_at > 60s -> resend invalidates v_ch1_id
  UPDATE public.delivery_otp_challenges SET sent_at = clock_timestamp() - interval '65 seconds' WHERE id = v_ch1_id;
  v_ch2 := public.issue_delivery_otp_atomic(v_ord_ship, 'VDY-S5-SHIP-01', v_cust1, '9810000101', 'hmac_hash_2', 2, now() + interval '1 hour');
  v_ch2_id := (v_ch2->>'id')::uuid;
  UPDATE public.delivery_otp_challenges SET status = 'sent', sent_at = clock_timestamp() WHERE id = v_ch2_id;

  IF (SELECT status FROM public.delivery_otp_challenges WHERE id = v_ch1_id) <> 'invalidated' THEN
    RAISE EXCEPTION 'Prior challenge was not invalidated on resend';
  END IF;

  -- Exhaustion after 2 wrong attempts on max_attempts = 2
  FOR v_i IN 1..2 LOOP
    v_fail_res := public.verify_delivery_otp_atomic(
      'record_failure', v_ch2_id, NULL, NULL, 'Shiprocket Rider',
      jsonb_build_object('orderId', v_ord_ship::text, 'challengeId', v_ch2_id::text, 'outcome', 'failed_wrong_code', 'courierActor', 'Shiprocket Rider', 'occurredAtIst', now()::text)
    );
  END LOOP;
  IF (v_fail_res->>'attempts')::integer <> 2 OR (v_fail_res->>'exhausted')::boolean <> true
     OR (SELECT status FROM public.delivery_otp_challenges WHERE id = v_ch2_id) <> 'verification_failed' THEN
    RAISE EXCEPTION 'OTP exhaustion failed: %', v_fail_res;
  END IF;

  -- Expired OTP rejected by consume
  UPDATE public.delivery_otp_challenges SET sent_at = clock_timestamp() - interval '70 seconds' WHERE id = v_ch2_id;
  v_ch3_id := ((public.issue_delivery_otp_atomic(v_ord_ship, 'VDY-S5-SHIP-01', v_cust1, '9810000101', 'hmac_hash_exp', 5, now() - interval '1 minute'))->>'id')::uuid;
  BEGIN
    PERFORM public.verify_delivery_otp_atomic(
      'consume', v_ch3_id, 'consumed', now(), 'Rider',
      jsonb_build_object('orderId', v_ord_ship::text, 'challengeId', v_ch3_id::text, 'outcome', 'verified', 'courierActor', 'Rider', 'occurredAtIst', now()::text)
    );
    RAISE EXCEPTION 'Expired OTP unexpectedly consumed';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM NOT LIKE '%order_not_eligible_for_delivery_otp%' THEN
      RAISE EXCEPTION 'Unexpected error consuming expired OTP: %', SQLERRM;
    END IF;
  END;

  -- Valid OTP on out_for_delivery -> consume once -> second consume idempotently returns consumed=false
  UPDATE public.delivery_otp_challenges SET status = 'expired' WHERE id = v_ch3_id;
  UPDATE public.orders SET order_status = 'out_for_delivery' WHERE id = v_ord_ship;
  v_ch3_id := ((public.issue_delivery_otp_atomic(v_ord_ship, 'VDY-S5-SHIP-01', v_cust1, '9810000101', 'hmac_hash_ok', 5, now() + interval '1 hour'))->>'id')::uuid;
  v_cons_res := public.verify_delivery_otp_atomic(
    'consume', v_ch3_id, 'consumed', now(), 'Shiprocket Rider 7',
    jsonb_build_object('orderId', v_ord_ship::text, 'challengeId', v_ch3_id::text, 'outcome', 'verified', 'courierActor', 'Shiprocket Rider 7', 'occurredAtIst', now()::text)
  );
  IF (v_cons_res->>'consumed')::boolean <> true THEN
    RAISE EXCEPTION 'Valid OTP consumption returned consumed=false';
  END IF;
  v_cons_res := public.verify_delivery_otp_atomic(
    'consume', v_ch3_id, 'consumed', now(), 'Shiprocket Rider 7',
    jsonb_build_object('orderId', v_ord_ship::text, 'challengeId', v_ch3_id::text, 'outcome', 'verified', 'courierActor', 'Shiprocket Rider 7', 'occurredAtIst', now()::text)
  );
  IF (v_cons_res->>'consumed')::boolean <> false THEN
    RAISE EXCEPTION 'Already-consumed OTP returned consumed=true on replay';
  END IF;

  -- Advance order via Stage 3 + Stage 4 tracking RPCs & verify post-delivery/cancelled guard refuses consuming another OTP
  UPDATE public.orders SET order_status = 'cancelled' WHERE id = v_ord_pack;
  UPDATE public.orders SET order_status = 'out_for_delivery' WHERE id = v_ord_ship;
  v_ch3_id := ((public.issue_delivery_otp_atomic(v_ord_ship, 'VDY-S5-SHIP-01', v_cust1, '9810000101', 'hmac_guard', 5, now() + interval '1 hour'))->>'id')::uuid;
  UPDATE public.orders SET order_status = 'cancelled' WHERE id = v_ord_ship;
  BEGIN
    PERFORM public.verify_delivery_otp_atomic(
      'consume', v_ch3_id, 'consumed', now(), 'Rogue Rider',
      jsonb_build_object('orderId', v_ord_ship::text, 'challengeId', v_ch3_id::text, 'outcome', 'verified', 'courierActor', 'Rogue Rider', 'occurredAtIst', now()::text)
    );
    RAISE EXCEPTION 'Cancelled order consumed OTP challenge';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM NOT LIKE '%order_not_eligible_for_delivery_otp%' THEN
      RAISE EXCEPTION 'Expected pre-consume order guard, got: %', SQLERRM;
    END IF;
  END;
  IF (SELECT status FROM public.delivery_otp_challenges WHERE id = v_ch3_id) <> 'generated' THEN
    RAISE EXCEPTION 'Pre-consume guard mutated challenge status unexpectedly';
  END IF;

  PERFORM set_config('test.s5_ch3_id', v_ch3_id::text, true);
  RAISE NOTICE 'PASS [4/7]: Delivery OTP cooldown, invalidation, exhaustion, expiry & pre-consume order guard verified.';
END
$$;

-- ------------------------------------------------------------------------------
-- 5. Verified-Purchase Reviews, Withdraw+Resubmit, Reports & Moderation RPC
-- ------------------------------------------------------------------------------
DO $$
DECLARE
  v_cust1     text := current_setting('test.s5_cust1');
  v_cust2     text := current_setting('test.s5_cust2');
  v_adm1      text := current_setting('test.s5_adm1');
  v_prod1     text := current_setting('test.s5_prod1');
  v_ord1      uuid := current_setting('test.s5_ord_deliv')::uuid;
  v_oi1       uuid := current_setting('test.s5_oi_deliv')::uuid;
  v_rev1_id   uuid := gen_random_uuid();
  v_rev2_id   uuid := gen_random_uuid();
  v_rep_id    uuid := gen_random_uuid();
  v_resp_id   uuid := gen_random_uuid();
  v_mod_doc   jsonb;
  v_hydr_id   uuid;
BEGIN
  INSERT INTO public.product_reviews (
    id, customer_id, customer_display_name, customer_email, order_id, order_number,
    order_item_id, purchase_date_ist, product_id, product_slug, product_title,
    product_sku, product_category, product_image_public_id, purchased_size, purchased_color,
    rating, comment
  ) VALUES (
    v_rev1_id, v_cust1, 'Aarav S.', 'cust-s5-a@videya.test', v_ord1, 'VDY-S5-RET-01',
    v_oi1, now(), v_prod1, 's5-melton-coat', 'S5 Melton Overcoat',
    'VDY-S5-COAT-M', 'outerwear', 'front', 'M', 'Obsidian',
    5, 'Substantial wool handfeel and tailored drape.'
  );

  -- Duplicate active review blocked by uq_product_reviews_active_order_item
  BEGIN
    INSERT INTO public.product_reviews (
      id, customer_id, customer_display_name, customer_email, order_id, order_number,
      order_item_id, purchase_date_ist, product_id, product_slug, product_title,
      product_sku, product_category, product_image_public_id, purchased_size, purchased_color,
      rating, comment
    ) VALUES (
      gen_random_uuid(), v_cust1, 'Aarav S.', 'cust-s5-a@videya.test', v_ord1, 'VDY-S5-RET-01',
      v_oi1, now(), v_prod1, 's5-melton-coat', 'S5 Melton Overcoat',
      'VDY-S5-COAT-M', 'outerwear', 'front', 'M', 'Obsidian',
      4, 'Duplicate active attempt should fail.'
    );
    RAISE EXCEPTION 'Duplicate active review unexpectedly succeeded';
  EXCEPTION WHEN SQLSTATE '23505' THEN
    NULL;
  END;

  -- Check findReviewIdsByOrderItemIds pattern (.is withdrawn_at null)
  SELECT r.id
    INTO v_hydr_id
    FROM public.product_reviews r
   WHERE r.customer_id = v_cust1
     AND r.order_item_id = v_oi1
     AND r.withdrawn_at IS NULL;
  IF v_hydr_id <> v_rev1_id THEN
    RAISE EXCEPTION 'Active existingReviewId hydration failed';
  END IF;

  -- Customer withdraws v_rev1_id -> admin moderation rejected with review_withdrawn -> resubmission SUCCEEDS!
  UPDATE public.product_reviews
     SET moderation_status = 'Hidden', admin_status = 'hidden', withdrawn_at = clock_timestamp()
   WHERE id = v_rev1_id AND customer_id = v_cust1;

  BEGIN
    PERFORM public.moderate_product_review_atomic(
      'moderate', v_rev1_id, 'Published', 'published', NULL, NULL, NULL,
      NULL, NULL, NULL, NULL, NULL, NULL,
      jsonb_build_object(
        'reviewId', v_rev1_id::text, 'action', 'approve', 'previousStatus', 'hidden', 'nextStatus', 'published',
        'actorId', v_adm1, 'actorName', 'Kavya Admin', 'actorRole', 'OWNER', 'timestampIst', now()::text
      )
    );
    RAISE EXCEPTION 'Withdrawn review unexpectedly moderated';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM NOT LIKE '%review_withdrawn%' THEN
      RAISE EXCEPTION 'Expected review_withdrawn, got: %', SQLERRM;
    END IF;
  END;

  -- Replacement review for same withdrawn order_item_id succeeds cleanly!
  INSERT INTO public.product_reviews (
    id, customer_id, customer_display_name, customer_email, order_id, order_number,
    order_item_id, purchase_date_ist, product_id, product_slug, product_title,
    product_sku, product_category, product_image_public_id, purchased_size, purchased_color,
    rating, comment
  ) VALUES (
    v_rev2_id, v_cust1, 'Aarav S.', 'cust-s5-a@videya.test', v_ord1, 'VDY-S5-RET-01',
    v_oi1, now(), v_prod1, 's5-melton-coat', 'S5 Melton Overcoat',
    'VDY-S5-COAT-M', 'outerwear', 'front', 'M', 'Obsidian',
    5, 'Updated post-exchange wool overcoat review.'
  );

  INSERT INTO public.review_media (review_id, url, alt, mime_type)
  VALUES (v_rev2_id, 'https://res.cloudinary.com/demo/fit.webp', 'Coat fit', 'image/webp');

  -- Approve -> Report -> Dismiss Report -> Upsert Response -> Soft Delete Response
  v_mod_doc := public.moderate_product_review_atomic(
    'moderate', v_rev2_id, 'Published', 'published', NULL, NULL, 'Verified buyer',
    NULL, NULL, NULL, NULL, NULL, NULL,
    jsonb_build_object(
      'reviewId', v_rev2_id::text, 'action', 'approve', 'previousStatus', 'pending', 'nextStatus', 'published',
      'actorId', v_adm1, 'actorName', 'Kavya Admin', 'actorRole', 'OWNER', 'timestampIst', now()::text
    )
  );
  IF (v_mod_doc->>'moderation_status') <> 'Published' OR jsonb_array_length(v_mod_doc->'images') <> 1 THEN
    RAISE EXCEPTION 'Approved review hydration mismatch: %', v_mod_doc;
  END IF;

  INSERT INTO public.review_reports (
    id, review_id, reporter_customer_id, category, reason_detail, reported_by_ref, status
  ) VALUES (
    v_rep_id, v_rev2_id, v_cust2, 'Other', 'Checking report dismissal flow', 'cust-beta', 'open'
  );
  UPDATE public.product_reviews SET admin_status = 'reported' WHERE id = v_rev2_id;

  v_mod_doc := public.moderate_product_review_atomic(
    'dismiss_report', v_rev2_id, NULL, NULL, NULL, NULL, NULL,
    v_rep_id, 'Valid authentic buyer feedback', v_adm1, NULL, NULL, NULL,
    jsonb_build_object(
      'reviewId', v_rev2_id::text, 'action', 'dismiss_report', 'previousStatus', 'reported', 'nextStatus', 'published',
      'actorId', v_adm1, 'actorName', 'Kavya Admin', 'actorRole', 'OWNER', 'reason', 'Valid feedback', 'timestampIst', now()::text
    )
  );
  IF (v_mod_doc->'report'->>'status') <> 'dismissed' OR (v_mod_doc->'review'->>'admin_status') <> 'published' THEN
    RAISE EXCEPTION 'Report dismissal hydration mismatch: %', v_mod_doc;
  END IF;

  BEGIN
    PERFORM public.moderate_product_review_atomic(
      'dismiss_report', v_rev2_id, NULL, NULL, NULL, NULL, NULL,
      v_rep_id, 'Double dismiss', v_adm1, NULL, NULL, NULL, NULL
    );
    RAISE EXCEPTION 'Resolved report unexpectedly dismissed twice';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM NOT LIKE '%report_already_resolved%' THEN
      RAISE EXCEPTION 'Expected report_already_resolved, got: %', SQLERRM;
    END IF;
  END;

  v_mod_doc := public.moderate_product_review_atomic(
    'upsert_response', v_rev2_id, NULL, NULL, NULL, NULL, NULL,
    NULL, NULL, NULL,
    jsonb_build_object(
      'id', v_resp_id::text, 'reviewId', v_rev2_id::text, 'authorId', v_adm1,
      'authorName', 'Kavya Admin', 'authorRole', 'OWNER',
      'message', 'Thank you for commissioning our winter overcoat.', 'createdAt', now()::text
    ),
    NULL, NULL,
    jsonb_build_object(
      'reviewId', v_rev2_id::text, 'action', 'respond', 'previousStatus', 'published', 'nextStatus', 'published',
      'actorId', v_adm1, 'actorName', 'Kavya Admin', 'actorRole', 'OWNER', 'timestampIst', now()::text
    )
  );
  IF (v_mod_doc->'official_response'->>'author_id') <> v_adm1 THEN
    RAISE EXCEPTION 'Official response missing author_id: %', v_mod_doc->'official_response';
  END IF;

  v_mod_doc := public.moderate_product_review_atomic(
    'soft_delete_response', v_rev2_id, NULL, NULL, NULL, NULL, NULL,
    NULL, NULL, NULL, NULL, v_resp_id, now(),
    jsonb_build_object(
      'reviewId', v_rev2_id::text, 'action', 'delete_response', 'previousStatus', 'published', 'nextStatus', 'published',
      'actorId', v_adm1, 'actorName', 'Kavya Admin', 'actorRole', 'OWNER', 'timestampIst', now()::text
    )
  );
  IF (v_mod_doc->'official_response'->>'deleted_at') IS NULL
     OR jsonb_array_length(v_mod_doc->'moderation_history') <> 4 THEN
    RAISE EXCEPTION 'Response soft-delete or history count mismatch: %', v_mod_doc;
  END IF;

  PERFORM set_config('test.s5_rev2_id', v_rev2_id::text, true);
  RAISE NOTICE 'PASS [5/7]: Reviews uniqueness, withdrawal+resubmit, reports & moderation RPC verified.';
END
$$;

-- ------------------------------------------------------------------------------
-- 6. Migration 0009: Finance & Dashboard Return Refunds IST Integration & NULLs
-- ------------------------------------------------------------------------------
DO $$
DECLARE
  v_cust1       text := current_setting('test.s5_cust1');
  v_adm1        text := current_setting('test.s5_adm1');
  v_prod1       text := current_setting('test.s5_prod1'); -- known cost 180000 paise
  v_var1        text := current_setting('test.s5_var1');
  v_prod2       text := current_setting('test.s5_prod2'); -- NULL cost_price_inr
  v_var2        text := current_setting('test.s5_var2');
  v_ord_prev    uuid;
  v_ord_curr1   uuid;
  v_ord_curr2   uuid;
  v_ret_prev    uuid := gen_random_uuid();
  v_ret_curr1   uuid := gen_random_uuid();
  v_ret_pend    uuid := gen_random_uuid();
  v_fin_dec6    jsonb;
  v_dash_dec6   jsonb;
BEGIN
  -- Clear earlier fixture orders into isolated 2026-12-20 / 2026-12-21 IST window tests
  -- Order in previous IST day: 2026-12-20T18:00:00+05:30 (₹10,000, NULL COGS from prod2!)
  v_ord_prev := (public.create_order_with_reservations(jsonb_build_object(
    'orderNumber', 'VDY-FIN-D20', 'gatewayOrderRef', 'gw-fin-d20',
    'customerId', v_cust1, 'orderStatus', 'delivered', 'paymentStatus', 'paid', 'paymentMethod', 'cashfree_online',
    'estimatedDeliveryText', 'Delivered', 'expiresAt', (now() + interval '1 day')::text, 'couponId', NULL,
    'shippingAddress', jsonb_build_object(
      'id', 'a1', 'fullName', 'Buyer D20', 'mobileNumber', '9810000101', 'houseFlatNumber', '1',
      'streetArea', 'S', 'city', 'New Delhi', 'state', 'Delhi', 'pinCode', '110001', 'country', 'India', 'addressType', 'Home', 'isDefault', true
    ),
    'billing', jsonb_build_object(
      'currency', 'INR', 'productSubtotalPaise', 1000000, 'productDiscountPaise', 0, 'couponCode', NULL, 'couponDiscountPaise', 0,
      'deliveryFeePaise', 0, 'packagingFeePaise', 0, 'otherFeePaise', 0, 'taxableAmountPaise', 952381,
      'cgstPaise', 23809, 'sgstPaise', 23810, 'igstPaise', 0, 'roundingAdjustmentInr', 0, 'taxInclusive', true,
      'taxMode', 'intra_state_cgst_sgst', 'sellerState', 'Delhi', 'sellerGstin', '07AAACV1234F1Z5', 'supplyState', 'Delhi',
      'finalPayablePaise', 1000000, 'finalPayableInr', 10000
    ),
    'items', jsonb_build_array(jsonb_build_object(
      'productId', v_prod2, 'variantId', v_var2, 'quantity', 1,
      'snapshot', jsonb_build_object(
        'slug', 's5-cashmere-scarf', 'title', 'S5 Scarf', 'subtitle', 'Acc', 'sku', 'VDY-S5-SCRF-M',
        'hsnCode', '62149000', 'size', 'M', 'colorName', 'Ivory', 'quantity', 1, 'unitMrpPaise', 1000000,
        'unitSellingPaise', 1000000, 'unitDiscountPaise', 0, 'couponDiscountAllocatedPaise', 0, 'netLineAmountPaise', 1000000,
        'gstRatePercent', 5, 'taxableAmountPaise', 952381, 'cgstPaise', 23809, 'sgstPaise', 23810, 'igstPaise', 0,
        'totalTaxPaise', 47619, 'lineTotalWithTaxPaise', 1000000, 'publicId', 'scarf'
      )
    )),
    'timeline', '[]'::jsonb
  ))->>'id')::uuid;
  UPDATE public.orders SET created_at = '2026-12-20T18:00:00+05:30'::timestamptz WHERE id = v_ord_prev;

  -- Completed return refund confirmed in Dec 20 IST (300000 paise -> previous net = 1000000 - 300000 = 700000)
  INSERT INTO public.return_requests (
    id, return_number, order_id, order_number, customer_id, customer_name, request_type, reason, status
  ) VALUES (
    v_ret_prev, 'RET-FIN-D20', v_ord_prev, 'VDY-FIN-D20', v_cust1, 'Aarav', 'return', 'size_fit', 'Refunded'
  );
  INSERT INTO public.return_refunds (
    return_id, order_id, refund_id, product_refund_paise, gst_reversal_paise, shipping_refund_paise,
    total_refund_paise, status, initiated_by_admin_id, created_at_ist, confirmed_at_ist
  ) VALUES (
    v_ret_prev, v_ord_prev, 'RET-RFND-D20', 300000, 14286, 0, 300000, 'completed',
    v_adm1, '2026-12-20T19:00:00+05:30'::timestamptz, '2026-12-20T23:59:59+05:30'::timestamptz
  );

  -- Two orders on 2026-12-21 IST:
  -- Order Curr1 (₹8,000 with NULL COGS, has ₹2,000 completed return_refund confirmed Dec 21 AND ₹500 distinct order_refunds)
  v_ord_curr1 := (public.create_order_with_reservations(jsonb_build_object(
    'orderNumber', 'VDY-FIN-D21-A', 'gatewayOrderRef', 'gw-fin-d21-a',
    'customerId', v_cust1, 'orderStatus', 'returned', 'paymentStatus', 'paid', 'paymentMethod', 'cashfree_online',
    'estimatedDeliveryText', 'Delivered', 'expiresAt', (now() + interval '1 day')::text, 'couponId', NULL,
    'shippingAddress', jsonb_build_object(
      'id', 'a1', 'fullName', 'Buyer D21A', 'mobileNumber', '9810000101', 'houseFlatNumber', '1',
      'streetArea', 'S', 'city', 'New Delhi', 'state', 'Delhi', 'pinCode', '110001', 'country', 'India', 'addressType', 'Home', 'isDefault', true
    ),
    'billing', jsonb_build_object(
      'currency', 'INR', 'productSubtotalPaise', 800000, 'productDiscountPaise', 0, 'couponCode', NULL, 'couponDiscountPaise', 0,
      'deliveryFeePaise', 0, 'packagingFeePaise', 0, 'otherFeePaise', 0, 'taxableAmountPaise', 761905,
      'cgstPaise', 19047, 'sgstPaise', 19048, 'igstPaise', 0, 'roundingAdjustmentInr', 0, 'taxInclusive', true,
      'taxMode', 'intra_state_cgst_sgst', 'sellerState', 'Delhi', 'sellerGstin', '07AAACV1234F1Z5', 'supplyState', 'Delhi',
      'finalPayablePaise', 800000, 'finalPayableInr', 8000
    ),
    'items', jsonb_build_array(jsonb_build_object(
      'productId', v_prod2, 'variantId', v_var2, 'quantity', 2,
      'snapshot', jsonb_build_object(
        'slug', 's5-cashmere-scarf', 'title', 'S5 Scarf', 'subtitle', 'Acc', 'sku', 'VDY-S5-SCRF-M',
        'hsnCode', '62149000', 'size', 'M', 'colorName', 'Ivory', 'quantity', 2, 'unitMrpPaise', 400000,
        'unitSellingPaise', 400000, 'unitDiscountPaise', 0, 'couponDiscountAllocatedPaise', 0, 'netLineAmountPaise', 800000,
        'gstRatePercent', 5, 'taxableAmountPaise', 761905, 'cgstPaise', 19047, 'sgstPaise', 19048, 'igstPaise', 0,
        'totalTaxPaise', 38095, 'lineTotalWithTaxPaise', 800000, 'publicId', 'scarf'
      )
    )),
    'timeline', '[]'::jsonb
  ))->>'id')::uuid;
  UPDATE public.orders SET created_at = '2026-12-21T00:00:00+05:30'::timestamptz WHERE id = v_ord_curr1;

  -- Order Curr2 (₹4,000 on Dec 21 with pending return refund which MUST be excluded)
  v_ord_curr2 := (public.create_order_with_reservations(jsonb_build_object(
    'orderNumber', 'VDY-FIN-D21-B', 'gatewayOrderRef', 'gw-fin-d21-b',
    'customerId', v_cust1, 'orderStatus', 'delivered', 'paymentStatus', 'paid', 'paymentMethod', 'cashfree_online',
    'estimatedDeliveryText', 'Delivered', 'expiresAt', (now() + interval '1 day')::text, 'couponId', NULL,
    'shippingAddress', jsonb_build_object(
      'id', 'a1', 'fullName', 'Buyer D21B', 'mobileNumber', '9810000101', 'houseFlatNumber', '1',
      'streetArea', 'S', 'city', 'New Delhi', 'state', 'Delhi', 'pinCode', '110001', 'country', 'India', 'addressType', 'Home', 'isDefault', true
    ),
    'billing', jsonb_build_object(
      'currency', 'INR', 'productSubtotalPaise', 400000, 'productDiscountPaise', 0, 'couponCode', NULL, 'couponDiscountPaise', 0,
      'deliveryFeePaise', 0, 'packagingFeePaise', 0, 'otherFeePaise', 0, 'taxableAmountPaise', 357143,
      'cgstPaise', 21428, 'sgstPaise', 21429, 'igstPaise', 0, 'roundingAdjustmentInr', 0, 'taxInclusive', true,
      'taxMode', 'intra_state_cgst_sgst', 'sellerState', 'Delhi', 'sellerGstin', '07AAACV1234F1Z5', 'supplyState', 'Delhi',
      'finalPayablePaise', 400000, 'finalPayableInr', 4000
    ),
    'items', jsonb_build_array(jsonb_build_object(
      'productId', v_prod1, 'variantId', v_var1, 'quantity', 1,
      'snapshot', jsonb_build_object(
        'slug', 's5-melton-coat', 'title', 'S5 Coat', 'subtitle', 'Wool', 'sku', 'VDY-S5-COAT-M',
        'hsnCode', '62019300', 'size', 'M', 'colorName', 'Obsidian', 'quantity', 1, 'unitMrpPaise', 400000,
        'unitSellingPaise', 400000, 'unitDiscountPaise', 0, 'couponDiscountAllocatedPaise', 0, 'netLineAmountPaise', 400000,
        'gstRatePercent', 12, 'taxableAmountPaise', 357143, 'cgstPaise', 21428, 'sgstPaise', 21429, 'igstPaise', 0,
        'totalTaxPaise', 42857, 'lineTotalWithTaxPaise', 400000, 'publicId', 'front'
      )
    )),
    'timeline', '[]'::jsonb
  ))->>'id')::uuid;
  UPDATE public.orders SET created_at = '2026-12-21T23:59:59+05:30'::timestamptz WHERE id = v_ord_curr2;

  INSERT INTO public.order_refunds (
    order_id, order_number, gateway_order_ref, refund_id, amount_paise, status, reason, initiated_by_admin_id
  ) VALUES (
    v_ord_curr1, 'VDY-FIN-D21-A', 'gw-fin-d21-a', 'ORD-RF-D21', 50000, 'completed', 'Partial fee refund', v_adm1
  );

  INSERT INTO public.return_requests (
    id, return_number, order_id, order_number, customer_id, customer_name, request_type, reason, status
  ) VALUES
    (v_ret_curr1, 'RET-FIN-D21-A', v_ord_curr1, 'VDY-FIN-D21-A', v_cust1, 'Aarav', 'return', 'size_fit', 'Refunded'),
    (v_ret_pend, 'RET-FIN-D21-B', v_ord_curr2, 'VDY-FIN-D21-B', v_cust1, 'Aarav', 'return', 'size_fit', 'Refund Pending');

  INSERT INTO public.return_refunds (
    return_id, order_id, refund_id, product_refund_paise, gst_reversal_paise, shipping_refund_paise,
    total_refund_paise, status, initiated_by_admin_id, created_at_ist, confirmed_at_ist
  ) VALUES
    (v_ret_curr1, v_ord_curr1, 'RET-RFND-D21-A', 200000, 9524, 0, 200000, 'completed', v_adm1, '2026-12-21T10:00:00+05:30'::timestamptz, '2026-12-21T15:00:00+05:30'::timestamptz),
    (v_ret_pend, v_ord_curr2, 'RET-RFND-D21-B', 100000, 10714, 0, 100000, 'pending', v_adm1, '2026-12-21T20:00:00+05:30'::timestamptz, NULL);

  -- Assert admin_load_finance_dataset_ist('2026-12-21', '2026-12-21')
  v_fin_dec6 := public.admin_load_finance_dataset_ist('2026-12-21'::date, '2026-12-21'::date);
  -- Order 0 (D21-A): 50000 order_refunds + 200000 completed return_refunds = 250000; NULL COGS preserved!
  IF (v_fin_dec6->'orders'->0->>'refundedPaise')::bigint <> 250000
     OR (v_fin_dec6->'orders'->1->>'refundedPaise')::bigint <> 0
     OR jsonb_typeof(v_fin_dec6->'orders'->0->'items'->0->'unitCostPaise') <> 'null' THEN
    RAISE EXCEPTION 'Finance current-period return refunds or NULL COGS mismatch: %', v_fin_dec6->'orders';
  END IF;
  -- Previous period (Dec 20): 1000000 gross - 300000 completed return refund = 700000 netRevenuePaise
  IF (v_fin_dec6->'previousPeriodSummary'->>'netRevenuePaise')::bigint <> 700000
     OR (v_fin_dec6->'previousPeriodSummary'->>'totalOrders')::integer <> 1 THEN
    RAISE EXCEPTION 'Finance previousPeriodSummary return_refunds mismatch: %', v_fin_dec6->'previousPeriodSummary';
  END IF;

  -- Assert admin_load_dashboard_snapshot_ist('2026-12-21', '2026-12-21', '2026-12-21')
  -- Gross sales: 8000 + 4000 = 12000.00 INR; Refunds: 500 + 2000 = 2500.00 INR => netRevenueInr = 9500.00!
  v_dash_dec6 := public.admin_load_dashboard_snapshot_ist('2026-12-21'::date, '2026-12-21'::date, '2026-12-21'::date);
  IF (v_dash_dec6->'orderMetrics'->>'grossSalesInr')::numeric <> 12000.00
     OR (v_dash_dec6->'orderMetrics'->>'netRevenueInr')::numeric <> 9500.00
     OR (v_dash_dec6->'trends'->0->>'label') <> '2026-12-21'
     OR (v_dash_dec6->'trends'->0->>'revenueInr')::numeric <> 9500.00
     OR jsonb_typeof(v_dash_dec6->'financialCosts'->'productCostInr') <> 'null'
     OR jsonb_typeof(v_dash_dec6->'financialCosts'->'shippingCostInr') <> 'null' THEN
    RAISE EXCEPTION 'Dashboard return refunds or NULL financial cost mismatch: %', v_dash_dec6;
  END IF;

  RAISE NOTICE 'PASS [6/7]: Finance & Dashboard return_refunds (confirmed_at_ist), prev period, trends & NULL COGS verified.';
END
$$;

-- ------------------------------------------------------------------------------
-- 7. Security: FORCE RLS, anon/authenticated Denials, Append-Only 42501 & Cascade Guards
-- ------------------------------------------------------------------------------
DO $$
DECLARE
  v_role     text;
  v_tbl      text;
  v_cnt      integer;
  v_ret1_id  uuid := current_setting('test.s5_ret1_id')::uuid;
  v_ch3_id   uuid := current_setting('test.s5_ch3_id')::uuid;
  v_rev2_id  uuid := current_setting('test.s5_rev2_id')::uuid;
  v_all_tbls text[] := ARRAY[
    'return_policy_configs', 'return_requests', 'return_items', 'return_timeline_events',
    'return_pickups', 'return_refunds', 'delivery_otp_challenges', 'delivery_verification_events',
    'product_reviews', 'review_media', 'review_reports', 'review_official_responses',
    'review_moderation_history'
  ];
  v_mutable  text[] := ARRAY[
    'return_policy_configs', 'return_requests', 'return_items', 'return_pickups',
    'return_refunds', 'delivery_otp_challenges', 'product_reviews', 'review_media',
    'review_reports', 'review_official_responses'
  ];
  v_append   text[] := ARRAY[
    'return_timeline_events', 'delivery_verification_events', 'review_moderation_history'
  ];
  v_rpcs     text[] := ARRAY[
    'public.create_return_request_atomic(jsonb)',
    'public.transition_return_request_atomic(uuid, text, text, text, jsonb, jsonb, jsonb)',
    'public.schedule_return_pickup_atomic(uuid, jsonb, jsonb)',
    'public.update_return_pickup_status_atomic(uuid, text, text, jsonb)',
    'public.record_return_qc_atomic(uuid, text, text, text, jsonb, jsonb)',
    'public.restock_return_items_atomic(uuid, timestamptz, jsonb)',
    'public.initiate_return_refund_atomic(uuid, text, jsonb, jsonb)',
    'public.reconcile_return_refund_atomic(uuid, text, jsonb, jsonb)',
    'public.issue_delivery_otp_atomic(uuid, text, text, text, text, integer, timestamptz)',
    'public.verify_delivery_otp_atomic(text, uuid, text, timestamptz, text, jsonb, jsonb)',
    'public.moderate_product_review_atomic(text, uuid, text, text, text, text, text, uuid, text, text, jsonb, uuid, timestamptz, jsonb)'
  ];
  v_helpers  text[] := ARRAY[
    'public._is_valid_return_transition(text, text)',
    'public._append_return_timeline_event(uuid, jsonb)',
    'public._build_return_record_jsonb(uuid)',
    'public._build_delivery_otp_challenge_jsonb(public.delivery_otp_challenges)',
    'public._build_review_record_jsonb(uuid)'
  ];
  v_sig      text;
BEGIN
  -- 7a. Verify anon/authenticated denied on all 13 tables & 11 RPCs
  FOREACH v_role IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    FOREACH v_tbl IN ARRAY v_all_tbls LOOP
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
      SELECT count(*) INTO v_cnt FROM public.product_reviews;
      RAISE EXCEPTION 'Role % unexpectedly queried product_reviews', v_role;
    EXCEPTION WHEN SQLSTATE '42501' THEN
      NULL;
    END;
    BEGIN
      SELECT count(*) INTO v_cnt FROM public.delivery_otp_challenges;
      RAISE EXCEPTION 'Role % unexpectedly queried delivery_otp_challenges', v_role;
    EXCEPTION WHEN SQLSTATE '42501' THEN
      NULL;
    END;
    RESET ROLE;
  END LOOP;

  -- 7b. Verify service_role privilege split
  FOREACH v_tbl IN ARRAY v_mutable LOOP
    IF NOT pg_catalog.has_table_privilege('service_role', 'public.' || v_tbl, 'SELECT')
       OR NOT pg_catalog.has_table_privilege('service_role', 'public.' || v_tbl, 'INSERT')
       OR NOT pg_catalog.has_table_privilege('service_role', 'public.' || v_tbl, 'UPDATE')
       OR NOT pg_catalog.has_table_privilege('service_role', 'public.' || v_tbl, 'DELETE') THEN
      RAISE EXCEPTION 'service_role missing CRUD grant on public.%', v_tbl;
    END IF;
  END LOOP;

  FOREACH v_tbl IN ARRAY v_append LOOP
    IF NOT pg_catalog.has_table_privilege('service_role', 'public.' || v_tbl, 'SELECT')
       OR NOT pg_catalog.has_table_privilege('service_role', 'public.' || v_tbl, 'INSERT')
       OR pg_catalog.has_table_privilege('service_role', 'public.' || v_tbl, 'UPDATE')
       OR pg_catalog.has_table_privilege('service_role', 'public.' || v_tbl, 'DELETE') THEN
      RAISE EXCEPTION 'service_role privilege matrix violated on append-only table public.%', v_tbl;
    END IF;
  END LOOP;

  FOREACH v_sig IN ARRAY v_rpcs LOOP
    IF NOT pg_catalog.has_function_privilege('service_role', v_sig, 'EXECUTE') THEN
      RAISE EXCEPTION 'service_role missing EXECUTE on %', v_sig;
    END IF;
  END LOOP;

  FOREACH v_sig IN ARRAY v_helpers LOOP
    IF pg_catalog.has_function_privilege('service_role', v_sig, 'EXECUTE') THEN
      RAISE EXCEPTION 'Private helper % unexpectedly callable by service_role', v_sig;
    END IF;
  END LOOP;

  -- 7c. Direct & cascading immutability enforcement (SQLSTATE 42501) on 3 ledgers
  SET LOCAL ROLE service_role;
  BEGIN
    UPDATE public.return_timeline_events SET note = 'tamper';
    RAISE EXCEPTION 'UPDATE on return_timeline_events succeeded unexpectedly';
  EXCEPTION WHEN SQLSTATE '42501' THEN NULL;
  END;
  BEGIN
    DELETE FROM public.delivery_verification_events;
    RAISE EXCEPTION 'DELETE on delivery_verification_events succeeded unexpectedly';
  EXCEPTION WHEN SQLSTATE '42501' THEN NULL;
  END;
  BEGIN
    UPDATE public.review_moderation_history SET reason = 'tamper';
    RAISE EXCEPTION 'UPDATE on review_moderation_history succeeded unexpectedly';
  EXCEPTION WHEN SQLSTATE '42501' THEN NULL;
  END;
  RESET ROLE;

  -- Parent deletes MUST fail with 42501 rather than silently cascading away ledger history
  BEGIN
    DELETE FROM public.return_requests WHERE id = v_ret1_id;
    RAISE EXCEPTION 'Parent delete bypassed return_timeline_events immutability';
  EXCEPTION WHEN SQLSTATE '42501' THEN NULL;
  END;
  BEGIN
    DELETE FROM public.delivery_otp_challenges WHERE id = v_ch3_id;
    RAISE EXCEPTION 'Parent delete bypassed delivery_verification_events immutability';
  EXCEPTION WHEN SQLSTATE '42501' THEN NULL;
  END;
  BEGIN
    DELETE FROM public.product_reviews WHERE id = v_rev2_id;
    RAISE EXCEPTION 'Parent delete bypassed review_moderation_history immutability';
  EXCEPTION WHEN SQLSTATE '42501' THEN NULL;
  END;

  RAISE NOTICE 'PASS [7/7]: FORCE RLS, anon/authenticated denials, append-only 42501 & cascade immutability verified.';
END
$$;

ROLLBACK;
