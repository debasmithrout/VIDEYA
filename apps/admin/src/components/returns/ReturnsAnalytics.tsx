import { BarChart3, PieChart, TrendingUp } from 'lucide-react';
import { SectionCard } from '@/components/common/AdminPrimitives';
import type { ReturnsAnalyticsSummary } from '@/components/returns/returnDisplayHelpers';
import { formatRupeesInr } from '@/services/adminReturnsService';
import type { AdminReturnStatus } from '@/types/returns';

export function ReturnsAnalytics({
  analytics,
  activeStatusFilter,
  onSelectStatus,
  totalServerCount,
}: {
  analytics: ReturnsAnalyticsSummary;
  activeStatusFilter: AdminReturnStatus | '';
  onSelectStatus: (status: AdminReturnStatus | '') => void;
  totalServerCount: number;
}) {
  const { statusDistribution, reasonDistribution, trendPoints, kpis } = analytics;
  const maxTrend = Math.max(1, ...trendPoints.map((p) => p.totalCount));
  const scopeNote =
    totalServerCount > kpis.loadedCount
      ? `Computed from ${kpis.loadedCount} loaded rows on this page (${totalServerCount} total matching records).`
      : `Computed across all ${kpis.loadedCount} matching returns in current view.`;

  return (
    <section aria-label="Returns Analytics and Breakdown" className="grid grid-cols-1 xl:grid-cols-3 gap-4">
      {/* 1. Request Trend */}
      <SectionCard
        title="Return Requests Trend (IST)"
        action={
          <span className="inline-flex items-center gap-1 text-[11px] font-mono text-[#64748B]">
            <TrendingUp className="w-3.5 h-3.5 text-[#0A84FF]" />
            Daily Intake
          </span>
        }
      >
        <p className="text-xs text-[#64748B] mb-3">{scopeNote}</p>
        {trendPoints.length === 0 ? (
          <p className="text-xs text-[#64748B] py-6 text-center">
            No timestamped return requests in current filter scope.
          </p>
        ) : (
          <div className="space-y-3">
            <div className="h-36 flex items-end gap-2 pt-3 border-b border-[#E2E8F0]">
              {trendPoints.map((pt) => {
                const heightPct = Math.max(14, Math.round((pt.totalCount / maxTrend) * 100));
                return (
                  <div
                    key={pt.dayKey}
                    className="flex-1 min-w-[36px] flex flex-col items-center gap-1.5"
                    title={`${pt.label}: ${pt.totalCount} total (${pt.pendingOrQcCount} open review/QC, ${pt.settledCount} closed/refunded)`}
                  >
                    <span className="text-[11px] font-mono font-semibold text-[#111827] tabular-nums">
                      {pt.totalCount}
                    </span>
                    <div className="w-full max-w-[34px] h-24 flex items-end">
                      <div
                        className="w-full rounded-t-[6px] bg-[#0A84FF] transition-all"
                        style={{ height: `${heightPct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
            <div className="flex items-center gap-2 overflow-x-auto pb-1">
              {trendPoints.map((pt) => (
                <div
                  key={`${pt.dayKey}-lbl`}
                  className="flex-1 min-w-[36px] text-center text-[10px] font-mono text-[#64748B] truncate"
                >
                  {pt.label}
                </div>
              ))}
            </div>
          </div>
        )}
      </SectionCard>

      {/* 2. Mutually Exclusive 13-State Breakdown */}
      <SectionCard
        title="13-State Lifecycle Breakdown"
        action={
          <span className="inline-flex items-center gap-1 text-[11px] font-mono text-[#64748B]">
            <PieChart className="w-3.5 h-3.5 text-[#0A84FF]" />
            {statusDistribution.length} Active States
          </span>
        }
      >
        <p className="text-xs text-[#64748B] mb-3">
          Mutually exclusive status counts. Click any bar to filter the table.
        </p>
        {statusDistribution.length === 0 ? (
          <p className="text-xs text-[#64748B] py-6 text-center">
            No returns match current filter criteria.
          </p>
        ) : (
          <div className="space-y-2.5">
            {statusDistribution.map((slice) => {
              const isSelected = activeStatusFilter === slice.status;
              return (
                <button
                  key={slice.status}
                  type="button"
                  onClick={() =>
                    onSelectStatus(isSelected ? '' : slice.status)
                  }
                  aria-pressed={isSelected}
                  className={`w-full text-left p-2 rounded-[8px] border transition-colors cursor-pointer ${
                    isSelected
                      ? 'border-[#0A84FF] bg-[#0A84FF]/6'
                      : 'border-transparent hover:bg-[#F8FAFC]'
                  }`}
                >
                  <div className="flex items-center justify-between text-xs mb-1">
                    <span className="font-medium text-[#111827] flex items-center gap-2">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: slice.color }}
                      />
                      {slice.status}
                    </span>
                    <span className="font-mono text-[11px] text-[#64748B] tabular-nums">
                      <strong className="text-[#111827]">{slice.count}</strong> ({slice.percentage}%)
                    </span>
                  </div>
                  <div className="h-1.5 w-full bg-[#F1F5F9] rounded-full overflow-hidden">
                    <div
                      className="h-full rounded-full"
                      style={{
                        width: `${Math.max(slice.percentage, 6)}%`,
                        backgroundColor: slice.color,
                      }}
                    />
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </SectionCard>

      {/* 3. Reason Distribution & Financial Separation */}
      <SectionCard
        title="Return Reasons & Value Separation"
        action={
          <span className="inline-flex items-center gap-1 text-[11px] font-mono text-[#64748B]">
            <BarChart3 className="w-3.5 h-3.5 text-[#0A84FF]" />
            By Reason
          </span>
        }
      >
        <p className="text-xs text-[#64748B] mb-3">
          Requested estimates vs Approved pipeline vs Settled refunds.
        </p>
        <div className="space-y-3">
          {reasonDistribution.length === 0 ? (
            <p className="text-xs text-[#64748B] py-4 text-center">
              No reason records loaded.
            </p>
          ) : (
            <div className="space-y-2.5">
              {reasonDistribution.map((slice) => (
                <div key={slice.reason} className="space-y-1">
                  <div className="flex items-center justify-between text-xs gap-2">
                    <span className="font-medium text-[#111827] truncate">
                      {slice.label}
                    </span>
                    <span className="font-mono text-[11px] text-[#64748B] tabular-nums shrink-0">
                      <strong className="text-[#111827]">{slice.count}</strong> ·{' '}
                      {formatRupeesInr(slice.estimatedInr)}
                    </span>
                  </div>
                  <div className="h-1.5 w-full bg-[#F1F5F9] rounded-full overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[#101820]"
                      style={{ width: `${Math.max(slice.percentage, 6)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="pt-3 border-t border-[#E2E8F0] grid grid-cols-3 gap-2 text-[11px]">
            <div className="p-2 rounded-[8px] bg-[#FEF3C7]/45 border border-[#F59E0B]/20">
              <span className="text-[#92400E] block font-medium">Requested</span>
              <strong className="text-[#111827] font-mono tabular-nums">
                {formatRupeesInr(kpis.requestedEstimateInr)}
              </strong>
            </div>
            <div className="p-2 rounded-[8px] bg-[#EFF6FF] border border-[#0A84FF]/20">
              <span className="text-[#0369A1] block font-medium">Approved</span>
              <strong className="text-[#111827] font-mono tabular-nums">
                {formatRupeesInr(kpis.approvedPipelineInr)}
              </strong>
            </div>
            <div className="p-2 rounded-[8px] bg-[#F0FDF4] border border-[#16A34A]/20">
              <span className="text-[#166534] block font-medium">Refunded</span>
              <strong className="text-[#111827] font-mono tabular-nums">
                {formatRupeesInr(kpis.settledRefundedInr)}
              </strong>
            </div>
          </div>
        </div>
      </SectionCard>
    </section>
  );
}
