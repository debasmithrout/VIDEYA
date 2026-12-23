import { ShieldCheck, Star } from 'lucide-react';
import { SectionCard } from '@/components/common/AdminPrimitives';
import type { RatingStarBucket } from '@/components/reviews/reviewDisplayHelpers';
import type { ReviewFilters } from '@/types/reviews';

export function RatingDistributionChart({
  buckets,
  activeRating,
  verifiedCountInView,
  unverifiedCountInView,
  scopeLabel,
  onSelectRating,
}: {
  buckets: RatingStarBucket[];
  activeRating: ReviewFilters['rating'];
  verifiedCountInView: number;
  unverifiedCountInView: number;
  scopeLabel: string;
  onSelectRating: (next: ReviewFilters['rating']) => void;
}) {
  return (
    <SectionCard
      title="Rating Distribution (5★–1★)"
      action={
        <span className="inline-flex items-center gap-1 text-[11px] font-mono text-[#64748B]">
          <Star className="w-3.5 h-3.5 text-[#F59E0B] fill-[#F59E0B]" />
          Interactive Filter
        </span>
      }
    >
      <p className="text-xs text-[#64748B] mb-3">
        {scopeLabel}. Click any rating tier to filter the review table.
      </p>
      <div className="space-y-2.5">
        {buckets.map((b) => {
          const ratingKey = String(b.star) as ReviewFilters['rating'];
          const isSelected = activeRating === ratingKey;
          return (
            <button
              key={b.star}
              type="button"
              aria-pressed={isSelected}
              onClick={() => onSelectRating(isSelected ? 'all' : ratingKey)}
              className={`w-full text-left px-2.5 py-2 rounded-[8px] border transition-colors cursor-pointer ${
                isSelected
                  ? 'border-[#0A84FF] bg-[#0A84FF]/6'
                  : 'border-transparent hover:bg-[#F8FAFC]'
              }`}
            >
              <div className="flex items-center justify-between gap-2 text-xs mb-1">
                <span className="font-mono font-semibold text-[#111827] inline-flex items-center gap-1.5">
                  {b.star} ★
                </span>
                <span className="font-mono text-[11px] text-[#64748B] tabular-nums">
                  <strong className="text-[#111827]">{b.count}</strong> ({b.percentage}%)
                </span>
              </div>
              <div className="h-2 w-full bg-[#F1F5F9] rounded-full overflow-hidden">
                <div
                  className="h-full rounded-full transition-all"
                  style={{
                    width: `${b.count > 0 ? Math.max(b.percentage, 5) : 0}%`,
                    backgroundColor:
                      b.star >= 4 ? '#16A34A' : b.star === 3 ? '#F59E0B' : '#DC2626',
                  }}
                />
              </div>
            </button>
          );
        })}

        <div className="pt-2.5 border-t border-[#E2E8F0] flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#64748B]">
          <span className="inline-flex items-center gap-1.5 text-[#111827] font-medium">
            <ShieldCheck className="w-3.5 h-3.5 text-[#16A34A]" />
            Verified Purchases: <strong className="font-mono">{verifiedCountInView}</strong>
          </span>
          <span className="font-mono">
            Unverified: <strong>{unverifiedCountInView}</strong>
          </span>
        </div>
      </div>
    </SectionCard>
  );
}
