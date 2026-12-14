import React from 'react';
import { Star } from 'lucide-react';
import type { ReviewModerationStatus } from '../../types/reviews';

interface StarDisplayProps {
  rating: number;
  size?: number;
  label?: string;
}

/** Read-only 1–5 star meter using VIDEYA Fuchsia fill when active. */
export const StarDisplay: React.FC<StarDisplayProps> = ({
  rating,
  size = 14,
  label,
}) => {
  const rounded = Math.round(rating);
  return (
    <div
      className="inline-flex items-center gap-0.5"
      aria-label={label ?? `${rating} out of 5 stars`}
    >
      {[1, 2, 3, 4, 5].map((star) => (
        <Star
          key={star}
          size={size}
          className={
            star <= rounded
              ? 'fill-[var(--color-fuchsia)] text-[var(--color-fuchsia)]'
              : 'text-[var(--border-subtle)]'
          }
          strokeWidth={1.6}
          aria-hidden="true"
        />
      ))}
    </div>
  );
};

interface InteractiveStarInputProps {
  idPrefix: string;
  label: string;
  value: number;
  required?: boolean;
  onChange: (value: number) => void;
  size?: number;
}

export const InteractiveStarInput: React.FC<InteractiveStarInputProps> = ({
  idPrefix,
  label,
  value,
  required = false,
  onChange,
  size = 20,
}) => {
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-mono uppercase tracking-[0.14em] text-[var(--text-secondary)]">
          {label} {required && <span className="text-[var(--color-fuchsia)]">*</span>}
        </span>
        {value > 0 && (
          <span className="text-[11px] font-mono text-[var(--color-deep-blue)] font-medium">
            {value} / 5
          </span>
        )}
      </div>
      <div className="flex items-center gap-1.5" role="radiogroup" aria-label={label}>
        {[1, 2, 3, 4, 5].map((star) => {
          const active = star <= value;
          return (
            <button
              key={`${idPrefix}-${star}`}
              type="button"
              role="radio"
              aria-checked={value === star}
              aria-label={`${star} star${star > 1 ? 's' : ''}`}
              onClick={() => onChange(star)}
              className="p-1.5 rounded-sharp border border-transparent hover:border-[var(--border-subtle)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-deep-blue)] transition-transform hover:scale-105 cursor-pointer"
            >
              <Star
                size={size}
                strokeWidth={1.6}
                className={
                  active
                    ? 'fill-[var(--color-fuchsia)] text-[var(--color-fuchsia)]'
                    : 'text-[var(--text-muted)]'
                }
              />
            </button>
          );
        })}
      </div>
    </div>
  );
};

export function formatReviewDateIST(isoString: string): string {
  const parsed = new Date(isoString);
  if (Number.isNaN(parsed.getTime())) return isoString;
  return parsed.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'Asia/Kolkata',
  });
}

export function getModerationBadgeStyle(status: ReviewModerationStatus): string {
  switch (status) {
    case 'Published':
      return 'bg-[#DCFCE7] text-[#166534] border-[#BBF7D0]';
    case 'Pending Moderation':
    case 'Submitted':
      return 'bg-[#FEF3C7] text-[#92400E] border-[#FDE68A]';
    case 'Rejected':
      return 'bg-[#FEE2E2] text-[#991B1B] border-[#FECACA]';
    case 'Hidden':
    default:
      return 'bg-[#F1F5F9] text-[#475569] border-[#CBD5E1]';
  }
}
