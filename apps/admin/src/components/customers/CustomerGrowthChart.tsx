import { useMemo, useState } from 'react';
import { Calendar, TrendingUp } from 'lucide-react';
import { EmptyState, SectionCard, SkeletonBlock } from '@/components/common/AdminPrimitives';
import {
  type CustomerGrowthPeriodPreset,
  buildCustomerGrowthSeries,
} from '@/components/customers/customerDisplayHelpers';
import type { AdminCustomer, AdminOrder } from '@/types/admin';

const PERIOD_PRESETS: Array<{ id: CustomerGrowthPeriodPreset; label: string }> = [
  { id: 'all_loaded', label: 'All Loaded' },
  { id: '7d', label: 'Last 7 Days' },
  { id: '30d', label: 'Last 30 Days' },
  { id: 'this_month', label: 'This Month' },
  { id: 'last_month', label: 'Last Month' },
  { id: 'this_year', label: 'This Year' },
  { id: 'custom', label: 'Custom Range' },
];

export function CustomerGrowthChart({
  customers,
  orders,
  loading,
}: {
  customers: AdminCustomer[];
  orders: AdminOrder[];
  loading: boolean;
}) {
  const [preset, setPreset] = useState<CustomerGrowthPeriodPreset>('all_loaded');
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');
  const [activeIdx, setActiveIdx] = useState<number | null>(null);

  const customRangeInvalid =
    preset === 'custom' && Boolean(customStart && customEnd && customEnd < customStart);

  const series = useMemo(
    () => buildCustomerGrowthSeries(customers, orders, preset, customStart, customEnd),
    [customers, orders, preset, customStart, customEnd]
  );

  const maxY = Math.max(
    1,
    ...series.map((p) => Math.max(p.registrations, p.ordersPlaced, p.cumulativeCustomers))
  );

  const svgWidth = 640;
  const svgHeight = 200;
  const padX = 30;
  const padTop = 18;
  const padBottom = 26;
  const plotW = svgWidth - padX * 2;
  const plotH = svgHeight - padTop - padBottom;

  const coords = series.map((pt, idx) => {
    const x =
      series.length <= 1
        ? padX + plotW / 2
        : padX + (idx / (series.length - 1)) * plotW;
    const cumY = padTop + plotH - (pt.cumulativeCustomers / maxY) * plotH;
    const regY = padTop + plotH - (pt.registrations / maxY) * plotH;
    const ordY = padTop + plotH - (pt.ordersPlaced / maxY) * plotH;
    return { x, cumY, regY, ordY, pt };
  });

  const cumLine = coords.map((c) => `${c.x.toFixed(1)},${c.cumY.toFixed(1)}`).join(' ');
  const cumArea =
    coords.length > 0
      ? `${coords[0].x.toFixed(1)},${(padTop + plotH).toFixed(1)} ${cumLine} ${coords[coords.length - 1].x.toFixed(1)},${(padTop + plotH).toFixed(1)}`
      : '';

  const hovered = activeIdx !== null ? series[activeIdx] ?? null : null;

  return (
    <SectionCard
      eyebrow="REGISTRATION & ORDER ACTIVITY"
      title="Customer Growth & Repeat Activity"
      action={
        <div className="flex flex-wrap items-center gap-1.5">
          {PERIOD_PRESETS.map((p) => {
            const active = preset === p.id;
            return (
              <button
                key={p.id}
                type="button"
                aria-pressed={active}
                onClick={() => {
                  setPreset(p.id);
                  setActiveIdx(null);
                }}
                className={`px-2.5 py-1 rounded-[8px] border text-[11px] font-medium transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#0A84FF] border-[#0A84FF] text-white'
                    : 'bg-white border-[#E2E8F0] text-[#475569] hover:border-[#94A3B8] hover:text-[#111827]'
                }`}
              >
                {p.label}
              </button>
            );
          })}
        </div>
      }
    >
      {preset === 'custom' && (
        <div className="flex flex-wrap items-center gap-3 pb-3 mb-3 border-b border-[#E2E8F0] text-xs">
          <Calendar className="w-4 h-4 text-[#64748B]" />
          <label className="inline-flex items-center gap-1.5">
            <span className="text-[#64748B]">From</span>
            <input
              type="date"
              value={customStart}
              onChange={(e) => setCustomStart(e.target.value)}
              className="px-2.5 py-1 border border-[#E2E8F0] rounded-[6px] text-xs font-mono"
            />
          </label>
          <label className="inline-flex items-center gap-1.5">
            <span className="text-[#64748B]">To</span>
            <input
              type="date"
              value={customEnd}
              onChange={(e) => setCustomEnd(e.target.value)}
              className="px-2.5 py-1 border border-[#E2E8F0] rounded-[6px] text-xs font-mono"
            />
          </label>
          {customRangeInvalid && (
            <span role="alert" className="text-[#DC2626] font-medium">
              End date must be on or after start date.
            </span>
          )}
        </div>
      )}

      {loading ? (
        <div className="space-y-3 py-2" role="status" aria-label="Loading customer growth chart">
          <SkeletonBlock className="h-44 w-full rounded-[10px]" />
          <SkeletonBlock className="h-4 w-56 rounded-md" />
        </div>
      ) : series.length === 0 ? (
        <EmptyState
          title="No Historical Growth Points in Scope"
          message={
            customRangeInvalid
              ? 'Select a valid custom date range to plot loaded customer registrations and order activity.'
              : 'No dated customer registrations or loaded order records matched the selected period. Historical cohorts require dedicated backend analytics endpoints.'
          }
        />
      ) : (
        <div className="space-y-3">
          {/* Legend + Active Inspection Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-4">
              <span className="inline-flex items-center gap-1.5 text-[#111827] font-medium">
                <span aria-hidden="true" className="w-2.5 h-2.5 rounded-full bg-[#0A84FF]" />
                Cumulative Loaded Profiles
              </span>
              <span className="inline-flex items-center gap-1.5 text-[#475569]">
                <span aria-hidden="true" className="w-2.5 h-2.5 rounded-[2px] bg-[#16A34A]" />
                New Registrations
              </span>
              <span className="inline-flex items-center gap-1.5 text-[#475569]">
                <span aria-hidden="true" className="w-2.5 h-2.5 rounded-[2px] bg-[#101820]" />
                Loaded Orders Placed
              </span>
            </div>

            <div className="text-[11px] font-mono text-[#475569] tabular-nums">
              {hovered ? (
                <span>
                  <strong className="text-[#111827]">{hovered.label}</strong>: +{hovered.registrations} joined · {hovered.ordersPlaced} orders · {hovered.cumulativeCustomers} cumulative
                </span>
              ) : (
                <span className="inline-flex items-center gap-1">
                  <TrendingUp className="w-3.5 h-3.5 text-[#0A84FF]" />
                  Hover or Tab points to inspect loaded-scope timeline
                </span>
              )}
            </div>
          </div>

          {/* Responsive SVG Chart */}
          <div className="w-full overflow-x-auto">
            <svg
              viewBox={`0 0 ${svgWidth} ${svgHeight}`}
              className="w-full min-w-[320px] h-48 overflow-visible"
              role="img"
              aria-label={`Customer growth and activity chart across ${series.length} dated points`}
            >
              <defs>
                <linearGradient id="custGrowthGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#0A84FF" stopOpacity="0.22" />
                  <stop offset="100%" stopColor="#0A84FF" stopOpacity="0.01" />
                </linearGradient>
              </defs>

              {[0, 0.5, 1].map((r) => {
                const y = padTop + plotH - r * plotH;
                const val = Math.round(maxY * r);
                return (
                  <g key={r}>
                    <line
                      x1={padX}
                      y1={y}
                      x2={svgWidth - padX}
                      y2={y}
                      stroke="#E2E8F0"
                      strokeDasharray="3 3"
                    />
                    <text
                      x={padX - 6}
                      y={y + 3}
                      textAnchor="end"
                      fill="#64748B"
                      fontSize="10"
                      fontFamily="monospace"
                    >
                      {val}
                    </text>
                  </g>
                );
              })}

              {cumArea && <polygon points={cumArea} fill="url(#custGrowthGrad)" />}
              {cumLine && (
                <polyline
                  fill="none"
                  stroke="#0A84FF"
                  strokeWidth="2.5"
                  strokeLinejoin="round"
                  strokeLinecap="round"
                  points={cumLine}
                  className="admin-line-reveal"
                />
              )}

              {coords.map((c, idx) => {
                const barW = 6;
                const baseLine = padTop + plotH;
                const regH = Math.max(c.pt.registrations > 0 ? 4 : 0, baseLine - c.regY);
                const ordH = Math.max(c.pt.ordersPlaced > 0 ? 4 : 0, baseLine - c.ordY);
                const isActive = activeIdx === idx;
                return (
                  <g key={c.pt.dateKey}>
                    {regH > 0 && (
                      <rect
                        x={c.x - barW - 1}
                        y={baseLine - regH}
                        width={barW}
                        height={regH}
                        rx={2}
                        fill="#16A34A"
                        opacity={0.85}
                      />
                    )}
                    {ordH > 0 && (
                      <rect
                        x={c.x + 1}
                        y={baseLine - ordH}
                        width={barW}
                        height={ordH}
                        rx={2}
                        fill="#101820"
                        opacity={0.78}
                      />
                    )}
                    <circle
                      cx={c.x}
                      cy={c.cumY}
                      r={isActive ? 5.5 : 4}
                      fill={isActive ? '#0A84FF' : '#FFFFFF'}
                      stroke="#0A84FF"
                      strokeWidth="2"
                      tabIndex={0}
                      role="button"
                      aria-label={`${c.pt.label}: ${c.pt.registrations} registrations, ${c.pt.ordersPlaced} orders, ${c.pt.cumulativeCustomers} cumulative customers`}
                      onFocus={() => setActiveIdx(idx)}
                      onBlur={() => setActiveIdx(null)}
                      onMouseEnter={() => setActiveIdx(idx)}
                      onMouseLeave={() => setActiveIdx(null)}
                      className="cursor-pointer outline-none"
                    />
                    {(series.length <= 8 || idx % Math.ceil(series.length / 6) === 0 || idx === series.length - 1) && (
                      <text
                        x={c.x}
                        y={svgHeight - 6}
                        textAnchor="middle"
                        fill="#64748B"
                        fontSize="10"
                        fontFamily="monospace"
                      >
                        {c.pt.label}
                      </text>
                    )}
                  </g>
                );
              })}
            </svg>
          </div>
        </div>
      )}
    </SectionCard>
  );
}

