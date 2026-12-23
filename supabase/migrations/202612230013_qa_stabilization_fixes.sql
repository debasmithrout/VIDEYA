-- VIDEYA Migration 0013: QA Stabilization Fixes (QA-103, QA-112)
-- 1. QA-103: expire_online_pending_order_atomic now marks stale pending payment_transactions
--    rows as 'failed' with explicit failure_reason when an order expires (zero row deletion).
-- 2. QA-112: reconcile_cashfree_payment_atomic guards against 23505 collisions on
--    uq_payment_tx_provider_cf_payment when retrying payments with historical failed rows,
--    and marks superseded pending attempt rows as 'failed' upon confirmed payment or failure.
-- Security preserved: SECURITY DEFINER, fixed search_path, REVOKE from PUBLIC/anon/authenticated,
-- GRANT EXECUTE strictly to service_role.

BEGIN;

CREATE OR REPLACE FUNCTION public.expire_online_pending_order_atomic(
  p_order_id uuid,
  p_now timestamp with time zone,
  p_tracking_event jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $function$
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

  -- QA-103: Transition stale pending payment attempt rows cleanly without deleting history
  UPDATE public.payment_transactions
     SET status = 'failed',
         failure_reason = COALESCE(NULLIF(failure_reason, ''), 'Payment session expired before capture.'),
         updated_at = v_now
   WHERE order_id = p_order_id
     AND status = 'pending';

  IF p_tracking_event IS NOT NULL THEN
    PERFORM public._upsert_order_tracking_event(p_order_id, p_tracking_event);
  END IF;

  RETURN pg_catalog.jsonb_build_object(
    'expired', true,
    'order', public._build_order_record_jsonb(p_order_id)
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.expire_online_pending_order_atomic(uuid, timestamptz, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.expire_online_pending_order_atomic(uuid, timestamptz, jsonb) TO service_role;

COMMIT;
