import { resolveIstDateRange, type DatePreset } from '../../utils/ist.js';
import type { AdminPermission } from '../auth/types.js';
import type { AdminDashboardSummaryDto, DashboardDataSourcePort } from './types.js';

export class AdminDashboardService {
  constructor(private readonly dataSource: DashboardDataSourcePort) {}

  async getSummary(
    permissions: AdminPermission[],
    params: {
      preset?: DatePreset;
      start?: string;
      end?: string;
    }
  ): Promise<AdminDashboardSummaryDto> {
    const range = resolveIstDateRange({
      preset: params.preset,
      start: params.start,
      end: params.end,
    });

    const snapshot = await this.dataSource.loadDashboardSnapshot(range);

    const canSeeOrders = permissions.includes('orders:read');
    const canSeeAnalytics = permissions.includes('analytics:read');
    const canSeeRevenue = canSeeAnalytics || canSeeOrders;
    const canSeeFinancialDetails = permissions.includes('analytics:financial_details');
    const canSeeInventory =
      permissions.includes('inventory:read') || permissions.includes('products:read');
    const canSeePreOrders = permissions.includes('preorders:read');
    const canSeeCollections = permissions.includes('collections:read');

    return {
      dateRange: {
        preset: range.preset,
        startDateIst: range.startDateIst,
        endDateIst: range.endDateIst,
        periodLabel: range.periodLabel,
      },
      kpis: {
        totalOrders: canSeeOrders ? snapshot.orderMetrics.totalOrders : null,
        pendingOrders: canSeeOrders ? snapshot.orderMetrics.pendingOrders : null,
        confirmedOrders: canSeeOrders ? snapshot.orderMetrics.confirmedOrders : null,
        shippedOrders: canSeeOrders ? snapshot.orderMetrics.shippedOrders : null,
        deliveredOrders: canSeeOrders ? snapshot.orderMetrics.deliveredOrders : null,
        cancelledOrders: canSeeOrders ? snapshot.orderMetrics.cancelledOrders : null,
        grossSalesInr: canSeeRevenue ? snapshot.orderMetrics.grossSalesInr : null,
        netRevenueInr: canSeeRevenue ? snapshot.orderMetrics.netRevenueInr : null,
        activeProducts: canSeeInventory ? snapshot.catalogMetrics.activeProducts : null,
        lowStockVariants: canSeeInventory ? snapshot.catalogMetrics.lowStockVariants : null,
        outOfStockVariants: canSeeInventory ? snapshot.catalogMetrics.outOfStockVariants : null,
        activePreOrders: canSeePreOrders ? snapshot.campaignMetrics.activePreOrders : null,
        upcomingDrops: canSeeCollections ? snapshot.campaignMetrics.upcomingDrops : null,
        liveDrops: canSeeCollections ? snapshot.campaignMetrics.liveDrops : null,
      },
      financialBreakdown: canSeeFinancialDetails
        ? {
            restricted: false,
            productCostInr: snapshot.financialCosts.cogsComplete
              ? snapshot.financialCosts.productCostInr
              : null,
            shippingCostInr: snapshot.financialCosts.expensesComplete
              ? snapshot.financialCosts.shippingCostInr
              : null,
            otherExpensesInr: snapshot.financialCosts.expensesComplete
              ? snapshot.financialCosts.otherExpensesInr
              : null,
            estimatedGrossProfitInr:
              snapshot.financialCosts.cogsComplete && snapshot.financialCosts.expensesComplete
                ? snapshot.financialCosts.estimatedGrossProfitInr
                : null,
            costCoverageNote: snapshot.financialCosts.costCoverageNote,
          }
        : {
            restricted: true,
            productCostInr: null,
            shippingCostInr: null,
            otherExpensesInr: null,
            estimatedGrossProfitInr: null,
            costCoverageNote: 'Restricted: OWNER (analytics:financial_details) required.',
          },
      trends: canSeeRevenue ? snapshot.trends : [],
      bestSelling: canSeeRevenue ? snapshot.bestSelling : [],
      lowStockAlerts: canSeeInventory ? snapshot.catalogMetrics.lowStockAlerts : [],
    };
  }
}
