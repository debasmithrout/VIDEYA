import { ArrowRight, ClipboardCheck, ShieldCheck } from 'lucide-react';
import { SectionCard, StatusBadge } from '@/components/common/AdminPrimitives';
import {
  getVerificationQueueMeta,
  RETURN_STATUS_META,
} from '@/components/returns/returnDisplayHelpers';
import { formatRupeesInr } from '@/services/adminReturnsService';
import { ADMIN_RETURN_REASON_LABELS, type AdminReturnSummaryDto } from '@/types/returns';

export function ReturnVerificationQueue({
  items,
  onInspectReturn,
}: {
  items: AdminReturnSummaryDto[];
  onInspectReturn: (returnId: string) => void;
}) {
  const queueItems = items
    .map((item) => ({
      item,
      queueMeta: getVerificationQueueMeta(item.status),
    }))
    .filter(
      (
        entry
      ): entry is {
        item: AdminReturnSummaryDto;
        queueMeta: NonNullable<ReturnType<typeof getVerificationQueueMeta>>;
      } => entry.queueMeta !== null
    )
    .sort((a, b) => a.queueMeta.priority - b.queueMeta.priority)
    .slice(0, 6);

  if (queueItems.length === 0) {
    return null;
  }

  return (
    <SectionCard
      title="Returns Verification & QC Queue"
      action={
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#0A84FF]">
          <ClipboardCheck className="w-4 h-4" />
          {queueItems.length} Actionable
        </span>
      }
    >
      <p className="text-xs text-[#64748B] mb-3">
        Prioritized operator actions across approvals, warehouse receipt counting, QC grading, restocking, and Cashfree settlement.
      </p>
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
        {queueItems.map(({ item, queueMeta }) => {
          const statusMeta = RETURN_STATUS_META[item.status];
          return (
            <div
              key={item.id}
              data-testid={`return-verification-card-${item.id}`}
              className="p-3.5 rounded-[10px] border border-[#E2E8F0] bg-[#F8FAFC] hover:border-[#0A84FF]/45 transition-colors flex flex-col justify-between gap-3"
            >
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-mono text-xs font-bold text-[#111827] truncate">
                      {item.returnNumber}
                    </p>
                    <p className="text-[11px] text-[#64748B] truncate">
                      Order #{item.orderNumber} · {item.customerName}
                    </p>
                  </div>
                  <StatusBadge label={statusMeta.label} tone={statusMeta.tone} />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="inline-flex items-center gap-1 text-[#475569]">
                    <ShieldCheck className="w-3.5 h-3.5 text-[#0A84FF]" />
                    {ADMIN_RETURN_REASON_LABELS[item.reason] ?? item.reason}
                  </span>
                  <span className="font-mono font-semibold text-[#111827] tabular-nums">
                    {formatRupeesInr(item.estimatedRefundInr)}
                  </span>
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#E2E8F0]">
                <StatusBadge label={queueMeta.actionLabel} tone={queueMeta.tone} />
                <button
                  type="button"
                  onClick={() => onInspectReturn(item.id)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-[8px] bg-[#101820] hover:bg-[#0A84FF] text-white text-[11px] font-semibold transition-colors cursor-pointer"
                >
                  Inspect &amp; Verify
                  <ArrowRight className="w-3 h-3" />
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </SectionCard>
  );
}
