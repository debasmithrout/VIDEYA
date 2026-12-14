import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  AlertTriangle,
  Camera,
  CheckCircle2,
  Eye,
  Flag,
  Layers,
  MessageSquareQuote,
  RefreshCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Star,
} from 'lucide-react';
import {
  EmptyState,
  PageHeader,
  PermissionRequired,
  StatCard,
  StatusBadge,
} from '@/components/common/AdminPrimitives';
import { ProductRatingInsightsTab } from '@/components/reviews/ProductRatingInsightsTab';
import { ReviewDetailsDrawer } from '@/components/reviews/ReviewDetailsDrawer';
import { StyleGalleryModerationTab } from '@/components/reviews/StyleGalleryModerationTab';
import { ReviewImageLightbox } from '@/components/reviews/ReviewImageLightbox';
import {
  ModerationDialogState,
  ReviewModerationDialogs,
} from '@/components/reviews/ReviewModerationDialogs';
import {
  ReviewModerationBadge,
  ReviewStarMeter,
  formatReviewIstDate,
} from '@/components/reviews/ReviewPrimitives';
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

  // If role drops permissions dynamically (Dev Role switcher), guard restricted tabs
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
          message: failMsg || `Published ${okCount} of ${ids.length} reviews; remaining actions failed.`,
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
          logModerationInStore(
            `Review rejected (${reason})`,
            id,
            undefined,
            'rejected'
          );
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
  const allSelectableChecked =
    pendingRows.length > 0 && pendingRows.every((r) => selectedIds.includes(r.id));

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="MODERATION & SOCIAL PROOF INTELLIGENCE"
        title="Reviews & Ratings"
        description="Inspect verified purchase submissions, moderate reported feedback, audit review media, and post official atelier responses."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {(import.meta.env.DEV || __VIDEYA_PREVIEW_DEMO__) && devFixturesActive && (
              <div
                className="inline-flex items-center gap-1 p-1 rounded-sharp bg-white border border-[var(--border-strong)]"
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
                    className={`px-2.5 py-1 font-mono text-[10px] uppercase tracking-wider rounded-sharp cursor-pointer transition-colors ${
                      devScenario === mode.id
                        ? 'bg-[#134371] text-white'
                        : 'text-[#134371] hover:bg-[#D8E2EB]/50'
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
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white border border-[var(--border-strong)] hover:border-[#DB0D75] text-[#134371] font-mono text-[11px] font-semibold uppercase rounded-sharp cursor-pointer"
            >
              <RefreshCcw className="w-3.5 h-3.5" /> Refresh
            </button>
          </div>
        }
      />

      {/* Explicit Dev / Mock Preview Banner */}
      {(import.meta.env.DEV || __VIDEYA_PREVIEW_DEMO__) && devFixturesActive && (
        <div
          data-testid="admin-reviews-dev-banner"
          className="px-4 py-2.5 rounded-arch bg-white border border-[#134371]/30 flex flex-wrap items-center justify-between gap-2 text-xs text-[#134371]"
        >
          <div className="flex items-start gap-2 min-w-0 flex-1 font-mono text-[11px] uppercase tracking-wider">
            <Sparkles className="w-4 h-4 text-[#DB0D75] shrink-0 mt-0.5" />
            <span className="min-w-0 break-words">
              <strong>DEMO / MOCK PREVIEW DATA</strong> — Displaying local review fixtures for scenario{' '}
              <code>{devScenario}</code>. Production requires live{' '}
              <code className="break-all">/api/v1/admin/reviews</code> endpoints.
            </span>
          </div>
          <span className="font-mono text-[11px] shrink-0">
            Active Role: <strong>{session.role}</strong>
          </span>
        </div>
      )}

      {/* Active Cross-Module Filter Pill Notice */}
      {(productFilter !== 'all' || customerFilter !== 'all') && (
        <div className="px-4 py-2.5 rounded-arch bg-[#134371] text-white flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-mono text-[11px] uppercase tracking-wider">
            Active Context Filter:{' '}
            {productFilter !== 'all' && `Product=${productFilter} `}
            {customerFilter !== 'all' && `Customer=${customerFilter}`}
          </span>
          <button
            type="button"
            onClick={handleResetFilters}
            className="px-2.5 py-1 bg-[#DB0D75] text-white font-mono text-[10px] uppercase rounded-sharp cursor-pointer"
          >
            Clear Cross-Filter
          </button>
        </div>
      )}

      {/* Mutation Toast / Feedback */}
      {feedbackBanner && (
        <div
          role={feedbackBanner.ok ? 'status' : 'alert'}
          data-testid="admin-review-feedback-banner"
          className={`px-4 py-3 rounded-arch border-l-4 flex items-center justify-between gap-3 text-xs bg-white ${
            feedbackBanner.ok
              ? 'border-l-[#134371] text-[#134371]'
              : 'border-l-[#DB0D75] text-[#9D174D]'
          }`}
        >
          <span className="font-medium">{feedbackBanner.message}</span>
          <button
            type="button"
            onClick={() => setFeedbackBanner(null)}
            className="font-mono text-[10px] uppercase underline cursor-pointer shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* 7 KPI Summary Cards */}
      <section
        aria-label="Review dashboard summary"
        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7 gap-3"
      >
        <StatCard
          label="Total Reviews"
          value={summary ? summary.totalReviews : '—'}
          icon={<MessageSquareQuote className="w-4 h-4" />}
        />
        <StatCard
          label="Published"
          value={summary ? summary.publishedReviews : '—'}
          icon={<CheckCircle2 className="w-4 h-4" />}
        />
        <StatCard
          label="Pending Queue"
          value={summary ? summary.pendingModeration : '—'}
          accent={Boolean(summary && summary.pendingModeration > 0)}
          icon={<Layers className="w-4 h-4" />}
        />
        <StatCard
          label="Rejected"
          value={summary ? summary.rejectedReviews : '—'}
          icon={<ShieldAlert className="w-4 h-4" />}
        />
        <StatCard
          label="Reported"
          value={summary ? summary.reportedReviews : '—'}
          accent={Boolean(summary && summary.reportedReviews > 0)}
          icon={<Flag className="w-4 h-4" />}
        />
        <StatCard
          label="Avg Rating"
          value={
            summary?.averageProductRating !== null &&
            summary?.averageProductRating !== undefined
              ? `${summary.averageProductRating.toFixed(1)} / 5`
              : '—'
          }
          icon={<Star className="w-4 h-4" />}
        />
        <StatCard
          label="With Photos"
          value={summary ? summary.reviewsWithPhotos : '—'}
          icon={<Camera className="w-4 h-4" />}
        />
      </section>

      {/* Module Tabs */}
      <div
        className="flex flex-wrap items-center gap-2 border-b border-[var(--border-subtle)] pb-3"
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
          className={`px-4 py-2 font-mono text-[11px] font-semibold uppercase tracking-[0.12em] rounded-sharp border cursor-pointer ${
            activeTab === 'queue'
              ? 'bg-[#134371] text-white border-[#134371]'
              : 'bg-white text-[#134371] border-[var(--border-strong)] hover:border-[#DB0D75]'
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
          className={`inline-flex items-center gap-1.5 px-4 py-2 font-mono text-[11px] font-semibold uppercase tracking-[0.12em] rounded-sharp border cursor-pointer ${
            activeTab === 'reported'
              ? 'bg-[#DB0D75] text-white border-[#DB0D75]'
              : 'bg-white text-[#134371] border-[var(--border-strong)] hover:border-[#DB0D75]'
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
            className={`px-4 py-2 font-mono text-[11px] font-semibold uppercase tracking-[0.12em] rounded-sharp border cursor-pointer ${
              activeTab === 'insights'
                ? 'bg-[#134371] text-white border-[#134371]'
                : 'bg-white text-[#134371] border-[var(--border-strong)] hover:border-[#DB0D75]'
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
            className={`inline-flex items-center gap-1.5 px-4 py-2 font-mono text-[11px] font-semibold uppercase tracking-[0.12em] rounded-sharp border cursor-pointer ${
              activeTab === 'gallery'
                ? 'bg-[#134371] text-white border-[#134371]'
                : 'bg-white text-[#134371] border-[var(--border-strong)] hover:border-[#DB0D75]'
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
            className={`inline-flex items-center gap-1.5 px-4 py-2 font-mono text-[11px] font-semibold uppercase tracking-[0.12em] rounded-sharp border cursor-pointer ${
              activeTab === 'permissions'
                ? 'bg-[#134371] text-white border-[#134371]'
                : 'bg-white text-[#134371] border-[var(--border-strong)] hover:border-[#DB0D75]'
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            Moderation Permissions (Owner)
          </button>
        )}
      </div>

      {/* Filters Toolbar (Queue, Reported & Insights) */}
      {activeTab !== 'permissions' && activeTab !== 'gallery' && (
        <div className="bg-white border border-[var(--border-subtle)] rounded-arch p-4 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5">
            {activeTab !== 'insights' && (
              <div className="sm:col-span-2 flex items-center gap-2 border border-[var(--border-strong)] px-3 py-2 rounded-sharp">
                <Search className="w-3.5 h-3.5 text-[#134371] shrink-0" />
                <input
                  type="search"
                  value={search}
                  onChange={(e) => {
                    setPage(1);
                    setSearch(e.target.value);
                  }}
                  placeholder="Search customer, product, review ID, or order #..."
                  aria-label="Search reviews"
                  className="w-full text-xs bg-transparent focus:outline-none"
                />
              </div>
            )}

            <select
              aria-label="Filter by date range"
              value={dateRange}
              onChange={(e) => {
                setPage(1);
                setDateRange(e.target.value as ReviewDateRangePreset);
              }}
              className="px-3 py-2 border border-[var(--border-subtle)] bg-white text-xs font-mono rounded-sharp"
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
              className="px-3 py-2 border border-[var(--border-subtle)] bg-white text-xs font-mono rounded-sharp"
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
              className="px-3 py-2 border border-[var(--border-subtle)] bg-white text-xs font-mono rounded-sharp"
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
                className="px-3 py-2 border border-[var(--border-subtle)] bg-white text-xs font-mono rounded-sharp"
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
                    className="px-3 py-1.5 border border-[var(--border-subtle)] bg-white text-xs font-mono rounded-sharp"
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
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-mono rounded-sharp border cursor-pointer ${
                    withPhotosOnly
                      ? 'bg-[#134371] text-white border-[#134371]'
                      : 'bg-white text-[#134371] border-[var(--border-subtle)]'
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
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-mono rounded-sharp border cursor-pointer ${
                      verifiedOnly
                        ? 'bg-[#134371] text-white border-[#134371]'
                        : 'bg-white text-[#134371] border-[var(--border-subtle)]'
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
                  className="px-3 py-1.5 border border-[var(--border-subtle)] bg-white text-xs font-mono rounded-sharp"
                >
                  <option value="newest">Sort: Newest First</option>
                  <option value="oldest">Sort: Oldest First</option>
                </select>
                <button
                  type="button"
                  onClick={handleResetFilters}
                  className="px-3 py-1.5 text-[11px] font-mono uppercase text-[var(--ink-muted)] hover:text-[#DB0D75] cursor-pointer"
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
          className="bg-white border border-[var(--border-subtle)] rounded-arch overflow-hidden card-elevation"
        >
          <div className="px-5 py-4 border-b border-[var(--border-subtle)] flex items-center justify-between gap-3">
            <div>
              <span className="eyebrow-label text-[#DB0D75] font-semibold">
                OWNER GOVERNANCE
              </span>
              <h2 className="text-base font-bold text-[#134371] uppercase mt-0.5">
                Review Moderation RBAC Policy Matrix
              </h2>
            </div>
            <Link
              to="/staff"
              className="px-3 py-1.5 border border-[#134371] text-[#134371] font-mono text-[10px] uppercase rounded-sharp hover:bg-[#134371] hover:text-white"
            >
              Manage Staff Roles
            </Link>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#134371] text-white font-mono text-[10px] uppercase">
                <tr>
                  <th className="py-3 px-4">Role</th>
                  <th className="py-3 px-3">View Reviews</th>
                  <th className="py-3 px-3">Approve / Reject / Hide</th>
                  <th className="py-3 px-3">Official Response</th>
                  <th className="py-3 px-3">Full Customer Email</th>
                  <th className="py-3 px-4">Audit History</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {(Object.keys(ROLE_LABELS) as AdminRole[]).map((rk) => (
                  <tr key={rk} className="hover:bg-[#D8E2EB]/20">
                    <td className="py-3 px-4 font-mono font-bold text-[#134371]">
                      {rk}
                    </td>
                    <td className="py-3 px-3">
                      {rk === 'INVENTORY_STAFF' ? 'Denied by default' : rk === 'ORDER_STAFF' ? 'Limited (View Only)' : 'Yes'}
                    </td>
                    <td className="py-3 px-3">
                      {rk === 'OWNER' || rk === 'MANAGER' || rk === 'CONTENT_STAFF' ? 'Yes' : 'No'}
                    </td>
                    <td className="py-3 px-3">
                      {rk === 'OWNER' || rk === 'MANAGER' || rk === 'CONTENT_STAFF' ? 'Yes' : 'No'}
                    </td>
                    <td className="py-3 px-3">
                      {rk === 'OWNER' ? 'Full Email' : rk === 'INVENTORY_STAFF' ? 'No' : 'Masked Only'}
                    </td>
                    <td className="py-3 px-4">
                      {rk === 'OWNER' || rk === 'MANAGER' || rk === 'CONTENT_STAFF' ? 'Yes' : 'No'}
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
            className="bg-white border border-l-4 border-l-[#DB0D75] border-[var(--border-strong)] rounded-arch p-6 space-y-3"
          >
            <div className="flex items-start gap-2.5 text-sm text-[#134371]">
              <AlertTriangle className="w-5 h-5 text-[#DB0D75] shrink-0 mt-0.5" />
              <div>
                <p className="font-bold">Product Review Insights Unavailable</p>
                <p className="text-xs text-[var(--ink-secondary)] mt-1">{insightsError}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void loadInsights()}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#134371] text-white font-mono text-xs uppercase rounded-sharp cursor-pointer"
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
        <div className="space-y-3">
          {[1, 2, 3].map((n) => (
            <div
              key={n}
              className="h-24 bg-white border border-[var(--border-subtle)] rounded-arch animate-pulse"
            />
          ))}
        </div>
      ) : queryResult?.source === 'backend_offline' ? (
        <div
          data-testid="admin-reviews-offline"
          className="bg-white border border-l-4 border-l-[#DB0D75] border-[var(--border-strong)] rounded-arch p-8 text-center space-y-3"
        >
          <AlertCircle className="w-7 h-7 text-[#DB0D75] mx-auto" />
          <h2 className="text-base font-bold text-[#134371] uppercase">
            {queryResult.errorCategory === 'session_expired'
              ? 'Admin Session Expired (401)'
              : queryResult.errorCategory === 'forbidden'
                ? 'Reviews Access Restricted (403)'
                : queryResult.errorCategory === 'server'
                  ? `Reviews Server Error (${queryResult.httpStatus ?? 500})`
                  : 'Reviews Moderation API Unavailable'}
          </h2>
          <p className="text-xs text-[var(--ink-secondary)] max-w-md mx-auto">
            {queryResult.backendMessage ??
              'Unable to connect to /api/v1/admin/reviews. Retry once the backend API is live.'}
          </p>
          {queryResult.errorCategory === 'session_expired' ? (
            <Link
              to="/login"
              className="inline-flex items-center gap-2 px-4 py-2 bg-[#DB0D75] text-white font-mono text-xs uppercase rounded-sharp"
            >
              Sign In Again
            </Link>
          ) : (
            <button
              type="button"
              onClick={() => void loadData()}
              className="inline-flex items-center gap-2 px-4 py-2 bg-[#134371] hover:bg-[#DB0D75] text-white font-mono text-xs uppercase rounded-sharp cursor-pointer"
            >
              <RefreshCcw className="w-3.5 h-3.5" /> Retry Connection
            </button>
          )}
        </div>
      ) : reviews.length === 0 ? (
        <div data-testid="admin-reviews-empty">
          <EmptyState
            title="No Reviews in Selected Queue"
            message="No customer reviews match your active search, date range, status, or report filters."
            action={
              <button
                type="button"
                onClick={handleResetFilters}
                className="px-4 py-2 bg-[#134371] hover:bg-[#DB0D75] text-white font-mono text-xs uppercase rounded-sharp cursor-pointer"
              >
                Clear All Filters
              </button>
            }
          />
        </div>
      ) : (
        <div className="space-y-3">
          {/* Bulk Moderation Action Bar */}
          {canModerate && selectedIds.length > 0 && (
            <div
              data-testid="bulk-moderation-bar"
              className="px-4 py-3 rounded-arch bg-[#134371] text-white flex flex-wrap items-center justify-between gap-3 text-xs"
            >
              <span className="font-mono font-semibold uppercase tracking-wider">
                {selectedIds.length} review(s) selected
              </span>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setDialogState({
                      mode: 'approve',
                      reviewIds: selectedIds,
                      titleLabel: `Bulk Approve ${selectedIds.length} Reviews`,
                    })
                  }
                  className="px-3.5 py-1.5 bg-white text-[#134371] hover:bg-[#D8E2EB] font-mono text-[10px] font-bold uppercase rounded-sharp cursor-pointer"
                >
                  Bulk Approve &amp; Publish
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setDialogState({
                      mode: 'reject',
                      reviewIds: selectedIds,
                      titleLabel: `Bulk Reject ${selectedIds.length} Reviews`,
                    })
                  }
                  className="px-3.5 py-1.5 bg-[#DB0D75] text-white font-mono text-[10px] font-bold uppercase rounded-sharp cursor-pointer"
                >
                  Bulk Reject Selected
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedIds([])}
                  className="px-2.5 py-1.5 text-[10px] font-mono uppercase text-[#D8E2EB] hover:text-white cursor-pointer"
                >
                  Clear
                </button>
              </div>
            </div>
          )}

          {/* Review Moderation Table */}
          <div className="bg-white border border-[var(--border-subtle)] rounded-arch overflow-hidden card-elevation">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#134371] text-white font-mono text-[10px] uppercase tracking-[0.12em]">
                  <tr>
                    {canModerate && (
                      <th className="py-3 px-3 w-8">
                        <input
                          type="checkbox"
                          aria-label="Select all pending reviews on page"
                          checked={allSelectableChecked}
                          disabled={pendingRows.length === 0}
                          onChange={(e) => {
                            if (e.target.checked) {
                              setSelectedIds(pendingRows.map((r) => r.id));
                            } else {
                              setSelectedIds([]);
                            }
                          }}
                        />
                      </th>
                    )}
                    <th className="py-3 px-3">Review ID</th>
                    <th className="py-3 px-3">Customer</th>
                    <th className="py-3 px-3">Product</th>
                    <th className="py-3 px-3">Rating</th>
                    <th className="py-3 px-3">Review Title &amp; Excerpt</th>
                    <th className="py-3 px-3">Photos</th>
                    <th className="py-3 px-3">Verified</th>
                    <th className="py-3 px-3">Submitted</th>
                    <th className="py-3 px-3">Status</th>
                    <th className="py-3 px-3">Reports</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]">
                  {reviews.map((rev) => {
                    const isSelectable =
                      rev.moderationStatus === 'pending' ||
                      rev.moderationStatus === 'reported';
                    const isChecked = selectedIds.includes(rev.id);

                    return (
                      <tr
                        key={rev.id}
                        data-testid={`review-row-${rev.id}`}
                        className="hover:bg-[#D8E2EB]/25 align-top"
                      >
                        {canModerate && (
                          <td className="py-3 px-3">
                            <input
                              type="checkbox"
                              aria-label={`Select review ${rev.id}`}
                              disabled={!isSelectable}
                              checked={isChecked}
                              onChange={(e) => {
                                if (e.target.checked) {
                                  setSelectedIds((prev) => [...prev, rev.id]);
                                } else {
                                  setSelectedIds((prev) =>
                                    prev.filter((x) => x !== rev.id)
                                  );
                                }
                              }}
                            />
                          </td>
                        )}
                        <td className="py-3 px-3 font-mono font-bold text-[#134371] whitespace-nowrap">
                          {rev.id}
                        </td>
                        <td className="py-3 px-3 min-w-[130px]">
                          <p className="font-semibold text-[#134371]">
                            {rev.customerDisplayName}
                          </p>
                          <p className="font-mono text-[10px] text-[var(--ink-muted)]">
                            {rev.customerId}
                          </p>
                        </td>
                        <td className="py-3 px-3 min-w-[180px]">
                          <div className="flex items-center gap-2.5">
                            <img
                              src={rev.productImageUrl}
                              alt={rev.productName}
                              className="w-9 h-11 object-cover rounded-sharp border border-[var(--border-subtle)] shrink-0"
                            />
                            <div className="min-w-0">
                              <p className="font-semibold text-[#134371] truncate max-w-[140px]">
                                {rev.productName}
                              </p>
                              <p className="font-mono text-[10px] text-[var(--ink-muted)]">
                                {rev.productSku}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          <div className="flex items-center gap-1.5">
                            <ReviewStarMeter rating={rev.rating} />
                            <span className="font-mono font-semibold text-[#134371]">
                              {rev.rating}
                            </span>
                          </div>
                        </td>
                        <td className="py-3 px-3 min-w-[200px] max-w-[260px]">
                          {rev.title && (
                            <p className="font-semibold text-[#134371] truncate">
                              {rev.title}
                            </p>
                          )}
                          <p className="text-[11px] text-[var(--ink-secondary)] line-clamp-2">
                            {rev.comment}
                          </p>
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          {rev.images.length > 0 ? (
                            <button
                              type="button"
                              onClick={() =>
                                setLightboxState({
                                  images: rev.images,
                                  index: 0,
                                  productName: rev.productName,
                                })
                              }
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-sharp bg-[#EDF3F8] border border-[var(--border-subtle)] font-mono text-[10px] text-[#134371] hover:border-[#DB0D75] cursor-pointer"
                            >
                              <Camera className="w-3 h-3 text-[#DB0D75]" />
                              {rev.images.length}
                            </button>
                          ) : (
                            <span className="font-mono text-[10px] text-[var(--ink-muted)]">
                              —
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          {rev.verifiedPurchase === true ? (
                            <StatusBadge label="VERIFIED" tone="navy" />
                          ) : (
                            <StatusBadge label="UNVERIFIED" tone="neutral" />
                          )}
                        </td>
                        <td className="py-3 px-3 font-mono text-[10px] text-[var(--ink-muted)] whitespace-nowrap">
                          {formatReviewIstDate(rev.submittedAt)}
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          <ReviewModerationBadge status={rev.moderationStatus} />
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          {rev.reportCount > 0 ? (
                            <StatusBadge
                              label={`${rev.reportCount} REPORT${rev.reportCount > 1 ? 'S' : ''}`}
                              tone="fuchsia"
                            />
                          ) : (
                            <span className="font-mono text-[10px] text-[var(--ink-muted)]">
                              0
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setSelectedReview(rev)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 border border-[var(--border-strong)] hover:bg-[#134371] hover:text-white font-mono text-[10px] font-semibold uppercase rounded-sharp cursor-pointer"
                            >
                              <Eye className="w-3 h-3" /> Inspect
                            </button>
                            {canModerate && isSelectable && (
                              <button
                                type="button"
                                onClick={() =>
                                  setDialogState({
                                    mode: 'approve',
                                    reviewIds: [rev.id],
                                    titleLabel: `Approve & Publish ${rev.id}`,
                                  })
                                }
                                title="Approve & Publish"
                                className="px-2 py-1.5 bg-[#134371] hover:bg-[#0e3459] text-white font-mono text-[10px] uppercase rounded-sharp cursor-pointer"
                              >
                                Approve
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Pagination Footer */}
            <div className="px-4 py-3 bg-[#F8FAFC] border-t border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-2 text-xs font-mono">
              <span className="text-[var(--ink-muted)]">
                Showing {reviews.length} of {pagination.total} reviews • Page{' '}
                {pagination.page} of {pagination.totalPages}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={pagination.page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="px-3 py-1 border border-[var(--border-strong)] rounded-sharp disabled:opacity-45 cursor-pointer"
                >
                  Prev
                </button>
                <button
                  type="button"
                  disabled={pagination.page >= pagination.totalPages}
                  onClick={() =>
                    setPage((p) => Math.min(pagination.totalPages, p + 1))
                  }
                  className="px-3 py-1 border border-[var(--border-strong)] rounded-sharp disabled:opacity-45 cursor-pointer"
                >
                  Next
                </button>
              </div>
            </div>
          </div>
        </div>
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
