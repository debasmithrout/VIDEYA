import { getV1VisibleAdminNavItems } from '@/components/layout/AdminLayout';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import {
  AlertTriangle,
  Calendar,
  Clock,
  IndianRupee,
  RefreshCcw,
  ShoppingBag,
  TrendingUp,
  Users,
  Wallet,
} from 'lucide-react';
import { PageHeader, SectionCard, StatCard, StatusBadge } from '@/components/common/AdminPrimitives';
import { InventoryStatusCard } from '@/components/dashboard/InventoryStatusCard';
import {
  ContentStaffWorkspace,
  InventoryStaffWorkspace,
  ManagerWorkspace,
  OrderStaffWorkspace,
} from '@/components/dashboard/RoleWorkspaces';
import { RecentOrdersCard } from '@/components/dashboard/RecentOrdersCard';
import { SalesOverviewChart } from '@/components/dashboard/SalesOverviewChart';
import {
  CustomerActivityCard,
  MarketingPerformanceCard,
} from '@/components/dashboard/SecondaryInsightsRow';
import { ShipmentStatusChart } from '@/components/dashboard/ShipmentStatusChart';
import {
  type TopProductItem,
  TopSellingProductsCard,
} from '@/components/dashboard/TopSellingProductsCard';
import { useAdminAuth } from '@/context/AdminAuthContext';
import { useAdminStore } from '@/context/AdminStoreContext';
import { FINANCIAL_BREAKDOWN_BY_RANGE } from '@/fixtures/adminFixtures';
import { buildDevSellingGstDashboard } from '@/fixtures/sellingGstFixtures';
import { adminApiClient } from '@/services/adminApiClient';
import {
  fetchAdminDashboardSummary,
  type AdminDashboardSummaryDto,
} from '@/services/adminOperationsService';
import type { FinanceDatePreset, FinanceTrendGranularity, SalesTrendPoint } from '@/types/sellingGst';
import { formatInr } from '@/utils/format';

type DatePreset = 'today' | '7d' | '30d' | 'month' | 'custom';

const PRESET_TO_FINANCE: Record<DatePreset, FinanceDatePreset> = {
  today: 'today',
  '7d': '7d',
  '30d': '30d',
  month: 'this_month',
  custom: 'custom',
};

const EMPTY_TRENDS: Record<FinanceTrendGranularity, SalesTrendPoint[]> = {
  daily: [],
  weekly: [],
  monthly: [],
  yearly: [],
};

export function DashboardPage() {
  const { session, hasPermission } = useAdminAuth();
  const {
    usingDevFixtures,
    loadingLiveModules,
    liveSyncError,
    refreshLiveModules,
    orders,
    products,
    customers,
    collections,
    discounts,
    drops,
    shipments,
    returns,
    activityLogs,
  } = useAdminStore();

  const canReadAnalytics = hasPermission('analytics:read');
  const canReadFinance = hasPermission('finance:read');
  const canSeeFinancialDetails = hasPermission('analytics:financial_details');
  const canReadOrders = hasPermission('orders:read');
  const canReadCustomers = hasPermission('customers:read');
  const canReadInventory = hasPermission('inventory:read') || hasPermission('products:read');
  const canReadShipping = hasPermission('shipping:read');
  const canReadCollections = hasPermission('collections:read');
  const canReadReturns = hasPermission('returns:read');
  const canReadLogs = hasPermission('logs:read');

  const [datePreset, setDatePreset] = useState<DatePreset>('30d');
  const [customStart, setCustomStart] = useState(() => {
    const d = new Date(Date.now() + 5.5 * 3600 * 1000 - 29 * 86400 * 1000);
    return d.toISOString().slice(0, 10);
  });
  const [customEnd, setCustomEnd] = useState(() => {
    const d = new Date(Date.now() + 5.5 * 3600 * 1000);
    return d.toISOString().slice(0, 10);
  });
  const [remoteSummary, setRemoteSummary] = useState<AdminDashboardSummaryDto | null>(null);
  const [liveFinance, setLiveFinance] = useState<{
    grossProductSalesInr: number;
    totalDiscountsInr: number;
    totalRefundsInr: number;
    netRevenueInr: number;
    estimatedProfitInr: number | null;
  } | null>(null);
  const [liveCustomerCount, setLiveCustomerCount] = useState<number | null>(null);
  const [liveOrdersTodayCount, setLiveOrdersTodayCount] = useState<number | null>(null);
  const [liveTrends, setLiveTrends] = useState<
    Record<FinanceTrendGranularity, SalesTrendPoint[]>
  >(EMPTY_TRENDS);
  const [summaryLoading, setSummaryLoading] = useState(!usingDevFixtures);
  const [summaryError, setSummaryError] = useState<string | null>(null);

  const loadSummary = useCallback(async () => {
    if (usingDevFixtures || !hasPermission('dashboard:view')) {
      setSummaryLoading(false);
      setSummaryError(null);
      return;
    }
    setSummaryLoading(true);
    setSummaryError(null);
    try {
      const financePreset = PRESET_TO_FINANCE[datePreset];
      const financeQs =
        financePreset === 'custom'
          ? `preset=custom&start=${encodeURIComponent(customStart)}&end=${encodeURIComponent(customEnd)}&tz=Asia/Kolkata`
          : `preset=${encodeURIComponent(financePreset)}&tz=Asia/Kolkata`;

      const [summaryRes, financeRes, crmRes, todaySummaryRes, trendsRes] = await Promise.allSettled([
        fetchAdminDashboardSummary(),
        canReadFinance || canReadAnalytics
          ? adminApiClient.get<{
              grossProductSalesInr: number;
              totalDiscountsInr: number;
              totalRefundsInr: number;
              netRevenueInr: number;
              estimatedProfitInr: number | null;
            }>(`/admin/finance/overview?${financeQs}`)
          : Promise.resolve(null),
        canReadCustomers
          ? adminApiClient.get<{ totalCustomers: number }>('/admin/customers/summary')
          : Promise.resolve(null),
        canReadOrders
          ? adminApiClient.get<{ kpis?: { totalOrders?: number | null } }>(
              '/admin/dashboard/summary?preset=today&tz=Asia/Kolkata'
            )
          : Promise.resolve(null),
        canReadFinance || canReadAnalytics
          ? adminApiClient.get<Record<FinanceTrendGranularity, SalesTrendPoint[]>>(
              `/admin/finance/sales-trends?${financeQs}`
            )
          : Promise.resolve(null),
      ]);

      if (summaryRes.status === 'fulfilled') {
        setRemoteSummary(summaryRes.value);
      } else {
        setRemoteSummary(null);
        setSummaryError(
          summaryRes.reason instanceof Error
            ? summaryRes.reason.message
            : 'Unable to reach /api/v1/admin/dashboard/summary.'
        );
      }

      if (financeRes.status === 'fulfilled' && financeRes.value?.data) {
        setLiveFinance(financeRes.value.data);
      } else {
        setLiveFinance(null);
      }

      if (crmRes.status === 'fulfilled' && typeof crmRes.value?.data?.totalCustomers === 'number') {
        setLiveCustomerCount(crmRes.value.data.totalCustomers);
      } else {
        setLiveCustomerCount(null);
      }

      if (
        todaySummaryRes.status === 'fulfilled' &&
        typeof todaySummaryRes.value?.data?.kpis?.totalOrders === 'number'
      ) {
        setLiveOrdersTodayCount(todaySummaryRes.value.data.kpis.totalOrders);
      } else {
        setLiveOrdersTodayCount(null);
      }

      if (trendsRes.status === 'fulfilled' && trendsRes.value?.data) {
        setLiveTrends(trendsRes.value.data);
      } else {
        setLiveTrends(EMPTY_TRENDS);
      }
    } finally {
      setSummaryLoading(false);
    }
  }, [
    canReadAnalytics,
    canReadCustomers,
    canReadFinance,
    canReadOrders,
    customEnd,
    customStart,
    datePreset,
    hasPermission,
    usingDevFixtures,
  ]);

  useEffect(() => {
    void loadSummary();
  }, [loadSummary]);

  // Fixture telemetry derived consistently from official Admin & Finance fixture builders
  const devFinance = useMemo(() => {
    if (!usingDevFixtures) return null;
    return buildDevSellingGstDashboard(
      PRESET_TO_FINANCE[datePreset],
      customStart,
      customEnd,
      datePreset === '7d' ? 'partial_missing_cogs' : 'complete'
    );
  }, [customEnd, customStart, datePreset, usingDevFixtures]);

  const financialRange = useMemo(() => {
    if (!usingDevFixtures) {
      if (!liveFinance) return null;
      return {
        periodLabel:
          datePreset === 'custom'
            ? `Custom (${customStart} to ${customEnd} IST)`
            : `${datePreset.toUpperCase()} (IST)`,
        grossSalesInr: liveFinance.grossProductSalesInr,
        discountsInr: liveFinance.totalDiscountsInr,
        refundsInr: liveFinance.totalRefundsInr,
        netRevenueInr: liveFinance.netRevenueInr,
        productCostInr: null,
        shippingCostInr: null,
        otherExpensesInr: null,
        estimatedGrossProfitInr: liveFinance.estimatedProfitInr,
        costCoverageNote:
          liveFinance.estimatedProfitInr !== null
            ? 'Computed from live COGS & expense ledger.'
            : 'COGS or operating expenses incomplete for selected range.',
      };
    }
    if (datePreset === 'custom') {
      return {
        periodLabel: `Custom (${customStart} to ${customEnd} IST)`,
        grossSalesInr: 412600,
        discountsInr: 18400,
        refundsInr: 11490,
        netRevenueInr: 382710,
        productCostInr: null,
        shippingCostInr: null,
        otherExpensesInr: null,
        estimatedGrossProfitInr: null,
        costCoverageNote:
          'Custom range profit requires backend COGS & expense ledger query (`/api/v1/admin/analytics/profit`).',
      };
    }
    return FINANCIAL_BREAKDOWN_BY_RANGE[datePreset];
  }, [customEnd, customStart, datePreset, usingDevFixtures]);

  const kpis = useMemo(() => {
    const lowStockVariants = products.reduce(
      (sum, p) =>
        sum +
        p.variants.filter((v) => v.stockQty > 0 && v.stockQty <= v.lowStockThreshold).length,
      0
    );
    const outOfStockVariants = products.reduce(
      (sum, p) => sum + p.variants.filter((v) => v.stockQty <= 0).length,
      0
    );
    const pendingOrders =
      remoteSummary?.kpis?.pendingOrdersCount ??
      orders.filter((o) => o.orderStatus === 'payment_pending' || o.orderStatus === 'confirmed')
        .length;

    const todayOrdersCount = usingDevFixtures
      ? orders.filter((o) => o.orderDateIst.includes('02 Dec 2026')).length
      : liveOrdersTodayCount;

    return {
      lowStockVariants: remoteSummary?.kpis?.lowStockVariantsCount ?? lowStockVariants,
      outOfStockVariants: remoteSummary?.kpis?.outOfStockVariantsCount ?? outOfStockVariants,
      pendingOrders,
      totalOrders: orders.length,
      todayOrdersCount,
      totalCustomers: usingDevFixtures ? customers.length : liveCustomerCount,
      returnsCount: remoteSummary?.kpis?.pendingReturnsCount ?? returns.length,
    };
  }, [customers.length, liveCustomerCount, liveOrdersTodayCount, orders, products, remoteSummary, returns.length, usingDevFixtures]);

  const topSellingItems: TopProductItem[] = useMemo(() => {
    if (!usingDevFixtures || !devFinance) return [];
    return [...devFinance.productRows]
      .sort((a, b) => b.netSalesInr - a.netSalesInr)
      .slice(0, 5)
      .map((row) => ({
        productId: row.productId,
        name: row.name,
        sku: row.sku,
        unitsSold: row.unitsSold,
        revenueInr: row.netSalesInr,
        availableStock: null,
      }));
  }, [devFinance, usingDevFixtures]);

  const activeLogs =
    remoteSummary?.recentLogs && remoteSummary.recentLogs.length > 0
      ? remoteSummary.recentLogs
      : activityLogs;

  const isLoading = !usingDevFixtures && (summaryLoading || loadingLiveModules);

  if (!hasPermission('dashboard:view')) return <p role="alert">Dashboard access unavailable.</p>;

  // Stage R — One shared Admin app, role-tailored operational landing views ("Jaisa naam, waisa kaam")
  if (session.role !== 'OWNER') {
    const sharedWorkspaceProps = {
      loading: isLoading,
      usingDevFixtures,
      hasBackendError: Boolean(summaryError || liveSyncError),
      errorMessage: summaryError || liveSyncError,
      onRefresh: () => {
        void Promise.all([loadSummary(), refreshLiveModules()]);
      },
      orders,
      products,
      collections,
      drops,
      shipments,
      returns,
      activityLogs: activeLogs,
      pendingOrdersCount: kpis.pendingOrders,
      lowStockCount: kpis.lowStockVariants,
      outOfStockCount: kpis.outOfStockVariants,
      allowedPaths: new Set(getV1VisibleAdminNavItems(hasPermission).map(item => item.to)),
      canManageInventory: hasPermission('inventory:write'),
      pendingReturnsCount: usingDevFixtures ? kpis.returnsCount : remoteSummary?.kpis?.pendingReturnsCount,
      canReadFinance,
    };

    if (session.role === 'MANAGER') {
      return <ManagerWorkspace {...sharedWorkspaceProps} />;
    }
    if (session.role === 'ORDER_STAFF') {
      return <OrderStaffWorkspace {...sharedWorkspaceProps} />;
    }
    if (session.role === 'CONTENT_STAFF') {
      return <ContentStaffWorkspace {...sharedWorkspaceProps} />;
    }
    if (session.role === 'INVENTORY_STAFF') {
      return <InventoryStaffWorkspace {...sharedWorkspaceProps} />;
    }
    if (session.role === 'CUSTOMER_SUPPORT') {
      return <Navigate to="/support" replace />;
    }
    return <p role="alert">Workspace unavailable.</p>;
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={`COMMAND CENTER · ${session.role}`}
        title="Executive Command Center"
        description="Unified telemetry across VIDEYA revenue, IST order fulfillment, SKU inventory health, shipments, and collection performance."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <div
              role="group"
              aria-label="Dashboard date range"
              className="inline-flex flex-wrap bg-white border border-[#E2E8F0] rounded-[10px] p-1 gap-0.5 shadow-sm"
            >
              {(
                [
                  ['today', 'Today'],
                  ['7d', 'Last 7D'],
                  ['30d', 'Last 30D'],
                  ['month', 'This Month'],
                  ['custom', 'Custom'],
                ] as Array<[DatePreset, string]>
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setDatePreset(key)}
                  aria-pressed={datePreset === key}
                  className={`min-h-[34px] px-3 py-1 text-xs font-medium rounded-[7px] transition-colors cursor-pointer ${
                    datePreset === key
                      ? 'bg-[#0A84FF] text-white font-semibold shadow-sm'
                      : 'text-[#64748B] hover:text-[#111827] hover:bg-[#F5F7FA]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {!usingDevFixtures && (
              <button
                type="button"
                onClick={() => {
                  void Promise.all([loadSummary(), refreshLiveModules()]);
                }}
                className="min-h-[40px] px-3.5 py-2 bg-white border border-[#E2E8F0] hover:border-[#0A84FF] text-[#111827] hover:text-[#0A84FF] rounded-[10px] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <RefreshCcw className="w-3.5 h-3.5" /> Refresh
              </button>
            )}
          </div>
        }
      />

      {datePreset === 'custom' && (
        <div className="bg-white border border-[#E2E8F0] rounded-[12px] p-4 flex flex-wrap items-center gap-3 text-xs shadow-sm">
          <Calendar className="w-4 h-4 text-[#0A84FF]" />
          <span className="font-mono text-[11px] uppercase tracking-[0.1em] font-semibold text-[#111827]">
            IST Window:
          </span>
          <input
            type="date"
            aria-label="Custom start date"
            value={customStart}
            onChange={(e) => setCustomStart(e.target.value)}
            className="min-h-[36px] px-2.5 py-1 border border-[#E2E8F0] focus:border-[#0A84FF] focus:outline-none rounded-[8px] font-mono text-xs text-[#111827]"
          />
          <span className="text-[#64748B]">to</span>
          <input
            type="date"
            aria-label="Custom end date"
            value={customEnd}
            onChange={(e) => setCustomEnd(e.target.value)}
            className="min-h-[36px] px-2.5 py-1 border border-[#E2E8F0] focus:border-[#0A84FF] focus:outline-none rounded-[8px] font-mono text-xs text-[#111827]"
          />
        </div>
      )}

      {/* Truthful API Notice Banner when Live Backend Fails */}
      {!usingDevFixtures && (summaryError || liveSyncError) && (
        <div
          role="alert"
          className="bg-[#DC2626]/[0.06] border border-[#DC2626]/25 rounded-[12px] p-4 flex flex-wrap items-center justify-between gap-3 text-xs"
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 text-[#DC2626] shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold text-[#111827]">
                Backend Telemetry Temporarily Unavailable
              </p>
              <p className="text-[#64748B] mt-0.5">
                {summaryError || liveSyncError} Metrics below never display fabricated placeholders.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              void Promise.all([loadSummary(), refreshLiveModules()]);
            }}
            className="px-3 py-1.5 bg-white border border-[#E2E8F0] hover:border-[#DC2626] text-[#111827] rounded-[8px] font-semibold cursor-pointer"
          >
            Retry Sync
          </button>
        </div>
      )}

      {/* 1. Primary 4 KPI Cards */}
      <section
        aria-label="Primary Command Center KPIs"
        className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4"
      >
        {canReadAnalytics || canReadFinance ? (
          <StatCard
            label="Active Paid Product Sales"
            tone="accent"
            loading={isLoading}
            errorMessage={!usingDevFixtures && summaryError ? 'Awaiting finance API' : null}
            value={financialRange ? formatInr(financialRange.grossSalesInr) : 'Awaiting API'}
            subtext={
              financialRange
                ? `${financialRange.periodLabel} · Paid non-cancelled orders (excl. unpaid COD)`
                : 'Connect /api/v1/admin/finance/overview'
            }
            delta={
              devFinance?.overview.deltasPercent?.grossProductSales !== undefined
                ? {
                    valueLabel: `+${devFinance.overview.deltasPercent.grossProductSales}%`,
                    direction: 'up',
                  }
                : null
            }
            icon={<IndianRupee className="w-4 h-4" />}
          />
        ) : (
          <StatCard
            label="Total Sales"
            value="Restricted"
            subtext="Requires analytics or finance read role"
            icon={<IndianRupee className="w-4 h-4" />}
          />
        )}

        {canReadOrders && (
          <StatCard
            label="Orders Today"
            loading={isLoading}
            value={
              kpis.todayOrdersCount !== null ? kpis.todayOrdersCount : 'Awaiting API'
            }
            subtext={
              `${kpis.totalOrders} total orders loaded`
            }
            delta={
              devFinance?.overview.deltasPercent?.totalOrders !== undefined
                ? {
                    valueLabel: `+${devFinance.overview.deltasPercent.totalOrders}%`,
                    direction: 'up',
                  }
                : null
            }
            icon={<ShoppingBag className="w-4 h-4" />}
          />
        )}

        {canReadInventory && (
          <StatCard
            label="Low Stock Items"
            tone={kpis.lowStockVariants > 0 || kpis.outOfStockVariants > 0 ? 'warning' : 'success'}
            loading={isLoading}
            value={
              usingDevFixtures || products.length > 0 || remoteSummary
                ? kpis.lowStockVariants
                : 'Awaiting API'
            }
            subtext={
              usingDevFixtures || products.length > 0 || remoteSummary
                ? `${kpis.outOfStockVariants} variants completely out of stock`
                : 'Connect /api/v1/admin/products'
            }
            icon={<AlertTriangle className="w-4 h-4" />}
          />
        )}

        {canReadCustomers ? (
          <StatCard
            label="Total Customers"
            loading={isLoading}
            value={
              kpis.totalCustomers !== null ? kpis.totalCustomers : 'Awaiting API'
            }
            subtext={
              kpis.totalCustomers !== null
                ? 'Active profiles (authoritative CRM summary)'
                : 'Connect /api/v1/admin/customers/summary'
            }
            icon={<Users className="w-4 h-4" />}
          />
        ) : (
          <StatCard
            label="Pending Returns"
            loading={isLoading}
            value={
              canReadReturns && (usingDevFixtures || remoteSummary)
                ? kpis.returnsCount
                : 'Restricted'
            }
            subtext="Role-scoped operations counter"
            icon={<RefreshCcw className="w-4 h-4" />}
          />
        )}
      </section>

      {/* 2. Secondary Financial & Fulfillment KPI Row (Strictly Non-Invented & RBAC-Gated) */}
      {(canReadAnalytics || canReadFinance || canReadOrders || canReadReturns) && (
        <section
          aria-label="Secondary Financial and Operational KPIs"
          className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4"
        >
          {(canReadAnalytics || canReadFinance) && (
            <StatCard
              label="Net Paid Order Scope (Not Bank Cash / Profit)"
              loading={isLoading}
              value={financialRange ? formatInr(financialRange.netRevenueInr) : 'Awaiting API'}
              subtext={
                financialRange
                  ? `Active paid net of refunds · Discounts -${formatInr(financialRange.discountsInr)} · Refunds -${formatInr(financialRange.refundsInr)}`
                  : 'See Selling & GST Count for live ledger'
              }
              delta={
                devFinance?.overview.deltasPercent?.netRevenue !== undefined
                  ? {
                      valueLabel: `+${devFinance.overview.deltasPercent.netRevenue}%`,
                      direction: 'up',
                    }
                  : null
              }
              icon={<TrendingUp className="w-4 h-4" />}
            />
          )}

          {(canReadAnalytics || canReadFinance) && (
            <StatCard
              label="Gross Profit (Est.)"
              tone={
                !canSeeFinancialDetails
                  ? 'default'
                  : financialRange?.estimatedGrossProfitInr !== null
                  ? 'success'
                  : 'warning'
              }
              loading={isLoading}
              value={
                !canSeeFinancialDetails
                  ? 'OWNER ONLY'
                  : financialRange && financialRange.estimatedGrossProfitInr !== null
                  ? formatInr(financialRange.estimatedGrossProfitInr)
                  : financialRange
                  ? 'COGS Incomplete'
                  : 'Awaiting API'
              }
              subtext={
                !canSeeFinancialDetails
                  ? 'Requires `analytics:financial_details` permission'
                  : financialRange?.costCoverageNote ?? 'See Selling & GST Count for profit ledger'
              }
              icon={<Wallet className="w-4 h-4" />}
            />
          )}

          {canReadOrders && (
            <StatCard
              label="Pending Orders"
              tone={kpis.pendingOrders > 0 ? 'warning' : 'default'}
              loading={isLoading}
              value={
                usingDevFixtures || orders.length > 0 || remoteSummary
                  ? kpis.pendingOrders
                  : 'Awaiting API'
              }
              subtext="Payment pending or awaiting confirmation"
              icon={<Clock className="w-4 h-4" />}
            />
          )}

          {canReadReturns && (
            <StatCard
              label="Returns Queue"
              tone={kpis.returnsCount > 0 ? 'accent' : 'default'}
              loading={isLoading}
              value={
                usingDevFixtures || returns.length > 0 || remoteSummary
                  ? kpis.returnsCount
                  : 'Awaiting API'
              }
              subtext="Active exchanges & refund requests"
              icon={<RefreshCcw className="w-4 h-4" />}
            />
          )}
        </section>
      )}

      {/* 3. Main Charts & Stock Row: Sales Overview (8 cols) + Inventory Status (4 cols) */}
      {(canReadAnalytics || canReadFinance || canReadInventory) && (
        <section
          aria-label="Sales Overview and Inventory Health"
          className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch"
        >
          {(canReadAnalytics || canReadFinance) && (
            <div className={canReadInventory ? 'lg:col-span-8' : 'lg:col-span-12'}>
              <SalesOverviewChart
                trendsByGranularity={devFinance ? devFinance.trends : liveTrends}
                loading={isLoading}
                errorMessage={!usingDevFixtures && summaryError ? summaryError : null}
                onRetry={() => {
                  void loadSummary();
                }}
                showFinanceLink={canReadFinance}
              />
            </div>
          )}

          {canReadInventory && (
            <div className={canReadAnalytics || canReadFinance ? 'lg:col-span-4' : 'lg:col-span-12'}>
              <InventoryStatusCard
                products={products}
                loading={isLoading}
                canManageInventory={hasPermission('inventory:read')}
              />
            </div>
          )}
        </section>
      )}

      {/* 4. Fulfillment & Logistics Row: Recent Orders (8 cols) + Shipment Donut (4 cols) */}
      {(canReadOrders || canReadShipping) && (
        <section
          aria-label="Orders, Top Products, and Shipment Telemetry"
          className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch"
        >
          {canReadOrders && (
            <div className={canReadShipping ? 'lg:col-span-8' : 'lg:col-span-12'}>
              <RecentOrdersCard showAmounts={canReadFinance} orders={orders} loading={isLoading} />
            </div>
          )}

          {canReadShipping && (
            <div className={canReadOrders ? 'lg:col-span-4' : 'lg:col-span-12'}>
              <ShipmentStatusChart shipments={shipments} loading={isLoading} />
            </div>
          )}
        </section>
      )}

      {/* 5. Product Performance & Customer Insights Row */}
      {(canReadAnalytics || canReadFinance || canReadCustomers) && (
        <section
          aria-label="Product Performance and Customer Insights"
          className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch"
        >
          {(canReadAnalytics || canReadFinance) && (
            <div className={canReadCustomers ? 'lg:col-span-7' : 'lg:col-span-12'}>
              <TopSellingProductsCard
                items={topSellingItems}
                products={products}
                loading={isLoading}
                unavailableReason={
                  usingDevFixtures
                    ? null
                    : 'Awaiting live backend `/api/v1/admin/finance/products` sales totals.'
                }
              />
            </div>
          )}

          {canReadCustomers && (
            <div className={canReadAnalytics || canReadFinance ? 'lg:col-span-5' : 'lg:col-span-12'}>
              <CustomerActivityCard
                customers={customers}
                totalCustomersOverride={usingDevFixtures ? kpis.totalCustomers : null}
                growthPercent={null}
                usingDevFixtures={usingDevFixtures}
                canReadCustomers={canReadCustomers}
                loading={isLoading}
              />
            </div>
          )}
        </section>
      )}

      {/* 6. Marketing & Collections Performance + Operational Audit Stream */}
      {(canReadCollections || canReadLogs) && (
        <section
          aria-label="Customer Activity and Marketing Performance"
          className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch"
        >
          {canReadCollections && (
            <div className={canReadLogs ? 'lg:col-span-7' : 'lg:col-span-12'}>
              <MarketingPerformanceCard
                collections={collections}
                products={products}
                productFinanceRows={devFinance ? devFinance.productRows : []}
                discounts={discounts}
                drops={drops}
                usingDevFixtures={usingDevFixtures}
                canReadCollections={canReadCollections}
                loading={isLoading}
              />
            </div>
          )}

          {canReadLogs && (
            <div className={canReadCollections ? 'lg:col-span-5' : 'lg:col-span-12'}>
              <SectionCard
                eyebrow="IMMUTABLE AUDIT STREAM"
                title="Recent Admin Activity"
                className="h-full flex flex-col justify-between"
                action={
                  <Link
                    to="/activity-logs"
                    className="text-xs font-semibold text-[#0A84FF] hover:text-[#0066CC]"
                  >
                    All Logs →
                  </Link>
                }
              >
                {activeLogs.length === 0 ? (
                  <p className="text-xs text-[#64748B]">
                    No activity log entries loaded yet.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {activeLogs.slice(0, 4).map((log) => (
                      <div
                        key={log.id}
                        className="p-3 rounded-[10px] border border-[#E2E8F0] bg-[#F8FAFC] space-y-1"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-[#111827] truncate">
                            {log.action}
                          </span>
                          <StatusBadge label={log.resourceType} tone="neutral" />
                        </div>
                        <p className="text-xs text-[#64748B] truncate">{log.resourceLabel}</p>
                        <p className="font-mono text-[10px] text-[#64748B] pt-0.5">
                          {log.adminName} · {log.timestampIst}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </SectionCard>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
