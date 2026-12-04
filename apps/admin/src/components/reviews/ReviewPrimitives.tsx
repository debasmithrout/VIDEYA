import { Star } from 'lucide-react';
import { StatusBadge } from '@/components/common/AdminPrimitives';
import type { ReviewModerationStatus, ReviewRejectionReason } from '@/types/reviews';

export const REVIEW_REJECTION_REASONS: ReviewRejectionReason[] = [
  'Spam',
  'Abusive language',
  'Irrelevant content',
  'Fake or misleading content',
  'Personal information',
  'Policy violation',
  'Other',
];

export function ReviewStarMeter({
  rating,
  size = 13,
}: {
  rating: number;
  size?: number;
}) {
  const rounded = Math.round(rating);
  return (
    <span
      className="inline-flex items-center gap-0.5"
      aria-label={`${rating} out of 5 stars`}
    >
      {[1, 2, 3, 4, 5].map((star) => (
        <Star
          key={star}
          size={size}
          strokeWidth={1.6}
          className={
            star <= rounded
              ? 'fill-[#DB0D75] text-[#DB0D75]'
              : 'text-[#134371]/25'
          }
          aria-hidden="true"
        />
      ))}
    </span>
  );
}

export function ReviewModerationBadge({
  status,
}: {
  status: ReviewModerationStatus;
}) {
  switch (status) {
    case 'published':
      return <StatusBadge label="PUBLISHED" tone="navy" />;
    case 'pending':
      return <StatusBadge label="PENDING" tone="ice" />;
    case 'reported':
      return <StatusBadge label="REPORTED" tone="fuchsia" />;
    case 'rejected':
      return <StatusBadge label="REJECTED" tone="fuchsia" />;
    case 'hidden':
    default:
      return <StatusBadge label="HIDDEN" tone="neutral" />;
  }
}

export function formatReviewIstDate(isoOrFormatted: string): string {
  const parsed = Date.parse(isoOrFormatted);
  if (Number.isNaN(parsed)) return isoOrFormatted;
  return (
    new Date(parsed).toLocaleString('en-IN', {
      timeZone: 'Asia/Kolkata',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    }) + ' IST'
  );
}
