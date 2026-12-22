import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Loader2,
  MessageSquarePlus,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  ThumbsUp,
  X,
} from 'lucide-react';
import { V1_CUSTOMER_SCOPE } from '../../config/v1Scope';
import { useCustomerAuth } from '../../context/CustomerAuthContext';
import {
  getEligibleReviewItems,
  getProductReviews,
  voteReviewHelpful,
} from '../../services/reviewsService';
import type {
  DevReviewScenario,
  EligibleReviewOrderItem,
  PaginatedProductReviewsResponse,
  ProductReview,
  ReviewFilters,
  ReviewImage,
  ReviewSortOption,
  ReviewStarFilter,
} from '../../types/reviews';
import { RateProductModal } from '../account/RateProductModal';
import { StarDisplay, formatReviewDateIST } from './ReviewStars';

interface ProductReviewsSectionProps {
  productId: string;
  productTitle: string;
}

const REVIEWS_PER_PAGE = 4;

export const ProductReviewsSection: React.FC<ProductReviewsSectionProps> = ({
  productId,
  productTitle,
}) => {
  const { isAuthenticated, isDevPreview, simulateEmpty } = useCustomerAuth();

  const [devScenario, setDevScenario] = useState<DevReviewScenario>('with_reviews');
  const [starFilter, setStarFilter] = useState<ReviewStarFilter>('all');
  const [withPhotosOnly, setWithPhotosOnly] = useState(false);
  const [verifiedOnly, setVerifiedOnly] = useState(false);
  const [sortBy, setSortBy] = useState<ReviewSortOption>('most_recent');
  const [page, setPage] = useState(1);

  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [payload, setPayload] = useState<PaginatedProductReviewsResponse | null>(null);
  const [eligibleItems, setEligibleItems] = useState<EligibleReviewOrderItem[]>([]);
  const [activeWriteItem, setActiveWriteItem] =
    useState<EligibleReviewOrderItem | null>(null);
  const [lightboxImage, setLightboxImage] = useState<ReviewImage | null>(null);
  const [eligibilityNotice, setEligibilityNotice] = useState<string | null>(null);
  const [votedReviewIds, setVotedReviewIds] = useState<Record<string, boolean>>({});
  const [helpfulOverrides, setHelpfulOverrides] = useState<Record<string, number>>({});
  const [helpfulBusyId, setHelpfulBusyId] = useState<string | null>(null);
  const [helpfulNotice, setHelpfulNotice] = useState<string | null>(null);
  const loadRequestIdRef = useRef(0);

  const handleVoteHelpful = async (review: ProductReview) => {
    if (!V1_CUSTOMER_SCOPE.enableReviewHelpfulVotes) return;
    if (helpfulBusyId || votedReviewIds[review.id]) return;
    setHelpfulBusyId(review.id);
    setHelpfulNotice(null);
    const current = helpfulOverrides[review.id] ?? review.helpfulCount ?? 0;
    const res = await voteReviewHelpful(review.id, {
      isDevPreview,
      simulateEmpty,
      devScenario,
      currentCount: current,
    });
    setHelpfulBusyId(null);
    if (res.ok && typeof res.helpfulCount === 'number') {
      setVotedReviewIds((prev) => ({ ...prev, [review.id]: true }));
      setHelpfulOverrides((prev) => ({ ...prev, [review.id]: res.helpfulCount! }));
      if (res.message) setHelpfulNotice(res.message);
    } else if (res.message) {
      setHelpfulNotice(res.message);
    }
  };

  // Sync empty toggle when Auth context simulateEmpty changes
  useEffect(() => {
    if (!isDevPreview) return;
    setDevScenario(simulateEmpty ? 'empty' : 'with_reviews');
  }, [simulateEmpty, isDevPreview]);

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

  const filters: ReviewFilters = useMemo(
    () => ({
      rating: starFilter,
      withPhotos: withPhotosOnly,
      verifiedOnly,
      sort: sortBy,
      page,
      limit: REVIEWS_PER_PAGE,
    }),
    [starFilter, withPhotosOnly, verifiedOnly, sortBy, page]
  );

  const loadReviews = useCallback(
    async (isLoadMore = false) => {
      const requestId = ++loadRequestIdRef.current;
      if (isLoadMore) setLoadingMore(true);
      else setLoading(true);

      const response = await getProductReviews(productId, filters, {
        isDevPreview,
        simulateEmpty,
        devScenario,
      });

      if (loadRequestIdRef.current !== requestId) return;

      setPayload((prev) => {
        if (isLoadMore && prev && response.source === 'backend_api') {
          const existingIds = new Set(prev.reviews.map((r) => r.id));
          const appended = [
            ...prev.reviews,
            ...response.reviews.filter((r) => !existingIds.has(r.id)),
          ];
          return {
            ...response,
            reviews: appended,
          };
        }
        return response;
      });
      setLoading(false);
      setLoadingMore(false);
    },
    [productId, filters, isDevPreview, simulateEmpty, devScenario]
  );

  useEffect(() => {
    void loadReviews(page > 1);
  }, [loadReviews, page]);

  useEffect(() => {
    let active = true;
    if (!isAuthenticated) {
      setEligibleItems([]);
      return;
    }
    void getEligibleReviewItems({
      isDevPreview,
      simulateEmpty,
      devScenario,
    }).then((items) => {
      if (!active) return;
      setEligibleItems(items.filter((item) => item.productId === productId));
    });
    return () => {
      active = false;
    };
  }, [isAuthenticated, isDevPreview, simulateEmpty, devScenario, productId]);

  const resetFiltersAndReload = (next: {
    rating?: ReviewStarFilter;
    withPhotos?: boolean;
    verifiedOnly?: boolean;
    sort?: ReviewSortOption;
  }) => {
    setPage(1);
    if (next.rating !== undefined) setStarFilter(next.rating);
    if (next.withPhotos !== undefined) setWithPhotosOnly(next.withPhotos);
    if (next.verifiedOnly !== undefined) setVerifiedOnly(next.verifiedOnly);
    if (next.sort !== undefined) setSortBy(next.sort);
  };

  const handleWriteReviewClick = () => {
    setEligibilityNotice(null);
    const openItem = eligibleItems.find((item) => !item.existingReviewId);
    if (openItem) {
      setActiveWriteItem(openItem);
      return;
    }

    if (!isAuthenticated) {
      setEligibilityNotice(
        'Please sign in with your VIDEYA account. Verified reviews are submitted directly from your delivered orders—no Order ID lookup needed.'
      );
      return;
    }

    setEligibilityNotice(
      'You can submit a review once this garment is marked Delivered in My Orders.'
    );
  };

  const summary = payload?.summary;
  const reviews = payload?.reviews ?? [];
  const hasVerifiedData = (summary?.verifiedReviewsCount ?? 0) > 0;
  const hasPhotoReviews = (summary?.withPhotosCount ?? 0) > 0;
  const helpfulSupported =
    V1_CUSTOMER_SCOPE.enableReviewHelpfulVotes && Boolean(summary?.helpfulVotesSupported);
  const isDevBannerVisible =
    (import.meta.env.DEV || __VIDEYA_PREVIEW_DEMO__) &&
    isDevPreview &&
    (payload?.source === 'dev_preview' || devScenario !== 'with_reviews');

  return (
    <section
      id="product-reviews"
      aria-labelledby="reviews-section-heading"
      className="mt-16 pt-12 border-t border-[var(--border-subtle)]"
    >
      {/* Header Row */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-6">
        <div>
          <span className="text-[11px] font-mono tracking-[0.22em] uppercase text-[var(--color-deep-blue)] block mb-1.5">
            03 • Verified Client Feedback
          </span>
          <h2
            id="reviews-section-heading"
            className="text-2xl lg:text-3xl font-light font-['Space_Grotesk'] text-[var(--text-primary)] tracking-tight"
          >
            Reviews &amp; Ratings
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {(import.meta.env.DEV || __VIDEYA_PREVIEW_DEMO__) && isDevPreview && (
            <div
              className="inline-flex items-center gap-1 p-1 rounded-sharp bg-[#EDF3F8] border border-[var(--border-subtle)]"
              role="group"
              aria-label="Dev preview review scenario"
            >
              {(
                [
                  { id: 'with_reviews', label: 'Preview Data' },
                  { id: 'empty', label: 'Empty State' },
                  { id: 'api_offline', label: 'API Offline' },
                ] as const
              ).map((mode) => (
                <button
                  key={mode.id}
                  type="button"
                  onClick={() => {
                    setPage(1);
                    setDevScenario(mode.id);
                  }}
                  className={`px-2.5 py-1 text-[10px] font-mono uppercase tracking-wider rounded-sharp cursor-pointer transition-colors ${
                    devScenario === mode.id
                      ? 'bg-[var(--color-deep-blue)] text-white'
                      : 'text-[var(--text-secondary)] hover:text-[var(--color-deep-blue)]'
                  }`}
                >
                  {mode.label}
                </button>
              ))}
            </div>
          )}

          <button
            type="button"
            onClick={handleWriteReviewClick}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-sharp bg-[var(--color-deep-blue)] hover:bg-[#0e3459] text-white text-xs font-mono uppercase tracking-[0.14em] transition-colors cursor-pointer"
          >
            <MessageSquarePlus size={14} />
            Write a Review
          </button>
        </div>
      </div>

      {/* Explicit Dev Preview Notice Banner */}
      {isDevBannerVisible && (
        <div
          data-testid="reviews-dev-preview-banner"
          className="mb-6 px-4 py-2.5 rounded-arch bg-[#EDF3F8] border border-[var(--color-deep-blue)]/25 flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--color-deep-blue)]"
        >
          <span className="inline-flex items-center gap-2 font-mono text-[11px] uppercase tracking-wider">
            <Sparkles size={14} />
            DEVELOPMENT PREVIEW DATA — Showing local fixtures for {productTitle}. Production shows backend-verified reviews only.
          </span>
          <span className="text-[11px] font-mono">
            Scenario: <strong>{devScenario}</strong>
          </span>
        </div>
      )}

      {/* Eligibility Feedback Banner (when clicking Write a Review) */}
      {eligibilityNotice && (
        <div
          role="status"
          className="mb-6 px-4 py-3 rounded-arch bg-[#F8FAFC] border border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-3 text-xs text-[var(--text-secondary)]"
        >
          <span>{eligibilityNotice}</span>
          <div className="flex items-center gap-3 shrink-0">
            {isAuthenticated ? (
              <Link
                to="/account/orders"
                className="font-mono uppercase tracking-wider text-[11px] text-[var(--color-deep-blue)] underline underline-offset-4"
              >
                Go to My Orders
              </Link>
            ) : (
              <Link
                to="/login"
                className="font-mono uppercase tracking-wider text-[11px] text-[var(--color-deep-blue)] underline underline-offset-4"
              >
                Sign In
              </Link>
            )}
            <button
              type="button"
              onClick={() => setEligibilityNotice(null)}
              aria-label="Dismiss notice"
              className="text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              <X size={14} />
            </button>
          </div>
        </div>
      )}

      {/* Main Content States */}
      {loading && !payload ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 py-6">
          <div className="lg:col-span-4 h-48 rounded-arch bg-[var(--bg-muted)] animate-pulse" />
          <div className="lg:col-span-8 space-y-4">
            <div className="h-32 rounded-arch bg-[var(--bg-muted)] animate-pulse" />
            <div className="h-32 rounded-arch bg-[var(--bg-muted)] animate-pulse" />
          </div>
        </div>
      ) : payload?.source === 'backend_offline' ? (
        <div
          data-testid="reviews-offline-state"
          className="p-8 rounded-arch border border-[var(--border-subtle)] bg-[#F8FAFC] text-center space-y-3"
        >
          <AlertTriangle
            size={24}
            className="mx-auto text-[var(--color-deep-blue)]"
          />
          <h3 className="text-base font-medium font-['Space_Grotesk'] text-[var(--text-primary)]">
            Product Reviews Service Unavailable
          </h3>
          <p className="text-xs text-[var(--text-secondary)] max-w-md mx-auto leading-relaxed">
            {payload.backendMessage ??
              'Unable to load product reviews right now. Live reviews appear once the backend API responds.'}
          </p>
          <button
            type="button"
            onClick={() => void loadReviews(false)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-sharp border border-[var(--color-deep-blue)] text-xs font-mono uppercase tracking-wider text-[var(--color-deep-blue)] hover:bg-[var(--bg-muted)] cursor-pointer"
          >
            <RefreshCw size={13} />
            Retry
          </button>
        </div>
      ) : !summary || summary.totalReviews === 0 ? (
        <div
          data-testid="reviews-empty-state"
          className="p-10 rounded-arch border border-[var(--border-subtle)] bg-[#F8FAFC] text-center space-y-3"
        >
          <p className="text-base font-medium font-['Space_Grotesk'] text-[var(--text-primary)]">
            Be the first to review this product.
          </p>
          <p className="text-xs text-[var(--text-secondary)] max-w-md mx-auto leading-relaxed">
            No customer reviews have been published for {productTitle} yet. Delivered order items are automatically eligible for verified rating.
          </p>
          <button
            type="button"
            onClick={handleWriteReviewClick}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-sharp bg-[var(--color-deep-blue)] text-white text-xs font-mono uppercase tracking-[0.14em] cursor-pointer"
          >
            <MessageSquarePlus size={14} />
            Write a Review
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          {/* Left Summary + Star Distribution Bars */}
          <aside className="lg:col-span-4 space-y-5">
            <div className="p-6 rounded-arch bg-[var(--bg-card)] border border-[var(--border-subtle)] space-y-5">
              <div className="flex items-end justify-between gap-4 pb-4 border-b border-[var(--border-subtle)]">
                <div>
                  <p className="text-4xl font-light font-['Space_Grotesk'] text-[var(--text-primary)] tabular-nums">
                    {summary.averageRating !== null
                      ? summary.averageRating.toFixed(1)
                      : '—'}
                    <span className="text-base text-[var(--text-muted)] font-mono">
                      {' '}
                      / 5
                    </span>
                  </p>
                  <div className="mt-1.5">
                    <StarDisplay rating={summary.averageRating ?? 0} size={15} />
                  </div>
                </div>
                <div className="text-right">
                  <p className="text-sm font-medium text-[var(--text-primary)] tabular-nums">
                    {summary.totalReviews} Review
                    {summary.totalReviews === 1 ? '' : 's'}
                  </p>
                  {hasVerifiedData && (
                    <p className="text-[11px] font-mono text-[var(--color-deep-blue)] mt-0.5">
                      {summary.verifiedReviewsCount} Verified Purchase
                      {summary.verifiedReviewsCount === 1 ? '' : 's'}
                    </p>
                  )}
                </div>
              </div>

              {/* 5★ -> 1★ Progress Distribution */}
              <div className="space-y-2.5" aria-label="Rating distribution">
                {summary.distribution.map((bucket) => {
                  const isActiveBucket = starFilter === String(bucket.rating);
                  return (
                    <button
                      key={bucket.rating}
                      type="button"
                      onClick={() =>
                        resetFiltersAndReload({
                          rating: isActiveBucket
                            ? 'all'
                            : (String(bucket.rating) as ReviewStarFilter),
                        })
                      }
                      className={`w-full flex items-center gap-2.5 text-left py-1 px-1.5 rounded-sharp transition-colors cursor-pointer ${
                        isActiveBucket
                          ? 'bg-[#EDF3F8]'
                          : 'hover:bg-[#F8FAFC]'
                      }`}
                    >
                      <span className="w-8 text-xs font-mono text-[var(--text-primary)] shrink-0">
                        {bucket.rating}★
                      </span>
                      <div className="flex-1 h-2 bg-[#E8EEF4] rounded-full overflow-hidden">
                        <div
                          className="h-full bg-[var(--color-deep-blue)] transition-all duration-300"
                          style={{ width: `${bucket.percentage}%` }}
                        />
                      </div>
                      <span className="w-16 text-right text-[11px] font-mono text-[var(--text-secondary)] tabular-nums shrink-0">
                        {bucket.percentage}% ({bucket.count})
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </aside>

          {/* Right Filters + Review List */}
          <div className="lg:col-span-8 space-y-5">
            {/* Filter & Sort Controls */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[var(--border-subtle)]">
              <div className="flex flex-wrap items-center gap-2">
                {(
                  [
                    { key: 'all', label: 'All' },
                    { key: '5', label: '5★' },
                    { key: '4', label: '4★' },
                    { key: '3', label: '3★' },
                    { key: '2', label: '2★' },
                    { key: '1', label: '1★' },
                  ] as const
                ).map((pill) => {
                  const active = starFilter === pill.key;
                  return (
                    <button
                      key={pill.key}
                      type="button"
                      onClick={() => resetFiltersAndReload({ rating: pill.key })}
                      aria-pressed={active}
                      className={`px-3 py-1.5 text-xs font-mono rounded-sharp border transition-colors cursor-pointer ${
                        active
                          ? 'bg-[var(--color-deep-blue)] text-white border-[var(--color-deep-blue)]'
                          : 'bg-white text-[var(--text-secondary)] border-[var(--border-subtle)] hover:border-[var(--color-deep-blue)]'
                      }`}
                    >
                      {pill.label}
                    </button>
                  );
                })}

                {hasPhotoReviews && (
                  <button
                    type="button"
                    onClick={() =>
                      resetFiltersAndReload({ withPhotos: !withPhotosOnly })
                    }
                    aria-pressed={withPhotosOnly}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-mono rounded-sharp border transition-colors cursor-pointer ${
                      withPhotosOnly
                        ? 'bg-[var(--color-deep-blue)] text-white border-[var(--color-deep-blue)]'
                        : 'bg-white text-[var(--text-secondary)] border-[var(--border-subtle)] hover:border-[var(--color-deep-blue)]'
                    }`}
                  >
                    <Camera size={12} />
                    With Photos
                  </button>
                )}

                {hasVerifiedData && (
                  <button
                    type="button"
                    onClick={() =>
                      resetFiltersAndReload({ verifiedOnly: !verifiedOnly })
                    }
                    aria-pressed={verifiedOnly}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-mono rounded-sharp border transition-colors cursor-pointer ${
                      verifiedOnly
                        ? 'bg-[var(--color-deep-blue)] text-white border-[var(--color-deep-blue)]'
                        : 'bg-white text-[var(--text-secondary)] border-[var(--border-subtle)] hover:border-[var(--color-deep-blue)]'
                    }`}
                  >
                    <ShieldCheck size={12} />
                    Verified Purchases
                  </button>
                )}
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <label
                  htmlFor="review-sort-select"
                  className="text-[11px] font-mono uppercase tracking-wider text-[var(--text-muted)]"
                >
                  Sort
                </label>
                <select
                  id="review-sort-select"
                  value={sortBy}
                  onChange={(e) =>
                    resetFiltersAndReload({
                      sort: e.target.value as ReviewSortOption,
                    })
                  }
                  className="px-3 py-1.5 text-xs bg-white border border-[var(--border-subtle)] rounded-sharp text-[var(--text-primary)] focus:outline-none focus:border-[var(--color-deep-blue)] cursor-pointer"
                >
                  <option value="most_recent">Most Recent</option>
                  <option value="highest_rated">Highest Rated</option>
                  <option value="lowest_rated">Lowest Rated</option>
                  {helpfulSupported && (
                    <option value="most_helpful">Most Helpful</option>
                  )}
                </select>
              </div>
            </div>

            {/* Filtered Empty State */}
            {reviews.length === 0 ? (
              <div className="p-8 rounded-arch border border-[var(--border-subtle)] bg-[#F8FAFC] text-center space-y-2.5">
                <p className="text-sm font-medium text-[var(--text-primary)]">
                  No reviews match your selected filters.
                </p>
                <button
                  type="button"
                  onClick={() =>
                    resetFiltersAndReload({
                      rating: 'all',
                      withPhotos: false,
                      verifiedOnly: false,
                    })
                  }
                  className="px-4 py-1.5 text-xs font-mono uppercase tracking-wider border border-[var(--color-deep-blue)] text-[var(--color-deep-blue)] rounded-sharp cursor-pointer"
                >
                  Clear Filters
                </button>
              </div>
            ) : (
              <div className="space-y-4">
                {reviews.map((review: ProductReview) => (
                  <article
                    key={review.id}
                    data-testid={`review-card-${review.id}`}
                    className="p-5 rounded-arch bg-[var(--bg-card)] border border-[var(--border-subtle)] space-y-3"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <StarDisplay rating={review.rating} size={14} />
                          <span className="text-xs font-medium text-[var(--text-primary)]">
                            {review.reviewerName}
                          </span>
                          {review.verifiedPurchase && (
                            <span
                              className={`inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-mono uppercase tracking-wider rounded-sharp border ${
                                review.isDevFixture
                                  ? 'bg-[#EDF3F8] text-[var(--color-deep-blue)] border-[var(--border-subtle)]'
                                  : 'bg-[#DCFCE7] text-[#166534] border-[#BBF7D0]'
                              }`}
                            >
                              <CheckCircle2 size={10} />
                              {review.isDevFixture
                                ? 'Verified Purchase (Preview)'
                                : 'Verified Purchase'}
                            </span>
                          )}
                        </div>
                        {(review.purchasedSize || review.purchasedColor) && (
                          <p className="text-[11px] font-mono text-[var(--text-muted)]">
                            Purchased:{' '}
                            {[review.purchasedColor, review.purchasedSize && `Size ${review.purchasedSize}`]
                              .filter(Boolean)
                              .join(' • ')}
                            {review.fitting && ` • Fit: ${review.fitting}`}
                          </p>
                        )}
                      </div>
                      <time
                        dateTime={review.createdAt}
                        className="text-[11px] font-mono text-[var(--text-muted)]"
                      >
                        {formatReviewDateIST(review.createdAt)}
                      </time>
                    </div>

                    {review.title && (
                      <h3 className="text-sm font-medium text-[var(--text-primary)]">
                        {review.title}
                      </h3>
                    )}

                    <p className="text-xs sm:text-[13px] leading-relaxed text-[var(--text-secondary)]">
                      {review.comment}
                    </p>

                    {review.officialResponse && !review.officialResponse.deletedAt && (
                      <div
                        data-testid={`pdp-official-response-${review.id}`}
                        className="p-3 bg-[#F8FAFC] border-l-2 border-[var(--color-deep-blue)] rounded-sharp space-y-1 text-xs"
                      >
                        <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--color-deep-blue)]">
                          VIDEYA Response · {review.officialResponse.authorName} ·{' '}
                          {formatReviewDateIST(review.officialResponse.createdAt)}
                        </p>
                        <p className="text-[var(--text-secondary)] leading-relaxed">
                          {review.officialResponse.message}
                        </p>
                      </div>
                    )}

                    {(review.fabricRating || review.qualityRating) && (
                      <div className="flex flex-wrap gap-2 text-[11px] font-mono text-[var(--text-secondary)]">
                        {review.fabricRating && (
                          <span className="px-2 py-0.5 rounded-sharp bg-[#F8FAFC] border border-[var(--border-subtle)]">
                            Fabric {review.fabricRating}/5
                          </span>
                        )}
                        {review.qualityRating && (
                          <span className="px-2 py-0.5 rounded-sharp bg-[#F8FAFC] border border-[var(--border-subtle)]">
                            Quality {review.qualityRating}/5
                          </span>
                        )}
                      </div>
                    )}

                    {review.images && review.images.length > 0 && (
                      <div className="flex flex-wrap gap-2 pt-1">
                        {review.images.map((img) => (
                          <button
                            key={img.id}
                            type="button"
                            onClick={() => setLightboxImage(img)}
                            aria-label={img.alt || 'Inspect customer review photo'}
                            className="w-16 h-16 rounded-sharp overflow-hidden border border-[var(--border-subtle)] hover:border-[var(--color-deep-blue)] transition-colors cursor-pointer"
                          >
                            <img
                              src={img.url}
                              alt={img.alt || `${productTitle} customer photo`}
                              className="w-full h-full object-cover"
                            />
                          </button>
                        ))}
                      </div>
                    )}

                    {V1_CUSTOMER_SCOPE.enableReviewHelpfulVotes && (
                      <div className="pt-1 flex flex-wrap items-center gap-3 text-[11px] font-mono text-[var(--text-muted)]">
                        <button
                          type="button"
                          disabled={helpfulBusyId === review.id || Boolean(votedReviewIds[review.id])}
                          onClick={() => void handleVoteHelpful(review)}
                          aria-pressed={Boolean(votedReviewIds[review.id])}
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-sharp border transition-colors ${
                            votedReviewIds[review.id]
                              ? 'bg-[var(--color-deep-blue)] text-white border-[var(--color-deep-blue)]'
                              : 'border-[var(--border-subtle)] text-[var(--color-deep-blue)] hover:border-[var(--color-fuchsia)] hover:text-[var(--color-fuchsia)] cursor-pointer'
                          }`}
                        >
                          <ThumbsUp size={12} />
                          <span>{votedReviewIds[review.id] ? 'Helpful' : 'Helpful?'}</span>
                          <span>
                            ({helpfulOverrides[review.id] ?? review.helpfulCount ?? 0})
                          </span>
                        </button>
                        {helpfulNotice && helpfulBusyId === null && (
                          <span className="text-[10px] text-[var(--ink-muted)]">{helpfulNotice}</span>
                        )}
                      </div>
                    )}
                  </article>
                ))}
              </div>
            )}

            {/* Pagination / Load More */}
            {payload?.hasMore && (
              <div className="pt-2 flex justify-center">
                <button
                  type="button"
                  disabled={loadingMore}
                  onClick={() => setPage((prev) => prev + 1)}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-sharp border border-[var(--color-deep-blue)] text-xs font-mono uppercase tracking-[0.14em] text-[var(--color-deep-blue)] hover:bg-[var(--bg-muted)] disabled:opacity-60 cursor-pointer"
                >
                  {loadingMore && <Loader2 size={14} className="animate-spin" />}
                  Load More Reviews ({reviews.length} of {payload.totalMatching})
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Write Review Modal (linked directly to eligible orderItemId) */}
      {activeWriteItem && (
        <RateProductModal
          orderId={activeWriteItem.orderId}
          orderNumber={activeWriteItem.orderNumber}
          item={{
            id: activeWriteItem.orderItemId,
            productId: activeWriteItem.productId,
            slug: activeWriteItem.productSlug,
            title: activeWriteItem.productTitle,
            subtitle: `Size ${activeWriteItem.size} · ${activeWriteItem.colorName}`,
            sku: activeWriteItem.productId.toUpperCase(),
            size: activeWriteItem.size,
            colorName: activeWriteItem.colorName,
            quantity: 1,
            unitPriceInr: 0,
            discountInr: 0,
            lineTotalInr: 0,
            publicId: activeWriteItem.productImagePublicId,
            eligibleForReview: true,
          }}
          onClose={() => setActiveWriteItem(null)}
        />
      )}

      {/* Photo Lightbox */}
      {lightboxImage && (
        <div
          className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Customer review image preview"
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
              alt={lightboxImage.alt || productTitle}
              className="w-full max-h-[80vh] object-contain bg-[#0b1724]"
            />
          </div>
        </div>
      )}
    </section>
  );
};
