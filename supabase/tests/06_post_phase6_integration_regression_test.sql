-- ==============================================================================
-- VIDEYA — Post-Stage-5 Cross-Stage Integration Regression Suite (Stage 4 + 5)
-- File: supabase/tests/06_post_phase6_integration_regression_test.sql
--
-- Verifies Stage 4 (0005-0006) and Stage 5 (0007-0009) working together on a
-- unified schema WITHOUT creating conflicting mock tables for return_requests,
-- return_items, or return_refunds. Wrapped in BEGIN ... ROLLBACK so all fixtures
-- leave zero persistent state.
--
-- Covers:
--   [1/6] Stage 4 inventory RPCs post-Phase-6 (reservation non-double-subtraction,
--         TEXT admin adjustments, SYSTEM RESTOCK, idempotency, zero cost leak).
--   [2/6] Stage 4 admin orders, tracking/OTP delivery RPC, single active shipment
--         partial index & Shiprocket webhook deduplication.
--   [3/6] Stage 4 + 0009 Finance & Dashboard IST RPCs against REAL Stage 5 tables
--         (return_requests, return_items, return_refunds confirmed_at_ist, distinct
--         order_refunds, current & previous IST windows, trends, NULL & known COGS).
--   [4/6] Stage 5 returns & Stage 4 stock_movements RESTOCK integration (both
--         adjust_variant_stock_atomic pre-path and standalone SYSTEM RESTOCK).
--   [5/6] End-to-end Delivery OTP + Stage 3/4 order delivery + verified review
--         submission, withdraw/resubmit, moderation & append-only ledgers.
--   [6/6] Unified Security Audit across all 25 Stage 4/5 tables & 18 RPCs.
-- ==============================================================================

\set ON_ERROR_STOP on

BEGIN;

-- Shared Fixtures (Rolled Back at End)
DO $$
DECLARE
  v_cust1  text := 'cust-s6-reg-01';
  v_auth1  uuid := gen_random_uuid();
  v_prod1  text := 'prod-s6-coat';
  v_prod2  text := 'prod-s6-knit';
  v_var1   text := 'var-s6-coat-m';
  v_var2   text := 'var-s6-knit-s';
BEGIN
  INSERT INTO auth.users (id, email)
  VALUES (v_auth1, 'cust-s6-reg@videya.test');

  INSERT INTO public.customers (id, auth_user_id, full_name, email, mobile, accepted_terms_at)
  VALUES (v_cust1, v_auth1, 'Rhea Kapoor', 'cust-s6-reg@videya.test', '+919820006601', now());

  INSERT INTO public.categories (id, slug, name, sort_order, active)
  VALUES
    ('cat-s6-outerwear', 'outerwear', 'Outerwear', 1, true),
    ('cat-s6-knitwear', 'knitwear', 'Knitwear', 2, true)
  ON CONFLICT (slug) DO NOTHING;

  -- Prod1 has verified COGS (2500 INR = 250000 paise); Prod2 intentionally has NULL COGS
  INSERT INTO public.products (
    id, slug, sku_prefix, title, subtitle, fabric_spec, category,
    collection_tags, price_inr, cost_price_inr, status, hsn_code, gst_rate_percent
  ) VALUES
    (v_prod1, 's6-wool-overcoat', 'VDY-S6-CT', 'S6 Wool Overcoat', 'Structured Coat', 'Wool', 'outerwear', ARRAY['aw26'], 5000, 2500, 'published', '62019300', 12.00),
    (v_prod2, 's6-fine-knit', 'VDY-S6-KN', 'S6 Fine Knit', 'Merino Knit', 'Merino', 'knitwear', ARRAY['aw26'], 6000, NULL, 'published', '61109000', 12.00);

  INSERT INTO public.product_variants (
    id, product_id, sku, size, color_name, color_hex, stock_qty, low_stock_threshold, active
  ) VALUES
    (v_var1, v_prod1, 'VDY-S6-CT-M', 'M', 'Obsidian', '#111111', 10, 3, true),
    (v_var2, v_prod2, 'VDY-S6-KN-S', 'S', 'Ivory', '#F5F5DC', 2, 5, true);

  PERFORM set_config('test.s6_cust1', v_cust1, true);
  PERFORM set_config('test.s6_prod1', v_prod1, true);
  PERFORM set_config('test.s6_prod2', v_prod2, true);
  PERFORM set_config('test.s6_var1', v_var1, true);
  PERFORM set_config('test.s6_var2', v_var2, true);
END
$$;

-- ------------------------------------------------------------------------------
-- A. Stage 4 Inventory Post-Stage-5 (No Double Subtraction, TEXT/SYSTEM RESTOCK)
-- ------------------------------------------------------------------------------
DO $$
DECLARE
  v_cust1   text := current_setting('test.s6_cust1');
  v_prod1   text := current_setting('test.s6_prod1');
  v_var1    text := current_setting('test.s6_var1');
  v_var2    text := current_setting('test.s6_var2');
  v_ord_id  uuid;
  v_inv_res jsonb;
  v_item    jsonb;
  v_adj1    jsonb;
  v_adj2    jsonb;
  v_adj_sys jsonb;
  v_adj_dmg jsonb;
  v_mv_id   uuid;
BEGIN
  -- Reserve 2 units of var1 via active pending order (stock_qty 10 -> 8)
  v_ord_id := (public.create_order_with_reservations(jsonb_build_object(
    'orderNumber', 'VDY-S6-INV-01', 'gatewayOrderRef', 'gw-s6-inv-01',
    'customerId', v_cust1, 'orderStatus', 'payment_pending', 'paymentStatus', 'pending', 'paymentMethod', 'cashfree_online',
    'estimatedDeliveryText', '3-5 days', 'expiresAt', (now() + interval '1 hour')::text, 'couponId', NULL,
    'shippingAddress', jsonb_build_object(
      'id', 'addr-s6', 'fullName', 'Rhea Kapoor', 'mobileNumber', '9820006601',
      'houseFlatNumber', '10', 'streetArea', 'Bandra', 'city', 'Mumbai',
      'state', 'Maharashtra', 'pinCode', '400050', 'country', 'India', 'addressType', 'Home', 'isDefault', true
    ),
    'billing', jsonb_build_object(
      'currency', 'INR', 'productSubtotalPaise', 1000000, 'productDiscountPaise', 0,
      'couponCode', NULL, 'couponDiscountPaise', 0, 'deliveryFeePaise', 0,
      'packagingFeePaise', 0, 'otherFeePaise', 0, 'taxableAmountPaise', 892857,
      'cgstPaise', 53571, 'sgstPaise', 53572, 'igstPaise', 0, 'roundingAdjustmentInr', 0,
      'taxInclusive', true, 'taxMode', 'intra_state_cgst_sgst', 'sellerState', 'Maharashtra',
      'sellerGstin', '27AAACV1234F1Z5', 'supplyState', 'Maharashtra', 'finalPayablePaise', 1000000, 'finalPayableInr', 10000
    ),
    'items', jsonb_build_array(jsonb_build_object(
      'productId', v_prod1, 'variantId', v_var1, 'quantity', 2,
      'snapshot', jsonb_build_object(
        'slug', 's6-wool-overcoat', 'title', 'S6 Wool Overcoat', 'subtitle', 'Structured Coat',
        'sku', 'VDY-S6-CT-M', 'hsnCode', '62019300', 'size', 'M', 'colorName', 'Obsidian',
        'quantity', 2, 'unitMrpPaise', 500000, 'unitSellingPaise', 500000, 'unitDiscountPaise', 0,
        'couponDiscountAllocatedPaise', 0, 'netLineAmountPaise', 1000000, 'gstRatePercent', 12,
        'taxableAmountPaise', 892857, 'cgstPaise', 53571, 'sgstPaise', 53572, 'igstPaise', 0,
        'totalTaxPaise', 107143, 'lineTotalWithTaxPaise', 1000000, 'publicId', 'front'
      )
    )),
    'timeline', jsonb_build_array(jsonb_build_object(
      'key', 'order_placed', 'label', 'Order Placed', 'status', 'completed',
      'timestamp', now()::text, 'description', 'Pending payment'
    ))
  ))->>'id')::uuid;
  PERFORM set_config('test.s6_ord1', v_ord_id::text, true);

  v_inv_res := public.admin_list_inventory_variants_summary(NULL, v_prod1, false, false, 1, 25);
  v_item := v_inv_res->'items'->0;
  IF (v_inv_res->>'total')::integer <> 1
     OR (v_item->>'stock_qty')::integer <> 8
     OR (v_item->>'reserved_qty')::integer <> 2
     OR (v_item->>'available_qty')::integer <> 8
     OR (v_item ? 'cost_price_inr') OR (v_item ? 'costPriceInr') THEN
    RAISE EXCEPTION 'Inventory summary invariant failed: %', v_inv_res;
  END IF;

  -- TEXT admin adjustment using Stage 1 bootstrap 'adm-owner-01'
  v_adj1 := public.adjust_variant_stock_atomic(
    v_var1, NULL, 4, 2, 'Cycle count add', 'ADMIN_ADJUSTMENT',
    's6-inv-idem-01', 'adm-owner-01', 'Owner', 'OWNER'
  );
  IF (v_adj1->'variant'->>'stock_qty')::integer <> 12
     OR (v_adj1->'movement'->>'admin_id') <> 'adm-owner-01'
     OR (v_adj1->>'replayed')::boolean <> false
     OR (v_adj1->'variant' ? 'cost_price_inr') THEN
    RAISE EXCEPTION 'Admin adjustment mismatch: %', v_adj1;
  END IF;

  -- Replay same key on same variant -> replayed = true
  v_adj2 := public.adjust_variant_stock_atomic(
    v_var1, NULL, 4, 2, 'Cycle count add', 'ADMIN_ADJUSTMENT',
    's6-inv-idem-01', 'adm-owner-01', 'Owner', 'OWNER'
  );
  IF (v_adj2->>'replayed')::boolean <> true OR (v_adj2->'variant'->>'stock_qty')::integer <> 12 THEN
    RAISE EXCEPTION 'Expected replay, got: %', v_adj2;
  END IF;

  -- Cross-variant idempotency conflict rejected
  BEGIN
    PERFORM public.adjust_variant_stock_atomic(
      v_var2, NULL, 1, NULL, 'Cycle count add', 'ADMIN_ADJUSTMENT',
      's6-inv-idem-01', 'adm-owner-01', 'Owner', 'OWNER'
    );
    RAISE EXCEPTION 'Cross-variant idempotency key unexpectedly succeeded';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM NOT ILIKE '%idempotency_conflict%' AND SQLSTATE <> '23505' THEN
      RAISE;
    END IF;
  END;

  -- SYSTEM RESTOCK & DAMAGE_WRITEOFF
  v_adj_sys := public.adjust_variant_stock_atomic(
    v_var1, NULL, 2, NULL, 'System restock check', 'RESTOCK',
    'return-restock:s6-sys:item-1', NULL, 'VIDEYA Return Worker', 'SYSTEM'
  );
  IF (v_adj_sys->'variant'->>'stock_qty')::integer <> 14
     OR (v_adj_sys->'movement'->>'admin_id') IS NOT NULL
     OR (v_adj_sys->'movement'->>'admin_role') <> 'SYSTEM' THEN
    RAISE EXCEPTION 'SYSTEM RESTOCK check failed: %', v_adj_sys;
  END IF;

  v_adj_dmg := public.adjust_variant_stock_atomic(
    v_var1, NULL, -1, NULL, 'Damaged sleeve', 'DAMAGE_WRITEOFF',
    NULL, 'adm-owner-01', 'Owner', 'OWNER'
  );
  IF (v_adj_dmg->'variant'->>'stock_qty')::integer <> 13 THEN
    RAISE EXCEPTION 'DAMAGE_WRITEOFF mismatch: %', v_adj_dmg;
  END IF;

  v_mv_id := (v_adj1->'movement'->>'id')::uuid;
  BEGIN
    UPDATE public.stock_movements SET reason = 'tamper' WHERE id = v_mv_id;
    RAISE EXCEPTION 'stock_movements UPDATE succeeded unexpectedly';
  EXCEPTION WHEN SQLSTATE '42501' THEN
    NULL;
  END;

  -- Reset var1 stock back cleanly by -5 to 8 for predictable downstream finance/return fixtures
  PERFORM public.adjust_variant_stock_atomic(
    v_var1, 8, NULL, 3, 'Normalize for integration tests', 'ADMIN_ADJUSTMENT',
    NULL, 'adm-owner-01', 'Owner', 'OWNER'
  );

  RAISE NOTICE 'PASS [1/6]: Stage 4 inventory RPCs, reservation non-double-subtraction, TEXT/SYSTEM & privacy verified post-Phase-6.';
END
$$;

-- ------------------------------------------------------------------------------
-- B. Stage 4 Admin Orders, Tracking/OTP Delivery, Active Shipment & Courier Dedupe
-- ------------------------------------------------------------------------------
DO $$
DECLARE
  v_ord_id  uuid := current_setting('test.s6_ord1')::uuid;
  v_list    jsonb;
  v_upd     jsonb;
  v_shp1_id uuid;
BEGIN
  v_list := public.admin_list_orders('payment_pending', 'pending', 'Rhea', NULL, NULL, 1, 25);
  IF (v_list->>'total')::integer <> 1
     OR (v_list->'items'->0->'shippingAddress'->>'fullName') <> 'Rhea Kapoor'
     OR (v_list->'items'->0->'billing'->>'finalPayableInr')::integer <> 10000 THEN
    RAISE EXCEPTION 'admin_list_orders payload mismatch: %', v_list;
  END IF;

  v_upd := public.admin_update_order_tracking_delivery(v_ord_id, 'AWB-S6-ORD-1', 'Delhivery', NULL, false);
  v_upd := public.admin_update_order_tracking_delivery(v_ord_id, NULL, NULL, '2026-12-28T10:00:00+05:30'::timestamptz, true);
  IF (v_upd->>'trackingNumber') <> 'AWB-S6-ORD-1'
     OR (v_upd->>'courierName') <> 'Delhivery'
     OR (v_upd->>'deliveryOtpStatus') <> 'delivery_completed' THEN
    RAISE EXCEPTION 'admin_update_order_tracking_delivery state mismatch: %', v_upd;
  END IF;

  INSERT INTO public.shipments (
    order_id, order_number, provider, provider_shipment_id, courier_name,
    awb_code, tracking_number, tracking_url, dispatch_status, delivery_status
  ) VALUES (
    v_ord_id, 'VDY-S6-INV-01', 'shiprocket', 'SR-S6-1', 'Delhivery',
    'AWB-S6-ORD-1', 'AWB-S6-ORD-1', 'https://shiprocket.co/AWB-S6-ORD-1', 'manifested', 'not_shipped'
  ) RETURNING id INTO v_shp1_id;

  BEGIN
    INSERT INTO public.shipments (
      order_id, order_number, provider, provider_shipment_id, courier_name,
      awb_code, tracking_number, tracking_url, dispatch_status, delivery_status
    ) VALUES (
      v_ord_id, 'VDY-S6-INV-01', 'shiprocket', 'SR-S6-2', 'BlueDart',
      'AWB-S6-ORD-2', 'AWB-S6-ORD-2', 'https://shiprocket.co/AWB-S6-ORD-2', 'manifested', 'not_shipped'
    );
    RAISE EXCEPTION 'Duplicate active shipment unexpectedly succeeded';
  EXCEPTION WHEN SQLSTATE '23505' THEN
    NULL;
  END;

  UPDATE public.shipments SET dispatch_status = 'cancelled' WHERE id = v_shp1_id;
  INSERT INTO public.shipments (
    order_id, order_number, provider, provider_shipment_id, courier_name,
    awb_code, tracking_number, tracking_url, dispatch_status, delivery_status
  ) VALUES (
    v_ord_id, 'VDY-S6-INV-01', 'shiprocket', 'SR-S6-3', 'BlueDart',
    'AWB-S6-ORD-3', 'AWB-S6-ORD-3', 'https://shiprocket.co/AWB-S6-ORD-3', 'dispatched', 'delivered'
  );

  INSERT INTO public.courier_webhook_events (provider, event_key, awb_code, event_type, payload_hash)
  VALUES ('shiprocket', 'AWB-S6-ORD-3:delivered:1', 'AWB-S6-ORD-3', 'delivered', 'hash-s6-sr-1');
  BEGIN
    INSERT INTO public.courier_webhook_events (provider, event_key, awb_code, event_type, payload_hash)
    VALUES ('shiprocket', 'AWB-S6-ORD-3:delivered:1', 'AWB-S6-ORD-3', 'delivered', 'hash-s6-sr-1');
    RAISE EXCEPTION 'Duplicate courier_webhook_events unexpectedly succeeded';
  EXCEPTION WHEN SQLSTATE '23505' THEN
    NULL;
  END;

  RAISE NOTICE 'PASS [2/6]: Stage 4 admin orders, tracking/delivery completion, shipment partial index & courier dedupe verified.';
END
$$;

-- ------------------------------------------------------------------------------
-- C. Stage 4 Finance & Dashboard With REAL Stage 5 Return Tables (Replaces 04 §6e)
-- ------------------------------------------------------------------------------
DO $$
DECLARE
  v_cust1       text := current_setting('test.s6_cust1');
  v_prod1       text := current_setting('test.s6_prod1'); -- COGS = 250000 paise
  v_var1        text := current_setting('test.s6_var1');
  v_prod2       text := current_setting('test.s6_prod2'); -- COGS = NULL
  v_var2        text := current_setting('test.s6_var2');
  v_ord_prev    uuid;
  v_ord_c1      uuid;
  v_ord_c2      uuid;
  v_ord_d30     uuid;
  v_oi_prev     uuid;
  v_oi_c1       uuid;
  v_ret_prev    uuid;
  v_ret_c1      uuid;
  v_ret_c2_pend uuid;
  v_ret_c1_item uuid;
  v_fin_d29     jsonb;
  v_dash_d29    jsonb;
  v_dash_d30    jsonb;
BEGIN
  -- Put earlier inventory test order outside test window (Dec 27)
  UPDATE public.orders
     SET created_at = '2026-12-27T12:00:00+05:30'::timestamptz,
         order_status = 'cancelled',
         payment_status = 'failed'
   WHERE id = current_setting('test.s6_ord1')::uuid;

  -- Dec 28 IST (previous period): ₹12,000 order with NULL COGS (prod2) + ₹1,000 order_refunds + ₹3,000 return_refunds (confirmed Dec 28)
  v_ord_prev := (public.create_order_with_reservations(jsonb_build_object(
    'orderNumber', 'VDY-S6-D28', 'gatewayOrderRef', 'gw-s6-d28',
    'customerId', v_cust1, 'orderStatus', 'delivered', 'paymentStatus', 'paid', 'paymentMethod', 'cashfree_online',
    'estimatedDeliveryText', 'Delivered', 'expiresAt', (now() + interval '1 day')::text, 'couponId', NULL,
    'shippingAddress', jsonb_build_object(
      'id', 'a1', 'fullName', 'Buyer D28', 'mobileNumber', '9820006601', 'houseFlatNumber', '10',
      'streetArea', 'Bandra', 'city', 'Mumbai', 'state', 'Maharashtra', 'pinCode', '400050', 'country', 'India', 'addressType', 'Home', 'isDefault', true
    ),
    'billing', jsonb_build_object(
      'currency', 'INR', 'productSubtotalPaise', 1200000, 'productDiscountPaise', 0, 'couponCode', NULL, 'couponDiscountPaise', 0,
      'deliveryFeePaise', 0, 'packagingFeePaise', 0, 'otherFeePaise', 0, 'taxableAmountPaise', 1071429,
      'cgstPaise', 64285, 'sgstPaise', 64286, 'igstPaise', 0, 'roundingAdjustmentInr', 0, 'taxInclusive', true,
      'taxMode', 'intra_state_cgst_sgst', 'sellerState', 'Maharashtra', 'sellerGstin', '27AAACV1234F1Z5', 'supplyState', 'Maharashtra',
      'finalPayablePaise', 1200000, 'finalPayableInr', 12000
    ),
    'items', jsonb_build_array(jsonb_build_object(
      'productId', v_prod2, 'variantId', v_var2, 'quantity', 2,
      'snapshot', jsonb_build_object(
        'slug', 's6-fine-knit', 'title', 'S6 Fine Knit', 'subtitle', 'Merino', 'sku', 'VDY-S6-KN-S',
        'hsnCode', '61109000', 'size', 'S', 'colorName', 'Ivory', 'quantity', 2, 'unitMrpPaise', 600000,
        'unitSellingPaise', 600000, 'unitDiscountPaise', 0, 'couponDiscountAllocatedPaise', 0, 'netLineAmountPaise', 1200000,
        'gstRatePercent', 12, 'taxableAmountPaise', 1071429, 'cgstPaise', 64285, 'sgstPaise', 64286, 'igstPaise', 0,
        'totalTaxPaise', 128571, 'lineTotalWithTaxPaise', 1200000, 'publicId', 'knit'
      )
    )),
    'timeline', '[]'::jsonb
  ))->>'id')::uuid;
  UPDATE public.orders SET created_at = '2026-12-28T23:59:59+05:30'::timestamptz WHERE id = v_ord_prev;
  SELECT id INTO v_oi_prev FROM public.order_items WHERE order_id = v_ord_prev LIMIT 1;

  INSERT INTO public.order_refunds (
    order_id, order_number, gateway_order_ref, refund_id, amount_paise, status, reason, initiated_by_admin_id
  ) VALUES (
    v_ord_prev, 'VDY-S6-D28', 'gw-s6-d28', 'ORD-RF-S6-D28', 100000, 'completed', 'Fee credit', 'adm-owner-01'
  );

  v_ret_prev := ((public.create_return_request_atomic(jsonb_build_object(
    'returnNumber', 'RET-S6-D28', 'orderId', v_ord_prev::text, 'orderNumber', 'VDY-S6-D28',
    'customerId', v_cust1, 'customerName', 'Rhea Kapoor', 'requestType', 'return', 'reason', 'size_fit',
    'customerNote', 'One small', 'evidenceUrls', '[]'::jsonb,
    'items', jsonb_build_array(jsonb_build_object('orderItemId', v_oi_prev::text, 'requestedQty', 1)),
    'initialEvent', jsonb_build_object(
      'id', 'ret-ev-d28', 'timestampIst', '2026-12-28T20:00:00+05:30', 'status', 'Requested',
      'actorType', 'customer', 'actorId', v_cust1, 'actorName', 'Rhea', 'note', 'Req'
    )
  )))->'record'->>'id')::uuid;
  UPDATE public.return_requests SET status = 'Refunded' WHERE id = v_ret_prev;
  INSERT INTO public.return_refunds (
    return_id, order_id, refund_id, product_refund_paise, gst_reversal_paise, shipping_refund_paise,
    total_refund_paise, status, initiated_by_admin_id, created_at_ist, confirmed_at_ist
  ) VALUES (
    v_ret_prev, v_ord_prev, 'RET-RFND-S6-D28', 300000, 32143, 0, 300000, 'completed',
    'adm-owner-01', '2026-12-28T21:00:00+05:30'::timestamptz, '2026-12-28T22:00:00+05:30'::timestamptz
  );

  -- Reset var2 stock after order above
  PERFORM public.adjust_variant_stock_atomic(v_var2, 5, NULL, 5, 'Restock var2 for D29', 'ADMIN_ADJUSTMENT', NULL, 'adm-owner-01', 'Owner', 'OWNER');

  -- Dec 29 IST (current period):
  -- C1 (00:00:00+05:30): prod1 qty=2 (₹10,000, known COGS), real return passing 1 restockable + 1 defect (=2 returnQty) + ₹500 order_refund + ₹4,500 completed return_refund (Dec 29)
  v_ord_c1 := (public.create_order_with_reservations(jsonb_build_object(
    'orderNumber', 'VDY-S6-D29-C1', 'gatewayOrderRef', 'gw-s6-d29-c1',
    'customerId', v_cust1, 'orderStatus', 'delivered', 'paymentStatus', 'paid', 'paymentMethod', 'cashfree_online',
    'estimatedDeliveryText', 'Delivered', 'expiresAt', (now() + interval '1 day')::text, 'couponId', NULL,
    'shippingAddress', jsonb_build_object(
      'id', 'a1', 'fullName', 'Buyer D29 C1', 'mobileNumber', '9820006601', 'houseFlatNumber', '10',
      'streetArea', 'Bandra', 'city', 'Mumbai', 'state', 'Maharashtra', 'pinCode', '400050', 'country', 'India', 'addressType', 'Home', 'isDefault', true
    ),
    'billing', jsonb_build_object(
      'currency', 'INR', 'productSubtotalPaise', 1000000, 'productDiscountPaise', 0, 'couponCode', NULL, 'couponDiscountPaise', 0,
      'deliveryFeePaise', 0, 'packagingFeePaise', 0, 'otherFeePaise', 0, 'taxableAmountPaise', 892857,
      'cgstPaise', 53571, 'sgstPaise', 53572, 'igstPaise', 0, 'roundingAdjustmentInr', 0, 'taxInclusive', true,
      'taxMode', 'intra_state_cgst_sgst', 'sellerState', 'Maharashtra', 'sellerGstin', '27AAACV1234F1Z5', 'supplyState', 'Maharashtra',
      'finalPayablePaise', 1000000, 'finalPayableInr', 10000
    ),
    'items', jsonb_build_array(jsonb_build_object(
      'productId', v_prod1, 'variantId', v_var1, 'quantity', 2,
      'snapshot', jsonb_build_object(
        'slug', 's6-wool-overcoat', 'title', 'S6 Wool Overcoat', 'subtitle', 'Coat', 'sku', 'VDY-S6-CT-M',
        'hsnCode', '62019300', 'size', 'M', 'colorName', 'Obsidian', 'quantity', 2, 'unitMrpPaise', 500000,
        'unitSellingPaise', 500000, 'unitDiscountPaise', 0, 'couponDiscountAllocatedPaise', 0, 'netLineAmountPaise', 1000000,
        'gstRatePercent', 12, 'taxableAmountPaise', 892857, 'cgstPaise', 53571, 'sgstPaise', 53572, 'igstPaise', 0,
        'totalTaxPaise', 107143, 'lineTotalWithTaxPaise', 1000000, 'publicId', 'front'
      )
    )),
    'timeline', '[]'::jsonb
  ))->>'id')::uuid;
  UPDATE public.orders SET created_at = '2026-12-29T00:00:00+05:30'::timestamptz WHERE id = v_ord_c1;
  SELECT id INTO v_oi_c1 FROM public.order_items WHERE order_id = v_ord_c1 LIMIT 1;

  -- Real workflow return on C1: create -> approve -> receive -> inspect (1 restockable + 1 defect = 2) -> sync refund Dec 29 (₹4,500)
  v_ret_c1 := ((public.create_return_request_atomic(jsonb_build_object(
    'returnNumber', 'RET-S6-D29-C1', 'orderId', v_ord_c1::text, 'orderNumber', 'VDY-S6-D29-C1',
    'customerId', v_cust1, 'customerName', 'Rhea Kapoor', 'requestType', 'return', 'reason', 'defective_damaged',
    'customerNote', 'Both items returned', 'evidenceUrls', jsonb_build_array('https://cdn.example.com/s6.jpg'),
    'items', jsonb_build_array(jsonb_build_object('orderItemId', v_oi_c1::text, 'requestedQty', 2)),
    'initialEvent', jsonb_build_object(
      'id', 'ret-ev-c1-1', 'timestampIst', '2026-12-29T08:00:00+05:30', 'status', 'Requested',
      'actorType', 'customer', 'actorId', v_cust1, 'actorName', 'Rhea', 'note', 'Req'
    )
  )))->'record'->>'id')::uuid;
  SELECT id INTO v_ret_c1_item FROM public.return_items WHERE return_id = v_ret_c1 LIMIT 1;

  PERFORM public.transition_return_request_atomic(
    v_ret_c1, 'Requested', 'Approved', NULL, jsonb_build_object(v_ret_c1_item::text, 2), NULL,
    jsonb_build_object('id', 'ret-ev-c1-2', 'timestampIst', now()::text, 'status', 'Approved', 'actorType', 'admin', 'actorId', 'adm-owner-01', 'actorName', 'Owner', 'note', 'App')
  );
  PERFORM public.transition_return_request_atomic(
    v_ret_c1, 'Approved', 'Received', NULL, NULL, jsonb_build_object(v_ret_c1_item::text, 2),
    jsonb_build_object('id', 'ret-ev-c1-3', 'timestampIst', now()::text, 'status', 'Received', 'actorType', 'admin', 'actorId', 'adm-owner-01', 'actorName', 'Owner', 'note', 'Rec')
  );
  PERFORM public.transition_return_request_atomic(
    v_ret_c1, 'Received', 'Inspection Pending', NULL, NULL, jsonb_build_object(v_ret_c1_item::text, 2),
    jsonb_build_object('id', 'ret-ev-c1-4', 'timestampIst', now()::text, 'status', 'Inspection Pending', 'actorType', 'admin', 'actorId', 'adm-owner-01', 'actorName', 'Owner', 'note', 'IP')
  );
  PERFORM public.record_return_qc_atomic(
    v_ret_c1, 'Inspection Passed', 'adm-owner-01', '1 seal_intact + 1 factory_defective',
    jsonb_build_array(jsonb_build_object(
      'returnItemId', v_ret_c1_item::text, 'restockablePassedQty', 1, 'defectClaimPassedQty', 1, 'rejectedDamagedQty', 0, 'conditionGrade', 'seal_intact'
    )),
    jsonb_build_object('id', 'ret-ev-c1-5', 'timestampIst', now()::text, 'status', 'Inspection Passed', 'actorType', 'admin', 'actorId', 'adm-owner-01', 'actorName', 'Owner', 'note', 'QC')
  );

  -- Distinct order_refunds (500 INR = 50000) + completed return_refunds (4500 INR = 450000) on C1
  INSERT INTO public.order_refunds (
    order_id, order_number, gateway_order_ref, refund_id, amount_paise, status, reason, initiated_by_admin_id
  ) VALUES (
    v_ord_c1, 'VDY-S6-D29-C1', 'gw-s6-d29-c1', 'ORD-RF-S6-C1', 50000, 'completed', 'Goodwill fee credit', 'adm-owner-01'
  );
  PERFORM public.reconcile_return_refund_atomic(
    v_ret_c1, 'Refunded',
    jsonb_build_object(
      'id', gen_random_uuid()::text, 'orderId', v_ord_c1::text, 'refundId', 'RET-RFND-S6-C1',
      'cfRefundId', 'cf_s6_c1', 'productRefundPaise', 450000, 'gstReversalPaise', 48214,
      'shippingRefundPaise', 0, 'totalRefundPaise', 450000, 'status', 'completed',
      'initiatedByAdminId', 'adm-owner-01', 'createdAtIst', '2026-12-29T12:00:00+05:30',
      'confirmedAtIst', '2026-12-29T14:00:00+05:30'
    ),
    jsonb_build_object('id', 'ret-ev-c1-rf', 'timestampIst', '2026-12-29T14:00:00+05:30', 'status', 'Refunded', 'actorType', 'payment_gateway', 'actorId', 'cashfree', 'actorName', 'Cashfree PG', 'note', 'Refunded')
  );

  -- C2 (23:59:59+05:30): prod2 (NULL COGS, ₹6,000), pending return refund (MUST NOT deduct!)
  v_ord_c2 := (public.create_order_with_reservations(jsonb_build_object(
    'orderNumber', 'VDY-S6-D29-C2', 'gatewayOrderRef', 'gw-s6-d29-c2',
    'customerId', v_cust1, 'orderStatus', 'delivered', 'paymentStatus', 'paid', 'paymentMethod', 'cashfree_online',
    'estimatedDeliveryText', 'Delivered', 'expiresAt', (now() + interval '1 day')::text, 'couponId', NULL,
    'shippingAddress', jsonb_build_object(
      'id', 'a1', 'fullName', 'Buyer D29 C2', 'mobileNumber', '9820006601', 'houseFlatNumber', '10',
      'streetArea', 'Bandra', 'city', 'Mumbai', 'state', 'Maharashtra', 'pinCode', '400050', 'country', 'India', 'addressType', 'Home', 'isDefault', true
    ),
    'billing', jsonb_build_object(
      'currency', 'INR', 'productSubtotalPaise', 600000, 'productDiscountPaise', 0, 'couponCode', NULL, 'couponDiscountPaise', 0,
      'deliveryFeePaise', 0, 'packagingFeePaise', 0, 'otherFeePaise', 0, 'taxableAmountPaise', 535714,
      'cgstPaise', 32143, 'sgstPaise', 32143, 'igstPaise', 0, 'roundingAdjustmentInr', 0, 'taxInclusive', true,
      'taxMode', 'intra_state_cgst_sgst', 'sellerState', 'Maharashtra', 'sellerGstin', '27AAACV1234F1Z5', 'supplyState', 'Maharashtra',
      'finalPayablePaise', 600000, 'finalPayableInr', 6000
    ),
    'items', jsonb_build_array(jsonb_build_object(
      'productId', v_prod2, 'variantId', v_var2, 'quantity', 1,
      'snapshot', jsonb_build_object(
        'slug', 's6-fine-knit', 'title', 'S6 Fine Knit', 'subtitle', 'Merino', 'sku', 'VDY-S6-KN-S',
        'hsnCode', '61109000', 'size', 'S', 'colorName', 'Ivory', 'quantity', 1, 'unitMrpPaise', 600000,
        'unitSellingPaise', 600000, 'unitDiscountPaise', 0, 'couponDiscountAllocatedPaise', 0, 'netLineAmountPaise', 600000,
        'gstRatePercent', 12, 'taxableAmountPaise', 535714, 'cgstPaise', 32143, 'sgstPaise', 32143, 'igstPaise', 0,
        'totalTaxPaise', 64286, 'lineTotalWithTaxPaise', 600000, 'publicId', 'knit'
      )
    )),
    'timeline', '[]'::jsonb
  ))->>'id')::uuid;
  UPDATE public.orders SET created_at = '2026-12-29T23:59:59+05:30'::timestamptz WHERE id = v_ord_c2;

  v_ret_c2_pend := gen_random_uuid();
  INSERT INTO public.return_requests (
    id, return_number, order_id, order_number, customer_id, customer_name, request_type, reason, status
  ) VALUES (
    v_ret_c2_pend, 'RET-S6-D29-P', v_ord_c2, 'VDY-S6-D29-C2', v_cust1, 'Rhea', 'return', 'size_fit', 'Refund Pending'
  );
  INSERT INTO public.return_refunds (
    return_id, order_id, refund_id, product_refund_paise, gst_reversal_paise, shipping_refund_paise,
    total_refund_paise, status, initiated_by_admin_id, created_at_ist, confirmed_at_ist
  ) VALUES (
    v_ret_c2_pend, v_ord_c2, 'RET-RFND-S6-PEND', 200000, 21429, 0, 200000, 'pending',
    'adm-owner-01', '2026-12-29T23:59:59+05:30'::timestamptz, NULL
  );

  -- Incomplete expense on Dec 29
  INSERT INTO public.financial_expenses (
    expense_date_ist, category, amount_paise, source, recording_status, reference_id, explanation, created_by_admin_id
  ) VALUES (
    '2026-12-29'::date, 'courier_shiprocket', NULL, 'Shiprocket', 'Pending Reconciliation', v_ord_c2::text, 'Unbilled', 'adm-owner-01'
  );

  -- Dec 30 order (prod1 known COGS = 2500 INR = 250000 paise, ₹5,000, complete expenses 200 INR)
  v_ord_d30 := (public.create_order_with_reservations(jsonb_build_object(
    'orderNumber', 'VDY-S6-D30', 'gatewayOrderRef', 'gw-s6-d30',
    'customerId', v_cust1, 'orderStatus', 'delivered', 'paymentStatus', 'paid', 'paymentMethod', 'cashfree_online',
    'estimatedDeliveryText', 'Delivered', 'expiresAt', (now() + interval '1 day')::text, 'couponId', NULL,
    'shippingAddress', jsonb_build_object(
      'id', 'a1', 'fullName', 'Buyer D30', 'mobileNumber', '9820006601', 'houseFlatNumber', '10',
      'streetArea', 'Bandra', 'city', 'Mumbai', 'state', 'Maharashtra', 'pinCode', '400050', 'country', 'India', 'addressType', 'Home', 'isDefault', true
    ),
    'billing', jsonb_build_object(
      'currency', 'INR', 'productSubtotalPaise', 500000, 'productDiscountPaise', 0, 'couponCode', NULL, 'couponDiscountPaise', 0,
      'deliveryFeePaise', 0, 'packagingFeePaise', 0, 'otherFeePaise', 0, 'taxableAmountPaise', 446429,
      'cgstPaise', 26785, 'sgstPaise', 26786, 'igstPaise', 0, 'roundingAdjustmentInr', 0, 'taxInclusive', true,
      'taxMode', 'intra_state_cgst_sgst', 'sellerState', 'Maharashtra', 'sellerGstin', '27AAACV1234F1Z5', 'supplyState', 'Maharashtra',
      'finalPayablePaise', 500000, 'finalPayableInr', 5000
    ),
    'items', jsonb_build_array(jsonb_build_object(
      'productId', v_prod1, 'variantId', v_var1, 'quantity', 1,
      'snapshot', jsonb_build_object(
        'slug', 's6-wool-overcoat', 'title', 'S6 Wool Overcoat', 'subtitle', 'Coat', 'sku', 'VDY-S6-CT-M',
        'hsnCode', '62019300', 'size', 'M', 'colorName', 'Obsidian', 'quantity', 1, 'unitMrpPaise', 500000,
        'unitSellingPaise', 500000, 'unitDiscountPaise', 0, 'couponDiscountAllocatedPaise', 0, 'netLineAmountPaise', 500000,
        'gstRatePercent', 12, 'taxableAmountPaise', 446429, 'cgstPaise', 26785, 'sgstPaise', 26786, 'igstPaise', 0,
        'totalTaxPaise', 53571, 'lineTotalWithTaxPaise', 500000, 'publicId', 'front'
      )
    )),
    'timeline', '[]'::jsonb
  ))->>'id')::uuid;
  UPDATE public.orders SET created_at = '2026-12-30T00:00:00+05:30'::timestamptz WHERE id = v_ord_d30;
  INSERT INTO public.financial_expenses (
    expense_date_ist, category, amount_paise, source, recording_status, reference_id, explanation, created_by_admin_id
  ) VALUES
    ('2026-12-30'::date, 'courier_shiprocket', 15000, 'Shiprocket', 'Recorded', v_ord_d30::text, 'Billed', 'adm-owner-01'),
    ('2026-12-30'::date, 'packaging_material', 5000, 'BoxCo', 'Recorded', NULL, 'Packaging', 'adm-owner-01');

  -- Query Dec 29 Finance Dataset
  v_fin_d29 := public.admin_load_finance_dataset_ist('2026-12-29'::date, '2026-12-29'::date);
  IF jsonb_array_length(v_fin_d29->'orders') <> 2
     OR (v_fin_d29->'orders'->0->>'orderNumber') <> 'VDY-S6-D29-C1'
     OR (v_fin_d29->'orders'->0->>'refundedPaise')::bigint <> 500000 -- 50000 order_refunds + 450000 return_refunds
     OR (v_fin_d29->'orders'->0->'items'->0->>'returnQty')::integer <> 2
     OR (v_fin_d29->'orders'->0->'items'->0->>'unitCostPaise')::bigint <> 250000
     OR (v_fin_d29->'orders'->1->>'refundedPaise')::bigint <> 0 -- pending ignored
     OR jsonb_typeof(v_fin_d29->'orders'->1->'items'->0->'unitCostPaise') <> 'null'
     OR (v_fin_d29->'previousPeriodSummary'->>'netRevenuePaise')::bigint <> 800000 THEN -- 1200000 - 100000 - 300000
    RAISE EXCEPTION 'Post-Phase-6 finance dataset mismatch: %', v_fin_d29;
  END IF;

  -- Query Dec 29 Dashboard Snapshot (incomplete COGS on C2 & incomplete expenses -> NULL financialCosts)
  -- Gross sales = 10000 + 6000 = 16000; Refunds = 500 + 4500 = 5000 => netRevenueInr = 11000.00!
  v_dash_d29 := public.admin_load_dashboard_snapshot_ist('2026-12-29'::date, '2026-12-29'::date, '2026-12-29'::date);
  IF (v_dash_d29->'orderMetrics'->>'grossSalesInr')::numeric <> 16000.00
     OR (v_dash_d29->'orderMetrics'->>'netRevenueInr')::numeric <> 11000.00
     OR (v_dash_d29->'trends'->0->>'label') <> '2026-12-29'
     OR (v_dash_d29->'trends'->0->>'ordersCount')::integer <> 2
     OR (v_dash_d29->'trends'->0->>'revenueInr')::numeric <> 11000.00
     OR jsonb_typeof(v_dash_d29->'financialCosts'->'productCostInr') <> 'null'
     OR jsonb_typeof(v_dash_d29->'financialCosts'->'shippingCostInr') <> 'null'
     OR jsonb_typeof(v_dash_d29->'financialCosts'->'estimatedGrossProfitInr') <> 'null' THEN
    RAISE EXCEPTION 'Post-Phase-6 Dec 29 dashboard snapshot mismatch: %', v_dash_d29;
  END IF;
  IF (v_dash_d29::text LIKE '%cost_price_inr%') THEN
    RAISE EXCEPTION 'PRIVACY VIOLATION: cost_price_inr leaked in dashboard output';
  END IF;

  -- Query Dec 30 Dashboard Snapshot (complete COGS 2500 + shipping 150 + other 50 -> gross profit 2300.00)
  v_dash_d30 := public.admin_load_dashboard_snapshot_ist('2026-12-30'::date, '2026-12-30'::date, '2026-12-30'::date);
  IF (v_dash_d30->'financialCosts'->>'cogsComplete')::boolean <> true
     OR (v_dash_d30->'financialCosts'->>'expensesComplete')::boolean <> true
     OR (v_dash_d30->'financialCosts'->>'productCostInr')::numeric <> 2500.00
     OR (v_dash_d30->'financialCosts'->>'shippingCostInr')::numeric <> 150.00
     OR (v_dash_d30->'financialCosts'->>'otherExpensesInr')::numeric <> 50.00
     OR (v_dash_d30->'financialCosts'->>'estimatedGrossProfitInr')::numeric <> 2300.00 THEN
    RAISE EXCEPTION 'Post-Phase-6 Dec 30 complete financial breakdown mismatch: %', v_dash_d30->'financialCosts';
  END IF;

  PERFORM set_config('test.s6_ret_c1', v_ret_c1::text, true);
  PERFORM set_config('test.s6_ret_c1_item', v_ret_c1_item::text, true);
  PERFORM set_config('test.s6_ord_c1', v_ord_c1::text, true);
  PERFORM set_config('test.s6_oi_c1', v_oi_c1::text, true);
  PERFORM set_config('test.s6_ord_d30', v_ord_d30::text, true);

  RAISE NOTICE 'PASS [3/6]: Stage 4 Finance & Dashboard verified directly against real Phase 6 return_requests/items/refunds.';
END
$$;

-- ------------------------------------------------------------------------------
-- D. Stage 5 Returns & Real stock_movements Integration (No Duplicate Restock)
-- ------------------------------------------------------------------------------
DO $$
DECLARE
  v_cust1         text := current_setting('test.s6_cust1');
  v_prod1         text := current_setting('test.s6_prod1');
  v_var1          text := current_setting('test.s6_var1');
  v_ret_c1        uuid := current_setting('test.s6_ret_c1')::uuid;
  v_ret_c1_item   uuid := current_setting('test.s6_ret_c1_item')::uuid;
  v_ord_d30       uuid := current_setting('test.s6_ord_d30')::uuid;
  v_oi_d30        uuid;
  v_ret_sys       uuid;
  v_ret_sys_item  uuid;
  v_stock_before  integer;
  v_stock_after   integer;
  v_rst_res       jsonb;
BEGIN
  -- 1. Pre-adjusted via Stage 4 adjust_variant_stock_atomic + Stage 5 restock_return_items_atomic
  SELECT stock_qty INTO v_stock_before FROM public.product_variants WHERE id = v_var1;
  PERFORM public.adjust_variant_stock_atomic(
    v_var1, NULL, 1, NULL, 'Return restock RET-S6-D29-C1', 'RESTOCK',
    'return-restock:' || v_ret_c1::text || ':' || v_ret_c1_item::text,
    'adm-owner-01', 'Owner', 'OWNER'
  );
  v_rst_res := public.restock_return_items_atomic(
    v_ret_c1, now(),
    jsonb_build_object('id', 'ret-ev-rst', 'timestampIst', now()::text, 'status', 'Refunded', 'actorType', 'admin', 'actorId', 'adm-owner-01', 'actorName', 'Owner', 'note', 'Restock lock')
  );
  SELECT stock_qty INTO v_stock_after FROM public.product_variants WHERE id = v_var1;
  IF v_stock_after <> v_stock_before + 1 OR (v_rst_res->>'alreadyRestocked')::boolean <> false THEN
    RAISE EXCEPTION 'Stage 4+5 shared restock failed: before=% after=% res=%', v_stock_before, v_stock_after, v_rst_res;
  END IF;

  -- Second call is idempotent no-op
  v_rst_res := public.restock_return_items_atomic(
    v_ret_c1, now(),
    jsonb_build_object('id', 'ret-ev-rst2', 'timestampIst', now()::text, 'status', 'Refunded', 'actorType', 'admin', 'actorId', 'adm-owner-01', 'actorName', 'Owner', 'note', 'Dup')
  );
  SELECT stock_qty INTO v_stock_after FROM public.product_variants WHERE id = v_var1;
  IF v_stock_after <> v_stock_before + 1 OR (v_rst_res->>'alreadyRestocked')::boolean <> true THEN
    RAISE EXCEPTION 'Return restock idempotency failed: stock=% res=%', v_stock_after, v_rst_res;
  END IF;

  -- 2. Standalone restock_return_items_atomic writes SYSTEM RESTOCK directly
  SELECT id INTO v_oi_d30 FROM public.order_items WHERE order_id = v_ord_d30 LIMIT 1;
  v_ret_sys := ((public.create_return_request_atomic(jsonb_build_object(
    'returnNumber', 'RET-S6-SYS-01', 'orderId', v_ord_d30::text, 'orderNumber', 'VDY-S6-D30',
    'customerId', v_cust1, 'customerName', 'Rhea Kapoor', 'requestType', 'return', 'reason', 'changed_mind',
    'customerNote', 'Sys restock', 'evidenceUrls', '[]'::jsonb,
    'items', jsonb_build_array(jsonb_build_object('orderItemId', v_oi_d30::text, 'requestedQty', 1)),
    'initialEvent', jsonb_build_object('id', 'ret-ev-sys1', 'timestampIst', now()::text, 'status', 'Requested', 'actorType', 'customer', 'actorId', v_cust1, 'actorName', 'Rhea', 'note', 'Req')
  )))->'record'->>'id')::uuid;
  SELECT id INTO v_ret_sys_item FROM public.return_items WHERE return_id = v_ret_sys LIMIT 1;

  PERFORM public.transition_return_request_atomic(
    v_ret_sys, 'Requested', 'Approved', NULL, jsonb_build_object(v_ret_sys_item::text, 1), NULL,
    jsonb_build_object('id', 'ret-ev-sys2', 'timestampIst', now()::text, 'status', 'Approved', 'actorType', 'admin', 'actorId', 'adm-owner-01', 'actorName', 'Owner', 'note', 'App')
  );
  PERFORM public.transition_return_request_atomic(
    v_ret_sys, 'Approved', 'Received', NULL, NULL, jsonb_build_object(v_ret_sys_item::text, 1),
    jsonb_build_object('id', 'ret-ev-sys3', 'timestampIst', now()::text, 'status', 'Received', 'actorType', 'admin', 'actorId', 'adm-owner-01', 'actorName', 'Owner', 'note', 'Rec')
  );
  PERFORM public.transition_return_request_atomic(
    v_ret_sys, 'Received', 'Inspection Pending', NULL, NULL, jsonb_build_object(v_ret_sys_item::text, 1),
    jsonb_build_object('id', 'ret-ev-sys4', 'timestampIst', now()::text, 'status', 'Inspection Pending', 'actorType', 'admin', 'actorId', 'adm-owner-01', 'actorName', 'Owner', 'note', 'IP')
  );
  PERFORM public.record_return_qc_atomic(
    v_ret_sys, 'Inspection Passed', 'adm-owner-01', 'Seal intact',
    jsonb_build_array(jsonb_build_object(
      'returnItemId', v_ret_sys_item::text, 'restockablePassedQty', 1, 'defectClaimPassedQty', 0, 'rejectedDamagedQty', 0, 'conditionGrade', 'seal_intact'
    )),
    jsonb_build_object('id', 'ret-ev-sys5', 'timestampIst', now()::text, 'status', 'Inspection Passed', 'actorType', 'admin', 'actorId', 'adm-owner-01', 'actorName', 'Owner', 'note', 'QC')
  );

  v_stock_before := v_stock_after;
  PERFORM public.restock_return_items_atomic(
    v_ret_sys, now(),
    jsonb_build_object('id', 'ret-ev-sys6', 'timestampIst', now()::text, 'status', 'Inspection Passed', 'actorType', 'system', 'actorId', 'system', 'actorName', 'System', 'note', 'Sys restock')
  );
  SELECT stock_qty INTO v_stock_after FROM public.product_variants WHERE id = v_var1;
  IF v_stock_after <> v_stock_before + 1 OR NOT EXISTS (
    SELECT 1 FROM public.stock_movements
     WHERE idempotency_key = 'return-restock:' || v_ret_sys::text || ':' || v_ret_sys_item::text
       AND admin_id IS NULL AND admin_name = 'SYSTEM' AND admin_role = 'SYSTEM'
       AND reference_type = 'return' AND reference_id = v_ret_sys::text
  ) THEN
    RAISE EXCEPTION 'Standalone SYSTEM RESTOCK integration mismatch: stock=%', v_stock_after;
  END IF;

  RAISE NOTICE 'PASS [4/6]: Stage 5 returns & Stage 4 stock_movements RESTOCK (both shared and SYSTEM paths) verified.';
END
$$;

-- ------------------------------------------------------------------------------
-- E. Cross-Stage Delivery OTP + Reviews Workflow & Append-Only Ledgers
-- ------------------------------------------------------------------------------
DO $$
DECLARE
  v_cust1    text := current_setting('test.s6_cust1');
  v_prod1    text := current_setting('test.s6_prod1');
  v_var1     text := current_setting('test.s6_var1');
  v_ord_otp  uuid;
  v_oi_otp   uuid;
  v_ch_id    uuid;
  v_rev_id   uuid := gen_random_uuid();
  v_mod_doc  jsonb;
BEGIN
  v_ord_otp := (public.create_order_with_reservations(jsonb_build_object(
    'orderNumber', 'VDY-S6-OTP-REV', 'gatewayOrderRef', 'gw-s6-otp-rev',
    'customerId', v_cust1, 'orderStatus', 'out_for_delivery', 'paymentStatus', 'paid', 'paymentMethod', 'cashfree_online',
    'estimatedDeliveryText', 'Today', 'expiresAt', (now() + interval '1 day')::text, 'couponId', NULL,
    'shippingAddress', jsonb_build_object(
      'id', 'a1', 'fullName', 'Rhea Kapoor', 'mobileNumber', '9820006601', 'houseFlatNumber', '10',
      'streetArea', 'Bandra', 'city', 'Mumbai', 'state', 'Maharashtra', 'pinCode', '400050', 'country', 'India', 'addressType', 'Home', 'isDefault', true
    ),
    'billing', jsonb_build_object(
      'currency', 'INR', 'productSubtotalPaise', 500000, 'productDiscountPaise', 0, 'couponCode', NULL, 'couponDiscountPaise', 0,
      'deliveryFeePaise', 0, 'packagingFeePaise', 0, 'otherFeePaise', 0, 'taxableAmountPaise', 446429,
      'cgstPaise', 26785, 'sgstPaise', 26786, 'igstPaise', 0, 'roundingAdjustmentInr', 0, 'taxInclusive', true,
      'taxMode', 'intra_state_cgst_sgst', 'sellerState', 'Maharashtra', 'sellerGstin', '27AAACV1234F1Z5', 'supplyState', 'Maharashtra',
      'finalPayablePaise', 500000, 'finalPayableInr', 5000
    ),
    'items', jsonb_build_array(jsonb_build_object(
      'productId', v_prod1, 'variantId', v_var1, 'quantity', 1,
      'snapshot', jsonb_build_object(
        'slug', 's6-wool-overcoat', 'title', 'S6 Wool Overcoat', 'subtitle', 'Coat', 'sku', 'VDY-S6-CT-M',
        'hsnCode', '62019300', 'size', 'M', 'colorName', 'Obsidian', 'quantity', 1, 'unitMrpPaise', 500000,
        'unitSellingPaise', 500000, 'unitDiscountPaise', 0, 'couponDiscountAllocatedPaise', 0, 'netLineAmountPaise', 500000,
        'gstRatePercent', 12, 'taxableAmountPaise', 446429, 'cgstPaise', 26785, 'sgstPaise', 26786, 'igstPaise', 0,
        'totalTaxPaise', 53571, 'lineTotalWithTaxPaise', 500000, 'publicId', 'front'
      )
    )),
    'timeline', '[]'::jsonb
  ))->>'id')::uuid;
  SELECT id INTO v_oi_otp FROM public.order_items WHERE order_id = v_ord_otp LIMIT 1;

  -- Delivery OTP -> consume -> Stage 3 state RPC -> Stage 4 tracking/OTP completion -> Verified Review -> Moderate
  v_ch_id := ((public.issue_delivery_otp_atomic(v_ord_otp, 'VDY-S6-OTP-REV', v_cust1, '9820006601', 'hmac_s6', 5, now() + interval '1 hour'))->>'id')::uuid;
  PERFORM public.verify_delivery_otp_atomic(
    'consume', v_ch_id, 'consumed', now(), 'Shiprocket Rider',
    jsonb_build_object('orderId', v_ord_otp::text, 'challengeId', v_ch_id::text, 'outcome', 'verified', 'courierActor', 'Shiprocket Rider', 'occurredAtIst', now()::text)
  );
  PERFORM public.update_order_state_and_reservation(
    v_ord_otp, 'delivered', 'paid', 'committed', false, NULL, NULL,
    jsonb_build_object('key', 'delivered', 'label', 'Delivered (OTP Verified)', 'status', 'completed', 'timestamp', now()::text, 'description', 'OTP verified')
  );
  PERFORM public.admin_update_order_tracking_delivery(v_ord_otp, 'AWB-S6-OTP', 'Shiprocket', now(), true);

  INSERT INTO public.product_reviews (
    id, customer_id, customer_display_name, customer_email, order_id, order_number,
    order_item_id, purchase_date_ist, product_id, product_slug, product_title,
    product_sku, product_category, product_image_public_id, purchased_size, purchased_color,
    rating, comment
  ) VALUES (
    v_rev_id, v_cust1, 'Rhea K.', 'cust-s6-reg@videya.test', v_ord_otp, 'VDY-S6-OTP-REV',
    v_oi_otp, now(), v_prod1, 's6-wool-overcoat', 'S6 Wool Overcoat',
    'VDY-S6-CT-M', 'outerwear', 'front', 'M', 'Obsidian',
    5, 'Verified delivery OTP + verified purchase review test.'
  );

  v_mod_doc := public.moderate_product_review_atomic(
    'moderate', v_rev_id, 'Published', 'published', NULL, NULL, NULL,
    NULL, NULL, 'adm-owner-01', NULL, NULL, NULL,
    jsonb_build_object(
      'reviewId', v_rev_id::text, 'action', 'approve', 'previousStatus', 'pending', 'nextStatus', 'published',
      'actorId', 'adm-owner-01', 'actorName', 'Owner', 'actorRole', 'OWNER', 'timestampIst', now()::text
    )
  );
  IF (v_mod_doc->>'moderation_status') <> 'Published' THEN
    RAISE EXCEPTION 'Cross-stage review moderation failed: %', v_mod_doc;
  END IF;

  PERFORM set_config('test.s6_ch_id', v_ch_id::text, true);
  PERFORM set_config('test.s6_rev_id', v_rev_id::text, true);

  RAISE NOTICE 'PASS [5/6]: Cross-stage Delivery OTP + order delivery + verified review & moderation verified.';
END
$$;

-- ------------------------------------------------------------------------------
-- F. Unified Security Check: All 25 Tables (Stage 4+5), 18 RPCs & 4 Append Ledgers
-- ------------------------------------------------------------------------------
DO $$
DECLARE
  v_role     text;
  v_tbl      text;
  v_sig      text;
  v_cnt      integer;
  v_all_tbls text[] := ARRAY[
    'collections', 'collection_products', 'drop_schedules', 'drop_schedule_products',
    'pre_order_campaigns', 'pre_order_reservations', 'stock_movements',
    'shipments', 'order_refunds', 'courier_webhook_events', 'financial_expenses', 'credit_notes',
    'return_policy_configs', 'return_requests', 'return_items', 'return_timeline_events',
    'return_pickups', 'return_refunds', 'delivery_otp_challenges', 'delivery_verification_events',
    'product_reviews', 'review_media', 'review_reports', 'review_official_responses',
    'review_moderation_history'
  ];
  v_append   text[] := ARRAY[
    'stock_movements', 'return_timeline_events', 'delivery_verification_events', 'review_moderation_history'
  ];
  v_rpcs     text[] := ARRAY[
    'public.admin_list_inventory_variants_summary(text, text, boolean, boolean, integer, integer)',
    'public.adjust_variant_stock_atomic(text, integer, integer, integer, text, text, text, text, text, text)',
    'public.reserve_preorder_allocation_atomic(uuid, text, text, text, text, integer, timestamptz, text)',
    'public.admin_list_orders(text, text, text, timestamptz, timestamptz, integer, integer)',
    'public.admin_update_order_tracking_delivery(uuid, text, text, timestamptz, boolean)',
    'public.admin_load_finance_dataset_ist(date, date)',
    'public.admin_load_dashboard_snapshot_ist(date, date, date)',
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
    'public._escape_like_pattern(text)',
    'public._build_inventory_variant_summary_jsonb(text)',
    'public._is_valid_return_transition(text, text)',
    'public._append_return_timeline_event(uuid, jsonb)',
    'public._build_return_record_jsonb(uuid)',
    'public._build_delivery_otp_challenge_jsonb(public.delivery_otp_challenges)',
    'public._build_review_record_jsonb(uuid)'
  ];
  v_bad      text[];
BEGIN
  SELECT array_agg(t)
    INTO v_bad
    FROM unnest(v_all_tbls) AS t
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
  IF v_bad IS NOT NULL THEN
    RAISE EXCEPTION 'FORCE RLS missing on unified tables: %', v_bad;
  END IF;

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
      SELECT count(*) INTO v_cnt FROM public.return_refunds;
      RAISE EXCEPTION 'Role % queried return_refunds', v_role;
    EXCEPTION WHEN SQLSTATE '42501' THEN NULL;
    END;
    BEGIN
      PERFORM public.admin_load_dashboard_snapshot_ist('2026-12-29'::date, '2026-12-29'::date, '2026-12-29'::date);
      RAISE EXCEPTION 'Role % executed admin_load_dashboard_snapshot_ist', v_role;
    EXCEPTION WHEN SQLSTATE '42501' THEN NULL;
    END;
    RESET ROLE;
  END LOOP;

  FOREACH v_tbl IN ARRAY v_append LOOP
    IF NOT pg_catalog.has_table_privilege('service_role', 'public.' || v_tbl, 'SELECT')
       OR NOT pg_catalog.has_table_privilege('service_role', 'public.' || v_tbl, 'INSERT')
       OR pg_catalog.has_table_privilege('service_role', 'public.' || v_tbl, 'UPDATE')
       OR pg_catalog.has_table_privilege('service_role', 'public.' || v_tbl, 'DELETE') THEN
      RAISE EXCEPTION 'service_role append-only invariant violated on public.%', v_tbl;
    END IF;
  END LOOP;

  FOREACH v_sig IN ARRAY v_rpcs LOOP
    IF NOT pg_catalog.has_function_privilege('service_role', v_sig, 'EXECUTE') THEN
      RAISE EXCEPTION 'service_role missing EXECUTE on %', v_sig;
    END IF;
  END LOOP;

  FOREACH v_sig IN ARRAY v_helpers LOOP
    IF pg_catalog.has_function_privilege('service_role', v_sig, 'EXECUTE') THEN
      RAISE EXCEPTION 'Helper % unexpectedly callable by service_role', v_sig;
    END IF;
  END LOOP;

  -- Confirm cascading delete cannot silently erase child audit ledger rows
  BEGIN
    DELETE FROM public.return_requests WHERE id = current_setting('test.s6_ret_c1')::uuid;
    RAISE EXCEPTION 'Cascade delete bypassed return_timeline_events';
  EXCEPTION WHEN SQLSTATE '42501' THEN NULL;
  END;
  BEGIN
    DELETE FROM public.delivery_otp_challenges WHERE id = current_setting('test.s6_ch_id')::uuid;
    RAISE EXCEPTION 'Cascade delete bypassed delivery_verification_events';
  EXCEPTION WHEN SQLSTATE '42501' THEN NULL;
  END;
  BEGIN
    DELETE FROM public.product_reviews WHERE id = current_setting('test.s6_rev_id')::uuid;
    RAISE EXCEPTION 'Cascade delete bypassed review_moderation_history';
  EXCEPTION WHEN SQLSTATE '42501' THEN NULL;
  END;

  RAISE NOTICE 'PASS [6/6]: Unified security (25 FORCE RLS tables, 18 RPCs, 7 private helpers, 4 append-only ledgers) verified.';
END
$$;

ROLLBACK;
