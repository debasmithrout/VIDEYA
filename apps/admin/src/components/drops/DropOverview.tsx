import { Calendar, CheckCircle2, Clock, Sparkles } from 'lucide-react';
import type { DropOverviewMetrics } from '@/components/collections/merchandisingHelpers';

export function DropOverview({
  metrics,
  unavailable,
}: {
  metrics: DropOverviewMetrics;
  unavailable?: boolean;
}) {
  const cards = [
    {
      label: 'Loaded Drops',
      value: unavailable ? 'Unavailable' : String(metrics.totalDrops),
      subtext: unavailable ? 'Backend sync error' : 'Sequential release windows',
      icon: Calendar,
      accent: 'text-[#0A84FF]',
    },
    {
      label: 'Active Release Windows',
      value: unavailable ? 'Unavailable' : String(metrics.liveCount),
      subtext: unavailable ? 'Backend required' : 'Authoritative live phase',
      icon: Sparkles,
      accent: 'text-[#16A34A]',
    },
    {
      label: 'Upcoming / Scheduled',
      value: unavailable ? 'Unavailable' : String(metrics.upcomingCount),
      subtext: unavailable ? 'Backend required' : 'Pending IST trigger',
      icon: Clock,
      accent: 'text-[#D97706]',
    },
    {
      label: 'Past / Pre-Order Ready',
      value: unavailable ? 'Unavailable' : `${metrics.pastCount} / ${metrics.preOrderEnabledCount}`,
      subtext: unavailable ? 'Backend required' : 'Completed / Pre-Order enabled',
      icon: CheckCircle2,
      accent: 'text-[#64748B]',
    },
  ] as const;

  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
      {cards.map((c) => {
        const Icon = c.icon;
        return (
          <div key={c.label} className="admin-card p-4">
            <div className="flex items-center justify-between gap-2 text-xs font-medium text-[#64748B]">
              <span className="truncate">{c.label}</span>
              <Icon className={`h-4 w-4 shrink-0 ${c.accent}`} aria-hidden="true" />
            </div>
            <p className="mt-2 text-xl font-bold tabular-nums text-[#111827]">{c.value}</p>
            <p className="mt-1 text-[11px] text-[#64748B]">{c.subtext}</p>
          </div>
        );
      })}
    </div>
  );
}
