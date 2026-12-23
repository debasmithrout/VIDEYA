import { Film, LayoutTemplate, Lock, Sparkles, Tag } from 'lucide-react';
import type { ComponentType } from 'react';

export type HomepageEditorSectionId = 'campaigns' | 'hero' | 'banner' | 'sections';

interface NavEntry {
  id: HomepageEditorSectionId;
  label: string;
  description: string;
  badgeText: string;
  icon: ComponentType<{ className?: string }>;
}

const MANDATORY_STOREFRONT_ORDER = [
  { id: '1', name: 'HeroBannerBand', note: 'THE STATE OF BEING READY' },
  { id: '2', name: 'LookbookStudio', note: 'TRY THE LOOK (White 3D Runway)' },
  { id: '3', name: 'DealsPedestalStrip', note: 'Winterwear & Live Drops' },
  { id: '4', name: 'FlipWindowDeck', note: 'Sequential Release Windows' },
] as const;

export function HomepageSectionNavigation({
  activeSection,
  onSelect,
  campaignCount,
}: {
  activeSection: HomepageEditorSectionId;
  onSelect: (id: HomepageEditorSectionId) => void;
  campaignCount: number;
}) {
  const entries: NavEntry[] = [
    {
      id: 'hero',
      label: 'HeroBannerBand Copy',
      description: 'Primary headline, background media & CTAs',
      badgeText: 'Section 1',
      icon: Sparkles,
    },
    {
      id: 'campaigns',
      label: 'Campaign Slides & Video',
      description: 'Scheduled banners, posters & MP4/WebM',
      badgeText: `${campaignCount} Slides`,
      icon: Film,
    },
    {
      id: 'banner',
      label: 'Promotional Strip',
      description: 'Top offer text & target destination',
      badgeText: 'Strip',
      icon: Tag,
    },
    {
      id: 'sections',
      label: 'Mandatory Sections',
      description: 'Locked sequence & featured SKU links',
      badgeText: 'Locked 1–4',
      icon: LayoutTemplate,
    },
  ];

  return (
    <aside aria-label="Homepage editor sections" className="space-y-4">
      <nav className="flex gap-2 overflow-x-auto pb-1 xl:flex-col xl:overflow-visible xl:pb-0">
        {entries.map((entry) => {
          const Icon = entry.icon;
          const active = activeSection === entry.id;
          return (
            <button
              key={entry.id}
              type="button"
              aria-current={active ? 'page' : undefined}
              onClick={() => onSelect(entry.id)}
              className={`flex min-h-[44px] shrink-0 items-start gap-3 rounded-xl border px-3.5 py-3 text-left transition-colors cursor-pointer xl:w-full ${
                active
                  ? 'border-[#0A84FF] bg-[#EFF6FF] text-[#111827] shadow-xs'
                  : 'border-[#E2E8F0] bg-white text-[#334155] hover:bg-[#F8FAFC]'
              }`}
            >
              <span
                className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border ${
                  active
                    ? 'border-[#BFDBFE] bg-white text-[#0A84FF]'
                    : 'border-[#E2E8F0] bg-[#F8FAFC] text-[#64748B]'
                }`}
              >
                <Icon className="h-4 w-4" aria-hidden="true" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold">{entry.label}</span>
                  <span
                    className={`shrink-0 rounded-full px-2 py-0.5 font-mono text-[10px] font-semibold uppercase ${
                      active ? 'bg-[#0A84FF] text-white' : 'bg-[#F1F5F9] text-[#475569]'
                    }`}
                  >
                    {entry.badgeText}
                  </span>
                </span>
                <span className="mt-0.5 hidden text-[11px] text-[#64748B] xl:block">
                  {entry.description}
                </span>
              </span>
            </button>
          );
        })}
      </nav>

      <div className="admin-card space-y-2 p-3.5 text-xs">
        <div className="flex items-center gap-1.5 font-semibold text-[#111827]">
          <Lock className="h-3.5 w-3.5 text-amber-600" aria-hidden="true" />
          Mandatory Customer Order
        </div>
        <ol className="space-y-1.5 text-[11px] text-[#475569]">
          {MANDATORY_STOREFRONT_ORDER.map((s) => (
            <li key={s.id} className="rounded-lg bg-[#F8FAFC] px-2.5 py-1.5">
              <span className="font-mono font-bold text-[#111827]">{s.id}. {s.name}</span>
              <span className="block text-[10px] text-[#64748B]">{s.note}</span>
            </li>
          ))}
        </ol>
      </div>
    </aside>
  );
}
