import { ApiClientError, apiClient } from '../lib/apiClient';
import {
  DEV_CUSTOMER_REVIEW_HISTORY,
  DEV_ELIGIBLE_REVIEW_ITEMS,
  DEV_PRODUCT_REVIEWS_BY_PRODUCT,
} from '../data/reviewsDevFixtures';
import type {
  CustomerReviewHistoryItem,
  CustomerReviewHistoryResponse,
  DevReviewScenario,
  EligibleReviewOrderItem,
  PaginatedProductReviewsResponse,
  ProductReview,
  ReviewFilters,
  ReviewImageUploadConfig,
  ReviewRatingBreakdown,
  ReviewRatingStarBucket,
  ReviewSubmissionPayload,
  ReviewSubmissionResult,
} from '../types/reviews';

const DEFAULT_UPLOAD_CONFIG: ReviewImageUploadConfig = {
  maxImages: 4,
  maxSizeBytes: 5 * 1024 * 1024,
  acceptedMimeTypes: ['image/jpeg', 'image/png', 'image/webp'] as const,
  acceptedExtensionsLabel: 'JPG, PNG, or WebP (max 5 MB each, up to 4 images)',
};

export interface ReviewServiceContext {
  isDevPreview?: boolean;
  simulateEmpty?: boolean;
  devScenario?: DevReviewScenario;
}

export function getReviewImagesUploadConfig(): ReviewImageUploadConfig {
  return DEFAULT_UPLOAD_CONFIG;
}

export interface ReviewImageValidationResult {
  validFiles: File[];
  errors: string[];
}

export function validateReviewImageFiles(
  incomingFiles: File[],
  existingCount: number,
  config: ReviewImageUploadConfig = DEFAULT_UPLOAD_CONFIG
): ReviewImageValidationResult {
  const validFiles: File[] = [];
  const errors: string[] = [];
  const remainingSlots = Math.max(0, config.maxImages - existingCount);

  for (const file of incomingFiles) {
    if (!config.acceptedMimeTypes.includes(file.type)) {
      errors.push(
        `"${file.name}" uses unsupported format (${file.type || 'unknown'}). Upload JPG, PNG, or WebP images only.`
      );
      continue;
    }

    if (file.size > config.maxSizeBytes) {
      const maxMb = Math.round(config.maxSizeBytes / (1024 * 1024));
      errors.push(
        `"${file.name}" exceeds the ${maxMb} MB limit (${(file.size / (1024 * 1024)).toFixed(1)} MB).`
      );
      continue;
    }

    if (validFiles.length >= remainingSlots) {
      errors.push(
        `Maximum ${config.maxImages} images allowed per review. Extra image "${file.name}" was skipped.`
      );
      continue;
    }

    validFiles.push(file);
  }

  return { validFiles, errors };
}

export function computeRatingBreakdown(
  productId: string,
  reviews: ProductReview[],
  isDevFixture = false
): ReviewRatingBreakdown {
  const totalReviews = reviews.length;
  const counts: Record<1 | 2 | 3 | 4 | 5, number> = { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 };
  let ratingSum = 0;
  let verifiedReviewsCount = 0;
  let withPhotosCount = 0;
  let helpfulVotesSupported = false;

  for (const rev of reviews) {
    const rounded = Math.min(5, Math.max(1, Math.round(rev.rating))) as 1 | 2 | 3 | 4 | 5;
    counts[rounded] += 1;
    ratingSum += rev.rating;
    if (rev.verifiedPurchase) verifiedReviewsCount += 1;
    if (rev.images && rev.images.length > 0) withPhotosCount += 1;
    if (typeof rev.helpfulCount === 'number' || rev.helpfulVotesSupported) {
      helpfulVotesSupported = true;
    }
  }

  const distribution: ReviewRatingStarBucket[] = ([5, 4, 3, 2, 1] as const).map((star) => ({
    rating: star,
    count: counts[star],
    percentage: totalReviews > 0 ? Math.round((counts[star] / totalReviews) * 100) : 0,
  }));

  return {
    productId,
    averageRating: totalReviews > 0 ? Number((ratingSum / totalReviews).toFixed(1)) : null,
    totalReviews,
    verifiedReviewsCount,
    withPhotosCount,
    helpfulVotesSupported,
    distribution,
    isDevFixture,
  };
}

function applyClientFiltersAndSort(
  sourceReviews: ProductReview[],
  filters: ReviewFilters
): ProductReview[] {
  let list = [...sourceReviews];

  if (filters.rating && filters.rating !== 'all') {
    const target = Number(filters.rating);
    list = list.filter((r) => Math.round(r.rating) === target);
  }

  if (filters.withPhotos) {
    list = list.filter((r) => r.images && r.images.length > 0);
  }

  if (filters.verifiedOnly) {
    list = list.filter((r) => r.verifiedPurchase);
  }

  const sort = filters.sort ?? 'most_recent';
  list.sort((a, b) => {
    if (sort === 'highest_rated') {
      return b.rating - a.rating || Date.parse(b.createdAt) - Date.parse(a.createdAt);
    }
    if (sort === 'lowest_rated') {
      return a.rating - b.rating || Date.parse(b.createdAt) - Date.parse(a.createdAt);
    }
    if (sort === 'most_helpful') {
      return (b.helpfulCount ?? 0) - (a.helpfulCount ?? 0) || Date.parse(b.createdAt) - Date.parse(a.createdAt);
    }
    return Date.parse(b.createdAt) - Date.parse(a.createdAt);
  });

  return list;
}

function buildReviewsQueryString(filters: ReviewFilters): string {
  const params = new URLSearchParams();
  if (filters.rating && filters.rating !== 'all') params.set('rating', filters.rating);
  if (filters.withPhotos) params.set('withPhotos', 'true');
  if (filters.verifiedOnly) params.set('verifiedOnly', 'true');
  if (filters.sort) params.set('sort', filters.sort);
  params.set('page', String(filters.page ?? 1));
  params.set('limit', String(filters.limit ?? 4));
  return params.toString();
}

export async function getProductReviews(
  productId: string,
  filters: ReviewFilters = {},
  ctx: ReviewServiceContext = {}
): Promise<PaginatedProductReviewsResponse> {
  const page = filters.page ?? 1;
  const limit = filters.limit ?? 4;

  // Explicit Dev / Vercel Preview simulation scenarios (strictly isolated from Production)
  if ((import.meta.env.DEV || __VIDEYA_PREVIEW_DEMO__) && ctx.isDevPreview) {
    if (ctx.devScenario === 'api_offline') {
      return {
        reviews: [],
        summary: computeRatingBreakdown(productId, [], true),
        page,
        limit,
        totalMatching: 0,
        hasMore: false,
        source: 'backend_offline',
        backendMessage:
          'Simulated Dev Preview offline state: /api/v1/products/:productId/reviews is unreachable.',
      };
    }

    if (ctx.devScenario === 'empty') {
      return {
        reviews: [],
        summary: computeRatingBreakdown(productId, [], true),
        page,
        limit,
        totalMatching: 0,
        hasMore: false,
        source: 'dev_preview',
      };
    }

    const fixtureList = DEV_PRODUCT_REVIEWS_BY_PRODUCT[productId] ?? [];
    const summary = computeRatingBreakdown(productId, fixtureList, true);
    const filtered = applyClientFiltersAndSort(fixtureList, filters);
    const sliced = filtered.slice(0, page * limit);
    return {
      reviews: sliced,
      summary,
      page,
      limit,
      totalMatching: filtered.length,
      hasMore: sliced.length < filtered.length,
      source: 'dev_preview',
    };
  }

  try {
    const qs = buildReviewsQueryString(filters);
    const envelope = await apiClient.get<{
      reviews: ProductReview[];
      summary?: ReviewRatingBreakdown;
      totalMatching?: number;
      hasMore?: boolean;
    }>(`/products/${encodeURIComponent(productId)}/reviews?${qs}`);

    const data = envelope.data;
    const reviews = Array.isArray(data?.reviews) ? data.reviews : [];
    const summary = data?.summary ?? computeRatingBreakdown(productId, reviews, false);
    const totalMatching = data?.totalMatching ?? reviews.length;

    return {
      reviews,
      summary,
      page,
      limit,
      totalMatching,
      hasMore: data?.hasMore ?? reviews.length < totalMatching,
      source: reviews.length === 0 && summary.totalReviews === 0 ? 'empty_live' : 'backend_api',
    };
  } catch (err) {
    if (err instanceof ApiClientError && err.status === 404) {
      return {
        reviews: [],
        summary: computeRatingBreakdown(productId, [], false),
        page,
        limit,
        totalMatching: 0,
        hasMore: false,
        source: 'backend_offline',
        backendMessage:
          'Product reviews API (/api/v1/products/:productId/reviews) is awaiting backend deployment.',
      };
    }

    return {
      reviews: [],
      summary: computeRatingBreakdown(productId, [], false),
      page,
      limit,
      totalMatching: 0,
      hasMore: false,
      source: 'backend_offline',
      backendMessage:
        err instanceof Error
          ? err.message
          : 'Unable to load product reviews from the VIDEYA API.',
    };
  }
}

export async function getProductRatingSummary(
  productId: string,
  ctx: ReviewServiceContext = {}
): Promise<ReviewRatingBreakdown> {
  if ((import.meta.env.DEV || __VIDEYA_PREVIEW_DEMO__) && ctx.isDevPreview) {
    if (ctx.devScenario === 'empty' || ctx.devScenario === 'api_offline') {
      return computeRatingBreakdown(productId, [], true);
    }
    return computeRatingBreakdown(
      productId,
      DEV_PRODUCT_REVIEWS_BY_PRODUCT[productId] ?? [],
      true
    );
  }

  try {
    const res = await apiClient.get<ReviewRatingBreakdown>(
      `/products/${encodeURIComponent(productId)}/reviews/summary`
    );
    return res.data ?? computeRatingBreakdown(productId, [], false);
  } catch {
    return computeRatingBreakdown(productId, [], false);
  }
}

export async function getEligibleReviewItems(
  ctx: ReviewServiceContext = {}
): Promise<EligibleReviewOrderItem[]> {
  if ((import.meta.env.DEV || __VIDEYA_PREVIEW_DEMO__) && ctx.isDevPreview) {
    if (ctx.simulateEmpty || ctx.devScenario === 'empty' || ctx.devScenario === 'api_offline') {
      return [];
    }
    return DEV_ELIGIBLE_REVIEW_ITEMS;
  }

  try {
    const res = await apiClient.get<{ items: EligibleReviewOrderItem[] }>(
      '/customer/reviews/eligible-items',
      { credentials: 'include' }
    );
    return Array.isArray(res.data?.items) ? res.data.items : [];
  } catch {
    return [];
  }
}

interface SignedReviewUploadResponse {
  upload: {
    provider: 'cloudinary' | string;
    cloudName: string;
    apiKey: string;
    timestamp: number;
    folder: string;
    publicId: string;
    resourceType: string;
    signature: string;
    uploadUrl: string;
  };
}

interface CloudinaryDirectUploadResponse {
  public_id?: string;
  secure_url?: string;
  bytes?: number;
}

/**
 * Runs backend's 3-step signed Cloudinary flow for a single review image:
 * 1. POST /api/v1/customer/reviews/media/sign
 * 2. Direct multipart FormData upload to Cloudinary (without cookies)
 * 3. POST /api/v1/customer/reviews/media/confirm
 */
export async function uploadReviewImageWithSignedUrl(
  reviewId: string,
  file: File
): Promise<void> {
  const signEnvelope = await apiClient.post<SignedReviewUploadResponse>(
    '/customer/reviews/media/sign',
    {
      reviewId,
      filename: file.name,
      mimeType: file.type,
      sizeBytes: file.size,
    },
    { credentials: 'include' }
  );

  const signed = signEnvelope.data?.upload;
  if (!signed?.signature || !signed?.apiKey || !signed?.cloudName) {
    throw new Error(`Invalid Cloudinary upload signature received for ${file.name}.`);
  }

  const targetUrl =
    signed.uploadUrl ||
    `https://api.cloudinary.com/v1_1/${encodeURIComponent(signed.cloudName)}/${encodeURIComponent(signed.resourceType || 'image')}/upload`;

  const formData = new FormData();
  formData.append('file', file);
  formData.append('api_key', signed.apiKey);
  formData.append('timestamp', String(signed.timestamp));
  formData.append('signature', signed.signature);
  if (signed.folder) formData.append('folder', signed.folder);
  if (signed.publicId) formData.append('public_id', signed.publicId);

  const cloudRes = await fetch(targetUrl, {
    method: 'POST',
    body: formData,
  });

  if (!cloudRes.ok) {
    const errText = await cloudRes.text().catch(() => '');
    throw new Error(
      `Cloudinary direct upload failed (${cloudRes.status})${errText ? `: ${errText.slice(0, 120)}` : ''}`
    );
  }

  const uploaded = (await cloudRes.json()) as CloudinaryDirectUploadResponse;
  if (!uploaded.secure_url) {
    throw new Error(`Cloudinary did not return a secure URL for ${file.name}.`);
  }

  await apiClient.post(
    '/customer/reviews/media/confirm',
    {
      reviewId,
      publicId: uploaded.public_id || signed.publicId,
      secureUrl: uploaded.secure_url,
      mimeType: file.type,
      sizeBytes: file.size,
    },
    { credentials: 'include' }
  );
}

export async function submitProductReview(
  payload: ReviewSubmissionPayload
): Promise<ReviewSubmissionResult> {
  const { imageFiles = [], ...jsonBody } = payload;

  try {
    const createdEnvelope = await apiClient.post<{
      review: ProductReview;
      message?: string;
    }>(
      '/customer/reviews',
      {
        ...jsonBody,
        title: jsonBody.title?.trim() || undefined,
        comment: jsonBody.comment.trim(),
      },
      { credentials: 'include' }
    );
    const created = createdEnvelope.data;

    let uploadedMediaCount = 0;
    const failedUploadFiles: string[] = [];

    if (imageFiles.length > 0 && created?.review?.id) {
      for (const file of imageFiles) {
        try {
          await uploadReviewImageWithSignedUrl(created.review.id, file);
          uploadedMediaCount += 1;
        } catch {
          failedUploadFiles.push(file.name);
        }
      }
    }

    const baseMessage =
      created?.message ??
      'Your review was submitted and is queued for moderation before publication.';
    const mediaNote =
      failedUploadFiles.length > 0
        ? ` (${uploadedMediaCount}/${imageFiles.length} photos uploaded; failed: ${failedUploadFiles.join(', ')}. Retry image upload without resubmitting the review.)`
        : uploadedMediaCount > 0
          ? ` (${uploadedMediaCount} garment ${uploadedMediaCount === 1 ? 'photo' : 'photos'} uploaded cleanly.)`
          : '';

    return {
      submitted: true,
      review: created?.review,
      uploadedMediaCount,
      failedUploadFiles,
      statusMessage: `${baseMessage}${mediaNote}`,
      moderationNote: created?.review?.moderationStatus ?? 'Submitted',
    };
  } catch (err) {
    const message =
      err instanceof Error
        ? err.message
        : 'Review submission API is not connected yet.';

    return {
      submitted: false,
      pendingBackendConnection: true,
      statusMessage: `Unable to save review on the server right now: ${message}`,
    };
  }
}

export async function getMyReviews(
  ctx: ReviewServiceContext = {}
): Promise<CustomerReviewHistoryResponse> {
  if ((import.meta.env.DEV || __VIDEYA_PREVIEW_DEMO__) && ctx.isDevPreview) {
    if (ctx.simulateEmpty) {
      return { reviews: [], source: 'dev_preview' };
    }
    return {
      reviews: DEV_CUSTOMER_REVIEW_HISTORY,
      source: 'dev_preview',
    };
  }

  try {
    const res = await apiClient.get<{ reviews: CustomerReviewHistoryItem[] }>(
      '/customer/reviews',
      { credentials: 'include' }
    );
    return {
      reviews: Array.isArray(res.data?.reviews) ? res.data.reviews : [],
      source: 'backend_api',
    };
  } catch (err) {
    return {
      reviews: [],
      source: 'backend_offline',
      backendMessage:
        err instanceof Error
          ? err.message
          : 'Unable to reach /api/v1/customer/reviews.',
    };
  }
}

export async function getReviewByOrderItem(
  orderItemId: string,
  ctx: ReviewServiceContext = {}
): Promise<CustomerReviewHistoryItem | null> {
  if ((import.meta.env.DEV || __VIDEYA_PREVIEW_DEMO__) && ctx.isDevPreview) {
    return (
      DEV_CUSTOMER_REVIEW_HISTORY.find((r) => r.orderItemId === orderItemId) ?? null
    );
  }

  try {
    const res = await apiClient.get<{ review: CustomerReviewHistoryItem | null }>(
      `/customer/reviews/order-item/${encodeURIComponent(orderItemId)}`,
      { credentials: 'include' }
    );
    return res.data?.review ?? null;
  } catch {
    return null;
  }
}

export interface HelpfulVoteResult {
  ok: boolean;
  helpfulCount?: number;
  message?: string;
}

/**
 * Records an authenticated or session helpful vote for a published review.
 * Contract: POST /api/v1/reviews/:reviewId/helpful
 * Never fakes backend persistence when offline or returning 404/503.
 */
export async function voteReviewHelpful(
  reviewId: string,
  ctx: ReviewServiceContext & { currentCount?: number } = {}
): Promise<HelpfulVoteResult> {
  if ((import.meta.env.DEV || __VIDEYA_PREVIEW_DEMO__) && ctx.isDevPreview) {
    return {
      ok: true,
      helpfulCount: (ctx.currentCount ?? 0) + 1,
      message: 'DEMO / MOCK PREVIEW — Helpful vote counted locally.',
    };
  }

  try {
    const res = await apiClient.post<{ helpfulCount?: number }>(
      `/reviews/${encodeURIComponent(reviewId)}/helpful`,
      {},
      { credentials: 'include', timeoutMs: 2500 }
    );
    return {
      ok: true,
      helpfulCount:
        typeof res.data?.helpfulCount === 'number'
          ? res.data.helpfulCount
          : (ctx.currentCount ?? 0) + 1,
    };
  } catch (err) {
    const msg =
      err instanceof Error
        ? err.message
        : 'Helpful vote endpoint (/api/v1/reviews/:reviewId/helpful) offline.';
    return {
      ok: false,
      message: `Helpful vote not saved: ${msg}`,
    };
  }
}
