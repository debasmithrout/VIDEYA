import { DEV_ADMIN_REVIEWS_FIXTURES, DEV_PRODUCT_TRENDS_BY_PRODUCT } from '@/fixtures/reviewsFixtures';
import {
  AdminApiError,
  adminApiClient,
  isDevFixtureModeEnabled,
} from '@/services/adminApiClient';
import type { AdminRole } from '@/types/admin';
import type {
  AdminProductReview,
  AdminReviewDataSource,
  AdminReviewsQueryResult,
  CustomerReviewAggregate,
  ProductReviewInsights,
  ReviewDashboardSummary,
  ReviewFilters,
  ReviewModerationActionType,
  ReviewModerationMutationResult,
  ReviewModerationStatus,
  ReviewRejectionReason,
} from '@/types/reviews';

export type DevReviewAdminScenario = 'with_reviews' | 'empty' | 'api_offline' | 'failing_mutation';

export interface AdminReviewServiceContext {
  role: AdminRole;
  actorId: string;
  actorName: string;
  canViewCustomerPii: boolean;
  devScenario?: DevReviewAdminScenario;
}

// Dev-mode in-memory working store (clones from isolated dev fixtures only when DEV & fixture mode enabled)
let devWorkingReviews: AdminProductReview[] | null = null;

function ensureDevWorkingStore(): AdminProductReview[] {
  if (!(import.meta.env.DEV || __VIDEYA_PREVIEW_DEMO__) || !isDevFixtureModeEnabled()) return [];
  if (!devWorkingReviews) {
    devWorkingReviews = DEV_ADMIN_REVIEWS_FIXTURES.map((r) => ({
      ...r,
      images: [...r.images],
      reports: r.reports.map((rep) => ({ ...rep })),
      moderationHistory: r.moderationHistory.map((h) => ({ ...h })),
      officialResponse: r.officialResponse ? { ...r.officialResponse } : null,
    }));
  }
  return devWorkingReviews;
}

export function resetDevReviewsStoreForTests(): void {
  devWorkingReviews = null;
}

function nowIstStamp(): string {
  return (
    new Date().toLocaleString('en-IN', {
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

function maskEmailForRole(email: string | undefined, canViewPii: boolean): string | undefined {
  if (!email) return undefined;
  if (canViewPii) return email;
  const [local, domain] = email.split('@');
  if (!domain) return '***';
  const head = (local || '').slice(0, 2);
  return `${head}***@${domain}`;
}

function sanitizeReviewForRole(
  review: AdminProductReview,
  canViewPii: boolean
): AdminProductReview {
  return {
    ...review,
    customerEmail: maskEmailForRole(review.customerEmail, canViewPii),
  };
}

function matchesDatePreset(submittedIso: string, preset: ReviewFilters['dateRange']): boolean {
  if (!preset || preset === 'all') return true;
  const ts = Date.parse(submittedIso);
  if (Number.isNaN(ts)) return true;

  // Compute reference against newest fixture anchor or current UTC/IST window
  const now = Date.now();
  const oneDay = 24 * 60 * 60 * 1000;
  if (preset === 'today') {
    const istToday = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
    const subIst = new Date(ts).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
    return subIst === istToday;
  }
  if (preset === 'last_7_days') return now - ts <= 7 * oneDay;
  if (preset === 'last_30_days') return now - ts <= 30 * oneDay;
  return true;
}

function applyReviewFilters(
  source: AdminProductReview[],
  filters: ReviewFilters
): AdminProductReview[] {
  const q = (filters.search ?? '').trim().toLowerCase();
  const list = source.filter((rev) => {
    if (!matchesDatePreset(rev.submittedAt, filters.dateRange)) return false;
    if (filters.productId && filters.productId !== 'all' && rev.productId !== filters.productId) {
      return false;
    }
    if (filters.customerId && filters.customerId !== 'all' && rev.customerId !== filters.customerId) {
      return false;
    }
    if (filters.category && filters.category !== 'all' && rev.productCategory !== filters.category) {
      return false;
    }
    if (filters.rating && filters.rating !== 'all' && Math.round(rev.rating) !== Number(filters.rating)) {
      return false;
    }
    if (filters.status && filters.status !== 'all') {
      if (filters.status === 'reported') {
        if (rev.moderationStatus !== 'reported' && rev.reportCount === 0) return false;
      } else if (rev.moderationStatus !== filters.status) {
        return false;
      }
    }
    if (filters.reportedOnly && rev.reportCount === 0 && rev.moderationStatus !== 'reported') {
      return false;
    }
    if (filters.withPhotosOnly && rev.images.length === 0) {
      return false;
    }
    if (filters.verifiedOnly && rev.verifiedPurchase !== true) {
      return false;
    }
    if (q) {
      const hay = `${rev.id} ${rev.customerDisplayName} ${rev.productName} ${rev.productSku} ${rev.title ?? ''} ${rev.comment} ${rev.orderNumber ?? ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const sort = filters.sort ?? 'newest';
  list.sort((a, b) =>
    sort === 'oldest'
      ? Date.parse(a.submittedAt) - Date.parse(b.submittedAt)
      : Date.parse(b.submittedAt) - Date.parse(a.submittedAt)
  );
  return list;
}

export function computeSummaryFromReviews(
  reviews: AdminProductReview[],
  isDevFixture = false
): ReviewDashboardSummary {
  const totalReviews = reviews.length;
  let publishedReviews = 0;
  let pendingModeration = 0;
  let rejectedReviews = 0;
  let hiddenReviews = 0;
  let reportedReviews = 0;
  let reviewsWithPhotos = 0;
  let trustedVerificationAvailable = false;
  let ratingSum = 0;

  for (const r of reviews) {
    ratingSum += r.rating;
    if (r.moderationStatus === 'published') publishedReviews += 1;
    if (r.moderationStatus === 'pending') pendingModeration += 1;
    if (r.moderationStatus === 'rejected') rejectedReviews += 1;
    if (r.moderationStatus === 'hidden') hiddenReviews += 1;
    if (r.moderationStatus === 'reported' || r.reportCount > 0) reportedReviews += 1;
    if (r.images.length > 0) reviewsWithPhotos += 1;
    if (r.verifiedPurchase === true) trustedVerificationAvailable = true;
  }

  return {
    totalReviews,
    publishedReviews,
    pendingModeration,
    rejectedReviews,
    hiddenReviews,
    reportedReviews,
    averageProductRating:
      totalReviews > 0 ? Number((ratingSum / totalReviews).toFixed(1)) : null,
    reviewsWithPhotos,
    trustedVerificationAvailable,
    isDevFixture,
  };
}

function buildFilterQuery(filters: ReviewFilters): string {
  const params = new URLSearchParams();
  if (filters.search) params.set('search', filters.search);
  if (filters.dateRange && filters.dateRange !== 'all') params.set('dateRange', filters.dateRange);
  if (filters.productId && filters.productId !== 'all') params.set('productId', filters.productId);
  if (filters.customerId && filters.customerId !== 'all') params.set('customerId', filters.customerId);
  if (filters.category && filters.category !== 'all') params.set('category', filters.category);
  if (filters.rating && filters.rating !== 'all') params.set('rating', filters.rating);
  if (filters.status && filters.status !== 'all') params.set('status', filters.status);
  if (filters.reportedOnly) params.set('reportedOnly', 'true');
  if (filters.withPhotosOnly) params.set('withPhotosOnly', 'true');
  if (filters.verifiedOnly) params.set('verifiedOnly', 'true');
  if (filters.sort) params.set('sort', filters.sort);
  params.set('page', String(filters.page ?? 1));
  params.set('limit', String(filters.limit ?? 6));
  return params.toString();
}

export async function getReviewDashboardSummary(
  filters: ReviewFilters,
  ctx: AdminReviewServiceContext
): Promise<{ summary: ReviewDashboardSummary; source: AdminReviewDataSource }> {
  if ((import.meta.env.DEV || __VIDEYA_PREVIEW_DEMO__) && isDevFixtureModeEnabled()) {
    if (ctx.devScenario === 'api_offline') {
      return {
        summary: computeSummaryFromReviews([], true),
        source: 'backend_offline',
      };
    }
    if (ctx.devScenario === 'empty') {
      return {
        summary: computeSummaryFromReviews([], true),
        source: 'dev_preview',
      };
    }
    const base = ensureDevWorkingStore();
    const scoped = applyReviewFilters(base, {
      ...filters,
      status: 'all',
      rating: 'all',
      reportedOnly: false,
      withPhotosOnly: false,
      verifiedOnly: false,
    });
    return {
      summary: computeSummaryFromReviews(scoped, true),
      source: 'dev_preview',
    };
  }

  try {
    const qs = buildFilterQuery(filters);
    const res = await adminApiClient.get<ReviewDashboardSummary>(
      `/admin/reviews/summary?${qs}`
    );
    return { summary: res.data, source: 'backend_api' };
  } catch {
    return {
      summary: computeSummaryFromReviews([], false),
      source: 'backend_offline',
    };
  }
}

function classifyReviewHttpError(err: unknown, label: string): {
  category: 'session_expired' | 'forbidden' | 'server' | 'network';
  status: number;
  message: string;
} {
  if (err instanceof AdminApiError) {
    if (err.status === 401) {
      return {
        category: 'session_expired',
        status: 401,
        message: err.message || 'Admin session expired (HTTP 401). Please sign in again.',
      };
    }
    if (err.status === 403) {
      return {
        category: 'forbidden',
        status: 403,
        message: err.message || `Permission denied (${label} returned HTTP 403).`,
      };
    }
    if (err.status >= 500) {
      return {
        category: 'server',
        status: err.status,
        message: err.message || `Reviews server error (HTTP ${err.status}).`,
      };
    }
    if (
      err.status === 0 ||
      err.status === 408 ||
      err.code === 'NETWORK_UNREACHABLE' ||
      err.code === 'REQUEST_TIMEOUT'
    ) {
      return {
        category: 'network',
        status: err.status,
        message: err.message || `Unable to reach ${label}.`,
      };
    }
    return { category: 'server', status: err.status, message: err.message };
  }
  return {
    category: 'network',
    status: 0,
    message: err instanceof Error ? err.message : `Unable to reach ${label}.`,
  };
}

export async function getAdminReviews(
  filters: ReviewFilters,
  ctx: AdminReviewServiceContext
): Promise<AdminReviewsQueryResult> {
  const page = filters.page ?? 1;
  const limit = filters.limit ?? 6;

  if ((import.meta.env.DEV || __VIDEYA_PREVIEW_DEMO__) && isDevFixtureModeEnabled()) {
    if (ctx.devScenario === 'api_offline') {
      return {
        reviews: [],
        summary: computeSummaryFromReviews([], true),
        pagination: { page, limit, total: 0, totalPages: 1 },
        source: 'backend_offline',
        backendMessage:
          'Simulated Dev Preview API offline state: /api/v1/admin/reviews is unreachable.',
      };
    }

    if (ctx.devScenario === 'empty') {
      return {
        reviews: [],
        summary: computeSummaryFromReviews([], true),
        pagination: { page, limit, total: 0, totalPages: 1 },
        source: 'dev_preview',
      };
    }

    const base = ensureDevWorkingStore();
    const scopedForSummary = applyReviewFilters(base, {
      ...filters,
      status: 'all',
      rating: 'all',
      reportedOnly: false,
      withPhotosOnly: false,
      verifiedOnly: false,
    });
    const summary = computeSummaryFromReviews(scopedForSummary, true);
    const filtered = applyReviewFilters(base, filters);
    const total = filtered.length;
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const safePage = Math.min(page, totalPages);
    const sliceStart = (safePage - 1) * limit;
    const paged = filtered
      .slice(sliceStart, sliceStart + limit)
      .map((r) => sanitizeReviewForRole(r, ctx.canViewCustomerPii));

    return {
      reviews: paged,
      summary,
      pagination: { page: safePage, limit, total, totalPages },
      source: 'dev_preview',
    };
  }

  try {
    const qs = buildFilterQuery(filters);
    const env = await adminApiClient.get<{
      reviews: AdminProductReview[];
      summary: ReviewDashboardSummary;
      pagination: { page: number; limit: number; total: number; totalPages: number };
    }>(`/admin/reviews?${qs}`);

    const reviews = (env.data?.reviews ?? []).map((r) =>
      sanitizeReviewForRole(r, ctx.canViewCustomerPii)
    );
    const summary = env.data?.summary ?? computeSummaryFromReviews(reviews, false);
    const pagination = env.data?.pagination ?? {
      page,
      limit,
      total: reviews.length,
      totalPages: 1,
    };

    return {
      reviews,
      summary,
      pagination,
      source: reviews.length === 0 ? 'empty_live' : 'backend_api',
    };
  } catch (err) {
    const classified = classifyReviewHttpError(err, '/api/v1/admin/reviews');
    return {
      reviews: [],
      summary: computeSummaryFromReviews([], false),
      pagination: { page, limit, total: 0, totalPages: 1 },
      source: 'backend_offline',
      backendMessage: `Reviews API unavailable: ${classified.message}`,
      errorCategory: classified.category,
      httpStatus: classified.status,
    };
  }
}

export async function getReviewDetails(
  reviewId: string,
  ctx: AdminReviewServiceContext
): Promise<{ review: AdminProductReview | null; source: AdminReviewDataSource; error?: string }> {
  if ((import.meta.env.DEV || __VIDEYA_PREVIEW_DEMO__) && isDevFixtureModeEnabled()) {
    const found = ensureDevWorkingStore().find((r) => r.id === reviewId) ?? null;
    return {
      review: found ? sanitizeReviewForRole(found, ctx.canViewCustomerPii) : null,
      source: 'dev_preview',
    };
  }

  try {
    const res = await adminApiClient.get<{ review: AdminProductReview }>(
      `/admin/reviews/${encodeURIComponent(reviewId)}`
    );
    return {
      review: res.data?.review
        ? sanitizeReviewForRole(res.data.review, ctx.canViewCustomerPii)
        : null,
      source: 'backend_api',
    };
  } catch (err) {
    return {
      review: null,
      source: 'backend_offline',
      error: err instanceof Error ? err.message : 'Unable to fetch review details.',
    };
  }
}

function recordDevHistory(
  review: AdminProductReview,
  action: ReviewModerationActionType,
  nextStatus: ReviewModerationStatus,
  ctx: AdminReviewServiceContext,
  reason?: string,
  internalNote?: string
): void {
  review.moderationHistory.unshift({
    id: `mh-${Date.now()}-${Math.floor(Math.random() * 999)}`,
    reviewId: review.id,
    action,
    previousStatus: review.moderationStatus,
    nextStatus,
    actorId: ctx.actorId,
    actorName: ctx.actorName,
    actorRole: ctx.role,
    reason,
    internalNote,
    timestampIst: nowIstStamp(),
  });
  review.moderationStatus = nextStatus;
}

async function runDevOrBackendMutation(
  endpoint: string,
  method: 'POST' | 'PATCH' | 'DELETE',
  body: unknown,
  ctx: AdminReviewServiceContext,
  applyDevFn: () => { review: AdminProductReview; message: string } | { error: string }
): Promise<ReviewModerationMutationResult> {
  if ((import.meta.env.DEV || __VIDEYA_PREVIEW_DEMO__) && isDevFixtureModeEnabled()) {
    if (ctx.devScenario === 'api_offline' || ctx.devScenario === 'failing_mutation') {
      return {
        ok: false,
        source: 'backend_offline',
        message:
          'Simulated moderation failure: server returned unavailable/error. Review status was NOT changed.',
      };
    }

    const res = applyDevFn();
    if ('error' in res) {
      return { ok: false, source: 'dev_preview', message: res.error };
    }
    return {
      ok: true,
      review: sanitizeReviewForRole(res.review, ctx.canViewCustomerPii),
      message: res.message,
      source: 'dev_preview',
    };
  }

  try {
    const call =
      method === 'PATCH'
        ? adminApiClient.patch<{ review: AdminProductReview; message?: string }>(endpoint, body)
        : method === 'DELETE'
          ? adminApiClient.delete<{ review: AdminProductReview; message?: string }>(endpoint)
          : adminApiClient.post<{ review: AdminProductReview; message?: string }>(endpoint, body);

    const res = await call;
    return {
      ok: true,
      review: res.data?.review
        ? sanitizeReviewForRole(res.data.review, ctx.canViewCustomerPii)
        : undefined,
      message: res.data?.message ?? 'Moderation action saved on server.',
      source: 'backend_api',
    };
  } catch (err) {
    return {
      ok: false,
      source: 'backend_offline',
      message:
        err instanceof Error
          ? `Server rejected or failed to save moderation action: ${err.message}`
          : 'Backend moderation endpoint is unreachable. No status changes were saved.',
    };
  }
}

export async function approveReview(
  reviewId: string,
  ctx: AdminReviewServiceContext
): Promise<ReviewModerationMutationResult> {
  return runDevOrBackendMutation(
    `/admin/reviews/${encodeURIComponent(reviewId)}/approve`,
    'POST',
    {},
    ctx,
    () => {
      const target = ensureDevWorkingStore().find((r) => r.id === reviewId);
      if (!target) return { error: `Review ${reviewId} not found.` };
      recordDevHistory(
        target,
        'approve',
        'published',
        ctx,
        'Approved by authorized Admin moderator'
      );
      return {
        review: target,
        message: `Review ${target.id} approved & marked Published (Dev Preview).`,
      };
    }
  );
}

export async function rejectReview(
  reviewId: string,
  reason: ReviewRejectionReason,
  note: string,
  ctx: AdminReviewServiceContext
): Promise<ReviewModerationMutationResult> {
  if (!reason) {
    return {
      ok: false,
      source: isDevFixtureModeEnabled() ? 'dev_preview' : 'backend_api',
      message: 'A structured rejection reason is required.',
    };
  }

  return runDevOrBackendMutation(
    `/admin/reviews/${encodeURIComponent(reviewId)}/reject`,
    'POST',
    { reason, internalNote: note.trim() || undefined },
    ctx,
    () => {
      const target = ensureDevWorkingStore().find((r) => r.id === reviewId);
      if (!target) return { error: `Review ${reviewId} not found.` };
      target.rejectionReason = reason;
      target.internalNote = note.trim() || undefined;
      recordDevHistory(
        target,
        'reject',
        'rejected',
        ctx,
        reason,
        note.trim() || undefined
      );
      return {
        review: target,
        message: `Review ${target.id} rejected (${reason}) and retained in audit archive.`,
      };
    }
  );
}

export async function hideReview(
  reviewId: string,
  reason: string,
  ctx: AdminReviewServiceContext
): Promise<ReviewModerationMutationResult> {
  if (!reason.trim()) {
    return {
      ok: false,
      source: isDevFixtureModeEnabled() ? 'dev_preview' : 'backend_api',
      message: 'A moderation reason is required before hiding a published review.',
    };
  }

  return runDevOrBackendMutation(
    `/admin/reviews/${encodeURIComponent(reviewId)}/hide`,
    'POST',
    { reason: reason.trim() },
    ctx,
    () => {
      const target = ensureDevWorkingStore().find((r) => r.id === reviewId);
      if (!target) return { error: `Review ${reviewId} not found.` };
      target.hideReason = reason.trim();
      recordDevHistory(target, 'hide', 'hidden', ctx, reason.trim());
      return {
        review: target,
        message: `Review ${target.id} hidden from storefront; record retained for audit.`,
      };
    }
  );
}

export async function restoreReview(
  reviewId: string,
  ctx: AdminReviewServiceContext
): Promise<ReviewModerationMutationResult> {
  return runDevOrBackendMutation(
    `/admin/reviews/${encodeURIComponent(reviewId)}/restore`,
    'POST',
    {},
    ctx,
    () => {
      const target = ensureDevWorkingStore().find((r) => r.id === reviewId);
      if (!target) return { error: `Review ${reviewId} not found.` };
      recordDevHistory(
        target,
        'restore',
        'published',
        ctx,
        'Restored to Published storefront visibility'
      );
      return {
        review: target,
        message: `Review ${target.id} restored to Published.`,
      };
    }
  );
}

export async function dismissReviewReport(
  reportId: string,
  reviewId: string,
  reason: string,
  ctx: AdminReviewServiceContext
): Promise<ReviewModerationMutationResult> {
  if (!reason.trim()) {
    return {
      ok: false,
      source: isDevFixtureModeEnabled() ? 'dev_preview' : 'backend_api',
      message: 'Please provide a dismissal reason before closing a report.',
    };
  }

  return runDevOrBackendMutation(
    `/admin/review-reports/${encodeURIComponent(reportId)}/dismiss`,
    'POST',
    { reason: reason.trim() },
    ctx,
    () => {
      const target = ensureDevWorkingStore().find((r) => r.id === reviewId);
      if (!target) return { error: `Review ${reviewId} not found.` };
      target.reports = target.reports.map((rep) =>
        rep.id === reportId
          ? { ...rep, status: 'dismissed', dismissReason: reason.trim() }
          : rep
      );
      const openReports = target.reports.filter((rep) => rep.status === 'open').length;
      target.reportCount = openReports;
      const nextStatus: ReviewModerationStatus =
        openReports === 0 && target.moderationStatus === 'reported'
          ? 'published'
          : target.moderationStatus;
      recordDevHistory(
        target,
        'dismiss_report',
        nextStatus,
        ctx,
        `Report ${reportId} dismissed: ${reason.trim()}`
      );
      return {
        review: target,
        message:
          openReports === 0
            ? `Report dismissed; review ${target.id} returned to Published.`
            : `Report ${reportId} dismissed (${openReports} open report(s) remaining).`,
      };
    }
  );
}

export async function submitOfficialReviewResponse(
  reviewId: string,
  message: string,
  ctx: AdminReviewServiceContext
): Promise<ReviewModerationMutationResult> {
  const trimmed = message.trim();
  if (trimmed.length < 10 || trimmed.length > 500) {
    return {
      ok: false,
      source: isDevFixtureModeEnabled() ? 'dev_preview' : 'backend_api',
      message: 'Official response must be between 10 and 500 characters.',
    };
  }

  return runDevOrBackendMutation(
    `/admin/reviews/${encodeURIComponent(reviewId)}/response`,
    'POST',
    { message: trimmed },
    ctx,
    () => {
      const target = ensureDevWorkingStore().find((r) => r.id === reviewId);
      if (!target) return { error: `Review ${reviewId} not found.` };
      target.officialResponse = {
        id: `resp-${Date.now()}`,
        reviewId,
        authorId: ctx.actorId,
        authorName: ctx.actorName || 'VIDEYA Atelier Team',
        authorRole: ctx.role,
        message: trimmed,
        createdAt: new Date().toISOString(),
        canEdit: true,
        canDelete: true,
      };
      recordDevHistory(target, 'respond', target.moderationStatus, ctx, 'Official Admin response posted');
      return {
        review: target,
        message: `Official VIDEYA response attached to review ${target.id}.`,
      };
    }
  );
}

export async function updateOfficialReviewResponse(
  responseId: string,
  reviewId: string,
  message: string,
  ctx: AdminReviewServiceContext
): Promise<ReviewModerationMutationResult> {
  const trimmed = message.trim();
  if (trimmed.length < 10 || trimmed.length > 500) {
    return {
      ok: false,
      source: isDevFixtureModeEnabled() ? 'dev_preview' : 'backend_api',
      message: 'Official response must be between 10 and 500 characters.',
    };
  }

  return runDevOrBackendMutation(
    `/admin/reviews/${encodeURIComponent(reviewId)}/response`,
    'PATCH',
    { responseId, message: trimmed },
    ctx,
    () => {
      const target = ensureDevWorkingStore().find((r) => r.id === reviewId);
      if (!target || !target.officialResponse) return { error: 'Official response not found.' };
      target.officialResponse = {
        ...target.officialResponse,
        message: trimmed,
        updatedAt: new Date().toISOString(),
      };
      recordDevHistory(target, 'edit_response', target.moderationStatus, ctx, 'Official response updated');
      return { review: target, message: `Updated official response on ${target.id}.` };
    }
  );
}

export async function deleteOfficialReviewResponse(
  responseId: string,
  reviewId: string,
  ctx: AdminReviewServiceContext
): Promise<ReviewModerationMutationResult> {
  return runDevOrBackendMutation(
    `/admin/reviews/${encodeURIComponent(reviewId)}/response?responseId=${encodeURIComponent(responseId)}`,
    'DELETE',
    undefined,
    ctx,
    () => {
      const target = ensureDevWorkingStore().find((r) => r.id === reviewId);
      if (!target || !target.officialResponse) return { error: 'Official response not found.' };
      target.officialResponse = null;
      recordDevHistory(
        target,
        'delete_response',
        target.moderationStatus,
        ctx,
        'Official response removed (audit trail preserved)'
      );
      return { review: target, message: `Removed official response from ${target.id}.` };
    }
  );
}

export async function getProductReviewInsights(
  filters: Pick<ReviewFilters, 'category' | 'productId' | 'dateRange'>,
  ctx: AdminReviewServiceContext
): Promise<{
  insights: ProductReviewInsights[];
  source: AdminReviewDataSource;
  backendMessage?: string;
  errorCategory?: 'session_expired' | 'forbidden' | 'server' | 'network';
}> {
  if ((import.meta.env.DEV || __VIDEYA_PREVIEW_DEMO__) && isDevFixtureModeEnabled()) {
    if (ctx.devScenario === 'api_offline') return { insights: [], source: 'backend_offline' };
    if (ctx.devScenario === 'empty') return { insights: [], source: 'dev_preview' };

    const scoped = applyReviewFilters(ensureDevWorkingStore(), {
      category: filters.category,
      productId: filters.productId,
      dateRange: filters.dateRange,
    });

    const byProduct = new Map<string, AdminProductReview[]>();
    for (const r of scoped) {
      const group = byProduct.get(r.productId) ?? [];
      group.push(r);
      byProduct.set(r.productId, group);
    }

    const insights: ProductReviewInsights[] = Array.from(byProduct.entries()).map(
      ([productId, list]) => {
        const total = list.length;
        const first = list[0];
        const sum = list.reduce((acc, r) => acc + r.rating, 0);
        const fiveCount = list.filter((r) => Math.round(r.rating) === 5).length;
        const oneCount = list.filter((r) => Math.round(r.rating) === 1).length;
        const publishedCount = list.filter((r) => r.moderationStatus === 'published').length;
        const pendingCount = list.filter((r) => r.moderationStatus === 'pending').length;
        const reportedCount = list.filter(
          (r) => r.moderationStatus === 'reported' || r.reportCount > 0
        ).length;

        const trend = DEV_PRODUCT_TRENDS_BY_PRODUCT[productId] ?? [];

        return {
          productId,
          productName: first.productName,
          productSku: first.productSku,
          category: first.productCategory,
          productImageUrl: first.productImageUrl,
          averageRating: total > 0 ? Number((sum / total).toFixed(1)) : null,
          totalReviews: total,
          publishedReviews: publishedCount,
          fiveStarPercent: total > 0 ? Math.round((fiveCount / total) * 100) : 0,
          oneStarPercent: total > 0 ? Math.round((oneCount / total) * 100) : 0,
          pendingModerationCount: pendingCount,
          reportedCount,
          ratingDistribution: ([5, 4, 3, 2, 1] as const).map((star) => {
            const c = list.filter((r) => Math.round(r.rating) === star).length;
            return {
              rating: star,
              count: c,
              percentage: total > 0 ? Math.round((c / total) * 100) : 0,
            };
          }),
          trend,
          trendStatus: trend.length >= 2 ? 'available' : 'insufficient_data',
        };
      }
    );

    insights.sort((a, b) => b.totalReviews - a.totalReviews);
    return { insights, source: 'dev_preview' };
  }

  try {
    const qs = buildFilterQuery(filters);
    const res = await adminApiClient.get<{ insights: ProductReviewInsights[] }>(
      `/admin/review-insights?${qs}`
    );
    return { insights: res.data?.insights ?? [], source: 'backend_api' };
  } catch (err) {
    const classified = classifyReviewHttpError(err, '/api/v1/admin/review-insights');
    return {
      insights: [],
      source: 'backend_offline',
      backendMessage: classified.message,
      errorCategory: classified.category,
    };
  }
}

export function getCustomerReviewAggregatesSync(): Record<string, CustomerReviewAggregate> {
  if (!(import.meta.env.DEV || __VIDEYA_PREVIEW_DEMO__) || !isDevFixtureModeEnabled()) return {};
  const map: Record<string, CustomerReviewAggregate> = {};
  for (const r of ensureDevWorkingStore()) {
    const existing = map[r.customerId] ?? {
      customerId: r.customerId,
      totalReviews: 0,
      publishedReviews: 0,
      pendingReviews: 0,
      reportedReviews: 0,
    };
    existing.totalReviews += 1;
    if (r.moderationStatus === 'published') existing.publishedReviews += 1;
    if (r.moderationStatus === 'pending') existing.pendingReviews += 1;
    if (r.moderationStatus === 'reported' || r.reportCount > 0) existing.reportedReviews += 1;
    map[r.customerId] = existing;
  }
  return map;
}

export function getProductReviewStatsSync(): Record<
  string,
  { averageRating: number; totalReviews: number; distribution: Array<{ rating: number; count: number }> }
> {
  if (!(import.meta.env.DEV || __VIDEYA_PREVIEW_DEMO__) || !isDevFixtureModeEnabled()) return {};
  const grouped: Record<string, AdminProductReview[]> = {};
  for (const r of ensureDevWorkingStore()) {
    (grouped[r.productId] ??= []).push(r);
  }
  const result: Record<
    string,
    { averageRating: number; totalReviews: number; distribution: Array<{ rating: number; count: number }> }
  > = {};
  for (const [productId, list] of Object.entries(grouped)) {
    const sum = list.reduce((a, b) => a + b.rating, 0);
    result[productId] = {
      averageRating: Number((sum / list.length).toFixed(1)),
      totalReviews: list.length,
      distribution: [5, 4, 3, 2, 1].map((star) => ({
        rating: star,
        count: list.filter((r) => Math.round(r.rating) === star).length,
      })),
    };
  }
  return result;
}
