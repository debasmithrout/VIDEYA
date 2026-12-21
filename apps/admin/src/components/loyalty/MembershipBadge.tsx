import { getMembershipBadgeMeta } from '@/components/loyalty/loyaltyHelpers';
import type { LoyaltyTier } from '@/types/admin';

export function MembershipBadge({
  tier,
  size = 'sm',
}: {
  tier?: LoyaltyTier | null;
  size?: 'sm' | 'md';
}) {
  const meta = getMembershipBadgeMeta(tier);
  const padClass = size === 'md' ? 'px-3 py-1 text-xs' : 'px-2.5 py-0.5 text-[10px]';

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border font-mono font-semibold uppercase tracking-[0.08em] whitespace-nowrap ${padClass} ${meta.className}`}
    >
      <span
        aria-hidden="true"
        className="w-1.5 h-1.5 rounded-full shrink-0"
        style={{ backgroundColor: meta.dotColor }}
      />
      <span>{meta.label}</span>
    </span>
  );
}

