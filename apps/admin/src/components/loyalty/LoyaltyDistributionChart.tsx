import { useState } from 'react';
import { Award } from 'lucide-react';
import { EmptyState, SectionCard } from '@/components/common/AdminPrimitives';
import {
  computeLoyaltyDistribution,
  type LoyaltyDistributionSlice,
} from '@/components/loyalty/loyaltyHelpers';
import type { AdminCustomer, LoyaltyTier } from '@/types/admin';

export function LoyaltyDistributionChart({
  customers,
  selectedTier,
  onSelectTier,
}: {
  customers: AdminCustomer[];
  selectedTier?: 'all' | LoyaltyTier | 'unassigned';
  onSelectTier?: (tier: 'all' | LoyaltyTier | 'unassigned') => void;
}) {
  const slices = computeLoyaltyDistribution(customers);
  const [focusedIdx, setFocusedIdx] = useState<number | null>(null);
  const total = customers.length;

  const activeSlice: LoyaltyDistributionSlice | null =
    focusedIdx !== null ? slices[focusedIdx] ?? null : null;

  const size = 160;
  const radius = 56;
  const circumference = 2 * Math.PI * radius;

  let offset = 0;
  const segments = slices.map((slice, idx) => {
    const length = total > 0 ? (slice.count / total) * circumference : 0;
    const seg = { ...slice, idx, length, dashOffset: -offset };
    offset += length;
    return seg;
  });

  return (
    <SectionCard
      eyebrow="TIER BREAKDOWN"
      title="Membership Tier Distribution"
      action={
        <span className="inline-flex items-center gap-1.5 text-[11px] font-mono text-[#64748B]">
          <Award className="w-3.5 h-3.5 text-[#0A84FF]" />
          {total} loaded profiles
        </span>
      }
    >
      {slices.length === 0 ? (
        <EmptyState
          title="Loyalty Tier Distribution Unavailable"
          message="Connect backend customer loyalty summary data to inspect authoritative membership distribution."
        />
      ) : (
        <div className="flex flex-col sm:flex-row items-center gap-6">
          <div className="relative shrink-0">
            <svg
              width={size}
              height={size}
              viewBox={`0 0 ${size} ${size}`}
              role="img"
              aria-label={`Membership tier distribution across ${total} loaded customers`}
            >
              <circle
                cx={size / 2}
                cy={size / 2}
                r={radius}
                fill="none"
                stroke="#F1F5F9"
                strokeWidth="18"
              />
              {segments.map((seg) => (
                <circle
                  key={seg.tier}
                  cx={size / 2}
                  cy={size / 2}
                  r={radius}
                  fill="none"
                  stroke={seg.color}
                  strokeWidth={focusedIdx === seg.idx ? 22 : 18}
                  strokeDasharray={`${seg.length} ${circumference}`}
                  strokeDashoffset={seg.dashOffset}
                  transform={`rotate(-90 ${size / 2} ${size / 2})`}
                  tabIndex={0}
                  role="button"
                  aria-label={`${seg.tier}: ${seg.count} customers (${seg.percent}%)`}
                  onFocus={() => setFocusedIdx(seg.idx)}
                  onBlur={() => setFocusedIdx(null)}
                  onMouseEnter={() => setFocusedIdx(seg.idx)}
                  onMouseLeave={() => setFocusedIdx(null)}
                  onClick={() => {
                    if (!onSelectTier) return;
                    const mapped = seg.tier === 'Unassigned' ? 'unassigned' : seg.tier;
                    onSelectTier(selectedTier === mapped ? 'all' : mapped);
                  }}
                  className="cursor-pointer outline-none transition-[stroke-width] duration-150"
                />
              ))}
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none text-center px-3">
              <span className="font-editorial text-xl font-bold text-[#111827] tabular-nums">
                {activeSlice ? activeSlice.count : total}
              </span>
              <span className="text-[10px] font-mono uppercase tracking-[0.08em] text-[#64748B] truncate max-w-[96px]">
                {activeSlice ? activeSlice.tier : 'Profiles'}
              </span>
            </div>
          </div>

          <div className="flex-1 w-full space-y-2">
            {segments.map((seg) => {
              const mapped = seg.tier === 'Unassigned' ? 'unassigned' : seg.tier;
              const isSelected = selectedTier === mapped;
              return (
                <button
                  key={seg.tier}
                  type="button"
                  onMouseEnter={() => setFocusedIdx(seg.idx)}
                  onMouseLeave={() => setFocusedIdx(null)}
                  onClick={() => {
                    if (!onSelectTier) return;
                    onSelectTier(isSelected ? 'all' : mapped);
                  }}
                  className={`w-full flex items-center justify-between gap-3 px-3 py-2 rounded-[8px] border text-xs transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-[#0A84FF]/8 border-[#0A84FF] text-[#111827]'
                      : 'bg-[#F8FAFC] border-[#E2E8F0] hover:border-[#CBD5E1] text-[#111827]'
                  }`}
                >
                  <span className="flex items-center gap-2 font-medium min-w-0">
                    <span
                      aria-hidden="true"
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: seg.color }}
                    />
                    <span className="truncate">{seg.tier}</span>
                  </span>
                  <span className="font-mono text-[11px] font-semibold tabular-nums shrink-0 text-[#475569]">
                    <strong className="text-[#111827]">{seg.count}</strong> ({seg.percent}%)
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </SectionCard>
  );
}

