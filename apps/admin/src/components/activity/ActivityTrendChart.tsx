import { BarChart3, Users } from 'lucide-react';
import { SectionCard } from '@/components/common/AdminPrimitives';
import type {
  ActivityRoleSlice,
  ActivityTrendPoint,
} from '@/components/activity/activityDisplayHelpers';
import type { AdminRole } from '@/types/admin';

export function ActivityTrendChart({
  trendPoints,
  roleSlices,
  activeRoleFilter,
  onSelectRole,
  scopeLabel,
}: {
  trendPoints: ActivityTrendPoint[];
  roleSlices: ActivityRoleSlice[];
  activeRoleFilter: 'all' | AdminRole;
  onSelectRole: (role: 'all' | AdminRole) => void;
  scopeLabel: string;
}) {
  const maxVal = Math.max(1, ...trendPoints.map((p) => p.total));

  return (
    <section
      aria-label="Activity Analytics"
      className="grid grid-cols-1 lg:grid-cols-2 gap-4"
    >
      <SectionCard
        title="Audit Event Volume (IST)"
        action={
          <span className="inline-flex items-center gap-1 text-[11px] font-mono text-[#64748B]">
            <BarChart3 className="w-3.5 h-3.5 text-[#0A84FF]" />
            Daily Distribution
          </span>
        }
      >
        <p className="text-xs text-[#64748B] mb-3">{scopeLabel}</p>
        {trendPoints.length === 0 ? (
          <p className="text-xs text-[#64748B] py-8 text-center">
            No dated audit entries in current filter scope.
          </p>
        ) : (
          <div className="space-y-3">
            <div className="h-32 flex items-end gap-2 pt-2 border-b border-[#E2E8F0]">
              {trendPoints.map((pt) => {
                const h = Math.max(14, Math.round((pt.total / maxVal) * 100));
                return (
                  <div
                    key={pt.dayKey}
                    className="flex-1 min-w-[34px] flex flex-col items-center gap-1.5"
                    title={`${pt.label}: ${pt.total} events (${pt.staffAuth} staff/auth, ${pt.commerce} commerce)`}
                  >
                    <span className="text-[11px] font-mono font-semibold text-[#111827] tabular-nums">
                      {pt.total}
                    </span>
                    <div className="w-full max-w-[32px] h-20 flex items-end">
                      <div
                        className="w-full rounded-t-[6px] bg-[#0A84FF]"
                        style={{ height: `${h}%` }}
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
                  className="flex-1 min-w-[34px] text-center text-[10px] font-mono text-[#64748B] truncate"
                >
                  {pt.label}
                </div>
              ))}
            </div>
          </div>
        )}
      </SectionCard>

      <SectionCard
        title="Events by Actor Role"
        action={
          <span className="inline-flex items-center gap-1 text-[11px] font-mono text-[#64748B]">
            <Users className="w-3.5 h-3.5 text-[#0A84FF]" />
            Click to Filter
          </span>
        }
      >
        <p className="text-xs text-[#64748B] mb-3">
          Authoritative actor role share across loaded records.
        </p>
        {roleSlices.length === 0 ? (
          <p className="text-xs text-[#64748B] py-8 text-center">
            No actor roles present in filtered records.
          </p>
        ) : (
          <div className="space-y-2.5">
            {roleSlices.map((slice) => {
              const selected = activeRoleFilter === slice.role;
              return (
                <button
                  key={slice.role}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => onSelectRole(selected ? 'all' : slice.role)}
                  className={`w-full text-left p-2 rounded-[8px] border transition-colors cursor-pointer ${
                    selected
                      ? 'border-[#0A84FF] bg-[#0A84FF]/6'
                      : 'border-transparent hover:bg-[#F8FAFC]'
                  }`}
                >
                  <div className="flex items-center justify-between text-xs mb-1">
                    <span className="font-mono font-semibold text-[#111827]">
                      {slice.role}
                    </span>
                    <span className="font-mono text-[11px] text-[#64748B] tabular-nums">
                      <strong className="text-[#111827]">{slice.count}</strong> ({slice.percentage}%)
                    </span>
                  </div>
                  <div className="h-2 w-full bg-[#F1F5F9] rounded-full overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[#101820]"
                      style={{ width: `${Math.max(slice.percentage, 6)}%` }}
                    />
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </SectionCard>
    </section>
  );
}
