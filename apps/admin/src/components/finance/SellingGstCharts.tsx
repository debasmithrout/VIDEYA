import { useState } from 'react';
import { formatInr } from '@/utils/format';
import type {
  FinanceSectionAvailability,
  FinanceTrendGranularity,
  PaymentMethodSummary,
  ProductFinanceRow,
  SalesTrendPoint,
} from '@/types/sellingGst';

interface SellingGstChartsProps {
  trends: Record<FinanceTrendGranularity, SalesTrendPoint[]>;
  productRows: ProductFinanceRow[];
  paymentMethods: PaymentMethodSummary[];
  gstAvailable: boolean;
  canSeeProfitAndExpenses: boolean;
  profitCalculable: boolean;
  sectionStatus?: FinanceSectionAvailability;
}

const GRANULARITY_TABS: Array<{ key: FinanceTrendGranularity; label: string }> = [
  { key: 'daily', label: 'Daily Sales' },
  { key: 'weekly', label: 'Weekly Sales' },
  { key: 'monthly', label: 'Monthly Sales' },
  { key: 'yearly', label: 'Yearly Sales' },
];

export function SellingGstCharts({
  trends,
  productRows,
  paymentMethods,
  gstAvailable,
  canSeeProfitAndExpenses,
  profitCalculable,
  sectionStatus,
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
  const maxSales = Math.max(1, ...activeSeries.map((d) => Math.max(d.grossSalesInr, d.netRevenueInr)));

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

  // Category & Product breakdowns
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

  return (
    <div className="space-y-5">
      {/* Row 1: Interactive Daily / Weekly / Monthly / Yearly Sales + Revenue vs Expenses vs Profit */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <section
          aria-label="Sales trend chart"
          className="lg:col-span-7 bg-white border border-[var(--border-subtle)] rounded-arch p-5 card-elevation space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="eyebrow-label text-[#DB0D75] font-semibold">
                SALES VELOCITY · {granularity.toUpperCase()}
              </span>
              <h3 className="text-base font-bold text-[#134371] uppercase mt-0.5">
                Gross Sales vs Net Revenue
              </h3>
            </div>
            <div className="flex flex-wrap gap-1" role="tablist" aria-label="Trend granularity">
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
                  className={`px-2.5 py-1 font-mono text-[10px] uppercase border rounded-sharp cursor-pointer ${
                    granularity === t.key
                      ? 'bg-[#134371] border-[#134371] text-white font-semibold'
                      : 'bg-white border-[var(--border-subtle)] text-[#134371] hover:border-[#DB0D75]'
                  }`}
                >
                  {t.label.replace(' Sales', '')}
                </button>
              ))}
            </div>
          </div>

          {trendsFailed ? (
            <div
              data-testid="trends-chart-error"
              className="h-44 flex flex-col items-center justify-center border border-dashed border-[#DB0D75]/60 bg-[#DB0D75]/5 rounded-arch p-4 text-center text-xs text-[#134371]"
            >
              <strong className="font-mono text-xs text-[#DB0D75] uppercase">
                {trendsStatus?.status === 'restricted'
                  ? `SALES TRENDS RESTRICTED (HTTP ${trendsStatus.httpStatus ?? 403})`
                  : `SALES TRENDS UNAVAILABLE (HTTP ${trendsStatus?.httpStatus ?? 500})`}
              </strong>
              <p className="text-[var(--ink-secondary)] mt-1">
                {trendsStatus?.message || 'Unable to load trend telemetry from backend.'}
              </p>
            </div>
          ) : activeSeries.length === 0 ? (
            <div className="h-44 flex items-center justify-center border border-dashed border-[var(--border-strong)] rounded-arch text-xs text-[var(--ink-muted)]">
              No trend records available for this period.
            </div>
          ) : (
            <>
              <div className="h-6 px-3 bg-[#D8E2EB]/40 rounded-sharp flex items-center justify-between text-[11px] font-mono">
                {hoveredTrend ? (
                  <>
                    <strong className="text-[#134371]">{hoveredTrend.label}</strong>
                    <span>
                      Gross: <strong>{formatInr(hoveredTrend.grossSalesInr)}</strong> · Net:{' '}
                      <strong className="text-[#DB0D75]">{formatInr(hoveredTrend.netRevenueInr)}</strong>
                    </span>
                  </>
                ) : (
                  <span className="text-[var(--ink-muted)]">
                    Hover or focus any bar for exact Gross Sales &amp; Net Revenue
                  </span>
                )}
              </div>

              <div className="grid grid-cols-7 sm:flex sm:items-end sm:justify-between gap-2 h-44 pt-2 border-b border-[var(--border-subtle)] pb-2">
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
                      className="flex-1 flex flex-col items-center justify-end h-full gap-1.5 group cursor-pointer focus:outline-none"
                    >
                      <div className="w-full flex items-end justify-center gap-1 h-32">
                        <div
                          style={{ height: `${grossH}%` }}
                          className="w-3 sm:w-4 bg-[#134371] group-hover:bg-[#134371]/80 transition-all rounded-t-sharp"
                        />
                        <div
                          style={{ height: `${netH}%` }}
                          className="w-3 sm:w-4 bg-[#DB0D75] group-hover:bg-[#DB0D75]/80 transition-all rounded-t-sharp"
                        />
                      </div>
                      <span className="font-mono text-[10px] text-[#134371]">{pt.label}</span>
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap gap-4 text-[10px] font-mono uppercase">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 bg-[#134371] inline-block" /> Gross Product Sales
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 bg-[#DB0D75] inline-block" /> Net Revenue
                </span>
              </div>
            </>
          )}
        </section>

        {/* Chart 6: Revenue vs Expenses vs Profit */}
        <section
          aria-label="Revenue vs expenses vs profit chart"
          className="lg:col-span-5 bg-white border border-[var(--border-subtle)] rounded-arch p-5 card-elevation space-y-4"
        >
          <div>
            <span className="eyebrow-label text-[#DB0D75] font-semibold">MARGIN REALITY</span>
            <h3 className="text-base font-bold text-[#134371] uppercase mt-0.5">
              Revenue vs Expenses vs Profit
            </h3>
          </div>

          {!canSeeProfitAndExpenses || sectionStatus?.profit?.status === 'restricted' ? (
            <div className="h-44 flex items-center justify-center border border-dashed border-[var(--border-strong)] rounded-arch p-4 text-center text-xs text-[var(--ink-secondary)]">
              Expenses &amp; estimated profit comparison restricted to Owner role (`analytics:financial_details`).
            </div>
          ) : profitFailed || trendsFailed ? (
            <div className="h-44 flex flex-col items-center justify-center border border-dashed border-[#DB0D75]/50 bg-[#DB0D75]/5 rounded-arch p-4 text-center space-y-1">
              <strong className="font-mono text-xs text-[#DB0D75] uppercase">
                MARGIN CHART UNAVAILABLE
              </strong>
              <p className="text-xs text-[var(--ink-secondary)]">
                {(profitFailed ? sectionStatus?.profit?.message : trendsStatus?.message) ||
                  'Profit or sales-trends endpoint returned an error.'}
              </p>
            </div>
          ) : !profitCalculable || activeSeries.length === 0 ? (
            <div className="h-44 flex flex-col items-center justify-center border border-dashed border-[#DB0D75]/50 bg-[#DB0D75]/5 rounded-arch p-4 text-center space-y-1">
              <strong className="font-mono text-xs text-[#DB0D75] uppercase">
                INSUFFICIENT DATA TO CALCULATE
              </strong>
              <p className="text-xs text-[var(--ink-secondary)]">
                Complete COGS or operating expense rows are required before charting Profit vs Expenses.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {activeSeries.slice(0, 5).map((pt) => {
                const maxVal = Math.max(1, pt.netRevenueInr, pt.expensesInr ?? 0, pt.profitInr ?? 0);
                return (
                  <div key={pt.label} className="space-y-1 text-[11px]">
                    <div className="flex justify-between font-mono">
                      <span className="font-semibold text-[#134371]">{pt.label}</span>
                      <span>
                        Rev {formatInr(pt.netRevenueInr)} · Exp {formatInr(pt.expensesInr ?? 0)} · Profit{' '}
                        <strong className="text-[#DB0D75]">{formatInr(pt.profitInr ?? 0)}</strong>
                      </span>
                    </div>
                    <div className="space-y-1">
                      <div className="h-1.5 bg-[#D8E2EB]/45 rounded-sharp overflow-hidden">
                        <div
                          className="h-full bg-[#134371]"
                          style={{ width: `${Math.round((pt.netRevenueInr / maxVal) * 100)}%` }}
                        />
                      </div>
                      <div className="h-1.5 bg-[#D8E2EB]/45 rounded-sharp overflow-hidden">
                        <div
                          className="h-full bg-[#134371]/45"
                          style={{ width: `${Math.round(((pt.expensesInr ?? 0) / maxVal) * 100)}%` }}
                        />
                      </div>
                      <div className="h-1.5 bg-[#D8E2EB]/45 rounded-sharp overflow-hidden">
                        <div
                          className="h-full bg-[#DB0D75]"
                          style={{ width: `${Math.round(((pt.profitInr ?? 0) / maxVal) * 100)}%` }}
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Row 2: GST Collection Trends + Discounts vs Refunds + Delivery vs Packaging Collections */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Chart 5: GST Collection Trends */}
        <section className="bg-white border border-[var(--border-subtle)] rounded-arch p-5 card-elevation space-y-3">
          <div>
            <span className="eyebrow-label text-[#DB0D75] font-semibold">TAX LIABILITY TREND</span>
            <h3 className="text-sm font-bold text-[#134371] uppercase mt-0.5">
              GST Collection (CGST / SGST / IGST)
            </h3>
          </div>

          {gstFailed ? (
            <div className="h-40 flex flex-col items-center justify-center border border-dashed border-[#DB0D75]/50 bg-[#DB0D75]/5 rounded-arch p-4 text-center">
              <strong className="font-mono text-xs text-[#DB0D75]">
                {sectionStatus?.gst?.status === 'restricted'
                  ? 'GST TREND RESTRICTED (403)'
                  : 'GST TREND UNAVAILABLE'}
              </strong>
              <p className="text-[11px] text-[var(--ink-muted)] mt-1">
                {sectionStatus?.gst?.message || 'Unable to load GST trend breakdown.'}
              </p>
            </div>
          ) : !gstAvailable ? (
            <div className="h-40 flex flex-col items-center justify-center border border-dashed border-[#DB0D75]/50 rounded-arch p-4 text-center">
              <strong className="font-mono text-xs text-[#DB0D75]">GST DATA PENDING BACKEND</strong>
              <p className="text-[11px] text-[var(--ink-muted)] mt-1">
                Server GST breakdown unavailable — zero values are never fabricated.
              </p>
            </div>
          ) : trendsFailed ? (
            <div className="h-40 flex items-center justify-center text-center p-4 text-xs text-[#DB0D75]">
              {trendsStatus?.message || 'Sales trends unavailable for GST period split.'}
            </div>
          ) : activeSeries.length === 0 ? (
            <div className="h-40 flex items-center justify-center text-xs text-[var(--ink-muted)]">
              No GST periods recorded.
            </div>
          ) : (
            <>
              <div className="h-6 px-2.5 bg-[#D8E2EB]/40 rounded-sharp flex items-center justify-between text-[10px] font-mono">
                {hoveredGst ? (
                  <>
                    <strong>{hoveredGst.label}</strong>
                    <span>
                      CGST {formatInr(hoveredGst.cgstInr ?? 0)} · SGST {formatInr(hoveredGst.sgstInr ?? 0)} · IGST{' '}
                      {formatInr(hoveredGst.igstInr ?? 0)}
                    </span>
                  </>
                ) : (
                  <span className="text-[var(--ink-muted)]">Hover bar for CGST/SGST/IGST split</span>
                )}
              </div>
              <div className="flex items-end justify-between gap-2 h-36 pt-2 border-b border-[var(--border-subtle)] pb-2">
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
                      className="flex-1 flex flex-col items-center justify-end h-full gap-1 cursor-pointer focus:outline-none"
                    >
                      <div
                        style={{ height: `${h}%` }}
                        className="w-4 sm:w-5 bg-[#134371] hover:bg-[#DB0D75] transition-colors rounded-t-sharp"
                      />
                      <span className="font-mono text-[9px] text-[#134371]">{pt.label}</span>
                    </button>
                  );
                })}
              </div>
            </>
          )}
        </section>

        {/* Chart 9: Delivery vs Packaging Collections */}
        <section className="bg-white border border-[var(--border-subtle)] rounded-arch p-5 card-elevation space-y-3">
          <div>
            <span className="eyebrow-label text-[#DB0D75] font-semibold">FEE COLLECTIONS</span>
            <h3 className="text-sm font-bold text-[#134371] uppercase mt-0.5">
              Delivery vs Packaging Collected
            </h3>
          </div>
          {trendsFailed ? (
            <div className="h-40 flex items-center justify-center text-center p-4 text-xs text-[#DB0D75]">
              {trendsStatus?.message || 'Collection trend endpoint unavailable.'}
            </div>
          ) : activeSeries.length === 0 ? (
            <div className="h-40 flex items-center justify-center text-xs text-[var(--ink-muted)]">
              No collection records in range.
            </div>
          ) : (
            <div className="space-y-2.5 pt-1">
              {activeSeries.slice(0, 5).map((pt) => {
                const total = pt.deliveryCollectedInr + pt.packagingCollectedInr;
                const delPct = Math.round((pt.deliveryCollectedInr / maxCollections) * 100);
                const packPct = Math.round((pt.packagingCollectedInr / maxCollections) * 100);
                return (
                  <div key={pt.label} className="space-y-1 text-[11px]">
                    <div className="flex justify-between font-mono">
                      <span>{pt.label}</span>
                      <span>
                        Del {formatInr(pt.deliveryCollectedInr)} / Pack {formatInr(pt.packagingCollectedInr)} ({formatInr(total)})
                      </span>
                    </div>
                    <div className="h-2 bg-[#D8E2EB]/45 rounded-sharp flex overflow-hidden">
                      <div style={{ width: `${delPct}%` }} className="bg-[#134371]" />
                      <div style={{ width: `${packPct}%` }} className="bg-[#DB0D75]" />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Chart 10: Discounts vs Refund Trends */}
        <section className="bg-white border border-[var(--border-subtle)] rounded-arch p-5 card-elevation space-y-3">
          <div>
            <span className="eyebrow-label text-[#DB0D75] font-semibold">LEAKAGE TRACKING</span>
            <h3 className="text-sm font-bold text-[#134371] uppercase mt-0.5">
              Discounts &amp; Refund Trends
            </h3>
          </div>
          {trendsFailed ? (
            <div className="h-40 flex items-center justify-center text-center p-4 text-xs text-[#DB0D75]">
              {trendsStatus?.message || 'Discounts & refunds trend endpoint unavailable.'}
            </div>
          ) : activeSeries.length === 0 ? (
            <div className="h-40 flex items-center justify-center text-xs text-[var(--ink-muted)]">
              No discount or refund records.
            </div>
          ) : (
            <>
              <div className="h-6 px-2.5 bg-[#D8E2EB]/40 rounded-sharp flex items-center justify-between text-[10px] font-mono">
                {hoveredDisc ? (
                  <>
                    <strong>{hoveredDisc.label}</strong>
                    <span>
                      Disc {formatInr(hoveredDisc.discountsInr)} · Refunds {formatInr(hoveredDisc.refundsInr)}
                    </span>
                  </>
                ) : (
                  <span className="text-[var(--ink-muted)]">Hover bar for Discount vs Refund amounts</span>
                )}
              </div>
              <div className="flex items-end justify-between gap-2 h-36 pt-2 border-b border-[var(--border-subtle)] pb-2">
                {activeSeries.map((pt, idx) => {
                  const discH = Math.max(6, Math.round((pt.discountsInr / maxDiscRefund) * 100));
                  const refH = pt.refundsInr > 0 ? Math.max(6, Math.round((pt.refundsInr / maxDiscRefund) * 100)) : 2;
                  return (
                    <button
                      key={pt.label}
                      type="button"
                      onMouseEnter={() => setHoveredDiscIdx(idx)}
                      onFocus={() => setHoveredDiscIdx(idx)}
                      onMouseLeave={() => setHoveredDiscIdx(null)}
                      onBlur={() => setHoveredDiscIdx(null)}
                      aria-label={`${pt.label}: Discounts ${formatInr(pt.discountsInr)}, Refunds ${formatInr(pt.refundsInr)}`}
                      className="flex-1 flex flex-col items-center justify-end h-full gap-1 cursor-pointer focus:outline-none"
                    >
                      <div className="w-full flex items-end justify-center gap-0.5 h-28">
                        <div style={{ height: `${discH}%` }} className="w-2.5 bg-[#134371]" />
                        <div style={{ height: `${refH}%` }} className="w-2.5 bg-[#DB0D75]" />
                      </div>
                      <span className="font-mono text-[9px] text-[#134371]">{pt.label}</span>
                    </button>
                  );
                })}
              </div>
            </>
          )}
        </section>
      </div>

      {/* Row 3: Product-Wise Sales + Category-Wise Sales + Payment Method Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <section className="bg-white border border-[var(--border-subtle)] rounded-arch p-5 card-elevation space-y-3">
          <span className="eyebrow-label text-[#DB0D75] font-semibold">SKU MIX</span>
          <h3 className="text-sm font-bold text-[#134371] uppercase">Product-Wise Net Sales</h3>
          {productsFailed ? (
            <p className="text-xs text-[#DB0D75] py-6">
              {productsStatus?.status === 'restricted'
                ? 'Product breakdown restricted for your role.'
                : productsStatus?.message || 'Product performance data unavailable.'}
            </p>
          ) : topProducts.length === 0 ? (
            <p className="text-xs text-[var(--ink-muted)] py-6">No product sales in period.</p>
          ) : (
            <div className="space-y-2.5 text-xs">
              {topProducts.map((p) => (
                <div key={p.productId} className="space-y-1">
                  <div className="flex justify-between gap-2">
                    <span className="truncate font-medium text-[#134371]">{p.name}</span>
                    <span className="font-mono font-bold shrink-0">{formatInr(p.netSalesInr)}</span>
                  </div>
                  <div className="h-1.5 bg-[#D8E2EB]/45 rounded-sharp overflow-hidden">
                    <div
                      className="h-full bg-[#134371]"
                      style={{ width: `${Math.round((p.netSalesInr / maxProductRev) * 100)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="bg-white border border-[var(--border-subtle)] rounded-arch p-5 card-elevation space-y-3">
          <span className="eyebrow-label text-[#DB0D75] font-semibold">CATEGORY SHARE</span>
          <h3 className="text-sm font-bold text-[#134371] uppercase">Category-Wise Sales</h3>
          {productsFailed ? (
            <p className="text-xs text-[#DB0D75] py-6">
              {productsStatus?.status === 'restricted'
                ? 'Category sales breakdown restricted for your role.'
                : productsStatus?.message || 'Category sales data unavailable.'}
            </p>
          ) : categories.length === 0 ? (
            <p className="text-xs text-[var(--ink-muted)] py-6">No category sales in period.</p>
          ) : (
            <div className="space-y-2.5 text-xs">
              {categories.map(([cat, rev]) => (
                <div key={cat} className="space-y-1">
                  <div className="flex justify-between">
                    <span className="font-mono uppercase text-[#134371]">{cat}</span>
                    <span className="font-mono font-bold">{formatInr(rev)}</span>
                  </div>
                  <div className="h-1.5 bg-[#D8E2EB]/45 rounded-sharp overflow-hidden">
                    <div
                      className="h-full bg-[#DB0D75]"
                      style={{ width: `${Math.round((rev / maxCatRev) * 100)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="bg-white border border-[var(--border-subtle)] rounded-arch p-5 card-elevation space-y-3">
          <span className="eyebrow-label text-[#DB0D75] font-semibold">SETTLEMENT CHANNELS</span>
          <h3 className="text-sm font-bold text-[#134371] uppercase">Payment Method Breakdown</h3>
          {paymentMethods.length === 0 ? (
            <p className="text-xs text-[var(--ink-muted)] py-6">
              Payment settlement mix awaits Cashfree backend logs.
            </p>
          ) : (
            <div className="space-y-2.5 text-xs">
              {paymentMethods.map((pm) => (
                <div key={pm.method} className="space-y-1">
                  <div className="flex justify-between">
                    <span className="font-medium text-[#134371]">{pm.method}</span>
                    <span className="font-mono text-[11px]">
                      {formatInr(pm.amountInr)} ({pm.sharePercent}%)
                    </span>
                  </div>
                  <div className="h-1.5 bg-[#D8E2EB]/45 rounded-sharp overflow-hidden">
                    <div className="h-full bg-[#134371]" style={{ width: `${pm.sharePercent}%` }} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
