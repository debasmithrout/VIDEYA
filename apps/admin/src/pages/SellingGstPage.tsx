import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Calendar,
  Download,
  ExternalLink,
  Info,
  RefreshCw,
} from 'lucide-react';
import {
  EmptyState,
  PageHeader,
  PermissionRequired,
  StatusBadge,
} from '@/components/common/AdminPrimitives';
import {
  FilterChipBar,
  InlineFeedback,
  MediaThumb,
  ModuleLoadingSkeleton,
  ModuleUnavailableState,
  PaginationBar,
  SearchField,
} from '@/components/common/CommercePrimitives';
import { SellingGstCharts } from '@/components/finance/SellingGstCharts';
import { SellingGstLedgerModal } from '@/components/finance/SellingGstLedgerModal';
import { SellingGstCoreBreakdowns } from '@/components/finance/SellingGstSections';
import {
  FINANCE_DATE_PRESETS,
  type LedgerSortOption,
  filterAndSortLedgerOrders,
  isValidCustomDateRange,
} from '@/components/finance/financeDisplayHelpers';
import { useAdminAuth } from '@/context/AdminAuthContext';
import { isDevFixtureModeEnabled } from '@/services/adminApiClient';
import {
  downloadCsvWithMetadata,
  exportAdminFinanceReportCsv,
  fetchSellingGstDashboard,
  FinanceServiceError,
} from '@/services/sellingGstService';
import type { GarmentCategory } from '@/types/admin';
import type {
  DevFinanceScenario,
  FinanceDatePreset,
  FinanceErrorCategory,
  OrderFinanceLedgerRow,
  SellingGstDashboardData,
} from '@/types/sellingGst';
import { formatInr } from '@/utils/format';

type WorkspaceTab = 'all' | 'summary' | 'gst_charts' | 'ledger';

export function SellingGstPage() {
  return (
    <PermissionRequired permission="finance:read">
      <SellingGstContent />
    </PermissionRequired>
  );
}

export function SellingGstContent() {
  const { authStatus, session, hasPermission } = useAdminAuth();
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
  const [workspaceTab, setWorkspaceTab] = useState<WorkspaceTab>('all');

  const [data, setData] = useState<SellingGstDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorState, setErrorState] = useState<{
    message: string;
    category: FinanceErrorCategory;
    status: number;
  } | null>(null);
  const [exportToast, setExportToast] = useState<string | null>(null);

  const [expandedSections, setExpandedSections] = useState<
    Record<'A' | 'C' | 'D' | 'E', boolean>
  >({ A: true, C: true, D: true, E: true });

  // Product table controls
  const [productQuery, setProductQuery] = useState('');
  const [productCategory, setProductCategory] = useState<'all' | GarmentCategory>('all');
  const [productSort, setProductSort] = useState<'netSales' | 'units' | 'grossSales' | 'profit'>(
    'netSales'
  );
  const [productPage, setProductPage] = useState(1);
  const [productPageSize, setProductPageSize] = useState(10);

  // Order transaction table controls
  const [orderQuery, setOrderQuery] = useState('');
  const [orderPaymentFilter, setOrderPaymentFilter] = useState<
    'all' | OrderFinanceLedgerRow['paymentStatus']
  >('all');
  const [orderSort, setOrderSort] = useState<LedgerSortOption>('date_desc');
  const [orderPage, setOrderPage] = useState(1);
  const [orderPageSize, setOrderPageSize] = useState(10);

  const [selectedOrder, setSelectedOrder] = useState<OrderFinanceLedgerRow | null>(null);

  const requestSeqRef = useRef(0);
  const customDateInvalid = !isValidCustomDateRange(preset, startDateIst, endDateIst);

  const loadDashboard = useCallback(async () => {
    if (customDateInvalid) return;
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
              : 'Unable to reach VIDEYA financial reporting backend.',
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
    customDateInvalid,
    devScenario,
    endDateIst,
    isDevPreview,
    preset,
    startDateIst,
  ]);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  const toggleSection = (key: 'A' | 'C' | 'D' | 'E') => {
    setExpandedSections((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const filteredProducts = useMemo(() => {
    if (!data) return [];
    const q = productQuery.trim().toLowerCase();
    const matched = data.productRows.filter((row) => {
      if (productCategory !== 'all' && row.category !== productCategory) return false;
      if (!q) return true;
      return row.name.toLowerCase().includes(q) || row.sku.toLowerCase().includes(q);
    });
    return [...matched].sort((a, b) => {
      if (productSort === 'units') return b.unitsSold - a.unitsSold;
      if (productSort === 'grossSales') return b.grossSalesInr - a.grossSalesInr;
      if (productSort === 'profit') {
        return (b.estimatedGrossProfitInr ?? -Infinity) - (a.estimatedGrossProfitInr ?? -Infinity);
      }
      return b.netSalesInr - a.netSalesInr;
    });
  }, [data, productCategory, productQuery, productSort]);

  const totalProductPages = Math.max(1, Math.ceil(filteredProducts.length / productPageSize));
  useEffect(() => {
    if (productPage > totalProductPages) setProductPage(1);
  }, [productPage, totalProductPages]);
  const pagedProducts = filteredProducts.slice(
    (productPage - 1) * productPageSize,
    productPage * productPageSize
  );

  const filteredOrders = useMemo(
    () =>
      data
        ? filterAndSortLedgerOrders(data.orderRows, {
            query: orderQuery,
            paymentStatus: orderPaymentFilter,
            sort: orderSort,
          })
        : [],
    [data, orderQuery, orderPaymentFilter, orderSort]
  );

  const totalOrderPages = Math.max(1, Math.ceil(filteredOrders.length / orderPageSize));
  useEffect(() => {
    if (orderPage > totalOrderPages) setOrderPage(1);
  }, [orderPage, totalOrderPages]);
  const pagedOrders = filteredOrders.slice(
    (orderPage - 1) * orderPageSize,
    orderPage * orderPageSize
  );

  // CSV Exports (explicit loaded scope + PII omitted + formula injection guard)
  const handleExportFinancialSummary = () => {
    if (!data || !canExport) return;
    downloadCsvWithMetadata({
      filename: `videya-financial-summary-${preset}.csv`,
      reportTitle: 'VIDEYA Selling & GST Count — Financial Summary (Loaded Scope)',
      data,
      headers: ['Metric', 'Amount (INR)'],
      rows: [
        ['Gross Product Sales', data.overview.grossProductSalesInr],
        ['Total Discounts', data.overview.totalDiscountsInr],
        ['Net Product Sales', data.overview.netProductSalesInr],
        ['Delivery Fees Collected', data.overview.deliveryFeesCollectedInr],
        ['Packaging Fees Collected', data.overview.packagingFeesCollectedInr],
        ['Total GST Collected (Not Payable)', data.overview.totalGstInr],
        ['Total Refunds Issued', data.overview.totalRefundsInr],
        ['Net Revenue (Not Profit)', data.overview.netRevenueInr],
        ['Total Expenses', canSeeFinancialDetails ? data.overview.totalExpensesInr : 'RESTRICTED'],
        ['Estimated Operating Profit', canSeeFinancialDetails ? data.overview.estimatedProfitInr : 'RESTRICTED'],
      ],
    });
    setExportToast('Exported loaded Financial Summary CSV (non-statutory preview/summary).');
  };

  const handleExportGstSummary = () => {
    if (!data || !canExport || !data.gstSummary.available) return;
    downloadCsvWithMetadata({
      filename: `videya-gst-summary-${preset}.csv`,
      reportTitle: 'VIDEYA GST Reconciliation Summary (Non-Statutory Filing)',
      data,
      headers: ['Period', 'Taxable Value (INR)', 'CGST (INR)', 'SGST (INR)', 'IGST (INR)', 'Total GST Collected (INR)'],
      rows: data.gstSummary.periodBreakdown.map((g) => [
        g.periodLabel,
        g.taxableValueInr,
        g.cgstInr,
        g.sgstInr,
        g.igstInr,
        g.totalGstInr,
      ]),
    });
    setExportToast('Exported GST Summary CSV with completeness metadata.');
  };

  const handleExportProducts = () => {
    if (!data || !canExport || data.sectionStatus?.products?.status !== 'ok') return;
    downloadCsvWithMetadata({
      filename: `videya-product-sales-${preset}.csv`,
      reportTitle: 'VIDEYA Product Performance Export (Loaded Rows)',
      data,
      headers: [
        'SKU',
        'Product Name',
        'Category',
        'Units Sold',
        'Gross Sales (INR)',
        'Discounts (INR)',
        'Net Sales (INR)',
        'GST (INR)',
        ...(canSeeCost ? ['Product Cost (INR)'] : []),
        ...(canSeeFinancialDetails ? ['Estimated Gross Profit (INR)'] : []),
        'Return Qty',
      ],
      rows: filteredProducts.map((p) => [
        p.sku,
        p.name,
        p.category,
        p.unitsSold,
        p.grossSalesInr,
        p.discountsInr,
        p.netSalesInr,
        p.gstInr,
        ...(canSeeCost ? [p.productCostInr] : []),
        ...(canSeeFinancialDetails ? [p.estimatedGrossProfitInr] : []),
        p.returnQty,
      ]),
    });
    setExportToast(`Exported ${filteredProducts.length} loaded product sales rows.`);
  };

  const handleExportOrders = () => {
    if (!data || !canExport || data.sectionStatus?.orders?.status !== 'ok') return;
    downloadCsvWithMetadata({
      filename: `videya-gst-transactions-${preset}.csv`,
      reportTitle: 'VIDEYA Financial Transaction Ledger (Export Loaded Records · PII Redacted)',
      data,
      headers: [
        'Order Ref',
        'Order Date (IST)',
        'Payment Method',
        'Payment Status',
        'Product Amount (INR)',
        'Discounts (INR)',
        'Delivery Fees (INR)',
        'Packaging Fees (INR)',
        'Taxable Amount (INR)',
        'CGST (INR)',
        'SGST (INR)',
        'IGST (INR)',
        'Refunds (INR)',
        'Final Order Value (INR)',
      ],
      rows: filteredOrders.map((o) => [
        o.orderNumber,
        o.orderDateIst,
        o.paymentMethod,
        o.paymentStatus,
        o.productAmountInr,
        o.discountsInr,
        o.deliveryFeesInr,
        o.packagingFeesInr,
        o.taxableAmountInr,
        o.cgstInr,
        o.sgstInr,
        o.igstInr,
        o.refundsInr,
        o.finalOrderValueInr,
      ]),
    });
    setExportToast(`Exported ${filteredOrders.length} loaded transaction records (PII redacted).`);
  };

  const overviewCards = data
    ? [
        {
          label: '1. Gross Product Sales',
          val: formatInr(data.overview.grossProductSalesInr),
          sub: 'Selling value before discounts',
          tip: 'Total merchandise value before markdowns and coupons.',
          tone: 'default' as const,
        },
        {
          label: '2. Total Discounts',
          val: `-${formatInr(data.overview.totalDiscountsInr)}`,
          sub: 'Markdowns + promo codes',
          tip: 'Promotional deductions applied.',
          tone: 'warning' as const,
        },
        {
          label: '3. Net Product Sales',
          val: formatInr(data.overview.netProductSalesInr),
          sub: 'Gross sales minus discounts',
          tip: 'Product sales prior to shipping/packaging collections.',
          tone: 'default' as const,
        },
        {
          label: '4. Delivery Fees Collected',
          val: formatInr(data.overview.deliveryFeesCollectedInr),
          sub: 'Customer shipping charges',
          tip: 'Separate from actual Shiprocket carrier expense.',
          tone: 'default' as const,
        },
        {
          label: '5. Packaging Fees Collected',
          val: formatInr(data.overview.packagingFeesCollectedInr),
          sub: 'Customer box/wrap fees',
          tip: 'Separate from warehouse packaging procurement.',
          tone: 'default' as const,
        },
        {
          label: '6. Total GST Collected',
          val:
            data.sectionStatus?.gst?.status === 'restricted'
              ? 'RESTRICTED (403)'
              : data.overview.totalGstInr !== null && data.gstSummary.available
                ? formatInr(data.overview.totalGstInr)
                : 'PENDING BACKEND',
          sub:
            data.sectionStatus?.gst?.status === 'restricted'
              ? 'GST requires role authorization'
              : data.gstSummary.available
                ? 'CGST + SGST + IGST (Never counted as profit)'
                : 'GST tables not yet synced',
          tip: 'Tax collected is distinct from net statutory GST payable.',
          tone: data.gstSummary.available ? ('accent' as const) : ('warning' as const),
        },
        {
          label: '7. Total Refunds',
          val: `-${formatInr(data.overview.totalRefundsInr)}`,
          sub: 'Cashfree & credit note refunds',
          tip: 'Refund outflows credited in window.',
          tone: data.overview.totalRefundsInr > 0 ? ('error' as const) : ('default' as const),
        },
        {
          label: '8. Net Revenue (Not Profit)',
          val: formatInr(data.overview.netRevenueInr),
          sub: 'Collections - discounts - refunds',
          tip: 'Top-line inflow prior to COGS and operating costs.',
          tone: 'accent' as const,
        },
        {
          label: '9. Total Expenses',
          val:
            !canSeeFinancialDetails ||
            data.sectionStatus?.expenses?.status === 'restricted'
              ? 'OWNER ONLY'
              : data.sectionStatus?.expenses?.status === 'unavailable'
                ? 'UNAVAILABLE'
                : data.overview.totalExpensesInr !== null
                  ? formatInr(data.overview.totalExpensesInr)
                  : 'INSUFFICIENT DATA',
          sub:
            !canSeeFinancialDetails ||
            data.sectionStatus?.expenses?.status === 'restricted'
              ? 'Requires analytics:financial_details'
              : 'COGS + Shiprocket + Gateway + OpEx',
          tip: 'Recorded product & operating outflows.',
          tone:
            !canSeeFinancialDetails || data.overview.totalExpensesInr === null
              ? ('warning' as const)
              : ('default' as const),
        },
        {
          label: '10. Estimated Profit',
          val:
            !canSeeFinancialDetails ||
            data.sectionStatus?.profit?.status === 'restricted'
              ? 'OWNER ONLY'
              : data.sectionStatus?.profit?.status === 'unavailable'
                ? 'UNAVAILABLE'
                : data.overview.estimatedProfitInr !== null
                  ? formatInr(data.overview.estimatedProfitInr)
                  : 'INSUFFICIENT DATA TO CALCULATE',
          sub:
            !canSeeFinancialDetails ||
            data.sectionStatus?.profit?.status === 'restricted'
              ? 'Restricted to Owner role'
              : 'Net Revenue - Recorded Expenses',
          tip: 'Strict guard refuses estimation when COGS/expenses are missing.',
          tone:
            !canSeeFinancialDetails || data.overview.estimatedProfitInr === null
              ? ('warning' as const)
              : data.overview.estimatedProfitInr >= 0
                ? ('success' as const)
                : ('error' as const),
        },
      ]
    : [];

  return (
    <div className="space-y-6 admin-enter">
      <PageHeader
        eyebrow="FINANCIAL INTELLIGENCE · TAX & GST LEDGER"
        title="SELLING & GST COUNT"
        description="Track gross sales, discounts, customer collections, CGST/SGST/IGST composition, expenses, and loaded tax transaction rows."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {canExport && (
              <>
                <button
                  type="button"
                  disabled={!data}
                  onClick={handleExportFinancialSummary}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-[8px] border border-[#E2E8F0] bg-white hover:border-[#0A84FF] disabled:opacity-45 text-xs font-semibold text-[#111827] cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5 text-[#0A84FF]" />
                  Export Summary CSV
                </button>
                <button
                  type="button"
                  disabled={!data || !data.gstSummary.available}
                  onClick={handleExportGstSummary}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-[8px] border border-[#E2E8F0] bg-white hover:border-[#0A84FF] disabled:opacity-45 text-xs font-semibold text-[#111827] cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5 text-[#16A34A]" />
                  GST CSV
                </button>
                {!isDevPreview && (
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await exportAdminFinanceReportCsv({
                          preset,
                          startDateIst,
                          endDateIst,
                        });
                        setExportToast(
                          'Downloaded backend CSV stream (/admin/finance/reports/export).'
                        );
                      } catch (err) {
                        setExportToast(
                          err instanceof Error ? err.message : 'Backend CSV export failed.'
                        );
                      }
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-[8px] bg-[#101820] hover:bg-[#0A84FF] text-white text-xs font-semibold cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Server CSV
                  </button>
                )}
              </>
            )}
            <button
              type="button"
              disabled={loading}
              onClick={() => void loadDashboard()}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-[8px] bg-[#0A84FF] hover:bg-[#006FE0] disabled:opacity-60 text-white text-xs font-semibold cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          </div>
        }
      />

      {/* Freshness & Completeness Status Banner */}
      <div className="admin-card p-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 text-xs min-w-0">
          <StatusBadge
            label={
              errorState
                ? errorState.category === 'session_expired'
                  ? 'Session Expired (401)'
                  : errorState.category === 'forbidden'
                    ? 'Restricted (403)'
                    : 'Backend Unavailable'
                : data?.dataSourceMode === 'LIVE_BACKEND_DATA'
                  ? 'Live Backend Verified'
                  : isDevPreview
                    ? 'Dev Fixture Mode'
                    : data
                      ? data.dataSourceMode.replace(/_/g, ' ')
                      : 'Syncing'
            }
            tone={
              errorState
                ? 'error'
                : data?.dataSourceMode === 'LIVE_BACKEND_DATA'
                  ? 'success'
                  : 'warning'
            }
          />
          <span className="font-mono text-[11px] text-[#475569] break-words">
            {data?.freshnessLabel ? `${data.freshnessLabel} · ` : ''}
            {data?.completenessNote ??
              `Role Scope: ${session.role} · Authoritative calculations execute server-side in Asia/Kolkata (IST).`}
          </span>
        </div>

        {isDevPreview && (
          <label className="inline-flex items-center gap-2 text-xs">
            <span className="font-mono text-[10px] uppercase text-[#64748B]">Dev Scenario</span>
            <select
              aria-label="Selling GST Dev Data Scenario"
              value={devScenario}
              onChange={(e) => {
                setDevScenario(e.target.value as DevFinanceScenario);
                setProductPage(1);
                setOrderPage(1);
              }}
              className="px-2.5 py-1 rounded-[6px] border border-[#E2E8F0] bg-[#F8FAFC] font-mono text-[11px] font-semibold text-[#111827] cursor-pointer"
            >
              <option value="complete">DEVELOPMENT PREVIEW DATA</option>
              <option value="partial_missing_cogs">PARTIAL DATA (MISSING COGS)</option>
              <option value="gst_pending">GST DATA PENDING BACKEND</option>
              <option value="empty">NO DATA (EMPTY PERIOD)</option>
              <option value="api_offline">PENDING BACKEND INTEGRATION</option>
            </select>
          </label>
        )}
      </div>

      {exportToast && (
        <InlineFeedback
          tone="success"
          message={exportToast}
          onDismiss={() => setExportToast(null)}
        />
      )}

      {/* Date Range & Workspace View Tabs */}
      <section aria-label="Date range filters" className="admin-card p-4 space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            <Calendar className="w-4 h-4 text-[#0A84FF] mr-1" />
            {FINANCE_DATE_PRESETS.map((p) => (
              <button
                key={p.key}
                type="button"
                aria-pressed={preset === p.key}
                onClick={() => {
                  setPreset(p.key);
                  setProductPage(1);
                  setOrderPage(1);
                }}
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

          <FilterChipBar<WorkspaceTab>
            ariaLabel="Selling and GST workspace focus"
            value={workspaceTab}
            onChange={setWorkspaceTab}
            options={[
              { id: 'all', label: 'All Sections', tone: 'default' },
              { id: 'summary', label: 'Summary & Costs', tone: 'accent' },
              { id: 'gst_charts', label: 'GST & Charts', tone: 'accent' },
              { id: 'ledger', label: 'Transaction Ledger', tone: 'accent' },
            ]}
          />
        </div>

        {preset === 'custom' && (
          <div className="flex flex-wrap items-center gap-3 pt-1 text-xs">
            <label className="inline-flex items-center gap-1.5 text-[#475569]">
              <span className="font-mono text-[11px]">FROM (IST)</span>
              <input
                type="date"
                value={startDateIst}
                onChange={(e) => setStartDateIst(e.target.value)}
                className="px-2.5 py-1.5 border border-[#E2E8F0] rounded-[6px] font-mono text-xs"
              />
            </label>
            <label className="inline-flex items-center gap-1.5 text-[#475569]">
              <span className="font-mono text-[11px]">TO (IST)</span>
              <input
                type="date"
                value={endDateIst}
                onChange={(e) => setEndDateIst(e.target.value)}
                className="px-2.5 py-1.5 border border-[#E2E8F0] rounded-[6px] font-mono text-xs"
              />
            </label>
            {customDateInvalid && (
              <span className="text-xs font-semibold text-[#DC2626]">
                End date must be on or after start date.
              </span>
            )}
          </div>
        )}
      </section>

      {loading && !data ? (
        <ModuleLoadingSkeleton rows={6} />
      ) : errorState ? (
        <ModuleUnavailableState
          title={
            errorState.category === 'session_expired'
              ? 'Authentication Required (HTTP 401)'
              : errorState.category === 'forbidden'
                ? 'Financial Access Restricted (HTTP 403)'
                : 'Financial & GST Data Unavailable'
          }
          message={errorState.message}
          onRetry={() => void loadDashboard()}
          retrying={loading}
        />
      ) : !data ? (
        <EmptyState
          title="No Financial Records Loaded"
          message="Adjust date range or retry querying the financial ledger."
        />
      ) : (
        <div className="space-y-6">
          {/* 10 Financial Overview KPI Cards */}
          {(workspaceTab === 'all' || workspaceTab === 'summary') && (
            <section aria-label="10 Financial Overview KPI Cards" className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-xs font-semibold uppercase tracking-[0.08em] text-[#64748B]">
                  10-Card Revenue, Collections, Tax &amp; Expense Summary · {data.dateRange.periodLabel}
                </h2>
                <Link
                  to="/analytics"
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#0A84FF] hover:underline"
                >
                  Open Business Overview
                  <ExternalLink className="w-3 h-3" />
                </Link>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5">
                {overviewCards.map((card) => (
                  <div
                    key={card.label}
                    className="admin-card p-4 flex flex-col justify-between gap-2"
                  >
                    <div className="flex items-start justify-between gap-1.5">
                      <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-[#64748B]">
                        {card.label}
                      </span>
                      <span title={card.tip} aria-label={card.tip} className="text-[#94A3B8] shrink-0">
                        <Info className="w-3.5 h-3.5" />
                      </span>
                    </div>
                    <p
                      className={`font-editorial text-xl font-bold tabular-nums leading-tight ${
                        card.tone === 'accent'
                          ? 'text-[#0A84FF]'
                          : card.tone === 'success'
                            ? 'text-[#16A34A]'
                            : card.tone === 'warning'
                              ? 'text-[#D97706]'
                              : card.tone === 'error'
                                ? 'text-[#DC2626]'
                                : 'text-[#111827]'
                      }`}
                    >
                      {card.val}
                    </p>
                    <p className="text-[11px] text-[#64748B] leading-snug">{card.sub}</p>
                  </div>
                ))}
              </div>

              {data && typeof data.overview.recordedCapturedPaymentsInr === 'number' && (
                <div
                  data-testid="payment-ledger-reconciliation"
                  className="admin-card p-4 border-l-4 border-l-[#0A84FF] space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-mono text-[11px] font-bold uppercase tracking-[0.08em] text-[#111827]">
                      Verified Payment Ledger &amp; Refund Obligations (Not Bank Cash / Statutory Revenue / Profit)
                    </h3>
                    <span className="font-mono text-[10px] text-[#64748B]">
                      Source: payment_transactions + completed refunds
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5 text-xs">
                    {[
                      { label: 'Recorded Captured Payments', val: formatInr(data.overview.recordedCapturedPaymentsInr), tone: 'text-[#111827]' },
                      { label: 'Completed Refunds', val: formatInr(data.overview.completedRefundsInr ?? 0), tone: 'text-[#DC2626]' },
                      { label: 'Net Captured Payments', val: formatInr(data.overview.netCapturedPaymentsInr ?? 0), tone: 'text-[#0A84FF]' },
                      { label: 'Outstanding Refund Obligations', val: formatInr(data.overview.outstandingRefundObligationsInr ?? 0), tone: 'text-[#D97706]' },
                      { label: 'Net After Refund Obligations', val: formatInr(data.overview.netAfterRefundObligationsInr ?? 0), tone: 'text-[#16A34A]' },
                      { label: 'Unpaid COD Order Value', val: formatInr(data.overview.unpaidCodOrderValueInr ?? 0), tone: 'text-[#64748B]' },
                    ].map((item) => (
                      <div key={item.label} className="p-2.5 rounded-[8px] bg-[#F8FAFC] border border-[#E2E8F0]">
                        <span className="font-mono text-[10px] uppercase tracking-[0.04em] text-[#64748B] block">
                          {item.label}
                        </span>
                        <strong className={`font-editorial text-base font-bold tabular-nums mt-0.5 block ${item.tone}`}>
                          {item.val}
                        </strong>
                      </div>
                    ))}
                  </div>

                  <p className="text-[11px] text-[#475569] leading-relaxed">
                    {data.overview.scopeNote ??
                      'Active paid product sales exclude unpaid COD and cancelled/failed orders. Recorded captured payments include historical captures prior to cancellation or full refund (including fully refunded orders).'}
                  </p>
                </div>
              )}
            </section>
          )}

          {/* Sections A, B, C, D, E */}
          {(workspaceTab === 'all' || workspaceTab === 'summary' || workspaceTab === 'gst_charts') && (
            <SellingGstCoreBreakdowns
              data={data}
              isDevPreview={isDevPreview}
              endDateIst={endDateIst}
              canSeeFinancialDetails={canSeeFinancialDetails}
              expandedSections={expandedSections}
              onToggleSection={toggleSection}
              onToast={(msg) => setExportToast(msg)}
            />
          )}

          {/* Visualizations */}
          {(workspaceTab === 'all' || workspaceTab === 'gst_charts') && (
            <SellingGstCharts
              trends={data.trends}
              productRows={data.productRows}
              paymentMethods={data.paymentMethods}
              gstAvailable={data.gstSummary.available}
              canSeeProfitAndExpenses={canSeeFinancialDetails}
              profitCalculable={data.profitWaterfall.calculable}
              sectionStatus={data.sectionStatus}
              cgstInr={data.gstSummary.cgstInr}
              sgstInr={data.gstSummary.sgstInr}
              igstInr={data.gstSummary.igstInr}
            />
          )}

          {/* Product-Wise Performance Table + Order Financial Transaction Ledger */}
          {(workspaceTab === 'all' || workspaceTab === 'ledger') && (
            <div className="space-y-6">
              {/* Product Performance */}
              {canReadProducts && (
                <section className="admin-card p-5 space-y-4">
                  <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                    <div>
                      <span className="eyebrow-label text-[#0A84FF] font-semibold">
                        SKU TAX &amp; MARGIN CONTRIBUTION
                      </span>
                      <h2 className="text-base font-bold text-[#111827] mt-0.5">
                        Product-Wise Sales Breakdown
                      </h2>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <SearchField
                        value={productQuery}
                        onChange={(v) => {
                          setProductQuery(v);
                          setProductPage(1);
                        }}
                        placeholder="Search SKU or title..."
                        ariaLabel="Search finance product rows"
                        className="w-52"
                      />
                      <select
                        value={productCategory}
                        onChange={(e) => {
                          setProductCategory(e.target.value as 'all' | GarmentCategory);
                          setProductPage(1);
                        }}
                        aria-label="Filter finance products by category"
                        className="px-2.5 py-2 bg-white border border-[#E2E8F0] rounded-[8px] text-xs uppercase"
                      >
                        <option value="all">All Categories</option>
                        {['tailoring', 'outerwear', 'streetwear', 'knitwear', 'trousers', 'dresses', 'accessories'].map(
                          (cat) => (
                            <option key={cat} value={cat}>
                              {cat}
                            </option>
                          )
                        )}
                      </select>
                      <select
                        value={productSort}
                        onChange={(e) =>
                          setProductSort(
                            e.target.value as 'netSales' | 'units' | 'grossSales' | 'profit'
                          )
                        }
                        aria-label="Sort finance products"
                        className="px-2.5 py-2 bg-white border border-[#E2E8F0] rounded-[8px] text-xs"
                      >
                        <option value="netSales">Net Sales</option>
                        <option value="units">Units Sold</option>
                        <option value="grossSales">Gross Sales</option>
                        {canSeeFinancialDetails && <option value="profit">Est. Gross Profit</option>}
                      </select>
                      {canExport && (
                        <button
                          type="button"
                          onClick={handleExportProducts}
                          className="inline-flex items-center gap-1 px-3 py-2 rounded-[8px] border border-[#E2E8F0] bg-white hover:border-[#0A84FF] text-xs font-semibold text-[#111827] cursor-pointer"
                        >
                          <Download className="w-3.5 h-3.5 text-[#0A84FF]" />
                          Export Loaded CSV
                        </button>
                      )}
                    </div>
                  </div>

                  {data.sectionStatus?.products && data.sectionStatus.products.status !== 'ok' ? (
                    <p className="text-xs text-[#64748B] py-4">
                      {data.sectionStatus.products.message ||
                        'Product finance breakdown unavailable for current role.'}
                    </p>
                  ) : filteredProducts.length === 0 ? (
                    <p className="text-xs text-[#64748B] py-6 text-center">
                      No product finance rows match active filters.
                    </p>
                  ) : (
                    <>
                      <div className="overflow-x-auto">
                        <table className="w-full text-left border-collapse text-xs">
                          <thead>
                            <tr className="border-b border-[#E2E8F0] text-[10px] font-semibold uppercase tracking-[0.07em] text-[#64748B]">
                              <th className="py-2 pr-2">Product</th>
                              <th className="py-2 px-2">SKU</th>
                              <th className="py-2 px-2 text-right">Units</th>
                              <th className="py-2 px-2 text-right">Gross Sales</th>
                              <th className="py-2 px-2 text-right">Discounts</th>
                              <th className="py-2 px-2 text-right">Net Sales</th>
                              <th className="py-2 px-2 text-right">GST</th>
                              {canSeeCost && <th className="py-2 px-2 text-right">COGS</th>}
                              {canSeeFinancialDetails && (
                                <th className="py-2 px-2 text-right">Est. Profit</th>
                              )}
                              <th className="py-2 pl-2 text-right">Returns</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#F1F5F9] tabular-nums">
                            {pagedProducts.map((p) => (
                              <tr key={p.productId} className="hover:bg-[#F8FAFC]">
                                <td className="py-2.5 pr-2">
                                  <div className="flex items-center gap-2 min-w-0">
                                    <MediaThumb
                                      src={p.imageUrl}
                                      alt={p.name}
                                      fallbackCode={p.sku}
                                      sizeClass="w-8 h-8"
                                    />
                                    <Link
                                      to={`/products?q=${encodeURIComponent(p.sku)}`}
                                      className="font-semibold text-[#111827] hover:text-[#0A84FF] truncate max-w-[165px]"
                                    >
                                      {p.name}
                                    </Link>
                                  </div>
                                </td>
                                <td className="py-2.5 px-2 font-mono text-[11px] text-[#475569] whitespace-nowrap">
                                  {p.sku}
                                </td>
                                <td className="py-2.5 px-2 text-right font-mono font-semibold text-[#111827]">
                                  {p.unitsSold}
                                </td>
                                <td className="py-2.5 px-2 text-right font-mono">
                                  {formatInr(p.grossSalesInr)}
                                </td>
                                <td className="py-2.5 px-2 text-right font-mono text-[#D97706]">
                                  -{formatInr(p.discountsInr)}
                                </td>
                                <td className="py-2.5 px-2 text-right font-mono font-bold text-[#111827]">
                                  {formatInr(p.netSalesInr)}
                                </td>
                                <td className="py-2.5 px-2 text-right font-mono text-[#0A84FF]">
                                  {p.gstInr !== null ? formatInr(p.gstInr) : 'Pending'}
                                </td>
                                {canSeeCost && (
                                  <td className="py-2.5 px-2 text-right font-mono">
                                    {p.productCostInr !== null ? formatInr(p.productCostInr) : 'Unavailable'}
                                  </td>
                                )}
                                {canSeeFinancialDetails && (
                                  <td className="py-2.5 px-2 text-right font-mono font-semibold text-[#16A34A]">
                                    {p.estimatedGrossProfitInr !== null
                                      ? formatInr(p.estimatedGrossProfitInr)
                                      : 'Unavailable'}
                                  </td>
                                )}
                                <td className="py-2.5 pl-2 text-right font-mono text-[#64748B]">
                                  {p.returnQty}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                      <PaginationBar
                        totalItems={filteredProducts.length}
                        page={productPage}
                        pageSize={productPageSize}
                        onPageChange={setProductPage}
                        onPageSizeChange={(sz) => {
                          setProductPageSize(sz);
                          setProductPage(1);
                        }}
                        scopeNote="Loaded catalog finance scope"
                      />
                    </>
                  )}
                </section>
              )}

              {/* Financial Transaction / GST Tax Table */}
              {canReadOrders && (
                <section className="admin-card p-5 space-y-4">
                  <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                    <div>
                      <span className="eyebrow-label text-[#0A84FF] font-semibold">
                        TRANSACTION RECONCILIATION · PII REDACTED
                      </span>
                      <h2 className="text-base font-bold text-[#111827] mt-0.5">
                        Financial Transaction &amp; GST Tax Ledger
                      </h2>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <SearchField
                        value={orderQuery}
                        onChange={(v) => {
                          setOrderQuery(v);
                          setOrderPage(1);
                        }}
                        placeholder="Search #order or payment method..."
                        ariaLabel="Search GST financial transactions"
                        className="w-56"
                      />
                      <select
                        value={orderPaymentFilter}
                        onChange={(e) => {
                          setOrderPaymentFilter(
                            e.target.value as 'all' | OrderFinanceLedgerRow['paymentStatus']
                          );
                          setOrderPage(1);
                        }}
                        aria-label="Filter transactions by payment status"
                        className="px-2.5 py-2 bg-white border border-[#E2E8F0] rounded-[8px] text-xs"
                      >
                        <option value="all">All Payment States</option>
                        <option value="paid">Paid</option>
                        <option value="pending">Pending</option>
                        <option value="failed">Failed</option>
                        <option value="refunded">Refunded</option>
                      </select>
                      <select
                        value={orderSort}
                        onChange={(e) => setOrderSort(e.target.value as LedgerSortOption)}
                        aria-label="Sort transaction rows"
                        className="px-2.5 py-2 bg-white border border-[#E2E8F0] rounded-[8px] text-xs"
                      >
                        <option value="date_desc">Latest Date</option>
                        <option value="value_desc">Highest Total</option>
                        <option value="value_asc">Lowest Total</option>
                        <option value="tax_desc">Highest GST</option>
                      </select>
                      {canExport && (
                        <button
                          type="button"
                          onClick={handleExportOrders}
                          className="inline-flex items-center gap-1 px-3 py-2 rounded-[8px] border border-[#E2E8F0] bg-white hover:border-[#0A84FF] text-xs font-semibold text-[#111827] cursor-pointer"
                        >
                          <Download className="w-3.5 h-3.5 text-[#0A84FF]" />
                          Export Loaded CSV
                        </button>
                      )}
                    </div>
                  </div>

                  {data.sectionStatus?.orders && data.sectionStatus.orders.status !== 'ok' ? (
                    <div
                      data-testid={`orders-section-${data.sectionStatus.orders.status}`}
                      className="p-4 rounded-[8px] border border-[#D97706]/30 bg-[#D97706]/8 text-xs text-[#92400E]"
                    >
                      {data.sectionStatus.orders.status === 'restricted'
                        ? `Order financial ledger restricted (HTTP ${data.sectionStatus.orders.httpStatus ?? 403}).`
                        : data.sectionStatus.orders.message ||
                          'Order financial ledger unavailable from backend.'}
                    </div>
                  ) : filteredOrders.length === 0 ? (
                    <p className="text-xs text-[#64748B] py-6 text-center">
                      No transaction ledger rows match the current filters or reporting period.
                    </p>
                  ) : (
                    <>
                      <div className="overflow-x-auto">
                        <table className="w-full text-left border-collapse text-xs">
                          <thead>
                            <tr className="border-b border-[#E2E8F0] text-[10px] font-semibold uppercase tracking-[0.07em] text-[#64748B]">
                              <th className="py-2 pr-2">Order Ref</th>
                              <th className="py-2 px-2">Date (IST)</th>
                              <th className="py-2 px-2">Method</th>
                              <th className="py-2 px-2 text-right">Taxable</th>
                              <th className="py-2 px-2 text-right">Discount</th>
                              <th className="py-2 px-2 text-right">CGST</th>
                              <th className="py-2 px-2 text-right">SGST</th>
                              <th className="py-2 px-2 text-right">IGST</th>
                              <th className="py-2 px-2 text-right">Total Tax</th>
                              <th className="py-2 px-2 text-right">Final Total</th>
                              <th className="py-2 pl-2 text-right">Payment</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#F1F5F9] tabular-nums">
                            {pagedOrders.map((o) => {
                              const totalTax =
                                o.taxableAmountInr !== null
                                  ? (o.cgstInr ?? 0) + (o.sgstInr ?? 0) + (o.igstInr ?? 0)
                                  : null;
                              return (
                                <tr
                                  key={o.orderId}
                                  onClick={() => setSelectedOrder(o)}
                                  className="hover:bg-[#F8FAFC] cursor-pointer"
                                >
                                  <td className="py-2.5 pr-2 font-mono font-bold text-[#0A84FF] underline whitespace-nowrap">
                                    #{o.orderNumber}
                                  </td>
                                  <td className="py-2.5 px-2 font-mono text-[10px] text-[#64748B] whitespace-nowrap">
                                    {o.orderDateIst}
                                  </td>
                                  <td className="py-2.5 px-2 text-[11px] font-medium text-[#111827] whitespace-nowrap">
                                    {o.paymentMethod}
                                  </td>
                                  <td className="py-2.5 px-2 text-right font-mono">
                                    {o.taxableAmountInr !== null
                                      ? formatInr(o.taxableAmountInr)
                                      : 'Pending'}
                                  </td>
                                  <td className="py-2.5 px-2 text-right font-mono text-[#D97706]">
                                    {o.discountsInr > 0 ? `-${formatInr(o.discountsInr)}` : '₹0'}
                                  </td>
                                  <td className="py-2.5 px-2 text-right font-mono">
                                    {o.cgstInr !== null ? formatInr(o.cgstInr) : '—'}
                                  </td>
                                  <td className="py-2.5 px-2 text-right font-mono">
                                    {o.sgstInr !== null ? formatInr(o.sgstInr) : '—'}
                                  </td>
                                  <td className="py-2.5 px-2 text-right font-mono">
                                    {o.igstInr !== null ? formatInr(o.igstInr) : '—'}
                                  </td>
                                  <td className="py-2.5 px-2 text-right font-mono font-semibold text-[#0A84FF]">
                                    {totalTax !== null ? formatInr(totalTax) : 'Pending'}
                                  </td>
                                  <td className="py-2.5 px-2 text-right font-mono font-bold text-[#111827]">
                                    {formatInr(o.finalOrderValueInr)}
                                  </td>
                                  <td className="py-2.5 pl-2 text-right">
                                    <StatusBadge
                                      label={o.paymentStatus.toUpperCase()}
                                      tone={
                                        o.paymentStatus === 'paid'
                                          ? 'success'
                                          : o.paymentStatus === 'failed'
                                            ? 'error'
                                            : 'warning'
                                      }
                                    />
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>

                      <PaginationBar
                        totalItems={filteredOrders.length}
                        page={orderPage}
                        pageSize={orderPageSize}
                        onPageChange={setOrderPage}
                        onPageSizeChange={(sz) => {
                          setOrderPageSize(sz);
                          setOrderPage(1);
                        }}
                        scopeNote="Loaded period transaction rows"
                      />
                    </>
                  )}
                </section>
              )}
            </div>
          )}
        </div>
      )}

      <SellingGstLedgerModal
        order={selectedOrder}
        canSeeFinancialDetails={canSeeFinancialDetails}
        onClose={() => setSelectedOrder(null)}
      />
    </div>
  );
}
