import { CalendarClock, CheckCircle2, Clock, Layers, PackageCheck } from 'lucide-react';
import type { PreOrderOverviewMetrics } from '@/components/preorders/preOrderHelpers';
import { formatInr } from '@/utils/format';

export function PreOrderKpiCards({
  metrics,
  unavailable,
}: {
  metrics: PreOrderOverviewMetrics;
  unavailable?: boolean;
}) {
  const cards = [
    {
      label: 'Loaded Campaigns',
      value: unavailable ? 'Unavailable' : String(metrics.totalCampaigns),
      subtext: unavailable
        ? 'Backend sync error'
        : `${metrics.openCount} Open · ${metrics.scheduledCount} Scheduled`,
      icon: Layers,
      accent: 'text-[#0A84FF]',
    },
    {
      label: 'Reserved Units',
      value: unavailable
        ? 'Unavailable'
        : `${metrics.totalReservedUnits} / ${metrics.totalCapacityUnits}`,
      subtext: unavailable ? 'Backend required' : 'Committed allocation quota',
      icon: Clock,
      accent: 'text-[#0A84FF]',
    },
    {
      label: 'Pending Dispatch',
      value: unavailable ? 'Unavailable' : String(metrics.totalPendingUnits),
      subtext: unavailable ? 'Backend required' : `${metrics.fulfillmentCount} campaigns in fulfillment`,
      icon: CalendarClock,
      accent: 'text-[#D97706]',
    },
    {
      label: 'Fulfilled Units',
      value: unavailable ? 'Unavailable' : String(metrics.totalFulfilledUnits),
      subtext: unavailable ? 'Backend required' : `${metrics.completedOrCancelledCount} completed/cancelled`,
      icon: PackageCheck,
      accent: 'text-[#16A34A]',
    },
    {
      label: 'Committed Book Value',
      value: unavailable ? 'Unavailable' : formatInr(metrics.estimatedReservedBookInr),
      subtext: unavailable ? 'Backend required' : 'Nominal unit value (not collected cash)',
      icon: CheckCircle2,
      accent: 'text-[#64748B]',
    },
  ] as const;

  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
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
