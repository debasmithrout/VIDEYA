import { CalendarClock, Edit3, RefreshCw } from 'lucide-react';
import { EmptyState, StatusBadge } from '@/components/common/AdminPrimitives';
import { MediaThumb } from '@/components/common/CommercePrimitives';
import {
  dropPhaseBadgeTone,
  formatIstWindowLabel,
} from '@/components/collections/merchandisingHelpers';
import { parseIstOrIsoTimestamp } from '@/components/orders/orderDisplayHelpers';
import type { AdminProduct, DropScheduleItem } from '@/types/admin';

export function ReleaseTimeline({
  drops,
  products,
  canWrite,
  evaluatingId,
  onEditDrop,
  onEvaluateSchedule,
}: {
  drops: DropScheduleItem[];
  products: AdminProduct[];
  canWrite: boolean;
  evaluatingId: string | null;
  onEditDrop: (drop: DropScheduleItem) => void;
  onEvaluateSchedule: (drop: DropScheduleItem) => void;
}) {
  const productById = new Map(products.map((p) => [p.id, p]));
  const ordered = [...drops].sort(
    (a, b) =>
      parseIstOrIsoTimestamp(b.launchDateIst) - parseIstOrIsoTimestamp(a.launchDateIst)
  );

  if (ordered.length === 0) {
    return (
      <EmptyState
        title="No Release Windows Scheduled"
        message="Schedule an upcoming capsule drop window in IST to synchronize sequential storefront drops."
      />
    );
  }

  return (
    <div className="space-y-4">
      <div className="admin-card p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-[#111827]">
              Sequential Release Windows Timeline (IST)
            </h2>
            <p className="text-xs text-[#64748B]">
              Chronological schedule referencing actual backend timestamps. Phase transitions require
              authoritative backend evaluation (`POST /admin/drops/:id/evaluate-schedule`).
            </p>
          </div>
          <span className="inline-flex items-center gap-1 rounded-full border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-1 font-mono text-[10px] font-semibold text-[#475569]">
            <CalendarClock className="h-3.5 w-3.5 text-[#0A84FF]" aria-hidden="true" />
            Asia/Kolkata (IST)
          </span>
        </div>

        <ol className="relative space-y-4 border-l-2 border-[#E2E8F0] pl-5 ml-2">
          {ordered.map((d) => {
            const attached = d.productIds
              .map((pid) => productById.get(pid))
              .filter((p): p is AdminProduct => Boolean(p));

            return (
              <li
                key={d.id}
                data-testid={`drop-timeline-item-${d.id}`}
                className="relative rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-4"
              >
                <span
                  aria-hidden="true"
                  className={`absolute -left-[29px] top-5 h-3.5 w-3.5 rounded-full border-2 border-white ${
                    d.phase === 'live'
                      ? 'bg-[#16A34A]'
                      : d.phase === 'upcoming'
                        ? 'bg-[#0A84FF]'
                        : 'bg-[#94A3B8]'
                  }`}
                />

                <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                  <div className="flex min-w-0 items-start gap-3">
                    <MediaThumb
                      src={d.campaignBannerUrl}
                      alt={d.title}
                      sizeClass="h-16 w-16"
                    />
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-[11px] font-bold text-[#111827]">
                          {d.code}
                        </span>
                        <StatusBadge label={d.phase.toUpperCase()} tone={dropPhaseBadgeTone(d.phase)} />
                        <StatusBadge
                          label={d.preOrderEnabled ? 'Pre-Order Enabled' : 'Ready Catalog Only'}
                          tone={d.preOrderEnabled ? 'accent' : 'neutral'}
                        />
                      </div>
                      <h3 className="text-sm font-bold text-[#111827]">{d.title}</h3>
                      <p className="font-mono text-[11px] text-[#475569]">
                        Start: {formatIstWindowLabel(d.launchDateIst)} · End:{' '}
                        {formatIstWindowLabel(d.endDateIst)}
                      </p>
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {attached.length === 0 ? (
                          <span className="text-[11px] text-[#64748B]">
                            {d.productIds.length > 0
                              ? `${d.productIds.length} product IDs linked`
                              : 'No products linked'}
                          </span>
                        ) : (
                          attached.map((p) => (
                            <span
                              key={p.id}
                              className="rounded-md border border-[#E2E8F0] bg-white px-2 py-0.5 font-mono text-[10px] text-[#334155]"
                            >
                              {p.skuPrefix} · {p.name}
                            </span>
                          ))
                        )}
                      </div>
                      {d.autoPublishBlockedReason && (
                        <p className="mt-1 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px] text-amber-900">
                          {d.autoPublishBlockedReason}
                        </p>
                      )}
                    </div>
                  </div>

                  {canWrite && (
                    <div className="flex shrink-0 flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={evaluatingId === d.id}
                        onClick={() => onEvaluateSchedule(d)}
                        className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-3 text-xs font-semibold text-[#111827] hover:border-[#0A84FF] hover:text-[#0A84FF] disabled:opacity-50 cursor-pointer"
                      >
                        <RefreshCw
                          className={`h-3.5 w-3.5 ${evaluatingId === d.id ? 'animate-spin' : ''}`}
                          aria-hidden="true"
                        />
                        {evaluatingId === d.id ? 'Evaluating...' : 'Evaluate Schedule'}
                      </button>
                      <button
                        type="button"
                        onClick={() => onEditDrop(d)}
                        className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-[#101820] px-3 text-xs font-semibold text-white hover:bg-[#0A84FF] cursor-pointer"
                      >
                        <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                        Edit Schedule
                      </button>
                    </div>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
      </div>
    </div>
  );
}
