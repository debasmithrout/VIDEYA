-- ==============================================================================
-- VIDEYA — Stage 6 External Integrations Verification Suite
-- File: supabase/tests/07_stage6_integrations_test.sql
--
-- Covers Migration 202612110010_stage6_integrations.sql:
--   [1/7] review_media additive columns/CHECK & M-02 category/size alignment
--   [2/7] defer_outbox_event lease fencing, idempotent defer & zero attempt burn
--   [3/7] reconcile_order_refund_settlement_atomic (pending, partial multi-capture,
--         full refund preserving cancelled order_status, failed/late completion,
--         replay & validation guards)
--   [4/7] process_shiprocket_forward_webhook_atomic (progression, stale/dedupe,
--         mandatory OTP gate leaving event_key unconsumed for retry, COD RTO release)
--   [5/7] verify_delivery_otp_atomic 7-arg upgrade & 6-arg overload retirement
--         (failure event, atomic consume -> delivered + COD paid + shipment + tracking,
--         and replay-before-delivered check)
--   [6/7] review_media Stage 6 validation bounds (public_id & size_bytes <= 5 MB)
--   [7/7] Function ownership (postgres), SECURITY DEFINER search_path & role grants
-- ==============================================================================

\set ON_ERROR_STOP on

BEGIN;

-- ------------------------------------------------------------------------------
-- Shared Test Fixtures (Rolled Back at End)
-- ------------------------------------------------------------------------------
DO $$
DECLARE
  v_auth1  uuid := gen_random_uuid();
  v_cpn_id uuid := gen_random_uuid();
  v_cust1  text := 'cust-st6-01';
  v_prod1  text := 'prod-st6-coat';
  v_var1   text := 'var-st6-coat-m';
  v_var2   text := 'var-st6-coat-l';
BEGIN
  INSERT INTO auth.users (id, email)
  VALUES (v_auth1, 'st6-client@videya.test');

  INSERT INTO public.customers (id, auth_user_id, full_name, email, mobile, accepted_terms_at)
  VALUES (v_cust1, v_auth1, 'Ananya Rao', 'st6-client@videya.test', '+919820007701', now());

  INSERT INTO public.categories (id, slug, name, sort_order, active)
  VALUES ('cat-st6-outerwear', 'outerwear', 'Outerwear', 1, true)
  ON CONFLICT (slug) DO NOTHING;

  INSERT INTO public.products (
    id, slug, sku_prefix, title, subtitle, fabric_spec, category,
    collection_tags, price_inr, cost_price_inr, status, hsn_code, gst_rate_percent
  ) VALUES (
    v_prod1, 'st6-wool-trench', 'VDY-S6-TR', 'St6 Wool Trench', 'Structured Trench',
    'Wool Gabardine', 'outerwear', ARRAY['aw26'], 5000, 2200, 'published', '62019300', 12.00
  );

  INSERT INTO public.product_variants (
    id, product_id, sku, size, color_name, color_hex, stock_qty, low_stock_threshold, active
  ) VALUES
    (v_var1, v_prod1, 'VDY-S6-TR-M', 'M', 'Noir', '#111111', 10, 2, true),
    (v_var2, v_prod1, 'VDY-S6-TR-L', 'L', 'Noir', '#111111', 10, 2, true);

  INSERT INTO public.coupons (
    id, code, discount_type, discount_value, active, max_global_uses, current_global_uses, max_uses_per_customer
  ) VALUES (
    v_cpn_id, 'ST6RTO500', 'fixed_inr', 500, true, 50, 0, 5
  );

  PERFORM set_config('test.st6_cust1', v_cust1, true);
  PERFORM set_config('test.st6_prod1', v_prod1, true);
  PERFORM set_config('test.st6_var1', v_var1, true);
  PERFORM set_config('test.st6_var2', v_var2, true);
  PERFORM set_config('test.st6_cpn1', v_cpn_id::text, true);
END
$$;

-- ------------------------------------------------------------------------------
-- [1/7] review_media additive columns/CHECK & M-02 schema alignment
-- ------------------------------------------------------------------------------
DO $$
DECLARE
  v_cat   text;
  v_sz    text;
  v_po_id uuid := gen_random_uuid();
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'review_media' AND column_name = 'public_id'
  ) OR NOT EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'review_media' AND column_name = 'size_bytes'
  ) THEN
    RAISE EXCEPTION 'Expected review_media.public_id and review_media.size_bytes columns.';
  END IF;

  -- Verify M-02 categories allow exact 7 canonical values and reject invalid ones.
  FOREACH v_cat IN ARRAY ARRAY[
    'tailoring', 'streetwear', 'outerwear', 'trousers', 'knitwear', 'dresses', 'accessories'
  ] LOOP
    INSERT INTO public.categories (id, slug, name, sort_order, active)
    VALUES ('cat-m02-' || v_cat, v_cat, initcap(v_cat), 10, true)
    ON CONFLICT (slug) DO NOTHING;
  END LOOP;

  BEGIN
    INSERT INTO public.categories (id, slug, name, sort_order, active)
    VALUES ('cat-m02-bad', 'footwear', 'Footwear', 99, true);
    RAISE EXCEPTION 'Expected invalid category slug to be rejected by CHECK constraint.';
  EXCEPTION WHEN check_violation THEN
    NULL;
  END;

  -- Verify product_variants.size allows XXS..XXXL and rejects 'FREE'.
  FOREACH v_sz IN ARRAY ARRAY['XXS', 'XS', 'S', 'M', 'L', 'XL', 'XXL', 'XXXL'] LOOP
    INSERT INTO public.product_variants (
      id, product_id, sku, size, color_name, color_hex, stock_qty, active
    ) VALUES (
      'var-m02-' || v_sz, current_setting('test.st6_prod1'), 'VDY-M02-' || v_sz, v_sz, 'Stone', '#CCCCCC', 1, true
    ) ON CONFLICT DO NOTHING;
  END LOOP;

  BEGIN
    INSERT INTO public.product_variants (
      id, product_id, sku, size, color_name, color_hex, stock_qty, active
    ) VALUES (
      'var-m02-free-bad', current_setting('test.st6_prod1'), 'VDY-M02-FREE', 'FREE', 'Stone', '#CCCCCC', 1, true
    );
    RAISE EXCEPTION 'Expected product_variants.size = FREE to be rejected.';
  EXCEPTION WHEN check_violation THEN
    NULL;
  END;

  -- Verify Stage 4 pre_order_reservations STILL accepts 'FREE'.
  INSERT INTO public.pre_order_campaigns (
    id, product_id, product_name, sku_prefix, pre_order_price_inr,
    open_date_ist, close_date_ist, estimated_dispatch_date_ist,
    max_quantity_limit, reserved_qty, enabled, status
  ) VALUES (
    v_po_id, current_setting('test.st6_prod1'), 'St6 Preorder Coat', 'VDY-PO-S6', 5000,
    now() - interval '1 day', now() + interval '5 days', now() + interval '10 days',
    10, 0, true, 'Open'
  );

  INSERT INTO public.pre_order_reservations (
    id, pre_order_id, order_number, customer_name, customer_email, size, quantity, reserved_at_ist, fulfillment_status
  ) VALUES (
    gen_random_uuid(), v_po_id, 'PO-FREE-01', 'Aarav', 'a@b.test', 'FREE', 1, now(), 'reserved'
  );

  RAISE NOTICE 'PASS [1/7]: review_media additive schema and M-02 alignment verified.';
END
$$;

-- ------------------------------------------------------------------------------
-- [2/7] defer_outbox_event lease fencing, idempotent defer & zero attempt burn
-- ------------------------------------------------------------------------------
DO $$
DECLARE
  v_evt_id     uuid := gen_random_uuid();
  v_ord_id     uuid := gen_random_uuid();
  v_claim      record;
  v_lease1     uuid;
  v_wrong      uuid := gen_random_uuid();
  v_ok         boolean;
  v_row        public.outbox_events%ROWTYPE;
  v_next_at    timestamptz := now() + interval '30 seconds';
  v_i          integer;
BEGIN
  INSERT INTO public.outbox_events (
    id, aggregate_type, aggregate_id, event_type, dedup_key, payload,
    status, attempts, max_attempts, available_at
  ) VALUES (
    v_evt_id, 'order', v_ord_id::text, 'order_confirmed', 'st6-dedup-defer-1',
    jsonb_build_object('orderId', v_ord_id::text, 'orderNumber', 'ORD-DEFER-1'),
    'pending', 0, 3, now() - interval '1 second'
  );

  SELECT * INTO v_claim
    FROM public.claim_outbox_events_atomic(5, 60, now()) c
   WHERE c.id = v_evt_id;

  v_lease1 := v_claim.lease_token;
  IF v_lease1 IS NULL OR v_claim.attempts <> 1 THEN
    RAISE EXCEPTION 'Expected claimed outbox row with attempts=1 and lease_token, got attempts=%', v_claim.attempts;
  END IF;

  -- Wrong or NULL lease tokens must fail cleanly without touching the row.
  IF public.defer_outbox_event(v_evt_id, v_wrong, v_next_at) IS DISTINCT FROM false THEN
    RAISE EXCEPTION 'Expected defer_outbox_event to reject wrong lease_token.';
  END IF;
  IF public.defer_outbox_event(v_evt_id, NULL, v_next_at) IS DISTINCT FROM false THEN
    RAISE EXCEPTION 'Expected defer_outbox_event to reject NULL lease_token.';
  END IF;
  IF public.defer_outbox_event(NULL, v_lease1, v_next_at) IS DISTINCT FROM false THEN
    RAISE EXCEPTION 'Expected defer_outbox_event to reject NULL event_id.';
  END IF;

  -- Valid defer resets status='pending', clears lease_token/locked_until, preserves payload/dedup, attempts=0.
  v_ok := public.defer_outbox_event(v_evt_id, v_lease1, v_next_at);
  IF v_ok IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Expected defer_outbox_event to succeed for valid lease.';
  END IF;

  SELECT * INTO v_row FROM public.outbox_events WHERE id = v_evt_id;
  IF v_row.status <> 'pending'
     OR v_row.lease_token IS NOT NULL
     OR v_row.locked_until IS NOT NULL
     OR v_row.attempts <> 0
     OR v_row.available_at <> v_next_at
     OR v_row.dedup_key <> 'st6-dedup-defer-1' THEN
    RAISE EXCEPTION 'Unexpected outbox state after defer: status=% attempts=% token=% locked=%',
      v_row.status, v_row.attempts, v_row.lease_token, v_row.locked_until;
  END IF;

  -- Repeated defer on now-pending row must return false and not alter attempts.
  IF public.defer_outbox_event(v_evt_id, v_lease1, v_next_at + interval '10 seconds') IS DISTINCT FROM false THEN
    RAISE EXCEPTION 'Expected repeated defer_outbox_event on pending row to return false.';
  END IF;

  -- Repeat claim -> defer 6 times (> max_attempts=3) to prove attempts never burn or dead-letter.
  FOR v_i IN 1..6 LOOP
    SELECT * INTO v_claim
      FROM public.claim_outbox_events_atomic(5, 60, v_next_at + (v_i * interval '1 minute')) c
     WHERE c.id = v_evt_id;
    IF v_claim.lease_token IS NULL THEN
      RAISE EXCEPTION 'Expected outbox event to stay claimable on cycle %', v_i;
    END IF;
    v_ok := public.defer_outbox_event(v_evt_id, v_claim.lease_token, v_next_at + ((v_i + 1) * interval '1 minute'));
    IF v_ok IS DISTINCT FROM true THEN
      RAISE EXCEPTION 'Expected defer cycle % to return true', v_i;
    END IF;
  END LOOP;

  SELECT * INTO v_row FROM public.outbox_events WHERE id = v_evt_id;
  IF v_row.status <> 'pending' OR v_row.attempts <> 0 THEN
    RAISE EXCEPTION 'Expected net attempts=0 and pending after 6 defers, got status=% attempts=%', v_row.status, v_row.attempts;
  END IF;

  RAISE NOTICE 'PASS [2/7]: defer_outbox_event lease validation, repeatability and zero attempt burn verified.';
END
$$;

-- ------------------------------------------------------------------------------
-- [3/7] reconcile_order_refund_settlement_atomic
-- ------------------------------------------------------------------------------
DO $$
DECLARE
  v_cust1 text := current_setting('test.st6_cust1');
  v_prod1 text := current_setting('test.st6_prod1');
  v_var1  text := current_setting('test.st6_var1');
  v_ord1  uuid;
  v_ord2  uuid;
  v_res   jsonb;
  v_ord_r public.orders%ROWTYPE;
  v_pt1   public.payment_transactions%ROWTYPE;
  v_pt2   public.payment_transactions%ROWTYPE;
BEGIN
  -- Order 1: Paid 500000 paise via 2 Cashfree captures (250000 + 250000).
  v_ord1 := (public.create_order_with_reservations(jsonb_build_object(
    'orderNumber', 'ORD-ST6-RF-01', 'gatewayOrderRef', 'gw-st6-rf-01',
    'customerId', v_cust1, 'orderStatus', 'processing', 'paymentStatus', 'paid', 'paymentMethod', 'cashfree_online',
    'estimatedDeliveryText', '3 days', 'expiresAt', (now() + interval '1 day')::text, 'couponId', NULL,
    'shippingAddress', jsonb_build_object(
      'id', 'a1', 'fullName', 'Ananya Rao', 'mobileNumber', '9820007701',
      'houseFlatNumber', '10', 'streetArea', 'Bandra', 'city', 'Mumbai',
      'state', 'Maharashtra', 'pinCode', '400050', 'country', 'India', 'addressType', 'Home', 'isDefault', true
    ),
    'billing', jsonb_build_object(
      'currency', 'INR', 'productSubtotalPaise', 500000, 'productDiscountPaise', 0,
      'couponCode', NULL, 'couponDiscountPaise', 0, 'deliveryFeePaise', 0,
      'packagingFeePaise', 0, 'otherFeePaise', 0, 'taxableAmountPaise', 446429,
      'cgstPaise', 26785, 'sgstPaise', 26786, 'igstPaise', 0, 'roundingAdjustmentInr', 0,
      'taxInclusive', true, 'taxMode', 'intra_state_cgst_sgst', 'sellerState', 'Maharashtra',
      'sellerGstin', '27AAACV1234F1Z5', 'supplyState', 'Maharashtra', 'finalPayablePaise', 500000, 'finalPayableInr', 5000
    ),
    'items', jsonb_build_array(jsonb_build_object(
      'productId', v_prod1, 'variantId', v_var1, 'quantity', 1,
      'snapshot', jsonb_build_object(
        'slug', 'st6-wool-trench', 'title', 'St6 Wool Trench', 'subtitle', 'Structured Trench',
        'sku', 'VDY-S6-TR-M', 'hsnCode', '62019300', 'size', 'M', 'colorName', 'Noir', 'quantity', 1,
        'unitMrpPaise', 500000, 'unitSellingPaise', 500000, 'unitDiscountPaise', 0, 'couponDiscountAllocatedPaise', 0,
        'netLineAmountPaise', 500000, 'gstRatePercent', 12, 'taxableAmountPaise', 446429,
        'cgstPaise', 26785, 'sgstPaise', 26786, 'igstPaise', 0, 'totalTaxPaise', 53571, 'lineTotalWithTaxPaise', 500000, 'publicId', 'p1'
      )
    )),
    'timeline', jsonb_build_array()
  ))->>'id')::uuid;

  UPDATE public.orders SET reservation_status = 'committed' WHERE id = v_ord1;

  INSERT INTO public.payment_transactions (
    id, order_id, customer_id, provider, gateway_order_ref, cf_order_id, cf_payment_id, amount_paise, currency, status
  ) VALUES
    (gen_random_uuid(), v_ord1, v_cust1, 'cashfree', 'gw-st6-rf-01', 'cfo-rf-1', 'cfp-cap-1', 250000, 'INR', 'paid'),
    (gen_random_uuid(), v_ord1, v_cust1, 'cashfree', 'gw-st6-rf-01', 'cfo-rf-1', 'cfp-cap-2', 250000, 'INR', 'paid');

  INSERT INTO public.order_refunds (
    id, order_id, order_number, gateway_order_ref, cf_payment_id, refund_id, amount_paise, reason, status, outbox_dedup_key, initiated_by_admin_id
  ) VALUES
    (gen_random_uuid(), v_ord1, 'ORD-ST6-RF-01', 'gw-st6-rf-01', 'cfp-cap-1', 'rf-st6-cap-1', 250000, 'Capture 1 refund', 'pending', 'od-rf-1', 'adm-owner-01'),
    (gen_random_uuid(), v_ord1, 'ORD-ST6-RF-01', 'gw-st6-rf-01', 'cfp-cap-2', 'rf-st6-cap-2', 250000, 'Capture 2 refund', 'pending', 'od-rf-2', 'adm-owner-01');

  -- 3a. Pending outcome on refund 1 keeps refund pending and marks order refund_required.
  v_res := public.reconcile_order_refund_settlement_atomic(
    'rf-st6-cap-1', 'gw-st6-rf-01', 'cfr-pending-1', 'cfp-cap-1', 'PENDING', 250000,
    now(), jsonb_build_object('key', 'payment_confirmed', 'label', 'Refund Queued', 'status', 'completed', 'description', 'Refund queued')
  );
  IF (v_res->>'settled')::boolean IS DISTINCT FROM false OR v_res->>'refundStatus' <> 'pending' THEN
    RAISE EXCEPTION 'Expected pending refund result, got %', v_res;
  END IF;

  SELECT * INTO v_ord_r FROM public.orders WHERE id = v_ord1;
  IF v_ord_r.payment_status <> 'refund_required' THEN
    RAISE EXCEPTION 'Expected order payment_status=refund_required during pending refund, got %', v_ord_r.payment_status;
  END IF;

  -- 3b. Partial capture 1 completes while capture 2 remains pending.
  v_res := public.reconcile_order_refund_settlement_atomic(
    'rf-st6-cap-1', 'gw-st6-rf-01', 'cfr-ok-1', 'cfp-cap-1', 'SUCCESS', 250000,
    now(), jsonb_build_object('key', 'payment_confirmed', 'label', 'Partial Refund Settled', 'status', 'completed', 'description', 'Partial capture 1 refunded')
  );
  IF (v_res->>'settled')::boolean IS DISTINCT FROM true OR v_res->>'refundStatus' <> 'completed' THEN
    RAISE EXCEPTION 'Expected settled=true completed for cap-1, got %', v_res;
  END IF;

  SELECT * INTO v_pt1 FROM public.payment_transactions WHERE cf_payment_id = 'cfp-cap-1';
  SELECT * INTO v_pt2 FROM public.payment_transactions WHERE cf_payment_id = 'cfp-cap-2';
  IF v_pt1.status <> 'refunded' OR v_pt2.status <> 'paid' THEN
    RAISE EXCEPTION 'Expected pt1=refunded and pt2=paid after partial refund, got % / %', v_pt1.status, v_pt2.status;
  END IF;

  -- 3c. Replay cap-1 settlement -> settled=false, replayed=true.
  v_res := public.reconcile_order_refund_settlement_atomic(
    'rf-st6-cap-1', 'gw-st6-rf-01', 'cfr-ok-1', 'cfp-cap-1', 'SUCCESS', 250000, now(), NULL
  );
  IF (v_res->>'replayed')::boolean IS DISTINCT FROM true OR (v_res->>'settled')::boolean IS DISTINCT FROM false THEN
    RAISE EXCEPTION 'Expected replay=true settled=false on duplicate refund webhook, got %', v_res;
  END IF;

  -- 3d. Cancel order BEFORE settling cap-2 -> full completion must preserve order_status='cancelled' & set payment_status='refunded'!
  UPDATE public.orders SET order_status = 'cancelled' WHERE id = v_ord1;

  v_res := public.reconcile_order_refund_settlement_atomic(
    'rf-st6-cap-2', 'gw-st6-rf-01', 'cfr-ok-2', 'cfp-cap-2', 'COMPLETED', 250000,
    now(), jsonb_build_object('key', 'payment_confirmed', 'label', 'Refund Completed', 'status', 'completed', 'description', 'Full refund completed')
  );
  SELECT * INTO v_ord_r FROM public.orders WHERE id = v_ord1;
  SELECT * INTO v_pt2 FROM public.payment_transactions WHERE cf_payment_id = 'cfp-cap-2';
  IF v_ord_r.order_status <> 'cancelled' OR v_ord_r.payment_status <> 'refunded' OR v_pt2.status <> 'refunded' THEN
    RAISE EXCEPTION 'Expected cancelled+refunded order and pt2=refunded, got status=% pay=% pt2=%',
      v_ord_r.order_status, v_ord_r.payment_status, v_pt2.status;
  END IF;

  -- 3e. Separate order testing standalone partial refund preserving 'paid' + failure path + validation guards.
  v_ord2 := (public.create_order_with_reservations(jsonb_build_object(
    'orderNumber', 'ORD-ST6-RF-02', 'gatewayOrderRef', 'gw-st6-rf-02',
    'customerId', v_cust1, 'orderStatus', 'processing', 'paymentStatus', 'paid', 'paymentMethod', 'cashfree_online',
    'estimatedDeliveryText', '3 days', 'expiresAt', (now() + interval '1 day')::text, 'couponId', NULL,
    'shippingAddress', jsonb_build_object(
      'id', 'a1', 'fullName', 'Ananya Rao', 'mobileNumber', '9820007701',
      'houseFlatNumber', '10', 'streetArea', 'Bandra', 'city', 'Mumbai',
      'state', 'Maharashtra', 'pinCode', '400050', 'country', 'India', 'addressType', 'Home', 'isDefault', true
    ),
    'billing', jsonb_build_object(
      'currency', 'INR', 'productSubtotalPaise', 500000, 'productDiscountPaise', 0,
      'couponCode', NULL, 'couponDiscountPaise', 0, 'deliveryFeePaise', 0,
      'packagingFeePaise', 0, 'otherFeePaise', 0, 'taxableAmountPaise', 446429,
      'cgstPaise', 26785, 'sgstPaise', 26786, 'igstPaise', 0, 'roundingAdjustmentInr', 0,
      'taxInclusive', true, 'taxMode', 'intra_state_cgst_sgst', 'sellerState', 'Maharashtra',
      'sellerGstin', '27AAACV1234F1Z5', 'supplyState', 'Maharashtra', 'finalPayablePaise', 500000, 'finalPayableInr', 5000
    ),
    'items', jsonb_build_array(jsonb_build_object(
      'productId', v_prod1, 'variantId', v_var1, 'quantity', 1,
      'snapshot', jsonb_build_object(
        'slug', 'st6-wool-trench', 'title', 'St6 Wool Trench', 'subtitle', 'Structured Trench',
        'sku', 'VDY-S6-TR-M', 'hsnCode', '62019300', 'size', 'M', 'colorName', 'Noir', 'quantity', 1,
        'unitMrpPaise', 500000, 'unitSellingPaise', 500000, 'unitDiscountPaise', 0, 'couponDiscountAllocatedPaise', 0,
        'netLineAmountPaise', 500000, 'gstRatePercent', 12, 'taxableAmountPaise', 446429,
        'cgstPaise', 26785, 'sgstPaise', 26786, 'igstPaise', 0, 'totalTaxPaise', 53571, 'lineTotalWithTaxPaise', 500000, 'publicId', 'p1'
      )
    )),
    'timeline', jsonb_build_array()
  ))->>'id')::uuid;

  INSERT INTO public.order_refunds (
    id, order_id, order_number, gateway_order_ref, cf_payment_id, refund_id, amount_paise, reason, status, outbox_dedup_key, initiated_by_admin_id
  ) VALUES
    (gen_random_uuid(), v_ord2, 'ORD-ST6-RF-02', 'gw-st6-rf-02', 'cfp-p1', 'rf-st6-part-1', 100000, 'Goodwill partial', 'pending', 'od-rf-p1', 'adm-owner-01'),
    (gen_random_uuid(), v_ord2, 'ORD-ST6-RF-02', 'gw-st6-rf-02', NULL, 'rf-st6-fail-1', 50000, 'Failed partial', 'pending', 'od-rf-f1', 'adm-owner-01');

  -- Mismatched amount rejection
  BEGIN
    PERFORM public.reconcile_order_refund_settlement_atomic(
      'rf-st6-part-1', 'gw-st6-rf-02', 'cfr-bad', 'cfp-p1', 'SUCCESS', 999999, now(), NULL
    );
    RAISE EXCEPTION 'Expected refund_amount_mismatch.';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM <> 'refund_amount_mismatch' THEN RAISE; END IF;
  END;

  -- Failed refund transitions refund to failed and order to refund_required.
  v_res := public.reconcile_order_refund_settlement_atomic(
    'rf-st6-fail-1', 'gw-st6-rf-02', 'cfr-f1', NULL, 'FAILED', 50000, now(), NULL
  );
  IF v_res->>'refundStatus' <> 'failed' THEN
    RAISE EXCEPTION 'Expected failed refund status, got %', v_res;
  END IF;

  -- Replay FAILED/CANCELLED returns replayed=true; late SUCCESS on failed refund is blocked.
  v_res := public.reconcile_order_refund_settlement_atomic(
    'rf-st6-fail-1', 'gw-st6-rf-02', 'cfr-f1', NULL, 'CANCELLED', 50000, now(), NULL
  );
  IF (v_res->>'replayed')::boolean IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Expected replay=true on duplicate failed/cancelled webhook';
  END IF;

  BEGIN
    PERFORM public.reconcile_order_refund_settlement_atomic(
      'rf-st6-fail-1', 'gw-st6-rf-02', 'cfr-f1', NULL, 'SUCCESS', 50000, now(), NULL
    );
    RAISE EXCEPTION 'Expected invalid_refund_settlement_state on late success after failure.';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM <> 'invalid_refund_settlement_state' THEN RAISE; END IF;
  END;

  -- With no pending refunds remaining, completing partial rf-st6-part-1 (100000 < 500000) restores payment_status='paid'.
  v_res := public.reconcile_order_refund_settlement_atomic(
    'rf-st6-part-1', 'gw-st6-rf-02', 'cfr-p1', 'cfp-p1', 'SUCCESS', 100000, now(), NULL
  );
  SELECT * INTO v_ord_r FROM public.orders WHERE id = v_ord2;
  IF v_ord_r.payment_status <> 'paid' THEN
    RAISE EXCEPTION 'Expected partial refund on single-capture order to preserve paid, got %', v_ord_r.payment_status;
  END IF;

  RAISE NOTICE 'PASS [3/7]: reconcile_order_refund_settlement_atomic (partial/full/multi-capture/cancelled/failed/replay) verified.';
END
$$;

-- ------------------------------------------------------------------------------
-- [4/7] process_shiprocket_forward_webhook_atomic & Mandatory OTP Gate & COD RTO
-- ------------------------------------------------------------------------------
DO $$
DECLARE
  v_cust1     text := current_setting('test.st6_cust1');
  v_prod1     text := current_setting('test.st6_prod1');
  v_var2      text := current_setting('test.st6_var2');
  v_cpn_id    uuid := current_setting('test.st6_cpn1')::uuid;
  v_ord_f     uuid;
  v_ord_rto   uuid;
  v_res       jsonb;
  v_ord_row   public.orders%ROWTYPE;
  v_ship_row  public.shipments%ROWTYPE;
  v_stock_before integer;
  v_stock_after  integer;
  v_usage_after  integer;
BEGIN
  -- Order A: Packed order with OTP gate ON (verification_pending), testing progression, stale/dedupe & retryable OTP gate.
  v_ord_f := (public.create_order_with_reservations(jsonb_build_object(
    'orderNumber', 'ORD-ST6-SR-01', 'gatewayOrderRef', 'gw-st6-sr-01',
    'customerId', v_cust1, 'orderStatus', 'packed', 'paymentStatus', 'paid', 'paymentMethod', 'cashfree_online',
    'estimatedDeliveryText', '3 days', 'expiresAt', (now() + interval '1 day')::text, 'couponId', NULL,
    'shippingAddress', jsonb_build_object(
      'id', 'a1', 'fullName', 'Ananya Rao', 'mobileNumber', '9820007701',
      'houseFlatNumber', '10', 'streetArea', 'Bandra', 'city', 'Mumbai',
      'state', 'Maharashtra', 'pinCode', '400050', 'country', 'India', 'addressType', 'Home', 'isDefault', true
    ),
    'billing', jsonb_build_object(
      'currency', 'INR', 'productSubtotalPaise', 500000, 'productDiscountPaise', 0,
      'couponCode', NULL, 'couponDiscountPaise', 0, 'deliveryFeePaise', 0,
      'packagingFeePaise', 0, 'otherFeePaise', 0, 'taxableAmountPaise', 446429,
      'cgstPaise', 26785, 'sgstPaise', 26786, 'igstPaise', 0, 'roundingAdjustmentInr', 0,
      'taxInclusive', true, 'taxMode', 'intra_state_cgst_sgst', 'sellerState', 'Maharashtra',
      'sellerGstin', '27AAACV1234F1Z5', 'supplyState', 'Maharashtra', 'finalPayablePaise', 500000, 'finalPayableInr', 5000
    ),
    'items', jsonb_build_array(jsonb_build_object(
      'productId', v_prod1, 'variantId', v_var2, 'quantity', 1,
      'snapshot', jsonb_build_object(
        'slug', 'st6-wool-trench', 'title', 'St6 Wool Trench', 'subtitle', 'Structured Trench',
        'sku', 'VDY-S6-TR-L', 'hsnCode', '62019300', 'size', 'L', 'colorName', 'Noir', 'quantity', 1,
        'unitMrpPaise', 500000, 'unitSellingPaise', 500000, 'unitDiscountPaise', 0, 'couponDiscountAllocatedPaise', 0,
        'netLineAmountPaise', 500000, 'gstRatePercent', 12, 'taxableAmountPaise', 446429,
        'cgstPaise', 26785, 'sgstPaise', 26786, 'igstPaise', 0, 'totalTaxPaise', 53571, 'lineTotalWithTaxPaise', 500000, 'publicId', 'p1'
      )
    )),
    'timeline', jsonb_build_array()
  ))->>'id')::uuid;

  UPDATE public.orders SET delivery_otp_status = 'verification_pending' WHERE id = v_ord_f;

  INSERT INTO public.shipments (
    id, order_id, order_number, provider, provider_shipment_id, awb_code, tracking_number,
    tracking_url, courier_name, dispatch_status, delivery_status
  ) VALUES (
    gen_random_uuid(), v_ord_f, 'ORD-ST6-SR-01', 'shiprocket', 'sr-fwd-1', 'AWB-ST6-01', 'AWB-ST6-01',
    'https://shiprocket.co/tracking/AWB-ST6-01', 'BlueDart', 'dispatched', 'not_shipped'
  );

  -- in_transit succeeds
  v_res := public.process_shiprocket_forward_webhook_atomic(
    'AWB-ST6-01', 'in_transit', 'Bhiwandi Hub', now(), 'sr-evt-it-1', 'hash-1',
    jsonb_build_object('key', 'shipped', 'label', 'Shipped', 'status', 'completed', 'description', 'Picked up')
  );
  IF (v_res->>'processed')::boolean IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Expected in_transit to be processed, got %', v_res;
  END IF;

  -- Duplicate event key returns stale_or_duplicate
  v_res := public.process_shiprocket_forward_webhook_atomic(
    'AWB-ST6-01', 'in_transit', 'Bhiwandi Hub', now(), 'sr-evt-it-1', 'hash-1', NULL
  );
  IF v_res->>'reason' <> 'stale_or_duplicate' THEN
    RAISE EXCEPTION 'Expected duplicate event key to return stale_or_duplicate, got %', v_res;
  END IF;

  -- out_for_delivery succeeds
  v_res := public.process_shiprocket_forward_webhook_atomic(
    'AWB-ST6-01', 'out_for_delivery', 'Andheri Hub', now(), 'sr-evt-ofd-1', 'hash-2',
    jsonb_build_object('key', 'out_for_delivery', 'label', 'Out for Delivery', 'status', 'completed', 'description', 'Out for delivery')
  );
  IF (v_res->>'processed')::boolean IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Expected out_for_delivery to be processed, got %', v_res;
  END IF;

  -- Rank protection: late in_transit arrives with different key -> rejected as stale_or_duplicate
  v_res := public.process_shiprocket_forward_webhook_atomic(
    'AWB-ST6-01', 'in_transit', 'Hub', now(), 'sr-evt-it-late', 'hash-late', NULL
  );
  IF v_res->>'reason' <> 'stale_or_duplicate' THEN
    RAISE EXCEPTION 'Expected out-of-order lower rank event to return stale_or_duplicate, got %', v_res;
  END IF;

  -- Mandatory OTP Gate: delivered arrives while verification_pending -> blocked WITHOUT consuming sr-evt-del-retry!
  v_res := public.process_shiprocket_forward_webhook_atomic(
    'AWB-ST6-01', 'delivered', 'Mumbai', now(), 'sr-evt-del-retry', 'hash-del',
    jsonb_build_object('key', 'delivered', 'label', 'Delivered', 'status', 'completed', 'description', 'Delivered')
  );
  IF (v_res->>'processed')::boolean IS DISTINCT FROM false OR v_res->>'reason' <> 'delivery_otp_pending' THEN
    RAISE EXCEPTION 'Expected delivery_otp_pending gate response, got %', v_res;
  END IF;

  IF EXISTS (SELECT 1 FROM public.courier_webhook_events WHERE event_key = 'sr-evt-del-retry') THEN
    RAISE EXCEPTION 'OTP-gated webhook must NOT permanently consume courier_webhook_events key.';
  END IF;

  -- Once OTP gate clears, retrying SAME event key completes cleanly.
  UPDATE public.orders SET delivery_otp_status = 'unavailable' WHERE id = v_ord_f;
  v_res := public.process_shiprocket_forward_webhook_atomic(
    'AWB-ST6-01', 'delivered', 'Mumbai', now(), 'sr-evt-del-retry', 'hash-del',
    jsonb_build_object('key', 'delivered', 'label', 'Delivered', 'status', 'completed', 'description', 'Delivered')
  );
  IF (v_res->>'processed')::boolean IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Expected SAME event_key retry after OTP gate clears to succeed, got %', v_res;
  END IF;

  -- Order B: COD pending RTO webhook releases stock + coupon once!
  SELECT stock_qty INTO v_stock_before FROM public.product_variants WHERE id = v_var2;

  v_ord_rto := (public.create_order_with_reservations(jsonb_build_object(
    'orderNumber', 'ORD-ST6-RTO-01', 'gatewayOrderRef', 'gw-st6-rto-01',
    'customerId', v_cust1, 'orderStatus', 'shipped', 'paymentStatus', 'pending', 'paymentMethod', 'cod',
    'estimatedDeliveryText', '4 days', 'expiresAt', (now() + interval '1 day')::text, 'couponId', v_cpn_id::text,
    'shippingAddress', jsonb_build_object(
      'id', 'a1', 'fullName', 'Ananya Rao', 'mobileNumber', '9820007701',
      'houseFlatNumber', '10', 'streetArea', 'Bandra', 'city', 'Mumbai',
      'state', 'Maharashtra', 'pinCode', '400050', 'country', 'India', 'addressType', 'Home', 'isDefault', true
    ),
    'billing', jsonb_build_object(
      'currency', 'INR', 'productSubtotalPaise', 1000000, 'productDiscountPaise', 0,
      'couponCode', 'ST6RTO500', 'couponDiscountPaise', 50000, 'deliveryFeePaise', 0,
      'packagingFeePaise', 0, 'otherFeePaise', 0, 'taxableAmountPaise', 848214,
      'cgstPaise', 50893, 'sgstPaise', 50893, 'igstPaise', 0, 'roundingAdjustmentInr', 0,
      'taxInclusive', true, 'taxMode', 'intra_state_cgst_sgst', 'sellerState', 'Maharashtra',
      'sellerGstin', '27AAACV1234F1Z5', 'supplyState', 'Maharashtra', 'finalPayablePaise', 950000, 'finalPayableInr', 9500
    ),
    'items', jsonb_build_array(jsonb_build_object(
      'productId', v_prod1, 'variantId', v_var2, 'quantity', 2,
      'snapshot', jsonb_build_object(
        'slug', 'st6-wool-trench', 'title', 'St6 Wool Trench', 'subtitle', 'Structured Trench',
        'sku', 'VDY-S6-TR-L', 'hsnCode', '62019300', 'size', 'L', 'colorName', 'Noir', 'quantity', 2,
        'unitMrpPaise', 500000, 'unitSellingPaise', 500000, 'unitDiscountPaise', 0, 'couponDiscountAllocatedPaise', 50000,
        'netLineAmountPaise', 950000, 'gstRatePercent', 12, 'taxableAmountPaise', 848214,
        'cgstPaise', 50893, 'sgstPaise', 50893, 'igstPaise', 0, 'totalTaxPaise', 101786, 'lineTotalWithTaxPaise', 950000, 'publicId', 'p1'
      )
    )),
    'timeline', jsonb_build_array()
  ))->>'id')::uuid;

  INSERT INTO public.shipments (
    id, order_id, order_number, provider, provider_shipment_id, awb_code, tracking_number,
    tracking_url, courier_name, dispatch_status, delivery_status
  ) VALUES (
    gen_random_uuid(), v_ord_rto, 'ORD-ST6-RTO-01', 'shiprocket', 'sr-rto-1', 'AWB-ST6-RTO', 'AWB-ST6-RTO',
    'https://shiprocket.co/tracking/AWB-ST6-RTO', 'Delhivery', 'dispatched', 'out_for_delivery'
  );

  v_res := public.process_shiprocket_forward_webhook_atomic(
    'AWB-ST6-RTO', 'rto', 'Mumbai Return Hub', now(), 'sr-evt-rto-1', 'hash-rto',
    jsonb_build_object('key', 'shipped', 'label', 'Returned (RTO)', 'status', 'completed', 'description', 'COD RTO completed')
  );
  IF (v_res->>'processed')::boolean IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Expected RTO event to succeed, got %', v_res;
  END IF;

  SELECT stock_qty INTO v_stock_after FROM public.product_variants WHERE id = v_var2;
  SELECT current_global_uses INTO v_usage_after FROM public.coupons WHERE id = v_cpn_id;
  SELECT * INTO v_ord_row FROM public.orders WHERE id = v_ord_rto;
  SELECT * INTO v_ship_row FROM public.shipments WHERE awb_code = 'AWB-ST6-RTO';

  IF v_stock_after <> v_stock_before OR v_usage_after <> 0
     OR v_ord_row.order_status <> 'returned' OR v_ord_row.reservation_status <> 'released'
     OR v_ship_row.delivery_status <> 'rto' THEN
    RAISE EXCEPTION 'Expected COD RTO release to restore stock (%->%), coupon (%->0), order=returned/released, ship=rto',
      v_stock_before, v_stock_after, v_usage_after;
  END IF;

  -- Second RTO attempt with new key must return stale_or_duplicate and NEVER double-release stock!
  v_res := public.process_shiprocket_forward_webhook_atomic(
    'AWB-ST6-RTO', 'rto', 'Hub', now(), 'sr-evt-rto-2', 'hash-rto-2', NULL
  );
  SELECT stock_qty INTO v_stock_after FROM public.product_variants WHERE id = v_var2;
  IF v_res->>'reason' <> 'stale_or_duplicate' OR v_stock_after <> v_stock_before THEN
    RAISE EXCEPTION 'Expected duplicate RTO to be skipped without double stock release';
  END IF;

  RAISE NOTICE 'PASS [4/7]: process_shiprocket_forward_webhook_atomic (OTP gate retry, dedupe, rank & COD RTO release) verified.';
END
$$;

-- ------------------------------------------------------------------------------
-- [5/7] verify_delivery_otp_atomic 7-arg upgrade & 6-arg retirement
-- ------------------------------------------------------------------------------
DO $$
DECLARE
  v_cust1  text := current_setting('test.st6_cust1');
  v_prod1  text := current_setting('test.st6_prod1');
  v_var1   text := current_setting('test.st6_var1');
  v_ord_id uuid;
  v_ch_id  uuid;
  v_res    jsonb;
  v_ord_r  public.orders%ROWTYPE;
  v_ship_r public.shipments%ROWTYPE;
  v_evt_n  integer;
BEGIN
  IF to_regprocedure('public.verify_delivery_otp_atomic(text, uuid, text, timestamptz, text, jsonb)') IS NOT NULL THEN
    RAISE EXCEPTION 'Legacy 6-arg verify_delivery_otp_atomic should have been retired by migration 0010.';
  END IF;
  IF to_regprocedure('public.verify_delivery_otp_atomic(text, uuid, text, timestamptz, text, jsonb, jsonb)') IS NULL THEN
    RAISE EXCEPTION 'Updated 7-arg verify_delivery_otp_atomic was not found.';
  END IF;

  -- COD out_for_delivery order + active shipment + verification_pending
  v_ord_id := (public.create_order_with_reservations(jsonb_build_object(
    'orderNumber', 'ORD-ST6-OTP-01', 'gatewayOrderRef', 'gw-st6-otp-01',
    'customerId', v_cust1, 'orderStatus', 'out_for_delivery', 'paymentStatus', 'pending', 'paymentMethod', 'cod',
    'estimatedDeliveryText', 'Today', 'expiresAt', (now() + interval '1 day')::text, 'couponId', NULL,
    'shippingAddress', jsonb_build_object(
      'id', 'a1', 'fullName', 'Ananya Rao', 'mobileNumber', '9820007701',
      'houseFlatNumber', '10', 'streetArea', 'Bandra', 'city', 'Mumbai',
      'state', 'Maharashtra', 'pinCode', '400050', 'country', 'India', 'addressType', 'Home', 'isDefault', true
    ),
    'billing', jsonb_build_object(
      'currency', 'INR', 'productSubtotalPaise', 500000, 'productDiscountPaise', 0,
      'couponCode', NULL, 'couponDiscountPaise', 0, 'deliveryFeePaise', 0,
      'packagingFeePaise', 0, 'otherFeePaise', 0, 'taxableAmountPaise', 446429,
      'cgstPaise', 26785, 'sgstPaise', 26786, 'igstPaise', 0, 'roundingAdjustmentInr', 0,
      'taxInclusive', true, 'taxMode', 'intra_state_cgst_sgst', 'sellerState', 'Maharashtra',
      'sellerGstin', '27AAACV1234F1Z5', 'supplyState', 'Maharashtra', 'finalPayablePaise', 500000, 'finalPayableInr', 5000
    ),
    'items', jsonb_build_array(jsonb_build_object(
      'productId', v_prod1, 'variantId', v_var1, 'quantity', 1,
      'snapshot', jsonb_build_object(
        'slug', 'st6-wool-trench', 'title', 'St6 Wool Trench', 'subtitle', 'Structured Trench',
        'sku', 'VDY-S6-TR-M', 'hsnCode', '62019300', 'size', 'M', 'colorName', 'Noir', 'quantity', 1,
        'unitMrpPaise', 500000, 'unitSellingPaise', 500000, 'unitDiscountPaise', 0, 'couponDiscountAllocatedPaise', 0,
        'netLineAmountPaise', 500000, 'gstRatePercent', 12, 'taxableAmountPaise', 446429,
        'cgstPaise', 26785, 'sgstPaise', 26786, 'igstPaise', 0, 'totalTaxPaise', 53571, 'lineTotalWithTaxPaise', 500000, 'publicId', 'p1'
      )
    )),
    'timeline', jsonb_build_array()
  ))->>'id')::uuid;

  INSERT INTO public.shipments (
    id, order_id, order_number, provider, provider_shipment_id, awb_code, tracking_number,
    tracking_url, courier_name, dispatch_status, delivery_status
  ) VALUES (
    gen_random_uuid(), v_ord_id, 'ORD-ST6-OTP-01', 'shiprocket', 'sr-otp-1', 'AWB-ST6-OTP1', 'AWB-ST6-OTP1',
    'https://shiprocket.co/tracking/AWB-ST6-OTP1', 'BlueDart', 'dispatched', 'out_for_delivery'
  );

  v_ch_id := ((public.issue_delivery_otp_atomic(
    v_ord_id, 'ORD-ST6-OTP-01', v_cust1, '+919820007701', 'hash-secret-654321', 3, now() + interval '1 hour'
  ))->>'id')::uuid;

  -- Failed attempt increments attempt counter and inserts event.
  v_res := public.verify_delivery_otp_atomic(
    'record_failure', v_ch_id, NULL, NULL, 'CourierAgent-1',
    jsonb_build_object('outcome', 'failed_wrong_code', 'courierActor', 'CourierAgent-1'), NULL
  );
  IF (v_res->>'attempts')::integer <> 1 OR (v_res->>'exhausted')::boolean IS DISTINCT FROM false THEN
    RAISE EXCEPTION 'Expected attempts=1 exhausted=false on record_failure, got %', v_res;
  END IF;

  -- Successful 7-arg consume completes delivery, COD payment, active shipment, verification event & tracking event.
  v_res := public.verify_delivery_otp_atomic(
    'consume', v_ch_id, 'consumed', now(), 'CourierAgent-1',
    jsonb_build_object('outcome', 'verified', 'courierActor', 'CourierAgent-1'),
    jsonb_build_object('key', 'delivered', 'label', 'Delivered (OTP Verified)', 'status', 'completed', 'description', 'Delivered with verified OTP')
  );
  IF (v_res->>'consumed')::boolean IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Expected consumed=true on valid consume, got %', v_res;
  END IF;

  SELECT * INTO v_ord_r FROM public.orders WHERE id = v_ord_id;
  SELECT * INTO v_ship_r FROM public.shipments WHERE order_id = v_ord_id;
  SELECT count(*) INTO v_evt_n FROM public.order_tracking_events WHERE order_id = v_ord_id AND key = 'delivered';

  IF v_ord_r.order_status <> 'delivered'
     OR v_ord_r.delivery_otp_status <> 'delivery_completed'
     OR v_ord_r.delivery_otp_verified_at IS NULL
     OR v_ord_r.payment_status <> 'paid'
     OR v_ship_r.delivery_status <> 'delivered'
     OR v_ship_r.verified_delivery_at IS NULL
     OR v_evt_n <> 1 THEN
    RAISE EXCEPTION 'Expected atomic OTP consume to update order/payment/shipment/tracking: ord=% ship=% evt=%',
      v_ord_r.order_status, v_ship_r.delivery_status, v_evt_n;
  END IF;

  -- Replay on already-consumed challenge must succeed idempotently with consumed=false before checking delivered state.
  v_res := public.verify_delivery_otp_atomic(
    'consume', v_ch_id, 'consumed', now(), 'CourierAgent-1', NULL, NULL
  );
  IF (v_res->>'consumed')::boolean IS DISTINCT FROM false THEN
    RAISE EXCEPTION 'Expected idempotent replay on consumed challenge to return consumed=false, got %', v_res;
  END IF;

  RAISE NOTICE 'PASS [5/7]: 7-arg verify_delivery_otp_atomic atomic completion & replay verified.';
END
$$;

-- ------------------------------------------------------------------------------
-- [6/7] review_media Stage 6 validation bounds (public_id & size_bytes <= 5 MB)
-- ------------------------------------------------------------------------------
DO $$
DECLARE
  v_cust1 text := current_setting('test.st6_cust1');
  v_prod1 text := current_setting('test.st6_prod1');
  v_ord_id uuid;
  v_oi_id  uuid;
  v_rev_id uuid := gen_random_uuid();
BEGIN
  SELECT o.id, oi.id INTO v_ord_id, v_oi_id
    FROM public.orders o
    JOIN public.order_items oi ON oi.order_id = o.id
   WHERE o.order_number = 'ORD-ST6-OTP-01'
   LIMIT 1;

  INSERT INTO public.product_reviews (
    id, customer_id, customer_display_name, customer_email, order_id, order_number,
    order_item_id, purchase_date_ist, product_id, product_slug, product_title,
    product_sku, product_category, product_image_public_id, purchased_size, purchased_color,
    rating, comment
  ) VALUES (
    v_rev_id, v_cust1, 'Ananya R.', 'st6-client@videya.test', v_ord_id, 'ORD-ST6-OTP-01',
    v_oi_id, now(), v_prod1, 'st6-wool-trench', 'St6 Wool Trench',
    'VDY-S6-TR-M', 'outerwear', 'p1', 'M', 'Noir',
    5, 'Tailoring and wool drape are superb and true to size.'
  );

  INSERT INTO public.review_media (
    id, review_id, url, public_id, size_bytes, alt, mime_type
  ) VALUES (
    gen_random_uuid(), v_rev_id,
    'https://res.cloudinary.com/videya-test/image/upload/v1/videya/reviews/rev-st6-1.webp',
    'videya/reviews/rev-st6-1', 5242880, 'Review photo', 'image/webp'
  );

  BEGIN
    INSERT INTO public.review_media (
      id, review_id, url, public_id, size_bytes, alt, mime_type
    ) VALUES (
      gen_random_uuid(), v_rev_id,
      'https://res.cloudinary.com/videya-test/image/upload/v1/videya/reviews/rev-st6-over.jpg',
      'videya/reviews/rev-st6-over', 5242881, 'Oversized photo', 'image/jpeg'
    );
    RAISE EXCEPTION 'Expected review_media.size_bytes > 5242880 to fail CHECK.';
  EXCEPTION WHEN check_violation THEN
    NULL;
  END;

  BEGIN
    INSERT INTO public.review_media (
      id, review_id, url, public_id, size_bytes, alt, mime_type
    ) VALUES (
      gen_random_uuid(), v_rev_id,
      'https://res.cloudinary.com/videya-test/image/upload/v1/videya/reviews/rev-st6-zero.jpg',
      'videya/reviews/rev-st6-zero', 0, 'Zero-byte photo', 'image/jpeg'
    );
    RAISE EXCEPTION 'Expected review_media.size_bytes = 0 to fail CHECK.';
  EXCEPTION WHEN check_violation THEN
    NULL;
  END;

  RAISE NOTICE 'PASS [6/7]: review_media public_id and <= 5 MB CHECK boundaries verified.';
END
$$;

-- ------------------------------------------------------------------------------
-- [7/7] Function Ownership, SECURITY DEFINER search_path & Execution Privileges
-- ------------------------------------------------------------------------------
DO $$
DECLARE
  v_rpcs text[] := ARRAY[
    'public.defer_outbox_event(uuid, uuid, timestamptz)',
    'public.reconcile_order_refund_settlement_atomic(text, text, text, text, text, bigint, timestamptz, jsonb)',
    'public.process_shiprocket_forward_webhook_atomic(text, text, text, timestamptz, text, text, jsonb)',
    'public.verify_delivery_otp_atomic(text, uuid, text, timestamptz, text, jsonb, jsonb)'
  ];
  v_sig  text;
  v_oid  oid;
  v_row  record;
  v_r    text;
  v_ok   boolean;
BEGIN
  FOREACH v_sig IN ARRAY v_rpcs LOOP
    v_oid := to_regprocedure(v_sig);
    IF v_oid IS NULL THEN
      RAISE EXCEPTION 'Missing Stage 6 RPC %', v_sig;
    END IF;

    SELECT p.prosecdef, pg_get_userbyid(p.proowner) AS owner_name, p.proconfig
      INTO v_row
      FROM pg_proc p
     WHERE p.oid = v_oid;

    IF NOT v_row.prosecdef OR v_row.owner_name <> 'postgres' THEN
      RAISE EXCEPTION 'Expected SECURITY DEFINER owned by postgres on %, got secdef=% owner=%',
        v_sig, v_row.prosecdef, v_row.owner_name;
    END IF;

    IF v_row.proconfig IS NULL OR NOT ('search_path=pg_catalog, public' = ANY(v_row.proconfig)) THEN
      RAISE EXCEPTION 'Expected hardened search_path=pg_catalog, public on %, got %', v_sig, v_row.proconfig;
    END IF;

    IF has_function_privilege('public', v_oid, 'EXECUTE')
       OR has_function_privilege('anon', v_oid, 'EXECUTE')
       OR has_function_privilege('authenticated', v_oid, 'EXECUTE') THEN
      RAISE EXCEPTION 'Privileged Stage 6 RPC % exposed to public/anon/authenticated!', v_sig;
    END IF;

    IF NOT has_function_privilege('service_role', v_oid, 'EXECUTE') THEN
      RAISE EXCEPTION 'service_role missing EXECUTE on %', v_sig;
    END IF;
  END LOOP;

  -- Direct runtime call failure check under anon & authenticated roles.
  FOREACH v_r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    EXECUTE format('SET LOCAL ROLE %I', v_r);
    v_ok := false;
    BEGIN
      PERFORM public.defer_outbox_event(gen_random_uuid(), gen_random_uuid(), now());
    EXCEPTION WHEN insufficient_privilege THEN
      v_ok := true;
    END;
    RESET ROLE;
    IF NOT v_ok THEN
      RAISE EXCEPTION 'Role % was not blocked from calling defer_outbox_event!', v_r;
    END IF;
  END LOOP;

  RAISE NOTICE 'PASS [7/7]: Stage 6 RPC ownership, search_path, and role execution isolation verified.';
END
$$;

ROLLBACK;
