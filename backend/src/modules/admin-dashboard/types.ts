import type { ResolvedIstDateRange } from '../../utils/ist.js';

export interface DashboardLowStockAlertDto {
  productId: string;
  productName: string;
  variantId: string;
  sku: string;
  size: string;
  stockQty: number;
  lowStockThreshold: number;
  status: 'low_stock' | 'out_of_stock';
}

export interface DashboardBestSellingDto {
  productId: string;
  name: string;
  skuPrefix: string;
  unitsSold: number;
  revenueInr: number;
}

export interface DashboardTrendPointDto {
  label: string;
  ordersCount: number;
  revenueInr: number;
}

export interface AdminDashboardSummaryDto {
  dateRange: {
    preset: string;
    startDateIst: string;
    endDateIst: string;
    periodLabel: string;
  };
  kpis: {
    totalOrders: number | null;
    pendingOrders: number | null;
    confirmedOrders: number | null;
    shippedOrders: number | null;
    deliveredOrders: number | null;
    cancelledOrders: number | null;
    grossSalesInr: number | null;
    netRevenueInr: number | null;
    activeProducts: number | null;
    lowStockVariants: number | null;
    outOfStockVariants: number | null;
    activePreOrders: number | null;
    upcomingDrops: number | null;
    liveDrops: number | null;
  };
  financialBreakdown: {
    restricted: boolean;
    productCostInr: number | null;
    shippingCostInr: number | null;
    otherExpensesInr: number | null;
    estimatedGrossProfitInr: number | null;
    costCoverageNote: string;
  };
  trends: DashboardTrendPointDto[];
  bestSelling: DashboardBestSellingDto[];
  lowStockAlerts: DashboardLowStockAlertDto[];
}

export interface DashboardDataSourcePort {
  isConfigured(): boolean;
  loadDashboardSnapshot(range: ResolvedIstDateRange): Promise<{
    orderMetrics: {
      totalOrders: number;
      pendingOrders: number;
      confirmedOrders: number;
      shippedOrders: number;
      deliveredOrders: number;
      cancelledOrders: number;
      grossSalesInr: number;
      netRevenueInr: number;
    };
    catalogMetrics: {
      activeProducts: number;
      lowStockVariants: number;
      outOfStockVariants: number;
      lowStockAlerts: DashboardLowStockAlertDto[];
    };
    campaignMetrics: {
      activePreOrders: number;
      upcomingDrops: number;
      liveDrops: number;
    };
    financialCosts: {
      cogsComplete: boolean;
      expensesComplete: boolean;
      productCostInr: number | null;
      shippingCostInr: number | null;
      otherExpensesInr: number | null;
      estimatedGrossProfitInr: number | null;
      costCoverageNote: string;
    };
    trends: DashboardTrendPointDto[];
    bestSelling: DashboardBestSellingDto[];
  }>;
}
