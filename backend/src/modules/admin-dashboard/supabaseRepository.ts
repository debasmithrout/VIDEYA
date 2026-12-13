import type { SupabaseClient } from '@supabase/supabase-js';
import { InternalServerError, ServiceUnavailableError } from '../../utils/errors.js';
import { toIstDateString, type ResolvedIstDateRange } from '../../utils/ist.js';
import type {
  DashboardBestSellingDto,
  DashboardDataSourcePort,
  DashboardLowStockAlertDto,
  DashboardTrendPointDto,
} from './types.js';

function nullableNumber(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  const num = Number(value);
  return Number.isFinite(num) ? num : null;
}

function dbUnavailable(): ServiceUnavailableError {
  return new ServiceUnavailableError(
    'Supabase Admin dashboard analytics data source is not configured yet.',
    'DATABASE_SERVICE_UNCONFIGURED'
  );
}

export class SupabaseAdminDashboardRepository implements DashboardDataSourcePort {
  constructor(private readonly client: SupabaseClient | null) {}

  isConfigured(): boolean {
    return this.client !== null;
  }

  private ensureClient(): SupabaseClient {
    if (!this.client) throw dbUnavailable();
    return this.client;
  }

  async loadDashboardSnapshot(range: ResolvedIstDateRange): Promise<{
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
  }> {
    const db = this.ensureClient();
    const { data, error } = await db.rpc('admin_load_dashboard_snapshot_ist', {
      p_today_ist: toIstDateString(Date.now()),
      p_start_date_ist: range.startDateIst,
      p_end_date_ist: range.endDateIst,
    });

    if (error) {
      throw new InternalServerError('Failed to load Admin dashboard snapshot.');
    }

    const payload = (data ?? {}) as Record<string, unknown>;
    const orderMetrics = (payload.orderMetrics ?? payload.order_metrics ?? {}) as Record<
      string,
      unknown
    >;
    const catalogMetrics = (payload.catalogMetrics ?? payload.catalog_metrics ?? {}) as Record<
      string,
      unknown
    >;
    const campaignMetrics = (payload.campaignMetrics ?? payload.campaign_metrics ?? {}) as Record<
      string,
      unknown
    >;
    const financialCosts = (payload.financialCosts ?? payload.financial_costs ?? {}) as Record<
      string,
      unknown
    >;

    const rawAlerts = Array.isArray(catalogMetrics.lowStockAlerts ?? catalogMetrics.low_stock_alerts)
      ? ((catalogMetrics.lowStockAlerts ?? catalogMetrics.low_stock_alerts) as Array<
          Record<string, unknown>
        >)
      : [];
    const rawTrends = Array.isArray(payload.trends)
      ? (payload.trends as Array<Record<string, unknown>>)
      : [];
    const rawBestSelling = Array.isArray(payload.bestSelling ?? payload.best_selling)
      ? ((payload.bestSelling ?? payload.best_selling) as Array<Record<string, unknown>>)
      : [];

    return {
      orderMetrics: {
        totalOrders: Number(orderMetrics.totalOrders ?? orderMetrics.total_orders ?? 0),
        pendingOrders: Number(orderMetrics.pendingOrders ?? orderMetrics.pending_orders ?? 0),
        confirmedOrders: Number(orderMetrics.confirmedOrders ?? orderMetrics.confirmed_orders ?? 0),
        shippedOrders: Number(orderMetrics.shippedOrders ?? orderMetrics.shipped_orders ?? 0),
        deliveredOrders: Number(orderMetrics.deliveredOrders ?? orderMetrics.delivered_orders ?? 0),
        cancelledOrders: Number(orderMetrics.cancelledOrders ?? orderMetrics.cancelled_orders ?? 0),
        grossSalesInr: Number(orderMetrics.grossSalesInr ?? orderMetrics.gross_sales_inr ?? 0),
        netRevenueInr: Number(orderMetrics.netRevenueInr ?? orderMetrics.net_revenue_inr ?? 0),
      },
      catalogMetrics: {
        activeProducts: Number(catalogMetrics.activeProducts ?? catalogMetrics.active_products ?? 0),
        lowStockVariants: Number(
          catalogMetrics.lowStockVariants ?? catalogMetrics.low_stock_variants ?? 0
        ),
        outOfStockVariants: Number(
          catalogMetrics.outOfStockVariants ?? catalogMetrics.out_of_stock_variants ?? 0
        ),
        lowStockAlerts: rawAlerts.map((item) => ({
          productId: String(item.productId ?? item.product_id),
          productName: String(item.productName ?? item.product_name ?? ''),
          variantId: String(item.variantId ?? item.variant_id),
          sku: String(item.sku ?? ''),
          size: String(item.size ?? ''),
          stockQty: Number(item.stockQty ?? item.stock_qty ?? 0),
          lowStockThreshold: Number(item.lowStockThreshold ?? item.low_stock_threshold ?? 0),
          status:
            (item.status as 'low_stock' | 'out_of_stock') ??
            (Number(item.stockQty ?? item.stock_qty ?? 0) <= 0 ? 'out_of_stock' : 'low_stock'),
        })),
      },
      campaignMetrics: {
        activePreOrders: Number(
          campaignMetrics.activePreOrders ?? campaignMetrics.active_pre_orders ?? 0
        ),
        upcomingDrops: Number(campaignMetrics.upcomingDrops ?? campaignMetrics.upcoming_drops ?? 0),
        liveDrops: Number(campaignMetrics.liveDrops ?? campaignMetrics.live_drops ?? 0),
      },
      financialCosts: {
        cogsComplete: Boolean(financialCosts.cogsComplete ?? financialCosts.cogs_complete ?? false),
        expensesComplete: Boolean(
          financialCosts.expensesComplete ?? financialCosts.expenses_complete ?? false
        ),
        productCostInr: nullableNumber(
          financialCosts.productCostInr ?? financialCosts.product_cost_inr
        ),
        shippingCostInr: nullableNumber(
          financialCosts.shippingCostInr ?? financialCosts.shipping_cost_inr
        ),
        otherExpensesInr: nullableNumber(
          financialCosts.otherExpensesInr ?? financialCosts.other_expenses_inr
        ),
        estimatedGrossProfitInr: nullableNumber(
          financialCosts.estimatedGrossProfitInr ?? financialCosts.estimated_gross_profit_inr
        ),
        costCoverageNote: String(
          financialCosts.costCoverageNote ??
            financialCosts.cost_coverage_note ??
            'Insufficient cost data recorded.'
        ),
      },
      trends: rawTrends.map((point) => ({
        label: String(point.label ?? ''),
        ordersCount: Number(point.ordersCount ?? point.orders_count ?? 0),
        revenueInr: Number(point.revenueInr ?? point.revenue_inr ?? 0),
      })),
      bestSelling: rawBestSelling.map((row) => ({
        productId: String(row.productId ?? row.product_id),
        name: String(row.name ?? ''),
        skuPrefix: String(row.skuPrefix ?? row.sku_prefix ?? ''),
        unitsSold: Number(row.unitsSold ?? row.units_sold ?? 0),
        revenueInr: Number(row.revenueInr ?? row.revenue_inr ?? 0),
      })),
    };
  }
}
