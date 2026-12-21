import { BarChart3 } from 'lucide-react';
import { SectionCard } from '@/components/common/AdminPrimitives';
import type { ReviewVolumePoint } from '@/components/reviews/reviewDisplayHelpers';

export function ReviewTrendChart({
  trend,
  scopeLabel,
}: {
  trend: ReviewVolumePoint[];
  scopeLabel: string;
}) {
  const maxVal = Math.max(1, ...trend.map((pt) => pt.total));

  return (
    <SectionCard
      title="Submission Volume & Moderation Load"
      action={
        <span className="inline-flex items-center gap-1 text-[11px] font-mono text-[#64748B]">
          <BarChart3 className="w-3.5 h-3.5 text-[#0A84FF]" />
          IST Daily Trend
        </span>
      }
    >
      <p className="text-xs text-[#64748B] mb-3">{scopeLabel}.</p>
      {trend.length === 0 ? (
        <p className="text-xs text-[#64748B] py-10 text-center">
          No dated review submissions in current filter scope.
        </p>
      ) : (
        <div className="space-y-3">
          <div className="h-36 flex items-end gap-2 pt-3 border-b border-[#E2E8F0]">
            {trend.map((pt) => {
              const totalH = Math.max(14, Math.round((pt.total / maxVal) * 100));
              const attentionH =
                pt.total > 0 ? Math.round((pt.attention / pt.total) * 100) : 0;
              return (
                <div
                  key={pt.dayKey}
                  className="flex-1 min-w-[34px] flex flex-col items-center gap-1.5"
                  title={`${pt.label}: ${pt.total} submissions (${pt.published} published, ${pt.attention} pending/reported)`}
                >
                  <span className="text-[11px] font-mono font-semibold text-[#111827] tabular-nums">
                    {pt.total}
                  </span>
                  <div className="w-full max-w-[32px] h-24 flex items-end">
                    <div
                      className="w-full rounded-t-[6px] bg-[#0A84FF] overflow-hidden flex flex-col justify-end"
                      style={{ height: `${totalH}%` }}
                    >
                      {pt.attention > 0 && (
                        <div
                          className="w-full bg-[#D97706]"
                          style={{ height: `${Math.max(18, attentionH)}%` }}
                        />
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="flex items-center gap-2 overflow-x-auto pb-1">
            {trend.map((pt) => (
              <div
                key={`${pt.dayKey}-lbl`}
                className="flex-1 min-w-[34px] text-center text-[10px] font-mono text-[#64748B] truncate"
              >
                {pt.label}
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-4 text-[11px] text-[#64748B] pt-1">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-[#0A84FF]" />
              Published / Archived
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-[#D97706]" />
              Pending / Reported Attention
            </span>
          </div>
        </div>
      )}
    </SectionCard>
  );
}
