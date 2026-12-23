import { useState } from 'react';
import { BarChart3, PieChart, ShieldAlert, TrendingUp } from 'lucide-react';
import { SectionCard, StatusBadge } from '@/components/common/AdminPrimitives';
import type {
  FinanceSectionAvailability,
  FinanceTrendGranularity,
  PaymentMethodSummary,
  ProductFinanceRow,
  SalesTrendPoint,
} from '@/types/sellingGst';
import { formatInr } from '@/utils/format';

interface SellingGstChartsProps {
  trends: Record<FinanceTrendGranularity, SalesTrendPoint[]>;
  productRows: ProductFinanceRow[];
  paymentMethods: PaymentMethodSummary[];
  gstAvailable: boolean;
  canSeeProfitAndExpenses: boolean;
  profitCalculable: boolean;
  sectionStatus?: FinanceSectionAvailability;
  cgstInr?: number | null;
  sgstInr?: number | null;
  igstInr?: number | null;
}

const GRANULARITY_TABS: Array<{ key: FinanceTrendGranularity; label: string }> = [
  { key: 'daily', label: 'Daily' },
  { key: 'weekly', label: 'Weekly' },
  { key: 'monthly', label: 'Monthly' },
  { key: 'yearly', label: 'Yearly' },
];

export function SellingGstCharts({
  trends,
  productRows,
  paymentMethods,
  gstAvailable,
  canSeeProfitAndExpenses,
  profitCalculable,
  sectionStatus,
  cgstInr,
  sgstInr,
  igstInr,
}: SellingGstChartsProps) {
  const [granularity, setGranularity] = useState<FinanceTrendGranularity>('daily');
  const [hoveredTrendIdx, setHoveredTrendIdx] = useState<number | null>(null);
  const [hoveredGstIdx, setHoveredGstIdx] = useState<number | null>(null);
  const [hoveredDiscIdx, setHoveredDiscIdx] = useState<number | null>(null);

  const trendsStatus = sectionStatus?.trends;
  const trendsFailed = Boolean(trendsStatus && trendsStatus.status !== 'ok');
  const productsStatus = sectionStatus?.products;
  const productsFailed = Boolean(productsStatus && productsStatus.status !== 'ok');
  const gstFailed = Boolean(sectionStatus?.gst && sectionStatus.gst.status !== 'ok');
  const profitFailed = Boolean(sectionStatus?.profit && sectionStatus.profit.status !== 'ok');

  const activeSeries = trends[granularity] ?? [];
  const maxSales = Math.max(
    1,
    ...activeSeries.map((d) => Math.max(d.grossSalesInr, d.netRevenueInr))
  );

  const hoveredTrend = hoveredTrendIdx !== null ? activeSeries[hoveredTrendIdx] : null;
  const hoveredGst = hoveredGstIdx !== null ? activeSeries[hoveredGstIdx] : null;
  const hoveredDisc = hoveredDiscIdx !== null ? activeSeries[hoveredDiscIdx] : null;

  const maxGst = Math.max(
    1,
    ...activeSeries.map((d) => (d.cgstInr ?? 0) + (d.sgstInr ?? 0) + (d.igstInr ?? 0))
  );
  const maxDiscRefund = Math.max(
    1,
    ...activeSeries.map((d) => Math.max(d.discountsInr, d.refundsInr))
  );
  const maxCollections = Math.max(
    1,
    ...activeSeries.map((d) => d.deliveryCollectedInr + d.packagingCollectedInr)
  );

  const topProducts = [...productRows]
    .sort((a, b) => b.netSalesInr - a.netSalesInr)
    .slice(0, 6);
  const maxProductRev = Math.max(1, ...topProducts.map((p) => p.netSalesInr));

  const catMap = new Map<string, number>();
  productRows.forEach((p) => {
    catMap.set(p.category, (catMap.get(p.category) ?? 0) + p.netSalesInr);
  });
  const categories = Array.from(catMap.entries()).sort((a, b) => b[1] - a[1]);
  const maxCatRev = Math.max(1, ...categories.map(([, val]) => val));

  const derivedCgst =
    typeof cgstInr === 'number'
      ? cgstInr
      : activeSeries.reduce((s, d) => s + (d.cgstInr ?? 0), 0);
  const derivedSgst =
    typeof sgstInr === 'number'
      ? sgstInr
      : activeSeries.reduce((s, d) => s + (d.sgstInr ?? 0), 0);
  const derivedIgst =
    typeof igstInr === 'number'
      ? igstInr
      : activeSeries.reduce((s, d) => s + (d.igstInr ?? 0), 0);
  const taxCompTotal = derivedCgst + derivedSgst + derivedIgst;
  const donutRadius = 36;
  const donutCirc = 2 * Math.PI * donutRadius;
  const cgstLen = taxCompTotal > 0 ? (derivedCgst / taxCompTotal) * donutCirc : 0;
  const sgstLen = taxCompTotal > 0 ? (derivedSgst / taxCompTotal) * donutCirc : 0;
  const igstLen = taxCompTotal > 0 ? (derivedIgst / taxCompTotal) * donutCirc : 0;

  return (
    <div className="space-y-5">
      {/* Row 1: Sales Velocity + Margin Reality */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <section
          aria-label="Sales trend chart"
          className="lg:col-span-7 admin-card p-5 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="eyebrow-label text-[#0A84FF] font-semibold">
                SALES VELOCITY · {granularity.toUpperCase()}
              </span>
              <h3 className="text-base font-bold text-[#111827] mt-0.5">
                Gross Sales vs Net Revenue
              </h3>
            </div>
            <div
              className="inline-flex rounded-[8px] border border-[#E2E8F0] bg-[#F8FAFC] p-0.5"
              role="tablist"
              aria-label="Trend granularity"
            >
              {GRANULARITY_TABS.map((t) => (
                <button
                  key={t.key}
                  type="button"
                  role="tab"
                  aria-selected={granularity === t.key}
                  onClick={() => {
                    setGranularity(t.key);
                    setHoveredTrendIdx(null);
                  }}
                  className={`px-2.5 py-1 rounded-[6px] font-mono text-[10px] font-semibold uppercase cursor-pointer ${
                    granularity === t.key
                      ? 'bg-[#101820] text-white'
                      : 'text-[#64748B] hover:text-[#111827]'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          {trendsFailed ? (
            <div
              data-testid="trends-chart-error"
              className="h-44 flex flex-col items-center justify-center border border-dashed border-[#DC2626]/40 bg-[#DC2626]/5 rounded-[10px] p-4 text-center text-xs"
            >
              <strong className="font-mono text-xs text-[#DC2626] uppercase">
                {trendsStatus?.status === 'restricted'
                  ? `SALES TRENDS RESTRICTED (HTTP ${trendsStatus.httpStatus ?? 403})`
                  : `SALES TRENDS UNAVAILABLE (HTTP ${trendsStatus?.httpStatus ?? 500})`}
              </strong>
              <p className="text-[#64748B] mt-1">
                {trendsStatus?.message || 'Unable to load trend telemetry from backend.'}
              </p>
            </div>
          ) : activeSeries.length === 0 ? (
            <div className="h-44 flex items-center justify-center border border-dashed border-[#CBD5E1] bg-[#F8FAFC] rounded-[10px] text-xs text-[#64748B]">
              No trend records available for this period.
            </div>
          ) : (
            <>
              <div
                aria-live="polite"
                className="min-h-7 px-3 py-1 bg-[#F8FAFC] border border-[#E2E8F0] rounded-[8px] flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono"
              >
                {hoveredTrend ? (
                  <>
                    <strong className="text-[#111827]">{hoveredTrend.label}</strong>
                    <span className="tabular-nums">
                      Gross: <strong className="text-[#101820]">{formatInr(hoveredTrend.grossSalesInr)}</strong>{' '}
                      · Net:{' '}
                      <strong className="text-[#0A84FF]">{formatInr(hoveredTrend.netRevenueInr)}</strong>
                    </span>
                  </>
                ) : (
                  <span className="text-[#64748B]">
                    Hover or focus any interval for Gross Sales &amp; Net Revenue
                  </span>
                )}
              </div>

              <div className="flex items-end justify-between gap-2 h-44 pt-2 border-b border-[#E2E8F0] pb-2">
                {activeSeries.map((pt, idx) => {
                  const grossH = Math.max(8, Math.round((pt.grossSalesInr / maxSales) * 100));
                  const netH = Math.max(6, Math.round((pt.netRevenueInr / maxSales) * 100));
                  return (
                    <button
                      key={pt.label}
                      type="button"
                      onMouseEnter={() => setHoveredTrendIdx(idx)}
                      onFocus={() => setHoveredTrendIdx(idx)}
                      onMouseLeave={() => setHoveredTrendIdx(null)}
                      aria-label={`${pt.label}: Gross ${formatInr(pt.grossSalesInr)}, Net ${formatInr(pt.netRevenueInr)}`}
                      className="flex-1 flex flex-col items-center justify-end h-full gap-1.5 group cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0A84FF] rounded"
                    >
                      <div className="w-full flex items-end justify-center gap-1 h-32">
                        <div
                          style={{ height: `${grossH}%` }}
                          className="w-3 sm:w-4 bg-[#101820] group-hover:bg-[#334155] transition-all rounded-t-[4px]"
                        />
                        <div
                          style={{ height: `${netH}%` }}
                          className="w-3 sm:w-4 bg-[#0A84FF] group-hover:bg-[#006FE0] transition-all rounded-t-[4px]"
                        />
                      </div>
                      <span className="font-mono text-[10px] text-[#475569]">{pt.label}</span>
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap gap-4 text-[10px] font-mono uppercase text-[#475569]">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-[2px] bg-[#101820] inline-block" /> Gross Product Sales
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-[2px] bg-[#0A84FF] inline-block" /> Net Revenue
                </span>
              </div>
            </>
          )}
        </section>

        {/* Margin Reality */}
        <section
          aria-label="Revenue vs expenses vs profit chart"
          className="lg:col-span-5 admin-card p-5 space-y-4"
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <span className="eyebrow-label text-[#0A84FF] font-semibold">MARGIN REALITY</span>
              <h3 className="text-base font-bold text-[#111827] mt-0.5">
                Revenue vs Expenses vs Profit
              </h3>
            </div>
            <TrendingUp className="w-4 h-4 text-[#0A84FF]" />
          </div>

          {!canSeeProfitAndExpenses || sectionStatus?.profit?.status === 'restricted' ? (
            <div className="h-44 flex flex-col items-center justify-center border border-dashed border-[#CBD5E1] bg-[#F8FAFC] rounded-[10px] p-4 text-center text-xs text-[#64748B] gap-1.5">
              <ShieldAlert className="w-4 h-4 text-[#D97706]" />
              <span>
                Expenses &amp; estimated profit comparison restricted to OWNER (`analytics:financial_details`).
              </span>
            </div>
          ) : profitFailed || trendsFailed ? (
            <div className="h-44 flex flex-col items-center justify-center border border-dashed border-[#DC2626]/40 bg-[#DC2626]/5 rounded-[10px] p-4 text-center space-y-1">
              <StatusBadge label="Margin Chart Unavailable" tone="error" />
              <p className="text-xs text-[#64748B]">
                {(profitFailed ? sectionStatus?.profit?.message : trendsStatus?.message) ||
                  'Profit or sales-trends endpoint returned an error.'}
              </p>
            </div>
          ) : !profitCalculable || activeSeries.length === 0 ? (
            <div className="h-44 flex flex-col items-center justify-center border border-dashed border-[#D97706]/40 bg-[#D97706]/5 rounded-[10px] p-4 text-center space-y-1">
              <StatusBadge label="Insufficient Data to Calculate" tone="warning" />
              <p className="text-xs text-[#64748B]">
                Complete COGS or operating expense rows are required before charting Profit vs Expenses.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {activeSeries.slice(0, 5).map((pt) => {
                const maxVal = Math.max(1, pt.netRevenueInr, pt.expensesInr ?? 0, pt.profitInr ?? 0);
                return (
                  <div key={pt.label} className="space-y-1 text-[11px]">
                    <div className="flex justify-between font-mono tabular-nums">
                      <span className="font-semibold text-[#111827]">{pt.label}</span>
                      <span className="text-[#475569]">
                        Rev {formatInr(pt.netRevenueInr)} · Exp {formatInr(pt.expensesInr ?? 0)} · Profit{' '}
                        <strong className="text-[#16A34A]">{formatInr(pt.profitInr ?? 0)}</strong>
                      </span>
                    </div>
                    <div className="space-y-1">
                      <div className="h-1.5 bg-[#F1F5F9] rounded-full overflow-hidden">
                        <div
                          className="h-full bg-[#0A84FF] rounded-full"
                          style={{ width: `${Math.round((pt.netRevenueInr / maxVal) * 100)}%` }}
                        />
                      </div>
                      <div className="h-1.5 bg-[#F1F5F9] rounded-full overflow-hidden">
                        <div
                          className="h-full bg-[#D97706] rounded-full"
                          style={{ width: `${Math.round(((pt.expensesInr ?? 0) / maxVal) * 100)}%` }}
                        />
                      </div>
                      <div className="h-1.5 bg-[#F1F5F9] rounded-full overflow-hidden">
                        <div
                          className="h-full bg-[#16A34A] rounded-full"
                          style={{ width: `${Math.round(((pt.profitInr ?? 0) / maxVal) * 100)}%` }}
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
              <div className="flex flex-wrap gap-3 pt-2 border-t border-[#F1F5F9] text-[10px] font-mono uppercase text-[#64748B]">
                <span className="inline-flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-[#0A84FF]" /> Net Rev
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-[#D97706]" /> Expenses
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-[#16A34A]" /> Est. Profit
                </span>
              </div>
            </div>
          )}
        </section>
      </div>

      {/* Row 2: GST Composition Donut + GST Trend + Fee Collections + Discounts/Refunds */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* GST Composition (CGST vs SGST vs IGST) */}
        <SectionCard
          eyebrow="TAX COMPOSITION"
          title="CGST / SGST / IGST Split"
          action={<PieChart className="w-4 h-4 text-[#0A84FF]" />}
        >
          {gstFailed || !gstAvailable ? (
            <div className="h-36 flex flex-col items-center justify-center text-center text-xs text-[#64748B]">
              <StatusBadge label="GST Data Pending" tone="warning" />
              <p className="mt-1.5 text-[11px]">Awaiting verified tax breakdown from backend.</p>
            </div>
          ) : taxCompTotal === 0 ? (
            <p className="h-36 flex items-center justify-center text-xs text-[#64748B]">
              Zero GST components recorded in range.
            </p>
          ) : (
            <div className="space-y-3">
              <div className="flex items-center gap-4">
                <div className="relative w-24 h-24 shrink-0">
                  <svg viewBox="0 0 100 100" className="w-full h-full -rotate-90" aria-hidden="true">
                    <circle cx="50" cy="50" r={donutRadius} fill="none" stroke="#F1F5F9" strokeWidth="12" />
                    {cgstLen > 0 && (
                      <circle
                        cx="50"
                        cy="50"
                        r={donutRadius}
                        fill="none"
                        stroke="#0A84FF"
                        strokeWidth="12"
                        strokeDasharray={`${cgstLen} ${donutCirc}`}
                      />
                    )}
                    {sgstLen > 0 && (
                      <circle
                        cx="50"
                        cy="50"
                        r={donutRadius}
                        fill="none"
                        stroke="#16A34A"
                        strokeWidth="12"
                        strokeDasharray={`${sgstLen} ${donutCirc}`}
                        strokeDashoffset={-cgstLen}
                      />
                    )}
                    {igstLen > 0 && (
                      <circle
                        cx="50"
                        cy="50"
                        r={donutRadius}
                        fill="none"
                        stroke="#101820"
                        strokeWidth="12"
                        strokeDasharray={`${igstLen} ${donutCirc}`}
                        strokeDashoffset={-(cgstLen + sgstLen)}
                      />
                    )}
                  </svg>
                </div>
                <div className="flex-1 space-y-1.5 text-[11px] font-mono tabular-nums">
                  <div className="flex justify-between">
                    <span className="text-[#475569]">CGST</span>
                    <strong className="text-[#0A84FF]">{formatInr(derivedCgst)}</strong>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#475569]">SGST</span>
                    <strong className="text-[#16A34A]">{formatInr(derivedSgst)}</strong>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#475569]">IGST</span>
                    <strong className="text-[#101820]">{formatInr(derivedIgst)}</strong>
                  </div>
                </div>
              </div>
              <div className="pt-2 border-t border-[#F1F5F9] flex justify-between text-[11px] font-mono">
                <span className="text-[#64748B]">Intra-State vs Inter-State</span>
                <strong className="text-[#111827]">
                  {Math.round(((derivedCgst + derivedSgst) / taxCompTotal) * 100)}% /{' '}
                  {Math.round((derivedIgst / taxCompTotal) * 100)}%
                </strong>
              </div>
            </div>
          )}
        </SectionCard>

        {/* GST Collection Trend */}
        <SectionCard eyebrow="TAX TREND" title="GST Collected by Interval">
          {gstFailed || !gstAvailable ? (
            <div className="h-36 flex flex-col items-center justify-center text-center text-xs text-[#64748B]">
              <StatusBadge label="GST Pending" tone="warning" />
            </div>
          ) : trendsFailed || activeSeries.length === 0 ? (
            <div className="h-36 flex items-center justify-center text-xs text-[#64748B]">
              No GST intervals recorded.
            </div>
          ) : (
            <>
              <div className="min-h-6 px-2 py-1 bg-[#F8FAFC] border border-[#E2E8F0] rounded-[6px] flex items-center justify-between text-[10px] font-mono">
                {hoveredGst ? (
                  <>
                    <strong>{hoveredGst.label}</strong>
                    <span className="tabular-nums">
                      C {formatInr(hoveredGst.cgstInr ?? 0)} · S {formatInr(hoveredGst.sgstInr ?? 0)} · I{' '}
                      {formatInr(hoveredGst.igstInr ?? 0)}
                    </span>
                  </>
                ) : (
                  <span className="text-[#64748B]">Hover bar for CGST/SGST/IGST</span>
                )}
              </div>
              <div className="flex items-end justify-between gap-1.5 h-32 pt-2 border-b border-[#E2E8F0] pb-1.5">
                {activeSeries.map((pt, idx) => {
                  const total = (pt.cgstInr ?? 0) + (pt.sgstInr ?? 0) + (pt.igstInr ?? 0);
                  const h = Math.max(8, Math.round((total / maxGst) * 100));
                  return (
                    <button
                      key={pt.label}
                      type="button"
                      onMouseEnter={() => setHoveredGstIdx(idx)}
                      onFocus={() => setHoveredGstIdx(idx)}
                      onMouseLeave={() => setHoveredGstIdx(null)}
                      onBlur={() => setHoveredGstIdx(null)}
                      aria-label={`${pt.label}: CGST ${formatInr(pt.cgstInr ?? 0)}, SGST ${formatInr(pt.sgstInr ?? 0)}, IGST ${formatInr(pt.igstInr ?? 0)}`}
                      className="flex-1 flex flex-col items-center justify-end h-full gap-1 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0A84FF] rounded"
                    >
                      <div
                        style={{ height: `${h}%` }}
                        className="w-3.5 sm:w-4 bg-[#0A84FF] hover:bg-[#101820] transition-colors rounded-t-[4px]"
                      />
                      <span className="font-mono text-[9px] text-[#64748B]">{pt.label}</span>
                    </button>
                  );
                })}
              </div>
            </>
          )}
        </SectionCard>

        {/* Fee Collections */}
        <SectionCard eyebrow="NON-EXPENSE FEES" title="Delivery vs Packaging">
          {trendsFailed || activeSeries.length === 0 ? (
            <div className="h-36 flex items-center justify-center text-xs text-[#64748B]">
              No collection records in range.
            </div>
          ) : (
            <div className="space-y-2.5 pt-1">
              {activeSeries.slice(0, 5).map((pt) => {
                const delPct = Math.round((pt.deliveryCollectedInr / maxCollections) * 100);
                const packPct = Math.round((pt.packagingCollectedInr / maxCollections) * 100);
                return (
                  <div key={pt.label} className="space-y-1 text-[11px]">
                    <div className="flex justify-between font-mono tabular-nums">
                      <span className="font-medium text-[#111827]">{pt.label}</span>
                      <span className="text-[#475569]">
                        {formatInr(pt.deliveryCollectedInr)} / {formatInr(pt.packagingCollectedInr)}
                      </span>
                    </div>
                    <div className="h-2 bg-[#F1F5F9] rounded-full flex overflow-hidden">
                      <div style={{ width: `${delPct}%` }} className="bg-[#0A84FF]" />
                      <div style={{ width: `${packPct}%` }} className="bg-[#101820]" />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </SectionCard>

        {/* Discounts & Refunds */}
        <SectionCard eyebrow="LEAKAGE" title="Discounts & Refund Trends">
          {trendsFailed || activeSeries.length === 0 ? (
            <div className="h-36 flex items-center justify-center text-xs text-[#64748B]">
              No discount or refund records.
            </div>
          ) : (
            <>
              <div className="min-h-6 px-2 py-1 bg-[#F8FAFC] border border-[#E2E8F0] rounded-[6px] flex items-center justify-between text-[10px] font-mono">
                {hoveredDisc ? (
                  <>
                    <strong>{hoveredDisc.label}</strong>
                    <span className="tabular-nums">
                      Disc {formatInr(hoveredDisc.discountsInr)} · Ref {formatInr(hoveredDisc.refundsInr)}
                    </span>
                  </>
                ) : (
                  <span className="text-[#64748B]">Hover bar for Discount &amp; Refund split</span>
                )}
              </div>
              <div className="flex items-end justify-between gap-1.5 h-32 pt-2 border-b border-[#E2E8F0] pb-1.5">
                {activeSeries.map((pt, idx) => {
                  const discH = Math.max(6, Math.round((pt.discountsInr / maxDiscRefund) * 100));
                  const refH =
                    pt.refundsInr > 0
                      ? Math.max(6, Math.round((pt.refundsInr / maxDiscRefund) * 100))
                      : 2;
                  return (
                    <button
                      key={pt.label}
                      type="button"
                      onMouseEnter={() => setHoveredDiscIdx(idx)}
                      onFocus={() => setHoveredDiscIdx(idx)}
                      onMouseLeave={() => setHoveredDiscIdx(null)}
                      onBlur={() => setHoveredDiscIdx(null)}
                      aria-label={`${pt.label}: Discounts ${formatInr(pt.discountsInr)}, Refunds ${formatInr(pt.refundsInr)}`}
                      className="flex-1 flex flex-col items-center justify-end h-full gap-1 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0A84FF] rounded"
                    >
                      <div className="w-full flex items-end justify-center gap-0.5 h-24">
                        <div style={{ height: `${discH}%` }} className="w-2 bg-[#D97706] rounded-t-[2px]" />
                        <div style={{ height: `${refH}%` }} className="w-2 bg-[#DC2626] rounded-t-[2px]" />
                      </div>
                      <span className="font-mono text-[9px] text-[#64748B]">{pt.label}</span>
                    </button>
                  );
                })}
              </div>
            </>
          )}
        </SectionCard>
      </div>

      {/* Row 3: Product-Wise Net Sales + Category-Wise Sales + Payment Method Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <SectionCard
          eyebrow="SKU MIX"
          title="Product-Wise Net Sales"
          action={<BarChart3 className="w-4 h-4 text-[#0A84FF]" />}
        >
          {productsFailed ? (
            <p className="text-xs text-[#DC2626] py-6">
              {productsStatus?.status === 'restricted'
                ? 'Product breakdown restricted for your role.'
                : productsStatus?.message || 'Product performance data unavailable.'}
            </p>
          ) : topProducts.length === 0 ? (
            <p className="text-xs text-[#64748B] py-6">No product sales in period.</p>
          ) : (
            <div className="space-y-2.5 text-xs">
              {topProducts.map((p) => (
                <div key={p.productId} className="space-y-1">
                  <div className="flex justify-between gap-2">
                    <span className="truncate font-medium text-[#111827]">{p.name}</span>
                    <span className="font-mono font-bold text-[#111827] tabular-nums shrink-0">
                      {formatInr(p.netSalesInr)}
                    </span>
                  </div>
                  <div className="h-1.5 bg-[#F1F5F9] rounded-full overflow-hidden">
                    <div
                      className="h-full bg-[#0A84FF] rounded-full"
                      style={{ width: `${Math.round((p.netSalesInr / maxProductRev) * 100)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </SectionCard>

        <SectionCard eyebrow="CATEGORY SHARE" title="Category-Wise Sales">
          {productsFailed ? (
            <p className="text-xs text-[#DC2626] py-6">
              {productsStatus?.status === 'restricted'
                ? 'Category sales breakdown restricted for your role.'
                : productsStatus?.message || 'Category sales data unavailable.'}
            </p>
          ) : categories.length === 0 ? (
            <p className="text-xs text-[#64748B] py-6">No category sales in period.</p>
          ) : (
            <div className="space-y-2.5 text-xs">
              {categories.map(([cat, rev]) => (
                <div key={cat} className="space-y-1">
                  <div className="flex justify-between">
                    <span className="font-mono uppercase text-[#111827]">{cat}</span>
                    <span className="font-mono font-bold text-[#111827] tabular-nums">
                      {formatInr(rev)}
                    </span>
                  </div>
                  <div className="h-1.5 bg-[#F1F5F9] rounded-full overflow-hidden">
                    <div
                      className="h-full bg-[#101820] rounded-full"
                      style={{ width: `${Math.round((rev / maxCatRev) * 100)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </SectionCard>

        <SectionCard eyebrow="SETTLEMENT CHANNELS" title="Payment Method Breakdown">
          {paymentMethods.length === 0 ? (
            <p className="text-xs text-[#64748B] py-6">
              Payment settlement mix awaits Cashfree backend logs.
            </p>
          ) : (
            <div className="space-y-2.5 text-xs">
              {paymentMethods.map((pm) => (
                <div key={pm.method} className="space-y-1">
                  <div className="flex justify-between">
                    <span className="font-medium text-[#111827]">{pm.method}</span>
                    <span className="font-mono text-[11px] text-[#475569] tabular-nums">
                      {formatInr(pm.amountInr)} ({pm.sharePercent}%)
                    </span>
                  </div>
                  <div className="h-1.5 bg-[#F1F5F9] rounded-full overflow-hidden">
                    <div
                      className="h-full bg-[#16A34A] rounded-full"
                      style={{ width: `${pm.sharePercent}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </SectionCard>
      </div>
    </div>
  );
}
