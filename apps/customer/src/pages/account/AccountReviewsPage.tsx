import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  ExternalLink,
  RefreshCcw,
  ShieldCheck,
  Sparkles,
  Star,
  X,
} from 'lucide-react';
import { AccountShellLayout } from '@/components/account/AccountShellLayout';
import { CloudinaryImage } from '@/components/common/CloudinaryImage';
import {
  StarDisplay,
  formatReviewDateIST,
  getModerationBadgeStyle,
} from '@/components/reviews/ReviewStars';
import { useCustomerAuth } from '@/context/CustomerAuthContext';
import { isCustomerQaFixtureModeEnabled } from '@/lib/qaFixtureMode';
import { getMyReviews } from '@/services/reviewsService';
import type {
  CustomerReviewHistoryItem,
  CustomerReviewHistoryResponse,
  ReviewImage,
} from '@/types/reviews';

export function AccountReviewsPage() {
  const { isDevPreview, simulateEmpty } = useCustomerAuth();

  const [loading, setLoading] = useState(true);
  const [response, setResponse] = useState<CustomerReviewHistoryResponse | null>(
    null
  );
  const [statusFilter, setStatusFilter] = useState<'All' | CustomerReviewHistoryItem['moderationStatus']>('All');
  const [lightboxImage, setLightboxImage] = useState<ReviewImage | null>(null);

  useEffect(() => {
    if (!lightboxImage) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setLightboxImage(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [lightboxImage]);

  const loadHistory = useCallback(async () => {
    setLoading(true);
    const data = await getMyReviews({ isDevPreview, simulateEmpty });
    setResponse(data);
    setLoading(false);
  }, [isDevPreview, simulateEmpty]);

  useEffect(() => {
    void loadHistory();
  }, [loadHistory]);

  const reviews: CustomerReviewHistoryItem[] = response?.reviews ?? [];
  const filteredReviews =
    statusFilter === 'All'
      ? reviews
      : reviews.filter((r) => r.moderationStatus === statusFilter);
  const STATUS_FILTERS: Array<'All' | CustomerReviewHistoryItem['moderationStatus']> = [
    'All',
    'Published',
    'Pending Moderation',
    'Submitted',
    'Rejected',
    'Hidden',
  ];

  return (
    <AccountShellLayout
      eyebrow="CLIENT FEEDBACK ARCHIVE"
      title="My Reviews"
      description="Track all submitted product reviews, uploaded fit photos, verified order references, and live moderation status."
    >
      {(isCustomerQaFixtureModeEnabled()) &&
        isDevPreview &&
        response?.source === 'dev_preview' && (
          <div
            data-testid="my-reviews-dev-banner"
            className="px-4 py-2.5 rounded-arch bg-[#EDF3F8] border border-[var(--color-deep-blue)]/25 flex items-center gap-2 text-xs font-mono text-[var(--color-deep-blue)] uppercase tracking-wider"
          >
            <Sparkles className="w-4 h-4 shrink-0" />
            {import.meta.env.DEV ? 'DEV PREVIEW' : 'DEMO / MOCK PREVIEW'} (MOCK DATA) — Showing local client review history fixtures.
          </div>
        )}

      {/* Loading Skeleton */}
      {loading && (
        <div className="space-y-4">
          {[1, 2].map((n) => (
            <div
              key={n}
              className="h-44 bg-white border border-[var(--border-subtle)] rounded-arch animate-pulse"
            />
          ))}
        </div>
      )}

      {/* Backend Error / Offline State */}
      {!loading && response?.source === 'backend_offline' && (
        <div
          role="alert"
          className="bg-white border border-[var(--border-strong)] border-l-4 border-l-[var(--color-fuchsia)] rounded-arch p-6 space-y-3"
        >
          <div className="flex items-start gap-2.5 text-sm text-[var(--color-deep-blue)]">
            <AlertCircle className="w-5 h-5 text-[var(--color-fuchsia)] shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold">Unable to Load Your Reviews</p>
              <p className="text-xs text-[var(--ink-secondary)] mt-1">
                {response.backendMessage ??
                  'GET /api/v1/customer/reviews is not responding yet.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void loadHistory()}
            className="inline-flex items-center gap-2 px-4 py-2 bg-[var(--color-deep-blue)] hover:bg-[var(--color-fuchsia)] text-white font-mono text-xs uppercase tracking-[0.14em] rounded-arch cursor-pointer transition-colors"
          >
            <RefreshCcw className="w-3.5 h-3.5" /> Retry
          </button>
        </div>
      )}

      {/* Empty State */}
      {!loading &&
        response?.source !== 'backend_offline' &&
        reviews.length === 0 && (
          <div
            data-testid="my-reviews-empty-state"
            className="bg-white border border-dashed border-[var(--border-strong)] rounded-arch p-10 text-center space-y-3"
          >
            <Star className="w-7 h-7 text-[var(--color-deep-blue)] mx-auto" />
            <h2 className="font-editorial text-xl font-bold text-[var(--color-deep-blue)] uppercase">
              Your product reviews will appear here.
            </h2>
            <p className="text-xs text-[var(--ink-secondary)] max-w-md mx-auto leading-relaxed">
              Rate delivered VIDEYA garments directly from My Orders to build your verified fit and craftsmanship record.
            </p>
            <Link
              to="/account/orders"
              className="inline-flex items-center gap-2 px-5 py-2.5 bg-[var(--color-deep-blue)] hover:bg-[var(--color-fuchsia)] text-white font-mono text-xs font-semibold uppercase tracking-[0.14em] rounded-arch transition-colors"
            >
              View Delivered Orders <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        )}

      {/* Review History Cards */}
      {!loading && reviews.length > 0 && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Filter reviews by moderation status">
            {STATUS_FILTERS.map((status) => {
              const active = statusFilter === status;
              const count =
                status === 'All'
                  ? reviews.length
                  : reviews.filter((r) => r.moderationStatus === status).length;
              return (
                <button
                  key={status}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setStatusFilter(status)}
                  className={`px-3 py-1.5 font-mono text-[10px] font-semibold uppercase tracking-[0.12em] border rounded-sharp cursor-pointer transition-colors ${
                    active
                      ? 'bg-[var(--color-deep-blue)] border-[var(--color-deep-blue)] text-white'
                      : 'bg-white border-[var(--border-strong)] text-[var(--color-deep-blue)] hover:border-[var(--color-fuchsia)]'
                  }`}
                >
                  {status} ({count})
                </button>
              );
            })}
          </div>

          {filteredReviews.length === 0 ? (
            <div className="bg-white border border-dashed border-[var(--border-strong)] rounded-arch p-8 text-center text-xs text-[var(--ink-secondary)]">
              No reviews match status &ldquo;{statusFilter}&rdquo;.
            </div>
          ) : (
          filteredReviews.map((review) => (
            <article
              key={review.id}
              data-testid={`my-review-card-${review.id}`}
              className="bg-white border border-[var(--border-subtle)] rounded-arch overflow-hidden"
            >
              {/* Header Bar */}
              <div className="px-4 sm:px-6 py-3 bg-[var(--color-ice-blue)]/40 border-b border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex flex-wrap items-center gap-3">
                  <span className="font-mono text-[11px] text-[var(--ink-muted)]">
                    Submitted {formatReviewDateIST(review.createdAt)}
                  </span>
                  {review.orderNumber && (
                    <span className="font-mono text-[11px] font-semibold text-[var(--color-deep-blue)]">
                      Order #{review.orderNumber}
                    </span>
                  )}
                  {review.verifiedPurchase && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-mono uppercase tracking-wider rounded-sharp bg-[#EDF3F8] border border-[var(--border-subtle)] text-[var(--color-deep-blue)]">
                      <ShieldCheck className="w-3 h-3" />
                      {review.isDevFixture
                        ? 'Verified Purchase (Preview)'
                        : 'Verified Purchase'}
                    </span>
                  )}
                </div>

                <span
                  data-testid={`moderation-badge-${review.id}`}
                  className={`px-2.5 py-1 text-[10px] font-mono font-semibold uppercase tracking-wider border rounded-sharp ${getModerationBadgeStyle(
                    review.moderationStatus
                  )}`}
                >
                  {review.moderationStatus}
                </span>
              </div>

              {/* Body */}
              <div className="p-4 sm:p-6 flex flex-col sm:flex-row gap-4 items-start">
                <Link
                  to={`/products/${review.productSlug}`}
                  className="w-20 aspect-[4/5] bg-[var(--color-ice-blue)] rounded-sharp overflow-hidden shrink-0 block border border-[var(--border-subtle)]"
                >
                  <CloudinaryImage
                    publicId={review.productImagePublicId}
                    alt={review.productTitle}
                    className="w-full h-full object-cover"
                    fallbackSpec={{
                      title: review.productTitle,
                      code: review.purchasedSize || 'VIDEYA',
                      tone: 'navy',
                      silhouette: 'trench',
                    }}
                  />
                </Link>

                <div className="flex-1 min-w-0 space-y-2.5">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <Link
                        to={`/products/${review.productSlug}`}
                        className="font-editorial text-base sm:text-lg font-bold text-[var(--color-deep-blue)] hover:text-[var(--color-fuchsia)] inline-flex items-center gap-1.5"
                      >
                        {review.productTitle}
                        <ExternalLink className="w-3.5 h-3.5" />
                      </Link>
                      {(review.purchasedColor || review.purchasedSize) && (
                        <p className="text-[11px] font-mono text-[var(--ink-muted)] mt-0.5">
                          {[
                            review.purchasedColor,
                            review.purchasedSize && `Size ${review.purchasedSize}`,
                            review.fitting && `Fit: ${review.fitting}`,
                          ]
                            .filter(Boolean)
                            .join(' • ')}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5">
                      <StarDisplay rating={review.rating} size={15} />
                      <span className="text-xs font-mono font-semibold text-[var(--color-deep-blue)]">
                        {review.rating}/5
                      </span>
                    </div>
                  </div>

                  {review.title && (
                    <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                      {review.title}
                    </h3>
                  )}

                  <p className="text-xs sm:text-[13px] leading-relaxed text-[var(--ink-secondary)]">
                    {review.comment}
                  </p>

                  {review.images && review.images.length > 0 && (
                    <div className="flex flex-wrap gap-2 pt-1">
                      {review.images.map((img) => (
                        <button
                          key={img.id}
                          type="button"
                          onClick={() => setLightboxImage(img)}
                          aria-label={img.alt || 'Inspect uploaded review image'}
                          className="w-16 h-16 rounded-sharp overflow-hidden border border-[var(--border-subtle)] hover:border-[var(--color-deep-blue)] cursor-pointer"
                        >
                          <img
                            src={img.url}
                            alt={img.alt || review.productTitle}
                            className="w-full h-full object-cover"
                          />
                        </button>
                      ))}
                    </div>
                  )}

                  {review.officialResponse && !review.officialResponse.deletedAt && (
                    <div
                      data-testid={`official-response-${review.id}`}
                      className="p-3.5 bg-[var(--color-ice-blue)]/35 border-l-4 border-[var(--color-deep-blue)] rounded-sharp space-y-1 text-xs"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-[var(--color-deep-blue)]">
                          Official VIDEYA Response · {review.officialResponse.authorName}
                        </span>
                        <span className="font-mono text-[10px] text-[var(--ink-muted)]">
                          {formatReviewDateIST(review.officialResponse.createdAt)}
                        </span>
                      </div>
                      <p className="text-[var(--ink-secondary)] leading-relaxed">
                        {review.officialResponse.message}
                      </p>
                    </div>
                  )}

                  <div className="pt-1 flex flex-wrap items-center gap-4 text-[11px] font-mono">
                    <Link
                      to={`/products/${review.productSlug}#product-reviews`}
                      className="text-[var(--color-deep-blue)] hover:text-[var(--color-fuchsia)] underline underline-offset-4"
                    >
                      View Product Reviews
                    </Link>
                    {review.orderId && (
                      <Link
                        to={`/account/orders/${encodeURIComponent(review.orderId)}`}
                        className="text-[var(--ink-muted)] hover:text-[var(--color-deep-blue)] underline underline-offset-4"
                      >
                        Inspect Order
                      </Link>
                    )}
                  </div>
                </div>
              </div>
            </article>
          )))}
        </div>
      )}

      {/* Lightbox Modal */}
      {lightboxImage && (
        <div
          className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Uploaded review photo preview"
          onClick={() => setLightboxImage(null)}
        >
          <div
            className="relative max-w-2xl w-full bg-white rounded-arch overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setLightboxImage(null)}
              aria-label="Close image preview"
              className="absolute top-3 right-3 w-8 h-8 rounded-full bg-black/70 text-white flex items-center justify-center hover:bg-[var(--color-fuchsia)] cursor-pointer"
            >
              <X size={16} />
            </button>
            <img
              src={lightboxImage.url}
              alt={lightboxImage.alt || 'Review upload preview'}
              className="w-full max-h-[80vh] object-contain bg-[#0b1724]"
            />
          </div>
        </div>
      )}
    </AccountShellLayout>
  );
}
