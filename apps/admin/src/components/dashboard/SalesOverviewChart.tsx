import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight, TrendingUp } from 'lucide-react';
import { EmptyState, SectionCard, SkeletonBlock } from '@/components/common/AdminPrimitives';
import type { FinanceTrendGranularity, SalesTrendPoint } from '@/types/sellingGst';
import { formatInr } from '@/utils/format';

export interface SalesOverviewChartProps {
  trendsByGranularity: Record<FinanceTrendGranularity, SalesTrendPoint[]>;
  loading?: boolean;
  errorMessage?: string | null;
  onRetry?: () => void;
  showFinanceLink?: boolean;
}

const PERIOD_TABS: Array<{ key: FinanceTrendGranularity; label: string }> = [
  { key: 'daily', label: 'Daily' },
  { key: 'weekly', label: 'Weekly' },
  { key: 'monthly', label: 'Monthly' },
  { key: 'yearly', label: 'Yearly' },
];

function formatCompactInr(val: number): string {
  if (val >= 100000) return `₹${(val / 100000).toFixed(1)}L`;
  if (val >= 1000) return `₹${Math.round(val / 1000)}K`;
  return `₹${Math.round(val)}`;
}

export function SalesOverviewChart({
  trendsByGranularity,
  loading = false,
  errorMessage = null,
  onRetry,
  showFinanceLink = true,
}: SalesOverviewChartProps) {
  const availableGranularities = useMemo(
    () => PERIOD_TABS.map((t) => ({ ...t, count: trendsByGranularity[t.key]?.length ?? 0 })),
    [trendsByGranularity]
  );

  const [granularity, setGranularity] = useState<FinanceTrendGranularity>('daily');
  const [activeIdx, setActiveIdx] = useState<number | null>(null);

  const series = trendsByGranularity[granularity] ?? [];

  // Responsive SVG coordinate system (640 x 240)
  const W = 640;
  const H = 230;
  const PAD_L = 56;
  const PAD_R = 20;
  const PAD_T = 20;
  const PAD_B = 34;
  const plotW = W - PAD_L - PAD_R;
  const plotH = H - PAD_T - PAD_B;

  const maxVal = useMemo(() => {
    const rawMax = Math.max(0, ...series.map((p) => p.netRevenueInr));
    if (rawMax <= 0) return 100000;
    const step = rawMax > 500000 ? 100000 : rawMax > 100000 ? 50000 : 10000;
    return Math.ceil((rawMax * 1.15) / step) * step;
  }, [series]);

  const points = useMemo(() => {
    if (series.length === 0) return [];
    return series.map((item, idx) => {
      const x =
        series.length === 1
          ? PAD_L + plotW / 2
          : PAD_L + (idx / (series.length - 1)) * plotW;
      const y = PAD_T + plotH - (Math.max(0, item.netRevenueInr) / maxVal) * plotH;
      return { x, y, item, idx };
    });
  }, [series, maxVal, plotW, plotH]);

  const linePath = useMemo(() => {
    if (points.length === 0) return '';
    if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;
    // Smooth monotone-style quadratic curve through midpoints
    let d = `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
    for (let i = 0; i < points.length - 1; i++) {
      const curr = points[i];
      const next = points[i + 1];
      const mx = ((curr.x + next.x) / 2).toFixed(1);
      const my = ((curr.y + next.y) / 2).toFixed(1);
      d += ` Q ${curr.x.toFixed(1)} ${curr.y.toFixed(1)} ${mx} ${my}`;
    }
    const last = points[points.length - 1];
    d += ` T ${last.x.toFixed(1)} ${last.y.toFixed(1)}`;
    return d;
  }, [points]);

  const areaPath = useMemo(() => {
    if (points.length < 2) return '';
    const baseY = PAD_T + plotH;
    const first = points[0];
    const last = points[points.length - 1];
    return `${linePath} L ${last.x.toFixed(1)} ${baseY} L ${first.x.toFixed(1)} ${baseY} Z`;
  }, [linePath, points, plotH]);

  const activePoint = activeIdx !== null ? points[activeIdx] ?? null : null;
  const latestPoint = points.length > 0 ? points[points.length - 1] : null;
  const summaryTotal = series.reduce((sum, pt) => sum + pt.netRevenueInr, 0);
  const summaryGross = series.reduce((sum, pt) => sum + pt.grossSalesInr, 0);

  return (
    <SectionCard
      eyebrow="REVENUE VELOCITY"
      title="Sales Overview"
      className="h-full flex flex-col justify-between"
      action={
        <div className="flex flex-wrap items-center gap-2">
          <div
            role="tablist"
            aria-label="Sales overview period"
            className="inline-flex bg-[#F5F7FA] border border-[#E2E8F0] rounded-[8px] p-0.5"
          >
            {availableGranularities.map((t) => (
              <button
                key={t.key}
                type="button"
                role="tab"
                aria-selected={granularity === t.key}
                onClick={() => {
                  setGranularity(t.key);
                  setActiveIdx(null);
                }}
                className={`px-2.5 py-1 text-[11px] font-medium rounded-[6px] transition-colors cursor-pointer ${
                  granularity === t.key
                    ? 'bg-white text-[#111827] shadow-xs font-semibold'
                    : 'text-[#64748B] hover:text-[#111827]'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
          {showFinanceLink && (
            <Link
              to="/selling-gst"
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#0A84FF] hover:text-[#0066CC]"
            >
              Selling &amp; GST <ArrowUpRight className="w-3.5 h-3.5" />
            </Link>
          )}
        </div>
      }
    >
      {loading ? (
        <div className="space-y-4 py-2" role="status" aria-label="Loading sales overview">
          <div className="flex items-center gap-6">
            <SkeletonBlock className="h-6 w-32 rounded-md" />
            <SkeletonBlock className="h-4 w-28 rounded-md" />
          </div>
          <SkeletonBlock className="h-52 w-full rounded-[10px]" />
        </div>
      ) : errorMessage ? (
        <EmptyState
          title="Sales Overview Unavailable"
          message={errorMessage}
          action={
            onRetry ? (
              <button
                type="button"
                onClick={onRetry}
                className="px-4 py-2 bg-[#0A84FF] hover:bg-[#0066CC] text-white text-xs font-semibold rounded-[8px] cursor-pointer"
              >
                Retry Telemetry
              </button>
            ) : undefined
          }
        />
      ) : series.length === 0 ? (
        <EmptyState
          title={`No ${granularity} sales trend data`}
          message="Connect live `/api/v1/admin/finance/sales-trends` or `/api/v1/admin/dashboard/summary` telemetry to inspect interactive revenue curves."
        />
      ) : (
        <div className="space-y-3">
          {/* Interactive Summary & Tooltip Strip */}
          <div className="flex flex-wrap items-center justify-between gap-2 bg-[#F8FAFC] border border-[#E2E8F0] rounded-[10px] px-3.5 py-2.5 text-xs">
            <div className="flex flex-wrap items-center gap-3">
              <span className="inline-flex items-center gap-1.5 font-semibold text-[#111827]">
                <TrendingUp className="w-4 h-4 text-[#0A84FF]" />
                {activePoint ? activePoint.item.label : `${granularity.toUpperCase()} Net Revenue:`}
              </span>
              <span className="font-editorial text-sm font-bold text-[#0A84FF] tabular-nums">
                {activePoint
                  ? formatInr(activePoint.item.netRevenueInr)
                  : formatInr(summaryTotal)}
              </span>
              <span className="text-[#64748B] font-mono text-[11px] tabular-nums">
                {activePoint
                  ? `Gross ${formatInr(activePoint.item.grossSalesInr)} · Discounts -${formatInr(activePoint.item.discountsInr)}`
                  : `Gross ${formatInr(summaryGross)} across ${series.length} intervals`}
              </span>
            </div>
            {latestPoint && !activePoint && (
              <span className="text-[11px] text-[#64748B]">
                Hover or Tab points for breakdown
              </span>
            )}
          </div>

          {/* Responsive SVG Area Chart */}
          <div className="relative w-full">
            <svg
              viewBox={`0 0 ${W} ${H}`}
              role="img"
              aria-label={`${granularity} net revenue area chart`}
              className="w-full h-auto overflow-visible select-none"
            >
              <defs>
                <linearGradient id="videyaSalesAreaGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#0A84FF" stopOpacity="0.24" />
                  <stop offset="100%" stopColor="#0A84FF" stopOpacity="0.01" />
                </linearGradient>
              </defs>

              {/* Y-Axis Gridlines & INR Ticks */}
              {[0, 0.25, 0.5, 0.75, 1].map((ratio) => {
                const y = PAD_T + plotH * (1 - ratio);
                const val = maxVal * ratio;
                return (
                  <g key={ratio}>
                    <line
                      x1={PAD_L}
                      y1={y}
                      x2={W - PAD_R}
                      y2={y}
                      stroke="#E2E8F0"
                      strokeDasharray={ratio === 0 ? undefined : '4 4'}
                      strokeWidth="1"
                    />
                    <text
                      x={PAD_L - 8}
                      y={y + 4}
                      textAnchor="end"
                      className="fill-[#64748B] text-[10px] font-mono tabular-nums"
                    >
                      {formatCompactInr(val)}
                    </text>
                  </g>
                );
              })}

              {/* Area Fill */}
              {areaPath && <path d={areaPath} fill="url(#videyaSalesAreaGrad)" />}

              {/* Active Vertical Guide Line */}
              {activePoint && (
                <line
                  x1={activePoint.x}
                  y1={PAD_T}
                  x2={activePoint.x}
                  y2={PAD_T + plotH}
                  stroke="#0A84FF"
                  strokeOpacity="0.35"
                  strokeDasharray="3 3"
                  strokeWidth="1.5"
                />
              )}

              {/* Smooth Electric Blue Line */}
              {linePath && (
                <path
                  d={linePath}
                  fill="none"
                  stroke="#0A84FF"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="admin-line-reveal"
                />
              )}

              {/* Interactive Accessible Data Points */}
              {points.map((pt) => {
                const isSelected = activeIdx === pt.idx;
                return (
                  <g key={pt.item.label}>
                    <text
                      x={pt.x}
                      y={H - 8}
                      textAnchor="middle"
                      className={`text-[10px] font-mono ${
                        isSelected ? 'fill-[#0A84FF] font-bold' : 'fill-[#64748B]'
                      }`}
                    >
                      {pt.item.label}
                    </text>
                    <circle
                      cx={pt.x}
                      cy={pt.y}
                      r={isSelected ? 6 : 4}
                      fill={isSelected ? '#0A84FF' : '#FFFFFF'}
                      stroke="#0A84FF"
                      strokeWidth={isSelected ? 3 : 2}
                    />
                    <circle
                      cx={pt.x}
                      cy={pt.y}
                      r={18}
                      fill="transparent"
                      tabIndex={0}
                      role="button"
                      aria-label={`${pt.item.label}: Net ${formatInr(pt.item.netRevenueInr)}, Gross ${formatInr(pt.item.grossSalesInr)}`}
                      className="cursor-pointer focus:outline-none"
                      onMouseEnter={() => setActiveIdx(pt.idx)}
                      onFocus={() => setActiveIdx(pt.idx)}
                      onMouseLeave={() => setActiveIdx(null)}
                      onBlur={() => setActiveIdx(null)}
                    />
                  </g>
                );
              })}
            </svg>

            {/* Accessible Floating Tooltip Card */}
            {activePoint && (
              <div
                role="status"
                aria-live="polite"
                className="pointer-events-none hidden sm:block absolute top-2 right-3 bg-[#101820] text-white rounded-[10px] px-3 py-2 text-xs shadow-lg border border-white/10"
              >
                <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#94A3B8]">
                  {activePoint.item.label}
                </p>
                <p className="font-editorial text-sm font-bold tabular-nums mt-0.5">
                  {formatInr(activePoint.item.netRevenueInr)}
                </p>
                <p className="font-mono text-[10px] text-[#CBD5E1] tabular-nums">
                  Gross {formatInr(activePoint.item.grossSalesInr)} · Discounts -
                  {formatInr(activePoint.item.discountsInr)}
                </p>
              </div>
            )}
          </div>
        </div>
      )}
    </SectionCard>
  );
}
