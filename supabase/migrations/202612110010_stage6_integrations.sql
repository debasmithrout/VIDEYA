-- ==============================================================================
-- VIDEYA — Stage 6: External Integrations Readiness & Cross-RPC Hardening
-- Migration: 202612110010_stage6_integrations.sql
-- Branch: database (Sadar)
-- Dependencies:
--   - 202612110001_phase2_auth_rbac_audit.sql .. 202612110009_phase6_finance_return_refunds.sql
-- Verified against: origin/backend @ e8e67f65f33635073213a38615daf471bca0a151
--   - backend/docs/PHASE_4_DATABASE_HANDOFF.md
--   - backend/docs/PHASE_5_DATABASE_HANDOFF.md
--   - backend/docs/PHASE_6_DATABASE_HANDOFF.md
--   - backend/src/modules/{outbox,payments,admin-orders,delivery-otp,reviews}/
--
-- Scope:
--   1. review_media additive columns (public_id, size_bytes <= 5 MB CHECK)
--   2. M-02 verification note (Stage 2 categories & sizes already aligned)
--   3. defer_outbox_event(uuid, uuid, timestamptz)
--   4. reconcile_order_refund_settlement_atomic(...)
--   5. process_shiprocket_forward_webhook_atomic(...) with mandatory OTP gate
--   6. Upgrade verify_delivery_otp_atomic to 7-argument signature (p_tracking_event)
--      following canonical lock hierarchy: orders -> shipments -> delivery_otp_challenges
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 1. Additive Schema on public.review_media (Idempotent)
-- ------------------------------------------------------------------------------

ALTER TABLE public.review_media
  ADD COLUMN IF NOT EXISTS public_id text NULL,
  ADD COLUMN IF NOT EXISTS size_bytes integer NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
      FROM pg_constraint c
      JOIN pg_class t ON t.oid = c.conrelid
      JOIN pg_namespace n ON n.oid = t.relnamespace
     WHERE n.nspname = 'public'
       AND t.relname = 'review_media'
       AND c.conname = 'chk_review_media_size_bytes'
  ) THEN
    ALTER TABLE public.review_media
      ADD CONSTRAINT chk_review_media_size_bytes
      CHECK (size_bytes IS NULL OR (size_bytes > 0 AND size_bytes <= 5242880));
  END IF;
END
$$;

-- ------------------------------------------------------------------------------
-- 2. M-02 Schema Alignment Check (Verified Against Migration 0002)
-- ------------------------------------------------------------------------------
-- Confirmed in 202612110002_phase3_catalog_addresses_cart.sql:
--   * public.categories.slug CHECK allows exactly:
--       ('tailoring', 'streetwear', 'outerwear', 'trousers', 'knitwear', 'dresses', 'accessories')
--   * public.product_variants.size CHECK allows exactly:
--       ('XXS', 'XS', 'S', 'M', 'L', 'XL', 'XXL', 'XXXL') — no 'FREE'
--   * public.pre_order_reservations.size CHECK retains 'FREE' independently in 0005.
-- No Stage 2 or Stage 4 constraint changes are required.

-- ------------------------------------------------------------------------------
-- 3. RPC: public.defer_outbox_event
-- ------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.defer_outbox_event(
  p_event_id uuid,
  p_lease_token uuid,
  p_next_available_at timestamptz
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_row public.outbox_events%ROWTYPE;
BEGIN
  IF p_event_id IS NULL OR p_lease_token IS NULL THEN
    RETURN false;
  END IF;

  SELECT *
    INTO v_row
    FROM public.outbox_events oe
   WHERE oe.id = p_event_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RETURN false;
  END IF;

  -- Reject stale, already released, or mismatched lease tokens cleanly.
  IF v_row.status <> 'processing' OR v_row.lease_token IS DISTINCT FROM p_lease_token THEN
    RETURN false;
  END IF;

  -- Clears lease_token and locked_until (leased expiry timestamp column), resets to 'pending',
  -- and reverses the claim-time attempt increment so net attempts stays unchanged.
  UPDATE public.outbox_events oe
     SET status = 'pending',
         attempts = GREATEST(oe.attempts - 1, 0),
         lease_token = NULL,
         locked_until = NULL,
         available_at = COALESCE(p_next_available_at, pg_catalog.clock_timestamp())
   WHERE oe.id = p_event_id
     AND oe.status = 'processing'
     AND oe.lease_token = p_lease_token;

  RETURN FOUND;
END;
$$;

-- ------------------------------------------------------------------------------
-- 4. RPC: public.reconcile_order_refund_settlement_atomic
-- ------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.reconcile_order_refund_settlement_atomic(
  p_refund_id text,
  p_gateway_order_ref text,
  p_cf_refund_id text,
  p_cf_payment_id text,
  p_refund_status text,
  p_amount_paise bigint,
  p_settled_at timestamptz,
  p_tracking_event jsonb DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_refund_id                    text := NULLIF(pg_catalog.btrim(p_refund_id), '');
  v_gateway_ref                  text := NULLIF(pg_catalog.btrim(p_gateway_order_ref), '');
  v_cf_refund_id                 text := NULLIF(pg_catalog.btrim(p_cf_refund_id), '');
  v_cf_payment_id                text := NULLIF(pg_catalog.btrim(p_cf_payment_id), '');
  v_norm_status                  text := pg_catalog.upper(NULLIF(pg_catalog.btrim(p_refund_status), ''));
  v_settled_at                   timestamptz := COALESCE(p_settled_at, pg_catalog.clock_timestamp());
  v_order_id                     uuid;
  v_order                        public.orders%ROWTYPE;
  v_refund                       public.order_refunds%ROWTYPE;
  v_final_payable_paise          bigint;
  v_completed_order_refund_paise bigint := 0;
  v_completed_ret_refund_paise   bigint := 0;
  v_total_completed_paise        bigint := 0;
  v_has_pending_refund           boolean := false;
  v_is_full_refund               boolean := false;
  v_next_payment_status          text;
  v_event_json                   jsonb;
BEGIN
  IF v_refund_id IS NULL THEN
    RAISE EXCEPTION 'refund_not_found';
  END IF;

  -- Non-locking lookup to establish canonical lock order: orders -> order_refunds.
  SELECT r.order_id
    INTO v_order_id
    FROM public.order_refunds r
   WHERE r.refund_id = v_refund_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'refund_not_found';
  END IF;

  SELECT *
    INTO v_order
    FROM public.orders o
   WHERE o.id = v_order_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'order_not_found';
  END IF;

  SELECT *
    INTO v_refund
    FROM public.order_refunds r
   WHERE r.refund_id = v_refund_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'refund_not_found';
  END IF;

  IF v_gateway_ref IS NULL
     OR v_refund.gateway_order_ref IS DISTINCT FROM v_gateway_ref
     OR v_order.gateway_order_ref IS DISTINCT FROM v_gateway_ref THEN
    RAISE EXCEPTION 'order_not_found';
  END IF;

  IF p_amount_paise IS NULL OR p_amount_paise <= 0 OR p_amount_paise IS DISTINCT FROM v_refund.amount_paise THEN
    RAISE EXCEPTION 'refund_amount_mismatch';
  END IF;

  IF v_norm_status IS NULL OR v_norm_status NOT IN ('SUCCESS', 'COMPLETED', 'PENDING', 'ONHOLD', 'FAILED', 'CANCELLED') THEN
    RAISE EXCEPTION 'invalid_refund_settlement_state';
  END IF;

  IF v_refund.cf_payment_id IS NOT NULL
     AND v_cf_payment_id IS NOT NULL
     AND v_refund.cf_payment_id IS DISTINCT FROM v_cf_payment_id THEN
    RAISE EXCEPTION 'invalid_refund_settlement_state';
  END IF;

  -- Idempotent replay for already-settled completed refunds.
  IF v_refund.status = 'completed' THEN
    RETURN pg_catalog.jsonb_build_object(
      'settled', false,
      'replayed', true,
      'refundStatus', 'completed',
      'order', public._build_order_record_jsonb(v_order.id)
    );
  END IF;

  -- Terminal failed rows replay cleanly on repeated failure webhooks and block late completion.
  IF v_refund.status = 'failed' THEN
    IF v_norm_status IN ('FAILED', 'CANCELLED') THEN
      RETURN pg_catalog.jsonb_build_object(
        'settled', false,
        'replayed', true,
        'refundStatus', 'failed',
        'order', public._build_order_record_jsonb(v_order.id)
      );
    END IF;
    RAISE EXCEPTION 'invalid_refund_settlement_state';
  END IF;

  -- Outcome 1: Pending / Onhold (non-terminal settlement acknowledgement)
  IF v_norm_status IN ('PENDING', 'ONHOLD') THEN
    IF v_cf_refund_id IS NOT NULL AND v_refund.cf_refund_id IS DISTINCT FROM v_cf_refund_id THEN
      UPDATE public.order_refunds
         SET cf_refund_id = COALESCE(cf_refund_id, v_cf_refund_id)
       WHERE id = v_refund.id;
    END IF;

    IF v_order.payment_status = 'paid' THEN
      UPDATE public.orders
         SET payment_status = 'refund_required'
       WHERE id = v_order.id;
    END IF;

    IF p_tracking_event IS NOT NULL THEN
      v_event_json := CASE
        WHEN NULLIF(pg_catalog.btrim(p_tracking_event->>'timestamp'), '') IS NULL
        THEN p_tracking_event || pg_catalog.jsonb_build_object('timestamp', public._format_iso_utc(v_settled_at))
        ELSE p_tracking_event
      END;
      PERFORM public._upsert_order_tracking_event(v_order.id, v_event_json);
    END IF;

    RETURN pg_catalog.jsonb_build_object(
      'settled', false,
      'replayed', false,
      'refundStatus', 'pending',
      'order', public._build_order_record_jsonb(v_order.id)
    );
  END IF;

  -- Outcome 2: Completed (SUCCESS / COMPLETED)
  IF v_norm_status IN ('SUCCESS', 'COMPLETED') THEN
    -- Prevent conflicting cf_payment_id attribution if another active refund already claims it.
    IF v_refund.cf_payment_id IS NULL AND v_cf_payment_id IS NOT NULL THEN
      IF EXISTS (
        SELECT 1
          FROM public.order_refunds r2
         WHERE r2.id <> v_refund.id
           AND r2.cf_payment_id = v_cf_payment_id
           AND r2.status IN ('pending', 'completed')
      ) THEN
        RAISE EXCEPTION 'invalid_refund_settlement_state';
      END IF;
    END IF;

    UPDATE public.order_refunds
       SET status = 'completed',
           cf_refund_id = COALESCE(v_cf_refund_id, cf_refund_id),
           cf_payment_id = COALESCE(cf_payment_id, v_cf_payment_id)
     WHERE id = v_refund.id
     RETURNING * INTO v_refund;

    SELECT g.final_payable_paise
      INTO v_final_payable_paise
      FROM public.gst_tax_breakdowns g
     WHERE g.order_id = v_order.id;

    SELECT COALESCE(pg_catalog.sum(r2.amount_paise), 0)
      INTO v_completed_order_refund_paise
      FROM public.order_refunds r2
     WHERE r2.order_id = v_order.id
       AND r2.status = 'completed';

    SELECT COALESCE(pg_catalog.sum(rr.total_refund_paise), 0)
      INTO v_completed_ret_refund_paise
      FROM public.return_refunds rr
     WHERE rr.order_id = v_order.id
       AND rr.status = 'completed';

    v_total_completed_paise := v_completed_order_refund_paise + v_completed_ret_refund_paise;
    v_is_full_refund := (v_final_payable_paise IS NOT NULL AND v_total_completed_paise >= v_final_payable_paise)
                     OR (v_final_payable_paise IS NULL);

    v_has_pending_refund := EXISTS (
      SELECT 1
        FROM public.order_refunds r2
       WHERE r2.order_id = v_order.id
         AND r2.status = 'pending'
    ) OR EXISTS (
      SELECT 1
        FROM public.return_refunds rr2
       WHERE rr2.order_id = v_order.id
         AND rr2.status = 'pending'
    );

    -- Cumulative completion determines orders.payment_status while preserving existing
    -- orders.order_status (including 'cancelled') and existing reservation_status.
    -- On partial refund settlement, preserve 'paid' (only keeping 'refund_required' if
    -- the order was already in 'refund_required' with another still-pending refund).
    v_next_payment_status := CASE
      WHEN v_is_full_refund THEN 'refunded'
      WHEN v_order.payment_status = 'refund_required' AND v_has_pending_refund THEN 'refund_required'
      ELSE 'paid'
    END;

    UPDATE public.orders
       SET payment_status = v_next_payment_status
     WHERE id = v_order.id;

    IF v_is_full_refund THEN
      UPDATE public.payment_transactions pt
         SET status = 'refunded'
       WHERE pt.order_id = v_order.id
         AND pt.status = 'paid';
    ELSIF v_refund.cf_payment_id IS NOT NULL THEN
      UPDATE public.payment_transactions pt
         SET status = 'refunded'
       WHERE pt.order_id = v_order.id
         AND pt.cf_payment_id = v_refund.cf_payment_id
         AND pt.status = 'paid'
         AND pt.amount_paise <= v_refund.amount_paise;
    END IF;

    IF p_tracking_event IS NOT NULL THEN
      v_event_json := CASE
        WHEN NULLIF(pg_catalog.btrim(p_tracking_event->>'timestamp'), '') IS NULL
        THEN p_tracking_event || pg_catalog.jsonb_build_object('timestamp', public._format_iso_utc(v_settled_at))
        ELSE p_tracking_event
      END;
      PERFORM public._upsert_order_tracking_event(v_order.id, v_event_json);
    END IF;

    RETURN pg_catalog.jsonb_build_object(
      'settled', true,
      'replayed', false,
      'refundStatus', 'completed',
      'order', public._build_order_record_jsonb(v_order.id)
    );
  END IF;

  -- Outcome 3: Failed / Cancelled
  UPDATE public.order_refunds
     SET status = 'failed',
         cf_refund_id = COALESCE(v_cf_refund_id, cf_refund_id)
   WHERE id = v_refund.id;

  IF v_order.payment_status IN ('paid', 'refund_required') THEN
    UPDATE public.orders
       SET payment_status = 'refund_required'
     WHERE id = v_order.id;
  END IF;

  IF p_tracking_event IS NOT NULL THEN
    v_event_json := CASE
      WHEN NULLIF(pg_catalog.btrim(p_tracking_event->>'timestamp'), '') IS NULL
      THEN p_tracking_event || pg_catalog.jsonb_build_object('timestamp', public._format_iso_utc(v_settled_at))
      ELSE p_tracking_event
    END;
    PERFORM public._upsert_order_tracking_event(v_order.id, v_event_json);
  END IF;

  RETURN pg_catalog.jsonb_build_object(
    'settled', true,
    'replayed', false,
    'refundStatus', 'failed',
    'order', public._build_order_record_jsonb(v_order.id)
  );
END;
$$;

-- ------------------------------------------------------------------------------
-- 5. RPC: public.process_shiprocket_forward_webhook_atomic
-- ------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.process_shiprocket_forward_webhook_atomic(
  p_awb_code text,
  p_event text,
  p_location text,
  p_event_timestamp timestamptz,
  p_event_key text,
  p_payload_hash text,
  p_tracking_event jsonb DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_awb_code            text := NULLIF(pg_catalog.btrim(p_awb_code), '');
  v_event               text := NULLIF(pg_catalog.btrim(p_event), '');
  v_location            text := NULLIF(pg_catalog.btrim(p_location), '');
  v_event_key           text := NULLIF(pg_catalog.btrim(p_event_key), '');
  v_payload_hash        text := COALESCE(NULLIF(pg_catalog.btrim(p_payload_hash), ''), '');
  v_event_ts            timestamptz := COALESCE(p_event_timestamp, pg_catalog.clock_timestamp());
  v_order_id            uuid;
  v_order               public.orders%ROWTYPE;
  v_shipment            public.shipments%ROWTYPE;
  v_event_rank          integer;
  v_ship_rank           integer;
  v_target_order_status text;
  v_transition_ok       boolean := false;
  v_event_json          jsonb;
  v_hub_name            text;
  v_dedupe_id           uuid;
BEGIN
  IF v_awb_code IS NULL OR v_event_key IS NULL OR v_event NOT IN ('in_transit', 'out_for_delivery', 'delivered', 'rto') THEN
    RAISE EXCEPTION 'invalid_order_transition' USING ERRCODE = '22023';
  END IF;

  -- Step 1: Non-locking AWB lookup to discover parent order_id.
  SELECT s.order_id
    INTO v_order_id
    FROM public.shipments s
   WHERE s.provider = 'shiprocket'
     AND s.awb_code = v_awb_code;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'shipment_not_found';
  END IF;

  -- Step 2: Acquire canonical lock order: orders -> shipments.
  SELECT *
    INTO v_order
    FROM public.orders o
   WHERE o.id = v_order_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'order_not_found';
  END IF;

  SELECT *
    INTO v_shipment
    FROM public.shipments s
   WHERE s.provider = 'shiprocket'
     AND s.awb_code = v_awb_code
     AND s.order_id = v_order_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'shipment_not_found';
  END IF;

  -- Step 3: Deduplication & monotonic freshness check before any state mutation.
  IF EXISTS (
    SELECT 1
      FROM public.courier_webhook_events cwe
     WHERE cwe.provider = 'shiprocket'
       AND cwe.event_key = v_event_key
  ) THEN
    RETURN pg_catalog.jsonb_build_object(
      'processed', false,
      'reason', 'stale_or_duplicate',
      'shipment', pg_catalog.to_jsonb(v_shipment),
      'order', public._build_order_record_jsonb(v_order.id)
    );
  END IF;

  v_event_rank := CASE v_event
    WHEN 'in_transit' THEN 1
    WHEN 'out_for_delivery' THEN 2
    WHEN 'delivered' THEN 3
    WHEN 'rto' THEN 3
  END;

  v_ship_rank := CASE v_shipment.delivery_status
    WHEN 'not_shipped' THEN 0
    WHEN 'in_transit' THEN 1
    WHEN 'out_for_delivery' THEN 2
    WHEN 'delivered' THEN 3
    WHEN 'rto' THEN 3
  END;

  v_target_order_status := CASE v_event
    WHEN 'in_transit' THEN 'shipped'
    WHEN 'out_for_delivery' THEN 'out_for_delivery'
    WHEN 'delivered' THEN 'delivered'
    WHEN 'rto' THEN 'returned'
  END;

  IF v_shipment.dispatch_status = 'cancelled'
     OR v_event_rank <= v_ship_rank
     OR v_order.order_status = v_target_order_status THEN
    RETURN pg_catalog.jsonb_build_object(
      'processed', false,
      'reason', 'stale_or_duplicate',
      'shipment', pg_catalog.to_jsonb(v_shipment),
      'order', public._build_order_record_jsonb(v_order.id)
    );
  END IF;

  -- Step 4: Mandatory Delivery OTP security gate.
  -- Do NOT consume courier_webhook_events when rejected so the same event key remains
  -- retryable once OTP verification advances delivery_otp_status.
  IF v_event = 'delivered' AND v_order.delivery_otp_status = 'verification_pending' THEN
    RETURN pg_catalog.jsonb_build_object(
      'processed', false,
      'reason', 'delivery_otp_pending',
      'shipment', pg_catalog.to_jsonb(v_shipment),
      'order', public._build_order_record_jsonb(v_order.id)
    );
  END IF;

  -- Validate order state transition against backend state machine rules.
  v_transition_ok := CASE v_target_order_status
    WHEN 'shipped' THEN v_order.order_status IN ('processing', 'packed')
    WHEN 'out_for_delivery' THEN v_order.order_status = 'shipped'
    WHEN 'delivered' THEN v_order.order_status IN ('processing', 'shipped', 'out_for_delivery')
    WHEN 'returned' THEN v_order.order_status IN ('shipped', 'out_for_delivery', 'delivered')
    ELSE false
  END;

  IF NOT v_transition_ok THEN
    RAISE EXCEPTION 'invalid_order_transition';
  END IF;

  -- Step 5: Persist courier webhook dedupe ONLY AFTER gate & state checks succeed.
  INSERT INTO public.courier_webhook_events (
    id,
    provider,
    event_key,
    awb_code,
    event_type,
    payload_hash,
    received_at
  )
  VALUES (
    pg_catalog.gen_random_uuid(),
    'shiprocket',
    v_event_key,
    v_awb_code,
    v_event,
    v_payload_hash,
    pg_catalog.clock_timestamp()
  )
  ON CONFLICT (provider, event_key) DO NOTHING
  RETURNING id INTO v_dedupe_id;

  IF v_dedupe_id IS NULL THEN
    RETURN pg_catalog.jsonb_build_object(
      'processed', false,
      'reason', 'stale_or_duplicate',
      'shipment', pg_catalog.to_jsonb(v_shipment),
      'order', public._build_order_record_jsonb(v_order.id)
    );
  END IF;

  UPDATE public.shipments
     SET delivery_status = v_event,
         verified_delivery_at = CASE
           WHEN v_event = 'delivered' THEN COALESCE(verified_delivery_at, v_event_ts)
           ELSE verified_delivery_at
         END
   WHERE id = v_shipment.id
   RETURNING * INTO v_shipment;

  IF v_event = 'rto'
     AND v_order.payment_method = 'cod'
     AND v_order.payment_status = 'pending' THEN
    IF v_order.reservation_status <> 'released' THEN
      PERFORM public._release_order_reservations(v_order.id, v_order.coupon_id, true);
    END IF;

    UPDATE public.orders
       SET order_status = 'returned',
           reservation_status = 'released'
     WHERE id = v_order.id;
  ELSE
    UPDATE public.orders
       SET order_status = v_target_order_status,
           delivery_otp_status = CASE
             WHEN v_event = 'delivered' THEN 'delivery_completed'
             ELSE delivery_otp_status
           END,
           delivery_otp_verified_at = CASE
             WHEN v_event = 'delivered' THEN COALESCE(delivery_otp_verified_at, v_event_ts)
             ELSE delivery_otp_verified_at
           END
     WHERE id = v_order.id;
  END IF;

  v_hub_name := COALESCE(v_location, v_shipment.courier_name);
  IF p_tracking_event IS NOT NULL THEN
    v_event_json := p_tracking_event;
    IF NULLIF(pg_catalog.btrim(v_event_json->>'locationOrHub'), '') IS NULL AND v_hub_name IS NOT NULL THEN
      v_event_json := v_event_json || pg_catalog.jsonb_build_object('locationOrHub', v_hub_name);
    END IF;
    IF NULLIF(pg_catalog.btrim(v_event_json->>'timestamp'), '') IS NULL THEN
      v_event_json := v_event_json || pg_catalog.jsonb_build_object('timestamp', public._format_iso_utc(v_event_ts));
    END IF;
    PERFORM public._upsert_order_tracking_event(v_order.id, v_event_json);
  END IF;

  RETURN pg_catalog.jsonb_build_object(
    'processed', true,
    'shipment', pg_catalog.to_jsonb(v_shipment),
    'order', public._build_order_record_jsonb(v_order.id)
  );
END;
$$;

-- ------------------------------------------------------------------------------
-- 6. Upgrade RPC: public.verify_delivery_otp_atomic (7-arg signature)
--    Retires the Stage 5 6-arg overload safely after checking dependencies,
--    adds p_tracking_event jsonb DEFAULT NULL, enforces canonical lock order:
--      orders -> shipments -> delivery_otp_challenges,
--    and completes delivery + COD paid + active shipment + timeline atomically.
-- ------------------------------------------------------------------------------

DO $$
DECLARE
  v_old_oid oid;
  v_dep_cnt integer;
BEGIN
  SELECT to_regprocedure('public.verify_delivery_otp_atomic(text, uuid, text, timestamptz, text, jsonb)')
    INTO v_old_oid;

  IF v_old_oid IS NOT NULL THEN
    SELECT count(*)
      INTO v_dep_cnt
      FROM pg_depend d
     WHERE d.refobjid = v_old_oid
       AND d.deptype IN ('n', 'a', 'i');

    IF v_dep_cnt > 0 THEN
      RAISE EXCEPTION 'Cannot retire 6-arg verify_delivery_otp_atomic: unexpected dependent objects (%) exist.', v_dep_cnt;
    END IF;

    DROP FUNCTION public.verify_delivery_otp_atomic(text, uuid, text, timestamptz, text, jsonb);
  END IF;
END
$$;

CREATE OR REPLACE FUNCTION public.verify_delivery_otp_atomic(
  p_action text,
  p_challenge_id uuid,
  p_next_status text DEFAULT NULL,
  p_consumed_at timestamptz DEFAULT NULL,
  p_verified_by_actor text DEFAULT NULL,
  p_event jsonb DEFAULT NULL,
  p_tracking_event jsonb DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_order_id      uuid;
  v_order         public.orders%ROWTYPE;
  v_shipment      public.shipments%ROWTYPE;
  v_ch            public.delivery_otp_challenges%ROWTYPE;
  v_next_attempts integer;
  v_target_status text;
  v_outcome       text;
  v_courier_actor text;
  v_occurred_ts   timestamptz;
  v_consumed_ts   timestamptz;
  v_event_json    jsonb;
BEGIN
  IF p_action NOT IN ('record_failure', 'consume') THEN
    RAISE EXCEPTION 'invalid_otp_action' USING ERRCODE = '22023';
  END IF;

  -- Step 1: Resolve parent order_id WITHOUT locking the challenge yet.
  SELECT c.order_id
    INTO v_order_id
    FROM public.delivery_otp_challenges c
   WHERE c.id = p_challenge_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'challenge_not_found';
  END IF;

  -- Step 2: Acquire canonical lock order: orders -> shipments -> delivery_otp_challenges.
  SELECT *
    INTO v_order
    FROM public.orders o
   WHERE o.id = v_order_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'order_not_found';
  END IF;

  SELECT *
    INTO v_shipment
    FROM public.shipments s
   WHERE s.order_id = v_order_id
     AND s.dispatch_status <> 'cancelled'
   FOR UPDATE;

  SELECT *
    INTO v_ch
    FROM public.delivery_otp_challenges c
   WHERE c.id = p_challenge_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'challenge_not_found';
  END IF;

  -- Step 3: Handle already-consumed OTP replay AFTER acquiring canonical locks
  -- and BEFORE rejecting an already-delivered order.
  IF p_action = 'consume' AND v_ch.status = 'consumed' THEN
    RETURN pg_catalog.jsonb_build_object(
      'consumed', false,
      'challenge', public._build_delivery_otp_challenge_jsonb(v_ch),
      'order', public._build_order_record_jsonb(v_order_id)
    );
  END IF;

  -- Step 4: Validate current order state and eligibility before mutating attempts/OTP.
  IF v_order.order_status = 'delivered' THEN
    RAISE EXCEPTION 'order_already_delivered';
  END IF;

  IF v_order.order_status NOT IN ('shipped', 'out_for_delivery') THEN
    RAISE EXCEPTION 'order_not_eligible_for_delivery_otp';
  END IF;

  v_outcome := COALESCE(
    NULLIF(pg_catalog.btrim(p_event->>'outcome'), ''),
    CASE WHEN p_action = 'consume' THEN 'verified' ELSE 'failed_wrong_code' END
  );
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

  -- Step 5: Consume active OTP and complete delivery + COD settlement + active shipment atomically.
  IF v_ch.status NOT IN ('generated', 'sent') THEN
    RAISE EXCEPTION 'otp_already_consumed';
  END IF;

  IF v_ch.attempts >= v_ch.max_attempts OR pg_catalog.clock_timestamp() > v_ch.expires_at THEN
    RAISE EXCEPTION 'order_not_eligible_for_delivery_otp';
  END IF;

  v_consumed_ts := COALESCE(p_consumed_at, pg_catalog.clock_timestamp());

  UPDATE public.delivery_otp_challenges
     SET status = 'consumed',
         consumed_at = v_consumed_ts,
         verified_by_actor = COALESCE(NULLIF(pg_catalog.btrim(p_verified_by_actor), ''), v_courier_actor)
   WHERE id = p_challenge_id
   RETURNING * INTO v_ch;

  UPDATE public.orders
     SET order_status = 'delivered',
         delivery_otp_status = 'delivery_completed',
         delivery_otp_verified_at = v_consumed_ts,
         payment_status = CASE
           WHEN payment_method = 'cod' AND payment_status = 'pending' THEN 'paid'
           ELSE payment_status
         END
   WHERE id = v_order_id;

  IF v_shipment.id IS NOT NULL THEN
    UPDATE public.shipments
       SET delivery_status = 'delivered',
           verified_delivery_at = v_consumed_ts
     WHERE id = v_shipment.id;
  END IF;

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

  IF p_tracking_event IS NOT NULL THEN
    v_event_json := CASE
      WHEN NULLIF(pg_catalog.btrim(p_tracking_event->>'timestamp'), '') IS NULL
      THEN p_tracking_event || pg_catalog.jsonb_build_object('timestamp', public._format_iso_utc(v_consumed_ts))
      ELSE p_tracking_event
    END;
    PERFORM public._upsert_order_tracking_event(v_order_id, v_event_json);
  END IF;

  RETURN pg_catalog.jsonb_build_object(
    'consumed', true,
    'challenge', public._build_delivery_otp_challenge_jsonb(v_ch),
    'order', public._build_order_record_jsonb(v_order_id)
  );
END;
$$;

-- ------------------------------------------------------------------------------
-- 7. Function Ownership & Least-Privilege Execution Hardening (Stage 6 RPCs)
-- ------------------------------------------------------------------------------

DO $$
DECLARE
  v_stage6_rpcs text[] := ARRAY[
    'public.defer_outbox_event(uuid, uuid, timestamptz)',
    'public.reconcile_order_refund_settlement_atomic(text, text, text, text, text, bigint, timestamptz, jsonb)',
    'public.process_shiprocket_forward_webhook_atomic(text, text, text, timestamptz, text, text, jsonb)',
    'public.verify_delivery_otp_atomic(text, uuid, text, timestamptz, text, jsonb, jsonb)'
  ];
  v_sig text;
  v_r   text;
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'postgres') THEN
    FOREACH v_sig IN ARRAY v_stage6_rpcs LOOP
      EXECUTE format('ALTER FUNCTION %s OWNER TO postgres', v_sig);
    END LOOP;
  END IF;

  FOREACH v_sig IN ARRAY v_stage6_rpcs LOOP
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
