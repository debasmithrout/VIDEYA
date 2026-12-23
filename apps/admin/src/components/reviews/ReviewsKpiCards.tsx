import {
  Camera,
  CheckCircle2,
  Clock,
  Flag,
  MessageSquareQuote,
  Star,
} from 'lucide-react';
import { StatCard } from '@/components/common/AdminPrimitives';
import type { ReviewDashboardSummary } from '@/types/reviews';

export function ReviewsKpiCards({
  summary,
  verifiedInView,
  loadedCount,
  loading,
  errorMessage,
}: {
  summary?: ReviewDashboardSummary;
  verifiedInView: number;
  loadedCount: number;
  loading: boolean;
  errorMessage?: string | null;
}) {
  return (
    <section aria-label="Review dashboard summary" className="space-y-3">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
        <StatCard
          label="Total Reviews"
          tone="accent"
          loading={loading}
          errorMessage={errorMessage}
          value={summary ? summary.totalReviews : 'Unavailable'}
          subtext={
            summary
              ? `${loadedCount} loaded · ${summary.rejectedReviews} rejected`
              : 'Requires live reviews API'
          }
          icon={<MessageSquareQuote className="w-4 h-4" />}
        />

        <StatCard
          label="Average Rating"
          tone="default"
          loading={loading}
          errorMessage={errorMessage}
          value={
            summary?.averageProductRating !== null &&
            summary?.averageProductRating !== undefined
              ? `${summary.averageProductRating.toFixed(1)} / 5`
              : 'Unavailable'
          }
          subtext={
            summary?.trustedVerificationAvailable
              ? `${verifiedInView} verified in loaded set`
              : 'Purchase verification unconfirmed'
          }
          icon={<Star className="w-4 h-4" />}
        />

        <StatCard
          label="Published"
          tone="success"
          loading={loading}
          errorMessage={errorMessage}
          value={summary ? summary.publishedReviews : 'Unavailable'}
          subtext="Live on Customer storefront"
          icon={<CheckCircle2 className="w-4 h-4" />}
        />

        <StatCard
          label="Pending Queue"
          tone={summary && summary.pendingModeration > 0 ? 'warning' : 'default'}
          loading={loading}
          errorMessage={errorMessage}
          value={summary ? summary.pendingModeration : 'Unavailable'}
          subtext="Awaiting moderation verdict"
          icon={<Clock className="w-4 h-4" />}
        />

        <StatCard
          label="Reported"
          tone={summary && summary.reportedReviews > 0 ? 'error' : 'default'}
          loading={loading}
          errorMessage={errorMessage}
          value={summary ? summary.reportedReviews : 'Unavailable'}
          subtext="Flagged for moderator inspection"
          icon={<Flag className="w-4 h-4" />}
        />

        <StatCard
          label="With Photos"
          tone="default"
          loading={loading}
          errorMessage={errorMessage}
          value={summary ? summary.reviewsWithPhotos : 'Unavailable'}
          subtext="User media attachments"
          icon={<Camera className="w-4 h-4" />}
        />
      </div>
    </section>
  );
}
