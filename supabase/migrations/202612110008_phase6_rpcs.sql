-- ==============================================================================
-- VIDEYA — Phase 6 (Stage 5): Transactional Returns, Delivery OTP & Reviews RPCs
-- Migration: 202612110008_phase6_rpcs.sql
-- Branch: database (Sadar)
-- Dependencies:
--   - 202612110004_phase4_order_rpcs.sql (_format_iso_utc)
--   - 202612110005_phase5_admin_operations.sql (stock_movements)
--   - 202612110007_phase6_returns_otp_reviews.sql (13 Phase 6 tables)
-- Verified against: origin/backend @ 35886e715915e2833cf56540100704169a86d36e
--   - backend/docs/PHASE_6_DATABASE_HANDOFF.md
--   - backend/src/modules/returns/supabaseRepository.ts
--   - backend/src/modules/delivery-otp/supabaseRepository.ts
--   - backend/src/modules/reviews/supabaseRepository.ts
--
-- Hardening & Behavioral Guarantees:
--   1. All 11 RPCs are SECURITY DEFINER, owned by `postgres`, hardened with
--      `SET search_path = pg_catalog, public`, and EXECUTE granted solely to `service_role`.
--   2. Return timeline events always generate `pg_catalog.gen_random_uuid()` IDs
--      so prefixed service IDs ('ret-ev-...') never cause SQLSTATE 22P02.
--   3. `schedule_return_pickup_atomic` allows upsert retry strictly when prior pickup
--      failed (`status = 'failed'`).
--   4. `initiate_return_refund_atomic` and `reconcile_return_refund_atomic` handle
--      deterministic `refund_id` retries after prior `'failed'` rows AND direct
--      synchronous Cashfree `'SUCCESS'` on first refund insertion.
--   5. `restock_return_items_atomic` deduplicates against Stage 4's global
--      `stock_movements.idempotency_key` (`return-restock:<retId>:<itemId>`).
--   6. `verify_delivery_otp_atomic` acquires `orders -> delivery_otp_challenges`
--      locks in the exact same order as `issue_delivery_otp_atomic` (zero deadlocks).
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 1. Private Helpers (EXECUTE revoked from PUBLIC, anon, authenticated, service_role)
-- ------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public._is_valid_return_transition(
  p_from text,
  p_to text
)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
SET search_path = pg_catalog, public
AS $$
  SELECT CASE p_from
    WHEN 'Requested' THEN p_to IN ('Approved', 'Rejected', 'Cancelled')
    WHEN 'Approved' THEN p_to IN ('Pickup Scheduled', 'Received', 'Cancelled')
    WHEN 'Pickup Scheduled' THEN p_to IN ('In Transit', 'Received', 'Cancelled')
    WHEN 'In Transit' THEN p_to IN ('Received')
    WHEN 'Received' THEN p_to IN ('Inspection Pending')
    WHEN 'Inspection Pending' THEN p_to IN ('Inspection Passed', 'Inspection Failed')
    WHEN 'Inspection Passed' THEN p_to IN ('Refund Pending', 'Refunded', 'Closed')
    WHEN 'Inspection Failed' THEN p_to IN ('Closed')
    WHEN 'Refund Pending' THEN p_to IN ('Refunded', 'Inspection Passed')
    WHEN 'Refunded' THEN p_to IN ('Closed')
    ELSE false
  END;
$$;

CREATE OR REPLACE FUNCTION public._append_return_timeline_event(
  p_return_id uuid,
  p_event jsonb
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_ts         timestamptz;
  v_status     text;
  v_actor_type text;
  v_actor_id   text;
  v_actor_name text;
  v_note       text;
BEGIN
  IF p_event IS NULL OR pg_catalog.jsonb_typeof(p_event) <> 'object' THEN
    RETURN;
  END IF;

  v_ts := COALESCE(
    NULLIF(pg_catalog.btrim(p_event->>'timestampIst'), '')::timestamptz,
    pg_catalog.clock_timestamp()
  );
  v_status := NULLIF(pg_catalog.btrim(p_event->>'status'), '');
  v_actor_type := NULLIF(pg_catalog.btrim(p_event->>'actorType'), '');
  v_actor_id := NULLIF(pg_catalog.btrim(p_event->>'actorId'), '');
  v_actor_name := NULLIF(pg_catalog.btrim(p_event->>'actorName'), '');
  v_note := COALESCE(p_event->>'note', '');

  IF v_status IS NULL OR v_actor_type IS NULL OR v_actor_id IS NULL OR v_actor_name IS NULL THEN
    RAISE EXCEPTION 'invalid_timeline_event' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.return_timeline_events (
    id,
    return_id,
    timestamp_ist,
    status,
    actor_type,
    actor_id,
    actor_name,
    note
  )
  VALUES (
    pg_catalog.gen_random_uuid(),
    p_return_id,
    v_ts,
    v_status,
    v_actor_type,
    v_actor_id,
    v_actor_name,
    v_note
  );
END;
$$;

CREATE OR REPLACE FUNCTION public._build_return_record_jsonb(p_return_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_rr            public.return_requests%ROWTYPE;
  v_items_json    jsonb;
  v_timeline_json jsonb;
  v_pickup_json   jsonb;
  v_refund_json   jsonb;
BEGIN
  SELECT *
    INTO v_rr
    FROM public.return_requests rr
   WHERE rr.id = p_return_id;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  SELECT COALESCE(
    pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object(
        'id', ri.id::text,
        'return_id', ri.return_id::text,
        'order_item_id', ri.order_item_id::text,
        'product_id', ri.product_id,
        'variant_id', ri.variant_id,
        'sku', ri.sku,
        'title', ri.title,
        'size', ri.size,
        'color_name', ri.color_name,
        'category', ri.category,
        'purchased_qty', ri.purchased_qty,
        'requested_qty', ri.requested_qty,
        'approved_qty', ri.approved_qty,
        'received_qty', ri.received_qty,
        'restockable_passed_qty', ri.restockable_passed_qty,
        'defect_claim_passed_qty', ri.defect_claim_passed_qty,
        'rejected_damaged_qty', ri.rejected_damaged_qty,
        'condition_grade', ri.condition_grade,
        'line_total_with_tax_paise', ri.line_total_with_tax_paise,
        'taxable_amount_paise', ri.taxable_amount_paise,
        'cgst_paise', ri.cgst_paise,
        'sgst_paise', ri.sgst_paise,
        'igst_paise', ri.igst_paise,
        'total_tax_paise', ri.total_tax_paise,
        'requested_exchange_size', ri.requested_exchange_size
      )
      ORDER BY ri.id ASC
    ),
    '[]'::jsonb
  )
    INTO v_items_json
    FROM public.return_items ri
   WHERE ri.return_id = p_return_id;

  SELECT COALESCE(
    pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object(
        'id', ev.id::text,
        'return_id', ev.return_id::text,
        'timestamp_ist', public._format_iso_utc(ev.timestamp_ist),
        'status', ev.status,
        'actor_type', ev.actor_type,
        'actor_id', ev.actor_id,
        'actor_name', ev.actor_name,
        'note', ev.note
      )
      ORDER BY ev.timestamp_ist ASC, ev.id ASC
    ),
    '[]'::jsonb
  )
    INTO v_timeline_json
    FROM public.return_timeline_events ev
   WHERE ev.return_id = p_return_id;

  SELECT pg_catalog.jsonb_build_object(
           'id', rp.id::text,
           'return_id', rp.return_id::text,
           'provider', rp.provider,
           'provider_pickup_id', rp.provider_pickup_id,
           'awb_code', rp.awb_code,
           'tracking_url', rp.tracking_url,
           'courier_name', rp.courier_name,
           'status', rp.status,
           'scheduled_at_ist', public._format_iso_utc(rp.scheduled_at_ist),
           'updated_at_ist', public._format_iso_utc(rp.updated_at_ist)
         )
    INTO v_pickup_json
    FROM public.return_pickups rp
   WHERE rp.return_id = p_return_id
   LIMIT 1;

  SELECT pg_catalog.jsonb_build_object(
           'id', rf.id::text,
           'return_id', rf.return_id::text,
           'order_id', rf.order_id::text,
           'refund_id', rf.refund_id,
           'cf_refund_id', rf.cf_refund_id,
           'product_refund_paise', rf.product_refund_paise,
           'gst_reversal_paise', rf.gst_reversal_paise,
           'shipping_refund_paise', rf.shipping_refund_paise,
           'total_refund_paise', rf.total_refund_paise,
           'status', rf.status,
           'initiated_by_admin_id', rf.initiated_by_admin_id,
           'created_at_ist', public._format_iso_utc(rf.created_at_ist),
           'confirmed_at_ist', public._format_iso_utc(rf.confirmed_at_ist)
         )
    INTO v_refund_json
    FROM public.return_refunds rf
   WHERE rf.return_id = p_return_id
   ORDER BY CASE rf.status WHEN 'completed' THEN 1 WHEN 'pending' THEN 2 ELSE 3 END ASC,
            rf.created_at_ist DESC,
            rf.id DESC
   LIMIT 1;

  RETURN pg_catalog.jsonb_build_object(
    'id', v_rr.id::text,
    'return_number', v_rr.return_number,
    'order_id', v_rr.order_id::text,
    'order_number', v_rr.order_number,
    'customer_id', v_rr.customer_id,
    'customer_name', v_rr.customer_name,
    'request_type', v_rr.request_type,
    'reason', v_rr.reason,
    'customer_note', v_rr.customer_note,
    'evidence_urls', v_rr.evidence_urls,
    'status', v_rr.status,
    'rejection_reason', v_rr.rejection_reason,
    'inspection_note', v_rr.inspection_note,
    'inspected_by_admin_id', v_rr.inspected_by_admin_id,
    'restocked_at_ist', public._format_iso_utc(v_rr.restocked_at_ist),
    'idempotency_key', v_rr.idempotency_key,
    'items', v_items_json,
    'timeline', v_timeline_json,
    'pickup', v_pickup_json,
    'refund', v_refund_json,
    'created_at', public._format_iso_utc(v_rr.created_at),
    'updated_at', public._format_iso_utc(v_rr.updated_at)
  );
END;
$$;

CREATE OR REPLACE FUNCTION public._build_delivery_otp_challenge_jsonb(
  p_ch public.delivery_otp_challenges
)
RETURNS jsonb
LANGUAGE sql
IMMUTABLE
SET search_path = pg_catalog, public
AS $$
  SELECT pg_catalog.jsonb_build_object(
    'id', p_ch.id::text,
    'order_id', p_ch.order_id::text,
    'order_number', p_ch.order_number,
    'customer_id', p_ch.customer_id,
    'recipient_mobile', p_ch.recipient_mobile,
    'code_hash', p_ch.code_hash,
    'attempts', p_ch.attempts,
    'max_attempts', p_ch.max_attempts,
    'status', p_ch.status,
    'expires_at', public._format_iso_utc(p_ch.expires_at),
    'sent_at', public._format_iso_utc(p_ch.sent_at),
    'consumed_at', public._format_iso_utc(p_ch.consumed_at),
    'verified_by_actor', p_ch.verified_by_actor,
    'created_at', public._format_iso_utc(p_ch.created_at)
  );
$$;

CREATE OR REPLACE FUNCTION public._build_review_record_jsonb(p_review_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_rev          public.product_reviews%ROWTYPE;
  v_images_json  jsonb;
  v_reports_json jsonb;
  v_resp_json    jsonb;
  v_hist_json    jsonb;
BEGIN
  SELECT *
    INTO v_rev
    FROM public.product_reviews r
   WHERE r.id = p_review_id;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  SELECT COALESCE(
    pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object(
        'id', m.id::text,
        'review_id', m.review_id::text,
        'url', m.url,
        'alt', m.alt,
        'mime_type', m.mime_type,
        'uploaded_at', public._format_iso_utc(m.uploaded_at)
      )
      ORDER BY m.uploaded_at ASC, m.id ASC
    ),
    '[]'::jsonb
  )
    INTO v_images_json
    FROM public.review_media m
   WHERE m.review_id = p_review_id;

  SELECT COALESCE(
    pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object(
        'id', rep.id::text,
        'review_id', rep.review_id::text,
        'category', rep.category,
        'reason_detail', rep.reason_detail,
        'reported_by_ref', rep.reported_by_ref,
        'reported_at', public._format_iso_utc(rep.reported_at),
        'status', rep.status,
        'dismiss_reason', rep.dismiss_reason
      )
      ORDER BY rep.reported_at DESC, rep.id ASC
    ),
    '[]'::jsonb
  )
    INTO v_reports_json
    FROM public.review_reports rep
   WHERE rep.review_id = p_review_id;

  SELECT pg_catalog.jsonb_build_object(
           'id', resp.id::text,
           'review_id', resp.review_id::text,
           'author_id', resp.author_id,
           'author_name', resp.author_name,
           'author_role', resp.author_role,
           'message', resp.message,
           'created_at', public._format_iso_utc(resp.created_at),
           'updated_at', public._format_iso_utc(resp.updated_at),
           'deleted_at', public._format_iso_utc(resp.deleted_at)
         )
    INTO v_resp_json
    FROM public.review_official_responses resp
   WHERE resp.review_id = p_review_id
   LIMIT 1;

  SELECT COALESCE(
    pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object(
        'id', h.id::text,
        'review_id', h.review_id::text,
        'action', h.action,
        'previous_status', h.previous_status,
        'next_status', h.next_status,
        'actor_id', h.actor_id,
        'actor_name', h.actor_name,
        'actor_role', h.actor_role,
        'reason', h.reason,
        'internal_note', h.internal_note,
        'timestamp_ist', public._format_iso_utc(h.timestamp_ist)
      )
      ORDER BY h.timestamp_ist ASC, h.id ASC
    ),
    '[]'::jsonb
  )
    INTO v_hist_json
    FROM public.review_moderation_history h
   WHERE h.review_id = p_review_id;

  RETURN pg_catalog.jsonb_build_object(
    'id', v_rev.id::text,
    'customer_id', v_rev.customer_id,
    'customer_display_name', v_rev.customer_display_name,
    'customer_email', v_rev.customer_email,
    'order_id', v_rev.order_id::text,
    'order_number', v_rev.order_number,
    'order_item_id', v_rev.order_item_id::text,
    'purchase_date_ist', public._format_iso_utc(v_rev.purchase_date_ist),
    'product_id', v_rev.product_id,
    'product_slug', v_rev.product_slug,
    'product_title', v_rev.product_title,
    'product_sku', v_rev.product_sku,
    'product_category', v_rev.product_category,
    'product_image_public_id', v_rev.product_image_public_id,
    'purchased_size', v_rev.purchased_size,
    'purchased_color', v_rev.purchased_color,
    'rating', v_rev.rating,
    'fabric_rating', v_rev.fabric_rating,
    'quality_rating', v_rev.quality_rating,
    'fitting', v_rev.fitting,
    'title', v_rev.title,
    'comment', v_rev.comment,
    'verified_purchase', v_rev.verified_purchase,
    'moderation_status', v_rev.moderation_status,
    'admin_status', v_rev.admin_status,
    'rejection_reason', v_rev.rejection_reason,
    'internal_note', v_rev.internal_note,
    'hide_reason', v_rev.hide_reason,
    'helpful_count', v_rev.helpful_count,
    'withdrawn_at', public._format_iso_utc(v_rev.withdrawn_at),
    'images', v_images_json,
    'reports', v_reports_json,
    'official_response', v_resp_json,
    'moderation_history', v_hist_json,
    'created_at', public._format_iso_utc(v_rev.created_at),
    'updated_at', public._format_iso_utc(v_rev.updated_at)
  );
END;
$$;

-- ------------------------------------------------------------------------------
-- 2. RPC 1: create_return_request_atomic
-- ------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.create_return_request_atomic(p_payload jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_return_id      uuid := pg_catalog.gen_random_uuid();
  v_return_number  text;
  v_order_id       uuid;
  v_order_number   text;
  v_customer_id    text;
  v_customer_name  text;
  v_request_type   text;
  v_reason         text;
  v_customer_note  text;
  v_evidence_urls  jsonb;
  v_idem_key       text;
  v_existing_rr    public.return_requests%ROWTYPE;
  v_order          public.orders%ROWTYPE;
  v_item           jsonb;
  v_oi_id          uuid;
  v_oi             public.order_items%ROWTYPE;
  v_seen_items     uuid[] := ARRAY[]::uuid[];
  v_req_qty        integer;
  v_purchased_qty  integer;
  v_committed_qty  integer;
BEGIN
  IF p_payload IS NULL OR pg_catalog.jsonb_typeof(p_payload) <> 'object' THEN
    RAISE EXCEPTION 'invalid_return_payload' USING ERRCODE = '22023';
  END IF;

  v_return_number := NULLIF(pg_catalog.btrim(p_payload->>'returnNumber'), '');
  v_order_id := NULLIF(pg_catalog.btrim(p_payload->>'orderId'), '')::uuid;
  v_order_number := NULLIF(pg_catalog.btrim(p_payload->>'orderNumber'), '');
  v_customer_id := NULLIF(pg_catalog.btrim(p_payload->>'customerId'), '');
  v_customer_name := NULLIF(pg_catalog.btrim(p_payload->>'customerName'), '');
  v_request_type := NULLIF(pg_catalog.btrim(p_payload->>'requestType'), '');
  v_reason := NULLIF(pg_catalog.btrim(p_payload->>'reason'), '');
  v_customer_note := COALESCE(p_payload->>'customerNote', '');
  v_evidence_urls := COALESCE(p_payload->'evidenceUrls', '[]'::jsonb);
  v_idem_key := NULLIF(pg_catalog.btrim(p_payload->>'idempotencyKey'), '');

  IF v_return_number IS NULL OR v_order_id IS NULL OR v_customer_id IS NULL OR v_customer_name IS NULL THEN
    RAISE EXCEPTION 'invalid_return_payload' USING ERRCODE = '22023';
  END IF;

  IF p_payload->'items' IS NULL OR pg_catalog.jsonb_typeof(p_payload->'items') <> 'array'
     OR pg_catalog.jsonb_array_length(p_payload->'items') = 0 THEN
    RAISE EXCEPTION 'return_items_required' USING ERRCODE = '22023';
  END IF;

  -- Serialize idempotent replays and check customer/order key reuse before locking rows.
  IF v_idem_key IS NOT NULL THEN
    PERFORM pg_catalog.pg_advisory_xact_lock(
      pg_catalog.hashtext('public.return_requests.idem'),
      pg_catalog.hashtext(v_customer_id || ':' || v_idem_key)
    );

    SELECT *
      INTO v_existing_rr
      FROM public.return_requests rr
     WHERE (rr.customer_id = v_customer_id AND rr.idempotency_key = v_idem_key)
        OR (rr.order_id = v_order_id AND rr.idempotency_key = v_idem_key)
     LIMIT 1;

    IF FOUND THEN
      IF v_existing_rr.customer_id = v_customer_id AND v_existing_rr.order_id = v_order_id THEN
        RETURN pg_catalog.jsonb_build_object(
          'record', public._build_return_record_jsonb(v_existing_rr.id),
          'replayed', true
        );
      END IF;
      RAISE EXCEPTION 'idempotency_conflict' USING ERRCODE = '23505';
    END IF;
  END IF;

  -- Lock parent order, order_items, and existing returns to prevent concurrent over-return.
  SELECT *
    INTO v_order
    FROM public.orders o
   WHERE o.id = v_order_id
   FOR UPDATE;

  IF NOT FOUND OR v_order.customer_id <> v_customer_id THEN
    RAISE EXCEPTION 'order_not_found';
  END IF;

  IF v_order.order_status <> 'delivered' THEN
    RAISE EXCEPTION 'order_not_delivered';
  END IF;

  IF v_order.payment_status = 'refunded' THEN
    RAISE EXCEPTION 'order_already_refunded';
  END IF;

  PERFORM 1
    FROM public.order_items oi
   WHERE oi.order_id = v_order_id
   ORDER BY oi.id ASC
   FOR UPDATE;

  PERFORM 1
    FROM public.return_requests rr
   WHERE rr.order_id = v_order_id
   ORDER BY rr.id ASC
   FOR UPDATE;

  INSERT INTO public.return_requests (
    id,
    return_number,
    order_id,
    order_number,
    customer_id,
    customer_name,
    request_type,
    reason,
    customer_note,
    evidence_urls,
    status,
    idempotency_key
  )
  VALUES (
    v_return_id,
    v_return_number,
    v_order_id,
    COALESCE(v_order_number, v_order.order_number),
    v_customer_id,
    v_customer_name,
    v_request_type,
    v_reason,
    v_customer_note,
    v_evidence_urls,
    'Requested',
    v_idem_key
  );

  FOR v_item IN SELECT value FROM pg_catalog.jsonb_array_elements(p_payload->'items') AS t(value) LOOP
    v_oi_id := (v_item->>'orderItemId')::uuid;
    IF v_oi_id = ANY(v_seen_items) THEN
      RAISE EXCEPTION 'duplicate_order_item_in_return' USING ERRCODE = '22023';
    END IF;
    v_seen_items := pg_catalog.array_append(v_seen_items, v_oi_id);

    SELECT *
      INTO v_oi
      FROM public.order_items oi
     WHERE oi.id = v_oi_id
       AND oi.order_id = v_order_id;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'order_not_found';
    END IF;

    v_req_qty := (v_item->>'requestedQty')::integer;
    v_purchased_qty := COALESCE((v_item->>'purchasedQty')::integer, v_oi.quantity);
    IF v_req_qty IS NULL OR v_req_qty <= 0 OR v_purchased_qty <> v_oi.quantity THEN
      RAISE EXCEPTION 'return_quantity_exceeded';
    END IF;

    -- Sum active returns plus accepted units from previously Closed returns.
    SELECT COALESCE(
      SUM(
        CASE
          WHEN rr.status = 'Requested' THEN ri.requested_qty
          WHEN rr.status IN (
            'Approved', 'Pickup Scheduled', 'In Transit', 'Received',
            'Inspection Pending', 'Inspection Passed', 'Refund Pending', 'Refunded'
          ) THEN GREATEST(ri.approved_qty, ri.restockable_passed_qty + ri.defect_claim_passed_qty)
          WHEN rr.status = 'Closed' AND (
            (ri.restockable_passed_qty + ri.defect_claim_passed_qty) > 0
            OR EXISTS (
              SELECT 1
                FROM public.return_refunds rrf
               WHERE rrf.return_id = rr.id
                 AND rrf.status = 'completed'
            )
          ) THEN (ri.restockable_passed_qty + ri.defect_claim_passed_qty)
          ELSE 0
        END
      ),
      0
    )::integer
      INTO v_committed_qty
      FROM public.return_items ri
      JOIN public.return_requests rr ON rr.id = ri.return_id
     WHERE rr.order_id = v_order_id
       AND ri.order_item_id = v_oi_id
       AND rr.id <> v_return_id;

    IF (v_committed_qty + v_req_qty) > v_oi.quantity THEN
      RAISE EXCEPTION 'return_quantity_exceeded';
    END IF;

    INSERT INTO public.return_items (
      id,
      return_id,
      order_item_id,
      product_id,
      variant_id,
      sku,
      title,
      size,
      color_name,
      category,
      purchased_qty,
      requested_qty,
      line_total_with_tax_paise,
      taxable_amount_paise,
      cgst_paise,
      sgst_paise,
      igst_paise,
      total_tax_paise,
      requested_exchange_size
    )
    VALUES (
      pg_catalog.gen_random_uuid(),
      v_return_id,
      v_oi.id,
      COALESCE(NULLIF(pg_catalog.btrim(v_item->>'productId'), ''), v_oi.product_id),
      COALESCE(NULLIF(pg_catalog.btrim(v_item->>'variantId'), ''), v_oi.variant_id),
      COALESCE(NULLIF(pg_catalog.btrim(v_item->>'sku'), ''), v_oi.sku),
      COALESCE(NULLIF(pg_catalog.btrim(v_item->>'title'), ''), v_oi.title),
      COALESCE(NULLIF(pg_catalog.btrim(v_item->>'size'), ''), v_oi.size),
      COALESCE(NULLIF(pg_catalog.btrim(v_item->>'colorName'), ''), v_oi.color_name),
      COALESCE(NULLIF(pg_catalog.btrim(v_item->>'category'), ''), 'outerwear'),
      v_oi.quantity,
      v_req_qty,
      COALESCE((v_item->>'lineTotalWithTaxPaise')::bigint, v_oi.line_total_with_tax_paise),
      COALESCE((v_item->>'taxableAmountPaise')::bigint, v_oi.taxable_amount_paise),
      COALESCE((v_item->>'cgstPaise')::bigint, v_oi.cgst_paise),
      COALESCE((v_item->>'sgstPaise')::bigint, v_oi.sgst_paise),
      COALESCE((v_item->>'igstPaise')::bigint, v_oi.igst_paise),
      COALESCE((v_item->>'totalTaxPaise')::bigint, v_oi.total_tax_paise),
      NULLIF(pg_catalog.btrim(v_item->>'requestedExchangeSize'), '')
    );
  END LOOP;

  PERFORM public._append_return_timeline_event(v_return_id, p_payload->'initialEvent');

  RETURN pg_catalog.jsonb_build_object(
    'record', public._build_return_record_jsonb(v_return_id),
    'replayed', false
  );
END;
$$;

-- ------------------------------------------------------------------------------
-- 3. RPC 2: transition_return_request_atomic
-- ------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.transition_return_request_atomic(
  p_return_id uuid,
  p_expected_from_status text,
  p_next_status text,
  p_rejection_reason text DEFAULT NULL,
  p_approved_quantities_by_item_id jsonb DEFAULT NULL,
  p_received_quantities_by_item_id jsonb DEFAULT NULL,
  p_event jsonb DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_rr       public.return_requests%ROWTYPE;
  v_item_kv  record;
  v_ri       public.return_items%ROWTYPE;
  v_qty      integer;
  v_cap      integer;
BEGIN
  SELECT *
    INTO v_rr
    FROM public.return_requests rr
   WHERE rr.id = p_return_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'return_not_found';
  END IF;

  IF v_rr.status <> p_expected_from_status THEN
    RAISE EXCEPTION 'return_status_conflict';
  END IF;

  IF NOT public._is_valid_return_transition(v_rr.status, p_next_status) THEN
    RAISE EXCEPTION 'invalid_return_transition';
  END IF;

  IF p_approved_quantities_by_item_id IS NOT NULL
     AND pg_catalog.jsonb_typeof(p_approved_quantities_by_item_id) = 'object' THEN
    FOR v_item_kv IN SELECT key, value FROM pg_catalog.jsonb_each_text(p_approved_quantities_by_item_id) LOOP
      v_qty := v_item_kv.value::integer;
      SELECT *
        INTO v_ri
        FROM public.return_items ri
       WHERE ri.id = v_item_kv.key::uuid
         AND ri.return_id = p_return_id
       FOR UPDATE;

      IF NOT FOUND THEN
        RAISE EXCEPTION 'return_not_found';
      END IF;
      IF v_qty <= 0 OR v_qty > v_ri.requested_qty THEN
        RAISE EXCEPTION 'return_quantity_exceeded';
      END IF;

      UPDATE public.return_items
         SET approved_qty = v_qty
       WHERE id = v_ri.id;
    END LOOP;
  END IF;

  IF p_received_quantities_by_item_id IS NOT NULL
     AND pg_catalog.jsonb_typeof(p_received_quantities_by_item_id) = 'object' THEN
    FOR v_item_kv IN SELECT key, value FROM pg_catalog.jsonb_each_text(p_received_quantities_by_item_id) LOOP
      v_qty := v_item_kv.value::integer;
      SELECT *
        INTO v_ri
        FROM public.return_items ri
       WHERE ri.id = v_item_kv.key::uuid
         AND ri.return_id = p_return_id
       FOR UPDATE;

      IF NOT FOUND THEN
        RAISE EXCEPTION 'return_not_found';
      END IF;
      v_cap := CASE WHEN v_ri.approved_qty > 0 THEN v_ri.approved_qty ELSE v_ri.requested_qty END;
      IF v_qty < 0 OR v_qty > v_cap THEN
        RAISE EXCEPTION 'return_quantity_exceeded';
      END IF;

      UPDATE public.return_items
         SET received_qty = v_qty
       WHERE id = v_ri.id;
    END LOOP;
  END IF;

  UPDATE public.return_requests
     SET status = p_next_status,
         rejection_reason = CASE
           WHEN p_rejection_reason IS NOT NULL THEN NULLIF(pg_catalog.btrim(p_rejection_reason), '')
           ELSE rejection_reason
         END
   WHERE id = p_return_id;

  PERFORM public._append_return_timeline_event(p_return_id, p_event);

  RETURN public._build_return_record_jsonb(p_return_id);
END;
$$;

-- ------------------------------------------------------------------------------
-- 4. RPC 3: schedule_return_pickup_atomic (supports retry after failed pickup)
-- ------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.schedule_return_pickup_atomic(
  p_return_id uuid,
  p_pickup jsonb,
  p_event jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_rr          public.return_requests%ROWTYPE;
  v_existing_pk public.return_pickups%ROWTYPE;
  v_pk_status   text;
  v_sched_ts    timestamptz;
  v_upd_ts      timestamptz;
BEGIN
  IF p_pickup IS NULL OR pg_catalog.jsonb_typeof(p_pickup) <> 'object' THEN
    RAISE EXCEPTION 'invalid_pickup_payload' USING ERRCODE = '22023';
  END IF;

  SELECT *
    INTO v_rr
    FROM public.return_requests rr
   WHERE rr.id = p_return_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'return_not_found';
  END IF;

  SELECT *
    INTO v_existing_pk
    FROM public.return_pickups rp
   WHERE rp.return_id = p_return_id
   FOR UPDATE;

  IF FOUND THEN
    IF v_existing_pk.status <> 'failed' THEN
      RAISE EXCEPTION 'invalid_return_transition';
    END IF;
    IF v_rr.status NOT IN ('Approved', 'Pickup Scheduled') THEN
      RAISE EXCEPTION 'invalid_return_transition';
    END IF;
  ELSE
    IF v_rr.status <> 'Approved' THEN
      RAISE EXCEPTION 'invalid_return_transition';
    END IF;
  END IF;

  v_pk_status := COALESCE(NULLIF(pg_catalog.btrim(p_pickup->>'status'), ''), 'scheduled');
  v_sched_ts := COALESCE(
    NULLIF(pg_catalog.btrim(p_pickup->>'scheduledAtIst'), '')::timestamptz,
    pg_catalog.clock_timestamp()
  );
  v_upd_ts := COALESCE(
    NULLIF(pg_catalog.btrim(p_pickup->>'updatedAtIst'), '')::timestamptz,
    v_sched_ts
  );

  INSERT INTO public.return_pickups (
    id,
    return_id,
    provider,
    provider_pickup_id,
    awb_code,
    tracking_url,
    courier_name,
    status,
    scheduled_at_ist,
    updated_at_ist
  )
  VALUES (
    COALESCE(NULLIF(pg_catalog.btrim(p_pickup->>'id'), '')::uuid, pg_catalog.gen_random_uuid()),
    p_return_id,
    COALESCE(NULLIF(pg_catalog.btrim(p_pickup->>'provider'), ''), 'shiprocket'),
    p_pickup->>'providerPickupId',
    p_pickup->>'awbCode',
    p_pickup->>'trackingUrl',
    p_pickup->>'courierName',
    v_pk_status,
    v_sched_ts,
    v_upd_ts
  )
  ON CONFLICT (return_id) DO UPDATE
    SET provider = EXCLUDED.provider,
        provider_pickup_id = EXCLUDED.provider_pickup_id,
        awb_code = EXCLUDED.awb_code,
        tracking_url = EXCLUDED.tracking_url,
        courier_name = EXCLUDED.courier_name,
        status = EXCLUDED.status,
        scheduled_at_ist = EXCLUDED.scheduled_at_ist,
        updated_at_ist = EXCLUDED.updated_at_ist
  WHERE public.return_pickups.status = 'failed';

  UPDATE public.return_requests
     SET status = 'Pickup Scheduled'
   WHERE id = p_return_id;

  PERFORM public._append_return_timeline_event(p_return_id, p_event);

  RETURN public._build_return_record_jsonb(p_return_id);
END;
$$;

-- ------------------------------------------------------------------------------
-- 5. RPC 4: update_return_pickup_status_atomic
-- ------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.update_return_pickup_status_atomic(
  p_return_id uuid,
  p_pickup_status text,
  p_next_return_status text DEFAULT NULL,
  p_event jsonb DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_rr          public.return_requests%ROWTYPE;
  v_rp          public.return_pickups%ROWTYPE;
  v_next_status text := NULLIF(pg_catalog.btrim(p_next_return_status), '');
BEGIN
  SELECT *
    INTO v_rr
    FROM public.return_requests rr
   WHERE rr.id = p_return_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'return_not_found';
  END IF;

  SELECT *
    INTO v_rp
    FROM public.return_pickups rp
   WHERE rp.return_id = p_return_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'return_pickup_not_found';
  END IF;

  IF v_rr.status IN (
    'Received', 'Inspection Pending', 'Inspection Passed', 'Inspection Failed',
    'Refund Pending', 'Refunded', 'Closed', 'Rejected', 'Cancelled'
  ) OR v_rp.status = 'delivered_to_warehouse' THEN
    RAISE EXCEPTION 'stale_pickup_webhook';
  END IF;

  IF v_next_status IS NOT NULL AND v_next_status <> v_rr.status THEN
    IF NOT public._is_valid_return_transition(v_rr.status, v_next_status) THEN
      RAISE EXCEPTION 'invalid_return_transition';
    END IF;
    UPDATE public.return_requests
       SET status = v_next_status
     WHERE id = p_return_id;
  END IF;

  UPDATE public.return_pickups
     SET status = p_pickup_status,
         updated_at_ist = pg_catalog.clock_timestamp()
   WHERE id = v_rp.id;

  PERFORM public._append_return_timeline_event(p_return_id, p_event);

  RETURN public._build_return_record_jsonb(p_return_id);
END;
$$;

-- ------------------------------------------------------------------------------
-- 6. RPC 5: record_return_qc_atomic (TEXT p_inspected_by_admin_id)
-- ------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.record_return_qc_atomic(
  p_return_id uuid,
  p_next_status text,
  p_inspected_by_admin_id text,
  p_inspection_note text,
  p_item_outcomes jsonb,
  p_event jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_rr            public.return_requests%ROWTYPE;
  v_admin_id      text := NULLIF(pg_catalog.btrim(p_inspected_by_admin_id), '');
  v_note          text := NULLIF(pg_catalog.btrim(p_inspection_note), '');
  v_out           jsonb;
  v_ri_id         uuid;
  v_ri            public.return_items%ROWTYPE;
  v_seen_ids      uuid[] := ARRAY[]::uuid[];
  v_restock_qty   integer;
  v_defect_qty    integer;
  v_damaged_qty   integer;
  v_grade         text;
  v_missing_cnt   integer;
BEGIN
  IF v_admin_id IS NULL OR v_note IS NULL THEN
    RAISE EXCEPTION 'invalid_inspection_payload' USING ERRCODE = '22023';
  END IF;

  IF p_item_outcomes IS NULL OR pg_catalog.jsonb_typeof(p_item_outcomes) <> 'array' THEN
    RAISE EXCEPTION 'invalid_inspection_payload' USING ERRCODE = '22023';
  END IF;

  SELECT *
    INTO v_rr
    FROM public.return_requests rr
   WHERE rr.id = p_return_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'return_not_found';
  END IF;

  IF v_rr.status <> 'Inspection Pending' OR p_next_status NOT IN ('Inspection Passed', 'Inspection Failed') THEN
    RAISE EXCEPTION 'invalid_return_transition';
  END IF;

  FOR v_out IN SELECT value FROM pg_catalog.jsonb_array_elements(p_item_outcomes) AS t(value) LOOP
    v_ri_id := (v_out->>'returnItemId')::uuid;
    IF v_ri_id = ANY(v_seen_ids) THEN
      RAISE EXCEPTION 'duplicate_return_item_outcome' USING ERRCODE = '22023';
    END IF;
    v_seen_ids := pg_catalog.array_append(v_seen_ids, v_ri_id);

    SELECT *
      INTO v_ri
      FROM public.return_items ri
     WHERE ri.id = v_ri_id
       AND ri.return_id = p_return_id
     FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'return_not_found';
    END IF;

    v_restock_qty := COALESCE((v_out->>'restockablePassedQty')::integer, 0);
    v_defect_qty := COALESCE((v_out->>'defectClaimPassedQty')::integer, 0);
    v_damaged_qty := COALESCE((v_out->>'rejectedDamagedQty')::integer, 0);
    v_grade := NULLIF(pg_catalog.btrim(v_out->>'conditionGrade'), '');

    IF v_restock_qty < 0 OR v_defect_qty < 0 OR v_damaged_qty < 0
       OR (v_restock_qty + v_defect_qty + v_damaged_qty) > v_ri.received_qty THEN
      RAISE EXCEPTION 'inspection_qty_exceeded';
    END IF;

    UPDATE public.return_items
       SET restockable_passed_qty = v_restock_qty,
           defect_claim_passed_qty = v_defect_qty,
           rejected_damaged_qty = v_damaged_qty,
           condition_grade = v_grade
     WHERE id = v_ri.id;
  END LOOP;

  SELECT COUNT(*)::integer
    INTO v_missing_cnt
    FROM public.return_items ri
   WHERE ri.return_id = p_return_id
     AND ri.received_qty > 0
     AND NOT (ri.id = ANY(v_seen_ids));

  IF v_missing_cnt > 0 THEN
    RAISE EXCEPTION 'incomplete_inspection_outcomes' USING ERRCODE = '22023';
  END IF;

  UPDATE public.return_requests
     SET status = p_next_status,
         inspected_by_admin_id = v_admin_id,
         inspection_note = v_note
   WHERE id = p_return_id;

  PERFORM public._append_return_timeline_event(p_return_id, p_event);

  RETURN public._build_return_record_jsonb(p_return_id);
END;
$$;

-- ------------------------------------------------------------------------------
-- 7. RPC 6: restock_return_items_atomic
-- ------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.restock_return_items_atomic(
  p_return_id uuid,
  p_restocked_at_ist timestamptz,
  p_event jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_rr         public.return_requests%ROWTYPE;
  v_ri         public.return_items%ROWTYPE;
  v_pv         public.product_variants%ROWTYPE;
  v_prod_title text;
  v_idem_key   text;
  v_existing   public.stock_movements%ROWTYPE;
  v_before_qty integer;
  v_after_qty  integer;
BEGIN
  SELECT *
    INTO v_rr
    FROM public.return_requests rr
   WHERE rr.id = p_return_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'return_not_found';
  END IF;

  IF v_rr.restocked_at_ist IS NOT NULL THEN
    RETURN pg_catalog.jsonb_build_object(
      'alreadyRestocked', true,
      'record', public._build_return_record_jsonb(p_return_id)
    );
  END IF;

  IF v_rr.status NOT IN ('Inspection Passed', 'Refund Pending', 'Refunded') THEN
    RAISE EXCEPTION 'invalid_return_transition';
  END IF;

  -- Deterministic variant lock order prevents deadlocks with order/inventory RPCs.
  FOR v_ri IN
    SELECT *
      FROM public.return_items ri
     WHERE ri.return_id = p_return_id
       AND ri.restockable_passed_qty > 0
     ORDER BY ri.variant_id COLLATE "C" ASC, ri.id ASC
     FOR UPDATE
  LOOP
    v_idem_key := 'return-restock:' || p_return_id::text || ':' || v_ri.id::text;

    PERFORM pg_catalog.pg_advisory_xact_lock(
      pg_catalog.hashtext('public.stock_movements'),
      pg_catalog.hashtext(v_idem_key)
    );

    SELECT *
      INTO v_existing
      FROM public.stock_movements sm
     WHERE sm.idempotency_key = v_idem_key;

    IF FOUND THEN
      IF v_existing.variant_id <> v_ri.variant_id THEN
        RAISE EXCEPTION 'idempotency_conflict' USING ERRCODE = '23505';
      END IF;
      -- Already restocked immediately prior by ReturnsService via adjust_variant_stock_atomic.
      CONTINUE;
    END IF;

    SELECT *
      INTO v_pv
      FROM public.product_variants pv
     WHERE pv.id = v_ri.variant_id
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
    v_after_qty := v_before_qty + v_ri.restockable_passed_qty;

    UPDATE public.product_variants
       SET stock_qty = v_after_qty
     WHERE id = v_pv.id;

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
      COALESCE(v_prod_title, v_ri.title),
      v_pv.id,
      v_pv.sku,
      v_pv.size,
      'RESTOCK',
      v_ri.restockable_passed_qty,
      v_before_qty,
      v_after_qty,
      'Return restock (' || v_rr.return_number || ', grade=' || COALESCE(v_ri.condition_grade, 'verified') || ')',
      'return',
      p_return_id::text,
      NULL,
      'SYSTEM',
      'SYSTEM',
      v_idem_key,
      pg_catalog.clock_timestamp()
    );
  END LOOP;

  UPDATE public.return_requests
     SET restocked_at_ist = COALESCE(p_restocked_at_ist, pg_catalog.clock_timestamp())
   WHERE id = p_return_id;

  PERFORM public._append_return_timeline_event(p_return_id, p_event);

  RETURN pg_catalog.jsonb_build_object(
    'alreadyRestocked', false,
    'record', public._build_return_record_jsonb(p_return_id)
  );
END;
$$;

-- ------------------------------------------------------------------------------
-- 8. RPC 7 & RPC 8: initiate_return_refund_atomic & reconcile_return_refund_atomic
-- ------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.initiate_return_refund_atomic(
  p_return_id uuid,
  p_next_return_status text,
  p_refund jsonb,
  p_event jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_rr           public.return_requests%ROWTYPE;
  v_refund_id    text;
  v_rf_status    text;
  v_admin_id     text;
  v_order_id     uuid;
  v_prod_paise   bigint;
  v_gst_paise    bigint;
  v_ship_paise   bigint;
  v_tot_paise    bigint;
  v_created_ts   timestamptz;
  v_confirmed_ts timestamptz;
BEGIN
  IF p_refund IS NULL OR pg_catalog.jsonb_typeof(p_refund) <> 'object' THEN
    RAISE EXCEPTION 'invalid_refund_payload' USING ERRCODE = '22023';
  END IF;

  SELECT *
    INTO v_rr
    FROM public.return_requests rr
   WHERE rr.id = p_return_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'return_not_found';
  END IF;

  IF v_rr.status NOT IN ('Inspection Passed', 'Refund Pending')
     OR p_next_return_status NOT IN ('Refund Pending', 'Refunded') THEN
    RAISE EXCEPTION 'invalid_return_transition';
  END IF;

  PERFORM 1
    FROM public.return_refunds rf
   WHERE rf.return_id = p_return_id
   FOR UPDATE;

  IF EXISTS (
    SELECT 1
      FROM public.return_refunds rf
     WHERE rf.return_id = p_return_id
       AND rf.status IN ('pending', 'completed')
  ) THEN
    RAISE EXCEPTION 'refund_conflict' USING ERRCODE = '23505';
  END IF;

  v_refund_id := NULLIF(pg_catalog.btrim(p_refund->>'refundId'), '');
  v_rf_status := NULLIF(pg_catalog.btrim(p_refund->>'status'), '');
  v_admin_id := NULLIF(pg_catalog.btrim(p_refund->>'initiatedByAdminId'), '');
  v_order_id := COALESCE(NULLIF(pg_catalog.btrim(p_refund->>'orderId'), '')::uuid, v_rr.order_id);
  v_prod_paise := (p_refund->>'productRefundPaise')::bigint;
  v_gst_paise := (p_refund->>'gstReversalPaise')::bigint;
  v_ship_paise := (p_refund->>'shippingRefundPaise')::bigint;
  v_tot_paise := (p_refund->>'totalRefundPaise')::bigint;
  v_created_ts := COALESCE(NULLIF(pg_catalog.btrim(p_refund->>'createdAtIst'), '')::timestamptz, pg_catalog.clock_timestamp());
  v_confirmed_ts := NULLIF(pg_catalog.btrim(p_refund->>'confirmedAtIst'), '')::timestamptz;

  IF v_refund_id IS NULL OR v_rf_status NOT IN ('pending', 'completed') OR v_admin_id IS NULL
     OR v_order_id <> v_rr.order_id OR v_tot_paise IS NULL OR v_tot_paise <= 0 THEN
    RAISE EXCEPTION 'invalid_refund_payload' USING ERRCODE = '22023';
  END IF;

  -- Upsert only if reusing the same deterministic refundId from a previously failed attempt.
  INSERT INTO public.return_refunds (
    id,
    return_id,
    order_id,
    refund_id,
    cf_refund_id,
    product_refund_paise,
    gst_reversal_paise,
    shipping_refund_paise,
    total_refund_paise,
    status,
    initiated_by_admin_id,
    created_at_ist,
    confirmed_at_ist
  )
  VALUES (
    COALESCE(NULLIF(pg_catalog.btrim(p_refund->>'id'), '')::uuid, pg_catalog.gen_random_uuid()),
    p_return_id,
    v_order_id,
    v_refund_id,
    NULLIF(pg_catalog.btrim(p_refund->>'cfRefundId'), ''),
    v_prod_paise,
    v_gst_paise,
    v_ship_paise,
    v_tot_paise,
    v_rf_status,
    v_admin_id,
    v_created_ts,
    v_confirmed_ts
  )
  ON CONFLICT (refund_id) DO UPDATE
    SET cf_refund_id = EXCLUDED.cf_refund_id,
        product_refund_paise = EXCLUDED.product_refund_paise,
        gst_reversal_paise = EXCLUDED.gst_reversal_paise,
        shipping_refund_paise = EXCLUDED.shipping_refund_paise,
        total_refund_paise = EXCLUDED.total_refund_paise,
        status = EXCLUDED.status,
        initiated_by_admin_id = EXCLUDED.initiated_by_admin_id,
        created_at_ist = EXCLUDED.created_at_ist,
        confirmed_at_ist = EXCLUDED.confirmed_at_ist
  WHERE public.return_refunds.status = 'failed'
    AND public.return_refunds.return_id = p_return_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'refund_conflict' USING ERRCODE = '23505';
  END IF;

  UPDATE public.return_requests
     SET status = p_next_return_status
   WHERE id = p_return_id;

  PERFORM public._append_return_timeline_event(p_return_id, p_event);

  RETURN public._build_return_record_jsonb(p_return_id);
END;
$$;

CREATE OR REPLACE FUNCTION public.reconcile_return_refund_atomic(
  p_return_id uuid,
  p_next_return_status text,
  p_refund jsonb,
  p_event jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_rr           public.return_requests%ROWTYPE;
  v_existing     public.return_refunds%ROWTYPE;
  v_refund_id    text;
  v_rf_status    text;
  v_cf_refund_id text;
  v_admin_id     text;
  v_order_id     uuid;
  v_prod_paise   bigint;
  v_gst_paise    bigint;
  v_ship_paise   bigint;
  v_tot_paise    bigint;
  v_created_ts   timestamptz;
  v_confirmed_ts timestamptz;
BEGIN
  IF p_refund IS NULL OR pg_catalog.jsonb_typeof(p_refund) <> 'object' THEN
    RAISE EXCEPTION 'invalid_refund_payload' USING ERRCODE = '22023';
  END IF;

  SELECT *
    INTO v_rr
    FROM public.return_requests rr
   WHERE rr.id = p_return_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'return_not_found';
  END IF;

  v_refund_id := NULLIF(pg_catalog.btrim(p_refund->>'refundId'), '');
  v_rf_status := NULLIF(pg_catalog.btrim(p_refund->>'status'), '');
  v_cf_refund_id := NULLIF(pg_catalog.btrim(p_refund->>'cfRefundId'), '');
  v_admin_id := NULLIF(pg_catalog.btrim(p_refund->>'initiatedByAdminId'), '');
  v_order_id := COALESCE(NULLIF(pg_catalog.btrim(p_refund->>'orderId'), '')::uuid, v_rr.order_id);
  v_prod_paise := (p_refund->>'productRefundPaise')::bigint;
  v_gst_paise := (p_refund->>'gstReversalPaise')::bigint;
  v_ship_paise := (p_refund->>'shippingRefundPaise')::bigint;
  v_tot_paise := (p_refund->>'totalRefundPaise')::bigint;
  v_created_ts := COALESCE(NULLIF(pg_catalog.btrim(p_refund->>'createdAtIst'), '')::timestamptz, pg_catalog.clock_timestamp());
  v_confirmed_ts := NULLIF(pg_catalog.btrim(p_refund->>'confirmedAtIst'), '')::timestamptz;

  IF v_refund_id IS NULL OR v_rf_status NOT IN ('completed', 'failed') OR v_order_id <> v_rr.order_id THEN
    RAISE EXCEPTION 'invalid_refund_payload' USING ERRCODE = '22023';
  END IF;

  IF v_rf_status = 'completed' AND p_next_return_status <> 'Refunded' THEN
    RAISE EXCEPTION 'invalid_return_transition';
  END IF;
  IF v_rf_status = 'failed' AND p_next_return_status <> 'Inspection Passed' THEN
    RAISE EXCEPTION 'invalid_return_transition';
  END IF;

  -- Lock all existing refund rows for this return cleanly.
  SELECT *
    INTO v_existing
    FROM public.return_refunds rf
   WHERE rf.return_id = p_return_id
   ORDER BY CASE rf.status WHEN 'completed' THEN 1 WHEN 'pending' THEN 2 ELSE 3 END ASC,
            rf.created_at_ist DESC
   LIMIT 1
   FOR UPDATE;

  IF FOUND AND v_existing.status = 'completed' THEN
    RAISE EXCEPTION 'return_status_conflict';
  END IF;

  IF FOUND AND v_existing.status = 'pending' THEN
    IF v_rr.status <> 'Refund Pending' THEN
      RAISE EXCEPTION 'invalid_return_transition';
    END IF;
    IF v_existing.refund_id <> v_refund_id THEN
      RAISE EXCEPTION 'refund_conflict' USING ERRCODE = '23505';
    END IF;

    UPDATE public.return_refunds
       SET status = v_rf_status,
           cf_refund_id = COALESCE(v_cf_refund_id, cf_refund_id),
           confirmed_at_ist = CASE
             WHEN v_rf_status = 'completed' THEN COALESCE(v_confirmed_ts, pg_catalog.clock_timestamp())
             ELSE NULL
           END
     WHERE id = v_existing.id;
  ELSE
    -- Handles immediate synchronous Cashfree SUCCESS on first invocation from Inspection Passed
    -- (and deterministic retry after a prior failed attempt).
    IF v_rf_status <> 'completed' THEN
      IF v_rr.status <> 'Refund Pending' THEN
        RAISE EXCEPTION 'invalid_return_transition';
      END IF;
    ELSIF v_rr.status NOT IN ('Inspection Passed', 'Refund Pending') THEN
      RAISE EXCEPTION 'invalid_return_transition';
    END IF;

    IF v_admin_id IS NULL OR v_tot_paise IS NULL OR v_tot_paise <= 0 THEN
      RAISE EXCEPTION 'invalid_refund_payload' USING ERRCODE = '22023';
    END IF;

    INSERT INTO public.return_refunds (
      id,
      return_id,
      order_id,
      refund_id,
      cf_refund_id,
      product_refund_paise,
      gst_reversal_paise,
      shipping_refund_paise,
      total_refund_paise,
      status,
      initiated_by_admin_id,
      created_at_ist,
      confirmed_at_ist
    )
    VALUES (
      COALESCE(NULLIF(pg_catalog.btrim(p_refund->>'id'), '')::uuid, pg_catalog.gen_random_uuid()),
      p_return_id,
      v_order_id,
      v_refund_id,
      v_cf_refund_id,
      v_prod_paise,
      v_gst_paise,
      v_ship_paise,
      v_tot_paise,
      'completed',
      v_admin_id,
      v_created_ts,
      COALESCE(v_confirmed_ts, pg_catalog.clock_timestamp())
    )
    ON CONFLICT (refund_id) DO UPDATE
      SET cf_refund_id = EXCLUDED.cf_refund_id,
          product_refund_paise = EXCLUDED.product_refund_paise,
          gst_reversal_paise = EXCLUDED.gst_reversal_paise,
          shipping_refund_paise = EXCLUDED.shipping_refund_paise,
          total_refund_paise = EXCLUDED.total_refund_paise,
          status = 'completed',
          initiated_by_admin_id = EXCLUDED.initiated_by_admin_id,
          created_at_ist = EXCLUDED.created_at_ist,
          confirmed_at_ist = EXCLUDED.confirmed_at_ist
    WHERE public.return_refunds.status = 'failed'
      AND public.return_refunds.return_id = p_return_id;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'refund_conflict' USING ERRCODE = '23505';
    END IF;
  END IF;

  UPDATE public.return_requests
     SET status = p_next_return_status
   WHERE id = p_return_id;

  PERFORM public._append_return_timeline_event(p_return_id, p_event);

  RETURN public._build_return_record_jsonb(p_return_id);
END;
$$;

-- ------------------------------------------------------------------------------
-- 9. RPC 9 & RPC 10: Delivery OTP Atomic Functions (Consistent Lock Hierarchy)
-- ------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.issue_delivery_otp_atomic(
  p_order_id uuid,
  p_order_number text,
  p_customer_id text,
  p_recipient_mobile text,
  p_code_hash text,
  p_max_attempts integer,
  p_expires_at timestamptz
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_order       public.orders%ROWTYPE;
  v_latest      public.delivery_otp_challenges%ROWTYPE;
  v_ch          public.delivery_otp_challenges%ROWTYPE;
  v_customer_id text := NULLIF(pg_catalog.btrim(p_customer_id), '');
BEGIN
  IF v_customer_id IS NULL OR NULLIF(pg_catalog.btrim(p_code_hash), '') IS NULL
     OR NULLIF(pg_catalog.btrim(p_recipient_mobile), '') IS NULL
     OR p_max_attempts IS NULL OR p_max_attempts <= 0 OR p_expires_at IS NULL THEN
    RAISE EXCEPTION 'invalid_delivery_otp_input' USING ERRCODE = '22023';
  END IF;

  -- Lock parent order BEFORE delivery_otp_challenges (strict global lock hierarchy).
  SELECT *
    INTO v_order
    FROM public.orders o
   WHERE o.id = p_order_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'order_not_found';
  END IF;

  IF v_order.customer_id <> v_customer_id THEN
    RAISE EXCEPTION 'order_not_found';
  END IF;

  IF v_order.order_status = 'delivered' THEN
    RAISE EXCEPTION 'order_already_delivered';
  END IF;

  IF v_order.order_status NOT IN ('shipped', 'out_for_delivery') THEN
    RAISE EXCEPTION 'order_not_eligible_for_delivery_otp';
  END IF;

  -- Lock existing challenges for this order before cooldown check & invalidation.
  PERFORM 1
    FROM public.delivery_otp_challenges c
   WHERE c.order_id = p_order_id
   FOR UPDATE;

  SELECT *
    INTO v_latest
    FROM public.delivery_otp_challenges c
   WHERE c.order_id = p_order_id
   ORDER BY c.created_at DESC, c.id DESC
   LIMIT 1;

  IF FOUND AND v_latest.sent_at IS NOT NULL
     AND pg_catalog.clock_timestamp() < (v_latest.sent_at + interval '60 seconds') THEN
    RAISE EXCEPTION 'otp_cooldown_active';
  END IF;

  UPDATE public.delivery_otp_challenges
     SET status = 'invalidated'
   WHERE order_id = p_order_id
     AND status IN ('generated', 'sent');

  INSERT INTO public.delivery_otp_challenges (
    id,
    order_id,
    order_number,
    customer_id,
    recipient_mobile,
    code_hash,
    attempts,
    max_attempts,
    status,
    expires_at
  )
  VALUES (
    pg_catalog.gen_random_uuid(),
    p_order_id,
    COALESCE(NULLIF(pg_catalog.btrim(p_order_number), ''), v_order.order_number),
    v_customer_id,
    pg_catalog.btrim(p_recipient_mobile),
    p_code_hash,
    0,
    p_max_attempts,
    'generated',
    p_expires_at
  )
  RETURNING * INTO v_ch;

  RETURN public._build_delivery_otp_challenge_jsonb(v_ch);
END;
$$;

CREATE OR REPLACE FUNCTION public.verify_delivery_otp_atomic(
  p_action text,
  p_challenge_id uuid,
  p_next_status text DEFAULT NULL,
  p_consumed_at timestamptz DEFAULT NULL,
  p_verified_by_actor text DEFAULT NULL,
  p_event jsonb DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_order_id      uuid;
  v_order         public.orders%ROWTYPE;
  v_ch            public.delivery_otp_challenges%ROWTYPE;
  v_next_attempts integer;
  v_target_status text;
  v_outcome       text;
  v_courier_actor text;
  v_occurred_ts   timestamptz;
BEGIN
  IF p_action NOT IN ('record_failure', 'consume') THEN
    RAISE EXCEPTION 'invalid_otp_action' USING ERRCODE = '22023';
  END IF;

  -- Step 1: Resolve parent order_id WITHOUT locking the challenge yet so lock order matches issue_delivery_otp_atomic.
  SELECT c.order_id
    INTO v_order_id
    FROM public.delivery_otp_challenges c
   WHERE c.id = p_challenge_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'challenge_not_found';
  END IF;

  -- Step 2: Lock parent order FIRST.
  SELECT *
    INTO v_order
    FROM public.orders o
   WHERE o.id = v_order_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'order_not_found';
  END IF;

  -- Step 3: Lock target challenge row SECOND.
  SELECT *
    INTO v_ch
    FROM public.delivery_otp_challenges c
   WHERE c.id = p_challenge_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'challenge_not_found';
  END IF;

  -- Pre-consume eligibility guard: never increment attempts or consume OTP for ineligible orders.
  IF v_order.order_status = 'delivered' THEN
    RAISE EXCEPTION 'order_already_delivered';
  END IF;

  IF v_order.order_status NOT IN ('shipped', 'out_for_delivery') THEN
    RAISE EXCEPTION 'order_not_eligible_for_delivery_otp';
  END IF;

  v_outcome := COALESCE(NULLIF(pg_catalog.btrim(p_event->>'outcome'), ''),
    CASE WHEN p_action = 'consume' THEN 'verified' ELSE 'failed_wrong_code' END);
  v_courier_actor := COALESCE(
    NULLIF(pg_catalog.btrim(p_event->>'courierActor'), ''),
    NULLIF(pg_catalog.btrim(p_verified_by_actor), ''),
    'Courier'
  );
  v_occurred_ts := COALESCE(
    NULLIF(pg_catalog.btrim(p_event->>'occurredAtIst'), '')::timestamptz,
    pg_catalog.clock_timestamp()
  );

  IF p_action = 'record_failure' THEN
    IF v_ch.status IN ('consumed', 'invalidated') THEN
      RAISE EXCEPTION 'otp_already_consumed';
    END IF;

    v_next_attempts := v_ch.attempts + 1;
    v_target_status := COALESCE(
      NULLIF(pg_catalog.btrim(p_next_status), ''),
      CASE WHEN v_next_attempts >= v_ch.max_attempts THEN 'verification_failed' ELSE v_ch.status END
    );

    UPDATE public.delivery_otp_challenges
       SET attempts = v_next_attempts,
           status = v_target_status
     WHERE id = p_challenge_id;

    INSERT INTO public.delivery_verification_events (
      id,
      order_id,
      challenge_id,
      outcome,
      courier_actor,
      occurred_at_ist
    )
    VALUES (
      pg_catalog.gen_random_uuid(),
      v_order_id,
      p_challenge_id,
      v_outcome,
      v_courier_actor,
      v_occurred_ts
    );

    RETURN pg_catalog.jsonb_build_object(
      'attempts', v_next_attempts,
      'exhausted', (v_next_attempts >= v_ch.max_attempts)
    );
  END IF;

  -- p_action = 'consume'
  IF v_ch.status = 'consumed' THEN
    RETURN pg_catalog.jsonb_build_object(
      'consumed', false,
      'challenge', public._build_delivery_otp_challenge_jsonb(v_ch)
    );
  END IF;

  IF v_ch.status NOT IN ('generated', 'sent') THEN
    RAISE EXCEPTION 'otp_already_consumed';
  END IF;

  IF v_ch.attempts >= v_ch.max_attempts OR pg_catalog.clock_timestamp() > v_ch.expires_at THEN
    RAISE EXCEPTION 'order_not_eligible_for_delivery_otp';
  END IF;

  UPDATE public.delivery_otp_challenges
     SET status = 'consumed',
         consumed_at = COALESCE(p_consumed_at, pg_catalog.clock_timestamp()),
         verified_by_actor = COALESCE(NULLIF(pg_catalog.btrim(p_verified_by_actor), ''), v_courier_actor)
   WHERE id = p_challenge_id
   RETURNING * INTO v_ch;

  INSERT INTO public.delivery_verification_events (
    id,
    order_id,
    challenge_id,
    outcome,
    courier_actor,
    occurred_at_ist
  )
  VALUES (
    pg_catalog.gen_random_uuid(),
    v_order_id,
    p_challenge_id,
    v_outcome,
    v_courier_actor,
    v_occurred_ts
  );

  RETURN pg_catalog.jsonb_build_object(
    'consumed', true,
    'challenge', public._build_delivery_otp_challenge_jsonb(v_ch)
  );
END;
$$;

-- ------------------------------------------------------------------------------
-- 10. RPC 11: moderate_product_review_atomic (TEXT actor & resolver IDs)
-- ------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.moderate_product_review_atomic(
  p_action text,
  p_review_id uuid,
  p_moderation_status text DEFAULT NULL,
  p_admin_status text DEFAULT NULL,
  p_rejection_reason text DEFAULT NULL,
  p_hide_reason text DEFAULT NULL,
  p_internal_note text DEFAULT NULL,
  p_report_id uuid DEFAULT NULL,
  p_dismiss_reason text DEFAULT NULL,
  p_resolved_by_admin_id text DEFAULT NULL,
  p_response jsonb DEFAULT NULL,
  p_response_id uuid DEFAULT NULL,
  p_deleted_at timestamptz DEFAULT NULL,
  p_history_entry jsonb DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_rev            public.product_reviews%ROWTYPE;
  v_rep            public.review_reports%ROWTYPE;
  v_resp           public.review_official_responses%ROWTYPE;
  v_open_remaining integer;
  v_hist_ts        timestamptz;
BEGIN
  IF p_action NOT IN ('moderate', 'dismiss_report', 'upsert_response', 'soft_delete_response') THEN
    RAISE EXCEPTION 'invalid_moderation_action' USING ERRCODE = '22023';
  END IF;

  -- Lock parent review first for consistent lock hierarchy across moderation actions.
  SELECT *
    INTO v_rev
    FROM public.product_reviews r
   WHERE r.id = p_review_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'review_not_found';
  END IF;

  IF v_rev.withdrawn_at IS NOT NULL THEN
    RAISE EXCEPTION 'review_withdrawn';
  END IF;

  IF p_action = 'moderate' THEN
    UPDATE public.product_reviews
       SET moderation_status = p_moderation_status,
           admin_status = p_admin_status,
           rejection_reason = CASE
             WHEN p_moderation_status = 'Published' THEN NULL
             WHEN p_rejection_reason IS NOT NULL THEN NULLIF(pg_catalog.btrim(p_rejection_reason), '')
             ELSE rejection_reason
           END,
           hide_reason = CASE
             WHEN p_moderation_status = 'Published' THEN NULL
             WHEN p_hide_reason IS NOT NULL THEN NULLIF(pg_catalog.btrim(p_hide_reason), '')
             ELSE hide_reason
           END,
           internal_note = CASE
             WHEN p_internal_note IS NOT NULL THEN NULLIF(pg_catalog.btrim(p_internal_note), '')
             ELSE internal_note
           END
     WHERE id = p_review_id;

  ELSIF p_action = 'dismiss_report' THEN
    SELECT *
      INTO v_rep
      FROM public.review_reports rep
     WHERE rep.id = p_report_id
       AND rep.review_id = p_review_id
     FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'report_not_found';
    END IF;

    IF v_rep.status <> 'open' THEN
      RAISE EXCEPTION 'report_already_resolved';
    END IF;

    UPDATE public.review_reports
       SET status = 'dismissed',
           dismiss_reason = NULLIF(pg_catalog.btrim(p_dismiss_reason), ''),
           resolved_by_admin_id = NULLIF(pg_catalog.btrim(p_resolved_by_admin_id), '')
     WHERE id = p_report_id
     RETURNING * INTO v_rep;

    SELECT COUNT(*)::integer
      INTO v_open_remaining
      FROM public.review_reports rep
     WHERE rep.review_id = p_review_id
       AND rep.status = 'open';

    IF v_open_remaining = 0 AND v_rev.admin_status = 'reported' THEN
      UPDATE public.product_reviews
         SET moderation_status = 'Published',
             admin_status = 'published'
       WHERE id = p_review_id;
    END IF;

  ELSIF p_action = 'upsert_response' THEN
    IF p_response IS NULL OR pg_catalog.jsonb_typeof(p_response) <> 'object' THEN
      RAISE EXCEPTION 'invalid_response_payload' USING ERRCODE = '22023';
    END IF;

    IF v_rev.admin_status <> 'published' THEN
      RAISE EXCEPTION 'review_not_published';
    END IF;

    INSERT INTO public.review_official_responses (
      id,
      review_id,
      author_id,
      author_name,
      author_role,
      message,
      created_at,
      updated_at,
      deleted_at
    )
    VALUES (
      COALESCE(NULLIF(pg_catalog.btrim(p_response->>'id'), '')::uuid, pg_catalog.gen_random_uuid()),
      p_review_id,
      p_response->>'authorId',
      p_response->>'authorName',
      p_response->>'authorRole',
      p_response->>'message',
      COALESCE(NULLIF(pg_catalog.btrim(p_response->>'createdAt'), '')::timestamptz, pg_catalog.clock_timestamp()),
      NULLIF(pg_catalog.btrim(p_response->>'updatedAt'), '')::timestamptz,
      NULL
    )
    ON CONFLICT (review_id) DO UPDATE
      SET author_id = EXCLUDED.author_id,
          author_name = EXCLUDED.author_name,
          author_role = EXCLUDED.author_role,
          message = EXCLUDED.message,
          updated_at = COALESCE(EXCLUDED.updated_at, pg_catalog.clock_timestamp()),
          deleted_at = NULL;

  ELSIF p_action = 'soft_delete_response' THEN
    SELECT *
      INTO v_resp
      FROM public.review_official_responses resp
     WHERE resp.id = p_response_id
       AND resp.review_id = p_review_id
       AND resp.deleted_at IS NULL
     FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'response_not_found';
    END IF;

    UPDATE public.review_official_responses
       SET deleted_at = COALESCE(p_deleted_at, pg_catalog.clock_timestamp()),
           updated_at = pg_catalog.clock_timestamp()
     WHERE id = v_resp.id;
  END IF;

  IF p_history_entry IS NOT NULL AND pg_catalog.jsonb_typeof(p_history_entry) = 'object' THEN
    v_hist_ts := COALESCE(
      NULLIF(pg_catalog.btrim(p_history_entry->>'timestampIst'), '')::timestamptz,
      pg_catalog.clock_timestamp()
    );

    INSERT INTO public.review_moderation_history (
      id,
      review_id,
      action,
      previous_status,
      next_status,
      actor_id,
      actor_name,
      actor_role,
      reason,
      internal_note,
      timestamp_ist
    )
    VALUES (
      pg_catalog.gen_random_uuid(),
      p_review_id,
      p_history_entry->>'action',
      p_history_entry->>'previousStatus',
      p_history_entry->>'nextStatus',
      p_history_entry->>'actorId',
      p_history_entry->>'actorName',
      p_history_entry->>'actorRole',
      NULLIF(pg_catalog.btrim(p_history_entry->>'reason'), ''),
      NULLIF(pg_catalog.btrim(p_history_entry->>'internalNote'), ''),
      v_hist_ts
    );
  END IF;

  IF p_action = 'dismiss_report' THEN
    RETURN pg_catalog.jsonb_build_object(
      'report', pg_catalog.jsonb_build_object(
        'id', v_rep.id::text,
        'review_id', v_rep.review_id::text,
        'category', v_rep.category,
        'reason_detail', v_rep.reason_detail,
        'reported_by_ref', v_rep.reported_by_ref,
        'reported_at', public._format_iso_utc(v_rep.reported_at),
        'status', v_rep.status,
        'dismiss_reason', v_rep.dismiss_reason
      ),
      'review', public._build_review_record_jsonb(p_review_id)
    );
  END IF;

  RETURN public._build_review_record_jsonb(p_review_id);
END;
$$;

-- ------------------------------------------------------------------------------
-- 11. Strict Ownership & EXECUTE Hardening (Service-Role Only on 11 Public RPCs)
-- ------------------------------------------------------------------------------

DO $$
DECLARE
  v_fn text;
  v_internal text[] := ARRAY[
    'public._is_valid_return_transition(text, text)',
    'public._append_return_timeline_event(uuid, jsonb)',
    'public._build_return_record_jsonb(uuid)',
    'public._build_delivery_otp_challenge_jsonb(public.delivery_otp_challenges)',
    'public._build_review_record_jsonb(uuid)'
  ];
  v_rpcs text[] := ARRAY[
    'public.create_return_request_atomic(jsonb)',
    'public.transition_return_request_atomic(uuid, text, text, text, jsonb, jsonb, jsonb)',
    'public.schedule_return_pickup_atomic(uuid, jsonb, jsonb)',
    'public.update_return_pickup_status_atomic(uuid, text, text, jsonb)',
    'public.record_return_qc_atomic(uuid, text, text, text, jsonb, jsonb)',
    'public.restock_return_items_atomic(uuid, timestamptz, jsonb)',
    'public.initiate_return_refund_atomic(uuid, text, jsonb, jsonb)',
    'public.reconcile_return_refund_atomic(uuid, text, jsonb, jsonb)',
    'public.issue_delivery_otp_atomic(uuid, text, text, text, text, integer, timestamptz)',
    'public.verify_delivery_otp_atomic(text, uuid, text, timestamptz, text, jsonb)',
    'public.moderate_product_review_atomic(text, uuid, text, text, text, text, text, uuid, text, text, jsonb, uuid, timestamptz, jsonb)'
  ];
BEGIN
  FOREACH v_fn IN ARRAY v_internal LOOP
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
