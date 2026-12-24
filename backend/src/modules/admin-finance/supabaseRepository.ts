import crypto from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { InternalServerError, ServiceUnavailableError } from '../../utils/errors.js';
import type { ResolvedIstDateRange } from '../../utils/ist.js';
import type { GarmentCategory } from '../catalog/types.js';
import type { AdminFinanceRepositoryPort, CreateFinancialExpenseInput } from './ports.js';
import type {
  CreditNoteRecord,
  ExpenseCategory,
  FinanceDatasetSnapshot,
  FinancialExpenseRecord,
  OrderFinanceSourceRow,
} from './types.js';

const EXPENSE_SELECT_COLUMNS =
  'id, expense_date_ist, category, amount_paise, source, recording_status, reference_id, explanation, created_by_admin_id, created_at';

function nullableNumber(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  const num = Number(value);
  return Number.isFinite(num) ? num : null;
}

function mapExpenseRow(row: Record<string, unknown>): FinancialExpenseRecord {
  return {
    id: String(row.id),
    expenseDateIst: String(row.expense_date_ist ?? row.expenseDateIst),
    category: (row.category as ExpenseCategory) ?? 'other',
    amountPaise: nullableNumber(row.amount_paise ?? row.amountPaise),
    source: String(row.source ?? ''),
    recordingStatus: (row.recording_status ?? row.recordingStatus ?? 'Recorded') as
      | 'Recorded'
      | 'Partial'
      | 'Pending Reconciliation',
    referenceId:
      row.reference_id !== undefined
        ? row.reference_id === null
          ? null
          : String(row.reference_id)
        : row.referenceId
          ? String(row.referenceId)
          : null,
    explanation: String(row.explanation ?? ''),
    createdByAdminId:
      row.created_by_admin_id !== undefined
        ? row.created_by_admin_id === null
          ? null
          : String(row.created_by_admin_id)
        : row.createdByAdminId
          ? String(row.createdByAdminId)
          : null,
    createdAt: String(row.created_at ?? row.createdAt),
  };
}

function mapOrderFinanceRow(row: Record<string, unknown>): OrderFinanceSourceRow {
  const rawItems = Array.isArray(row.items) ? (row.items as Array<Record<string, unknown>>) : [];
  return {
    orderId: String(row.orderId ?? row.order_id),
    orderNumber: String(row.orderNumber ?? row.order_number),
    createdAt: String(row.createdAt ?? row.created_at),
    customerName: String(row.customerName ?? row.customer_name ?? 'Customer'),
    orderStatus: String(row.orderStatus ?? row.order_status),
    paymentStatus: (row.paymentStatus ?? row.payment_status) as
      | 'paid'
      | 'pending'
      | 'failed'
      | 'refunded'
      | 'refund_required',
    paymentMethod: String(row.paymentMethod ?? row.payment_method),
    productSubtotalPaise: Number(row.productSubtotalPaise ?? row.product_subtotal_paise ?? 0),
    productDiscountPaise: Number(row.productDiscountPaise ?? row.product_discount_paise ?? 0),
    couponDiscountPaise: Number(row.couponDiscountPaise ?? row.coupon_discount_paise ?? 0),
    deliveryFeePaise: Number(row.deliveryFeePaise ?? row.delivery_fee_paise ?? 0),
    packagingFeePaise: Number(row.packagingFeePaise ?? row.packaging_fee_paise ?? 0),
    otherFeePaise: Number(row.otherFeePaise ?? row.other_fee_paise ?? 0),
    taxableAmountPaise: nullableNumber(row.taxableAmountPaise ?? row.taxable_amount_paise),
    cgstPaise: nullableNumber(row.cgstPaise ?? row.cgst_paise),
    sgstPaise: nullableNumber(row.sgstPaise ?? row.sgst_paise),
    igstPaise: nullableNumber(row.igstPaise ?? row.igst_paise),
    refundedPaise: Number(row.refundedPaise ?? row.refunded_paise ?? 0),
    finalPayablePaise: Number(row.finalPayablePaise ?? row.final_payable_paise ?? 0),
    ...(row.capturedPaise !== undefined || row.captured_paise !== undefined
      ? { capturedPaise: Number(row.capturedPaise ?? row.captured_paise ?? 0) }
      : {}),
    gstSnapshotVerified: Boolean(row.gstSnapshotVerified ?? row.gst_snapshot_verified ?? false),
    actualCourierExpensePaise: nullableNumber(
      row.actualCourierExpensePaise ?? row.actual_courier_expense_paise
    ),
    items: rawItems.map((item) => ({
      productId: String(item.productId ?? item.product_id),
      name: String(item.name ?? ''),
      skuPrefix: String(item.skuPrefix ?? item.sku_prefix ?? ''),
      category: (item.category as GarmentCategory) ?? 'sweaters',
      imageUrl:
        item.imageUrl !== undefined
          ? item.imageUrl === null
            ? null
            : String(item.imageUrl)
          : item.image_url
            ? String(item.image_url)
            : null,
      quantity: Number(item.quantity ?? 0),
      grossSalesPaise: Number(item.grossSalesPaise ?? item.gross_sales_paise ?? 0),
      discountsPaise: Number(item.discountsPaise ?? item.discounts_paise ?? 0),
      netSalesPaise: Number(item.netSalesPaise ?? item.net_sales_paise ?? 0),
      gstPaise: nullableNumber(item.gstPaise ?? item.gst_paise),
      // Critical invariant: NEVER coerce missing historical COGS (null) to 0.
      unitCostPaise: nullableNumber(item.unitCostPaise ?? item.unit_cost_paise),
      returnQty: Number(item.returnQty ?? item.return_qty ?? 0),
    })),
  };
}

function mapCreditNoteRow(row: Record<string, unknown>): CreditNoteRecord {
  return {
    id: String(row.id),
    creditNoteNumber: String(row.creditNoteNumber ?? row.credit_note_number),
    orderId: String(row.orderId ?? row.order_id),
    taxableReversalPaise: Number(row.taxableReversalPaise ?? row.taxable_reversal_paise ?? 0),
    cgstReversalPaise: Number(row.cgstReversalPaise ?? row.cgst_reversal_paise ?? 0),
    sgstReversalPaise: Number(row.sgstReversalPaise ?? row.sgst_reversal_paise ?? 0),
    igstReversalPaise: Number(row.igstReversalPaise ?? row.igst_reversal_paise ?? 0),
    issuedAt: String(row.issuedAt ?? row.issued_at),
  };
}

function dbUnavailable(): ServiceUnavailableError {
  return new ServiceUnavailableError(
    'Supabase Admin Selling & GST finance integration is not configured yet.',
    'DATABASE_SERVICE_UNCONFIGURED'
  );
}

export class SupabaseAdminFinanceRepository implements AdminFinanceRepositoryPort {
  constructor(private readonly client: SupabaseClient | null) {}

  isConfigured(): boolean {
    return this.client !== null;
  }

  private ensureClient(): SupabaseClient {
    if (!this.client) throw dbUnavailable();
    return this.client;
  }

  async loadDatasetForRange(range: ResolvedIstDateRange): Promise<FinanceDatasetSnapshot> {
    const db = this.ensureClient();
    const { data, error } = await db.rpc('admin_load_finance_dataset_ist', {
      p_start_date_ist: range.startDateIst,
      p_end_date_ist: range.endDateIst,
    });

    if (error) {
      throw new InternalServerError('Failed to load finance & GST dataset for IST range.');
    }

    const payload = (data ?? {}) as Record<string, unknown>;
    const rawOrders = Array.isArray(payload.orders)
      ? (payload.orders as Array<Record<string, unknown>>)
      : [];
    const rawCreditNotes = Array.isArray(payload.creditNotes ?? payload.credit_notes)
      ? ((payload.creditNotes ?? payload.credit_notes) as Array<Record<string, unknown>>)
      : [];
    const rawExpenses = Array.isArray(payload.expenses)
      ? (payload.expenses as Array<Record<string, unknown>>)
      : [];
    const rawPrev = (payload.previousPeriodSummary ?? payload.previous_period_summary ?? undefined) as
      | Record<string, unknown>
      | undefined;

    return {
      range,
      orders: rawOrders.map(mapOrderFinanceRow),
      creditNotes: rawCreditNotes.map(mapCreditNoteRow),
      expenses: rawExpenses.map(mapExpenseRow),
      ...(rawPrev
        ? {
            previousPeriodSummary: {
              grossProductSalesPaise: nullableNumber(
                rawPrev.grossProductSalesPaise ?? rawPrev.gross_product_sales_paise
              ),
              netProductSalesPaise: nullableNumber(
                rawPrev.netProductSalesPaise ?? rawPrev.net_product_sales_paise
              ),
              netRevenuePaise: nullableNumber(
                rawPrev.netRevenuePaise ?? rawPrev.net_revenue_paise
              ),
              totalOrders: nullableNumber(rawPrev.totalOrders ?? rawPrev.total_orders),
            },
          }
        : {}),
    };
  }

  async listExpenses(range: ResolvedIstDateRange): Promise<FinancialExpenseRecord[]> {
    const db = this.ensureClient();
    const { data, error } = await db
      .from('financial_expenses')
      .select(EXPENSE_SELECT_COLUMNS)
      .gte('expense_date_ist', range.startDateIst)
      .lte('expense_date_ist', range.endDateIst)
      .order('expense_date_ist', { ascending: false })
      .order('created_at', { ascending: false });

    if (error) {
      throw new InternalServerError('Failed to list financial expenses.');
    }
    return ((data ?? []) as Array<Record<string, unknown>>).map(mapExpenseRow);
  }

  async createExpense(input: CreateFinancialExpenseInput): Promise<FinancialExpenseRecord> {
    const db = this.ensureClient();
    const { data, error } = await db
      .from('financial_expenses')
      .insert({
        id: crypto.randomUUID(),
        expense_date_ist: input.expenseDateIst,
        category: input.category,
        amount_paise: input.amountPaise,
        source: input.source,
        recording_status: input.recordingStatus,
        reference_id: input.referenceId ?? null,
        explanation: input.explanation,
        created_by_admin_id: input.createdByAdminId,
        created_at: new Date().toISOString(),
      })
      .select(EXPENSE_SELECT_COLUMNS)
      .single();

    if (error || !data) {
      throw new InternalServerError('Failed to persist financial expense.');
    }
    return mapExpenseRow(data as Record<string, unknown>);
  }
}
