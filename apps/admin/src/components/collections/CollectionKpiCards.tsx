import { Archive, CalendarClock, CheckCircle2, FileEdit, Layers, Package } from 'lucide-react';
import type { CollectionOverviewMetrics } from '@/components/collections/merchandisingHelpers';

export function CollectionKpiCards({
  metrics,
  unavailable,
}: {
  metrics: CollectionOverviewMetrics;
  unavailable?: boolean;
}) {
  const cards = [
    {
      label: 'Loaded Collections',
      value: unavailable ? 'Unavailable' : String(metrics.totalCollections),
      subtext: unavailable ? 'Backend sync error' : `${metrics.assignedProductLinks} total SKU links`,
      icon: Layers,
      accentClass: 'text-[#0A84FF]',
    },
    {
      label: 'Published',
      value: unavailable ? 'Unavailable' : String(metrics.publishedCollections),
      subtext: unavailable ? 'Backend required' : `${metrics.activeWindowCollections} live window`,
      icon: CheckCircle2,
      accentClass: 'text-[#16A34A]',
    },
    {
      label: 'Drafts',
      value: unavailable ? 'Unavailable' : String(metrics.draftCollections),
      subtext: unavailable ? 'Backend required' : 'Not exposed publicly',
      icon: FileEdit,
      accentClass: 'text-[#D97706]',
    },
    {
      label: 'Scheduled IST',
      value: unavailable ? 'Unavailable' : String(metrics.scheduledCollections),
      subtext: unavailable ? 'Backend required' : 'Upcoming IST window',
      icon: CalendarClock,
      accentClass: 'text-[#0A84FF]',
    },
    {
      label: 'Closed / Archived',
      value: unavailable ? 'Unavailable' : String(metrics.archivedCollections),
      subtext: unavailable ? 'Backend required' : 'Past closing window',
      icon: Archive,
      accentClass: 'text-[#64748B]',
    },
    {
      label: 'SKU Associations',
      value: unavailable ? 'Unavailable' : String(metrics.assignedProductLinks),
      subtext: unavailable ? 'Backend required' : 'Unique orderable slots',
      icon: Package,
      accentClass: 'text-[#111827]',
    },
  ] as const;

  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
      {cards.map((card) => {
        const Icon = card.icon;
        return (
          <div key={card.label} className="admin-card p-4">
            <div className="flex items-center justify-between gap-2 text-xs font-medium text-[#64748B]">
              <span className="truncate">{card.label}</span>
              <Icon className={`h-4 w-4 shrink-0 ${card.accentClass}`} aria-hidden="true" />
            </div>
            <p className="mt-2 text-xl font-bold tabular-nums text-[#111827]">{card.value}</p>
            <p className="mt-1 text-[11px] text-[#64748B]">{card.subtext}</p>
          </div>
        );
      })}
    </div>
  );
}
