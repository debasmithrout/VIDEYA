import { MembershipBadge } from '@/components/loyalty/MembershipBadge';
import { computeMembershipProgress } from '@/components/loyalty/loyaltyHelpers';
import type { AdminCustomer } from '@/types/admin';

export function MembershipProgress({
  customer,
  compact = false,
}: {
  customer: AdminCustomer;
  compact?: boolean;
}) {
  const progress = computeMembershipProgress(customer);

  const barColor =
    progress.status === 'max_tier'
      ? '#D97706'
      : progress.currentTier === 'Elite'
        ? '#4338CA'
        : progress.currentTier === 'Loyal'
          ? '#0A84FF'
          : '#475569';

  return (
    <div
      className={`rounded-[10px] border border-[#E2E8F0] bg-[#F8FAFC] ${
        compact ? 'p-3 space-y-2' : 'p-4 space-y-2.5'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <MembershipBadge tier={progress.currentTier} />
          {progress.eligibleOrders !== null && (
            <span className="font-mono text-[11px] font-semibold text-[#111827] tabular-nums">
              {progress.eligibleOrders} eligible orders
            </span>
          )}
        </div>
        {progress.nextTier && progress.nextThreshold !== null && (
          <span className="text-[11px] font-mono text-[#64748B] tabular-nums">
            Target: {progress.nextThreshold} ({progress.nextTier})
          </span>
        )}
      </div>

      {progress.status === 'unavailable' ? (
        <p className="text-xs text-[#64748B] leading-relaxed">{progress.summaryText}</p>
      ) : (
        <>
          <div
            role="progressbar"
            aria-label={`Membership progress for ${customer.fullName}`}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={progress.percent}
            className="h-2 rounded-full bg-[#E2E8F0] overflow-hidden"
          >
            <div
              className="h-full rounded-full transition-[width] duration-200"
              style={{
                width: `${progress.percent}%`,
                backgroundColor: barColor,
              }}
            />
          </div>
          <p className="text-xs text-[#475569] leading-snug">{progress.summaryText}</p>
        </>
      )}
    </div>
  );
}

