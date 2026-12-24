-- Migration: 202612240019_finance_authoritative_payment_ledger.sql
-- Purpose: Expose verified capturedPaise per order from public.payment_transactions
-- (status IN ('paid', 'refunded')) so finance overview never relies solely on order.payment_status.
-- Additive forward migration; does not rewrite historical migrations 0001-0017.

CREATE OR REPLACE FUNCTION public.admin_load_finance_dataset_ist(p_start_date_ist date, p_end_date_ist date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
  v_start_utc               timestamptz;
  v_end_utc                 timestamptz;
  v_days                    integer;
  v_prev_start_utc          timestamptz;
  v_prev_end_utc            timestamptz;
  v_return_qty_by_item      jsonb := '{}'::jsonb;
  v_return_refund_by_ord    jsonb := '{}'::jsonb;
  v_orders_json             jsonb;
  v_credit_notes_json       jsonb;
  v_expenses_json           jsonb;
  v_prev_summary_json       jsonb;
  v_prev_active_count       integer;
  v_prev_gross_paise        bigint;
  v_prev_discounts_paise    bigint;
  v_prev_fees_paise         bigint;
  v_prev_order_ref_paise    bigint;
  v_prev_ret_ref_paise      bigint;
  v_prev_refunds_paise      bigint;
  v_prev_net_sales_paise    bigint;
  v_prev_net_rev_paise      bigint;
BEGIN
  IF p_start_date_ist IS NULL OR p_end_date_ist IS NULL OR p_end_date_ist < p_start_date_ist THEN
    RAISE EXCEPTION 'invalid_ist_date_range' USING ERRCODE = '22023';
  END IF;

  -- Exact Asia/Kolkata midnight boundaries converted to half-open UTC interval [start, end).
  v_start_utc := (p_start_date_ist::timestamp AT TIME ZONE 'Asia/Kolkata');
  v_end_utc := ((p_end_date_ist + 1)::timestamp AT TIME ZONE 'Asia/Kolkata');
  v_days := (p_end_date_ist - p_start_date_ist) + 1;
  v_prev_start_utc := ((p_start_date_ist - v_days)::timestamp AT TIME ZONE 'Asia/Kolkata');
  v_prev_end_utc := v_start_utc;

  SELECT COALESCE(pg_catalog.jsonb_object_agg(s.order_item_id::text, s.qty), '{}'::jsonb)
    INTO v_return_qty_by_item
    FROM (
      SELECT ri.order_item_id,
             SUM(ri.restockable_passed_qty + ri.defect_claim_passed_qty)::integer AS qty
        FROM public.return_items ri
        JOIN public.return_requests rr ON rr.id = ri.return_id
        JOIN public.orders o ON o.id = rr.order_id
       WHERE rr.status IN ('Inspection Passed', 'Refund Pending', 'Refunded', 'Closed')
         AND o.created_at >= v_start_utc
         AND o.created_at < v_end_utc
       GROUP BY ri.order_item_id
    ) s;

  -- Completed return refunds filtered strictly by confirmed_at_ist inside requested IST window.
  SELECT COALESCE(pg_catalog.jsonb_object_agg(s.order_id::text, s.amt), '{}'::jsonb)
    INTO v_return_refund_by_ord
    FROM (
      SELECT rrf.order_id,
             SUM(rrf.total_refund_paise)::bigint AS amt
        FROM public.return_refunds rrf
        JOIN public.orders o ON o.id = rrf.order_id
       WHERE rrf.status = 'completed'
         AND rrf.confirmed_at_ist IS NOT NULL
         AND rrf.confirmed_at_ist >= v_start_utc
         AND rrf.confirmed_at_ist < v_end_utc
         AND o.created_at >= v_start_utc
         AND o.created_at < v_end_utc
       GROUP BY rrf.order_id
    ) s;

  SELECT COALESCE(
    pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object(
        'orderId', o.id::text,
        'orderNumber', o.order_number,
        'createdAt', public._format_iso_utc(o.created_at),
        'customerName', COALESCE(oa.full_name, 'Customer'),
        'orderStatus', o.order_status,
        'paymentStatus', o.payment_status,
        'paymentMethod', o.payment_method,
        'productSubtotalPaise', COALESCE(g.product_subtotal_paise, 0),
        'productDiscountPaise', COALESCE(g.product_discount_paise, 0),
        'couponDiscountPaise', COALESCE(g.coupon_discount_paise, 0),
        'deliveryFeePaise', COALESCE(g.delivery_fee_paise, 0),
        'packagingFeePaise', COALESCE(g.packaging_fee_paise, 0),
        'otherFeePaise', COALESCE(g.other_fee_paise, 0),
        'taxableAmountPaise', CASE WHEN g.id IS NOT NULL THEN g.taxable_amount_paise ELSE NULL END,
        'cgstPaise', CASE WHEN g.id IS NOT NULL THEN g.cgst_paise ELSE NULL END,
        'sgstPaise', CASE WHEN g.id IS NOT NULL THEN g.sgst_paise ELSE NULL END,
        'igstPaise', CASE WHEN g.id IS NOT NULL THEN g.igst_paise ELSE NULL END,
        'refundedPaise', COALESCE(rf.refunded_paise, 0) + COALESCE((v_return_refund_by_ord->>(o.id::text))::bigint, 0),
        'finalPayablePaise', COALESCE(g.final_payable_paise, 0),
        'capturedPaise', COALESCE(pt.captured_paise, 0),
        'gstSnapshotVerified', (g.id IS NOT NULL),
        'actualCourierExpensePaise', ce.courier_expense_paise,
        'items', COALESCE(it.items_json, '[]'::jsonb)
      )
      ORDER BY o.created_at ASC, o.id ASC
    ),
    '[]'::jsonb
  )
    INTO v_orders_json
    FROM public.orders o
    LEFT JOIN public.order_address_snapshots oa
      ON oa.order_id = o.id
    LEFT JOIN public.gst_tax_breakdowns g
      ON g.order_id = o.id
    LEFT JOIN (
      SELECT t.order_id,
             SUM(t.amount_paise)::bigint AS captured_paise
        FROM public.payment_transactions t
       WHERE t.status IN ('paid', 'refunded')
       GROUP BY t.order_id
    ) pt ON pt.order_id = o.id
    LEFT JOIN (
      SELECT r.order_id,
             SUM(r.amount_paise)::bigint AS refunded_paise
        FROM public.order_refunds r
       WHERE r.status = 'completed'
       GROUP BY r.order_id
    ) rf
      ON rf.order_id = o.id
    LEFT JOIN LATERAL (
      SELECT CASE
               WHEN COUNT(*) = 0 THEN NULL::bigint
               WHEN BOOL_OR(fe.amount_paise IS NULL OR fe.recording_status <> 'Recorded') THEN NULL::bigint
               ELSE SUM(fe.amount_paise)::bigint
             END AS courier_expense_paise
        FROM public.financial_expenses fe
       WHERE fe.category = 'courier_shiprocket'
         AND fe.reference_id IN (o.id::text, o.order_number)
    ) ce
      ON true
    LEFT JOIN LATERAL (
      SELECT pg_catalog.jsonb_agg(
        pg_catalog.jsonb_build_object(
          'productId', oi.product_id,
          'name', oi.title,
          'skuPrefix', COALESCE(p.sku_prefix, oi.sku),
          'category', p.category,
          'imageUrl', img.url,
          'quantity', oi.quantity,
          'grossSalesPaise', (oi.unit_mrp_paise * oi.quantity),
          'discountsPaise', ((oi.unit_discount_paise * oi.quantity) + oi.coupon_discount_allocated_paise),
          'netSalesPaise', oi.net_line_amount_paise,
          'gstPaise', oi.total_tax_paise,
          'unitCostPaise', cs.unit_cost_paise,
          'returnQty', COALESCE((v_return_qty_by_item->>(oi.id::text))::integer, 0)
        )
        ORDER BY oi.created_at ASC, oi.id ASC
      ) AS items_json
        FROM public.order_items oi
        LEFT JOIN public.products p
          ON p.id = oi.product_id
        LEFT JOIN public.order_item_cost_snapshots cs
          ON cs.order_item_id = oi.id
        LEFT JOIN LATERAL (
          SELECT pi.url
            FROM public.product_images pi
           WHERE pi.product_id = oi.product_id
             AND pi.url IS NOT NULL
           ORDER BY pi.is_primary DESC, pi.sort_order ASC, pi.created_at ASC
           LIMIT 1
        ) img
          ON true
       WHERE oi.order_id = o.id
    ) it
      ON true
   WHERE o.created_at >= v_start_utc
     AND o.created_at < v_end_utc;

  SELECT COALESCE(
    pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object(
        'id', cn.id::text,
        'creditNoteNumber', cn.credit_note_number,
        'orderId', cn.order_id::text,
        'taxableReversalPaise', cn.taxable_reversal_paise,
        'cgstReversalPaise', cn.cgst_reversal_paise,
        'sgstReversalPaise', cn.sgst_reversal_paise,
        'igstReversalPaise', cn.igst_reversal_paise,
        'issuedAt', public._format_iso_utc(cn.issued_at)
      )
      ORDER BY cn.issued_at ASC, cn.id ASC
    ),
    '[]'::jsonb
  )
    INTO v_credit_notes_json
    FROM public.credit_notes cn
   WHERE cn.issued_at >= v_start_utc
     AND cn.issued_at < v_end_utc;

  SELECT COALESCE(
    pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object(
        'id', fe.id::text,
        'expenseDateIst', pg_catalog.to_char(fe.expense_date_ist, 'YYYY-MM-DD'),
        'category', fe.category,
        'amountPaise', fe.amount_paise,
        'source', fe.source,
        'recordingStatus', fe.recording_status,
        'referenceId', fe.reference_id,
        'explanation', fe.explanation,
        'createdByAdminId', fe.created_by_admin_id,
        'createdAt', public._format_iso_utc(fe.created_at)
      )
      ORDER BY fe.expense_date_ist DESC, fe.created_at DESC, fe.id ASC
    ),
    '[]'::jsonb
  )
    INTO v_expenses_json
    FROM public.financial_expenses fe
   WHERE fe.expense_date_ist >= p_start_date_ist
     AND fe.expense_date_ist <= p_end_date_ist;

  -- Immediately preceding equal-length IST period: include distinct order_refunds AND
  -- completed return_refunds whose confirmed_at_ist falls inside [v_prev_start_utc, v_prev_end_utc).
  SELECT COUNT(*) FILTER (WHERE o.order_status <> 'failed')::integer,
         COALESCE(SUM(COALESCE(g.product_subtotal_paise, 0)) FILTER (WHERE o.order_status NOT IN ('failed', 'cancelled') AND o.payment_status IN ('paid', 'refunded')), 0)::bigint,
         COALESCE(SUM(COALESCE(g.product_discount_paise, 0) + COALESCE(g.coupon_discount_paise, 0)) FILTER (WHERE o.order_status NOT IN ('failed', 'cancelled') AND o.payment_status IN ('paid', 'refunded')), 0)::bigint,
         COALESCE(SUM(COALESCE(g.delivery_fee_paise, 0) + COALESCE(g.packaging_fee_paise, 0) + COALESCE(g.other_fee_paise, 0)) FILTER (WHERE o.order_status NOT IN ('failed', 'cancelled') AND o.payment_status IN ('paid', 'refunded')), 0)::bigint,
         COALESCE(SUM(COALESCE(rf.refunded_paise, 0)) FILTER (WHERE o.order_status NOT IN ('failed', 'cancelled') AND o.payment_status IN ('paid', 'refunded')), 0)::bigint
    INTO v_prev_active_count,
         v_prev_gross_paise,
         v_prev_discounts_paise,
         v_prev_fees_paise,
         v_prev_order_ref_paise
    FROM public.orders o
    LEFT JOIN public.gst_tax_breakdowns g ON g.order_id = o.id
    LEFT JOIN (
      SELECT r.order_id,
             SUM(r.amount_paise)::bigint AS refunded_paise
        FROM public.order_refunds r
       WHERE r.status = 'completed'
       GROUP BY r.order_id
    ) rf ON rf.order_id = o.id
   WHERE o.created_at >= v_prev_start_utc
     AND o.created_at < v_prev_end_utc;

  SELECT COALESCE(SUM(rrf.total_refund_paise), 0)::bigint
    INTO v_prev_ret_ref_paise
    FROM public.return_refunds rrf
    JOIN public.orders ro ON ro.id = rrf.order_id
   WHERE rrf.status = 'completed'
     AND rrf.confirmed_at_ist IS NOT NULL
     AND rrf.confirmed_at_ist >= v_prev_start_utc
     AND rrf.confirmed_at_ist < v_prev_end_utc
     AND ro.order_status NOT IN ('failed', 'cancelled')
       AND ro.payment_status IN ('paid', 'refunded');

  v_prev_refunds_paise := COALESCE(v_prev_order_ref_paise, 0) + COALESCE(v_prev_ret_ref_paise, 0);

  IF COALESCE(v_prev_active_count, 0) = 0 THEN
    v_prev_summary_json := pg_catalog.jsonb_build_object(
      'grossProductSalesPaise', NULL,
      'netProductSalesPaise', NULL,
      'netRevenuePaise', NULL,
      'totalOrders', NULL
    );
  ELSE
    v_prev_net_sales_paise := GREATEST(0::bigint, v_prev_gross_paise - v_prev_discounts_paise);
    v_prev_net_rev_paise := GREATEST(0::bigint, v_prev_net_sales_paise + v_prev_fees_paise - v_prev_refunds_paise);
    v_prev_summary_json := pg_catalog.jsonb_build_object(
      'grossProductSalesPaise', v_prev_gross_paise,
      'netProductSalesPaise', v_prev_net_sales_paise,
      'netRevenuePaise', v_prev_net_rev_paise,
      'totalOrders', v_prev_active_count
    );
  END IF;

  RETURN pg_catalog.jsonb_build_object(
    'orders', v_orders_json,
    'creditNotes', v_credit_notes_json,
    'expenses', v_expenses_json,
    'previousPeriodSummary', v_prev_summary_json
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.admin_load_finance_dataset_ist(date, date) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_load_finance_dataset_ist(date, date) TO service_role;
