-- ==============================================================================
-- VIDEYA — Phase 4 (Stage 3): Atomic Orders, Payments, Coupons & Outbox RPCs
-- Migration: 202612110004_phase4_order_rpcs.sql
-- Branch: database (Sadar)
-- Dependencies: 202612110003_phase4_orders_gst_payments.sql
-- Verified against: origin/backend @ f1de22dc08f49affae5305997d0fbda1a912fd85
--   - backend/docs/PHASE_4_DATABASE_HANDOFF.md
--   - backend/src/modules/orders/supabaseRepository.ts
--   - backend/src/modules/payments/supabaseRepository.ts
--   - backend/src/modules/outbox/supabaseRepository.ts
--
-- Security & Concurrency Rules:
--   1. Strict 14-RPC registry (no overloaded uuid/text signatures;
--      retired `try_re_reserve_and_confirm_order` is intentionally omitted).
--   2. Approved Option A: `get_customer_order_detail` and `list_customer_orders`
--      declare `p_customer_id uuid` and cast `p_customer_id::text` against
--      `orders.customer_id` (text FK to Stage 1 `customers.id`).
--   3. All functions are SECURITY DEFINER, owned by `postgres`, hardened with
--      `SET search_path = pg_catalog, public`, and `EXECUTE` restricted to
--      `service_role` only.
--   4. Multi-table lock acquisition hierarchy:
--      orders -> product_variants (ORDER BY id COLLATE "C") ->
--      products (ORDER BY id COLLATE "C") -> coupons & coupon_redemptions ->
--      inventory_reservations / payment_transactions / outbox_events.
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 1. Internal Helpers (Un-callable by PUBLIC, anon, authenticated, service_role)
-- ------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public._format_iso_utc(p_ts timestamptz)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path = pg_catalog, public
AS $$
  SELECT CASE
    WHEN p_ts IS NULL THEN NULL
    ELSE pg_catalog.to_char(p_ts AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
  END;
$$;

CREATE OR REPLACE FUNCTION public._upsert_order_tracking_event(
  p_order_id uuid,
  p_tracking_event jsonb
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_key text;
  v_ts  timestamptz;
BEGIN
  IF p_tracking_event IS NULL OR pg_catalog.jsonb_typeof(p_tracking_event) <> 'object' THEN
    RETURN;
  END IF;

  v_key := NULLIF(pg_catalog.btrim(p_tracking_event->>'key'), '');
  IF v_key IS NULL THEN
    RETURN;
  END IF;

  v_ts := CASE
    WHEN NULLIF(pg_catalog.btrim(p_tracking_event->>'timestamp'), '') IS NOT NULL
    THEN (p_tracking_event->>'timestamp')::timestamptz
    ELSE NULL
  END;

  DELETE FROM public.order_tracking_events
   WHERE order_id = p_order_id
     AND key = v_key;

  INSERT INTO public.order_tracking_events (
    id,
    order_id,
    key,
    label,
    status,
    timestamp,
    description,
    location_or_hub
  )
  VALUES (
    pg_catalog.gen_random_uuid(),
    p_order_id,
    v_key,
    COALESCE(p_tracking_event->>'label', v_key),
    COALESCE(p_tracking_event->>'status', 'completed'),
    v_ts,
    COALESCE(p_tracking_event->>'description', ''),
    NULLIF(p_tracking_event->>'locationOrHub', '')
  );
END;
$$;

CREATE OR REPLACE FUNCTION public._build_order_record_jsonb(p_order_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_order         public.orders%ROWTYPE;
  v_addr          public.order_address_snapshots%ROWTYPE;
  v_bill          public.gst_tax_breakdowns%ROWTYPE;
  v_shipping_json jsonb;
  v_billing_json  jsonb;
  v_items_json    jsonb;
  v_timeline_json jsonb;
BEGIN
  SELECT *
    INTO v_order
    FROM public.orders o
   WHERE o.id = p_order_id;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  SELECT *
    INTO v_addr
    FROM public.order_address_snapshots a
   WHERE a.order_id = p_order_id;

  v_shipping_json := pg_catalog.jsonb_build_object(
    'id', COALESCE(v_addr.source_address_id, v_addr.id::text),
    'fullName', v_addr.full_name,
    'mobileNumber', v_addr.mobile_number,
    'houseFlatNumber', v_addr.house_flat_number,
    'streetArea', v_addr.street_area,
    'city', v_addr.city,
    'state', v_addr.state,
    'pinCode', v_addr.pin_code,
    'country', v_addr.country,
    'addressType', v_addr.address_type,
    'isDefault', v_addr.is_default,
    'mapCoordinates', CASE
      WHEN v_addr.lat IS NOT NULL AND v_addr.lng IS NOT NULL
      THEN pg_catalog.jsonb_build_object('lat', v_addr.lat, 'lng', v_addr.lng)
      ELSE NULL
    END,
    'selectedLocationLabel', v_addr.selected_location_label
  ) || CASE
    WHEN v_addr.landmark IS NOT NULL
    THEN pg_catalog.jsonb_build_object('landmark', v_addr.landmark)
    ELSE '{}'::jsonb
  END;

  SELECT *
    INTO v_bill
    FROM public.gst_tax_breakdowns g
   WHERE g.order_id = p_order_id;

  v_billing_json := pg_catalog.jsonb_build_object(
    'currency', v_bill.currency,
    'productSubtotalPaise', v_bill.product_subtotal_paise,
    'productDiscountPaise', v_bill.product_discount_paise,
    'couponCode', v_bill.coupon_code,
    'couponDiscountPaise', v_bill.coupon_discount_paise,
    'deliveryFeePaise', v_bill.delivery_fee_paise,
    'packagingFeePaise', v_bill.packaging_fee_paise,
    'otherFeePaise', v_bill.other_fee_paise,
    'taxableAmountPaise', v_bill.taxable_amount_paise,
    'cgstPaise', v_bill.cgst_paise,
    'sgstPaise', v_bill.sgst_paise,
    'igstPaise', v_bill.igst_paise,
    'roundingAdjustmentInr', v_bill.rounding_adjustment_inr,
    'taxInclusive', v_bill.tax_inclusive,
    'taxMode', v_bill.tax_mode,
    'sellerState', v_bill.seller_state,
    'sellerGstin', v_bill.seller_gstin,
    'supplyState', v_bill.supply_state,
    'finalPayablePaise', v_bill.final_payable_paise,
    'finalPayableInr', v_bill.final_payable_inr
  );

  SELECT COALESCE(
    pg_catalog.jsonb_agg(
      (
        pg_catalog.jsonb_build_object(
          'id', oi.id::text,
          'orderId', oi.order_id::text,
          'productId', oi.product_id,
          'variantId', oi.variant_id,
          'slug', oi.slug,
          'title', oi.title,
          'subtitle', oi.subtitle,
          'sku', oi.sku,
          'hsnCode', oi.hsn_code,
          'size', oi.size,
          'colorName', oi.color_name,
          'quantity', oi.quantity,
          'unitMrpPaise', oi.unit_mrp_paise,
          'unitSellingPaise', oi.unit_selling_paise,
          'unitDiscountPaise', oi.unit_discount_paise,
          'couponDiscountAllocatedPaise', oi.coupon_discount_allocated_paise,
          'netLineAmountPaise', oi.net_line_amount_paise,
          'gstRatePercent', oi.gst_rate_percent::double precision,
          'taxableAmountPaise', oi.taxable_amount_paise,
          'cgstPaise', oi.cgst_paise,
          'sgstPaise', oi.sgst_paise,
          'igstPaise', oi.igst_paise,
          'totalTaxPaise', oi.total_tax_paise,
          'lineTotalWithTaxPaise', oi.line_total_with_tax_paise,
          'publicId', oi.public_id
        )
        || CASE WHEN oi.tone IS NOT NULL THEN pg_catalog.jsonb_build_object('tone', oi.tone) ELSE '{}'::jsonb END
        || CASE WHEN oi.silhouette IS NOT NULL THEN pg_catalog.jsonb_build_object('silhouette', oi.silhouette) ELSE '{}'::jsonb END
      )
      ORDER BY oi.created_at ASC, oi.id ASC
    ),
    '[]'::jsonb
  )
    INTO v_items_json
    FROM public.order_items oi
   WHERE oi.order_id = p_order_id;

  SELECT COALESCE(
    pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object(
        'key', e.key,
        'label', e.label,
        'status', e.status,
        'timestamp', public._format_iso_utc(e.timestamp),
        'description', e.description,
        'locationOrHub', e.location_or_hub
      )
      ORDER BY e.created_at ASC, e.id ASC
    ),
    '[]'::jsonb
  )
    INTO v_timeline_json
    FROM public.order_tracking_events e
   WHERE e.order_id = p_order_id;

  RETURN pg_catalog.jsonb_build_object(
    'id', v_order.id::text,
    'orderNumber', v_order.order_number,
    'gatewayOrderRef', v_order.gateway_order_ref,
    'customerId', v_order.customer_id,
    'orderStatus', v_order.order_status,
    'paymentStatus', v_order.payment_status,
    'paymentMethod', v_order.payment_method,
    'estimatedDeliveryText', v_order.estimated_delivery_text,
    'trackingNumber', v_order.tracking_number,
    'courierName', v_order.courier_name,
    'deliveryOtpStatus', v_order.delivery_otp_status,
    'deliveryOtpVerifiedAt', public._format_iso_utc(v_order.delivery_otp_verified_at),
    'invoiceNumber', v_order.invoice_number,
    'invoiceIssuedAt', public._format_iso_utc(v_order.invoice_issued_at),
    'invoiceAvailable', v_order.invoice_available,
    'expiresAt', public._format_iso_utc(v_order.expires_at),
    'reservationStatus', v_order.reservation_status,
    'shippingAddress', v_shipping_json,
    'billing', v_billing_json,
    'items', v_items_json,
    'timeline', v_timeline_json,
    'createdAt', public._format_iso_utc(v_order.created_at),
    'updatedAt', public._format_iso_utc(v_order.updated_at)
  );
END;
$$;

-- Shared helper: releases active inventory & coupon holds for a locked order.
-- Caller MUST already hold `FOR UPDATE` lock on `public.orders`.
CREATE OR REPLACE FUNCTION public._release_order_reservations(
  p_order_id uuid,
  p_coupon_id uuid,
  p_release_coupon boolean
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_variant_ids   text[];
  v_res           RECORD;
  v_redemption_id uuid;
BEGIN
  -- Lock hierarchy step 2: product_variants sorted deterministically
  SELECT pg_catalog.array_agg(s.variant_id ORDER BY s.variant_id COLLATE "C")
    INTO v_variant_ids
    FROM (
      SELECT DISTINCT ir.variant_id
        FROM public.inventory_reservations ir
       WHERE ir.order_id = p_order_id
         AND ir.status IN ('reserved', 'committed')
    ) s;

  IF v_variant_ids IS NOT NULL AND pg_catalog.array_length(v_variant_ids, 1) > 0 THEN
    PERFORM 1
      FROM public.product_variants pv
     WHERE pv.id = ANY(v_variant_ids)
     ORDER BY pv.id COLLATE "C"
     FOR UPDATE;

    -- Lock hierarchy step 4 (if coupon release requested): coupons BEFORE coupon_redemptions
    IF p_release_coupon AND p_coupon_id IS NOT NULL THEN
      PERFORM 1 FROM public.coupons c WHERE c.id = p_coupon_id FOR UPDATE;
      PERFORM 1 FROM public.coupon_redemptions cr WHERE cr.order_id = p_order_id FOR UPDATE;
    END IF;

    -- Lock hierarchy step 5: inventory_reservations
    FOR v_res IN
      SELECT ir.id, ir.variant_id, ir.quantity
        FROM public.inventory_reservations ir
       WHERE ir.order_id = p_order_id
         AND ir.status IN ('reserved', 'committed')
       ORDER BY ir.variant_id COLLATE "C"
       FOR UPDATE
    LOOP
      UPDATE public.product_variants
         SET stock_qty = stock_qty + v_res.quantity
       WHERE id = v_res.variant_id;

      UPDATE public.inventory_reservations
         SET status = 'released'
       WHERE id = v_res.id;
    END LOOP;
  ELSIF p_release_coupon AND p_coupon_id IS NOT NULL THEN
    PERFORM 1 FROM public.coupons c WHERE c.id = p_coupon_id FOR UPDATE;
  END IF;

  IF p_release_coupon AND p_coupon_id IS NOT NULL THEN
    UPDATE public.coupon_redemptions cr
       SET status = 'released'
     WHERE cr.order_id = p_order_id
       AND cr.status IN ('reserved', 'committed')
    RETURNING cr.id INTO v_redemption_id;

    -- Strictly decrement WITHOUT GREATEST(0, ...) so CHECK(current_global_uses >= 0) enforces invariant
    IF v_redemption_id IS NOT NULL THEN
      UPDATE public.coupons
         SET current_global_uses = current_global_uses - 1
       WHERE id = p_coupon_id;
    END IF;
  END IF;
END;
$$;

-- Shared helper: validates and acquires/commits stock & coupon for retry or delayed capture.
-- Caller MUST already hold `FOR UPDATE` lock on `public.orders`.
-- Returns 'ok', 'insufficient_stock', or 'coupon_limit_exceeded'.
CREATE OR REPLACE FUNCTION public._try_re_reserve_order(
  p_order_id uuid,
  p_customer_id text,
  p_coupon_id uuid,
  p_target_status text,
  p_now timestamptz,
  p_raise_on_coupon_limit boolean
)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_variant_ids    text[];
  v_product_ids    text[];
  v_coupon         public.coupons%ROWTYPE;
  v_redemption     public.coupon_redemptions%ROWTYPE;
  v_active_cust    integer;
  v_short_count    integer;
  v_res            RECORD;
BEGIN
  SELECT pg_catalog.array_agg(s.variant_id ORDER BY s.variant_id COLLATE "C")
    INTO v_variant_ids
    FROM (
      SELECT DISTINCT ir.variant_id
        FROM public.inventory_reservations ir
       WHERE ir.order_id = p_order_id
    ) s;

  SELECT pg_catalog.array_agg(s.product_id ORDER BY s.product_id COLLATE "C")
    INTO v_product_ids
    FROM (
      SELECT DISTINCT ir.product_id
        FROM public.inventory_reservations ir
       WHERE ir.order_id = p_order_id
    ) s;

  IF v_variant_ids IS NULL OR pg_catalog.array_length(v_variant_ids, 1) = 0 THEN
    RETURN 'insufficient_stock';
  END IF;

  -- Lock hierarchy step 2: product_variants (ORDER BY id COLLATE "C")
  PERFORM 1
    FROM public.product_variants pv
   WHERE pv.id = ANY(v_variant_ids)
   ORDER BY pv.id COLLATE "C"
   FOR UPDATE;

  -- Lock hierarchy step 3: products (FOR SHARE ORDER BY id COLLATE "C")
  PERFORM 1
    FROM public.products p
   WHERE p.id = ANY(v_product_ids)
   ORDER BY p.id COLLATE "C"
   FOR SHARE;

  -- Lock hierarchy step 4: coupons + coupon_redemptions
  IF p_coupon_id IS NOT NULL THEN
    SELECT *
      INTO v_coupon
      FROM public.coupons c
     WHERE c.id = p_coupon_id
     FOR UPDATE;

    PERFORM 1
      FROM public.coupon_redemptions cr
     WHERE cr.coupon_id = p_coupon_id
       AND (cr.customer_id = p_customer_id OR cr.order_id = p_order_id)
     FOR UPDATE;
  END IF;

  -- Check stock + published + active availability across all lines BEFORE mutating
  SELECT pg_catalog.count(*)
    INTO v_short_count
    FROM public.inventory_reservations ir
    LEFT JOIN public.product_variants pv ON pv.id = ir.variant_id
    LEFT JOIN public.products p ON p.id = ir.product_id
   WHERE ir.order_id = p_order_id
     AND (
       pv.id IS NULL
       OR p.id IS NULL
       OR p.status <> 'published'
       OR pv.active = false
       OR pv.stock_qty < ir.quantity
     );

  IF v_short_count > 0 THEN
    RETURN 'insufficient_stock';
  END IF;

  -- Check coupon availability & limits BEFORE mutating stock
  IF p_coupon_id IS NOT NULL THEN
    SELECT *
      INTO v_redemption
      FROM public.coupon_redemptions cr
     WHERE cr.order_id = p_order_id;

    IF NOT FOUND OR v_redemption.status = 'released' THEN
      IF v_coupon.id IS NULL
         OR v_coupon.active = false
         OR (v_coupon.starts_at IS NOT NULL AND v_coupon.starts_at > p_now)
         OR (v_coupon.expires_at IS NOT NULL AND v_coupon.expires_at < p_now)
         OR (v_coupon.max_global_uses IS NOT NULL AND v_coupon.current_global_uses >= v_coupon.max_global_uses) THEN
        IF p_raise_on_coupon_limit THEN
          RAISE EXCEPTION 'coupon_limit_exceeded';
        END IF;
        RETURN 'coupon_limit_exceeded';
      END IF;

      SELECT pg_catalog.count(*)
        INTO v_active_cust
        FROM public.coupon_redemptions cr
       WHERE cr.coupon_id = p_coupon_id
         AND cr.customer_id = p_customer_id
         AND cr.status IN ('reserved', 'committed');

      IF v_active_cust >= v_coupon.max_uses_per_customer THEN
        IF p_raise_on_coupon_limit THEN
          RAISE EXCEPTION 'coupon_limit_exceeded';
        END IF;
        RETURN 'coupon_limit_exceeded';
      END IF;
    END IF;
  END IF;

  -- Lock step 5: Apply stock deduction and reservation updates
  FOR v_res IN
    SELECT ir.id, ir.variant_id, ir.quantity, ir.status
      FROM public.inventory_reservations ir
     WHERE ir.order_id = p_order_id
     ORDER BY ir.variant_id COLLATE "C"
     FOR UPDATE
  LOOP
    IF v_res.status = 'released' THEN
      UPDATE public.product_variants
         SET stock_qty = stock_qty - v_res.quantity
       WHERE id = v_res.variant_id;
    END IF;

    UPDATE public.inventory_reservations
       SET status = p_target_status
     WHERE id = v_res.id;
  END LOOP;

  IF p_coupon_id IS NOT NULL THEN
    IF v_redemption.id IS NULL THEN
      INSERT INTO public.coupon_redemptions (coupon_id, order_id, customer_id, status)
      VALUES (p_coupon_id, p_order_id, p_customer_id, p_target_status);

      UPDATE public.coupons
         SET current_global_uses = current_global_uses + 1
       WHERE id = p_coupon_id;
    ELSIF v_redemption.status = 'released' THEN
      UPDATE public.coupon_redemptions
         SET status = p_target_status
       WHERE id = v_redemption.id;

      UPDATE public.coupons
         SET current_global_uses = current_global_uses + 1
       WHERE id = p_coupon_id;
    ELSIF v_redemption.status <> p_target_status THEN
      UPDATE public.coupon_redemptions
         SET status = p_target_status
       WHERE id = v_redemption.id;
    END IF;
  END IF;

  RETURN 'ok';
END;
$$;

-- ------------------------------------------------------------------------------
-- 2. RPC 1: create_order_with_reservations
-- ------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.create_order_with_reservations(p_payload jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_now                 timestamptz := pg_catalog.now();
  v_customer_id         text;
  v_payment_method      text;
  v_initial_res_status  text;
  v_expires_at          timestamptz;
  v_coupon_id           uuid;
  v_items               jsonb;
  v_variant_ids         text[];
  v_product_ids         text[];
  v_coupon              public.coupons%ROWTYPE;
  v_active_cust         integer;
  v_item                RECORD;
  v_pv                  public.product_variants%ROWTYPE;
  v_prod                public.products%ROWTYPE;
  v_order_id            uuid;
  v_order_item_id       uuid;
  v_addr                jsonb;
  v_bill                jsonb;
  v_timeline_elem       jsonb;
  v_coords              jsonb;
BEGIN
  v_customer_id    := pg_catalog.btrim(p_payload->>'customerId');
  v_payment_method := pg_catalog.btrim(p_payload->>'paymentMethod');
  v_expires_at     := (p_payload->>'expiresAt')::timestamptz;
  v_coupon_id      := NULLIF(pg_catalog.btrim(p_payload->>'couponId'), '')::uuid;
  v_items          := p_payload->'items';

  IF v_items IS NULL
     OR pg_catalog.jsonb_typeof(v_items) <> 'array'
     OR pg_catalog.jsonb_array_length(v_items) = 0 THEN
    RAISE EXCEPTION 'invalid_variant';
  END IF;

  -- Lock hierarchy step 2: Lock product_variants in C-collation order
  SELECT pg_catalog.array_agg(s.variant_id ORDER BY s.variant_id COLLATE "C")
    INTO v_variant_ids
    FROM (
      SELECT DISTINCT pg_catalog.btrim(e->>'variantId') AS variant_id
        FROM pg_catalog.jsonb_array_elements(v_items) AS e
    ) s;

  SELECT pg_catalog.array_agg(s.product_id ORDER BY s.product_id COLLATE "C")
    INTO v_product_ids
    FROM (
      SELECT DISTINCT pg_catalog.btrim(e->>'productId') AS product_id
        FROM pg_catalog.jsonb_array_elements(v_items) AS e
    ) s;

  IF v_variant_ids IS NULL OR v_product_ids IS NULL THEN
    RAISE EXCEPTION 'invalid_variant';
  END IF;

  PERFORM 1
    FROM public.product_variants pv
   WHERE pv.id = ANY(v_variant_ids)
   ORDER BY pv.id COLLATE "C"
   FOR UPDATE;

  -- Lock hierarchy step 3: Lock products FOR SHARE in C-collation order
  PERFORM 1
    FROM public.products p
   WHERE p.id = ANY(v_product_ids)
   ORDER BY p.id COLLATE "C"
   FOR SHARE;

  -- Phase A: Validate every variant + product + stock BEFORE mutating any table
  FOR v_item IN
    SELECT pg_catalog.btrim(e->>'productId') AS product_id,
           pg_catalog.btrim(e->>'variantId') AS variant_id,
           pg_catalog.sum((e->>'quantity')::integer)::integer AS total_qty,
           pg_catalog.count(*) AS row_cnt
      FROM pg_catalog.jsonb_array_elements(v_items) AS e
     GROUP BY pg_catalog.btrim(e->>'productId'), pg_catalog.btrim(e->>'variantId')
     ORDER BY pg_catalog.btrim(e->>'variantId') COLLATE "C"
  LOOP
    IF v_item.total_qty IS NULL OR v_item.total_qty <= 0 OR v_item.row_cnt > 1 THEN
      RAISE EXCEPTION 'invalid_variant';
    END IF;

    SELECT * INTO v_pv FROM public.product_variants pv WHERE pv.id = v_item.variant_id;
    SELECT * INTO v_prod FROM public.products p WHERE p.id = v_item.product_id;

    IF v_pv.id IS NULL
       OR v_prod.id IS NULL
       OR v_pv.product_id <> v_prod.id
       OR v_prod.status <> 'published'
       OR v_pv.active = false THEN
      RAISE EXCEPTION 'invalid_variant';
    END IF;

    IF v_pv.stock_qty < v_item.total_qty THEN
      RAISE EXCEPTION 'insufficient_stock';
    END IF;
  END LOOP;

  -- Ensure one variant_id cannot appear under two different productIds
  IF pg_catalog.array_length(v_variant_ids, 1) <> pg_catalog.jsonb_array_length(v_items) THEN
    RAISE EXCEPTION 'invalid_variant';
  END IF;

  -- Lock hierarchy step 4: Validate & lock coupon + customer active redemptions
  IF v_coupon_id IS NOT NULL THEN
    SELECT *
      INTO v_coupon
      FROM public.coupons c
     WHERE c.id = v_coupon_id
     FOR UPDATE;

    IF NOT FOUND OR v_coupon.active = false THEN
      RAISE EXCEPTION 'coupon_limit_exceeded';
    END IF;

    IF (v_coupon.starts_at IS NOT NULL AND v_coupon.starts_at > v_now)
       OR (v_coupon.expires_at IS NOT NULL AND v_coupon.expires_at < v_now) THEN
      RAISE EXCEPTION 'coupon_limit_exceeded';
    END IF;

    IF v_coupon.max_global_uses IS NOT NULL AND v_coupon.current_global_uses >= v_coupon.max_global_uses THEN
      RAISE EXCEPTION 'coupon_limit_exceeded';
    END IF;

    PERFORM 1
      FROM public.coupon_redemptions cr
     WHERE cr.coupon_id = v_coupon_id
       AND cr.customer_id = v_customer_id
       AND cr.status IN ('reserved', 'committed')
     FOR UPDATE;

    SELECT pg_catalog.count(*)
      INTO v_active_cust
      FROM public.coupon_redemptions cr
     WHERE cr.coupon_id = v_coupon_id
       AND cr.customer_id = v_customer_id
       AND cr.status IN ('reserved', 'committed');

    IF v_active_cust >= v_coupon.max_uses_per_customer THEN
      RAISE EXCEPTION 'coupon_limit_exceeded';
    END IF;
  END IF;

  -- Phase B: Atomic mutations
  v_initial_res_status := CASE WHEN v_payment_method = 'cod' THEN 'committed' ELSE 'reserved' END;

  INSERT INTO public.orders (
    id,
    order_number,
    gateway_order_ref,
    customer_id,
    order_status,
    payment_status,
    payment_method,
    estimated_delivery_text,
    expires_at,
    reservation_status,
    coupon_id
  )
  VALUES (
    pg_catalog.gen_random_uuid(),
    p_payload->>'orderNumber',
    p_payload->>'gatewayOrderRef',
    v_customer_id,
    p_payload->>'orderStatus',
    p_payload->>'paymentStatus',
    v_payment_method,
    p_payload->>'estimatedDeliveryText',
    v_expires_at,
    v_initial_res_status,
    v_coupon_id
  )
  RETURNING id INTO v_order_id;

  IF v_coupon_id IS NOT NULL THEN
    UPDATE public.coupons
       SET current_global_uses = current_global_uses + 1
     WHERE id = v_coupon_id;

    INSERT INTO public.coupon_redemptions (
      id,
      coupon_id,
      order_id,
      customer_id,
      status
    )
    VALUES (
      pg_catalog.gen_random_uuid(),
      v_coupon_id,
      v_order_id,
      v_customer_id,
      v_initial_res_status
    );
  END IF;

  FOR v_item IN
    SELECT pg_catalog.btrim(e->>'productId') AS product_id,
           pg_catalog.btrim(e->>'variantId') AS variant_id,
           (e->>'quantity')::integer AS qty,
           e->'snapshot' AS snap
      FROM pg_catalog.jsonb_array_elements(v_items) AS e
     ORDER BY pg_catalog.btrim(e->>'variantId') COLLATE "C"
  LOOP
    SELECT p.cost_price_inr
      INTO v_prod.cost_price_inr
      FROM public.products p
     WHERE p.id = v_item.product_id;

    UPDATE public.product_variants
       SET stock_qty = stock_qty - v_item.qty
     WHERE id = v_item.variant_id;

    INSERT INTO public.inventory_reservations (
      id,
      order_id,
      product_id,
      variant_id,
      quantity,
      status,
      expires_at
    )
    VALUES (
      pg_catalog.gen_random_uuid(),
      v_order_id,
      v_item.product_id,
      v_item.variant_id,
      v_item.qty,
      v_initial_res_status,
      v_expires_at
    );

    INSERT INTO public.order_items (
      id,
      order_id,
      product_id,
      variant_id,
      slug,
      title,
      subtitle,
      sku,
      hsn_code,
      size,
      color_name,
      quantity,
      unit_mrp_paise,
      unit_selling_paise,
      unit_discount_paise,
      coupon_discount_allocated_paise,
      net_line_amount_paise,
      gst_rate_percent,
      taxable_amount_paise,
      cgst_paise,
      sgst_paise,
      igst_paise,
      total_tax_paise,
      line_total_with_tax_paise,
      public_id,
      tone,
      silhouette
    )
    VALUES (
      pg_catalog.gen_random_uuid(),
      v_order_id,
      v_item.product_id,
      v_item.variant_id,
      v_item.snap->>'slug',
      v_item.snap->>'title',
      v_item.snap->>'subtitle',
      v_item.snap->>'sku',
      v_item.snap->>'hsnCode',
      v_item.snap->>'size',
      v_item.snap->>'colorName',
      v_item.qty,
      (v_item.snap->>'unitMrpPaise')::bigint,
      (v_item.snap->>'unitSellingPaise')::bigint,
      (v_item.snap->>'unitDiscountPaise')::bigint,
      (v_item.snap->>'couponDiscountAllocatedPaise')::bigint,
      (v_item.snap->>'netLineAmountPaise')::bigint,
      (v_item.snap->>'gstRatePercent')::numeric(5,2),
      (v_item.snap->>'taxableAmountPaise')::bigint,
      (v_item.snap->>'cgstPaise')::bigint,
      (v_item.snap->>'sgstPaise')::bigint,
      (v_item.snap->>'igstPaise')::bigint,
      (v_item.snap->>'totalTaxPaise')::bigint,
      (v_item.snap->>'lineTotalWithTaxPaise')::bigint,
      COALESCE(v_item.snap->>'publicId', ''),
      NULLIF(v_item.snap->>'tone', ''),
      NULLIF(v_item.snap->>'silhouette', '')
    )
    RETURNING id INTO v_order_item_id;

    INSERT INTO public.order_item_cost_snapshots (
      id,
      order_id,
      order_item_id,
      product_id,
      variant_id,
      unit_cost_paise
    )
    VALUES (
      pg_catalog.gen_random_uuid(),
      v_order_id,
      v_order_item_id,
      v_item.product_id,
      v_item.variant_id,
      CASE
        WHEN v_prod.cost_price_inr IS NOT NULL
        THEN pg_catalog.round(v_prod.cost_price_inr::numeric * 100)::bigint
        ELSE NULL
      END
    );
  END LOOP;

  v_addr   := p_payload->'shippingAddress';
  v_coords := v_addr->'mapCoordinates';

  INSERT INTO public.order_address_snapshots (
    id,
    order_id,
    source_address_id,
    full_name,
    mobile_number,
    house_flat_number,
    street_area,
    landmark,
    city,
    state,
    pin_code,
    country,
    address_type,
    is_default,
    lat,
    lng,
    selected_location_label
  )
  VALUES (
    pg_catalog.gen_random_uuid(),
    v_order_id,
    NULLIF(v_addr->>'id', ''),
    v_addr->>'fullName',
    v_addr->>'mobileNumber',
    v_addr->>'houseFlatNumber',
    v_addr->>'streetArea',
    NULLIF(v_addr->>'landmark', ''),
    v_addr->>'city',
    v_addr->>'state',
    v_addr->>'pinCode',
    v_addr->>'country',
    v_addr->>'addressType',
    COALESCE((v_addr->>'isDefault')::boolean, false),
    CASE
      WHEN v_coords IS NOT NULL AND pg_catalog.jsonb_typeof(v_coords) = 'object' AND NULLIF(v_coords->>'lat', '') IS NOT NULL
      THEN (v_coords->>'lat')::double precision
      ELSE NULL
    END,
    CASE
      WHEN v_coords IS NOT NULL AND pg_catalog.jsonb_typeof(v_coords) = 'object' AND NULLIF(v_coords->>'lng', '') IS NOT NULL
      THEN (v_coords->>'lng')::double precision
      ELSE NULL
    END,
    NULLIF(v_addr->>'selectedLocationLabel', '')
  );

  v_bill := p_payload->'billing';

  INSERT INTO public.gst_tax_breakdowns (
    id,
    order_id,
    currency,
    product_subtotal_paise,
    product_discount_paise,
    coupon_code,
    coupon_discount_paise,
    delivery_fee_paise,
    packaging_fee_paise,
    other_fee_paise,
    taxable_amount_paise,
    cgst_paise,
    sgst_paise,
    igst_paise,
    rounding_adjustment_inr,
    tax_inclusive,
    tax_mode,
    seller_state,
    seller_gstin,
    supply_state,
    final_payable_paise,
    final_payable_inr
  )
  VALUES (
    pg_catalog.gen_random_uuid(),
    v_order_id,
    COALESCE(NULLIF(v_bill->>'currency', ''), 'INR'),
    (v_bill->>'productSubtotalPaise')::bigint,
    (v_bill->>'productDiscountPaise')::bigint,
    NULLIF(v_bill->>'couponCode', ''),
    (v_bill->>'couponDiscountPaise')::bigint,
    (v_bill->>'deliveryFeePaise')::bigint,
    (v_bill->>'packagingFeePaise')::bigint,
    (v_bill->>'otherFeePaise')::bigint,
    (v_bill->>'taxableAmountPaise')::bigint,
    (v_bill->>'cgstPaise')::bigint,
    (v_bill->>'sgstPaise')::bigint,
    (v_bill->>'igstPaise')::bigint,
    COALESCE((v_bill->>'roundingAdjustmentInr')::integer, 0),
    (v_bill->>'taxInclusive')::boolean,
    v_bill->>'taxMode',
    v_bill->>'sellerState',
    v_bill->>'sellerGstin',
    v_bill->>'supplyState',
    (v_bill->>'finalPayablePaise')::bigint,
    (v_bill->>'finalPayableInr')::integer
  );

  IF p_payload->'initialTimeline' IS NOT NULL
     AND pg_catalog.jsonb_typeof(p_payload->'initialTimeline') = 'array' THEN
    FOR v_timeline_elem IN
      SELECT elem FROM pg_catalog.jsonb_array_elements(p_payload->'initialTimeline') AS elem
    LOOP
      PERFORM public._upsert_order_tracking_event(v_order_id, v_timeline_elem);
    END LOOP;
  END IF;

  RETURN public._build_order_record_jsonb(v_order_id);
END;
$$;

-- ------------------------------------------------------------------------------
-- 3. RPCs 2-5: Order Reads (Approved Option A: p_customer_id uuid -> ::text)
-- ------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.get_customer_order_detail(
  p_order_ref text,
  p_customer_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_ref      text := pg_catalog.btrim(COALESCE(p_order_ref, ''));
  v_order_id uuid;
BEGIN
  IF v_ref = '' OR p_customer_id IS NULL THEN
    RETURN NULL;
  END IF;

  SELECT o.id
    INTO v_order_id
    FROM public.orders o
   WHERE o.customer_id = p_customer_id::text
     AND (
       o.order_number = v_ref
       OR (
         v_ref ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
         AND o.id = v_ref::uuid
       )
     )
   LIMIT 1;

  IF v_order_id IS NULL THEN
    RETURN NULL;
  END IF;

  RETURN public._build_order_record_jsonb(v_order_id);
END;
$$;

CREATE OR REPLACE FUNCTION public.get_order_detail_internal(p_order_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
BEGIN
  IF p_order_id IS NULL THEN
    RETURN NULL;
  END IF;

  RETURN public._build_order_record_jsonb(p_order_id);
END;
$$;

CREATE OR REPLACE FUNCTION public.get_order_by_gateway_ref(p_gateway_order_ref text)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_ref      text := pg_catalog.btrim(COALESCE(p_gateway_order_ref, ''));
  v_order_id uuid;
BEGIN
  IF v_ref = '' THEN
    RETURN NULL;
  END IF;

  SELECT o.id
    INTO v_order_id
    FROM public.orders o
   WHERE o.gateway_order_ref = v_ref
   LIMIT 1;

  IF v_order_id IS NULL THEN
    RETURN NULL;
  END IF;

  RETURN public._build_order_record_jsonb(v_order_id);
END;
$$;

CREATE OR REPLACE FUNCTION public.list_customer_orders(p_customer_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_orders jsonb;
BEGIN
  IF p_customer_id IS NULL THEN
    RETURN '[]'::jsonb;
  END IF;

  SELECT COALESCE(
    pg_catalog.jsonb_agg(public._build_order_record_jsonb(o.id) ORDER BY o.created_at DESC, o.id DESC),
    '[]'::jsonb
  )
    INTO v_orders
    FROM public.orders o
   WHERE o.customer_id = p_customer_id::text;

  RETURN v_orders;
END;
$$;

-- ------------------------------------------------------------------------------
-- 4. RPC 6: update_order_state_and_reservation
-- ------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.update_order_state_and_reservation(
  p_order_id uuid,
  p_next_order_status text,
  p_next_payment_status text,
  p_next_reservation_status text,
  p_release_reserved_stock boolean,
  p_invoice_number text,
  p_invoice_issued_at timestamptz,
  p_tracking_event jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_order           public.orders%ROWTYPE;
  v_inv_number      text := NULLIF(pg_catalog.btrim(p_invoice_number), '');
  v_effective_res   text;
BEGIN
  SELECT *
    INTO v_order
    FROM public.orders o
   WHERE o.id = p_order_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'order_not_found';
  END IF;

  IF COALESCE(p_release_reserved_stock, false) AND v_order.reservation_status <> 'released' THEN
    PERFORM public._release_order_reservations(
      p_order_id,
      v_order.coupon_id,
      (v_order.payment_status <> 'refunded')
    );
    v_effective_res := COALESCE(NULLIF(pg_catalog.btrim(p_next_reservation_status), ''), 'released');
  ELSE
    v_effective_res := COALESCE(NULLIF(pg_catalog.btrim(p_next_reservation_status), ''), v_order.reservation_status);
  END IF;

  UPDATE public.orders
     SET order_status = p_next_order_status,
         payment_status = p_next_payment_status,
         reservation_status = v_effective_res,
         invoice_number = CASE
           WHEN v_inv_number IS NOT NULL THEN COALESCE(invoice_number, v_inv_number)
           ELSE invoice_number
         END,
         invoice_issued_at = CASE
           WHEN v_inv_number IS NOT NULL THEN COALESCE(invoice_issued_at, COALESCE(p_invoice_issued_at, pg_catalog.clock_timestamp()))
           ELSE invoice_issued_at
         END,
         invoice_available = CASE
           WHEN v_inv_number IS NOT NULL THEN true
           ELSE invoice_available
         END
   WHERE id = p_order_id;

  IF p_tracking_event IS NOT NULL THEN
    PERFORM public._upsert_order_tracking_event(p_order_id, p_tracking_event);
  END IF;

  RETURN public._build_order_record_jsonb(p_order_id);
END;
$$;

-- ------------------------------------------------------------------------------
-- 5. RPC 7: reconcile_cashfree_payment_atomic
-- ------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.reconcile_cashfree_payment_atomic(
  p_order_id uuid,
  p_gateway_order_ref text,
  p_verified_state text,
  p_cf_order_id text,
  p_cf_payment_id text,
  p_amount_paise bigint,
  p_currency text,
  p_invoice_number text,
  p_reconciled_at timestamptz,
  p_failure_reason text,
  p_from_webhook boolean,
  p_tracking_event jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_order              public.orders%ROWTYPE;
  v_tx                 public.payment_transactions%ROWTYPE;
  v_bill_payable       bigint;
  v_cf_order_id        text := NULLIF(pg_catalog.btrim(p_cf_order_id), '');
  v_cf_payment_id      text := NULLIF(pg_catalog.btrim(p_cf_payment_id), '');
  v_invoice_number     text := NULLIF(pg_catalog.btrim(p_invoice_number), '');
  v_reconciled_at      timestamptz := COALESCE(p_reconciled_at, pg_catalog.now());
  v_from_webhook       boolean := COALESCE(p_from_webhook, false);
  v_already_seen_cf_id boolean;
  v_paid_diff_cf_id    boolean;
  v_reserve_result     text;
  v_final_invoice      text;
  v_outbox_id          uuid;
  v_outbox_queued      boolean := false;
  v_refund_reason      text;
BEGIN
  -- Lock hierarchy step 1: lock target order FOR UPDATE
  SELECT *
    INTO v_order
    FROM public.orders o
   WHERE o.id = p_order_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'order_not_found';
  END IF;

  SELECT g.final_payable_paise
    INTO v_bill_payable
    FROM public.gst_tax_breakdowns g
   WHERE g.order_id = p_order_id;

  -- Outcome 5 (strict guard): Non-online orders, mismatched refs/currency/amounts
  IF v_order.payment_method <> 'cashfree_online'
     OR v_order.gateway_order_ref <> p_gateway_order_ref
     OR pg_catalog.upper(COALESCE(p_currency, '')) <> 'INR'
     OR (v_bill_payable IS NOT NULL AND p_amount_paise IS DISTINCT FROM v_bill_payable) THEN
    RAISE EXCEPTION 'invalid_reconciliation_state';
  END IF;

  IF p_verified_state NOT IN ('PAID', 'PENDING', 'FAILED', 'USER_DROPPED', 'NOT_ATTEMPTED') THEN
    RAISE EXCEPTION 'invalid_reconciliation_state';
  END IF;

  -- Lock latest payment transaction row for this order if present
  SELECT *
    INTO v_tx
    FROM public.payment_transactions pt
   WHERE pt.order_id = p_order_id
   ORDER BY pt.created_at DESC, pt.id DESC
   LIMIT 1
   FOR UPDATE;

  -- State 1: Pending / Not attempted -> no-op
  IF p_verified_state IN ('PENDING', 'NOT_ATTEMPTED') THEN
    RETURN pg_catalog.jsonb_build_object(
      'outcome', 'pending_no_op',
      'order', public._build_order_record_jsonb(p_order_id),
      'paymentTransaction', CASE WHEN v_tx.id IS NOT NULL THEN pg_catalog.to_jsonb(v_tx) ELSE NULL END,
      'outboxEventQueued', false
    );
  END IF;

  -- State 2: Failed or user dropped
  IF p_verified_state IN ('FAILED', 'USER_DROPPED') THEN
    IF v_order.payment_status IN ('paid', 'refunded')
       OR v_order.order_status IN (
         'confirmed', 'processing', 'packed', 'shipped', 'out_for_delivery', 'delivered', 'returned', 'refunded'
       ) THEN
      RETURN pg_catalog.jsonb_build_object(
        'outcome', 'already_reconciled',
        'order', public._build_order_record_jsonb(p_order_id),
        'paymentTransaction', CASE WHEN v_tx.id IS NOT NULL THEN pg_catalog.to_jsonb(v_tx) ELSE NULL END,
        'outboxEventQueued', false
      );
    END IF;

    IF v_order.reservation_status = 'reserved' THEN
      PERFORM public._release_order_reservations(p_order_id, v_order.coupon_id, true);
    END IF;

    UPDATE public.orders
       SET order_status = CASE WHEN order_status = 'payment_pending' THEN 'failed' ELSE order_status END,
           payment_status = 'failed',
           reservation_status = 'released'
     WHERE id = p_order_id;

    IF p_tracking_event IS NOT NULL THEN
      PERFORM public._upsert_order_tracking_event(p_order_id, p_tracking_event);
    END IF;

    IF v_tx.id IS NOT NULL THEN
      UPDATE public.payment_transactions
         SET cf_payment_id = COALESCE(v_cf_payment_id, cf_payment_id),
             status = 'failed',
             failure_reason = COALESCE(NULLIF(p_failure_reason, ''), 'Payment failed or dropped by customer.'),
             signature_verified = signature_verified OR v_from_webhook
       WHERE id = v_tx.id
       RETURNING * INTO v_tx;
    END IF;

    RETURN pg_catalog.jsonb_build_object(
      'outcome', 'failed',
      'order', public._build_order_record_jsonb(p_order_id),
      'paymentTransaction', CASE WHEN v_tx.id IS NOT NULL THEN pg_catalog.to_jsonb(v_tx) ELSE NULL END,
      'outboxEventQueued', false
    );
  END IF;

  -- State 3: p_verified_state = 'PAID'
  -- Outcome 1: Already Paid
  IF v_order.payment_status = 'paid' THEN
    v_already_seen_cf_id := (v_cf_payment_id IS NULL) OR EXISTS (
      SELECT 1
        FROM public.payment_transactions pt
       WHERE pt.order_id = p_order_id
         AND pt.status = 'paid'
         AND pt.cf_payment_id = v_cf_payment_id
    );

    v_paid_diff_cf_id := EXISTS (
      SELECT 1
        FROM public.payment_transactions pt
       WHERE pt.order_id = p_order_id
         AND pt.status = 'paid'
         AND pt.cf_payment_id IS NOT NULL
         AND pt.cf_payment_id IS DISTINCT FROM v_cf_payment_id
    );

    IF NOT v_already_seen_cf_id AND v_cf_payment_id IS NOT NULL AND v_paid_diff_cf_id THEN
      INSERT INTO public.payment_transactions (
        id,
        order_id,
        customer_id,
        gateway_order_ref,
        provider,
        cf_order_id,
        cf_payment_id,
        amount_paise,
        currency,
        status,
        signature_verified
      )
      VALUES (
        pg_catalog.gen_random_uuid(),
        p_order_id,
        v_order.customer_id,
        v_order.gateway_order_ref,
        'cashfree',
        v_cf_order_id,
        v_cf_payment_id,
        p_amount_paise,
        'INR',
        'paid',
        v_from_webhook
      )
      RETURNING * INTO v_tx;

      INSERT INTO public.outbox_events (
        id,
        aggregate_type,
        aggregate_id,
        event_type,
        dedup_key,
        payload
      )
      VALUES (
        pg_catalog.gen_random_uuid(),
        'payment',
        p_order_id::text,
        'duplicate_payment_refund_required',
        'duplicate_payment_refund_required:' || v_cf_payment_id,
        pg_catalog.jsonb_build_object(
          'orderId', p_order_id::text,
          'orderNumber', v_order.order_number,
          'customerId', v_order.customer_id,
          'gatewayOrderRef', v_order.gateway_order_ref,
          'cfPaymentId', v_cf_payment_id,
          'amountPaise', p_amount_paise,
          'reason', 'Duplicate Cashfree payment captured for an already-paid order.'
        )
      )
      ON CONFLICT (dedup_key) DO NOTHING
      RETURNING id INTO v_outbox_id;

      v_outbox_queued := (v_outbox_id IS NOT NULL);

      RETURN pg_catalog.jsonb_build_object(
        'outcome', 'refund_required',
        'order', public._build_order_record_jsonb(p_order_id),
        'paymentTransaction', CASE WHEN v_tx.id IS NOT NULL THEN pg_catalog.to_jsonb(v_tx) ELSE NULL END,
        'outboxEventQueued', v_outbox_queued
      );
    END IF;

    IF v_tx.id IS NOT NULL AND (v_tx.status <> 'paid' OR (v_cf_payment_id IS NOT NULL AND v_tx.cf_payment_id IS NULL)) THEN
      UPDATE public.payment_transactions
         SET cf_order_id = COALESCE(v_cf_order_id, cf_order_id),
             cf_payment_id = COALESCE(v_cf_payment_id, cf_payment_id),
             status = 'paid',
             signature_verified = signature_verified OR v_from_webhook
       WHERE id = v_tx.id
       RETURNING * INTO v_tx;
    END IF;

    RETURN pg_catalog.jsonb_build_object(
      'outcome', 'already_reconciled',
      'order', public._build_order_record_jsonb(p_order_id),
      'paymentTransaction', CASE WHEN v_tx.id IS NOT NULL THEN pg_catalog.to_jsonb(v_tx) ELSE NULL END,
      'outboxEventQueued', false
    );
  END IF;

  -- Outcome 4: Late Cashfree success after explicit cancellation (never resurrect cancelled order)
  IF v_order.order_status = 'cancelled' AND v_order.payment_status IN ('pending', 'failed') THEN
    UPDATE public.orders
       SET payment_status = 'paid',
           reservation_status = 'released',
           invoice_available = false,
           invoice_number = NULL,
           invoice_issued_at = NULL
     WHERE id = p_order_id;

    PERFORM public._upsert_order_tracking_event(
      p_order_id,
      pg_catalog.jsonb_build_object(
        'key', 'payment_confirmed',
        'label', 'Late Payment Captured (Refund Required)',
        'status', 'completed',
        'timestamp', public._format_iso_utc(v_reconciled_at),
        'description', 'Cashfree payment succeeded after explicit order cancellation; refund queued for Phase 5.',
        'locationOrHub', 'Cashfree PG'
      )
    );

    IF v_tx.id IS NOT NULL THEN
      UPDATE public.payment_transactions
         SET cf_order_id = COALESCE(v_cf_order_id, cf_order_id),
             cf_payment_id = COALESCE(v_cf_payment_id, cf_payment_id),
             status = 'paid',
             failure_reason = NULL,
             signature_verified = signature_verified OR v_from_webhook
       WHERE id = v_tx.id
       RETURNING * INTO v_tx;
    END IF;

    INSERT INTO public.outbox_events (
      id,
      aggregate_type,
      aggregate_id,
      event_type,
      dedup_key,
      payload
    )
    VALUES (
      pg_catalog.gen_random_uuid(),
      'order',
      p_order_id::text,
      'order_refund_required',
      'order_refund_required:' || p_order_id::text,
      pg_catalog.jsonb_build_object(
        'orderId', p_order_id::text,
        'orderNumber', v_order.order_number,
        'customerId', v_order.customer_id,
        'gatewayOrderRef', v_order.gateway_order_ref,
        'cfPaymentId', v_cf_payment_id,
        'amountPaise', p_amount_paise,
        'reason', 'Payment captured after explicit order cancellation.'
      )
    )
    ON CONFLICT (dedup_key) DO NOTHING
    RETURNING id INTO v_outbox_id;

    v_outbox_queued := (v_outbox_id IS NOT NULL);

    RETURN pg_catalog.jsonb_build_object(
      'outcome', 'refund_required',
      'order', public._build_order_record_jsonb(p_order_id),
      'paymentTransaction', CASE WHEN v_tx.id IS NOT NULL THEN pg_catalog.to_jsonb(v_tx) ELSE NULL END,
      'outboxEventQueued', v_outbox_queued
    );
  END IF;

  -- Outcome 2: Active online reservation
  IF v_order.order_status = 'payment_pending'
     AND v_order.payment_status = 'pending'
     AND v_order.reservation_status = 'reserved' THEN
    IF v_order.coupon_id IS NOT NULL THEN
      PERFORM 1 FROM public.coupons c WHERE c.id = v_order.coupon_id FOR UPDATE;
      UPDATE public.coupon_redemptions
         SET status = 'committed'
       WHERE order_id = p_order_id
         AND status = 'reserved';
    END IF;

    UPDATE public.inventory_reservations
       SET status = 'committed'
     WHERE order_id = p_order_id
       AND status = 'reserved';

    v_final_invoice := COALESCE(v_order.invoice_number, v_invoice_number);

    UPDATE public.orders
       SET order_status = 'confirmed',
           payment_status = 'paid',
           reservation_status = 'committed',
           invoice_number = v_final_invoice,
           invoice_issued_at = COALESCE(invoice_issued_at, v_reconciled_at),
           invoice_available = (v_final_invoice IS NOT NULL)
     WHERE id = p_order_id;

    IF p_tracking_event IS NOT NULL THEN
      PERFORM public._upsert_order_tracking_event(p_order_id, p_tracking_event);
    END IF;

    IF v_tx.id IS NOT NULL THEN
      UPDATE public.payment_transactions
         SET cf_order_id = COALESCE(v_cf_order_id, cf_order_id),
             cf_payment_id = COALESCE(v_cf_payment_id, cf_payment_id),
             status = 'paid',
             failure_reason = NULL,
             signature_verified = signature_verified OR v_from_webhook
       WHERE id = v_tx.id
       RETURNING * INTO v_tx;
    END IF;

    INSERT INTO public.outbox_events (
      id,
      aggregate_type,
      aggregate_id,
      event_type,
      dedup_key,
      payload
    )
    VALUES (
      pg_catalog.gen_random_uuid(),
      'order',
      p_order_id::text,
      'order_confirmed',
      'order_confirmed:' || p_order_id::text,
      pg_catalog.jsonb_build_object(
        'orderId', p_order_id::text,
        'orderNumber', v_order.order_number,
        'customerId', v_order.customer_id,
        'invoiceNumber', v_final_invoice,
        'amountPaise', COALESCE(v_bill_payable, p_amount_paise)
      )
    )
    ON CONFLICT (dedup_key) DO NOTHING
    RETURNING id INTO v_outbox_id;

    v_outbox_queued := (v_outbox_id IS NOT NULL);

    RETURN pg_catalog.jsonb_build_object(
      'outcome', 'confirmed',
      'order', public._build_order_record_jsonb(p_order_id),
      'paymentTransaction', CASE WHEN v_tx.id IS NOT NULL THEN pg_catalog.to_jsonb(v_tx) ELSE NULL END,
      'outboxEventQueued', v_outbox_queued
    );
  END IF;

  -- Outcome 3: Late payment after expiry or prior failure (reservation_status = 'released')
  IF v_order.order_status IN ('payment_pending', 'failed')
     AND v_order.payment_status IN ('pending', 'failed')
     AND v_order.reservation_status = 'released' THEN
    v_reserve_result := public._try_re_reserve_order(
      p_order_id,
      v_order.customer_id,
      v_order.coupon_id,
      'committed',
      v_reconciled_at,
      false
    );

    IF v_reserve_result = 'ok' THEN
      v_final_invoice := COALESCE(v_order.invoice_number, v_invoice_number);

      UPDATE public.orders
         SET order_status = 'confirmed',
             payment_status = 'paid',
             reservation_status = 'committed',
             invoice_number = v_final_invoice,
             invoice_issued_at = COALESCE(invoice_issued_at, v_reconciled_at),
             invoice_available = (v_final_invoice IS NOT NULL)
       WHERE id = p_order_id;

      IF p_tracking_event IS NOT NULL THEN
        PERFORM public._upsert_order_tracking_event(p_order_id, p_tracking_event);
      END IF;

      IF v_tx.id IS NOT NULL THEN
        UPDATE public.payment_transactions
           SET cf_order_id = COALESCE(v_cf_order_id, cf_order_id),
               cf_payment_id = COALESCE(v_cf_payment_id, cf_payment_id),
               status = 'paid',
               failure_reason = NULL,
               signature_verified = signature_verified OR v_from_webhook
         WHERE id = v_tx.id
         RETURNING * INTO v_tx;
      END IF;

      INSERT INTO public.outbox_events (
        id,
        aggregate_type,
        aggregate_id,
        event_type,
        dedup_key,
        payload
      )
      VALUES (
        pg_catalog.gen_random_uuid(),
        'order',
        p_order_id::text,
        'order_confirmed',
        'order_confirmed:' || p_order_id::text,
        pg_catalog.jsonb_build_object(
          'orderId', p_order_id::text,
          'orderNumber', v_order.order_number,
          'customerId', v_order.customer_id,
          'invoiceNumber', v_final_invoice,
          'amountPaise', COALESCE(v_bill_payable, p_amount_paise)
        )
      )
      ON CONFLICT (dedup_key) DO NOTHING
      RETURNING id INTO v_outbox_id;

      v_outbox_queued := (v_outbox_id IS NOT NULL);

      RETURN pg_catalog.jsonb_build_object(
        'outcome', 'confirmed',
        'order', public._build_order_record_jsonb(p_order_id),
        'paymentTransaction', CASE WHEN v_tx.id IS NOT NULL THEN pg_catalog.to_jsonb(v_tx) ELSE NULL END,
        'outboxEventQueued', v_outbox_queued
      );
    ELSE
      -- Outcome 3b: Stock or coupon unavailable -> preserve paid state + enqueue refund
      UPDATE public.orders
         SET order_status = 'cancelled',
             payment_status = 'paid',
             reservation_status = 'released',
             invoice_available = false,
             invoice_number = NULL,
             invoice_issued_at = NULL
       WHERE id = p_order_id;

      v_refund_reason := CASE
        WHEN v_reserve_result = 'coupon_limit_exceeded'
        THEN 'coupon_limit_exceeded_on_delayed_payment'
        ELSE 'insufficient_stock_on_delayed_payment'
      END;

      PERFORM public._upsert_order_tracking_event(
        p_order_id,
        pg_catalog.jsonb_build_object(
          'key', 'payment_confirmed',
          'label', 'Late Payment Captured (Refund Required)',
          'status', 'completed',
          'timestamp', public._format_iso_utc(v_reconciled_at),
          'description', CASE
            WHEN v_reserve_result = 'coupon_limit_exceeded'
            THEN 'Delayed Cashfree payment captured after coupon capacity exhaustion; refund queued for Phase 5.'
            ELSE 'Delayed Cashfree payment captured after stock depletion; refund queued for Phase 5.'
          END,
          'locationOrHub', 'Cashfree PG'
        )
      );

      IF v_tx.id IS NOT NULL THEN
        UPDATE public.payment_transactions
           SET cf_order_id = COALESCE(v_cf_order_id, cf_order_id),
               cf_payment_id = COALESCE(v_cf_payment_id, cf_payment_id),
               status = 'paid',
               failure_reason = NULL,
               signature_verified = signature_verified OR v_from_webhook
         WHERE id = v_tx.id
         RETURNING * INTO v_tx;
      END IF;

      INSERT INTO public.outbox_events (
        id,
        aggregate_type,
        aggregate_id,
        event_type,
        dedup_key,
        payload
      )
      VALUES (
        pg_catalog.gen_random_uuid(),
        'order',
        p_order_id::text,
        'order_refund_required',
        'order_refund_required:' || p_order_id::text,
        pg_catalog.jsonb_build_object(
          'orderId', p_order_id::text,
          'orderNumber', v_order.order_number,
          'customerId', v_order.customer_id,
          'gatewayOrderRef', v_order.gateway_order_ref,
          'cfPaymentId', v_cf_payment_id,
          'amountPaise', p_amount_paise,
          'reason', v_refund_reason
        )
      )
      ON CONFLICT (dedup_key) DO NOTHING
      RETURNING id INTO v_outbox_id;

      v_outbox_queued := (v_outbox_id IS NOT NULL);

      RETURN pg_catalog.jsonb_build_object(
        'outcome', 'refund_required',
        'order', public._build_order_record_jsonb(p_order_id),
        'paymentTransaction', CASE WHEN v_tx.id IS NOT NULL THEN pg_catalog.to_jsonb(v_tx) ELSE NULL END,
        'outboxEventQueued', v_outbox_queued
      );
    END IF;
  END IF;

  -- Fallback: any non-reconcilable order/payment combination
  RAISE EXCEPTION 'invalid_reconciliation_state';
END;
$$;

-- ------------------------------------------------------------------------------
-- 6. RPC 8: re_reserve_order_for_retry
-- ------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.re_reserve_order_for_retry(p_order_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_order          public.orders%ROWTYPE;
  v_reserve_result text;
BEGIN
  SELECT *
    INTO v_order
    FROM public.orders o
   WHERE o.id = p_order_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'order_not_found';
  END IF;

  IF v_order.payment_method <> 'cashfree_online' OR v_order.payment_status = 'paid' THEN
    RAISE EXCEPTION 'invalid_reconciliation_state';
  END IF;

  IF v_order.order_status = 'payment_pending' AND v_order.reservation_status = 'reserved' THEN
    RETURN pg_catalog.jsonb_build_object(
      'reserved', true,
      'order', public._build_order_record_jsonb(p_order_id)
    );
  END IF;

  v_reserve_result := public._try_re_reserve_order(
    p_order_id,
    v_order.customer_id,
    v_order.coupon_id,
    'reserved',
    pg_catalog.now(),
    true
  );

  IF v_reserve_result <> 'ok' THEN
    RETURN pg_catalog.jsonb_build_object(
      'reserved', false,
      'order', public._build_order_record_jsonb(p_order_id)
    );
  END IF;

  UPDATE public.orders
     SET order_status = 'payment_pending',
         payment_status = 'pending',
         reservation_status = 'reserved'
   WHERE id = p_order_id;

  RETURN pg_catalog.jsonb_build_object(
    'reserved', true,
    'order', public._build_order_record_jsonb(p_order_id)
  );
END;
$$;

-- ------------------------------------------------------------------------------
-- 7. RPCs 9-11: Online Pending Expiry & COD Reservation Release
-- ------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.list_expired_pending_orders(p_now timestamptz)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_now    timestamptz := COALESCE(p_now, pg_catalog.now());
  v_orders jsonb;
BEGIN
  SELECT COALESCE(
    pg_catalog.jsonb_agg(public._build_order_record_jsonb(o.id) ORDER BY o.expires_at ASC, o.id ASC),
    '[]'::jsonb
  )
    INTO v_orders
    FROM public.orders o
   WHERE o.payment_method = 'cashfree_online'
     AND o.order_status = 'payment_pending'
     AND o.payment_status = 'pending'
     AND o.expires_at <= v_now;

  RETURN v_orders;
END;
$$;

CREATE OR REPLACE FUNCTION public.expire_online_pending_order_atomic(
  p_order_id uuid,
  p_now timestamptz,
  p_tracking_event jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_order public.orders%ROWTYPE;
  v_now   timestamptz := COALESCE(p_now, pg_catalog.now());
BEGIN
  SELECT *
    INTO v_order
    FROM public.orders o
   WHERE o.id = p_order_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RETURN pg_catalog.jsonb_build_object('expired', false, 'order', NULL);
  END IF;

  -- Strictly ignore COD orders and non-expired / non-pending online orders
  IF v_order.payment_method <> 'cashfree_online'
     OR v_order.order_status <> 'payment_pending'
     OR v_order.payment_status <> 'pending'
     OR v_order.expires_at > v_now THEN
    RETURN pg_catalog.jsonb_build_object(
      'expired', false,
      'order', public._build_order_record_jsonb(p_order_id)
    );
  END IF;

  IF v_order.reservation_status = 'reserved' THEN
    PERFORM public._release_order_reservations(p_order_id, v_order.coupon_id, true);
  END IF;

  UPDATE public.orders
     SET order_status = 'failed',
         payment_status = 'failed',
         reservation_status = 'released'
   WHERE id = p_order_id;

  IF p_tracking_event IS NOT NULL THEN
    PERFORM public._upsert_order_tracking_event(p_order_id, p_tracking_event);
  END IF;

  RETURN pg_catalog.jsonb_build_object(
    'expired', true,
    'order', public._build_order_record_jsonb(p_order_id)
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.release_cod_order_reservations_atomic(
  p_order_id uuid,
  p_release_reason text,
  p_next_order_status text,
  p_tracking_event jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_order public.orders%ROWTYPE;
BEGIN
  SELECT *
    INTO v_order
    FROM public.orders o
   WHERE o.id = p_order_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'order_not_found';
  END IF;

  -- Eligible ONLY for unpaid COD orders whose reservations are not yet released;
  -- paid/refunded COD orders return released=false and preserve committed coupons forever.
  IF v_order.payment_method <> 'cod'
     OR v_order.payment_status <> 'pending'
     OR v_order.reservation_status = 'released' THEN
    RETURN pg_catalog.jsonb_build_object(
      'released', false,
      'order', public._build_order_record_jsonb(p_order_id)
    );
  END IF;

  IF p_next_order_status NOT IN ('cancelled', 'returned') THEN
    RAISE EXCEPTION 'invalid_reconciliation_state';
  END IF;

  PERFORM public._release_order_reservations(p_order_id, v_order.coupon_id, true);

  UPDATE public.orders
     SET order_status = p_next_order_status,
         reservation_status = 'released'
   WHERE id = p_order_id;

  IF p_tracking_event IS NOT NULL THEN
    PERFORM public._upsert_order_tracking_event(p_order_id, p_tracking_event);
  END IF;

  RETURN pg_catalog.jsonb_build_object(
    'released', true,
    'order', public._build_order_record_jsonb(p_order_id)
  );
END;
$$;

-- ------------------------------------------------------------------------------
-- 8. RPCs 12-14: Transactional Outbox Claim, Completion & Lease-Fenced Retry
-- ------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.claim_outbox_events_atomic(
  p_limit integer,
  p_lease_seconds integer,
  p_now timestamptz
)
RETURNS SETOF public.outbox_events
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_limit         integer := GREATEST(1, COALESCE(p_limit, 20));
  v_lease_seconds integer := GREATEST(1, COALESCE(p_lease_seconds, 60));
  v_now           timestamptz := COALESCE(p_now, pg_catalog.now());
  v_locked_until  timestamptz := v_now + pg_catalog.make_interval(secs => v_lease_seconds);
BEGIN
  RETURN QUERY
  WITH candidate AS (
    SELECT oe.id
      FROM public.outbox_events oe
     WHERE (oe.status = 'pending' AND oe.available_at <= v_now)
        OR (oe.status = 'processing' AND oe.locked_until IS NOT NULL AND oe.locked_until <= v_now)
     ORDER BY oe.created_at ASC, oe.id ASC
     LIMIT v_limit
     FOR UPDATE SKIP LOCKED
  ),
  updated AS (
    UPDATE public.outbox_events oe
       SET status = 'processing',
           attempts = oe.attempts + 1,
           lease_token = pg_catalog.gen_random_uuid(),
           locked_until = v_locked_until
      FROM candidate c
     WHERE oe.id = c.id
    RETURNING oe.*
  )
  SELECT *
    FROM updated
   ORDER BY created_at ASC, id ASC;
END;
$$;

CREATE OR REPLACE FUNCTION public.complete_outbox_event(
  p_event_id uuid,
  p_lease_token uuid,
  p_now timestamptz
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_now timestamptz := COALESCE(p_now, pg_catalog.now());
BEGIN
  IF p_event_id IS NULL OR p_lease_token IS NULL THEN
    RETURN false;
  END IF;

  UPDATE public.outbox_events oe
     SET status = 'processed',
         processed_at = v_now,
         lease_token = NULL,
         locked_until = NULL
   WHERE oe.id = p_event_id
     AND oe.status = 'processing'
     AND oe.lease_token = p_lease_token;

  RETURN FOUND;
END;
$$;

CREATE OR REPLACE FUNCTION public.fail_outbox_event(
  p_event_id uuid,
  p_lease_token uuid,
  p_error text,
  p_next_available_at timestamptz,
  p_now timestamptz
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_row         public.outbox_events%ROWTYPE;
  v_now         timestamptz := COALESCE(p_now, pg_catalog.now());
  v_next_status text;
BEGIN
  SELECT *
    INTO v_row
    FROM public.outbox_events oe
   WHERE oe.id = p_event_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RETURN pg_catalog.jsonb_build_object('status', 'pending', 'attempts', 0);
  END IF;

  -- Lease-token fence: stale worker must not overwrite a reclaimed or processed event
  IF v_row.status <> 'processing' OR v_row.lease_token IS DISTINCT FROM p_lease_token THEN
    RETURN pg_catalog.jsonb_build_object('status', v_row.status, 'attempts', v_row.attempts);
  END IF;

  v_next_status := CASE
    WHEN v_row.attempts >= v_row.max_attempts THEN 'dead_letter'
    ELSE 'pending'
  END;

  UPDATE public.outbox_events oe
     SET status = v_next_status,
         available_at = CASE
           WHEN v_next_status = 'pending' THEN COALESCE(p_next_available_at, v_now)
           ELSE oe.available_at
         END,
         lease_token = NULL,
         locked_until = NULL,
         last_error = pg_catalog.left(COALESCE(p_error, ''), 1000)
   WHERE oe.id = p_event_id
   RETURNING * INTO v_row;

  RETURN pg_catalog.jsonb_build_object('status', v_row.status, 'attempts', v_row.attempts);
END;
$$;

-- ------------------------------------------------------------------------------
-- 9. Function Ownership & Least-Privilege Execution Hardening
-- ------------------------------------------------------------------------------

DO $$
DECLARE
  v_internal_sigs text[] := ARRAY[
    'public._format_iso_utc(timestamptz)',
    'public._upsert_order_tracking_event(uuid, jsonb)',
    'public._build_order_record_jsonb(uuid)',
    'public._release_order_reservations(uuid, uuid, boolean)',
    'public._try_re_reserve_order(uuid, text, uuid, text, timestamptz, boolean)'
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
  v_r   text;
BEGIN
  -- 9a. Set SECURITY DEFINER ownership to postgres (BYPASSRLS) when role exists
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'postgres') THEN
    FOREACH v_sig IN ARRAY (v_internal_sigs || v_rpc_sigs) LOOP
      EXECUTE format('ALTER FUNCTION %s OWNER TO postgres', v_sig);
    END LOOP;
  END IF;

  -- 9b. Lock down internal helpers completely (even from service_role)
  FOREACH v_sig IN ARRAY v_internal_sigs LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', v_sig);
    FOREACH v_r IN ARRAY ARRAY['anon', 'authenticated', 'service_role'] LOOP
      IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = v_r) THEN
        EXECUTE format('REVOKE ALL ON FUNCTION %s FROM %I', v_sig, v_r);
      END IF;
    END LOOP;
  END LOOP;

  -- 9c. Lock down all 14 public RPCs exclusively to service_role
  FOREACH v_sig IN ARRAY v_rpc_sigs LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', v_sig);
    FOREACH v_r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
      IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = v_r) THEN
        EXECUTE format('REVOKE ALL ON FUNCTION %s FROM %I', v_sig, v_r);
      END IF;
    END LOOP;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
      EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', v_sig);
    END IF;
  END LOOP;
END
$$;
