-- VIDEYA Migration 0012: Fix p_customer_id type mismatch on customer order read RPCs
-- Root cause: orders.customer_id and customers.id are TEXT (supporting IDs like 'cust-qa-01'),
-- while get_customer_order_detail and list_customer_orders declared p_customer_id as UUID
-- even though both already compared o.customer_id = p_customer_id::text.
-- Security preserved: SECURITY DEFINER, fixed search_path, REVOKE from PUBLIC/anon/authenticated,
-- GRANT EXECUTE strictly to service_role.

BEGIN;

DROP FUNCTION IF EXISTS public.get_customer_order_detail(text, uuid);
CREATE OR REPLACE FUNCTION public.get_customer_order_detail(p_order_ref text, p_customer_id text)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $function$
DECLARE
  v_ref      text := pg_catalog.btrim(COALESCE(p_order_ref, ''));
  v_cust_id  text := pg_catalog.btrim(COALESCE(p_customer_id, ''));
  v_order_id uuid;
BEGIN
  IF v_ref = '' OR v_cust_id = '' THEN
    RETURN NULL;
  END IF;

  SELECT o.id
    INTO v_order_id
    FROM public.orders o
   WHERE o.customer_id = v_cust_id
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
$function$;

REVOKE ALL ON FUNCTION public.get_customer_order_detail(text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_customer_order_detail(text, text) TO service_role;

DROP FUNCTION IF EXISTS public.list_customer_orders(uuid);
CREATE OR REPLACE FUNCTION public.list_customer_orders(p_customer_id text)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $function$
DECLARE
  v_cust_id text := pg_catalog.btrim(COALESCE(p_customer_id, ''));
  v_orders  jsonb;
BEGIN
  IF v_cust_id = '' THEN
    RETURN '[]'::jsonb;
  END IF;

  SELECT COALESCE(
    pg_catalog.jsonb_agg(public._build_order_record_jsonb(o.id) ORDER BY o.created_at DESC, o.id DESC),
    '[]'::jsonb
  )
    INTO v_orders
    FROM public.orders o
   WHERE o.customer_id = v_cust_id;

  RETURN v_orders;
END;
$function$;

REVOKE ALL ON FUNCTION public.list_customer_orders(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.list_customer_orders(text) TO service_role;

COMMIT;
