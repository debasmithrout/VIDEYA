import { useState } from 'react';
import { TrendingUp } from 'lucide-react';
import { SectionCard, SkeletonBlock, StatusBadge } from '@/components/common/AdminPrimitives';
import type {
  FinanceSectionAvailability,
  FinanceTrendGranularity,
  SalesTrendPoint,
} from '@/types/sellingGst';
import { formatInr } from '@/utils/format';

export type RevenueChartMetric = 'revenue_vs_sales' | 'gst' | 'profit';

const GRANULARITY_LABELS: Array<{ key: FinanceTrendGranularity; label: string }> = [
  { key: 'daily', label: 'Daily' },
  { key: 'weekly', label: 'Weekly' },
  { key: 'monthly', label: 'Monthly' },
  { key: 'yearly', label: 'Yearly' },
];

export function RevenuePerformanceChart({
  trends,
  loading,
  gstAvailable,
  canSeeProfit,
  profitCalculable,
  sectionStatus,
  periodLabel,
}: {
  trends: Record<FinanceTrendGranularity, SalesTrendPoint[]>;
  loading: boolean;
  gstAvailable: boolean;
  canSeeProfit: boolean;
  profitCalculable: boolean;
  sectionStatus?: FinanceSectionAvailability;
  periodLabel: string;
}) {
  const [granularity, setGranularity] = useState<FinanceTrendGranularity>('daily');
  const [metric, setMetric] = useState<RevenueChartMetric>('revenue_vs_sales');
  const [activeIdx, setActiveIdx] = useState<number | null>(null);

  const series = trends[granularity] ?? [];
  const trendsFailed = Boolean(sectionStatus?.trends && sectionStatus.trends.status !== 'ok');

  const safeMetric: RevenueChartMetric =
    metric === 'profit' && (!canSeeProfit || !profitCalculable)
      ? 'revenue_vs_sales'
      : metric === 'gst' && !gstAvailable
        ? 'revenue_vs_sales'
        : metric;

  const getPrimaryVal = (pt: SalesTrendPoint) => {
    if (safeMetric === 'gst') {
      return (pt.cgstInr ?? 0) + (pt.sgstInr ?? 0) + (pt.igstInr ?? 0);
    }
    if (safeMetric === 'profit') {
      return pt.profitInr ?? 0;
    }
    return pt.netRevenueInr;
  };

  const getSecondaryVal = (pt: SalesTrendPoint) => {
    if (safeMetric === 'gst') return null;
    if (safeMetric === 'profit') return pt.expensesInr ?? 0;
    return pt.grossSalesInr;
  };

  const maxVal = Math.max(
    1,
    ...series.map((pt) => Math.max(getPrimaryVal(pt), getSecondaryVal(pt) ?? 0))
  );

  const yTicks = [1, 0.75, 0.5, 0.25, 0].map((ratio) => Math.round(maxVal * ratio));
  const hovered = activeIdx !== null ? series[activeIdx] ?? null : null;

  // Compute SVG polyline coordinates for clean area + trend rendering
  const svgWidth = 640;
  const svgHeight = 200;
  const padX = 28;
  const padTop = 16;
  const padBottom = 22;
  const plotW = svgWidth - padX * 2;
  const plotH = svgHeight - padTop - padBottom;

  const coords = series.map((pt, idx) => {
    const x =
      series.length <= 1
        ? padX + plotW / 2
        : padX + (idx / (series.length - 1)) * plotW;
    const primaryY = padTop + plotH - (getPrimaryVal(pt) / maxVal) * plotH;
    const secVal = getSecondaryVal(pt);
    const secondaryY =
      secVal !== null ? padTop + plotH - (secVal / maxVal) * plotH : null;
    return { x, primaryY, secondaryY, pt };
  });

  const linePoints = coords.map((c) => `${c.x.toFixed(1)},${c.primaryY.toFixed(1)}`).join(' ');
  const secondaryLinePoints = coords
    .filter((c) => c.secondaryY !== null)
    .map((c) => `${c.x.toFixed(1)},${c.secondaryY!.toFixed(1)}`)
    .join(' ');
  const areaPoints =
    coords.length > 0
      ? `${coords[0].x.toFixed(1)},${padTop + plotH} ${linePoints} ${coords[coords.length - 1].x.toFixed(1)},${padTop + plotH}`
      : '';

  const totalPrimary = series.reduce((sum, pt) => sum + getPrimaryVal(pt), 0);

  return (
    <SectionCard
      eyebrow={`PERFORMANCE SERIES · ${periodLabel}`}
      title="Revenue & Sales Performance"
      action={
        <div className="flex flex-wrap items-center gap-2 max-w-full">
          <div
            role="group"
            aria-label="Chart metric view"
            className="flex flex-wrap rounded-[8px] border border-[#E2E8F0] bg-[#F8FAFC] p-0.5 max-w-full"
          >
            <button
              type="button"
              aria-pressed={safeMetric === 'revenue_vs_sales'}
              onClick={() => {
                setMetric('revenue_vs_sales');
                setActiveIdx(null);
              }}
              className={`px-2.5 py-1 rounded-[6px] text-[11px] font-medium cursor-pointer ${
                safeMetric === 'revenue_vs_sales'
                  ? 'bg-white text-[#0A84FF] shadow-sm'
                  : 'text-[#64748B] hover:text-[#111827]'
              }`}
            >
              Revenue &amp; Sales
            </button>
            <button
              type="button"
              disabled={!gstAvailable}
              title={!gstAvailable ? 'GST summary pending backend data' : undefined}
              aria-pressed={safeMetric === 'gst'}
              onClick={() => {
                setMetric('gst');
                setActiveIdx(null);
              }}
              className={`px-2.5 py-1 rounded-[6px] text-[11px] font-medium disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer ${
                safeMetric === 'gst'
                  ? 'bg-white text-[#0A84FF] shadow-sm'
                  : 'text-[#64748B] hover:text-[#111827]'
              }`}
            >
              GST Collected
            </button>
            {canSeeProfit && (
              <button
                type="button"
                disabled={!profitCalculable}
                title={
                  !profitCalculable
                    ? 'Insufficient COGS / expense records to chart profit'
                    : undefined
                }
                aria-pressed={safeMetric === 'profit'}
                onClick={() => {
                  setMetric('profit');
                  setActiveIdx(null);
                }}
                className={`px-2.5 py-1 rounded-[6px] text-[11px] font-medium disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer ${
                  safeMetric === 'profit'
                    ? 'bg-white text-[#0A84FF] shadow-sm'
                    : 'text-[#64748B] hover:text-[#111827]'
                }`}
              >
                Est. Profit
              </button>
            )}
          </div>

          <div
            role="tablist"
            aria-label="Chart granularity"
            className="flex flex-wrap rounded-[8px] border border-[#E2E8F0] bg-[#F8FAFC] p-0.5 max-w-full"
          >
            {GRANULARITY_LABELS.map((tab) => (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={granularity === tab.key}
                onClick={() => {
                  setGranularity(tab.key);
                  setActiveIdx(null);
                }}
                className={`px-2.5 py-1 rounded-[6px] font-mono text-[10px] font-semibold uppercase cursor-pointer ${
                  granularity === tab.key
                    ? 'bg-[#101820] text-white'
                    : 'text-[#64748B] hover:text-[#111827]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>
      }
    >
      {loading ? (
        <div className="space-y-3 py-4" role="status" aria-label="Loading performance chart">
          <SkeletonBlock className="h-6 w-64 rounded-md" />
          <SkeletonBlock className="h-48 w-full rounded-[10px]" />
        </div>
      ) : trendsFailed ? (
        <div className="h-52 flex flex-col items-center justify-center border border-dashed border-[#DC2626]/40 bg-[#DC2626]/5 rounded-[10px] p-4 text-center space-y-1">
          <StatusBadge
            label={
              sectionStatus?.trends?.status === 'restricted'
                ? 'Trends Restricted'
                : 'Trends Unavailable'
            }
            tone="error"
          />
          <p className="text-xs text-[#64748B] max-w-md mt-1">
            {sectionStatus?.trends?.message ||
              'Trend series endpoint returned an error for the active range.'}
          </p>
        </div>
      ) : series.length === 0 ? (
        <div className="h-52 flex flex-col items-center justify-center border border-dashed border-[#CBD5E1] bg-[#F8FAFC] rounded-[10px] p-4 text-center space-y-1">
          <TrendingUp className="w-5 h-5 text-[#0A84FF]" />
          <p className="text-xs font-semibold text-[#111827]">
            No reporting intervals recorded in selected window
          </p>
          <p className="text-[11px] text-[#64748B]">
            Missing historical points are never fabricated client-side.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {/* Interactive Accessible Tooltip Strip */}
          <div
            aria-live="polite"
            className="min-h-8 px-3 py-1.5 rounded-[8px] bg-[#F8FAFC] border border-[#E2E8F0] flex flex-wrap items-center justify-between gap-2 text-xs"
          >
            {hovered ? (
              <>
                <span className="font-mono font-bold text-[#111827]">{hovered.label}</span>
                <div className="flex flex-wrap items-center gap-3 font-mono text-[11px] tabular-nums">
                  {safeMetric === 'revenue_vs_sales' && (
                    <>
                      <span>
                        Net Revenue:{' '}
                        <strong className="text-[#0A84FF]">{formatInr(hovered.netRevenueInr)}</strong>
                      </span>
                      <span>
                        Gross Sales:{' '}
                        <strong className="text-[#111827]">{formatInr(hovered.grossSalesInr)}</strong>
                      </span>
                      <span className="text-[#64748B]">
                        Discounts: -{formatInr(hovered.discountsInr)} · Refunds: -
                        {formatInr(hovered.refundsInr)}
                      </span>
                    </>
                  )}
                  {safeMetric === 'gst' && (
                    <>
                      <span>
                        Total GST:{' '}
                        <strong className="text-[#0A84FF]">
                          {formatInr(
                            (hovered.cgstInr ?? 0) + (hovered.sgstInr ?? 0) + (hovered.igstInr ?? 0)
                          )}
                        </strong>
                      </span>
                      <span className="text-[#64748B]">
                        CGST {formatInr(hovered.cgstInr ?? 0)} · SGST{' '}
                        {formatInr(hovered.sgstInr ?? 0)} · IGST {formatInr(hovered.igstInr ?? 0)}
                      </span>
                    </>
                  )}
                  {safeMetric === 'profit' && (
                    <>
                      <span>
                        Est. Profit:{' '}
                        <strong className="text-[#16A34A]">
                          {formatInr(hovered.profitInr ?? 0)}
                        </strong>
                      </span>
                      <span className="text-[#64748B]">
                        Expenses: {formatInr(hovered.expensesInr ?? 0)} · Net Rev:{' '}
                        {formatInr(hovered.netRevenueInr)}
                      </span>
                    </>
                  )}
                </div>
              </>
            ) : (
              <>
                <span className="text-[11px] text-[#64748B]">
                  Hover or Tab-focus data points below to inspect interval totals ({granularity}{' '}
                  aggregation)
                </span>
                <span className="font-mono text-[11px] font-semibold text-[#111827] tabular-nums">
                  Series Sum: {formatInr(totalPrimary)}
                </span>
              </>
            )}
          </div>

          {/* Responsive Y-axis + SVG Line/Area Plot */}
          <div className="grid grid-cols-12 gap-2 items-stretch">
            <div className="col-span-2 sm:col-span-1 flex flex-col justify-between py-2 text-right font-mono text-[10px] text-[#64748B] tabular-nums select-none">
              {yTicks.map((tick, idx) => (
                <span key={idx}>{formatInr(tick)}</span>
              ))}
            </div>

            <div className="col-span-10 sm:col-span-11">
              <svg
                viewBox={`0 0 ${svgWidth} ${svgHeight}`}
                className="w-full h-48 sm:h-52 overflow-visible"
                role="img"
                aria-label={`${granularity} ${safeMetric.replace(/_/g, ' ')} performance chart summing ${formatInr(totalPrimary)}`}
              >
                <defs>
                  <linearGradient id="phase93RevFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#0A84FF" stopOpacity="0.22" />
                    <stop offset="100%" stopColor="#0A84FF" stopOpacity="0.01" />
                  </linearGradient>
                </defs>

                {[0, 0.25, 0.5, 0.75, 1].map((r) => {
                  const y = padTop + r * plotH;
                  return (
                    <line
                      key={r}
                      x1={padX}
                      x2={svgWidth - padX}
                      y1={y}
                      y2={y}
                      stroke="#E2E8F0"
                      strokeDasharray={r === 1 ? undefined : '4 4'}
                      strokeWidth="1"
                    />
                  );
                })}

                {areaPoints && <polygon points={areaPoints} fill="url(#phase93RevFill)" />}

                {secondaryLinePoints && (
                  <polyline
                    fill="none"
                    stroke="#64748B"
                    strokeWidth="2"
                    strokeDasharray="5 4"
                    points={secondaryLinePoints}
                  />
                )}

                {linePoints && (
                  <polyline
                    fill="none"
                    stroke="#0A84FF"
                    strokeWidth="2.5"
                    strokeLinejoin="round"
                    strokeLinecap="round"
                    points={linePoints}
                  />
                )}

                {coords.map(({ x, primaryY, pt }, idx) => {
                  const isActive = activeIdx === idx;
                  return (
                    <g key={pt.label}>
                      <circle
                        cx={x}
                        cy={primaryY}
                        r={isActive ? 5.5 : 3.8}
                        fill={isActive ? '#101820' : '#0A84FF'}
                        stroke="#FFFFFF"
                        strokeWidth="2"
                      />
                      <text
                        x={x}
                        y={svgHeight - 4}
                        textAnchor="middle"
                        fill="#64748B"
                        fontSize="10"
                        fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                      >
                        {pt.label}
                      </text>
                    </g>
                  );
                })}
              </svg>

              {/* Keyboard-Accessible Interval Buttons */}
              <div className="flex flex-wrap items-center gap-1.5 pt-2">
                {series.map((pt, idx) => (
                  <button
                    key={pt.label}
                    type="button"
                    onMouseEnter={() => setActiveIdx(idx)}
                    onFocus={() => setActiveIdx(idx)}
                    onMouseLeave={() => setActiveIdx(null)}
                    onClick={() => setActiveIdx(idx)}
                    aria-label={`${pt.label}: primary ${formatInr(getPrimaryVal(pt))}`}
                    className={`px-2 py-0.5 rounded-[6px] border font-mono text-[10px] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0A84FF] ${
                      activeIdx === idx
                        ? 'bg-[#0A84FF] text-white border-[#0A84FF]'
                        : 'bg-white text-[#475569] border-[#E2E8F0] hover:border-[#0A84FF]'
                    }`}
                  >
                    {pt.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#F1F5F9] text-[11px] text-[#64748B]">
            <div className="flex flex-wrap items-center gap-4 font-mono text-[10px] uppercase">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-0.5 bg-[#0A84FF] inline-block" />
                {safeMetric === 'gst'
                  ? 'Total GST Collected'
                  : safeMetric === 'profit'
                    ? 'Estimated Profit'
                    : 'Net Revenue'}
              </span>
              {safeMetric !== 'gst' && (
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-3 h-0.5 border-t-2 border-dashed border-[#64748B] inline-block" />
                  {safeMetric === 'profit' ? 'Recorded Expenses' : 'Gross Product Sales'}
                </span>
              )}
            </div>
            <p className="sr-only">
              Accessible summary: {series.map((s) => `${s.label} ${formatInr(getPrimaryVal(s))}`).join(', ')}.
            </p>
          </div>
        </div>
      )}
    </SectionCard>
  );
}
