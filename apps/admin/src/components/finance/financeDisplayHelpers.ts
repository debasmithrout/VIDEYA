import type {
  FinanceDatePreset,
  OrderFinanceLedgerRow,
  PaymentMethodSummary,
  ProductFinanceRow,
  SellingGstDashboardData,
} from '@/types/sellingGst';
import type { GarmentCategory } from '@/types/admin';

export const FINANCE_DATE_PRESETS: Array<{ key: FinanceDatePreset; label: string }> = [
  { key: 'today', label: 'Today' },
  { key: 'yesterday', label: 'Yesterday' },
  { key: '7d', label: 'Last 7 Days' },
  { key: '30d', label: 'Last 30 Days' },
  { key: 'this_month', label: 'This Month' },
  { key: 'last_month', label: 'Last Month' },
  { key: 'this_year', label: 'This Year' },
  { key: 'custom', label: 'Custom Range' },
];

export function isValidCustomDateRange(
  preset: FinanceDatePreset,
  startDateIst: string,
  endDateIst: string
): boolean {
  if (preset !== 'custom') return true;
  if (!startDateIst || !endDateIst) return false;
  return endDateIst >= startDateIst;
}

export function computePercentOfTotal(part: number, total: number): number | null {
  if (!Number.isFinite(part) || !Number.isFinite(total) || total <= 0) return null;
  return Number(((part / total) * 100).toFixed(1));
}

export interface CategoryFinancePerformance {
  category: GarmentCategory;
  unitsSold: number;
  productCount: number;
  grossSalesInr: number;
  discountsInr: number;
  netSalesInr: number;
  returnQty: number;
  sharePercent: number;
  grossProfitInr: number | null;
  grossMarginPercent: number | null;
}

export function computeCategoryPerformance(
  productRows: ProductFinanceRow[],
  allowProfitFields: boolean
): CategoryFinancePerformance[] {
  if (productRows.length === 0) return [];
  const totalNet = productRows.reduce((s, r) => s + r.netSalesInr, 0);
  const grouped = new Map<
    GarmentCategory,
    {
      unitsSold: number;
      productCount: number;
      grossSalesInr: number;
      discountsInr: number;
      netSalesInr: number;
      returnQty: number;
      profitSum: number;
      allProfitKnown: boolean;
    }
  >();

  for (const row of productRows) {
    const prev = grouped.get(row.category) ?? {
      unitsSold: 0,
      productCount: 0,
      grossSalesInr: 0,
      discountsInr: 0,
      netSalesInr: 0,
      returnQty: 0,
      profitSum: 0,
      allProfitKnown: true,
    };
    prev.unitsSold += row.unitsSold;
    prev.productCount += 1;
    prev.grossSalesInr += row.grossSalesInr;
    prev.discountsInr += row.discountsInr;
    prev.netSalesInr += row.netSalesInr;
    prev.returnQty += row.returnQty;
    if (allowProfitFields && row.estimatedGrossProfitInr !== null) {
      prev.profitSum += row.estimatedGrossProfitInr;
    } else {
      prev.allProfitKnown = false;
    }
    grouped.set(row.category, prev);
  }

  return Array.from(grouped.entries())
    .map(([category, agg]) => {
      const grossProfitInr =
        allowProfitFields && agg.allProfitKnown ? agg.profitSum : null;
      const grossMarginPercent =
        grossProfitInr !== null && agg.netSalesInr > 0
          ? Number(((grossProfitInr / agg.netSalesInr) * 100).toFixed(1))
          : null;
      return {
        category,
        unitsSold: agg.unitsSold,
        productCount: agg.productCount,
        grossSalesInr: agg.grossSalesInr,
        discountsInr: agg.discountsInr,
        netSalesInr: agg.netSalesInr,
        returnQty: agg.returnQty,
        sharePercent: totalNet > 0 ? Number(((agg.netSalesInr / totalNet) * 100).toFixed(1)) : 0,
        grossProfitInr,
        grossMarginPercent,
      };
    })
    .sort((a, b) => b.netSalesInr - a.netSalesInr);
}

export function computeProductRankings(productRows: ProductFinanceRow[]): {
  topProducts: ProductFinanceRow[];
  lowProducts: ProductFinanceRow[];
} {
  if (productRows.length === 0) return { topProducts: [], lowProducts: [] };
  const byDesc = [...productRows].sort((a, b) => b.netSalesInr - a.netSalesInr);
  const topProducts = byDesc.slice(0, 6);
  const lowProducts =
    byDesc.length >= 4
      ? [...byDesc]
          .reverse()
          .slice(0, 3)
          .filter((r) => !topProducts.slice(0, 3).some((t) => t.productId === r.productId))
      : [];
  return { topProducts, lowProducts };
}

export interface PaymentPerformanceSummary {
  loadedOrdersCount: number;
  paidCount: number;
  paidAmountInr: number;
  pendingCount: number;
  pendingAmountInr: number;
  failedCount: number;
  failedAmountInr: number;
  refundedCount: number;
  refundedAmountInr: number;
  codCount: number;
  codAmountInr: number;
  codCollectedCount: number;
  codCollectedAmountInr: number;
  prepaidCount: number;
  prepaidAmountInr: number;
  channels: PaymentMethodSummary[];
}

export function computePaymentPerformance(
  data: SellingGstDashboardData
): PaymentPerformanceSummary {
  let paidCount = 0;
  let paidAmountInr = 0;
  let pendingCount = 0;
  let pendingAmountInr = 0;
  let failedCount = 0;
  let failedAmountInr = 0;
  let refundedCount = 0;
  let refundedAmountInr = 0;
  let codCount = 0;
  let codAmountInr = 0;
  let codCollectedCount = 0;
  let codCollectedAmountInr = 0;
  let prepaidCount = 0;
  let prepaidAmountInr = 0;

  for (const row of data.orderRows) {
    const isCod = row.paymentMethod.toLowerCase().includes('cod') ||
      row.paymentMethod.toLowerCase().includes('cash on delivery');

    if (row.paymentStatus === 'paid') {
      paidCount += 1;
      paidAmountInr += row.finalOrderValueInr;
    } else if (row.paymentStatus === 'pending') {
      pendingCount += 1;
      pendingAmountInr += row.finalOrderValueInr;
    } else if (row.paymentStatus === 'failed') {
      failedCount += 1;
      failedAmountInr += row.finalOrderValueInr;
    } else if (row.paymentStatus === 'refunded') {
      refundedCount += 1;
      refundedAmountInr += row.refundsInr > 0 ? row.refundsInr : row.finalOrderValueInr;
    }

    if (isCod) {
      codCount += 1;
      codAmountInr += row.finalOrderValueInr;
      if (row.paymentStatus === 'paid') {
        codCollectedCount += 1;
        codCollectedAmountInr += row.finalOrderValueInr;
      }
    } else if (row.paymentStatus !== 'failed') {
      prepaidCount += 1;
      prepaidAmountInr += row.finalOrderValueInr;
    }
  }

  return {
    loadedOrdersCount: data.orderRows.length,
    paidCount,
    paidAmountInr,
    pendingCount,
    pendingAmountInr,
    failedCount,
    failedAmountInr,
    refundedCount,
    refundedAmountInr,
    codCount,
    codAmountInr,
    codCollectedCount,
    codCollectedAmountInr,
    prepaidCount,
    prepaidAmountInr,
    channels: data.paymentMethods,
  };
}

export interface GstCompositionSummary {
  available: boolean;
  taxableValueInr: number | null;
  cgstInr: number | null;
  sgstInr: number | null;
  igstInr: number | null;
  intraStateTaxInr: number | null;
  interStateTaxInr: number | null;
  totalGstCollectedInr: number | null;
  creditNotesTaxReversalInr: number | null;
  netGstLiabilityEstimateInr: number | null;
  cgstSharePct: number;
  sgstSharePct: number;
  igstSharePct: number;
}

export function computeGstComposition(
  gst: SellingGstDashboardData['gstSummary']
): GstCompositionSummary {
  if (!gst.available) {
    return {
      available: false,
      taxableValueInr: null,
      cgstInr: null,
      sgstInr: null,
      igstInr: null,
      intraStateTaxInr: null,
      interStateTaxInr: null,
      totalGstCollectedInr: null,
      creditNotesTaxReversalInr: gst.gstOnRefundsCreditNotesInr,
      netGstLiabilityEstimateInr: null,
      cgstSharePct: 0,
      sgstSharePct: 0,
      igstSharePct: 0,
    };
  }
  const cgst = gst.cgstInr ?? 0;
  const sgst = gst.sgstInr ?? 0;
  const igst = gst.igstInr ?? 0;
  const sumComponents = cgst + sgst + igst;
  const totalCollected = gst.totalGstCollectedInr ?? sumComponents;
  const denom = sumComponents > 0 ? sumComponents : 1;

  return {
    available: true,
    taxableValueInr: gst.totalTaxableValueInr,
    cgstInr: gst.cgstInr,
    sgstInr: gst.sgstInr,
    igstInr: gst.igstInr,
    intraStateTaxInr: gst.cgstInr !== null || gst.sgstInr !== null ? cgst + sgst : null,
    interStateTaxInr: gst.igstInr,
    totalGstCollectedInr: totalCollected,
    creditNotesTaxReversalInr: gst.gstOnRefundsCreditNotesInr,
    netGstLiabilityEstimateInr: gst.netGstLiabilityEstimateInr,
    cgstSharePct: sumComponents > 0 ? Number(((cgst / denom) * 100).toFixed(1)) : 0,
    sgstSharePct: sumComponents > 0 ? Number(((sgst / denom) * 100).toFixed(1)) : 0,
    igstSharePct: sumComponents > 0 ? Number(((igst / denom) * 100).toFixed(1)) : 0,
  };
}

export type LedgerSortOption = 'date_desc' | 'value_desc' | 'value_asc' | 'tax_desc';

export function filterAndSortLedgerOrders(
  rows: OrderFinanceLedgerRow[],
  criteria: {
    query: string;
    paymentStatus: 'all' | OrderFinanceLedgerRow['paymentStatus'];
    sort: LedgerSortOption;
  }
): OrderFinanceLedgerRow[] {
  const q = criteria.query.trim().toLowerCase();
  const filtered = rows.filter((row) => {
    if (criteria.paymentStatus !== 'all' && row.paymentStatus !== criteria.paymentStatus) {
      return false;
    }
    if (q) {
      const hay = `${row.orderNumber} ${row.paymentMethod} ${row.orderDateIst}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const sorted = [...filtered];
  const parseTs = (raw: string) => {
    const clean = raw.replace(/\s+IST$/i, '').replace(/,/g, '');
    const t = Date.parse(clean);
    return Number.isNaN(t) ? 0 : t;
  };
  const taxSum = (r: OrderFinanceLedgerRow) => (r.cgstInr ?? 0) + (r.sgstInr ?? 0) + (r.igstInr ?? 0);

  sorted.sort((a, b) => {
    if (criteria.sort === 'value_desc') return b.finalOrderValueInr - a.finalOrderValueInr;
    if (criteria.sort === 'value_asc') return a.finalOrderValueInr - b.finalOrderValueInr;
    if (criteria.sort === 'tax_desc') return taxSum(b) - taxSum(a);
    return parseTs(b.orderDateIst) - parseTs(a.orderDateIst);
  });
  return sorted;
}

export function escapeCsvFormulaSafe(val: string | number | null | undefined): string {
  if (val === null || val === undefined) return 'INSUFFICIENT_DATA';
  if (typeof val === 'number') {
    return Number.isFinite(val) ? String(val) : 'INSUFFICIENT_DATA';
  }
  let s = String(val);
  if (/^[=+\-@\t\r]/.test(s)) {
    s = `'${s}`;
  }
  if (s.includes(',') || s.includes('"') || s.includes('\n')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}
