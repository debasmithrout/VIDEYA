import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  BarChart3,
  Calendar,
  Download,
  ExternalLink,
  IndianRupee,
  Layers,
  Percent,
  RefreshCw,
  ShoppingBag,
  TrendingUp,
} from 'lucide-react';
import {
  EmptyState,
  PageHeader,
  PermissionRequired,
  StatCard,
  StatusBadge,
} from '@/components/common/AdminPrimitives';
import {
  InlineFeedback,
  ModuleLoadingSkeleton,
  ModuleUnavailableState,
} from '@/components/common/CommercePrimitives';
import {
  AnalyticsPaymentReturnsPanel,
  AnalyticsProductCategoryPanel,
  AnalyticsProfitabilityPanel,
} from '@/components/finance/AnalyticsBreakdownPanels';
import { RevenuePerformanceChart } from '@/components/finance/RevenuePerformanceChart';
import {
  FINANCE_DATE_PRESETS,
  isValidCustomDateRange,
} from '@/components/finance/financeDisplayHelpers';
import { useAdminAuth } from '@/context/AdminAuthContext';
import { isDevFixtureModeEnabled } from '@/services/adminApiClient';
import {
  downloadCsvWithMetadata,
  fetchSellingGstDashboard,
  FinanceServiceError,
} from '@/services/sellingGstService';
import type {
  DevFinanceScenario,
  FinanceDatePreset,
  FinanceErrorCategory,
  SellingGstDashboardData,
} from '@/types/sellingGst';
import { formatInr } from '@/utils/format';

export function AnalyticsPage() {
  return (
    <PermissionRequired permission="analytics:read">
      <AnalyticsContent />
    </PermissionRequired>
  );
}

export function AnalyticsContent() {
  const { authStatus, hasPermission } = useAdminAuth();
  const isDevPreview =
    (import.meta.env.DEV || __VIDEYA_PREVIEW_DEMO__) &&
    isDevFixtureModeEnabled() &&
    authStatus === 'dev_fixture_preview';

  const canSeeFinancialDetails = hasPermission('analytics:financial_details');
  const canSeeCost = hasPermission('products:cost_read') || canSeeFinancialDetails;
  const canExport = hasPermission('finance:export');
  const canReadOrders = hasPermission('orders:read') || canSeeFinancialDetails;
  const canReadProducts =
    hasPermission('products:read') ||
    hasPermission('inventory:read') ||
    canSeeFinancialDetails;

  const [preset, setPreset] = useState<FinanceDatePreset>('30d');
  const [startDateIst, setStartDateIst] = useState(() => {
    const d = new Date(Date.now() + 5.5 * 3600_000 - 29 * 86_400_000);
    return d.toISOString().slice(0, 10);
  });
  const [endDateIst, setEndDateIst] = useState(() => {
    const d = new Date(Date.now() + 5.5 * 3600_000);
    return d.toISOString().slice(0, 10);
  });
  const [devScenario, setDevScenario] = useState<DevFinanceScenario>('complete');
  const [data, setData] = useState<SellingGstDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorState, setErrorState] = useState<{
    message: string;
    category: FinanceErrorCategory;
    status: number;
  } | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const requestSeqRef = useRef(0);
  const customRangeValid = isValidCustomDateRange(preset, startDateIst, endDateIst);

  const loadAnalytics = useCallback(async () => {
    if (!customRangeValid) return;
    const reqId = ++requestSeqRef.current;
    setLoading(true);
    setErrorState(null);
    try {
      const res = await fetchSellingGstDashboard({
        preset,
        startDateIst,
        endDateIst,
        isDevPreview,
        devScenario,
        permissions: {
          canSeeFinancialDetails,
          canSeeCost,
          canReadOrders,
          canReadProducts,
        },
      });
      if (reqId !== requestSeqRef.current) return;
      setData(res);
    } catch (err) {
      if (reqId !== requestSeqRef.current) return;
      if (err instanceof FinanceServiceError) {
        setErrorState({
          message: err.message,
          category: err.category,
          status: err.status,
        });
      } else {
        setErrorState({
          message:
            err instanceof Error
              ? err.message
              : 'Unable to reach analytics endpoint (/api/v1/admin/finance/*).',
          category: 'network',
          status: 0,
        });
      }
      setData(null);
    } finally {
      if (reqId === requestSeqRef.current) {
        setLoading(false);
      }
    }
  }, [
    canReadOrders,
    canReadProducts,
    canSeeCost,
    canSeeFinancialDetails,
    customRangeValid,
    devScenario,
    endDateIst,
    isDevPreview,
    preset,
    startDateIst,
  ]);

  useEffect(() => {
    void loadAnalytics();
  }, [loadAnalytics]);

  const handleExportOverview = () => {
    if (!data || !canExport) return;
    downloadCsvWithMetadata({
      filename: `videya-analytics-overview-${preset}.csv`,
      reportTitle: 'VIDEYA Financial Intelligence — Business Analytics Overview (Loaded Scope)',
      data,
      headers: ['Metric', 'Value', 'Scope Note'],
      rows: [
        ['Gross Product Sales (INR)', data.overview.grossProductSalesInr, data.dateRange.periodLabel],
        ['Total Discounts (INR)', data.overview.totalDiscountsInr, data.dateRange.periodLabel],
        ['Net Product Sales (INR)', data.overview.netProductSalesInr, data.dateRange.periodLabel],
        ['Total Refunds (INR)', data.overview.totalRefundsInr, data.dateRange.periodLabel],
        ['Net Revenue (Excl. Profit) (INR)', data.overview.netRevenueInr, data.dateRange.periodLabel],
        [
          'Estimated Gross Profit (INR)',
          canSeeFinancialDetails ? data.profitWaterfall.grossProfitInr : 'RESTRICTED',
          'Non-statutory estimate',
        ],
        [
          'Loaded Ledger Orders Count',
          data.sectionStatus?.orders?.status === 'ok' ? data.orderRows.length : 'RESTRICTED',
          'Loaded order rows scope',
        ],
      ],
    });
    setToast('Exported Analytics overview CSV (loaded scope).');
  };

  const formatDelta = (delta: number | null | undefined) => {
    if (delta === null || delta === undefined || !Number.isFinite(delta)) return undefined;
    return {
      valueLabel: `${delta >= 0 ? '+' : ''}${delta.toFixed(1)}% vs prev`,
      direction: delta > 0 ? ('up' as const) : delta < 0 ? ('down' as const) : ('neutral' as const),
    };
  };

  const ordersCount =
    data?.sectionStatus?.orders?.status === 'ok' ? data.orderRows.length : null;
  const avgOrderValueInr =
    data && ordersCount !== null && ordersCount > 0
      ? Math.round(
          data.orderRows.reduce((sum, o) => sum + o.finalOrderValueInr, 0) / ordersCount
        )
      : null;

  const grossProfit =
    canSeeFinancialDetails && data?.profitWaterfall.calculable
      ? data.profitWaterfall.grossProfitInr
      : null;
  const grossMarginPct =
    grossProfit !== null && data && data.profitWaterfall.netSalesInr > 0
      ? Number(((grossProfit / data.profitWaterfall.netSalesInr) * 100).toFixed(1))
      : null;

  return (
    <div className="space-y-6 admin-enter">
      <PageHeader
        eyebrow="FINANCIAL INTELLIGENCE · BUSINESS OVERVIEW"
        title="Analytics & Performance"
        description={
          data
            ? `Reporting Period: ${data.dateRange.periodLabel} · ${data.completenessNote}`
            : 'Monitor gross sales, net revenue, profitability, category mix, cashfree payment states, and return impact.'
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Link
              to="/selling-gst"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-[8px] border border-[#E2E8F0] bg-white hover:border-[#0A84FF] text-xs font-semibold text-[#111827]"
            >
              Open Selling &amp; GST
              <ExternalLink className="w-3.5 h-3.5 text-[#0A84FF]" />
            </Link>
            {canExport && (
              <button
                type="button"
                disabled={!data}
                onClick={handleExportOverview}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[8px] border border-[#E2E8F0] bg-white hover:bg-[#F8FAFC] disabled:opacity-50 text-xs font-semibold text-[#111827] cursor-pointer"
              >
                <Download className="w-3.5 h-3.5 text-[#0A84FF]" />
                Export Loaded CSV
              </button>
            )}
            <button
              type="button"
              disabled={loading}
              onClick={() => void loadAnalytics()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[8px] bg-[#0A84FF] hover:bg-[#006FE0] disabled:opacity-60 text-white text-xs font-semibold cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          </div>
        }
      />

      {/* Freshness Banner + Dev Scenario Selector */}
      <div className="admin-card p-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 text-xs">
          <StatusBadge
            label={
              data
                ? data.dataSourceMode === 'LIVE_BACKEND_DATA'
                  ? 'Live Backend Verified'
                  : data.dataSourceMode.replace(/_/g, ' ')
                : errorState
                  ? 'API Attention'
                  : 'Syncing'
            }
            tone={
              errorState
                ? 'error'
                : data?.dataSourceMode === 'LIVE_BACKEND_DATA'
                  ? 'success'
                  : isDevPreview
                    ? 'warning'
                    : 'accent'
            }
          />
          <span className="text-[#475569] font-mono text-[11px]">
            {data?.freshnessLabel ||
              errorState?.message ||
              'Querying /api/v1/admin/finance/* in Asia/Kolkata IST'}
          </span>
        </div>

        {isDevPreview && (
          <label className="inline-flex items-center gap-2 text-xs">
            <span className="font-mono text-[10px] uppercase text-[#64748B]">Dev Scenario</span>
            <select
              aria-label="Analytics Dev Data Scenario"
              value={devScenario}
              onChange={(e) => setDevScenario(e.target.value as DevFinanceScenario)}
              className="px-2.5 py-1 rounded-[6px] border border-[#E2E8F0] bg-[#F8FAFC] font-mono text-[11px] font-semibold text-[#111827]"
            >
              <option value="complete">Development Preview</option>
              <option value="partial_missing_cogs">Partial (Missing COGS)</option>
              <option value="gst_pending">GST Pending Backend</option>
              <option value="empty">Empty Period (0 Orders)</option>
              <option value="api_offline">Backend Offline</option>
            </select>
          </label>
        )}
      </div>

      {toast && (
        <InlineFeedback tone="success" message={toast} onDismiss={() => setToast(null)} />
      )}

      {/* Date Range Controls */}
      <div className="admin-card p-4 space-y-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <Calendar className="w-4 h-4 text-[#0A84FF] mr-1" />
          {FINANCE_DATE_PRESETS.map((p) => (
            <button
              key={p.key}
              type="button"
              aria-pressed={preset === p.key}
              onClick={() => setPreset(p.key)}
              className={`px-3 py-1.5 rounded-[8px] border text-xs font-medium transition-colors cursor-pointer ${
                preset === p.key
                  ? 'bg-[#0A84FF] border-[#0A84FF] text-white font-semibold'
                  : 'bg-white border-[#E2E8F0] text-[#475569] hover:border-[#94A3B8] hover:text-[#111827]'
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>

        {preset === 'custom' && (
          <div className="flex flex-wrap items-center gap-3 pt-1 text-xs">
            <label className="inline-flex items-center gap-1.5 text-[#475569]">
              <span className="font-mono text-[11px]">From (IST)</span>
              <input
                type="date"
                value={startDateIst}
                onChange={(e) => setStartDateIst(e.target.value)}
                aria-label="Analytics custom start date"
                className="px-2.5 py-1.5 border border-[#E2E8F0] rounded-[6px] font-mono text-xs"
              />
            </label>
            <label className="inline-flex items-center gap-1.5 text-[#475569]">
              <span className="font-mono text-[11px]">To (IST)</span>
              <input
                type="date"
                value={endDateIst}
                onChange={(e) => setEndDateIst(e.target.value)}
                aria-label="Analytics custom end date"
                className="px-2.5 py-1.5 border border-[#E2E8F0] rounded-[6px] font-mono text-xs"
              />
            </label>
            {!customRangeValid && (
              <span className="text-xs font-semibold text-[#DC2626]">
                End date must be on or after start date.
              </span>
            )}
          </div>
        )}
      </div>

      {loading && !data ? (
        <ModuleLoadingSkeleton rows={6} />
      ) : errorState ? (
        <ModuleUnavailableState
          title={
            errorState.category === 'session_expired'
              ? 'Session Expired (HTTP 401)'
              : errorState.category === 'forbidden'
                ? 'Restricted Financial Scope (HTTP 403)'
                : 'Analytics Data Unavailable'
          }
          message={errorState.message}
          onRetry={() => void loadAnalytics()}
          retrying={loading}
        />
      ) : !data ? (
        <EmptyState
          title="No Analytics Data"
          message="Adjust date range parameters or retry syncing with the backend."
        />
      ) : (
        <>
          {/* Primary KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
            <StatCard
              label="Gross Sales"
              value={formatInr(data.overview.grossProductSalesInr)}
              subtext="Before discounts & refunds"
              delta={formatDelta(data.overview.deltasPercent.grossProductSales)}
              icon={<IndianRupee className="w-4 h-4" />}
              tone="default"
              loading={loading}
            />
            <StatCard
              label="Net Revenue (Not Profit)"
              value={formatInr(data.overview.netRevenueInr)}
              subtext="Collections - discounts - refunds"
              delta={formatDelta(data.overview.deltasPercent.netRevenue)}
              icon={<BarChart3 className="w-4 h-4" />}
              tone="accent"
              loading={loading}
            />
            <StatCard
              label="Loaded Orders"
              value={ordersCount !== null ? ordersCount : 'Restricted'}
              subtext={
                ordersCount !== null
                  ? 'Loaded ledger order count'
                  : 'Requires orders:read'
              }
              delta={formatDelta(data.overview.deltasPercent.totalOrders)}
              icon={<ShoppingBag className="w-4 h-4" />}
              tone="default"
              loading={loading}
            />
            <StatCard
              label="Loaded Avg Order Value"
              value={
                ordersCount === null
                  ? 'Restricted'
                  : avgOrderValueInr !== null
                    ? formatInr(avgOrderValueInr)
                    : '— (0 orders)'
              }
              subtext={
                avgOrderValueInr !== null
                  ? `Mean across ${ordersCount} ledger rows`
                  : 'Requires >= 1 order'
              }
              icon={<Layers className="w-4 h-4" />}
              tone="default"
              loading={loading}
            />
            <StatCard
              label="Gross Profit (Est.)"
              value={
                !canSeeFinancialDetails
                  ? 'OWNER ONLY'
                  : grossProfit !== null
                    ? formatInr(grossProfit)
                    : 'Unavailable'
              }
              subtext={
                !canSeeFinancialDetails
                  ? 'Restricted by RBAC'
                  : grossProfit !== null
                    ? 'Net sales minus COGS'
                    : 'Missing COGS records'
              }
              icon={<TrendingUp className="w-4 h-4" />}
              tone={grossProfit !== null ? 'success' : 'warning'}
              loading={loading}
            />
            <StatCard
              label="Gross Margin %"
              value={
                !canSeeFinancialDetails
                  ? 'OWNER ONLY'
                  : grossMarginPct !== null
                    ? `${grossMarginPct}%`
                    : 'Unavailable'
              }
              subtext="Excludes unrecorded OpEx"
              icon={<Percent className="w-4 h-4" />}
              tone={grossMarginPct !== null ? 'success' : 'warning'}
              loading={loading}
            />
          </div>

          {/* Primary Interactive Chart */}
          <RevenuePerformanceChart
            trends={data.trends}
            loading={loading}
            gstAvailable={data.gstSummary.available}
            canSeeProfit={canSeeFinancialDetails}
            profitCalculable={data.profitWaterfall.calculable}
            sectionStatus={data.sectionStatus}
            periodLabel={data.dateRange.periodLabel}
          />

          {/* Profitability Analytics */}
          <AnalyticsProfitabilityPanel
            data={data}
            canSeeFinancialDetails={canSeeFinancialDetails}
          />

          {/* Product & Category Performance */}
          <AnalyticsProductCategoryPanel
            data={data}
            canSeeCost={canSeeCost}
            canSeeFinancialDetails={canSeeFinancialDetails}
          />

          {/* Payment Performance + Returns & Refunds */}
          <AnalyticsPaymentReturnsPanel data={data} />
        </>
      )}
    </div>
  );
}
