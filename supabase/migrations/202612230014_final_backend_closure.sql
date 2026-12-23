-- VIDEYA Migration 0014: Final Backend Closure (QA-121 Loyalty Lifecycle & QA-122 Credit Note Links)
-- Forward-only migration; zero destructive changes, zero deletions of existing data.
-- Security: RLS forced on new tables, SECURITY DEFINER with fixed search_path,
-- REVOKE ALL from PUBLIC/anon/authenticated, GRANT EXECUTE strictly to service_role.

BEGIN;

-- =============================================================================
-- 1. QA-121: Auditable Loyalty Qualifying Order Ledger & Atomic RPCs
-- =============================================================================
CREATE TABLE IF NOT EXISTS public.loyalty_qualifying_orders (
  order_id uuid PRIMARY KEY REFERENCES public.orders(id) ON DELETE RESTRICT,
  customer_id text NOT NULL REFERENCES public.customers(id) ON DELETE CASCADE,
  qualified_at timestamptz NOT NULL DEFAULT now(),
  excluded_at timestamptz,
  exclusion_reason text
);

CREATE INDEX IF NOT EXISTS idx_loyalty_qualifying_orders_customer_active
  ON public.loyalty_qualifying_orders (customer_id)
  WHERE excluded_at IS NULL;

ALTER TABLE public.loyalty_qualifying_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.loyalty_qualifying_orders FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "loyalty_qualifying_orders_service_role_all" ON public.loyalty_qualifying_orders;
CREATE POLICY "loyalty_qualifying_orders_service_role_all"
  ON public.loyalty_qualifying_orders
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

REVOKE ALL ON TABLE public.loyalty_qualifying_orders FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.record_loyalty_order_delivered_atomic(p_order_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $function$
DECLARE
  v_order public.orders%ROWTYPE;
  v_inserted boolean := false;
  v_count integer := 0;
  v_account public.loyalty_accounts%ROWTYPE;
BEGIN
  SELECT * INTO v_order
    FROM public.orders
   WHERE id = p_order_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RETURN pg_catalog.jsonb_build_object('qualified', false, 'reason', 'order_not_found');
  END IF;

  IF v_order.order_status <> 'delivered' THEN
    RETURN pg_catalog.jsonb_build_object('qualified', false, 'reason', 'order_not_delivered');
  END IF;

  IF v_order.payment_status IN ('failed', 'refunded', 'refund_required') THEN
    RETURN pg_catalog.jsonb_build_object('qualified', false, 'reason', 'payment_ineligible');
  END IF;

  INSERT INTO public.loyalty_qualifying_orders (order_id, customer_id)
  VALUES (v_order.id, v_order.customer_id)
  ON CONFLICT (order_id) DO NOTHING;

  v_inserted := FOUND;

  SELECT COUNT(*)::integer
    INTO v_count
    FROM public.loyalty_qualifying_orders
   WHERE customer_id = v_order.customer_id
     AND excluded_at IS NULL;

  INSERT INTO public.loyalty_accounts (customer_id, qualifying_order_count)
  VALUES (v_order.customer_id, v_count)
  ON CONFLICT (customer_id) DO UPDATE
    SET qualifying_order_count = EXCLUDED.qualifying_order_count,
        updated_at = pg_catalog.now()
  RETURNING * INTO v_account;

  RETURN pg_catalog.jsonb_build_object(
    'qualified', true,
    'newlyRecorded', v_inserted,
    'customerId', v_account.customer_id,
    'qualifyingOrderCount', v_account.qualifying_order_count,
    'tier', v_account.tier
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.record_loyalty_order_delivered_atomic(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_loyalty_order_delivered_atomic(uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.exclude_loyalty_order_refund_atomic(
  p_order_id uuid,
  p_reason text DEFAULT 'full_refund'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $function$
DECLARE
  v_row public.loyalty_qualifying_orders%ROWTYPE;
  v_count integer := 0;
  v_account public.loyalty_accounts%ROWTYPE;
BEGIN
  SELECT * INTO v_row
    FROM public.loyalty_qualifying_orders
   WHERE order_id = p_order_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RETURN pg_catalog.jsonb_build_object('excluded', false, 'reason', 'not_qualified');
  END IF;

  IF v_row.excluded_at IS NULL THEN
    UPDATE public.loyalty_qualifying_orders
       SET excluded_at = pg_catalog.now(),
           exclusion_reason = COALESCE(NULLIF(pg_catalog.btrim(p_reason), ''), 'full_refund')
     WHERE order_id = p_order_id;
  END IF;

  SELECT COUNT(*)::integer
    INTO v_count
    FROM public.loyalty_qualifying_orders
   WHERE customer_id = v_row.customer_id
     AND excluded_at IS NULL;

  INSERT INTO public.loyalty_accounts (customer_id, qualifying_order_count)
  VALUES (v_row.customer_id, v_count)
  ON CONFLICT (customer_id) DO UPDATE
    SET qualifying_order_count = EXCLUDED.qualifying_order_count,
        updated_at = pg_catalog.now()
  RETURNING * INTO v_account;

  RETURN pg_catalog.jsonb_build_object(
    'excluded', true,
    'customerId', v_account.customer_id,
    'qualifyingOrderCount', v_account.qualifying_order_count,
    'tier', v_account.tier
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.exclude_loyalty_order_refund_atomic(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.exclude_loyalty_order_refund_atomic(uuid, text) TO service_role;

-- =============================================================================
-- 2. QA-122: Credit Note Linking Columns & Idempotent Atomic Issuance RPC
-- =============================================================================
ALTER TABLE public.credit_notes
  ADD COLUMN IF NOT EXISTS return_id uuid REFERENCES public.return_requests(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS refund_id text,
  ADD COLUMN IF NOT EXISTS invoice_number text;

CREATE UNIQUE INDEX IF NOT EXISTS uq_credit_notes_refund_id
  ON public.credit_notes (refund_id)
  WHERE refund_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public.issue_credit_note_atomic(
  p_order_id uuid,
  p_return_id uuid,
  p_refund_id text,
  p_credit_note_number text,
  p_taxable_reversal_paise bigint,
  p_cgst_reversal_paise bigint,
  p_sgst_reversal_paise bigint,
  p_igst_reversal_paise bigint
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $function$
DECLARE
  v_order public.orders%ROWTYPE;
  v_existing public.credit_notes%ROWTYPE;
  v_created public.credit_notes%ROWTYPE;
  v_refund_id text := NULLIF(pg_catalog.btrim(p_refund_id), '');
BEGIN
  IF v_refund_id IS NOT NULL THEN
    SELECT * INTO v_existing
      FROM public.credit_notes
     WHERE refund_id = v_refund_id
     LIMIT 1;
    IF FOUND THEN
      RETURN pg_catalog.jsonb_build_object(
        'created', false,
        'replayed', true,
        'creditNote', pg_catalog.to_jsonb(v_existing)
      );
    END IF;
  END IF;

  SELECT * INTO v_order
    FROM public.orders
   WHERE id = p_order_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'order_not_found';
  END IF;

  INSERT INTO public.credit_notes (
    credit_note_number,
    order_id,
    return_id,
    refund_id,
    invoice_number,
    taxable_reversal_paise,
    cgst_reversal_paise,
    sgst_reversal_paise,
    igst_reversal_paise
  )
  VALUES (
    pg_catalog.btrim(p_credit_note_number),
    p_order_id,
    p_return_id,
    v_refund_id,
    v_order.invoice_number,
    GREATEST(0, COALESCE(p_taxable_reversal_paise, 0)),
    GREATEST(0, COALESCE(p_cgst_reversal_paise, 0)),
    GREATEST(0, COALESCE(p_sgst_reversal_paise, 0)),
    GREATEST(0, COALESCE(p_igst_reversal_paise, 0))
  )
  RETURNING * INTO v_created;

  RETURN pg_catalog.jsonb_build_object(
    'created', true,
    'replayed', false,
    'creditNote', pg_catalog.to_jsonb(v_created)
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.issue_credit_note_atomic(uuid, uuid, text, text, bigint, bigint, bigint, bigint) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.issue_credit_note_atomic(uuid, uuid, text, text, bigint, bigint, bigint, bigint) TO service_role;

COMMIT;
