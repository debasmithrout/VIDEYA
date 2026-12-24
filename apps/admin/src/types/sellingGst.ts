import type { GarmentCategory } from '@/types/admin';

export type FinanceDatePreset =
  | 'today'
  | 'yesterday'
  | '7d'
  | '30d'
  | 'this_month'
  | 'last_month'
  | 'this_year'
  | 'custom';

export type FinanceDataSourceMode =
  | 'LIVE_BACKEND_DATA'
  | 'DEVELOPMENT_PREVIEW_DATA'
  | 'PARTIAL_DATA'
  | 'GST_PENDING_BACKEND'
  | 'NO_DATA'
  | 'PENDING_BACKEND_INTEGRATION';

export type FinanceTrendGranularity = 'daily' | 'weekly' | 'monthly' | 'yearly';

export interface FinanceDateRange {
  preset: FinanceDatePreset;
  startDateIst: string;
  endDateIst: string;
  periodLabel: string;
}

export interface FinanceOverviewMetrics {
  grossProductSalesInr: number;
  totalDiscountsInr: number;
  netProductSalesInr: number;
  deliveryFeesCollectedInr: number;
  packagingFeesCollectedInr: number;
  otherCustomerChargesInr: number;
  totalGstInr: number | null;
  totalRefundsInr: number;
  netRevenueInr: number;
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

export interface ProductSalesSummarySection {
  totalMrpInr: number;
  totalSellingPriceInr: number;
  unitsSold: number | null;
  productDiscountsInr: number;
  couponDiscountsInr: number;
  netProductSalesInr: number;
  byCategory: Array<{
    category: GarmentCategory;
    label: string;
    unitsSold: number;
    revenueInr: number;
  }>;
}

export interface GstPeriodBreakdown {
  periodLabel: string;
  taxableValueInr: number;
  cgstInr: number;
  sgstInr: number;
  igstInr: number;
  totalGstInr: number;
}

export interface GstSummarySection {
  available: boolean;
  statusBanner: string;
  totalTaxableValueInr: number | null;
  cgstInr: number | null;
  sgstInr: number | null;
  igstInr: number | null;
  totalGstCollectedInr: number | null;
  gstOnRefundsCreditNotesInr: number | null;
  netGstLiabilityEstimateInr: number | null;
  periodBreakdown: GstPeriodBreakdown[];
}

export interface ExpenseLineRecord {
  id: string;
  category: string;
  amountInr: number | null;
  source: string;
  recordingStatus: 'Recorded' | 'Partial' | 'Pending Reconciliation';
  explanation: string;
}

export interface ProfitWaterfallSection {
  calculable: boolean;
  reasonIfUnavailable?: string;
  netSalesInr: number;
  cogsInr: number | null;
  grossProfitInr: number | null;
  operatingCollectionsInr: number;
  recordedOperatingExpensesInr: number | null;
  estimatedOperatingProfitInr: number | null;
}

export interface SalesTrendPoint {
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

export interface PaymentMethodSummary {
  method: string;
  ordersCount: number;
  amountInr: number;
  sharePercent: number;
}

export interface ProductFinanceRow {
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

export interface OrderFinanceLedgerRow {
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

export type FinanceErrorCategory =
  | 'session_expired'
  | 'forbidden'
  | 'network'
  | 'server';

export interface FinanceSectionStatus {
  status: 'ok' | 'restricted' | 'unavailable';
  httpStatus?: number;
  message?: string;
}

export interface FinanceSectionAvailability {
  trends?: FinanceSectionStatus;
  gst?: FinanceSectionStatus;
  expenses?: FinanceSectionStatus;
  profit?: FinanceSectionStatus;
  products?: FinanceSectionStatus;
  orders?: FinanceSectionStatus;
}

export interface SellingGstDashboardData {
  dataSourceMode: FinanceDataSourceMode;
  freshnessLabel: string;
  completenessNote: string;
  dateRange: FinanceDateRange;
  overview: FinanceOverviewMetrics;
  productSalesSummary: ProductSalesSummarySection;
  gstSummary: GstSummarySection;
  expenses: ExpenseLineRecord[];
  profitWaterfall: ProfitWaterfallSection;
  trends: Record<FinanceTrendGranularity, SalesTrendPoint[]>;
  paymentMethods: PaymentMethodSummary[];
  productRows: ProductFinanceRow[];
  orderRows: OrderFinanceLedgerRow[];
  sectionStatus?: FinanceSectionAvailability;
}

export type DevFinanceScenario =
  | 'complete'
  | 'partial_missing_cogs'
  | 'gst_pending'
  | 'empty'
  | 'api_offline';
