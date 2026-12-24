import { ValidationError } from '../../utils/errors.js';
import { recordAdminMutationLog } from '../../utils/adminAudit.js';
import {
  getIstMonthKey,
  getIstWeekKey,
  parseIstDateStartUtcMs,
  resolveIstDateRange,
  toIstDateString,
  toIstIsoTimestamp,
  type DatePreset,
  type ResolvedIstDateRange,
} from '../../utils/ist.js';
import type { AdminAuditLogRepositoryPort } from '../auth/ports.js';
import type { AdminPermission, AdminStaffRecord } from '../auth/types.js';
import type { AdminFinanceRepositoryPort } from './ports.js';
import type {
  ExpenseCategory,
  ExpenseLineDto,
  FinanceDatasetSnapshot,
  FinanceOverviewMetricsDto,
  FinanceTrendGranularity,
  FinancialExpenseRecord,
  GstPeriodBreakdownDto,
  GstSummarySectionDto,
  OrderFinanceLedgerRowDto,
  ProductFinanceRowDto,
  ProfitWaterfallDto,
  SalesTrendPointDto,
} from './types.js';

function paiseToInr(paise: number): number {
  return Number((Math.round(paise) / 100).toFixed(2));
}

function calcDeltaPercent(currentPaise: number, previousPaise: number | null | undefined): number | null {
  if (previousPaise === null || previousPaise === undefined || previousPaise === 0) {
    return null;
  }
  return Number((((currentPaise - previousPaise) / previousPaise) * 100).toFixed(1));
}

function escapeCsvCell(val: string | number | null | undefined): string {
  if (val === null || val === undefined) return 'INSUFFICIENT_DATA';
  if (typeof val === 'number') {
    return Number.isFinite(val) ? String(val) : 'INSUFFICIENT_DATA';
  }
  let s = String(val);
  // Protect exported spreadsheets from formula injection (=, +, -, @, tab, CR)
  if (/^[=+\-@\t\r]/.test(s)) {
    s = `'${s}`;
  }
  if (s.includes(',') || s.includes('"') || s.includes('\n')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

interface ComputedAggregate {
  grossProductSalesPaise: number;
  totalDiscountsPaise: number;
  netProductSalesPaise: number;
  deliveryFeesCollectedPaise: number;
  packagingFeesCollectedPaise: number;
  otherCustomerChargesPaise: number;
  totalRefundsPaise: number;
  netRevenuePaise: number;
  gstComplete: boolean;
  totalTaxablePaise: number;
  totalCgstPaise: number;
  totalSgstPaise: number;
  totalIgstPaise: number;
  totalGstCollectedPaise: number;
  gstOnCreditNotesPaise: number;
  cogsComplete: boolean;
  totalCogsPaise: number | null;
  expensesComplete: boolean;
  totalOperatingExpensesPaise: number | null;
}

function computeAggregate(dataset: FinanceDatasetSnapshot): ComputedAggregate {
  const activeOrders = dataset.orders.filter((o) => o.orderStatus !== 'failed');

  let grossProductSalesPaise = 0;
  let totalDiscountsPaise = 0;
  let deliveryFeesCollectedPaise = 0;
  let packagingFeesCollectedPaise = 0;
  let otherCustomerChargesPaise = 0;
  let totalRefundsPaise = 0;
  let refundedAgainstIncludedSalesPaise = 0;

  let gstComplete = activeOrders.some((o) => o.orderStatus !== 'cancelled' && o.paymentStatus === 'paid');
  let totalTaxablePaise = 0;
  let totalCgstPaise = 0;
  let totalSgstPaise = 0;
  let totalIgstPaise = 0;

  let cogsComplete = activeOrders.some((o) => o.orderStatus !== 'cancelled' && o.paymentStatus === 'paid');
  let cogsAccPaise = 0;

  for (const order of activeOrders) {
    const isCancelled = order.orderStatus === 'cancelled';
    const isCapturedPaid = order.paymentStatus === 'paid';
    if (!isCancelled && isCapturedPaid) {
      grossProductSalesPaise += order.productSubtotalPaise;
      totalDiscountsPaise += order.productDiscountPaise + order.couponDiscountPaise;
      deliveryFeesCollectedPaise += order.deliveryFeePaise;
      packagingFeesCollectedPaise += order.packagingFeePaise;
      otherCustomerChargesPaise += order.otherFeePaise;
      refundedAgainstIncludedSalesPaise += order.refundedPaise;
    }
    totalRefundsPaise += order.refundedPaise;

    if (!isCancelled && isCapturedPaid) {
      if (
        !order.gstSnapshotVerified ||
        order.taxableAmountPaise === null ||
        order.cgstPaise === null ||
        order.sgstPaise === null ||
        order.igstPaise === null
      ) {
        gstComplete = false;
      } else {
        totalTaxablePaise += order.taxableAmountPaise;
        totalCgstPaise += order.cgstPaise;
        totalSgstPaise += order.sgstPaise;
        totalIgstPaise += order.igstPaise;
      }

      for (const item of order.items) {
        const netUnits = Math.max(0, item.quantity - item.returnQty);
        if (netUnits > 0) {
          if (item.unitCostPaise === null) {
            cogsComplete = false;
          } else {
            cogsAccPaise += item.unitCostPaise * netUnits;
          }
        }
      }
    }
  }

  let gstOnCreditNotesPaise = 0;
  for (const cn of dataset.creditNotes) {
    gstOnCreditNotesPaise += cn.cgstReversalPaise + cn.sgstReversalPaise + cn.igstReversalPaise;
  }

  const netProductSalesPaise = Math.max(0, grossProductSalesPaise - totalDiscountsPaise);
  const netRevenuePaise = Math.max(
    0,
    netProductSalesPaise +
      deliveryFeesCollectedPaise +
      packagingFeesCollectedPaise +
      otherCustomerChargesPaise -
      refundedAgainstIncludedSalesPaise
  );

  const hasExpenses = dataset.expenses.length > 0;
  const anyIncompleteExpense = dataset.expenses.some(
    (e) => e.amountPaise === null || e.recordingStatus !== 'Recorded'
  );
  const expensesComplete = hasExpenses && !anyIncompleteExpense;
  const totalOperatingExpensesPaise = expensesComplete
    ? dataset.expenses.reduce((sum, e) => sum + (e.amountPaise ?? 0), 0)
    : null;

  return {
    grossProductSalesPaise,
    totalDiscountsPaise,
    netProductSalesPaise,
    deliveryFeesCollectedPaise,
    packagingFeesCollectedPaise,
    otherCustomerChargesPaise,
    totalRefundsPaise,
    netRevenuePaise,
    gstComplete,
    totalTaxablePaise,
    totalCgstPaise,
    totalSgstPaise,
    totalIgstPaise,
    totalGstCollectedPaise: totalCgstPaise + totalSgstPaise + totalIgstPaise,
    gstOnCreditNotesPaise,
    cogsComplete,
    totalCogsPaise: cogsComplete ? cogsAccPaise : null,
    expensesComplete,
    totalOperatingExpensesPaise,
  };
}

export class AdminFinanceService {
  constructor(
    private readonly repo: AdminFinanceRepositoryPort,
    private readonly auditRepo: AdminAuditLogRepositoryPort
  ) {}

  private resolveRange(params: { preset?: DatePreset; start?: string; end?: string }): ResolvedIstDateRange {
    return resolveIstDateRange({
      preset: params.preset,
      start: params.start,
      end: params.end,
    });
  }

  async getOverview(
    permissions: AdminPermission[],
    params: { preset?: DatePreset; start?: string; end?: string }
  ): Promise<FinanceOverviewMetricsDto> {
    const range = this.resolveRange(params);
    const dataset = await this.repo.loadDatasetForRange(range);
    const agg = computeAggregate(dataset);
    const canSeeFinancialDetails = permissions.includes('analytics:financial_details');

    const totalCostsComplete = agg.cogsComplete && agg.expensesComplete;
    const totalExpensesPaise = totalCostsComplete
      ? (agg.totalCogsPaise ?? 0) + (agg.totalOperatingExpensesPaise ?? 0)
      : null;

    const estimatedProfitPaise =
      totalCostsComplete && totalExpensesPaise !== null
        ? agg.netRevenuePaise - totalExpensesPaise
        : null;

    const prev = dataset.previousPeriodSummary;
    const activeOrdersCount = dataset.orders.filter((o) => o.orderStatus !== 'failed').length;

    // Separate reconciled metrics distinguishing historical captured payments, completed refunds,
    // outstanding captured-payment refund obligations, and unpaid COD (never counted as collected).
    let recordedCapturedPaise = 0;
    let outstandingRefundObligationsPaise = 0;
    let unpaidCodOrderValuePaise = 0;
    for (const o of dataset.orders) {
      // Authoritative ledger evidence: prefer verified payment_transactions sum (`capturedPaise`)
      // whenever populated by the DB RPC; fall back to order paymentStatus only for unit fixtures.
      const orderCapturedPaise =
        typeof o.capturedPaise === 'number'
          ? o.capturedPaise
          : o.paymentStatus === 'paid' ||
              o.paymentStatus === 'refunded' ||
              o.paymentStatus === 'refund_required'
            ? o.finalPayablePaise
            : 0;
      if (orderCapturedPaise > 0) {
        recordedCapturedPaise += orderCapturedPaise;
      }
      const hasOpenObligation =
        orderCapturedPaise > 0 &&
        (o.paymentStatus === 'refund_required' ||
          o.orderStatus === 'cancelled');
      if (hasOpenObligation) {
        outstandingRefundObligationsPaise += Math.max(0, orderCapturedPaise - o.refundedPaise);
      }
      if (
        o.paymentMethod === 'cod' &&
        o.paymentStatus === 'pending' &&
        o.orderStatus !== 'cancelled' &&
        o.orderStatus !== 'failed'
      ) {
        unpaidCodOrderValuePaise += o.finalPayablePaise;
      }
    }
    const netCapturedPaymentsPaise = Math.max(0, recordedCapturedPaise - agg.totalRefundsPaise);
    const netAfterRefundObligationsPaise = Math.max(
      0,
      netCapturedPaymentsPaise - outstandingRefundObligationsPaise
    );

    return {
      grossProductSalesInr: paiseToInr(agg.grossProductSalesPaise),
      totalDiscountsInr: paiseToInr(agg.totalDiscountsPaise),
      netProductSalesInr: paiseToInr(agg.netProductSalesPaise),
      deliveryFeesCollectedInr: paiseToInr(agg.deliveryFeesCollectedPaise),
      packagingFeesCollectedInr: paiseToInr(agg.packagingFeesCollectedPaise),
      otherCustomerChargesInr: paiseToInr(agg.otherCustomerChargesPaise),
      totalGstInr: agg.gstComplete
        ? paiseToInr(Math.max(0, agg.totalGstCollectedPaise - agg.gstOnCreditNotesPaise))
        : null,
      totalRefundsInr: paiseToInr(agg.totalRefundsPaise),
      netRevenueInr: paiseToInr(agg.netRevenuePaise),
      recordedCapturedPaymentsInr: paiseToInr(recordedCapturedPaise),
      completedRefundsInr: paiseToInr(agg.totalRefundsPaise),
      netCapturedPaymentsInr: paiseToInr(netCapturedPaymentsPaise),
      outstandingRefundObligationsInr: paiseToInr(outstandingRefundObligationsPaise),
      netAfterRefundObligationsInr: paiseToInr(netAfterRefundObligationsPaise),
      unpaidCodOrderValueInr: paiseToInr(unpaidCodOrderValuePaise),
      scopeNote:
        'Active paid order metrics exclude unpaid COD and cancelled/failed orders. Recorded captured payments include historical captures prior to cancellation/refund; net after obligations is NOT bank cash, statutory revenue, or profit.',
      totalExpensesInr:
        canSeeFinancialDetails && totalExpensesPaise !== null ? paiseToInr(totalExpensesPaise) : null,
      estimatedProfitInr:
        canSeeFinancialDetails && estimatedProfitPaise !== null
          ? paiseToInr(estimatedProfitPaise)
          : null,
      deltasPercent: {
        grossProductSales: calcDeltaPercent(agg.grossProductSalesPaise, prev?.grossProductSalesPaise),
        netProductSales: calcDeltaPercent(agg.netProductSalesPaise, prev?.netProductSalesPaise),
        netRevenue: calcDeltaPercent(agg.netRevenuePaise, prev?.netRevenuePaise),
        totalOrders: calcDeltaPercent(activeOrdersCount, prev?.totalOrders),
      },
    };
  }

  async getSalesTrends(
    permissions: AdminPermission[],
    params: { preset?: DatePreset; start?: string; end?: string }
  ): Promise<Record<FinanceTrendGranularity, SalesTrendPointDto[]>> {
    const range = this.resolveRange(params);
    const dataset = await this.repo.loadDatasetForRange(range);
    const canSeeFinancialDetails = permissions.includes('analytics:financial_details');

    const bucketBuild = (
      granularity: FinanceTrendGranularity
    ): SalesTrendPointDto[] => {
      const map = new Map<
        string,
        {
          grossSalesPaise: number;
          discountsPaise: number;
          refundsPaise: number;
          deliveryPaise: number;
          packagingPaise: number;
          otherPaise: number;
          cgstPaise: number;
          sgstPaise: number;
          igstPaise: number;
          gstComplete: boolean;
          cogsPaise: number;
          cogsComplete: boolean;
        }
      >();

      const getKey = (iso: string): string => {
        if (granularity === 'daily') return toIstDateString(Date.parse(iso));
        if (granularity === 'weekly') return `W:${getIstWeekKey(iso)}`;
        if (granularity === 'monthly') return getIstMonthKey(iso);
        return getIstMonthKey(iso).slice(0, 4);
      };

      for (const order of dataset.orders) {
        if (order.orderStatus === 'failed' || order.orderStatus === 'cancelled') continue;
        const isCapturedOrRefunded =
          order.paymentStatus === 'paid' || order.paymentStatus === 'refunded';
        if (!isCapturedOrRefunded) continue;
        const key = getKey(order.createdAt);
        const cur = map.get(key) ?? {
          grossSalesPaise: 0,
          discountsPaise: 0,
          refundsPaise: 0,
          deliveryPaise: 0,
          packagingPaise: 0,
          otherPaise: 0,
          cgstPaise: 0,
          sgstPaise: 0,
          igstPaise: 0,
          gstComplete: true,
          cogsPaise: 0,
          cogsComplete: true,
        };

        cur.grossSalesPaise += order.productSubtotalPaise;
        cur.discountsPaise += order.productDiscountPaise + order.couponDiscountPaise;
        cur.refundsPaise += order.refundedPaise;
        cur.deliveryPaise += order.deliveryFeePaise;
        cur.packagingPaise += order.packagingFeePaise;
        cur.otherPaise += order.otherFeePaise;

        if (!order.gstSnapshotVerified || order.cgstPaise === null || order.sgstPaise === null || order.igstPaise === null) {
          cur.gstComplete = false;
        } else {
          cur.cgstPaise += order.cgstPaise;
          cur.sgstPaise += order.sgstPaise;
          cur.igstPaise += order.igstPaise;
        }

        for (const item of order.items) {
          if (item.unitCostPaise === null) {
            cur.cogsComplete = false;
          } else {
            cur.cogsPaise += item.unitCostPaise * Math.max(0, item.quantity - item.returnQty);
          }
        }

        map.set(key, cur);
      }

      return Array.from(map.entries())
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([label, b]) => {
          const netRevenuePaise =
            b.grossSalesPaise -
            b.discountsPaise +
            b.deliveryPaise +
            b.packagingPaise +
            b.otherPaise -
            b.refundsPaise;
          const profitPaise =
            canSeeFinancialDetails && b.cogsComplete ? netRevenuePaise - b.cogsPaise : null;
          return {
            label,
            grossSalesInr: paiseToInr(b.grossSalesPaise),
            netRevenueInr: paiseToInr(netRevenuePaise),
            expensesInr: canSeeFinancialDetails && b.cogsComplete ? paiseToInr(b.cogsPaise) : null,
            profitInr: profitPaise !== null ? paiseToInr(profitPaise) : null,
            cgstInr: b.gstComplete ? paiseToInr(b.cgstPaise) : null,
            sgstInr: b.gstComplete ? paiseToInr(b.sgstPaise) : null,
            igstInr: b.gstComplete ? paiseToInr(b.igstPaise) : null,
            discountsInr: paiseToInr(b.discountsPaise),
            refundsInr: paiseToInr(b.refundsPaise),
            deliveryCollectedInr: paiseToInr(b.deliveryPaise),
            packagingCollectedInr: paiseToInr(b.packagingPaise),
          };
        });
    };

    return {
      daily: bucketBuild('daily'),
      weekly: bucketBuild('weekly'),
      monthly: bucketBuild('monthly'),
      yearly: bucketBuild('yearly'),
    };
  }

  async getGstSummary(params: {
    preset?: DatePreset;
    start?: string;
    end?: string;
  }): Promise<GstSummarySectionDto> {
    const range = this.resolveRange(params);
    const dataset = await this.repo.loadDatasetForRange(range);
    const agg = computeAggregate(dataset);

    if (!agg.gstComplete) {
      return {
        available: false,
        statusBanner: 'GST DATA PENDING BACKEND',
        totalTaxableValueInr: null,
        cgstInr: null,
        sgstInr: null,
        igstInr: null,
        totalGstCollectedInr: null,
        gstOnRefundsCreditNotesInr: null,
        netGstLiabilityEstimateInr: null,
        periodBreakdown: [],
      };
    }

    const monthlyMap = new Map<
      string,
      { taxable: number; cgst: number; sgst: number; igst: number }
    >();
    for (const order of dataset.orders) {
      if (order.orderStatus === 'cancelled' || order.orderStatus === 'failed' || order.paymentStatus !== 'paid') {
        continue;
      }
      const key = getIstMonthKey(order.createdAt);
      const cur = monthlyMap.get(key) ?? { taxable: 0, cgst: 0, sgst: 0, igst: 0 };
      cur.taxable += order.taxableAmountPaise ?? 0;
      cur.cgst += order.cgstPaise ?? 0;
      cur.sgst += order.sgstPaise ?? 0;
      cur.igst += order.igstPaise ?? 0;
      monthlyMap.set(key, cur);
    }

    const periodBreakdown: GstPeriodBreakdownDto[] = Array.from(monthlyMap.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([periodLabel, v]) => ({
        periodLabel,
        taxableValueInr: paiseToInr(v.taxable),
        cgstInr: paiseToInr(v.cgst),
        sgstInr: paiseToInr(v.sgst),
        igstInr: paiseToInr(v.igst),
        totalGstInr: paiseToInr(v.cgst + v.sgst + v.igst),
      }));

    return {
      available: true,
      statusBanner: 'VERIFIED FROM COMMITTED INVOICE & GST TAX SNAPSHOTS',
      totalTaxableValueInr: paiseToInr(agg.totalTaxablePaise),
      cgstInr: paiseToInr(agg.totalCgstPaise),
      sgstInr: paiseToInr(agg.totalSgstPaise),
      igstInr: paiseToInr(agg.totalIgstPaise),
      totalGstCollectedInr: paiseToInr(agg.totalGstCollectedPaise),
      gstOnRefundsCreditNotesInr: paiseToInr(agg.gstOnCreditNotesPaise),
      netGstLiabilityEstimateInr: paiseToInr(
        Math.max(0, agg.totalGstCollectedPaise - agg.gstOnCreditNotesPaise)
      ),
      periodBreakdown,
    };
  }

  async listExpenses(params: {
    preset?: DatePreset;
    start?: string;
    end?: string;
  }): Promise<ExpenseLineDto[]> {
    const range = this.resolveRange(params);
    const records = await this.repo.listExpenses(range);
    return records.map((r) => ({
      id: r.id,
      category: r.category,
      amountInr: r.amountPaise !== null ? paiseToInr(r.amountPaise) : null,
      source: r.source,
      recordingStatus: r.recordingStatus,
      explanation: r.explanation,
    }));
  }

  async createExpense(
    actor: { staff: AdminStaffRecord; requestId?: string },
    input: {
      expenseDateIst: string;
      category: ExpenseCategory;
      amountInr: number;
      source: string;
      recordingStatus?: 'Recorded' | 'Partial' | 'Pending Reconciliation';
      referenceId?: string | null;
      explanation: string;
    }
  ): Promise<FinancialExpenseRecord> {
    parseIstDateStartUtcMs(input.expenseDateIst, 'expenseDateIst');
    if (!Number.isFinite(input.amountInr) || input.amountInr < 0) {
      throw new ValidationError('amountInr must be a non-negative finite number.');
    }

    const amountPaise = Math.round(input.amountInr * 100);
    const created = await this.repo.createExpense({
      expenseDateIst: input.expenseDateIst,
      category: input.category,
      amountPaise,
      source: input.source.trim(),
      recordingStatus: input.recordingStatus ?? 'Recorded',
      referenceId: input.referenceId ?? null,
      explanation: input.explanation.trim(),
      createdByAdminId: actor.staff.id,
    });

    await recordAdminMutationLog({
      auditRepo: this.auditRepo,
      staff: actor.staff,
      action: 'finance.expense_recorded',
      resourceType: 'financial_expense',
      resourceLabel: `${created.category}:${created.expenseDateIst}`,
      requestId: actor.requestId,
      afterValue: {
        id: created.id,
        category: created.category,
        amountPaise: created.amountPaise,
        expenseDateIst: created.expenseDateIst,
      },
    });

    return created;
  }

  async getProfitWaterfall(params: {
    preset?: DatePreset;
    start?: string;
    end?: string;
  }): Promise<ProfitWaterfallDto> {
    const range = this.resolveRange(params);
    const dataset = await this.repo.loadDatasetForRange(range);
    const agg = computeAggregate(dataset);

    const operatingCollectionsPaise =
      agg.deliveryFeesCollectedPaise +
      agg.packagingFeesCollectedPaise +
      agg.otherCustomerChargesPaise;

    if (!agg.cogsComplete || agg.totalCogsPaise === null) {
      return {
        calculable: false,
        reasonIfUnavailable:
          'Missing verified unit cost (COGS) snapshots for one or more sold items in this period.',
        netSalesInr: paiseToInr(agg.netProductSalesPaise),
        cogsInr: null,
        grossProfitInr: null,
        operatingCollectionsInr: paiseToInr(operatingCollectionsPaise),
        recordedOperatingExpensesInr:
          agg.expensesComplete && agg.totalOperatingExpensesPaise !== null
            ? paiseToInr(agg.totalOperatingExpensesPaise)
            : null,
        estimatedOperatingProfitInr: null,
      };
    }

    const grossProfitPaise = agg.netProductSalesPaise - agg.totalCogsPaise;

    if (!agg.expensesComplete || agg.totalOperatingExpensesPaise === null) {
      return {
        calculable: false,
        reasonIfUnavailable:
          'Operating expenses (Shiprocket courier freight / Cashfree MDR / packaging ledger) are pending reconciliation for this period.',
        netSalesInr: paiseToInr(agg.netProductSalesPaise),
        cogsInr: paiseToInr(agg.totalCogsPaise),
        grossProfitInr: paiseToInr(grossProfitPaise),
        operatingCollectionsInr: paiseToInr(operatingCollectionsPaise),
        recordedOperatingExpensesInr: null,
        estimatedOperatingProfitInr: null,
      };
    }

    const estimatedOperatingProfitPaise =
      grossProfitPaise + operatingCollectionsPaise - agg.totalOperatingExpensesPaise;

    return {
      calculable: true,
      netSalesInr: paiseToInr(agg.netProductSalesPaise),
      cogsInr: paiseToInr(agg.totalCogsPaise),
      grossProfitInr: paiseToInr(grossProfitPaise),
      operatingCollectionsInr: paiseToInr(operatingCollectionsPaise),
      recordedOperatingExpensesInr: paiseToInr(agg.totalOperatingExpensesPaise),
      estimatedOperatingProfitInr: paiseToInr(estimatedOperatingProfitPaise),
    };
  }

  async getProductFinanceRows(
    permissions: AdminPermission[],
    params: {
      preset?: DatePreset;
      start?: string;
      end?: string;
      search?: string;
      category?: string;
    }
  ): Promise<ProductFinanceRowDto[]> {
    const range = this.resolveRange(params);
    const dataset = await this.repo.loadDatasetForRange(range);
    const canSeeCost =
      permissions.includes('products:cost_read') &&
      permissions.includes('analytics:financial_details');

    const map = new Map<
      string,
      {
        productId: string;
        name: string;
        sku: string;
        category: ProductFinanceRowDto['category'];
        imageUrl: string | null;
        unitsSold: number;
        grossSalesPaise: number;
        discountsPaise: number;
        netSalesPaise: number;
        gstPaise: number;
        gstKnown: boolean;
        costPaise: number;
        costKnown: boolean;
        returnQty: number;
      }
    >();

    for (const order of dataset.orders) {
      if (
        order.orderStatus === 'cancelled' ||
        order.orderStatus === 'failed' ||
        order.orderStatus === 'refunded' ||
        order.paymentStatus !== 'paid'
      ) {
        continue;
      }
      for (const item of order.items) {
        const cur = map.get(item.productId) ?? {
          productId: item.productId,
          name: item.name,
          sku: item.skuPrefix,
          category: item.category,
          imageUrl: item.imageUrl,
          unitsSold: 0,
          grossSalesPaise: 0,
          discountsPaise: 0,
          netSalesPaise: 0,
          gstPaise: 0,
          gstKnown: true,
          costPaise: 0,
          costKnown: true,
          returnQty: 0,
        };
        cur.unitsSold += item.quantity;
        cur.grossSalesPaise += item.grossSalesPaise;
        cur.discountsPaise += item.discountsPaise;
        cur.netSalesPaise += item.netSalesPaise;
        cur.returnQty += item.returnQty;
        if (item.gstPaise === null) cur.gstKnown = false;
        else cur.gstPaise += item.gstPaise;
        if (item.unitCostPaise === null) cur.costKnown = false;
        else cur.costPaise += item.unitCostPaise * Math.max(0, item.quantity - item.returnQty);

        map.set(item.productId, cur);
      }
    }

    let rows = Array.from(map.values()).map((r): ProductFinanceRowDto => {
      const productCostInr = canSeeCost && r.costKnown ? paiseToInr(r.costPaise) : null;
      const estimatedGrossProfitInr =
        canSeeCost && r.costKnown ? paiseToInr(r.netSalesPaise - r.costPaise) : null;
      return {
        productId: r.productId,
        name: r.name,
        sku: r.sku,
        category: r.category,
        imageUrl: r.imageUrl,
        unitsSold: r.unitsSold,
        grossSalesInr: paiseToInr(r.grossSalesPaise),
        discountsInr: paiseToInr(r.discountsPaise),
        netSalesInr: paiseToInr(r.netSalesPaise),
        gstInr: r.gstKnown ? paiseToInr(r.gstPaise) : null,
        productCostInr,
        estimatedGrossProfitInr,
        returnQty: r.returnQty,
      };
    });

    if (params.category) {
      rows = rows.filter((r) => r.category === params.category);
    }
    if (params.search?.trim()) {
      const q = params.search.trim().toLowerCase();
      rows = rows.filter(
        (r) => r.name.toLowerCase().includes(q) || r.sku.toLowerCase().includes(q)
      );
    }

    return rows.sort((a, b) => b.netSalesInr - a.netSalesInr);
  }

  async getOrderFinanceRows(
    permissions: AdminPermission[],
    params: { preset?: DatePreset; start?: string; end?: string; search?: string }
  ): Promise<OrderFinanceLedgerRowDto[]> {
    const range = this.resolveRange(params);
    const dataset = await this.repo.loadDatasetForRange(range);
    const canSeeFinancialDetails = permissions.includes('analytics:financial_details');

    let rows: OrderFinanceLedgerRowDto[] = dataset.orders.map((o) => ({
      orderId: o.orderId,
      orderNumber: o.orderNumber,
      orderDateIst: toIstIsoTimestamp(o.createdAt),
      customerName: o.customerName,
      productAmountInr: paiseToInr(o.productSubtotalPaise),
      discountsInr: paiseToInr(o.productDiscountPaise + o.couponDiscountPaise),
      deliveryFeesInr: paiseToInr(o.deliveryFeePaise),
      packagingFeesInr: paiseToInr(o.packagingFeePaise),
      taxableAmountInr: o.taxableAmountPaise !== null ? paiseToInr(o.taxableAmountPaise) : null,
      cgstInr: o.cgstPaise !== null ? paiseToInr(o.cgstPaise) : null,
      sgstInr: o.sgstPaise !== null ? paiseToInr(o.sgstPaise) : null,
      igstInr: o.igstPaise !== null ? paiseToInr(o.igstPaise) : null,
      refundsInr: paiseToInr(o.refundedPaise),
      finalOrderValueInr: paiseToInr(o.finalPayablePaise),
      paymentStatus:
        o.paymentStatus === 'refund_required' ? 'paid' : o.paymentStatus,
      paymentMethod: o.paymentMethod,
      actualCourierExpenseInr:
        canSeeFinancialDetails && o.actualCourierExpensePaise !== null
          ? paiseToInr(o.actualCourierExpensePaise)
          : null,
    }));

    if (params.search?.trim()) {
      const q = params.search.trim().toLowerCase();
      rows = rows.filter(
        (r) =>
          r.orderNumber.toLowerCase().includes(q) || r.customerName.toLowerCase().includes(q)
      );
    }

    return rows;
  }

  async exportReportCsv(
    actor: { staff: AdminStaffRecord; permissions: AdminPermission[]; requestId?: string },
    params: {
      preset?: DatePreset;
      start?: string;
      end?: string;
      reportType: 'gst' | 'products' | 'orders' | 'overview';
    }
  ): Promise<{ filename: string; csv: string }> {
    const range = this.resolveRange(params);
    const canSeeFinancialDetails = actor.permissions.includes('analytics:financial_details');
    const canSeeProductCostColumns =
      canSeeFinancialDetails && actor.permissions.includes('products:cost_read');

    const lines: Array<Array<string | number | null | undefined>> = [
      ['Report Type', params.reportType.toUpperCase()],
      ['Period (IST)', range.periodLabel],
      ['Currency', 'INR'],
      [],
    ];

    if (params.reportType === 'gst') {
      const gst = await this.getGstSummary(params);
      lines.push(['Status', gst.statusBanner]);
      lines.push([
        'Taxable Value (INR)',
        'CGST (INR)',
        'SGST (INR)',
        'IGST (INR)',
        'Net GST Liability (INR)',
      ]);
      lines.push([
        gst.totalTaxableValueInr,
        gst.cgstInr,
        gst.sgstInr,
        gst.igstInr,
        gst.netGstLiabilityEstimateInr,
      ]);
    } else if (params.reportType === 'products') {
      const rows = await this.getProductFinanceRows(actor.permissions, params);
      const headers: string[] = [
        'Product ID',
        'Name',
        'SKU',
        'Category',
        'Units Sold',
        'Gross Sales INR',
        'Discounts INR',
        'Net Sales INR',
        'GST INR',
      ];
      if (canSeeProductCostColumns) {
        headers.push('Product Cost INR', 'Estimated Gross Profit INR');
      }
      lines.push(headers);
      for (const r of rows) {
        const vals: Array<string | number | null> = [
          r.productId,
          r.name,
          r.sku,
          r.category,
          r.unitsSold,
          r.grossSalesInr,
          r.discountsInr,
          r.netSalesInr,
          r.gstInr,
        ];
        if (canSeeProductCostColumns) {
          vals.push(r.productCostInr, r.estimatedGrossProfitInr);
        }
        lines.push(vals);
      }
    } else if (params.reportType === 'orders') {
      const rows = await this.getOrderFinanceRows(actor.permissions, params);
      const headers: string[] = [
        'Order Number',
        'Order Date IST',
        'Customer',
        'Product Amount INR',
        'Delivery INR',
        'Packaging INR',
        'Taxable INR',
        'CGST INR',
        'SGST INR',
        'IGST INR',
        'Final Order Value INR',
        'Payment Status',
      ];
      if (canSeeFinancialDetails) headers.push('Actual Courier Expense INR');
      lines.push(headers);
      for (const r of rows) {
        const vals: Array<string | number | null> = [
          r.orderNumber,
          r.orderDateIst,
          r.customerName,
          r.productAmountInr,
          r.deliveryFeesInr,
          r.packagingFeesInr,
          r.taxableAmountInr,
          r.cgstInr,
          r.sgstInr,
          r.igstInr,
          r.finalOrderValueInr,
          r.paymentStatus,
        ];
        if (canSeeFinancialDetails) vals.push(r.actualCourierExpenseInr);
        lines.push(vals);
      }
    } else {
      const ov = await this.getOverview(actor.permissions, params);
      lines.push(['Metric', 'Value (INR)']);
      lines.push(['Gross Product Sales', ov.grossProductSalesInr]);
      lines.push(['Total Discounts', ov.totalDiscountsInr]);
      lines.push(['Net Product Sales', ov.netProductSalesInr]);
      lines.push(['Delivery Fees Collected', ov.deliveryFeesCollectedInr]);
      lines.push(['Packaging Fees Collected', ov.packagingFeesCollectedInr]);
      lines.push(['Total GST', ov.totalGstInr]);
      lines.push(['Total Refunds', ov.totalRefundsInr]);
      lines.push(['Net Revenue', ov.netRevenueInr]);
      if (canSeeFinancialDetails) {
        lines.push(['Total Expenses', ov.totalExpensesInr]);
        lines.push(['Estimated Profit', ov.estimatedProfitInr]);
      }
    }

    // Apply escapeCsvCell strictly once per cell to avoid double-quoting
    const csv = lines.map((cols) => cols.map(escapeCsvCell).join(',')).join('\r\n');

    await recordAdminMutationLog({
      auditRepo: this.auditRepo,
      staff: actor.staff,
      action: 'finance.report_exported',
      resourceType: 'finance_report',
      resourceLabel: `${params.reportType}:${range.startDateIst}_${range.endDateIst}`,
      requestId: actor.requestId,
      metadataJson: {
        reportType: params.reportType,
        preset: range.preset,
        startDateIst: range.startDateIst,
        endDateIst: range.endDateIst,
      },
    });

    const safeFilename = `videya-${params.reportType}-${range.startDateIst}-to-${range.endDateIst}.csv`.replace(
      /[^a-zA-Z0-9._-]/g,
      '-'
    );

    return {
      filename: safeFilename,
      csv,
    };
  }
}
