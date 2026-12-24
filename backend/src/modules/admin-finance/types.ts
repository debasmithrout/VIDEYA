import type { GarmentCategory } from '../catalog/types.js';
import type { ResolvedIstDateRange } from '../../utils/ist.js';

export type FinanceTrendGranularity = 'daily' | 'weekly' | 'monthly' | 'yearly';

export type ExpenseCategory =
  | 'courier_shiprocket'
  | 'packaging_material'
  | 'cashfree_mdr'
  | 'marketing'
  | 'return_pickup'
  | 'refund_handling'
  | 'operating'
  | 'other';

export interface FinancialExpenseRecord {
  id: string;
  expenseDateIst: string;
  category: ExpenseCategory;
  amountPaise: number | null;
  source: string;
  recordingStatus: 'Recorded' | 'Partial' | 'Pending Reconciliation';
  referenceId: string | null;
  explanation: string;
  createdByAdminId: string | null;
  createdAt: string;
}

export interface CreditNoteRecord {
  id: string;
  creditNoteNumber: string;
  orderId: string;
  taxableReversalPaise: number;
  cgstReversalPaise: number;
  sgstReversalPaise: number;
  igstReversalPaise: number;
  issuedAt: string;
}

export interface OrderFinanceSourceRow {
  orderId: string;
  orderNumber: string;
  createdAt: string;
  customerName: string;
  orderStatus: string;
  paymentStatus: 'paid' | 'pending' | 'failed' | 'refunded' | 'refund_required';
  paymentMethod: string;
  productSubtotalPaise: number;
  productDiscountPaise: number;
  couponDiscountPaise: number;
  deliveryFeePaise: number;
  packagingFeePaise: number;
  otherFeePaise: number;
  taxableAmountPaise: number | null;
  cgstPaise: number | null;
  sgstPaise: number | null;
  igstPaise: number | null;
  refundedPaise: number;
  finalPayablePaise: number;
  /** Verified sum of payment_transactions.amount_paise where status IN ('paid', 'refunded'). */
  capturedPaise?: number;
  gstSnapshotVerified: boolean;
  actualCourierExpensePaise: number | null;
  items: Array<{
    productId: string;
    name: string;
    skuPrefix: string;
    category: GarmentCategory;
    imageUrl: string | null;
    quantity: number;
    grossSalesPaise: number;
    discountsPaise: number;
    netSalesPaise: number;
    gstPaise: number | null;
    unitCostPaise: number | null;
    returnQty: number;
  }>;
}

export interface FinanceDatasetSnapshot {
  range: ResolvedIstDateRange;
  orders: OrderFinanceSourceRow[];
  creditNotes: CreditNoteRecord[];
  expenses: FinancialExpenseRecord[];
  previousPeriodSummary?: {
    grossProductSalesPaise: number | null;
    netProductSalesPaise: number | null;
    netRevenuePaise: number | null;
    totalOrders: number | null;
  };
}

export interface FinanceOverviewMetricsDto {
  grossProductSalesInr: number;
  totalDiscountsInr: number;
  netProductSalesInr: number;
  deliveryFeesCollectedInr: number;
  packagingFeesCollectedInr: number;
  otherCustomerChargesInr: number;
  totalGstInr: number | null;
  totalRefundsInr: number;
  netRevenueInr: number;
  /** Reconciled cash-basis & liability breakdown (NOT bank cash, statutory revenue, or profit). */
  recordedCapturedPaymentsInr?: number;
  completedRefundsInr?: number;
  netCapturedPaymentsInr?: number;
  outstandingRefundObligationsInr?: number;
  netAfterRefundObligationsInr?: number;
  unpaidCodOrderValueInr?: number;
  scopeNote?: string;
  totalExpensesInr: number | null;
  estimatedProfitInr: number | null;
  deltasPercent: {
    grossProductSales: number | null;
    netProductSales: number | null;
    netRevenue: number | null;
    totalOrders: number | null;
  };
}

export interface GstPeriodBreakdownDto {
  periodLabel: string;
  taxableValueInr: number;
  cgstInr: number;
  sgstInr: number;
  igstInr: number;
  totalGstInr: number;
}

export interface GstSummarySectionDto {
  available: boolean;
  statusBanner: string;
  totalTaxableValueInr: number | null;
  cgstInr: number | null;
  sgstInr: number | null;
  igstInr: number | null;
  totalGstCollectedInr: number | null;
  gstOnRefundsCreditNotesInr: number | null;
  netGstLiabilityEstimateInr: number | null;
  periodBreakdown: GstPeriodBreakdownDto[];
}

export interface ExpenseLineDto {
  id: string;
  category: string;
  amountInr: number | null;
  source: string;
  recordingStatus: 'Recorded' | 'Partial' | 'Pending Reconciliation';
  explanation: string;
}

export interface ProfitWaterfallDto {
  calculable: boolean;
  reasonIfUnavailable?: string;
  netSalesInr: number;
  cogsInr: number | null;
  grossProfitInr: number | null;
  operatingCollectionsInr: number;
  recordedOperatingExpensesInr: number | null;
  estimatedOperatingProfitInr: number | null;
}

export interface SalesTrendPointDto {
  label: string;
  grossSalesInr: number;
  netRevenueInr: number;
  expensesInr: number | null;
  profitInr: number | null;
  cgstInr: number | null;
  sgstInr: number | null;
  igstInr: number | null;
  discountsInr: number;
  refundsInr: number;
  deliveryCollectedInr: number;
  packagingCollectedInr: number;
}

export interface ProductFinanceRowDto {
  productId: string;
  name: string;
  sku: string;
  category: GarmentCategory;
  imageUrl?: string | null;
  unitsSold: number;
  grossSalesInr: number;
  discountsInr: number;
  netSalesInr: number;
  gstInr: number | null;
  productCostInr: number | null;
  estimatedGrossProfitInr: number | null;
  returnQty: number;
}

export interface OrderFinanceLedgerRowDto {
  orderId: string;
  orderNumber: string;
  orderDateIst: string;
  customerName: string;
  productAmountInr: number;
  discountsInr: number;
  deliveryFeesInr: number;
  packagingFeesInr: number;
  taxableAmountInr: number | null;
  cgstInr: number | null;
  sgstInr: number | null;
  igstInr: number | null;
  refundsInr: number;
  finalOrderValueInr: number;
  paymentStatus: 'paid' | 'pending' | 'failed' | 'refunded';
  paymentMethod: string;
  actualCourierExpenseInr: number | null;
}
