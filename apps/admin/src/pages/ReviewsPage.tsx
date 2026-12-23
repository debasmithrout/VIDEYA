import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  AlertTriangle,
  Camera,
  Flag,
  RefreshCcw,
  ShieldCheck,
} from 'lucide-react';
import {
  PageHeader,
  PermissionRequired,
} from '@/components/common/AdminPrimitives';
import {
  InlineFeedback,
  ModuleLoadingSkeleton,
  SearchField,
} from '@/components/common/CommercePrimitives';
import { ProductRatingInsightsTab } from '@/components/reviews/ProductRatingInsightsTab';
import { RatingDistributionChart } from '@/components/reviews/RatingDistributionChart';
import { ReviewDetailsDrawer } from '@/components/reviews/ReviewDetailsDrawer';
import { ReviewDirectoryTable } from '@/components/reviews/ReviewDirectoryTable';
import { ReviewImageLightbox } from '@/components/reviews/ReviewImageLightbox';
import {
  ModerationDialogState,
  ReviewModerationDialogs,
} from '@/components/reviews/ReviewModerationDialogs';
import { ReviewTrendChart } from '@/components/reviews/ReviewTrendChart';
import { ReviewsKpiCards } from '@/components/reviews/ReviewsKpiCards';
import { computeReviewAnalytics } from '@/components/reviews/reviewDisplayHelpers';
import { StyleGalleryModerationTab } from '@/components/reviews/StyleGalleryModerationTab';
import { V1_ADMIN_SCOPE } from '@/config/v1Scope';
import { ROLE_LABELS, useAdminAuth } from '@/context/AdminAuthContext';
import { useAdminStore } from '@/context/AdminStoreContext';
import { isDevFixtureModeEnabled } from '@/services/adminApiClient';
import {
  DevReviewAdminScenario,
  approveReview,
  deleteOfficialReviewResponse,
  dismissReviewReport,
  getAdminReviews,
  getProductReviewInsights,
  getReviewDetails,
  hideReview,
  rejectReview,
  restoreReview,
  submitOfficialReviewResponse,
  updateOfficialReviewResponse,
} from '@/services/reviewsService';
import type { AdminRole, GarmentCategory } from '@/types/admin';
import type {
  AdminProductReview,
  AdminReviewsQueryResult,
  ProductReviewInsights,
  ReviewDateRangePreset,
  ReviewFilters,
  ReviewMediaItem,
  ReviewModerationStatus,
  ReviewRejectionReason,
} from '@/types/reviews';

type ReviewsTab = 'queue' | 'reported' | 'insights' | 'gallery' | 'permissions';

const CATEGORY_OPTIONS: Array<{ value: 'all' | GarmentCategory; label: string }> = [
  { value: 'all', label: 'All Categories' },
  { value: 'tailoring', label: 'Tailoring' },
  { value: 'outerwear', label: 'Outerwear' },
  { value: 'trousers', label: 'Trousers' },
  { value: 'streetwear', label: 'Streetwear' },
  { value: 'knitwear', label: 'Knitwear' },
  { value: 'dresses', label: 'Dresses' },
  { value: 'accessories', label: 'Accessories' },
];

export function ReviewsPage() {
  return (
    <PermissionRequired permission="reviews:read">
      <ReviewsManagementContent />
    </PermissionRequired>
  );
}

export function ReviewsManagementContent() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { session, hasPermission } = useAdminAuth();
  const { products, recordReviewAuditLog } = useAdminStore();

  const canModerate = hasPermission('reviews:moderate');
  const canRespond = hasPermission('reviews:respond');
  const canViewPii = hasPermission('reviews:customer_pii');
  const canViewAnalytics = hasPermission('reviews:analytics');
  const canManagePerms = hasPermission('reviews:permissions_manage');
  const devFixturesActive = isDevFixtureModeEnabled();

  const [activeTab, setActiveTab] = useState<ReviewsTab>('queue');
  const [devScenario, setDevScenario] =
    useState<DevReviewAdminScenario>('with_reviews');

  const [search, setSearch] = useState(searchParams.get('q') ?? '');
  const [dateRange, setDateRange] = useState<ReviewDateRangePreset>('all');
  const [productFilter, setProductFilter] = useState<string>(
    searchParams.get('productId') ?? 'all'
  );
  const [customerFilter, setCustomerFilter] = useState<string>(
    searchParams.get('customerId') ?? 'all'
  );
  const [categoryFilter, setCategoryFilter] = useState<'all' | GarmentCategory>(
    'all'
  );
  const [ratingFilter, setRatingFilter] = useState<ReviewFilters['rating']>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | ReviewModerationStatus>(
    (searchParams.get('status') as 'all' | ReviewModerationStatus) || 'all'
  );
  const [withPhotosOnly, setWithPhotosOnly] = useState(false);
  const [verifiedOnly, setVerifiedOnly] = useState(false);
  const [sortOrder, setSortOrder] = useState<'newest' | 'oldest'>('newest');
  const [page, setPage] = useState(1);

  const [loading, setLoading] = useState(true);
  const [queryResult, setQueryResult] = useState<AdminReviewsQueryResult | null>(null);
  const [insights, setInsights] = useState<ProductReviewInsights[]>([]);
  const [insightsLoading, setInsightsLoading] = useState(false);
  const [insightsError, setInsightsError] = useState<string | null>(null);

  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [selectedReview, setSelectedReview] = useState<AdminProductReview | null>(
    null
  );
  const [dialogState, setDialogState] = useState<ModerationDialogState | null>(
    null
  );
  const [lightboxState, setLightboxState] = useState<{
    images: ReviewMediaItem[];
    index: number;
    productName: string;
  } | null>(null);
  const [mutationBusy, setMutationBusy] = useState(false);
  const [feedbackBanner, setFeedbackBanner] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);

  // Sync URL filter changes cleanly (from Products / Customers cross-links)
  useEffect(() => {
    const pId = searchParams.get('productId');
    const cId = searchParams.get('customerId');
    const st = searchParams.get('status') as 'all' | ReviewModerationStatus | null;
    const qParam = searchParams.get('q');
    if (pId) {
      setProductFilter(pId);
      setPage(1);
    }
    if (cId) {
      setCustomerFilter(cId);
      setPage(1);
    }
    if (st) {
      setStatusFilter(st);
      setPage(1);
    }
    if (qParam !== null) {
      setSearch(qParam);
      setPage(1);
    }
  }, [searchParams]);

  const serviceCtx = useMemo(
    () => ({
      role: session.role,
      actorId: session.adminId,
      actorName: session.name,
      canViewCustomerPii: canViewPii,
      devScenario,
    }),
    [session.role, session.adminId, session.name, canViewPii, devScenario]
  );

  const currentFilters: ReviewFilters = useMemo(
    () => ({
      search,
      dateRange,
      productId: productFilter,
      customerId: customerFilter,
      category: categoryFilter,
      rating: ratingFilter,
      status: activeTab === 'reported' ? 'reported' : statusFilter,
      reportedOnly: activeTab === 'reported',
      withPhotosOnly,
      verifiedOnly,
      sort: sortOrder,
      page,
      limit: 6,
    }),
    [
      search,
      dateRange,
      productFilter,
      customerFilter,
      categoryFilter,
      ratingFilter,
      activeTab,
      statusFilter,
      withPhotosOnly,
      verifiedOnly,
      sortOrder,
      page,
    ]
  );

  const loadData = useCallback(async () => {
    setLoading(true);
    const res = await getAdminReviews(currentFilters, serviceCtx);
    setQueryResult(res);
    setSelectedIds([]);
    setLoading(false);
  }, [currentFilters, serviceCtx]);

  const loadInsights = useCallback(async () => {
    if (!canViewAnalytics) return;
    setInsightsLoading(true);
    setInsightsError(null);
    const ins = await getProductReviewInsights(
      {
        category: categoryFilter,
        productId: productFilter,
        dateRange,
      },
      serviceCtx
    );
    setInsights(ins.insights);
    setInsightsError(
      ins.source === 'backend_offline'
        ? ins.backendMessage ?? 'Product review insights endpoint is unavailable.'
        : null
    );
    setInsightsLoading(false);
  }, [canViewAnalytics, categoryFilter, productFilter, dateRange, serviceCtx]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  useEffect(() => {
    if (activeTab === 'insights' && canViewAnalytics) {
      void loadInsights();
    }
  }, [activeTab, canViewAnalytics, loadInsights]);

  useEffect(() => {
    if (activeTab === 'insights' && !canViewAnalytics) setActiveTab('queue');
    if (activeTab === 'permissions' && !canManagePerms) setActiveTab('queue');
  }, [activeTab, canViewAnalytics, canManagePerms]);

  const refreshDetailAndQueue = async (reviewId?: string) => {
    await loadData();
    if (reviewId && selectedReview?.id === reviewId) {
      const detail = await getReviewDetails(reviewId, serviceCtx);
      if (detail.review) setSelectedReview(detail.review);
    }
  };

  const handleResetFilters = () => {
    setSearch('');
    setDateRange('all');
    setProductFilter('all');
    setCustomerFilter('all');
    setCategoryFilter('all');
    setRatingFilter('all');
    setStatusFilter('all');
    setWithPhotosOnly(false);
    setVerifiedOnly(false);
    setPage(1);
    setSearchParams({});
  };

  const logModerationInStore = (
    actionLabel: string,
    id: string,
    prevStatus?: string,
    nextStatus?: string
  ) => {
    if (!canModerate) return;
    try {
      recordReviewAuditLog(actionLabel, id, prevStatus, nextStatus);
    } catch {
      // Permission guard handled independently
    }
  };

  const handleConfirmApprove = async (ids: string[]) => {
    if (!canModerate || mutationBusy) return;
    setMutationBusy(true);
    try {
      let okCount = 0;
      let failMsg = '';
      for (const id of ids) {
        const current = reviews.find((r) => r.id === id);
        const res = await approveReview(id, serviceCtx);
        if (res.ok) {
          okCount += 1;
          logModerationInStore(
            'Review approved & published',
            id,
            current?.moderationStatus ?? 'pending',
            'published'
          );
        } else {
          failMsg = res.message;
        }
      }
      setDialogState(null);
      if (okCount === ids.length) {
        setFeedbackBanner({
          ok: true,
          message:
            ids.length > 1
              ? `Published ${okCount} selected reviews.`
              : `Review ${ids[0]} approved & published.`,
        });
      } else {
        setFeedbackBanner({
          ok: false,
          message:
            failMsg ||
            `Published ${okCount} of ${ids.length} reviews; remaining actions failed.`,
        });
      }
      await refreshDetailAndQueue(ids.length === 1 ? ids[0] : undefined);
    } finally {
      setMutationBusy(false);
    }
  };

  const handleConfirmReject = async (
    ids: string[],
    reason: ReviewRejectionReason,
    internalNote: string
  ) => {
    if (!canModerate || mutationBusy) return;
    setMutationBusy(true);
    try {
      let okCount = 0;
      let failMsg = '';
      for (const id of ids) {
        const res = await rejectReview(id, reason, internalNote, serviceCtx);
        if (res.ok) {
          okCount += 1;
          logModerationInStore(`Review rejected (${reason})`, id, undefined, 'rejected');
        } else {
          failMsg = res.message;
        }
      }
      setDialogState(null);
      setFeedbackBanner(
        okCount === ids.length
          ? {
              ok: true,
              message:
                ids.length > 1
                  ? `Rejected ${okCount} selected reviews (${reason}).`
                  : `Review ${ids[0]} rejected (${reason}) and logged in audit history.`,
            }
          : {
              ok: false,
              message: failMsg || 'Moderation rejection failed on server.',
            }
      );
      await refreshDetailAndQueue(ids.length === 1 ? ids[0] : undefined);
    } finally {
      setMutationBusy(false);
    }
  };

  const handleConfirmHide = async (id: string, reason: string) => {
    if (!canModerate || mutationBusy) return;
    setMutationBusy(true);
    try {
      const res = await hideReview(id, reason, serviceCtx);
      setDialogState(null);
      setFeedbackBanner({ ok: res.ok, message: res.message });
      if (res.ok) logModerationInStore(`Review hidden (${reason})`, id, 'published', 'hidden');
      await refreshDetailAndQueue(id);
    } finally {
      setMutationBusy(false);
    }
  };

  const handleConfirmRestore = async (id: string) => {
    if (!canModerate || mutationBusy) return;
    setMutationBusy(true);
    try {
      const res = await restoreReview(id, serviceCtx);
      setDialogState(null);
      setFeedbackBanner({ ok: res.ok, message: res.message });
      if (res.ok) logModerationInStore('Review restored to published', id, 'hidden', 'published');
      await refreshDetailAndQueue(id);
    } finally {
      setMutationBusy(false);
    }
  };

  const handleConfirmDismissReport = async (
    reportId: string,
    reviewId: string,
    reason: string
  ) => {
    if (!canModerate || mutationBusy) return;
    setMutationBusy(true);
    try {
      const res = await dismissReviewReport(reportId, reviewId, reason, serviceCtx);
      setDialogState(null);
      setFeedbackBanner({ ok: res.ok, message: res.message });
      if (res.ok) {
        logModerationInStore(`Report ${reportId} dismissed`, reviewId, 'reported', 'published');
      }
      await refreshDetailAndQueue(reviewId);
    } finally {
      setMutationBusy(false);
    }
  };

  const handleSubmitOfficialResponse = async (reviewId: string, message: string) => {
    if (!canRespond || mutationBusy) return false;
    setMutationBusy(true);
    try {
      const res = await submitOfficialReviewResponse(reviewId, message, serviceCtx);
      setFeedbackBanner({ ok: res.ok, message: res.message });
      if (res.ok) await refreshDetailAndQueue(reviewId);
      return res.ok;
    } finally {
      setMutationBusy(false);
    }
  };

  const handleUpdateOfficialResponse = async (
    responseId: string,
    reviewId: string,
    message: string
  ) => {
    if (!canRespond || mutationBusy) return false;
    setMutationBusy(true);
    try {
      const res = await updateOfficialReviewResponse(
        responseId,
        reviewId,
        message,
        serviceCtx
      );
      setFeedbackBanner({ ok: res.ok, message: res.message });
      if (res.ok) await refreshDetailAndQueue(reviewId);
      return res.ok;
    } finally {
      setMutationBusy(false);
    }
  };

  const handleDeleteOfficialResponse = async (
    responseId: string,
    reviewId: string
  ) => {
    if (!canRespond || mutationBusy) return false;
    setMutationBusy(true);
    try {
      const res = await deleteOfficialReviewResponse(
        responseId,
        reviewId,
        serviceCtx
      );
      setFeedbackBanner({ ok: res.ok, message: res.message });
      if (res.ok) await refreshDetailAndQueue(reviewId);
      return res.ok;
    } finally {
      setMutationBusy(false);
    }
  };

  const isOffline = queryResult?.source === 'backend_offline';
  const summary = queryResult?.summary;
  const reviews = queryResult?.reviews ?? [];
  const pagination = queryResult?.pagination ?? {
    page: 1,
    limit: 6,
    total: 0,
    totalPages: 1,
  };
  const pendingRows = reviews.filter(
    (r) => r.moderationStatus === 'pending' || r.moderationStatus === 'reported'
  );

  const analytics = useMemo(
    () => computeReviewAnalytics(reviews, summary),
    [reviews, summary]
  );

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="COMMERCE OPERATIONS · REVIEWS & SOCIAL PROOF"
        title="Reviews & Ratings"
        description="Inspect verified purchase submissions, moderate reported feedback, audit uploaded customer photos, and publish official VIDEYA responses."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {(import.meta.env.DEV || __VIDEYA_PREVIEW_DEMO__) && devFixturesActive && (
              <div
                className="inline-flex items-center gap-1 p-1 rounded-[10px] bg-white border border-[#E2E8F0]"
                role="group"
                aria-label="Dev review scenario selector"
              >
                {(
                  [
                    { id: 'with_reviews', label: 'Preview Queue' },
                    { id: 'empty', label: 'Empty State' },
                    { id: 'api_offline', label: 'API Offline' },
                    { id: 'failing_mutation', label: 'Fail Mutation' },
                  ] as const
                ).map((mode) => (
                  <button
                    key={mode.id}
                    type="button"
                    onClick={() => {
                      setPage(1);
                      setDevScenario(mode.id);
                    }}
                    className={`px-2.5 py-1 text-[11px] font-medium rounded-[6px] cursor-pointer transition-colors ${
                      devScenario === mode.id
                        ? 'bg-[#101820] text-white'
                        : 'text-[#64748B] hover:text-[#111827] hover:bg-[#F8FAFC]'
                    }`}
                  >
                    {mode.label}
                  </button>
                ))}
              </div>
            )}

            <button
              type="button"
              onClick={() => void loadData()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[8px] bg-[#101820] hover:bg-[#0A84FF] text-white text-xs font-semibold transition-colors cursor-pointer"
            >
              <RefreshCcw className="w-3.5 h-3.5" /> Refresh
            </button>
          </div>
        }
      />

      {(import.meta.env.DEV || __VIDEYA_PREVIEW_DEMO__) && devFixturesActive && (
        <div data-testid="admin-reviews-dev-banner">
          <InlineFeedback
            tone="info"
            message={`DEMO / MOCK PREVIEW DATA — Scenario "${devScenario}" (Role: ${session.role}). Production reads and moderations use /api/v1/admin/reviews.`}
          />
        </div>
      )}

      {(productFilter !== 'all' || customerFilter !== 'all') && (
        <div className="px-4 py-2.5 rounded-[10px] bg-[#101820] text-white flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-mono text-[11px] uppercase tracking-wider">
            Active Context Filter:{' '}
            {productFilter !== 'all' && `Product=${productFilter} `}
            {customerFilter !== 'all' && `Customer=${customerFilter}`}
          </span>
          <button
            type="button"
            onClick={handleResetFilters}
            className="px-2.5 py-1 rounded-[6px] bg-[#0A84FF] text-white text-[11px] font-semibold cursor-pointer"
          >
            Clear Cross-Filter
          </button>
        </div>
      )}

      {feedbackBanner && (
        <div data-testid="admin-review-feedback-banner">
          <InlineFeedback
            tone={feedbackBanner.ok ? 'success' : 'error'}
            message={feedbackBanner.message}
            onDismiss={() => setFeedbackBanner(null)}
          />
        </div>
      )}

      {/* KPI Summary Cards */}
      <ReviewsKpiCards
        summary={summary}
        verifiedInView={analytics.verifiedCountInView}
        loadedCount={reviews.length}
        loading={loading}
        errorMessage={isOffline ? queryResult?.backendMessage ?? 'Reviews API unavailable' : null}
      />

      {/* Analytics Visuals (only when live or fixtures returned cleanly) */}
      {!loading && !isOffline && (activeTab === 'queue' || activeTab === 'reported') && (
        <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <RatingDistributionChart
            buckets={analytics.ratingDistribution}
            activeRating={ratingFilter}
            verifiedCountInView={analytics.verifiedCountInView}
            unverifiedCountInView={analytics.unverifiedCountInView}
            scopeLabel={analytics.scopeLabel}
            onSelectRating={(next) => {
              setPage(1);
              setRatingFilter(next);
            }}
          />
          <ReviewTrendChart
            trend={analytics.volumeTrend}
            scopeLabel={analytics.scopeLabel}
          />
        </section>
      )}

      {/* Module Tabs */}
      <div
        className="flex flex-wrap items-center gap-2 border-b border-[#E2E8F0] pb-3"
        role="tablist"
        aria-label="Review management sections"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'queue'}
          onClick={() => {
            setPage(1);
            setActiveTab('queue');
          }}
          className={`px-4 py-2 rounded-[8px] border text-xs font-semibold cursor-pointer transition-colors ${
            activeTab === 'queue'
              ? 'bg-[#101820] text-white border-[#101820]'
              : 'bg-white text-[#475569] border-[#E2E8F0] hover:border-[#94A3B8] hover:text-[#111827]'
          }`}
        >
          Moderation Queue
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'reported'}
          onClick={() => {
            setPage(1);
            setActiveTab('reported');
          }}
          className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-[8px] border text-xs font-semibold cursor-pointer transition-colors ${
            activeTab === 'reported'
              ? 'bg-[#DC2626] text-white border-[#DC2626]'
              : 'bg-white text-[#475569] border-[#E2E8F0] hover:border-[#DC2626] hover:text-[#DC2626]'
          }`}
        >
          <Flag className="w-3.5 h-3.5" />
          Reported Reviews ({summary?.reportedReviews ?? 0})
        </button>

        {canViewAnalytics && (
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'insights'}
            onClick={() => setActiveTab('insights')}
            className={`px-4 py-2 rounded-[8px] border text-xs font-semibold cursor-pointer transition-colors ${
              activeTab === 'insights'
                ? 'bg-[#0A84FF] text-white border-[#0A84FF]'
                : 'bg-white text-[#475569] border-[#E2E8F0] hover:border-[#0A84FF] hover:text-[#0A84FF]'
            }`}
          >
            Product Rating Insights
          </button>
        )}

        {V1_ADMIN_SCOPE.enableStyleGalleryModeration && (
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'gallery'}
            onClick={() => setActiveTab('gallery')}
            className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-[8px] border text-xs font-semibold cursor-pointer ${
              activeTab === 'gallery'
                ? 'bg-[#101820] text-white border-[#101820]'
                : 'bg-white text-[#475569] border-[#E2E8F0]'
            }`}
          >
            <Camera className="w-3.5 h-3.5" />
            Style Gallery
          </button>
        )}

        {canManagePerms && (
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'permissions'}
            onClick={() => setActiveTab('permissions')}
            className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-[8px] border text-xs font-semibold cursor-pointer transition-colors ${
              activeTab === 'permissions'
                ? 'bg-[#101820] text-white border-[#101820]'
                : 'bg-white text-[#475569] border-[#E2E8F0] hover:border-[#94A3B8] hover:text-[#111827]'
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            Moderation Permissions (Owner)
          </button>
        )}
      </div>

      {/* Filters Toolbar */}
      {activeTab !== 'permissions' && activeTab !== 'gallery' && (
        <div className="admin-card p-4 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5">
            {activeTab !== 'insights' && (
              <SearchField
                value={search}
                onChange={(val) => {
                  setPage(1);
                  setSearch(val);
                }}
                placeholder="Search customer, product, review ID, or order #..."
                ariaLabel="Search reviews"
                className="sm:col-span-2"
              />
            )}

            <select
              aria-label="Filter by date range"
              value={dateRange}
              onChange={(e) => {
                setPage(1);
                setDateRange(e.target.value as ReviewDateRangePreset);
              }}
              className="px-3 py-2 border border-[#E2E8F0] bg-white text-xs font-medium text-[#111827] rounded-[8px] focus:outline-none focus:border-[#0A84FF]"
            >
              <option value="all">All Dates</option>
              <option value="today">Today (IST)</option>
              <option value="last_7_days">Last 7 Days</option>
              <option value="last_30_days">Last 30 Days</option>
            </select>

            <select
              aria-label="Filter by product"
              value={productFilter}
              onChange={(e) => {
                setPage(1);
                setProductFilter(e.target.value);
              }}
              className="px-3 py-2 border border-[#E2E8F0] bg-white text-xs font-medium text-[#111827] rounded-[8px] focus:outline-none focus:border-[#0A84FF]"
            >
              <option value="all">All Products</option>
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by category"
              value={categoryFilter}
              onChange={(e) => {
                setPage(1);
                setCategoryFilter(e.target.value as 'all' | GarmentCategory);
              }}
              className="px-3 py-2 border border-[#E2E8F0] bg-white text-xs font-medium text-[#111827] rounded-[8px] focus:outline-none focus:border-[#0A84FF]"
            >
              {CATEGORY_OPTIONS.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </select>

            {activeTab !== 'insights' && (
              <select
                aria-label="Filter by star rating"
                value={ratingFilter}
                onChange={(e) => {
                  setPage(1);
                  setRatingFilter(e.target.value as ReviewFilters['rating']);
                }}
                className="px-3 py-2 border border-[#E2E8F0] bg-white text-xs font-medium text-[#111827] rounded-[8px] focus:outline-none focus:border-[#0A84FF]"
              >
                <option value="all">All Star Ratings</option>
                <option value="5">5 Stars Only</option>
                <option value="4">4 Stars Only</option>
                <option value="3">3 Stars Only</option>
                <option value="2">2 Stars Only</option>
                <option value="1">1 Star Only</option>
              </select>
            )}
          </div>

          {activeTab !== 'insights' && (
            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <div className="flex flex-wrap items-center gap-2">
                {activeTab !== 'reported' && (
                  <select
                    aria-label="Filter by moderation status"
                    value={statusFilter}
                    onChange={(e) => {
                      setPage(1);
                      setStatusFilter(
                        e.target.value as 'all' | ReviewModerationStatus
                      );
                    }}
                    className="px-3 py-1.5 border border-[#E2E8F0] bg-white text-xs font-medium text-[#111827] rounded-[8px]"
                  >
                    <option value="all">All Moderation Statuses</option>
                    <option value="pending">Pending Moderation</option>
                    <option value="published">Published</option>
                    <option value="reported">Reported</option>
                    <option value="rejected">Rejected</option>
                    <option value="hidden">Hidden</option>
                  </select>
                )}

                <button
                  type="button"
                  aria-pressed={withPhotosOnly}
                  onClick={() => {
                    setPage(1);
                    setWithPhotosOnly((v) => !v);
                  }}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-[8px] border cursor-pointer transition-colors ${
                    withPhotosOnly
                      ? 'bg-[#0A84FF] text-white border-[#0A84FF]'
                      : 'bg-white text-[#475569] border-[#E2E8F0] hover:text-[#111827]'
                  }`}
                >
                  <Camera className="w-3.5 h-3.5" /> With Photos
                </button>

                {summary?.trustedVerificationAvailable && (
                  <button
                    type="button"
                    aria-pressed={verifiedOnly}
                    onClick={() => {
                      setPage(1);
                      setVerifiedOnly((v) => !v);
                    }}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-[8px] border cursor-pointer transition-colors ${
                      verifiedOnly
                        ? 'bg-[#16A34A] text-white border-[#16A34A]'
                        : 'bg-white text-[#475569] border-[#E2E8F0] hover:text-[#111827]'
                    }`}
                  >
                    <ShieldCheck className="w-3.5 h-3.5" /> Verified Purchases Only
                  </button>
                )}
              </div>

              <div className="flex items-center gap-2">
                <select
                  aria-label="Sort reviews"
                  value={sortOrder}
                  onChange={(e) => {
                    setPage(1);
                    setSortOrder(e.target.value as 'newest' | 'oldest');
                  }}
                  className="px-3 py-1.5 border border-[#E2E8F0] bg-white text-xs font-medium text-[#111827] rounded-[8px]"
                >
                  <option value="newest">Sort: Newest First</option>
                  <option value="oldest">Sort: Oldest First</option>
                </select>
                <button
                  type="button"
                  onClick={handleResetFilters}
                  className="px-3 py-1.5 text-xs font-medium text-[#64748B] hover:text-[#111827] cursor-pointer"
                >
                  Reset
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Tab Body */}
      {activeTab === 'permissions' && canManagePerms ? (
        <div
          data-testid="moderation-permissions-matrix"
          className="admin-card overflow-hidden"
        >
          <div className="px-5 py-4 border-b border-[#E2E8F0] flex flex-wrap items-center justify-between gap-3">
            <div>
              <span className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[#0A84FF]">
                Owner Governance
              </span>
              <h2 className="text-base font-bold text-[#111827] mt-0.5">
                Review Moderation RBAC Policy Matrix
              </h2>
            </div>
            <Link
              to="/staff"
              className="px-3.5 py-2 rounded-[8px] border border-[#E2E8F0] text-xs font-semibold text-[#111827] hover:border-[#0A84FF] hover:text-[#0A84FF]"
            >
              Manage Staff Roles
            </Link>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F8FAFC] border-b border-[#E2E8F0] font-mono text-[11px] uppercase text-[#64748B]">
                <tr>
                  <th className="py-3 px-4">Role</th>
                  <th className="py-3 px-3">View Reviews</th>
                  <th className="py-3 px-3">Approve / Reject / Hide</th>
                  <th className="py-3 px-3">Official Response</th>
                  <th className="py-3 px-3">Full Customer Email</th>
                  <th className="py-3 px-4">Audit History</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9]">
                {(Object.keys(ROLE_LABELS) as AdminRole[]).map((rk) => (
                  <tr key={rk} className="hover:bg-[#F8FAFC]">
                    <td className="py-3 px-4 font-mono font-bold text-[#111827]">
                      {rk}
                    </td>
                    <td className="py-3 px-3">
                      {rk === 'INVENTORY_STAFF'
                        ? 'Denied by default'
                        : rk === 'ORDER_STAFF'
                          ? 'Limited (View Only)'
                          : 'Yes'}
                    </td>
                    <td className="py-3 px-3">
                      {rk === 'OWNER' || rk === 'MANAGER' || rk === 'CONTENT_STAFF'
                        ? 'Yes'
                        : 'No'}
                    </td>
                    <td className="py-3 px-3">
                      {rk === 'OWNER' || rk === 'MANAGER' || rk === 'CONTENT_STAFF'
                        ? 'Yes'
                        : 'No'}
                    </td>
                    <td className="py-3 px-3">
                      {rk === 'OWNER'
                        ? 'Full Email'
                        : rk === 'INVENTORY_STAFF'
                          ? 'No'
                          : 'Masked Only'}
                    </td>
                    <td className="py-3 px-4">
                      {rk === 'OWNER' || rk === 'MANAGER' || rk === 'CONTENT_STAFF'
                        ? 'Yes'
                        : 'No'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : V1_ADMIN_SCOPE.enableStyleGalleryModeration && activeTab === 'gallery' ? (
        <StyleGalleryModerationTab canModerate={canModerate} />
      ) : activeTab === 'insights' && canViewAnalytics ? (
        insightsError ? (
          <div
            data-testid="admin-reviews-insights-offline"
            className="admin-card border-[#DC2626]/30 p-6 space-y-3"
          >
            <div className="flex items-start gap-2.5 text-sm text-[#111827]">
              <AlertTriangle className="w-5 h-5 text-[#DC2626] shrink-0 mt-0.5" />
              <div>
                <p className="font-bold">Product Review Insights Unavailable</p>
                <p className="text-xs text-[#64748B] mt-1">{insightsError}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void loadInsights()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-[8px] bg-[#101820] hover:bg-[#0A84FF] text-white text-xs font-semibold cursor-pointer"
            >
              <RefreshCcw className="w-3.5 h-3.5" /> Retry
            </button>
          </div>
        ) : (
          <ProductRatingInsightsTab
            insights={insights}
            loading={insightsLoading}
            onFilterByProduct={(prodId) => {
              setProductFilter(prodId);
              setActiveTab('queue');
              setPage(1);
            }}
          />
        )
      ) : loading ? (
        <ModuleLoadingSkeleton rows={5} />
      ) : isOffline ? (
        <div
          data-testid="admin-reviews-offline"
          className="admin-card border-[#DC2626]/30 p-8 text-center space-y-3"
        >
          <AlertCircle className="w-7 h-7 text-[#DC2626] mx-auto" />
          <h2 className="text-base font-bold text-[#111827]">
            {queryResult?.errorCategory === 'session_expired'
              ? 'Admin Session Expired (401)'
              : queryResult?.errorCategory === 'forbidden'
                ? 'Reviews Access Restricted (403)'
                : queryResult?.errorCategory === 'server'
                  ? `Reviews Server Error (${queryResult.httpStatus ?? 500})`
                  : 'Reviews Moderation API Unavailable'}
          </h2>
          <p className="text-xs text-[#64748B] max-w-md mx-auto">
            {queryResult?.backendMessage ??
              'Unable to connect to /api/v1/admin/reviews. Retry once the backend API is live.'}
          </p>
          {queryResult?.errorCategory === 'session_expired' ? (
            <Link
              to="/login"
              className="inline-flex items-center gap-2 px-4 py-2 rounded-[8px] bg-[#DC2626] text-white text-xs font-semibold"
            >
              Sign In Again
            </Link>
          ) : (
            <button
              type="button"
              onClick={() => void loadData()}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-[8px] bg-[#101820] hover:bg-[#0A84FF] text-white text-xs font-semibold cursor-pointer"
            >
              <RefreshCcw className="w-3.5 h-3.5" /> Retry Connection
            </button>
          )}
        </div>
      ) : (
        <ReviewDirectoryTable
          reviews={reviews}
          pagination={pagination}
          canModerate={canModerate}
          selectedIds={selectedIds}
          onToggleSelect={(id, checked) => {
            if (checked) {
              setSelectedIds((prev) => [...prev, id]);
            } else {
              setSelectedIds((prev) => prev.filter((x) => x !== id));
            }
          }}
          onToggleSelectAllPending={(checked) => {
            if (checked) {
              setSelectedIds(pendingRows.map((r) => r.id));
            } else {
              setSelectedIds([]);
            }
          }}
          onClearSelection={() => setSelectedIds([])}
          onInspectReview={(rev) => setSelectedReview(rev)}
          onOpenLightbox={(images, index, productName) =>
            setLightboxState({ images, index, productName })
          }
          onRequestDialog={(dlg) => setDialogState(dlg)}
          onPageChange={(nextPage) => setPage(nextPage)}
          onResetFilters={handleResetFilters}
        />
      )}

      {/* Details Drawer */}
      {selectedReview && (
        <ReviewDetailsDrawer
          review={selectedReview}
          canModerate={canModerate}
          canRespond={canRespond}
          canViewPii={canViewPii}
          canViewHistory={canModerate}
          mutationBusy={mutationBusy}
          onClose={() => setSelectedReview(null)}
          onOpenLightbox={(imgs, idx, title) =>
            setLightboxState({ images: imgs, index: idx, productName: title })
          }
          onRequestDialog={(dlg) => setDialogState(dlg)}
          onSubmitResponse={handleSubmitOfficialResponse}
          onUpdateResponse={handleUpdateOfficialResponse}
          onDeleteResponse={handleDeleteOfficialResponse}
        />
      )}

      {/* Moderation Confirmation Dialog */}
      {dialogState && (
        <ReviewModerationDialogs
          dialog={dialogState}
          submitting={mutationBusy}
          onCancel={() => setDialogState(null)}
          onConfirmApprove={handleConfirmApprove}
          onConfirmReject={handleConfirmReject}
          onConfirmHide={handleConfirmHide}
          onConfirmRestore={handleConfirmRestore}
          onConfirmDismissReport={handleConfirmDismissReport}
        />
      )}

      {/* Media Lightbox */}
      {lightboxState && (
        <ReviewImageLightbox
          images={lightboxState.images}
          initialIndex={lightboxState.index}
          productName={lightboxState.productName}
          onClose={() => setLightboxState(null)}
        />
      )}
    </div>
  );
}
