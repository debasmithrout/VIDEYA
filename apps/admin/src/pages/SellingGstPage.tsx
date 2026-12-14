import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  Calendar,
  ChevronDown,
  ChevronUp,
  Download,
  ExternalLink,
  Info,
  RefreshCcw,
  Search,
  ShieldAlert,
  X,
} from 'lucide-react';
import {
  EmptyState,
  PageHeader,
  PermissionRequired,
  StatusBadge,
} from '@/components/common/AdminPrimitives';
import { SellingGstCharts } from '@/components/finance/SellingGstCharts';
import { useAdminAuth } from '@/context/AdminAuthContext';
import { isDevFixtureModeEnabled } from '@/services/adminApiClient';
import {
  downloadCsvWithMetadata,
  exportAdminFinanceReportCsv,
  fetchSellingGstDashboard,
  FinanceServiceError,
  recordAdminFinanceExpense,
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

const DATE_PRESETS: Array<{ key: FinanceDatePreset; label: string }> = [
  { key: 'today', label: 'Today' },
  { key: 'yesterday', label: 'Yesterday' },
  { key: '7d', label: 'Last 7 Days' },
  { key: '30d', label: 'Last 30 Days' },
  { key: 'this_month', label: 'This Month' },
  { key: 'last_month', label: 'Last Month' },
  { key: 'this_year', label: 'This Year' },
  { key: 'custom', label: 'Custom Date Range' },
];

export function SellingGstPage() {
  return (
    <PermissionRequired permission="finance:read">
      <SellingGstContent />
    </PermissionRequired>
  );
}

function SellingGstContent() {
  const { authStatus, session, hasPermission } = useAdminAuth();
  const isDevPreview =
    (import.meta.env.DEV || __VIDEYA_PREVIEW_DEMO__) &&
    isDevFixtureModeEnabled() &&
    authStatus === 'dev_fixture_preview';

  const canSeeFinancialDetails = hasPermission('analytics:financial_details');
  const canSeeCost = hasPermission('products:cost_read') || canSeeFinancialDetails;
  const canExport = hasPermission('finance:export');
  const canReadOrders = hasPermission('orders:read') || canSeeFinancialDetails;
  const canReadProducts = hasPermission('products:read') || hasPermission('inventory:read') || canSeeFinancialDetails;

  const [preset, setPreset] = useState<FinanceDatePreset>('30d');
  const [startDateIst, setStartDateIst] = useState('2026-11-05');
  const [endDateIst, setEndDateIst] = useState('2026-12-04');
  const [devScenario, setDevScenario] = useState<DevFinanceScenario>('complete');

  const [data, setData] = useState<SellingGstDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorState, setErrorState] = useState<{
    message: string;
    category: FinanceErrorCategory;
    status: number;
  } | null>(null);
  const [exportToast, setExportToast] = useState<string | null>(null);

  // Expandable sections A..E
  const [expandedSections, setExpandedSections] = useState<Record<'A' | 'B' | 'C' | 'D' | 'E', boolean>>({
    A: true,
    B: true,
    C: true,
    D: true,
    E: true,
  });

  // Product table controls
  const [productQuery, setProductQuery] = useState('');
  const [productCategory, setProductCategory] = useState<'all' | GarmentCategory>('all');
  const [productSort, setProductSort] = useState<'netSales' | 'units' | 'grossSales' | 'profit'>('netSales');
  const [productPage, setProductPage] = useState(1);
  const pageSize = 4;

  // Order financial ledger modal drawer
  const [selectedOrder, setSelectedOrder] = useState<OrderFinanceLedgerRow | null>(null);

  // Live expense recording (POST /api/v1/admin/finance/expenses)
  const [expCategory, setExpCategory] = useState('Courier / Packaging');
  const [expDescription, setExpDescription] = useState('');
  const [expAmount, setExpAmount] = useState('');
  const [expSaving, setExpSaving] = useState(false);

  const customDateInvalid =
    preset === 'custom' && (!startDateIst || !endDateIst || endDateIst < startDateIst);

  const loadDashboard = useCallback(async () => {
    if (customDateInvalid) return;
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
      setData(res);
    } catch (err) {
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
      setLoading(false);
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

  useEffect(() => {
    if (!selectedOrder) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSelectedOrder(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedOrder]);

  const toggleSection = (key: 'A' | 'B' | 'C' | 'D' | 'E') => {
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
        return (b.estimatedGrossProfitInr ?? -1) - (a.estimatedGrossProfitInr ?? -1);
      }
      return b.netSalesInr - a.netSalesInr;
    });
  }, [data, productCategory, productQuery, productSort]);

  const totalProductPages = Math.max(1, Math.ceil(filteredProducts.length / pageSize));
  const pagedProducts = filteredProducts.slice(
    (productPage - 1) * pageSize,
    productPage * pageSize
  );

  const handleExportFinancialSummary = () => {
    if (!data || !canExport) return;
    downloadCsvWithMetadata({
      filename: `videya-financial-summary-${preset}.csv`,
      reportTitle: 'VIDEYA Selling & GST Count — Financial Summary',
      data,
      headers: ['Metric', 'Amount (INR)'],
      rows: [
        ['Gross Product Sales', data.overview.grossProductSalesInr],
        ['Total Discounts', data.overview.totalDiscountsInr],
        ['Net Product Sales', data.overview.netProductSalesInr],
        ['Delivery Fees Collected', data.overview.deliveryFeesCollectedInr],
        ['Packaging Fees Collected', data.overview.packagingFeesCollectedInr],
        ['Total GST', data.overview.totalGstInr],
        ['Total Refunds', data.overview.totalRefundsInr],
        ['Net Revenue (Not Profit)', data.overview.netRevenueInr],
        ['Total Expenses', canSeeFinancialDetails ? data.overview.totalExpensesInr : 'RESTRICTED'],
        ['Estimated Profit', canSeeFinancialDetails ? data.overview.estimatedProfitInr : 'RESTRICTED'],
      ],
    });
    setExportToast('Exported Financial Summary CSV respecting active period.');
  };

  const handleExportGstSummary = () => {
    if (!data || !canExport || !data.gstSummary.available) return;
    downloadCsvWithMetadata({
      filename: `videya-gst-summary-${preset}.csv`,
      reportTitle: 'VIDEYA GST Reconciliation Summary',
      data,
      headers: ['Period', 'Taxable Value (INR)', 'CGST (INR)', 'SGST (INR)', 'IGST (INR)', 'Total GST (INR)'],
      rows: data.gstSummary.available
        ? data.gstSummary.periodBreakdown.map((g) => [
            g.periodLabel,
            g.taxableValueInr,
            g.cgstInr,
            g.sgstInr,
            g.igstInr,
            g.totalGstInr,
          ])
        : [['GST DATA PENDING BACKEND', null, null, null, null, null]],
    });
    setExportToast('Exported GST Summary CSV with data-completeness notice.');
  };

  const handleExportProducts = () => {
    if (!data || !canExport || data.sectionStatus?.products?.status !== 'ok') return;
    downloadCsvWithMetadata({
      filename: `videya-product-sales-${preset}.csv`,
      reportTitle: 'VIDEYA Product-Wise Sales & Margin Report',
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
        'Product Cost (INR)',
        'Estimated Gross Profit (INR)',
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
        canSeeCost ? p.productCostInr : 'RESTRICTED',
        canSeeFinancialDetails ? p.estimatedGrossProfitInr : 'RESTRICTED',
        p.returnQty,
      ]),
    });
    setExportToast('Exported Product Sales CSV.');
  };

  const handleExportOrders = () => {
    if (!data || !canExport || data.sectionStatus?.orders?.status !== 'ok') return;
    downloadCsvWithMetadata({
      filename: `videya-order-ledger-${preset}.csv`,
      reportTitle: 'VIDEYA Order-Wise Financial Ledger',
      data,
      headers: [
        'Order ID',
        'Order Date (IST)',
        'Customer',
        'Product Amount (INR)',
        'Discounts (INR)',
        'Delivery Fees Collected (INR)',
        'Packaging Fees Collected (INR)',
        'Taxable Amount (INR)',
        'CGST (INR)',
        'SGST (INR)',
        'IGST (INR)',
        'Refunds (INR)',
        'Final Order Value (INR)',
        'Payment Status',
      ],
      rows: data.orderRows.map((o) => [
        o.orderNumber,
        o.orderDateIst,
        o.customerName,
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
        o.paymentStatus,
      ]),
    });
    setExportToast('Exported Order-Wise Financial Ledger CSV.');
  };

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="FINANCIAL INTELLIGENCE & GST LEDGER"
        title="SELLING & GST COUNT"
        description="Authoritative sales, discounts, customer collections, CGST/SGST/IGST liability, actual business expenses, and gross/operating profit accounting."
        actions={
          canExport && (
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                disabled={!data}
                onClick={handleExportFinancialSummary}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#134371] hover:bg-[#DB0D75] disabled:opacity-45 text-white font-mono text-[10px] font-semibold uppercase tracking-[0.1em] rounded-sharp cursor-pointer transition-colors"
              >
                <Download className="w-3.5 h-3.5" /> Export Financial CSV
              </button>
              <button
                type="button"
                disabled={!data || !data.gstSummary.available}
                onClick={handleExportGstSummary}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-[var(--border-strong)] hover:border-[#DB0D75] disabled:opacity-45 text-[#134371] font-mono text-[10px] font-semibold uppercase tracking-[0.1em] rounded-sharp cursor-pointer"
              >
                <Download className="w-3.5 h-3.5 text-[#DB0D75]" /> GST Summary CSV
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
                      setExportToast('Downloaded authoritative backend ledger CSV (/admin/finance/reports/export).');
                    } catch (err) {
                      setExportToast(
                        err instanceof Error ? err.message : 'Backend CSV export failed.'
                      );
                    }
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-[#134371] hover:bg-[#134371] hover:text-white text-[#134371] font-mono text-[10px] font-semibold uppercase tracking-[0.1em] rounded-sharp cursor-pointer transition-colors"
                >
                  <Download className="w-3.5 h-3.5" /> Server CSV Export
                </button>
              )}
            </div>
          )
        }
      />

      {/* Freshness & Completeness Status Banner */}
      <div className="p-3.5 bg-[#134371] text-white rounded-arch flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex items-start sm:items-center gap-2.5">
          <ShieldAlert className="w-4 h-4 text-[#DB0D75] shrink-0 mt-0.5 sm:mt-0" />
          <div>
            <p className="font-mono text-[11px] font-bold uppercase tracking-[0.1em]">
              {data?.freshnessLabel ??
                (errorState
                  ? errorState.category === 'session_expired'
                    ? 'SESSION EXPIRED (401) · AUTHENTICATION REQUIRED'
                    : errorState.category === 'forbidden'
                      ? 'ACCESS RESTRICTED (403) · ROLE NOT AUTHORIZED'
                      : errorState.category === 'server'
                        ? `FINANCIAL SERVER ERROR (${errorState.status})`
                        : 'PENDING BACKEND INTEGRATION · LIVE API OFFLINE'
                  : 'LOADING FINANCIAL LEDGER...')}
            </p>
            <p className="text-[11px] text-[#D8E2EB] mt-0.5">
              {data?.completenessNote ??
                'Role Scope: ' + session.role + ' · Backend /api/v1/admin/finance/* is the authoritative calculation engine.'}
            </p>
          </div>
        </div>

        {isDevPreview && (
          <label className="flex items-center gap-1.5 font-mono text-[10px] uppercase">
            <span className="text-[#D8E2EB]">DEV STATE:</span>
            <select
              aria-label="Selling GST Dev Data Scenario"
              value={devScenario}
              onChange={(e) => {
                setDevScenario(e.target.value as DevFinanceScenario);
                setProductPage(1);
              }}
              className="px-2 py-1 bg-white text-[#134371] font-mono text-[10px] font-bold rounded-sharp cursor-pointer"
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
        <div
          role="status"
          className="p-3 bg-white border-l-4 border-[#DB0D75] text-xs flex items-center justify-between"
        >
          <span>{exportToast}</span>
          <button
            type="button"
            onClick={() => setExportToast(null)}
            className="font-mono text-[10px] text-[#DB0D75] uppercase cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* 8-Preset Timezone-Aware Date Filter Bar */}
      <section
        aria-label="Date range filters"
        className="bg-white border border-[var(--border-subtle)] rounded-arch p-4 space-y-3"
      >
        <div className="flex flex-wrap items-center gap-1.5">
          <Calendar className="w-4 h-4 text-[#DB0D75] mr-1" />
          {DATE_PRESETS.map((p) => (
            <button
              key={p.key}
              type="button"
              onClick={() => {
                setPreset(p.key);
                setProductPage(1);
              }}
              className={`px-3 py-1.5 font-mono text-[10px] uppercase border rounded-sharp cursor-pointer transition-colors ${
                preset === p.key
                  ? 'bg-[#DB0D75] border-[#DB0D75] text-white font-bold'
                  : 'bg-white border-[var(--border-subtle)] text-[#134371] hover:border-[#DB0D75]'
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>

        {preset === 'custom' && (
          <div className="flex flex-wrap items-center gap-3 pt-1 text-xs font-mono">
            <label className="flex items-center gap-1.5">
              <span>FROM (IST):</span>
              <input
                type="date"
                value={startDateIst}
                onChange={(e) => setStartDateIst(e.target.value)}
                className="px-2.5 py-1 border border-[var(--border-strong)] rounded-sharp"
              />
            </label>
            <label className="flex items-center gap-1.5">
              <span>TO (IST):</span>
              <input
                type="date"
                value={endDateIst}
                onChange={(e) => setEndDateIst(e.target.value)}
                className="px-2.5 py-1 border border-[var(--border-strong)] rounded-sharp"
              />
            </label>
            {customDateInvalid && (
              <span className="text-[#DB0D75]">End date must be on or after start date.</span>
            )}
          </div>
        )}
      </section>

      {/* Loading / API Unavailable / No Data States */}
      {loading && (
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
          {[1, 2, 3, 4, 5].map((n) => (
            <div key={n} className="h-28 bg-white border border-[var(--border-subtle)] rounded-arch animate-pulse" />
          ))}
        </div>
      )}

      {!loading && errorState && (
        <div
          role="alert"
          data-testid={`finance-error-${errorState.category}`}
          className="bg-white border border-[var(--border-strong)] border-l-4 border-l-[#DB0D75] rounded-arch p-6 space-y-3"
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle className="w-5 h-5 text-[#DB0D75] shrink-0 mt-0.5" />
            <div>
              <h2 className="font-bold text-sm uppercase text-[#134371]">
                {errorState.category === 'session_expired'
                  ? 'Admin Session Expired / Unauthenticated (401)'
                  : errorState.category === 'forbidden'
                    ? 'Financial Role Permission Restricted (403)'
                    : errorState.category === 'server'
                      ? `Financial Server Error (${errorState.status || 500})`
                      : 'Financial & GST Backend Unavailable'}
              </h2>
              <p className="text-xs text-[var(--ink-secondary)] mt-1">{errorState.message}</p>
            </div>
          </div>
          {errorState.category === 'session_expired' ? (
            <Link
              to="/login"
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#DB0D75] text-white font-mono text-xs uppercase rounded-sharp"
            >
              Sign In Again
            </Link>
          ) : (
            <button
              type="button"
              onClick={() => void loadDashboard()}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#134371] hover:bg-[#DB0D75] text-white font-mono text-xs uppercase rounded-sharp cursor-pointer transition-colors"
            >
              <RefreshCcw className="w-3.5 h-3.5" /> Retry Connection
            </button>
          )}
        </div>
      )}

      {!loading && !errorState && data && data.dataSourceMode === 'NO_DATA' && (
        <EmptyState
          title="No Financial Transactions Recorded"
          message={`Zero completed orders, GST invoices, or expenses match ${data.dateRange.periodLabel}.`}
        />
      )}

      {!loading && !errorState && data && data.dataSourceMode !== 'NO_DATA' && (
        <div className="space-y-6">
          {/* 3. MAIN 10-METRIC FINANCIAL OVERVIEW */}
          <section aria-label="Main financial overview KPIs">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5">
              {[
                {
                  label: '1. Gross Product Sales',
                  val: formatInr(data.overview.grossProductSalesInr),
                  sub: `${data.overview.deltasPercent.grossProductSales !== null ? `+${data.overview.deltasPercent.grossProductSales}% vs prev period · ` : ''}Selling value before discounts`,
                  tip: 'Sum of catalog selling price × quantity before discounts.',
                },
                {
                  label: '2. Total Discounts',
                  val: `-${formatInr(data.overview.totalDiscountsInr)}`,
                  sub: 'Product markdowns + coupon redemptions',
                  tip: 'Promotional deductions reducing net sales.',
                },
                {
                  label: '3. Net Product Sales',
                  val: formatInr(data.overview.netProductSalesInr),
                  sub: 'Gross Product Sales - Total Discounts',
                  tip: 'Net merchandise value billed before returns & collections.',
                },
                {
                  label: '4. Delivery Fees Collected',
                  val: formatInr(data.overview.deliveryFeesCollectedInr),
                  sub: 'Customer shipping charges (NOT courier expense)',
                  tip: 'Amount collected from shoppers; actual Shiprocket bills appear under Expenses.',
                },
                {
                  label: '5. Packaging Fees Collected',
                  val: formatInr(data.overview.packagingFeesCollectedInr),
                  sub: 'Protective atelier box fees billed to orders',
                  tip: 'Customer packaging fee collected (separate from procurement cost).',
                },
                {
                  label: '6. Total GST (Liability)',
                  val:
                    data.sectionStatus?.gst?.status === 'unavailable'
                      ? 'UNAVAILABLE'
                      : data.sectionStatus?.gst?.status === 'restricted'
                        ? 'RESTRICTED'
                        : data.overview.totalGstInr !== null
                          ? formatInr(data.overview.totalGstInr)
                          : 'GST DATA PENDING',
                  sub: 'CGST + SGST + IGST (Never counted as profit)',
                  tip: 'Statutory indirect tax payable; excluded from profit.',
                  accent:
                    data.overview.totalGstInr === null ||
                    data.sectionStatus?.gst?.status !== 'ok',
                },
                {
                  label: '7. Total Refunds',
                  val: `-${formatInr(data.overview.totalRefundsInr)}`,
                  sub: 'Cashfree refunds & credit note adjustments',
                  tip: 'Approved & settled customer refunds in period.',
                  accent: data.overview.totalRefundsInr > 0,
                },
                {
                  label: '8. Net Revenue',
                  val: formatInr(data.overview.netRevenueInr),
                  sub: 'Net Sales + Collections - Refunds (NOT Profit)',
                  tip: 'Top-line inflow after refunds & discounts before COGS and OpEx.',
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
                      : data.sectionStatus?.expenses?.status === 'unavailable'
                        ? data.sectionStatus.expenses.message || 'Expenses service unavailable'
                        : 'COGS + Shiprocket + Gateway + Marketing + Ops',
                  tip: 'All recorded product & operating business outflows.',
                  accent:
                    data.sectionStatus?.expenses?.status === 'unavailable' ||
                    (canSeeFinancialDetails && data.overview.totalExpensesInr === null),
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
                      : data.sectionStatus?.profit?.status === 'unavailable'
                        ? data.sectionStatus.profit.message || 'Profit service unavailable'
                        : 'Net Revenue - Recorded Expenses (Excl. GST)',
                  tip: 'Strict Net Profit guard refuses estimation when COGS/expenses are incomplete.',
                  accent:
                    !canSeeFinancialDetails ||
                    data.sectionStatus?.profit?.status !== 'ok' ||
                    data.overview.estimatedProfitInr === null ||
                    data.overview.estimatedProfitInr < 0,
                },
              ].map((card) => (
                <div
                  key={card.label}
                  className="bg-white border border-[var(--border-subtle)] rounded-arch p-4 flex flex-col justify-between gap-2 card-elevation"
                >
                  <div className="flex items-start justify-between gap-1.5">
                    <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.1em] text-[var(--ink-muted)]">
                      {card.label}
                    </span>
                    <span title={card.tip} aria-label={card.tip} className="text-[#134371] shrink-0">
                      <Info className="w-3.5 h-3.5" />
                    </span>
                  </div>
                  <p
                    className={`font-editorial text-xl font-bold leading-tight ${
                      card.accent ? 'text-[#DB0D75]' : 'text-[#134371]'
                    }`}
                  >
                    {card.val}
                  </p>
                  <p className="text-[11px] text-[var(--ink-muted)] leading-snug">{card.sub}</p>
                </div>
              ))}
            </div>
          </section>

          {/* 4. EXPANDABLE BREAKDOWN SECTIONS A..E */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {/* A. Product Sales + B. Customer Charges */}
            <section className="bg-white border border-[var(--border-subtle)] rounded-arch overflow-hidden card-elevation">
              <button
                type="button"
                onClick={() => toggleSection('A')}
                className="w-full px-5 py-3.5 bg-[#D8E2EB]/35 border-b border-[var(--border-subtle)] flex items-center justify-between text-left cursor-pointer"
              >
                <span className="font-bold text-xs uppercase tracking-[0.1em] text-[#134371]">
                  Section A &amp; B · Product Sales &amp; Customer Collections
                </span>
                {expandedSections.A ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
              </button>
              {expandedSections.A && (
                <div className="p-5 space-y-2.5 text-xs">
                  <div className="flex justify-between">
                    <span>Total Product MRP (Illustrative Base)</span>
                    <strong className="font-mono">{formatInr(data.productSalesSummary.totalMrpInr)}</strong>
                  </div>
                  <div className="flex justify-between">
                    <span>Units Sold ({data.dateRange.periodLabel})</span>
                    <strong className="font-mono" data-testid="section-a-units-sold">
                      {data.productSalesSummary.unitsSold !== null
                        ? `${data.productSalesSummary.unitsSold} units`
                        : data.sectionStatus?.products?.status === 'restricted'
                          ? 'RESTRICTED (403)'
                          : 'UNAVAILABLE'}
                    </strong>
                  </div>
                  <div className="flex justify-between text-[#DB0D75]">
                    <span>Product Discounts + Coupon Discounts</span>
                    <span className="font-mono">
                      -{formatInr(data.productSalesSummary.productDiscountsInr + data.productSalesSummary.couponDiscountsInr)}
                    </span>
                  </div>
                  <div className="flex justify-between font-semibold border-t border-[var(--border-subtle)] pt-2">
                    <span>Net Product Sales</span>
                    <span className="font-mono">{formatInr(data.productSalesSummary.netProductSalesInr)}</span>
                  </div>
                  <div className="pt-2 border-t border-[var(--border-subtle)] space-y-1.5">
                    <p className="font-mono text-[10px] uppercase text-[#DB0D75] font-bold">
                      Customer Charges Collected (Non-Expense Inflows)
                    </p>
                    <div className="flex justify-between">
                      <span>Delivery Fees Collected from Customers</span>
                      <span className="font-mono">{formatInr(data.overview.deliveryFeesCollectedInr)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Packaging Fees Collected</span>
                      <span className="font-mono">{formatInr(data.overview.packagingFeesCollectedInr)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Other Customer Charges</span>
                      <span className="font-mono">{formatInr(data.overview.otherCustomerChargesInr)}</span>
                    </div>
                  </div>
                </div>
              )}
            </section>

            {/* C. GST Breakdown */}
            <section
              data-testid="gst-breakdown-section"
              className="bg-white border border-[var(--border-subtle)] rounded-arch overflow-hidden card-elevation"
            >
              <button
                type="button"
                onClick={() => toggleSection('C')}
                className="w-full px-5 py-3.5 bg-[#D8E2EB]/35 border-b border-[var(--border-subtle)] flex items-center justify-between text-left cursor-pointer"
              >
                <span className="font-bold text-xs uppercase tracking-[0.1em] text-[#134371]">
                  Section C · GST Tax Liability Breakdown
                </span>
                {expandedSections.C ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
              </button>
              {expandedSections.C && (
                <div className="p-5 space-y-3 text-xs">
                  {data.sectionStatus?.gst && data.sectionStatus.gst.status !== 'ok' ? (
                    <div
                      data-testid={`gst-section-${data.sectionStatus.gst.status}`}
                      className="p-4 bg-[#DB0D75]/10 border-l-4 border-[#DB0D75] space-y-1"
                    >
                      <strong className="font-mono text-xs text-[#DB0D75] uppercase block">
                        {data.sectionStatus.gst.status === 'restricted'
                          ? 'GST BREAKDOWN RESTRICTED (403)'
                          : `GST SUMMARY UNAVAILABLE (HTTP ${data.sectionStatus.gst.httpStatus ?? 500})`}
                      </strong>
                      <p className="text-[var(--ink-secondary)]">
                        {data.sectionStatus.gst.message || data.gstSummary.statusBanner}
                      </p>
                    </div>
                  ) : !data.gstSummary.available ? (
                    <div className="p-4 bg-[#DB0D75]/10 border-l-4 border-[#DB0D75] space-y-1">
                      <strong className="font-mono text-xs text-[#DB0D75] uppercase block">
                        GST DATA PENDING BACKEND
                      </strong>
                      <p className="text-[var(--ink-secondary)]">{data.gstSummary.statusBanner}</p>
                    </div>
                  ) : (
                    <>
                      <p className="text-[11px] text-[var(--ink-muted)]">{data.gstSummary.statusBanner}</p>
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                        <div className="p-2.5 bg-[#D8E2EB]/30 rounded-sharp">
                          <span className="font-mono text-[10px] uppercase block text-[var(--ink-muted)]">
                            Taxable Value
                          </span>
                          <strong className="font-mono text-sm">
                            {formatInr(data.gstSummary.totalTaxableValueInr ?? 0)}
                          </strong>
                        </div>
                        <div className="p-2.5 bg-[#D8E2EB]/30 rounded-sharp">
                          <span className="font-mono text-[10px] uppercase block text-[var(--ink-muted)]">
                            CGST + SGST
                          </span>
                          <strong className="font-mono text-sm">
                            {formatInr((data.gstSummary.cgstInr ?? 0) + (data.gstSummary.sgstInr ?? 0))}
                          </strong>
                        </div>
                        <div className="p-2.5 bg-[#D8E2EB]/30 rounded-sharp">
                          <span className="font-mono text-[10px] uppercase block text-[var(--ink-muted)]">
                            IGST
                          </span>
                          <strong className="font-mono text-sm">
                            {formatInr(data.gstSummary.igstInr ?? 0)}
                          </strong>
                        </div>
                      </div>
                      <div className="flex justify-between pt-1">
                        <span>GST on Refunds / Credit Notes</span>
                        <span className="font-mono text-[#DB0D75]">
                          -{formatInr(data.gstSummary.gstOnRefundsCreditNotesInr ?? 0)}
                        </span>
                      </div>
                      <div className="flex justify-between font-bold border-t border-[var(--border-subtle)] pt-2">
                        <span>Net GST Liability Estimate</span>
                        <span className="font-mono text-[#134371]">
                          {formatInr(data.gstSummary.netGstLiabilityEstimateInr ?? 0)}
                        </span>
                      </div>
                    </>
                  )}
                </div>
              )}
            </section>
          </div>

          {/* D. Expenses & E. Profit Calculation Waterfall */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <section className="lg:col-span-7 bg-white border border-[var(--border-subtle)] rounded-arch overflow-hidden card-elevation">
              <button
                type="button"
                onClick={() => toggleSection('D')}
                className="w-full px-5 py-3.5 bg-[#D8E2EB]/35 border-b border-[var(--border-subtle)] flex items-center justify-between text-left cursor-pointer"
              >
                <span className="font-bold text-xs uppercase tracking-[0.1em] text-[#134371]">
                  Section D · Actual Business Expenses (Separate from Customer Fees)
                </span>
                {expandedSections.D ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
              </button>
              {expandedSections.D && (
                <div className="p-5">
                  {!canSeeFinancialDetails ||
                  data.sectionStatus?.expenses?.status === 'restricted' ? (
                    <div
                      data-testid="expenses-restricted-notice"
                      className="p-4 bg-[#D8E2EB]/35 border border-[var(--border-strong)] rounded-arch text-xs text-[#134371]"
                    >
                      COGS, Shiprocket courier bills, gateway MDR, and operating expense ledgers are restricted strictly to <strong>OWNER</strong> (`analytics:financial_details`).
                    </div>
                  ) : data.sectionStatus?.expenses?.status === 'unavailable' ? (
                    <div
                      data-testid="expenses-unavailable-notice"
                      className="p-4 bg-[#DB0D75]/10 border-l-4 border-[#DB0D75] text-xs text-[#134371]"
                    >
                      {data.sectionStatus.expenses.message ||
                        'Business expenses endpoint returned an error; remaining metrics loaded safely.'}
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="border-b border-[var(--border-subtle)] font-mono text-[10px] uppercase text-[var(--ink-muted)]">
                          <tr>
                            <th className="py-2 pr-3">Expense Category</th>
                            <th className="py-2 px-3">Source</th>
                            <th className="py-2 px-3">Status</th>
                            <th className="py-2 pl-3 text-right">Amount</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[var(--border-subtle)]">
                          {data.expenses.length === 0 ? (
                            <tr>
                              <td colSpan={4} className="py-5 text-center text-[var(--ink-muted)] font-mono">
                                No business expense entries recorded for this period.
                              </td>
                            </tr>
                          ) : (
                            data.expenses.map((exp) => (
                              <tr key={exp.id}>
                                <td className="py-2.5 pr-3">
                                  <p className="font-semibold text-[#134371]">{exp.category}</p>
                                  <p className="text-[10px] text-[var(--ink-muted)]">{exp.explanation}</p>
                                </td>
                                <td className="py-2.5 px-3 font-mono text-[10px] text-[var(--ink-secondary)]">
                                  {exp.source}
                                </td>
                                <td className="py-2.5 px-3">
                                  <StatusBadge
                                    label={exp.recordingStatus}
                                    tone={exp.recordingStatus === 'Recorded' ? 'navy' : 'fuchsia'}
                                  />
                                </td>
                                <td className="py-2.5 pl-3 text-right font-mono font-bold">
                                  {exp.amountInr !== null ? formatInr(exp.amountInr) : 'PENDING'}
                                </td>
                              </tr>
                            ))
                          )}
                        </tbody>
                      </table>

                      {!isDevPreview && (
                        <form
                          onSubmit={async (e) => {
                            e.preventDefault();
                            const amountNum = Number(expAmount);
                            if (!expDescription.trim() || !Number.isFinite(amountNum) || amountNum <= 0) {
                              setExportToast('Enter a valid expense description and positive INR amount.');
                              return;
                            }
                            setExpSaving(true);
                            try {
                              await recordAdminFinanceExpense({
                                category: expCategory,
                                description: expDescription.trim(),
                                amountInr: amountNum,
                                incurredDateIst: endDateIst,
                              });
                              setExpDescription('');
                              setExpAmount('');
                              setExportToast('Recorded expense entry on backend (/admin/finance/expenses).');
                            } catch (err) {
                              setExportToast(
                                err instanceof Error ? err.message : 'Failed to save expense entry.'
                              );
                            } finally {
                              setExpSaving(false);
                            }
                          }}
                          className="mt-4 pt-3 border-t border-[var(--border-subtle)] flex flex-wrap items-center gap-2 text-xs"
                        >
                          <select
                            aria-label="Expense Category"
                            value={expCategory}
                            onChange={(e) => setExpCategory(e.target.value)}
                            className="px-2.5 py-1.5 border border-[var(--border-strong)] rounded-sharp bg-white text-xs"
                          >
                            <option value="Courier / Packaging">Courier / Packaging</option>
                            <option value="Gateway / MDR Fees">Gateway / MDR Fees</option>
                            <option value="Marketing & Editorial">Marketing &amp; Editorial</option>
                            <option value="Operating Expense">Operating Expense</option>
                          </select>
                          <input
                            type="text"
                            value={expDescription}
                            onChange={(e) => setExpDescription(e.target.value)}
                            placeholder="Expense note..."
                            className="flex-1 min-w-[140px] px-2.5 py-1.5 border border-[var(--border-strong)] rounded-sharp text-xs"
                          />
                          <input
                            type="number"
                            min={1}
                            value={expAmount}
                            onChange={(e) => setExpAmount(e.target.value)}
                            placeholder="Amount INR"
                            className="w-28 px-2.5 py-1.5 border border-[var(--border-strong)] rounded-sharp text-xs font-mono"
                          />
                          <button
                            type="submit"
                            disabled={expSaving}
                            className="px-3 py-1.5 bg-[#134371] hover:bg-[#DB0D75] disabled:opacity-60 text-white font-mono text-[10px] font-semibold uppercase rounded-sharp cursor-pointer"
                          >
                            {expSaving ? 'Saving...' : 'Record Expense'}
                          </button>
                        </form>
                      )}
                    </div>
                  )}
                </div>
              )}
            </section>

            {/* E. Profit Calculation Waterfall */}
            <section
              data-testid="profit-waterfall-section"
              className="lg:col-span-5 bg-white border border-[var(--border-subtle)] rounded-arch overflow-hidden card-elevation"
            >
              <button
                type="button"
                onClick={() => toggleSection('E')}
                className="w-full px-5 py-3.5 bg-[#134371] text-white flex items-center justify-between text-left cursor-pointer"
              >
                <span className="font-bold text-xs uppercase tracking-[0.1em]">
                  Section E · Profit Calculation Waterfall
                </span>
                {expandedSections.E ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
              </button>
              {expandedSections.E && (
                <div className="p-5 space-y-3 text-xs">
                  {!canSeeFinancialDetails ||
                  data.sectionStatus?.profit?.status === 'restricted' ? (
                    <div
                      data-testid="profit-restricted-notice"
                      className="p-4 bg-[#D8E2EB]/35 border border-[var(--border-strong)] rounded-arch"
                    >
                      Gross Profit and Operating Profit are visible to <strong>OWNER</strong> accounts only.
                    </div>
                  ) : data.sectionStatus?.profit?.status === 'unavailable' ? (
                    <div
                      data-testid="profit-unavailable-notice"
                      className="p-4 bg-[#DB0D75]/10 border-l-4 border-[#DB0D75] space-y-1.5"
                    >
                      <strong className="font-mono text-xs text-[#DB0D75] uppercase block">
                        PROFIT TELEMETRY UNAVAILABLE
                      </strong>
                      <p className="text-[var(--ink-secondary)]">
                        {data.sectionStatus.profit.message ||
                          'Profit waterfall endpoint failed without crashing remaining finance views.'}
                      </p>
                    </div>
                  ) : !data.profitWaterfall.calculable ? (
                    <div
                      role="status"
                      data-testid="insufficient-profit-alert"
                      className="p-4 bg-[#DB0D75]/10 border-l-4 border-[#DB0D75] space-y-1.5"
                    >
                      <strong className="font-mono text-xs text-[#DB0D75] uppercase block">
                        INSUFFICIENT DATA TO CALCULATE
                      </strong>
                      <p className="text-[var(--ink-secondary)]">
                        {data.profitWaterfall.reasonIfUnavailable ||
                          'Missing COGS or operating expense records prevent profit estimation.'}
                      </p>
                    </div>
                  ) : (
                    <>
                      <div className="flex justify-between">
                        <span>Net Sales (Product Sales - Discounts - Returns)</span>
                        <strong className="font-mono">{formatInr(data.profitWaterfall.netSalesInr)}</strong>
                      </div>
                      <div className="flex justify-between text-[#DB0D75]">
                        <span>Less: Cost of Goods Sold (COGS)</span>
                        <span className="font-mono">-{formatInr(data.profitWaterfall.cogsInr ?? 0)}</span>
                      </div>
                      <div className="flex justify-between font-bold border-t border-[var(--border-subtle)] pt-2">
                        <span>Gross Profit</span>
                        <span className="font-mono">{formatInr(data.profitWaterfall.grossProfitInr ?? 0)}</span>
                      </div>
                      <div className="flex justify-between">
                        <span>Plus: Customer Delivery &amp; Packaging Collections</span>
                        <span className="font-mono">+{formatInr(data.profitWaterfall.operatingCollectionsInr)}</span>
                      </div>
                      <div className="flex justify-between text-[#DB0D75]">
                        <span>Less: Shiprocket Courier, Gateway, Marketing &amp; OpEx</span>
                        <span className="font-mono">-{formatInr(data.profitWaterfall.recordedOperatingExpensesInr ?? 0)}</span>
                      </div>
                      <div className="flex justify-between items-baseline border-t-2 border-[#134371] pt-3">
                        <span className="font-mono font-bold uppercase text-[#134371]">
                          Estimated Operating Profit
                        </span>
                        <span className="font-editorial text-xl font-bold text-[#134371]">
                          {formatInr(data.profitWaterfall.estimatedOperatingProfitInr ?? 0)}
                        </span>
                      </div>
                    </>
                  )}
                </div>
              )}
            </section>
          </div>

          {/* 5. INTERACTIVE FINANCIAL CHARTS */}
          <SellingGstCharts
            trends={data.trends}
            productRows={data.productRows}
            paymentMethods={data.paymentMethods}
            gstAvailable={data.gstSummary.available}
            canSeeProfitAndExpenses={canSeeFinancialDetails}
            profitCalculable={data.profitWaterfall.calculable}
            sectionStatus={data.sectionStatus}
          />

          {/* 7. PRODUCT-WISE FINANCIAL PERFORMANCE TABLE */}
          {canReadProducts && (
            <section
              aria-label="Product-wise financial performance"
              className="bg-white border border-[var(--border-subtle)] rounded-arch overflow-hidden card-elevation"
            >
              <div className="p-4 sm:p-5 border-b border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-3">
                <div>
                  <span className="eyebrow-label text-[#DB0D75] font-semibold">SKU PROFITABILITY</span>
                  <h2 className="text-base font-bold text-[#134371] uppercase mt-0.5">
                    Product-Wise Financial Performance
                  </h2>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex items-center border border-[var(--border-strong)] rounded-sharp px-2.5 bg-[#D8E2EB]/25">
                    <Search className="w-3.5 h-3.5 text-[#134371]" />
                    <input
                      type="search"
                      value={productQuery}
                      onChange={(e) => {
                        setProductQuery(e.target.value);
                        setProductPage(1);
                      }}
                      placeholder="Search product or SKU..."
                      aria-label="Search financial products"
                      className="px-2 py-1.5 text-xs bg-transparent focus:outline-none w-40"
                    />
                  </div>
                  <select
                    aria-label="Filter category"
                    value={productCategory}
                    onChange={(e) => {
                      setProductCategory(e.target.value as 'all' | GarmentCategory);
                      setProductPage(1);
                    }}
                    className="px-2.5 py-1.5 text-xs font-mono border border-[var(--border-strong)] rounded-sharp bg-white"
                  >
                    <option value="all">All Categories</option>
                    <option value="tailoring">Tailoring</option>
                    <option value="outerwear">Outerwear</option>
                    <option value="streetwear">Streetwear</option>
                    <option value="knitwear">Knitwear</option>
                    <option value="trousers">Trousers</option>
                    <option value="dresses">Dresses</option>
                  </select>
                  <select
                    aria-label="Sort products"
                    value={productSort}
                    onChange={(e) => setProductSort(e.target.value as typeof productSort)}
                    className="px-2.5 py-1.5 text-xs font-mono border border-[var(--border-strong)] rounded-sharp bg-white"
                  >
                    <option value="netSales">Sort: Net Sales</option>
                    <option value="units">Sort: Units Sold</option>
                    <option value="grossSales">Sort: Gross Sales</option>
                    {canSeeFinancialDetails && <option value="profit">Sort: Gross Profit</option>}
                  </select>
                  {canExport && data.sectionStatus?.products?.status === 'ok' && (
                    <button
                      type="button"
                      onClick={handleExportProducts}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-[#134371] hover:bg-[#DB0D75] text-white font-mono text-[10px] uppercase rounded-sharp cursor-pointer"
                    >
                      <Download className="w-3 h-3" /> CSV
                    </button>
                  )}
                </div>
              </div>

              {data.sectionStatus?.products && data.sectionStatus.products.status !== 'ok' ? (
                <div
                  data-testid={`products-section-${data.sectionStatus.products.status}`}
                  className="p-5 bg-[#D8E2EB]/30 text-xs text-[#134371]"
                >
                  {data.sectionStatus.products.status === 'restricted'
                    ? `Product-wise financial rows restricted (HTTP ${data.sectionStatus.products.httpStatus ?? 403}).`
                    : data.sectionStatus.products.message ||
                      'Product-wise financial rows unavailable from backend.'}
                </div>
              ) : (
                <>
                  <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                  <thead className="bg-[#134371] text-white font-mono text-[10px] uppercase tracking-[0.1em]">
                    <tr>
                      <th className="py-3 px-4">Product</th>
                      <th className="py-3 px-3">SKU</th>
                      <th className="py-3 px-3 text-right">Units</th>
                      <th className="py-3 px-3 text-right">Gross Sales</th>
                      <th className="py-3 px-3 text-right">Discounts</th>
                      <th className="py-3 px-3 text-right">Net Sales</th>
                      <th className="py-3 px-3 text-right">GST</th>
                      <th className="py-3 px-3 text-right">Product Cost</th>
                      <th className="py-3 px-3 text-right">Est. Gross Profit</th>
                      <th className="py-3 px-4 text-right">Returns</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-subtle)]">
                    {pagedProducts.length === 0 ? (
                      <tr>
                        <td colSpan={10} className="py-6 text-center text-[var(--ink-muted)] font-mono">
                          No product financial rows match the selected filters or period.
                        </td>
                      </tr>
                    ) : (
                      pagedProducts.map((p) => (
                      <tr key={p.productId} className="hover:bg-[#D8E2EB]/25">
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-2.5">
                            <span className="w-8 h-8 bg-[#134371] text-white font-mono text-[10px] font-bold flex items-center justify-center rounded-sharp shrink-0">
                              {p.sku.slice(-2)}
                            </span>
                            <Link
                              to={`/products?q=${encodeURIComponent(p.sku)}`}
                              className="font-semibold text-[#134371] hover:text-[#DB0D75] flex items-center gap-1"
                            >
                              {p.name}
                              <ExternalLink className="w-3 h-3 opacity-60" />
                            </Link>
                          </div>
                        </td>
                        <td className="py-3 px-3 font-mono text-[11px]">{p.sku}</td>
                        <td className="py-3 px-3 text-right font-mono">{p.unitsSold}</td>
                        <td className="py-3 px-3 text-right font-mono">{formatInr(p.grossSalesInr)}</td>
                        <td className="py-3 px-3 text-right font-mono text-[#DB0D75]">
                          -{formatInr(p.discountsInr)}
                        </td>
                        <td className="py-3 px-3 text-right font-mono font-bold">
                          {formatInr(p.netSalesInr)}
                        </td>
                        <td className="py-3 px-3 text-right font-mono">
                          {p.gstInr !== null ? formatInr(p.gstInr) : 'PENDING'}
                        </td>
                        <td className="py-3 px-3 text-right font-mono">
                          {!canSeeCost ? 'OWNER ONLY' : p.productCostInr !== null ? formatInr(p.productCostInr) : 'INSUFFICIENT'}
                        </td>
                        <td className="py-3 px-3 text-right font-mono font-semibold text-[#134371]">
                          {!canSeeFinancialDetails
                            ? 'OWNER ONLY'
                            : p.estimatedGrossProfitInr !== null
                            ? formatInr(p.estimatedGrossProfitInr)
                            : 'INSUFFICIENT'}
                        </td>
                        <td className="py-3 px-4 text-right font-mono">{p.returnQty}</td>
                      </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              <div className="px-4 py-3 border-t border-[var(--border-subtle)] flex items-center justify-between text-xs font-mono">
                <span>
                  Page {productPage} of {totalProductPages} ({filteredProducts.length} SKUs)
                </span>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    disabled={productPage <= 1}
                    onClick={() => setProductPage((p) => Math.max(1, p - 1))}
                    className="px-3 py-1 border border-[var(--border-strong)] disabled:opacity-40 rounded-sharp cursor-pointer"
                  >
                    Prev
                  </button>
                  <button
                    type="button"
                    disabled={productPage >= totalProductPages}
                    onClick={() => setProductPage((p) => Math.min(totalProductPages, p + 1))}
                    className="px-3 py-1 border border-[var(--border-strong)] disabled:opacity-40 rounded-sharp cursor-pointer"
                  >
                    Next
                  </button>
                </div>
              </div>
              </>
              )}
            </section>
          )}

          {/* 8. ORDER-WISE FINANCIAL LEDGER TABLE */}
          {canReadOrders && (
            <section
              aria-label="Order-wise financial ledger"
              className="bg-white border border-[var(--border-subtle)] rounded-arch overflow-hidden card-elevation"
            >
              <div className="p-4 sm:p-5 border-b border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-3">
                <div>
                  <span className="eyebrow-label text-[#DB0D75] font-semibold">
                    TRANSACTION RECONCILIATION
                  </span>
                  <h2 className="text-base font-bold text-[#134371] uppercase mt-0.5">
                    Order-Wise Financial Ledger
                  </h2>
                </div>
                {canExport && data.sectionStatus?.orders?.status === 'ok' && (
                  <button
                    type="button"
                    onClick={handleExportOrders}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#134371] hover:bg-[#DB0D75] text-white font-mono text-[10px] uppercase rounded-sharp cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" /> Export Order Ledger CSV
                  </button>
                )}
              </div>

              {data.sectionStatus?.orders && data.sectionStatus.orders.status !== 'ok' ? (
                <div
                  data-testid={`orders-section-${data.sectionStatus.orders.status}`}
                  className="p-5 bg-[#D8E2EB]/30 text-xs text-[#134371]"
                >
                  {data.sectionStatus.orders.status === 'restricted'
                    ? `Order-wise financial ledger restricted (HTTP ${data.sectionStatus.orders.httpStatus ?? 403}).`
                    : data.sectionStatus.orders.message ||
                      'Order-wise financial ledger unavailable from backend.'}
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                  <thead className="bg-[#134371] text-white font-mono text-[10px] uppercase tracking-[0.08em]">
                    <tr>
                      <th className="py-3 px-3">Order ID</th>
                      <th className="py-3 px-3">Order Date</th>
                      <th className="py-3 px-3">Customer</th>
                      <th className="py-3 px-2.5 text-right">Product Amt</th>
                      <th className="py-3 px-2.5 text-right">Discounts</th>
                      <th className="py-3 px-2.5 text-right">Del. Fee</th>
                      <th className="py-3 px-2.5 text-right">Pack. Fee</th>
                      <th className="py-3 px-2.5 text-right">Taxable</th>
                      <th className="py-3 px-2.5 text-right">CGST</th>
                      <th className="py-3 px-2.5 text-right">SGST</th>
                      <th className="py-3 px-2.5 text-right">IGST</th>
                      <th className="py-3 px-2.5 text-right">Refunds</th>
                      <th className="py-3 px-2.5 text-right">Final Total</th>
                      <th className="py-3 px-3">Payment</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-subtle)]">
                    {data.orderRows.length === 0 ? (
                      <tr>
                        <td colSpan={14} className="py-6 text-center text-[var(--ink-muted)] font-mono">
                          No order financial ledger rows recorded for this period.
                        </td>
                      </tr>
                    ) : (
                      data.orderRows.map((o) => (
                      <tr
                        key={o.orderId}
                        onClick={() => setSelectedOrder(o)}
                        className="hover:bg-[#D8E2EB]/25 cursor-pointer"
                      >
                        <td className="py-3 px-3 font-mono font-bold text-[#134371] underline">
                          #{o.orderNumber}
                        </td>
                        <td className="py-3 px-3 font-mono text-[10px] whitespace-nowrap">{o.orderDateIst}</td>
                        <td className="py-3 px-3 font-medium">{o.customerName}</td>
                        <td className="py-3 px-2.5 text-right font-mono">{formatInr(o.productAmountInr)}</td>
                        <td className="py-3 px-2.5 text-right font-mono text-[#DB0D75]">
                          -{formatInr(o.discountsInr)}
                        </td>
                        <td className="py-3 px-2.5 text-right font-mono">{formatInr(o.deliveryFeesInr)}</td>
                        <td className="py-3 px-2.5 text-right font-mono">{formatInr(o.packagingFeesInr)}</td>
                        <td className="py-3 px-2.5 text-right font-mono">
                          {o.taxableAmountInr !== null ? formatInr(o.taxableAmountInr) : 'PENDING'}
                        </td>
                        <td className="py-3 px-2.5 text-right font-mono">
                          {o.cgstInr !== null ? formatInr(o.cgstInr) : '—'}
                        </td>
                        <td className="py-3 px-2.5 text-right font-mono">
                          {o.sgstInr !== null ? formatInr(o.sgstInr) : '—'}
                        </td>
                        <td className="py-3 px-2.5 text-right font-mono">
                          {o.igstInr !== null ? formatInr(o.igstInr) : '—'}
                        </td>
                        <td className="py-3 px-2.5 text-right font-mono text-[#DB0D75]">
                          {o.refundsInr > 0 ? `-${formatInr(o.refundsInr)}` : '₹0'}
                        </td>
                        <td className="py-3 px-2.5 text-right font-mono font-bold">
                          {formatInr(o.finalOrderValueInr)}
                        </td>
                        <td className="py-3 px-3">
                          <StatusBadge
                            label={o.paymentStatus}
                            tone={o.paymentStatus === 'paid' ? 'navy' : 'fuchsia'}
                          />
                        </td>
                      </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
              )}
            </section>
          )}
        </div>
      )}

      {/* Order Financial Breakdown Modal */}
      {selectedOrder && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Financial breakdown for ${selectedOrder.orderNumber}`}
          onClick={() => setSelectedOrder(null)}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#134371]/65 backdrop-blur-xs"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg bg-white border border-[var(--border-strong)] rounded-arch overflow-hidden shadow-2xl"
          >
            <div className="px-5 py-4 bg-[#134371] text-white flex items-center justify-between">
              <div>
                <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#DB0D75]">
                  ORDER LEDGER SNAPSHOT
                </span>
                <h3 className="font-editorial text-lg font-bold">
                  #{selectedOrder.orderNumber} · {selectedOrder.customerName}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedOrder(null)}
                aria-label="Close order financial modal"
                className="p-1 text-[#D8E2EB] hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 space-y-2.5 text-xs">
              <div className="flex justify-between">
                <span>Product Amount</span>
                <span className="font-mono">{formatInr(selectedOrder.productAmountInr)}</span>
              </div>
              <div className="flex justify-between text-[#DB0D75]">
                <span>Discounts</span>
                <span className="font-mono">-{formatInr(selectedOrder.discountsInr)}</span>
              </div>
              <div className="flex justify-between">
                <span>Customer Delivery &amp; Packaging Fees Collected</span>
                <span className="font-mono">
                  {formatInr(selectedOrder.deliveryFeesInr + selectedOrder.packagingFeesInr)}
                </span>
              </div>
              <div className="flex justify-between border-t border-[var(--border-subtle)] pt-2">
                <span>Taxable Value</span>
                <span className="font-mono">
                  {selectedOrder.taxableAmountInr !== null ? formatInr(selectedOrder.taxableAmountInr) : 'PENDING BACKEND'}
                </span>
              </div>
              <div className="flex justify-between">
                <span>CGST / SGST / IGST</span>
                <span className="font-mono">
                  {selectedOrder.taxableAmountInr !== null
                    ? `${formatInr(selectedOrder.cgstInr ?? 0)} / ${formatInr(selectedOrder.sgstInr ?? 0)} / ${formatInr(selectedOrder.igstInr ?? 0)}`
                    : 'PENDING'}
                </span>
              </div>
              {canSeeFinancialDetails && (
                <div className="flex justify-between bg-[#D8E2EB]/35 p-2 rounded-sharp">
                  <span>Actual Shiprocket Courier Expense (Separate Cost)</span>
                  <strong className="font-mono text-[#DB0D75]">
                    {selectedOrder.actualCourierExpenseInr !== null
                      ? formatInr(selectedOrder.actualCourierExpenseInr)
                      : 'INSUFFICIENT DATA'}
                  </strong>
                </div>
              )}
              <div className="flex justify-between font-bold border-t border-[var(--border-strong)] pt-2 text-sm">
                <span>Final Order Value ({selectedOrder.paymentMethod})</span>
                <span className="font-mono">{formatInr(selectedOrder.finalOrderValueInr)}</span>
              </div>

              <div className="pt-3 flex justify-between items-center">
                <Link
                  to={`/orders?q=${encodeURIComponent(selectedOrder.orderNumber)}`}
                  onClick={() => setSelectedOrder(null)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#134371] hover:bg-[#DB0D75] text-white font-mono text-[11px] uppercase rounded-sharp"
                >
                  Open in Orders Module <ExternalLink className="w-3.5 h-3.5" />
                </Link>
                <button
                  type="button"
                  onClick={() => setSelectedOrder(null)}
                  className="px-4 py-2 border border-[var(--border-strong)] font-mono text-[11px] uppercase rounded-sharp cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
