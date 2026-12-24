-- Migration: 202612240017_dashboard_rpc_trends_bestselling_alignment.sql
-- Purpose: Align daily trends, return_refund_days, and bestSelling predicates
-- in admin_load_dashboard_snapshot_ist() to o.payment_status IN ('paid', 'refunded').
-- Additive forward migration; does not alter historical migrations or data.

CREATE OR REPLACE FUNCTION public.admin_load_dashboard_snapshot_ist(p_today_ist date, p_start_date_ist date, p_end_date_ist date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  v_start_utc             timestamptz;
  v_end_utc               timestamptz;
  v_total_orders          integer := 0;
  v_pending_orders        integer := 0;
  v_confirmed_orders      integer := 0;
  v_shipped_orders        integer := 0;
  v_delivered_orders      integer := 0;
  v_cancelled_orders      integer := 0;
  v_gross_sales_paise     bigint := 0;
  v_order_rev_paise       bigint := 0;
  v_return_refunds_paise  bigint := 0;
  v_net_revenue_paise     bigint := 0;
  v_active_products       integer := 0;
  v_low_stock_variants    integer := 0;
  v_oos_variants          integer := 0;
  v_low_stock_alerts      jsonb := '[]'::jsonb;
  v_active_preorders      integer := 0;
  v_upcoming_drops        integer := 0;
  v_live_drops            integer := 0;
  v_active_order_count    integer := 0;
  v_missing_cogs_count    integer := 0;
  v_cogs_paise            bigint := 0;
  v_cogs_complete         boolean := false;
  v_expense_count         integer := 0;
  v_incomplete_exp_count  integer := 0;
  v_shipping_paise        bigint := 0;
  v_other_exp_paise       bigint := 0;
  v_expenses_complete     boolean := false;
  v_product_cost_inr      numeric;
  v_shipping_cost_inr     numeric;
  v_other_expenses_inr    numeric;
  v_est_gross_profit_inr  numeric;
  v_coverage_note         text;
  v_trends_json           jsonb := '[]'::jsonb;
  v_best_selling_json     jsonb := '[]'::jsonb;
BEGIN
  IF p_today_ist IS NULL OR p_start_date_ist IS NULL OR p_end_date_ist IS NULL OR p_end_date_ist < p_start_date_ist THEN
    RAISE EXCEPTION 'invalid_ist_date_range' USING ERRCODE = '22023';
  END IF;

  v_start_utc := (p_start_date_ist::timestamp AT TIME ZONE 'Asia/Kolkata');
  v_end_utc := ((p_end_date_ist + 1)::timestamp AT TIME ZONE 'Asia/Kolkata');

  -- 1. Order metrics + order_refunds within exact IST window
  SELECT COUNT(*)::integer,
         COUNT(*) FILTER (WHERE o.order_status = 'payment_pending')::integer,
         COUNT(*) FILTER (WHERE o.order_status = 'confirmed')::integer,
         COUNT(*) FILTER (WHERE o.order_status = 'shipped')::integer,
         COUNT(*) FILTER (WHERE o.order_status = 'delivered')::integer,
         COUNT(*) FILTER (WHERE o.order_status = 'cancelled')::integer,
         COALESCE(SUM(COALESCE(g.product_subtotal_paise, 0)) FILTER (WHERE o.order_status NOT IN ('cancelled', 'failed') AND o.payment_status IN ('paid', 'refunded')), 0)::bigint,
         COALESCE(SUM(GREATEST(0::bigint, COALESCE(g.final_payable_paise, 0) - COALESCE(rf.refunded_paise, 0))) FILTER (WHERE o.order_status NOT IN ('cancelled', 'failed') AND o.payment_status IN ('paid', 'refunded')), 0)::bigint
    INTO v_total_orders,
         v_pending_orders,
         v_confirmed_orders,
         v_shipped_orders,
         v_delivered_orders,
         v_cancelled_orders,
         v_gross_sales_paise,
         v_order_rev_paise
    FROM public.orders o
    LEFT JOIN public.gst_tax_breakdowns g ON g.order_id = o.id
    LEFT JOIN (
      SELECT r.order_id,
             SUM(r.amount_paise)::bigint AS refunded_paise
        FROM public.order_refunds r
       WHERE r.status = 'completed'
       GROUP BY r.order_id
    ) rf ON rf.order_id = o.id
   WHERE o.created_at >= v_start_utc
     AND o.created_at < v_end_utc;

  -- Deduct completed return_refunds confirmed inside the requested IST window (distinct from order_refunds).
  SELECT COALESCE(SUM(rrf.total_refund_paise), 0)::bigint
    INTO v_return_refunds_paise
    FROM public.return_refunds rrf
    JOIN public.orders ro ON ro.id = rrf.order_id
   WHERE rrf.status = 'completed'
     AND rrf.confirmed_at_ist IS NOT NULL
     AND rrf.confirmed_at_ist >= v_start_utc
     AND rrf.confirmed_at_ist < v_end_utc
     AND ro.order_status NOT IN ('cancelled', 'failed');

  v_net_revenue_paise := GREATEST(0::bigint, COALESCE(v_order_rev_paise, 0) - COALESCE(v_return_refunds_paise, 0));

  -- 2. Catalog & low-stock metrics (NEVER accesses cost_price_inr)
  SELECT COUNT(*)::integer
    INTO v_active_products
    FROM public.products p
   WHERE p.status = 'published';

  SELECT COUNT(*) FILTER (WHERE pv.stock_qty > 0 AND pv.stock_qty <= pv.low_stock_threshold)::integer,
         COUNT(*) FILTER (WHERE pv.stock_qty = 0)::integer
    INTO v_low_stock_variants,
         v_oos_variants
    FROM public.product_variants pv;

  SELECT COALESCE(
    pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object(
        'productId', sub.product_id,
        'productName', sub.product_name,
        'variantId', sub.variant_id,
        'sku', sub.sku,
        'size', sub.size,
        'stockQty', sub.stock_qty,
        'lowStockThreshold', sub.low_stock_threshold,
        'status', CASE WHEN sub.stock_qty <= 0 THEN 'out_of_stock' ELSE 'low_stock' END
      )
      ORDER BY sub.stock_qty ASC, sub.sku ASC, sub.variant_id ASC
    ),
    '[]'::jsonb
  )
    INTO v_low_stock_alerts
    FROM (
      SELECT pv.product_id,
             p.title AS product_name,
             pv.id AS variant_id,
             pv.sku,
             pv.size,
             pv.stock_qty,
             pv.low_stock_threshold
        FROM public.product_variants pv
        JOIN public.products p ON p.id = pv.product_id
       WHERE pv.stock_qty <= pv.low_stock_threshold
       ORDER BY pv.stock_qty ASC, pv.sku ASC, pv.id ASC
       LIMIT 50
    ) sub;

  -- 3. Campaign & Drop metrics aligned with runtime phases ('upcoming', 'live') and enabled=true
  SELECT COUNT(*)::integer
    INTO v_active_preorders
    FROM public.pre_order_campaigns pc
   WHERE pc.enabled = true;

  SELECT COUNT(*) FILTER (WHERE ds.phase = 'upcoming')::integer,
         COUNT(*) FILTER (WHERE ds.phase = 'live')::integer
    INTO v_upcoming_drops,
         v_live_drops
    FROM public.drop_schedules ds;

  -- 4. COGS & Operating Expense completeness with strict NULL preservation
  SELECT COUNT(DISTINCT o.id)::integer,
         COUNT(oi.id) FILTER (WHERE cs.unit_cost_paise IS NULL)::integer,
         COALESCE(SUM(cs.unit_cost_paise * oi.quantity) FILTER (WHERE cs.unit_cost_paise IS NOT NULL), 0)::bigint
    INTO v_active_order_count,
         v_missing_cogs_count,
         v_cogs_paise
    FROM public.orders o
    LEFT JOIN public.order_items oi ON oi.order_id = o.id
    LEFT JOIN public.order_item_cost_snapshots cs ON cs.order_item_id = oi.id
   WHERE o.created_at >= v_start_utc
     AND o.created_at < v_end_utc
     AND o.order_status NOT IN ('cancelled', 'failed');

  v_cogs_complete := (v_active_order_count > 0 AND v_missing_cogs_count = 0);

  SELECT COUNT(*)::integer,
         COUNT(*) FILTER (WHERE fe.amount_paise IS NULL OR fe.recording_status <> 'Recorded')::integer,
         COALESCE(SUM(fe.amount_paise) FILTER (WHERE fe.category = 'courier_shiprocket' AND fe.amount_paise IS NOT NULL), 0)::bigint,
         COALESCE(SUM(fe.amount_paise) FILTER (WHERE fe.category <> 'courier_shiprocket' AND fe.amount_paise IS NOT NULL), 0)::bigint
    INTO v_expense_count,
         v_incomplete_exp_count,
         v_shipping_paise,
         v_other_exp_paise
    FROM public.financial_expenses fe
   WHERE fe.expense_date_ist >= p_start_date_ist
     AND fe.expense_date_ist <= p_end_date_ist;

  v_expenses_complete := (v_expense_count > 0 AND v_incomplete_exp_count = 0);

  IF v_cogs_complete THEN
    v_product_cost_inr := ROUND((v_cogs_paise::numeric) / 100.0, 2);
  ELSE
    v_product_cost_inr := NULL;
  END IF;

  IF v_expenses_complete THEN
    v_shipping_cost_inr := ROUND((v_shipping_paise::numeric) / 100.0, 2);
    v_other_expenses_inr := ROUND((v_other_exp_paise::numeric) / 100.0, 2);
  ELSE
    v_shipping_cost_inr := NULL;
    v_other_expenses_inr := NULL;
  END IF;

  IF v_cogs_complete AND v_expenses_complete THEN
    v_est_gross_profit_inr := ROUND(
      ((v_net_revenue_paise - v_cogs_paise - v_shipping_paise - v_other_exp_paise)::numeric) / 100.0,
      2
    );
    v_coverage_note := 'Full COGS and expense reconciliation available.';
  ELSE
    v_est_gross_profit_inr := NULL;
    v_coverage_note := 'Cost/profit metrics pending complete COGS & expense reconciliation.';
  END IF;

  -- 5. Daily IST Trends integrating completed return_refunds by confirmed_at_ist
  WITH order_days AS (
    SELECT pg_catalog.to_char(o.created_at AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD') AS ist_day,
           COUNT(*)::integer AS orders_count,
           COALESCE(SUM(GREATEST(0::bigint, COALESCE(g.final_payable_paise, 0) - COALESCE(rf.refunded_paise, 0))), 0)::bigint AS rev_paise
      FROM public.orders o
      LEFT JOIN public.gst_tax_breakdowns g ON g.order_id = o.id
      LEFT JOIN (
        SELECT r.order_id,
               SUM(r.amount_paise)::bigint AS refunded_paise
          FROM public.order_refunds r
         WHERE r.status = 'completed'
         GROUP BY r.order_id
      ) rf ON rf.order_id = o.id
     WHERE o.created_at >= v_start_utc
       AND o.created_at < v_end_utc
       AND o.order_status NOT IN ('cancelled', 'failed')
       AND o.payment_status IN ('paid', 'refunded')
     GROUP BY pg_catalog.to_char(o.created_at AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD')
  ),
  ret_refund_days AS (
    SELECT pg_catalog.to_char(rrf.confirmed_at_ist AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD') AS ist_day,
           COALESCE(SUM(rrf.total_refund_paise), 0)::bigint AS ret_refund_paise
      FROM public.return_refunds rrf
      JOIN public.orders ro ON ro.id = rrf.order_id
     WHERE rrf.status = 'completed'
       AND rrf.confirmed_at_ist IS NOT NULL
       AND rrf.confirmed_at_ist >= v_start_utc
       AND rrf.confirmed_at_ist < v_end_utc
       AND ro.order_status NOT IN ('cancelled', 'failed')
       AND ro.payment_status IN ('paid', 'refunded')
     GROUP BY pg_catalog.to_char(rrf.confirmed_at_ist AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD')
  ),
  combined_days AS (
    SELECT COALESCE(od.ist_day, rd.ist_day) AS ist_day,
           COALESCE(od.orders_count, 0)::integer AS orders_count,
           GREATEST(0::bigint, COALESCE(od.rev_paise, 0) - COALESCE(rd.ret_refund_paise, 0))::bigint AS net_rev_paise
      FROM order_days od
      FULL OUTER JOIN ret_refund_days rd
        ON rd.ist_day = od.ist_day
  )
  SELECT COALESCE(
    pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object(
        'label', c.ist_day,
        'ordersCount', c.orders_count,
        'revenueInr', ROUND((c.net_rev_paise::numeric) / 100.0, 2)
      )
      ORDER BY c.ist_day ASC
    ),
    '[]'::jsonb
  )
    INTO v_trends_json
    FROM combined_days c;

  -- 6. Best-selling products within IST range
  SELECT COALESCE(
    pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object(
        'productId', b.product_id,
        'name', b.name,
        'skuPrefix', b.sku_prefix,
        'unitsSold', b.units_sold,
        'revenueInr', ROUND((b.rev_paise::numeric) / 100.0, 2)
      )
      ORDER BY b.rev_paise DESC, b.units_sold DESC, b.product_id ASC
    ),
    '[]'::jsonb
  )
    INTO v_best_selling_json
    FROM (
      SELECT oi.product_id,
             COALESCE(MAX(p.title), MAX(oi.title)) AS name,
             COALESCE(MAX(p.sku_prefix), MAX(oi.sku)) AS sku_prefix,
             SUM(oi.quantity)::integer AS units_sold,
             SUM(oi.line_total_with_tax_paise)::bigint AS rev_paise
        FROM public.orders o
        JOIN public.order_items oi ON oi.order_id = o.id
        LEFT JOIN public.products p ON p.id = oi.product_id
       WHERE o.created_at >= v_start_utc
         AND o.created_at < v_end_utc
         AND o.order_status NOT IN ('cancelled', 'failed')
         AND o.payment_status IN ('paid', 'refunded')
       GROUP BY oi.product_id
       ORDER BY SUM(oi.line_total_with_tax_paise) DESC, SUM(oi.quantity) DESC, oi.product_id ASC
       LIMIT 10
    ) b;

  RETURN pg_catalog.jsonb_build_object(
    'orderMetrics', pg_catalog.jsonb_build_object(
      'totalOrders', v_total_orders,
      'pendingOrders', v_pending_orders,
      'confirmedOrders', v_confirmed_orders,
      'shippedOrders', v_shipped_orders,
      'deliveredOrders', v_delivered_orders,
      'cancelledOrders', v_cancelled_orders,
      'grossSalesInr', ROUND((v_gross_sales_paise::numeric) / 100.0, 2),
      'netRevenueInr', ROUND((v_net_revenue_paise::numeric) / 100.0, 2)
    ),
    'catalogMetrics', pg_catalog.jsonb_build_object(
      'activeProducts', v_active_products,
      'lowStockVariants', v_low_stock_variants,
      'outOfStockVariants', v_oos_variants,
      'lowStockAlerts', v_low_stock_alerts
    ),
    'campaignMetrics', pg_catalog.jsonb_build_object(
      'activePreOrders', v_active_preorders,
      'upcomingDrops', v_upcoming_drops,
      'liveDrops', v_live_drops
    ),
    'financialCosts', pg_catalog.jsonb_build_object(
      'cogsComplete', v_cogs_complete,
      'expensesComplete', v_expenses_complete,
      'productCostInr', v_product_cost_inr,
      'shippingCostInr', v_shipping_cost_inr,
      'otherExpensesInr', v_other_expenses_inr,
      'estimatedGrossProfitInr', v_est_gross_profit_inr,
      'costCoverageNote', v_coverage_note
    ),
    'trends', v_trends_json,
    'bestSelling', v_best_selling_json
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.admin_load_dashboard_snapshot_ist(date, date, date) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_load_dashboard_snapshot_ist(date, date, date) TO service_role;
