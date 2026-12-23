import type { AdminProductReview, ReviewDashboardSummary } from '@/types/reviews';

export interface RatingStarBucket {
  star: 5 | 4 | 3 | 2 | 1;
  count: number;
  percentage: number;
}

export interface ReviewVolumePoint {
  dayKey: string;
  label: string;
  total: number;
  published: number;
  attention: number;
}

export interface ReviewAnalyticsSnapshot {
  ratingDistribution: RatingStarBucket[];
  verifiedCountInView: number;
  unverifiedCountInView: number;
  withPhotosInView: number;
  volumeTrend: ReviewVolumePoint[];
  scopeLabel: string;
}

function toReviewIstDay(raw: string): string {
  const ms = Date.parse(raw);
  if (Number.isNaN(ms)) return '';
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(ms));
}

export function computeReviewAnalytics(
  reviews: AdminProductReview[],
  summary?: ReviewDashboardSummary
): ReviewAnalyticsSnapshot {
  const counts: Record<1 | 2 | 3 | 4 | 5, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  const dayMap = new Map<string, { total: number; published: number; attention: number }>();

  let verifiedCountInView = 0;
  let unverifiedCountInView = 0;
  let withPhotosInView = 0;

  for (const rev of reviews) {
    const rounded = Math.min(5, Math.max(1, Math.round(rev.rating))) as 1 | 2 | 3 | 4 | 5;
    counts[rounded] += 1;

    // Never count null/false/unknown as verified purchase
    if (rev.verifiedPurchase === true) {
      verifiedCountInView += 1;
    } else {
      unverifiedCountInView += 1;
    }

    if (rev.images.length > 0) {
      withPhotosInView += 1;
    }

    const dayKey = toReviewIstDay(rev.submittedAt);
    if (dayKey) {
      const bucket = dayMap.get(dayKey) ?? { total: 0, published: 0, attention: 0 };
      bucket.total += 1;
      if (rev.moderationStatus === 'published') bucket.published += 1;
      if (rev.moderationStatus === 'pending' || rev.moderationStatus === 'reported') {
        bucket.attention += 1;
      }
      dayMap.set(dayKey, bucket);
    }
  }

  const denom = reviews.length;
  const ratingDistribution: RatingStarBucket[] = ([5, 4, 3, 2, 1] as const).map((star) => ({
    star,
    count: counts[star],
    percentage: denom > 0 ? Math.round((counts[star] / denom) * 100) : 0,
  }));

  const volumeTrend: ReviewVolumePoint[] = Array.from(dayMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([dayKey, entry]) => {
      const parsed = Date.parse(`${dayKey}T00:00:00+05:30`);
      const label = Number.isNaN(parsed)
        ? dayKey
        : new Date(parsed).toLocaleDateString('en-IN', {
            timeZone: 'Asia/Kolkata',
            day: '2-digit',
            month: 'short',
          });
      return {
        dayKey,
        label,
        ...entry,
      };
    });

  const serverTotal = summary?.totalReviews ?? reviews.length;
  const scopeLabel =
    serverTotal > reviews.length
      ? `Based on ${reviews.length} loaded reviews (${serverTotal} total in queue)`
      : `Across ${reviews.length} reviews in current view`;

  return {
    ratingDistribution,
    verifiedCountInView,
    unverifiedCountInView,
    withPhotosInView,
    volumeTrend,
    scopeLabel,
  };
}
