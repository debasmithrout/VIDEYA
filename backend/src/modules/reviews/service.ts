import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ServiceUnavailableError,
  ValidationError,
} from '../../utils/errors.js';
import { recordAdminMutationLog } from '../../utils/adminAudit.js';
import { addIstDays, toIstDateString, toIstIsoTimestamp } from '../../utils/ist.js';
import type { AdminCatalogRepositoryPort, MediaStorageProviderPort } from '../admin-catalog/ports.js';
import type { MediaUploadSignatureResult } from '../admin-catalog/types.js';
import type { AdminAuditLogRepositoryPort } from '../auth/ports.js';
import type { AdminPermission, AdminStaffRecord, CustomerRecord } from '../auth/types.js';
import type { OrderRepositoryPort } from '../orders/ports.js';
import type { ReturnRepositoryPort } from '../returns/ports.js';
import { ACTIVE_NON_TERMINAL_RETURN_STATUSES } from '../returns/stateMachine.js';
import type { ReviewsRepositoryPort } from './ports.js';
import type {
  AdminProductReviewDto,
  AdminReviewDashboardSummaryDto,
  CustomerProductReviewDto,
  EligibleReviewOrderItemDto,
  PublicProductReviewDto,
  ReviewFittingFeedback,
  ReviewModerationHistoryRecord,
  ReviewRatingBreakdownDto,
  ReviewReportRecord,
  StoredReviewRecord,
} from './types.js';

const ALLOWED_REVIEW_IMAGE_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_REVIEW_IMAGES = 4;
const MAX_REVIEW_IMAGE_BYTES = 5 * 1024 * 1024;
const HTML_TAG_OR_SCRIPT_RE = /<[^>]*>|javascript:|vbscript:/i;

function assertSafeReviewText(value: string, fieldName: string): string {
  const trimmed = value.trim();
  if (HTML_TAG_OR_SCRIPT_RE.test(trimmed)) {
    throw new ValidationError(`HTML tags or script constructs are not allowed in ${fieldName}.`, {
      field: fieldName,
    });
  }
  return trimmed;
}

function maskEmail(email: string): string {
  const [local, domain] = email.split('@');
  if (!local || !domain) return '***';
  return `${local.slice(0, 2)}***@${domain}`;
}

function maskPublicReviewerName(fullName: string): string {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'VIDEYA Client';
  if (parts.length === 1) return parts[0]!;
  return `${parts[0]} ${parts[parts.length - 1]![0]!.toUpperCase()}.`;
}

function toPublicReviewDto(rev: StoredReviewRecord): PublicProductReviewDto {
  return {
    id: rev.id,
    productId: rev.productId,
    productSlug: rev.productSlug,
    productTitle: rev.productTitle,
    reviewerName: maskPublicReviewerName(rev.customerDisplayName),
    rating: rev.rating,
    fabricRating: rev.fabricRating,
    qualityRating: rev.qualityRating,
    fitting: rev.fitting,
    title: rev.title,
    comment: rev.comment,
    images: rev.images.map((img) => ({
      id: img.id,
      url: img.url,
      alt: img.alt,
      mimeType: img.mimeType,
    })),
    purchasedSize: rev.purchasedSize,
    purchasedColor: rev.purchasedColor,
    verifiedPurchase: rev.verifiedPurchase,
    moderationStatus: rev.moderationStatus,
    helpfulCount: rev.helpfulCount,
    helpfulVotesSupported: true,
    officialResponse:
      rev.officialResponse && !rev.officialResponse.deletedAt
        ? {
            id: rev.officialResponse.id,
            authorName: rev.officialResponse.authorName,
            authorRole: rev.officialResponse.authorRole,
            message: rev.officialResponse.message,
            createdAt: rev.officialResponse.createdAt,
          }
        : null,
    createdAt: rev.createdAt,
  };
}

function toCustomerReviewDto(rev: StoredReviewRecord): CustomerProductReviewDto {
  return {
    id: rev.id,
    productId: rev.productId,
    productSlug: rev.productSlug,
    productTitle: rev.productTitle,
    productImagePublicId: rev.productImagePublicId,
    orderId: rev.orderId,
    orderNumber: rev.orderNumber,
    orderItemId: rev.orderItemId,
    reviewerName: maskPublicReviewerName(rev.customerDisplayName),
    rating: rev.rating,
    fabricRating: rev.fabricRating,
    qualityRating: rev.qualityRating,
    fitting: rev.fitting,
    title: rev.title,
    comment: rev.comment,
    images: rev.images.map((img) => ({
      id: img.id,
      url: img.url,
      alt: img.alt,
      mimeType: img.mimeType,
    })),
    purchasedSize: rev.purchasedSize,
    purchasedColor: rev.purchasedColor,
    verifiedPurchase: rev.verifiedPurchase,
    moderationStatus: rev.moderationStatus,
    ...(rev.moderationStatus === 'Rejected' && rev.rejectionReason
      ? { rejectionReason: rev.rejectionReason }
      : {}),
    helpfulCount: rev.helpfulCount,
    helpfulVotesSupported: true,
    officialResponse:
      rev.officialResponse && !rev.officialResponse.deletedAt
        ? {
            id: rev.officialResponse.id,
            authorName: rev.officialResponse.authorName,
            authorRole: rev.officialResponse.authorRole,
            message: rev.officialResponse.message,
            createdAt: rev.officialResponse.createdAt,
          }
        : null,
    createdAt: rev.createdAt,
    updatedAt: rev.updatedAt,
  };
}

function toAdminReviewDto(rev: StoredReviewRecord, canSeePii: boolean): AdminProductReviewDto {
  return {
    id: rev.id,
    customerId: rev.customerId,
    customerDisplayName: rev.customerDisplayName,
    ...(canSeePii
      ? { customerEmail: rev.customerEmail }
      : { customerEmail: maskEmail(rev.customerEmail) }),
    orderId: rev.orderId,
    orderNumber: rev.orderNumber,
    orderItemId: rev.orderItemId,
    purchaseDateIst: rev.purchaseDateIst,
    productId: rev.productId,
    productName: rev.productTitle,
    productSku: rev.productSku,
    productCategory: rev.productCategory,
    productImageUrl: rev.productImagePublicId,
    purchasedSize: rev.purchasedSize,
    purchasedVariant: `${rev.purchasedSize} / ${rev.purchasedColor}`,
    rating: rev.rating,
    fabricRating: rev.fabricRating,
    fitting: rev.fitting,
    qualityRating: rev.qualityRating,
    title: rev.title,
    comment: rev.comment,
    images: rev.images,
    verifiedPurchase: rev.verifiedPurchase,
    moderationStatus: rev.adminStatus,
    rejectionReason: rev.rejectionReason,
    internalNote: rev.internalNote,
    hideReason: rev.hideReason,
    reportCount: rev.reports.filter((r) => r.status === 'open').length,
    reports: rev.reports,
    officialResponse:
      rev.officialResponse && !rev.officialResponse.deletedAt ? rev.officialResponse : null,
    moderationHistory: rev.moderationHistory,
    submittedAt: rev.createdAt,
  };
}

export function computePublicRatingBreakdown(
  productId: string,
  publishedReviews: StoredReviewRecord[]
): ReviewRatingBreakdownDto {
  const totalReviews = publishedReviews.length;
  const counts: Record<1 | 2 | 3 | 4 | 5, number> = { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 };
  let sum = 0;
  let verifiedReviewsCount = 0;
  let withPhotosCount = 0;

  for (const rev of publishedReviews) {
    const bucket = Math.min(5, Math.max(1, Math.round(rev.rating))) as 1 | 2 | 3 | 4 | 5;
    counts[bucket] += 1;
    sum += rev.rating;
    if (rev.verifiedPurchase) verifiedReviewsCount += 1;
    if (rev.images.length > 0) withPhotosCount += 1;
  }

  return {
    productId,
    averageRating: totalReviews > 0 ? Number((sum / totalReviews).toFixed(1)) : null,
    totalReviews,
    verifiedReviewsCount,
    withPhotosCount,
    helpfulVotesSupported: true,
    distribution: ([5, 4, 3, 2, 1] as const).map((star) => ({
      rating: star,
      count: counts[star],
      percentage: totalReviews > 0 ? Math.round((counts[star] / totalReviews) * 100) : 0,
    })),
  };
}

export class ReviewsService {
  constructor(
    private readonly reviewRepo: ReviewsRepositoryPort,
    private readonly orderRepo: OrderRepositoryPort,
    private readonly returnRepo: ReturnRepositoryPort,
    private readonly catalogRepo: AdminCatalogRepositoryPort,
    private readonly mediaProvider: MediaStorageProviderPort,
    private readonly auditRepo: AdminAuditLogRepositoryPort
  ) {}

  private async getInvalidatedQtyByOrderItem(orderId: string): Promise<Map<string, number>> {
    if (!this.returnRepo.isConfigured()) return new Map();
    const rets = await this.returnRepo.listByOrderId(orderId);
    const map = new Map<string, number>();
    for (const r of rets) {
      if (r.status === 'Closed') {
        const hadAcceptedReturn =
          r.refund?.status === 'completed' ||
          r.items.some((it) => it.restockablePassedQty + it.defectClaimPassedQty > 0);
        if (!hadAcceptedReturn) continue;
        for (const it of r.items) {
          const accepted = it.restockablePassedQty + it.defectClaimPassedQty;
          if (accepted > 0) {
            map.set(it.orderItemId, (map.get(it.orderItemId) ?? 0) + accepted);
          }
        }
        continue;
      }

      if (!ACTIVE_NON_TERMINAL_RETURN_STATUSES.has(r.status)) continue;
      if (r.status === 'Inspection Failed' || r.status === 'Rejected' || r.status === 'Cancelled') {
        continue;
      }
      for (const it of r.items) {
        const qty =
          r.status === 'Refunded' || r.status === 'Refund Pending' || r.status === 'Inspection Passed'
            ? it.restockablePassedQty + it.defectClaimPassedQty
            : r.status === 'Requested'
              ? it.requestedQty
              : it.approvedQty;
        map.set(it.orderItemId, (map.get(it.orderItemId) ?? 0) + qty);
      }
    }
    return map;
  }

  // ---- Public Reviews ----

  async getPublicProductReviews(
    productId: string,
    filters: {
      rating?: number;
      withPhotos?: boolean;
      verifiedOnly?: boolean;
      sort?: 'most_recent' | 'highest_rated' | 'lowest_rated' | 'most_helpful';
      page: number;
      limit: number;
    }
  ): Promise<{
    reviews: PublicProductReviewDto[];
    summary: ReviewRatingBreakdownDto;
    totalMatching: number;
    hasMore: boolean;
  }> {
    const published = (await this.reviewRepo.listPublicPublishedByProduct(productId)).filter(
      (r) => r.moderationStatus === 'Published' && !r.withdrawnAt
    );

    const summary = computePublicRatingBreakdown(productId, published);
    let filtered = [...published];

    if (filters.rating !== undefined) {
      filtered = filtered.filter((r) => Math.round(r.rating) === filters.rating);
    }
    if (filters.withPhotos) {
      filtered = filtered.filter((r) => r.images.length > 0);
    }
    if (filters.verifiedOnly) {
      filtered = filtered.filter((r) => r.verifiedPurchase);
    }

    const sort = filters.sort ?? 'most_recent';
    filtered.sort((a, b) => {
      if (sort === 'highest_rated') return b.rating - a.rating || b.createdAt.localeCompare(a.createdAt);
      if (sort === 'lowest_rated') return a.rating - b.rating || b.createdAt.localeCompare(a.createdAt);
      if (sort === 'most_helpful') return b.helpfulCount - a.helpfulCount || b.createdAt.localeCompare(a.createdAt);
      return b.createdAt.localeCompare(a.createdAt);
    });

    const start = (filters.page - 1) * filters.limit;
    const paged = filtered.slice(start, start + filters.limit);

    return {
      reviews: paged.map(toPublicReviewDto),
      summary,
      totalMatching: filtered.length,
      hasMore: start + paged.length < filtered.length,
    };
  }

  async getPublicRatingSummary(productId: string): Promise<ReviewRatingBreakdownDto> {
    const published = (await this.reviewRepo.listPublicPublishedByProduct(productId)).filter(
      (r) => r.moderationStatus === 'Published' && !r.withdrawnAt
    );
    return computePublicRatingBreakdown(productId, published);
  }

  // ---- Customer Review Flows ----

  async getEligibleOrderItems(customerId: string): Promise<EligibleReviewOrderItemDto[]> {
    const orders = await this.orderRepo.listByCustomerId(customerId);
    const eligibleOrders = orders.filter(
      (o) => o.orderStatus === 'delivered' && o.paymentStatus !== 'refunded'
    );

    const results: EligibleReviewOrderItemDto[] = [];
    for (const order of eligibleOrders) {
      const returnedQtyMap = await this.getInvalidatedQtyByOrderItem(order.id);
      for (const item of order.items) {
        const returned = returnedQtyMap.get(item.id) ?? 0;
        if (returned >= item.quantity) continue;
        const existing = await this.reviewRepo.findByOrderItemId(item.id);
        if (existing && !existing.withdrawnAt) continue;

        results.push({
          orderId: order.id,
          orderNumber: order.orderNumber,
          orderDate: order.createdAt,
          deliveredAt: order.deliveryOtpVerifiedAt ?? order.updatedAt,
          orderItemId: item.id,
          productId: item.productId,
          productSlug: item.slug,
          productTitle: item.title,
          productImagePublicId: item.publicId,
          size: item.size,
          colorName: item.colorName,
          existingReviewId: null,
        });
      }
    }

    return results;
  }

  async submitCustomerReview(
    customer: CustomerRecord,
    input: {
      productId: string;
      orderId?: string;
      orderItemId?: string;
      rating: number;
      fabricRating?: number;
      qualityRating?: number;
      fitting?: ReviewFittingFeedback;
      title?: string;
      comment: string;
    },
    requestId?: string
  ): Promise<CustomerProductReviewDto> {
    const comment = assertSafeReviewText(input.comment, 'comment');
    if (comment.length < 15 || comment.length > 1000) {
      throw new ValidationError('Review comment must be between 15 and 1000 characters.');
    }

    const title = input.title !== undefined ? assertSafeReviewText(input.title, 'title') : undefined;
    if (title !== undefined && title.length > 100) {
      throw new ValidationError('Review title cannot exceed 100 characters.');
    }

    // Verified-purchase eligibility check strictly server-side
    const orders = await this.orderRepo.listByCustomerId(customer.id);
    let matchingOrder = input.orderId
      ? orders.find((o) => o.id === input.orderId || o.orderNumber === input.orderId)
      : undefined;

    if (!matchingOrder && !input.orderId) {
      const candidateDelivered = orders.filter(
        (o) =>
          o.orderStatus === 'delivered' &&
          o.paymentStatus !== 'refunded' &&
          o.items.some((it) =>
            input.orderItemId ? it.id === input.orderItemId : it.productId === input.productId
          )
      );
      for (const candidate of candidateDelivered) {
        const candidateItem = candidate.items.find((it) =>
          input.orderItemId ? it.id === input.orderItemId : it.productId === input.productId
        );
        if (!candidateItem) continue;
        const dup = await this.reviewRepo.findByOrderItemId(candidateItem.id);
        if (!dup || dup.withdrawnAt) {
          matchingOrder = candidate;
          break;
        }
      }
      if (!matchingOrder) {
        matchingOrder = orders.find((o) =>
          o.items.some((it) =>
            input.orderItemId ? it.id === input.orderItemId : it.productId === input.productId
          )
        );
      }
    }

    if (!matchingOrder) {
      throw new ForbiddenError(
        'Verified purchase required: no matching order found for this customer and product.',
        'VERIFIED_PURCHASE_REQUIRED'
      );
    }

    if (matchingOrder.orderStatus !== 'delivered') {
      throw new ConflictError(
        `Reviews can only be submitted after delivery completion (current status: "${matchingOrder.orderStatus}").`,
        'REVIEW_ORDER_NOT_DELIVERED'
      );
    }

    if (matchingOrder.paymentStatus === 'refunded') {
      throw new ConflictError('Refunded orders are not eligible for product reviews.', 'REVIEW_ORDER_REFUNDED');
    }

    const matchedItem = matchingOrder.items.find((it) =>
      input.orderItemId ? it.id === input.orderItemId : it.productId === input.productId
    );
    if (!matchedItem || matchedItem.productId !== input.productId) {
      throw new ValidationError('Reviewed productId does not match purchased order item.');
    }

    const returnedQtyMap = await this.getInvalidatedQtyByOrderItem(matchingOrder.id);
    const returnedQty = returnedQtyMap.get(matchedItem.id) ?? 0;
    if (returnedQty >= matchedItem.quantity) {
      throw new ConflictError(
        'This purchased order item has been returned/refunded and is no longer eligible for review.',
        'REVIEW_ITEM_RETURNED'
      );
    }

    const duplicate = await this.reviewRepo.findByOrderItemId(matchedItem.id);
    if (duplicate && !duplicate.withdrawnAt) {
      throw new ConflictError(
        `A review already exists for order item "${matchedItem.id}".`,
        'DUPLICATE_REVIEW'
      );
    }

    const product = this.catalogRepo.isConfigured()
      ? await this.catalogRepo.findProductById(matchedItem.productId)
      : null;

    const created = await this.reviewRepo.createReviewAtomic({
      customerId: customer.id,
      customerDisplayName: customer.fullName,
      customerEmail: customer.email,
      orderId: matchingOrder.id,
      orderNumber: matchingOrder.orderNumber,
      orderItemId: matchedItem.id,
      purchaseDateIst: toIstIsoTimestamp(matchingOrder.createdAt),
      productId: matchedItem.productId,
      productSlug: matchedItem.slug,
      productTitle: matchedItem.title,
      productSku: matchedItem.sku,
      productCategory: product?.category ?? 'outerwear',
      productImagePublicId: product?.media.frontImage || matchedItem.publicId,
      purchasedSize: matchedItem.size,
      purchasedColor: matchedItem.colorName,
      rating: input.rating,
      fabricRating: input.fabricRating,
      qualityRating: input.qualityRating,
      fitting: input.fitting,
      title,
      comment,
      verifiedPurchase: true,
    });

    await this.auditRepo.appendLog({
      adminId: 'SYSTEM_CUSTOMER_ACTION',
      adminName: customer.fullName,
      adminRole: 'CONTENT_STAFF',
      action: 'review.submitted',
      resourceType: 'review',
      resourceLabel: created.id,
      metadataJson: {
        requestId,
        customerId: customer.id,
        productId: created.productId,
        orderItemId: created.orderItemId,
      },
    });

    return toCustomerReviewDto(created);
  }

  async getCustomerReviews(customerId: string): Promise<CustomerProductReviewDto[]> {
    return (await this.reviewRepo.listByCustomerId(customerId))
      .filter((r) => !r.withdrawnAt)
      .map(toCustomerReviewDto);
  }

  async getCustomerReviewByOrderItem(
    customerId: string,
    orderItemId: string
  ): Promise<CustomerProductReviewDto | null> {
    const rev = await this.reviewRepo.findByOrderItemId(orderItemId);
    if (!rev || rev.customerId !== customerId || rev.withdrawnAt) {
      return null;
    }
    return toCustomerReviewDto(rev);
  }

  async updateCustomerReview(
    customer: CustomerRecord,
    reviewId: string,
    patch: {
      rating?: number;
      fabricRating?: number;
      qualityRating?: number;
      fitting?: ReviewFittingFeedback;
      title?: string;
      comment?: string;
    },
    requestId?: string
  ): Promise<CustomerProductReviewDto> {
    if (
      patch.rating === undefined &&
      patch.fabricRating === undefined &&
      patch.qualityRating === undefined &&
      patch.fitting === undefined &&
      patch.title === undefined &&
      patch.comment === undefined
    ) {
      throw new ValidationError('At least one updatable review field must be provided.');
    }

    const existing = await this.reviewRepo.findById(reviewId);
    if (!existing || existing.customerId !== customer.id || existing.withdrawnAt) {
      throw new NotFoundError(`Review "${reviewId}" was not found.`);
    }

    if (
      existing.adminStatus === 'rejected' ||
      existing.adminStatus === 'hidden' ||
      existing.adminStatus === 'reported'
    ) {
      throw new ConflictError(
        `Reviews in "${existing.moderationStatus}" state cannot be modified by customer.`,
        'REVIEW_EDIT_FORBIDDEN'
      );
    }

    const nextComment =
      patch.comment !== undefined ? assertSafeReviewText(patch.comment, 'comment') : undefined;
    if (nextComment !== undefined && (nextComment.length < 15 || nextComment.length > 1000)) {
      throw new ValidationError('Review comment must be between 15 and 1000 characters.');
    }

    const nextTitle = patch.title !== undefined ? assertSafeReviewText(patch.title, 'title') : undefined;

    const updated = await this.reviewRepo.updateCustomerReview(reviewId, customer.id, {
      ...patch,
      ...(nextComment !== undefined ? { comment: nextComment } : {}),
      ...(nextTitle !== undefined ? { title: nextTitle } : {}),
      moderationStatus: 'Pending Moderation',
      adminStatus: 'pending',
    });
    if (!updated) throw new NotFoundError(`Review "${reviewId}" was not found.`);

    await this.auditRepo.appendLog({
      adminId: 'SYSTEM_CUSTOMER_ACTION',
      adminName: customer.fullName,
      adminRole: 'CONTENT_STAFF',
      action: 'review.updated',
      resourceType: 'review',
      resourceLabel: reviewId,
      metadataJson: { requestId, customerId: customer.id },
    });

    return toCustomerReviewDto(updated);
  }

  async withdrawCustomerReview(
    customer: CustomerRecord,
    reviewId: string,
    requestId?: string
  ): Promise<void> {
    const existing = await this.reviewRepo.findById(reviewId);
    if (!existing || existing.customerId !== customer.id || existing.withdrawnAt) {
      throw new NotFoundError(`Review "${reviewId}" was not found.`);
    }

    await this.reviewRepo.updateCustomerReview(reviewId, customer.id, {
      moderationStatus: 'Hidden',
      adminStatus: 'hidden',
      withdrawnAt: new Date().toISOString(),
    });

    await this.auditRepo.appendLog({
      adminId: 'SYSTEM_CUSTOMER_ACTION',
      adminName: customer.fullName,
      adminRole: 'CONTENT_STAFF',
      action: 'review.withdrawn',
      resourceType: 'review',
      resourceLabel: reviewId,
      metadataJson: { requestId, customerId: customer.id },
    });
  }

  async createReviewImageUploadIntent(
    customerId: string,
    reviewId: string,
    files: Array<{ filename: string; mimeType: string; sizeBytes: number }>
  ): Promise<MediaUploadSignatureResult[]> {
    const review = await this.reviewRepo.findById(reviewId);
    if (!review || review.customerId !== customerId || review.withdrawnAt) {
      throw new NotFoundError(`Review "${reviewId}" was not found.`);
    }

    if (files.length === 0 || review.images.length + files.length > MAX_REVIEW_IMAGES) {
      throw new ValidationError(`Up to ${MAX_REVIEW_IMAGES} images allowed per review.`);
    }

    for (const f of files) {
      if (!ALLOWED_REVIEW_IMAGE_MIMES.has(f.mimeType)) {
        throw new ValidationError(`Unsupported MIME type "${f.mimeType}". Allowed: JPG, PNG, WebP.`);
      }
      if (!Number.isInteger(f.sizeBytes) || f.sizeBytes <= 0 || f.sizeBytes > MAX_REVIEW_IMAGE_BYTES) {
        throw new ValidationError(`Image "${f.filename}" exceeds maximum 5 MB size limit.`);
      }
    }

    const uploads: MediaUploadSignatureResult[] = [];
    for (let i = 0; i < files.length; i++) {
      uploads.push(
        await this.mediaProvider.createUploadSignature({
          folder: 'reviews',
          publicIdPrefix: `review-${reviewId.slice(0, 8)}-${i + 1}`,
          resourceType: 'image',
        })
      );
    }
    return uploads;
  }

  async signReviewMedia(
    customerId: string,
    input: {
      reviewId: string;
      filename?: string;
      mimeType: string;
      sizeBytes: number;
    }
  ): Promise<MediaUploadSignatureResult> {
    const review = await this.reviewRepo.findById(input.reviewId);
    if (!review || review.customerId !== customerId || review.withdrawnAt) {
      throw new NotFoundError(`Review "${input.reviewId}" was not found.`);
    }

    if (review.images.length >= MAX_REVIEW_IMAGES) {
      throw new ValidationError(`Up to ${MAX_REVIEW_IMAGES} images allowed per review.`);
    }

    if (!ALLOWED_REVIEW_IMAGE_MIMES.has(input.mimeType)) {
      throw new ValidationError(`Unsupported MIME type "${input.mimeType}". Allowed: JPG, PNG, WebP.`);
    }

    if (!Number.isInteger(input.sizeBytes) || input.sizeBytes <= 0 || input.sizeBytes > MAX_REVIEW_IMAGE_BYTES) {
      throw new ValidationError('Review image exceeds maximum 5 MB size limit.');
    }

    return this.mediaProvider.createUploadSignature({
      folder: 'reviews',
      publicIdPrefix: `review-${input.reviewId.slice(0, 8)}-${review.images.length + 1}`,
      resourceType: 'image',
    });
  }

  async confirmReviewMedia(
    customerId: string,
    input: {
      reviewId: string;
      publicId: string;
      secureUrl: string;
      mimeType: string;
      sizeBytes: number;
      alt?: string;
    }
  ): Promise<{
    media: {
      id: string;
      publicId: string;
      url: string;
      alt: string;
      mimeType: string;
      sizeBytes: number;
      uploadedAt: string;
    };
    imagesCount: number;
  }> {
    const review = await this.reviewRepo.findById(input.reviewId);
    if (!review || review.customerId !== customerId || review.withdrawnAt) {
      throw new NotFoundError(`Review "${input.reviewId}" was not found.`);
    }

    if (review.images.length >= MAX_REVIEW_IMAGES) {
      throw new ValidationError(`Up to ${MAX_REVIEW_IMAGES} images allowed per review.`);
    }

    if (!ALLOWED_REVIEW_IMAGE_MIMES.has(input.mimeType)) {
      throw new ValidationError(`Unsupported MIME type "${input.mimeType}". Allowed: JPG, PNG, WebP.`);
    }

    if (!Number.isInteger(input.sizeBytes) || input.sizeBytes <= 0 || input.sizeBytes > MAX_REVIEW_IMAGE_BYTES) {
      throw new ValidationError('Review image exceeds maximum 5 MB size limit.');
    }

    const publicId = input.publicId.trim();
    if (!publicId.startsWith('videya/reviews/') || publicId.includes('..') || /\s/.test(publicId)) {
      throw new ValidationError('Invalid Cloudinary publicId prefix; expected videya/reviews/...');
    }

    let parsedUrl: URL;
    try {
      parsedUrl = new URL(input.secureUrl);
    } catch {
      throw new ValidationError('Invalid Cloudinary secureUrl.');
    }

    if (
      parsedUrl.protocol !== 'https:' ||
      parsedUrl.hostname !== 'res.cloudinary.com' ||
      !parsedUrl.pathname.includes('/videya/reviews/')
    ) {
      throw new ValidationError('secureUrl must be a valid https://res.cloudinary.com/.../videya/reviews/... asset URL.');
    }

    const mediaProviderExt = this.mediaProvider as MediaStorageProviderPort & {
      getCloudName?: () => string | undefined;
      verifyReviewMediaAsset?: (verifyInput: {
        publicId: string;
        secureUrl?: string;
        existingReviewImagesCount?: number;
      }) => Promise<{
        publicId: string;
        secureUrl: string;
        mimeType: string;
        sizeBytes: number;
      }>;
    };
    const configuredCloudName = mediaProviderExt.getCloudName?.();
    if (configuredCloudName && !parsedUrl.pathname.startsWith(`/${configuredCloudName}/`)) {
      throw new ValidationError('secureUrl cloudName does not match configured Cloudinary account.');
    }

    let verifiedPublicId = publicId;
    let verifiedSecureUrl = input.secureUrl;
    let verifiedMimeType = input.mimeType;
    let verifiedSizeBytes = input.sizeBytes;

    if (typeof mediaProviderExt.verifyReviewMediaAsset === 'function') {
      const verified = await mediaProviderExt.verifyReviewMediaAsset({
        publicId,
        secureUrl: input.secureUrl,
        existingReviewImagesCount: review.images.length,
      });
      verifiedPublicId = verified.publicId;
      verifiedSecureUrl = verified.secureUrl;
      verifiedMimeType = verified.mimeType;
      verifiedSizeBytes = verified.sizeBytes;
    }

    const safeAlt = assertSafeReviewText(input.alt ?? `${review.productTitle} review photo`, 'alt');
    if (!this.reviewRepo.addReviewMedia) {
      throw new ServiceUnavailableError(
        'Review media persistence repository is not configured.',
        'DATABASE_SERVICE_UNCONFIGURED'
      );
    }

    const uploadedAt = toIstIsoTimestamp();
    const persisted = await this.reviewRepo.addReviewMedia({
      reviewId: review.id,
      publicId: verifiedPublicId,
      url: verifiedSecureUrl,
      alt: safeAlt,
      mimeType: verifiedMimeType,
      sizeBytes: verifiedSizeBytes,
      uploadedAt,
    });

    const refreshed = await this.reviewRepo.findById(review.id);

    return {
      media: {
        id: persisted.id,
        publicId: persisted.publicId ?? verifiedPublicId,
        url: persisted.url,
        alt: persisted.alt,
        mimeType: persisted.mimeType,
        sizeBytes: persisted.sizeBytes ?? verifiedSizeBytes,
        uploadedAt: persisted.uploadedAt,
      },
      imagesCount: refreshed?.images.length ?? review.images.length + 1,
    };
  }

  // ---- Admin Review Moderation & Insights ----

  private filterAdminReviews(
    list: StoredReviewRecord[],
    filters: {
      search?: string;
      dateRange?: 'all' | 'today' | 'last_7_days' | 'last_30_days';
      productId?: string;
      customerId?: string;
      category?: string;
      rating?: string;
      status?: string;
      reportedOnly?: boolean;
      withPhotosOnly?: boolean;
      verifiedOnly?: boolean;
    }
  ): StoredReviewRecord[] {
    let items = list.filter((r) => !r.withdrawnAt);

    if (filters.dateRange && filters.dateRange !== 'all') {
      const todayIst = toIstDateString();
      const startIst =
        filters.dateRange === 'today'
          ? todayIst
          : filters.dateRange === 'last_7_days'
            ? addIstDays(todayIst, -6)
            : addIstDays(todayIst, -29);
      items = items.filter((r) => toIstDateString(Date.parse(r.createdAt)) >= startIst);
    }

    if (filters.productId) items = items.filter((r) => r.productId === filters.productId);
    if (filters.customerId) items = items.filter((r) => r.customerId === filters.customerId);
    if (filters.category && filters.category !== 'all') {
      items = items.filter((r) => r.productCategory === filters.category);
    }
    if (filters.rating && filters.rating !== 'all') {
      const target = Number(filters.rating);
      items = items.filter((r) => Math.round(r.rating) === target);
    }
    if (filters.status && filters.status !== 'all') {
      if (filters.status === 'reported') {
        items = items.filter(
          (r) => r.adminStatus === 'reported' || r.reports.some((rep) => rep.status === 'open')
        );
      } else {
        items = items.filter((r) => r.adminStatus === filters.status);
      }
    }
    if (filters.reportedOnly) {
      items = items.filter((r) => r.reports.some((rep) => rep.status === 'open'));
    }
    if (filters.withPhotosOnly) {
      items = items.filter((r) => r.images.length > 0);
    }
    if (filters.verifiedOnly) {
      items = items.filter((r) => r.verifiedPurchase);
    }
    if (filters.search?.trim()) {
      const q = filters.search.trim().toLowerCase();
      items = items.filter(
        (r) =>
          r.productTitle.toLowerCase().includes(q) ||
          r.productSku.toLowerCase().includes(q) ||
          r.customerDisplayName.toLowerCase().includes(q) ||
          r.comment.toLowerCase().includes(q) ||
          r.orderNumber.toLowerCase().includes(q)
      );
    }

    return items;
  }

  private buildSummary(items: StoredReviewRecord[]): AdminReviewDashboardSummaryDto {
    const published = items.filter((r) => r.adminStatus === 'published');
    const avg =
      published.length > 0
        ? Number((published.reduce((s, r) => s + r.rating, 0) / published.length).toFixed(1))
        : null;

    return {
      totalReviews: items.length,
      publishedReviews: published.length,
      pendingModeration: items.filter((r) => r.adminStatus === 'pending').length,
      rejectedReviews: items.filter((r) => r.adminStatus === 'rejected').length,
      hiddenReviews: items.filter((r) => r.adminStatus === 'hidden').length,
      reportedReviews: items.filter(
        (r) => r.adminStatus === 'reported' || r.reports.some((rep) => rep.status === 'open')
      ).length,
      averageProductRating: avg,
      reviewsWithPhotos: items.filter((r) => r.images.length > 0).length,
      trustedVerificationAvailable: true,
    };
  }

  async getAdminSummary(filters: Parameters<ReviewsService['filterAdminReviews']>[1]): Promise<AdminReviewDashboardSummaryDto> {
    const all = await this.reviewRepo.listAllForAdmin();
    return this.buildSummary(this.filterAdminReviews(all, filters));
  }

  async getAdminReviewsQueue(
    permissions: AdminPermission[],
    filters: Parameters<ReviewsService['filterAdminReviews']>[1] & {
      sort?: 'newest' | 'oldest';
      page: number;
      limit: number;
    }
  ): Promise<{
    reviews: AdminProductReviewDto[];
    summary: AdminReviewDashboardSummaryDto;
    pagination: { page: number; limit: number; total: number; totalPages: number };
  }> {
    const canSeePii = permissions.includes('reviews:customer_pii');
    const all = await this.reviewRepo.listAllForAdmin();
    const filtered = this.filterAdminReviews(all, filters);
    const summary = this.buildSummary(filtered);

    const sortDir = filters.sort ?? 'newest';
    filtered.sort((a, b) =>
      sortDir === 'oldest'
        ? a.createdAt.localeCompare(b.createdAt)
        : b.createdAt.localeCompare(a.createdAt)
    );

    const start = (filters.page - 1) * filters.limit;
    const paged = filtered.slice(start, start + filters.limit);

    return {
      reviews: paged.map((r) => toAdminReviewDto(r, canSeePii)),
      summary,
      pagination: {
        page: filters.page,
        limit: filters.limit,
        total: filtered.length,
        totalPages: Math.ceil(filtered.length / filters.limit),
      },
    };
  }

  async getAdminReviewDetail(
    permissions: AdminPermission[],
    reviewId: string
  ): Promise<AdminProductReviewDto> {
    const rev = await this.reviewRepo.findById(reviewId);
    if (!rev) throw new NotFoundError(`Review "${reviewId}" was not found.`);
    return toAdminReviewDto(rev, permissions.includes('reviews:customer_pii'));
  }

  async getAdminReviewHistory(reviewId: string): Promise<ReviewModerationHistoryRecord[]> {
    const rev = await this.reviewRepo.findById(reviewId);
    if (!rev) throw new NotFoundError(`Review "${reviewId}" was not found.`);
    return rev.moderationHistory;
  }

  async approveReview(
    actor: { staff: AdminStaffRecord; permissions: AdminPermission[]; requestId?: string },
    reviewId: string
  ): Promise<{ review: AdminProductReviewDto; message: string }> {
    const rev = await this.reviewRepo.findById(reviewId);
    if (!rev) throw new NotFoundError(`Review "${reviewId}" was not found.`);
    if (rev.withdrawnAt) {
      throw new ConflictError('Withdrawn reviews cannot be approved or published.', 'REVIEW_WITHDRAWN');
    }

    const canSeePii = actor.permissions.includes('reviews:customer_pii');
    if (rev.adminStatus === 'published') {
      return { review: toAdminReviewDto(rev, canSeePii), message: 'Review published.' };
    }

    const updated = await this.reviewRepo.updateAdminModeration({
      reviewId: rev.id,
      moderationStatus: 'Published',
      adminStatus: 'published',
      rejectionReason: null,
      hideReason: null,
      historyEntry: {
        reviewId: rev.id,
        action: 'approve',
        previousStatus: rev.adminStatus,
        nextStatus: 'published',
        actorId: actor.staff.id,
        actorName: actor.staff.name,
        actorRole: actor.staff.role,
        timestampIst: toIstIsoTimestamp(),
      },
    });

    await recordAdminMutationLog({
      auditRepo: this.auditRepo,
      staff: actor.staff,
      action: 'review.approved',
      resourceType: 'review',
      resourceLabel: rev.id,
      requestId: actor.requestId,
      beforeValue: { status: rev.adminStatus },
      afterValue: { status: 'published' },
    });

    return { review: toAdminReviewDto(updated, canSeePii), message: 'Review published.' };
  }

  async rejectReview(
    actor: { staff: AdminStaffRecord; permissions: AdminPermission[]; requestId?: string },
    reviewId: string,
    input: { reason: string; internalNote?: string }
  ): Promise<{ review: AdminProductReviewDto; message: string }> {
    const reason = input.reason.trim();
    if (!reason) throw new ValidationError('Rejection reason is mandatory.');
    const rev = await this.reviewRepo.findById(reviewId);
    if (!rev) throw new NotFoundError(`Review "${reviewId}" was not found.`);
    if (rev.withdrawnAt) {
      throw new ConflictError('Withdrawn reviews cannot be moderated.', 'REVIEW_WITHDRAWN');
    }

    const updated = await this.reviewRepo.updateAdminModeration({
      reviewId: rev.id,
      moderationStatus: 'Rejected',
      adminStatus: 'rejected',
      rejectionReason: reason,
      internalNote:
        input.internalNote !== undefined ? input.internalNote.trim() : (rev.internalNote ?? null),
      historyEntry: {
        reviewId: rev.id,
        action: 'reject',
        previousStatus: rev.adminStatus,
        nextStatus: 'rejected',
        actorId: actor.staff.id,
        actorName: actor.staff.name,
        actorRole: actor.staff.role,
        reason,
        internalNote: input.internalNote?.trim(),
        timestampIst: toIstIsoTimestamp(),
      },
    });

    await recordAdminMutationLog({
      auditRepo: this.auditRepo,
      staff: actor.staff,
      action: 'review.rejected',
      resourceType: 'review',
      resourceLabel: rev.id,
      requestId: actor.requestId,
      beforeValue: { status: rev.adminStatus },
      afterValue: { status: 'rejected', reason },
    });

    return {
      review: toAdminReviewDto(updated, actor.permissions.includes('reviews:customer_pii')),
      message: 'Review rejected.',
    };
  }

  async hideReview(
    actor: { staff: AdminStaffRecord; permissions: AdminPermission[]; requestId?: string },
    reviewId: string,
    reason: string
  ): Promise<{ review: AdminProductReviewDto; message: string }> {
    const trimmed = reason.trim();
    if (trimmed.length < 5) throw new ValidationError('Hide reason must be at least 5 characters.');
    const rev = await this.reviewRepo.findById(reviewId);
    if (!rev) throw new NotFoundError(`Review "${reviewId}" was not found.`);
    if (rev.withdrawnAt) {
      throw new ConflictError('Withdrawn reviews cannot be moderated.', 'REVIEW_WITHDRAWN');
    }

    const updated = await this.reviewRepo.updateAdminModeration({
      reviewId: rev.id,
      moderationStatus: 'Hidden',
      adminStatus: 'hidden',
      hideReason: trimmed,
      historyEntry: {
        reviewId: rev.id,
        action: 'hide',
        previousStatus: rev.adminStatus,
        nextStatus: 'hidden',
        actorId: actor.staff.id,
        actorName: actor.staff.name,
        actorRole: actor.staff.role,
        reason: trimmed,
        timestampIst: toIstIsoTimestamp(),
      },
    });

    await recordAdminMutationLog({
      auditRepo: this.auditRepo,
      staff: actor.staff,
      action: 'review.hidden',
      resourceType: 'review',
      resourceLabel: rev.id,
      requestId: actor.requestId,
      beforeValue: { status: rev.adminStatus },
      afterValue: { status: 'hidden', reason: trimmed },
    });

    return {
      review: toAdminReviewDto(updated, actor.permissions.includes('reviews:customer_pii')),
      message: 'Review hidden from public view.',
    };
  }

  async restoreReview(
    actor: { staff: AdminStaffRecord; permissions: AdminPermission[]; requestId?: string },
    reviewId: string
  ): Promise<{ review: AdminProductReviewDto; message: string }> {
    const rev = await this.reviewRepo.findById(reviewId);
    if (!rev) throw new NotFoundError(`Review "${reviewId}" was not found.`);
    if (rev.withdrawnAt) {
      throw new ConflictError('Withdrawn reviews cannot be restored to public view.', 'REVIEW_WITHDRAWN');
    }
    if (rev.adminStatus !== 'hidden') {
      throw new ConflictError(
        `Only hidden reviews can be restored (current: "${rev.adminStatus}").`,
        'INVALID_REVIEW_TRANSITION'
      );
    }

    const updated = await this.reviewRepo.updateAdminModeration({
      reviewId: rev.id,
      moderationStatus: 'Published',
      adminStatus: 'published',
      hideReason: null,
      historyEntry: {
        reviewId: rev.id,
        action: 'restore',
        previousStatus: rev.adminStatus,
        nextStatus: 'published',
        actorId: actor.staff.id,
        actorName: actor.staff.name,
        actorRole: actor.staff.role,
        timestampIst: toIstIsoTimestamp(),
      },
    });

    await recordAdminMutationLog({
      auditRepo: this.auditRepo,
      staff: actor.staff,
      action: 'review.restored',
      resourceType: 'review',
      resourceLabel: rev.id,
      requestId: actor.requestId,
      beforeValue: { status: rev.adminStatus },
      afterValue: { status: 'published' },
    });

    return {
      review: toAdminReviewDto(updated, actor.permissions.includes('reviews:customer_pii')),
      message: 'Review restored to published.',
    };
  }

  async listReports(): Promise<ReviewReportRecord[]> {
    return this.reviewRepo.listReports();
  }

  async dismissReport(
    actor: { staff: AdminStaffRecord; permissions: AdminPermission[]; requestId?: string },
    reportId: string,
    reason: string
  ): Promise<{ review: AdminProductReviewDto; message: string }> {
    const trimmed = reason.trim();
    if (!trimmed) throw new ValidationError('Dismiss reason is mandatory.');
    const existing = await this.reviewRepo.findReportById(reportId);
    if (!existing) throw new NotFoundError(`Review report "${reportId}" was not found.`);
    if (existing.status !== 'open') {
      throw new ConflictError('Report has already been resolved.', 'REPORT_ALREADY_RESOLVED');
    }

    const res = await this.reviewRepo.dismissReportAtomic({
      reportId,
      dismissReason: trimmed,
      resolvedByAdminId: actor.staff.id,
      historyEntry: {
        reviewId: existing.reviewId,
        action: 'dismiss_report',
        previousStatus: 'reported',
        nextStatus: 'published',
        actorId: actor.staff.id,
        actorName: actor.staff.name,
        actorRole: actor.staff.role,
        reason: trimmed,
        timestampIst: toIstIsoTimestamp(),
      },
    });

    await recordAdminMutationLog({
      auditRepo: this.auditRepo,
      staff: actor.staff,
      action: 'review_report.dismissed',
      resourceType: 'review_report',
      resourceLabel: reportId,
      requestId: actor.requestId,
      afterValue: { reason: trimmed },
    });

    return {
      review: toAdminReviewDto(res.review, actor.permissions.includes('reviews:customer_pii')),
      message: 'Report dismissed.',
    };
  }

  async upsertOfficialResponse(
    actor: { staff: AdminStaffRecord; permissions: AdminPermission[]; requestId?: string },
    reviewId: string,
    message: string,
    isEdit: boolean
  ): Promise<{ review: AdminProductReviewDto; message: string }> {
    const cleaned = assertSafeReviewText(message, 'message');
    if (cleaned.length < 10 || cleaned.length > 500) {
      throw new ValidationError('Official response must be between 10 and 500 characters.');
    }

    const rev = await this.reviewRepo.findById(reviewId);
    if (!rev) throw new NotFoundError(`Review "${reviewId}" was not found.`);
    if (rev.withdrawnAt) {
      throw new ConflictError('Withdrawn reviews cannot receive official responses.', 'REVIEW_WITHDRAWN');
    }
    if (rev.adminStatus !== 'published') {
      throw new ConflictError(
        'Official responses can only be added to published reviews.',
        'RESPONSE_REQUIRES_PUBLISHED_REVIEW'
      );
    }

    const nowIst = toIstIsoTimestamp();
    const updated = await this.reviewRepo.upsertOfficialResponse({
      reviewId: rev.id,
      response: {
        reviewId: rev.id,
        authorId: actor.staff.id,
        authorName: actor.staff.name,
        authorRole: actor.staff.role,
        message: cleaned,
        createdAt: rev.officialResponse?.createdAt ?? nowIst,
        updatedAt: isEdit ? nowIst : undefined,
        deletedAt: null,
      },
      historyEntry: {
        reviewId: rev.id,
        action: isEdit ? 'edit_response' : 'respond',
        previousStatus: rev.adminStatus,
        nextStatus: rev.adminStatus,
        actorId: actor.staff.id,
        actorName: actor.staff.name,
        actorRole: actor.staff.role,
        timestampIst: nowIst,
      },
    });

    await recordAdminMutationLog({
      auditRepo: this.auditRepo,
      staff: actor.staff,
      action: isEdit ? 'review_response.edited' : 'review_response.added',
      resourceType: 'review',
      resourceLabel: rev.id,
      requestId: actor.requestId,
    });

    return {
      review: toAdminReviewDto(updated, actor.permissions.includes('reviews:customer_pii')),
      message: isEdit ? 'Official response updated.' : 'Official response posted.',
    };
  }

  async deleteOfficialResponse(
    actor: { staff: AdminStaffRecord; permissions: AdminPermission[]; requestId?: string },
    reviewId: string,
    responseId: string
  ): Promise<{ review: AdminProductReviewDto; message: string }> {
    const rev = await this.reviewRepo.findById(reviewId);
    if (!rev) throw new NotFoundError(`Review "${reviewId}" was not found.`);
    if (rev.withdrawnAt) {
      throw new ConflictError('Withdrawn reviews cannot be modified.', 'REVIEW_WITHDRAWN');
    }

    const nowIst = toIstIsoTimestamp();
    const updated = await this.reviewRepo.softDeleteOfficialResponse({
      reviewId: rev.id,
      responseId,
      deletedAt: nowIst,
      historyEntry: {
        reviewId: rev.id,
        action: 'delete_response',
        previousStatus: rev.adminStatus,
        nextStatus: rev.adminStatus,
        actorId: actor.staff.id,
        actorName: actor.staff.name,
        actorRole: actor.staff.role,
        timestampIst: nowIst,
      },
    });

    await recordAdminMutationLog({
      auditRepo: this.auditRepo,
      staff: actor.staff,
      action: 'review_response.deleted',
      resourceType: 'review',
      resourceLabel: rev.id,
      requestId: actor.requestId,
    });

    return {
      review: toAdminReviewDto(updated, actor.permissions.includes('reviews:customer_pii')),
      message: 'Official response removed.',
    };
  }

  async getAdminReviewInsights(filters: {
    category?: string;
    productId?: string;
    dateRange?: 'all' | 'today' | 'last_7_days' | 'last_30_days';
  }): Promise<Array<{
    productId: string;
    productName: string;
    productSku: string;
    category: string;
    productImageUrl: string;
    averageRating: number | null;
    totalReviews: number;
    publishedReviews: number;
    fiveStarPercent: number;
    oneStarPercent: number;
    pendingModerationCount: number;
    reportedCount: number;
    ratingDistribution: Array<{ rating: 5 | 4 | 3 | 2 | 1; count: number; percentage: number }>;
    trend: Array<{ periodLabel: string; averageRating: number; reviewCount: number }>;
    trendStatus: 'available' | 'insufficient_data';
  }>> {
    const all = await this.reviewRepo.listAllForAdmin();
    const filtered = this.filterAdminReviews(all, filters);
    const byProduct = new Map<string, StoredReviewRecord[]>();

    for (const r of filtered) {
      const list = byProduct.get(r.productId) ?? [];
      list.push(r);
      byProduct.set(r.productId, list);
    }

    return Array.from(byProduct.entries()).map(([productId, list]) => {
      const first = list[0]!;
      const published = list.filter((r) => r.adminStatus === 'published');
      const breakdown = computePublicRatingBreakdown(productId, published);
      const pubTotal = published.length;
      const fiveCount = published.filter((r) => Math.round(r.rating) === 5).length;
      const oneCount = published.filter((r) => Math.round(r.rating) === 1).length;

      const byMonth = new Map<string, number[]>();
      for (const r of published) {
        const monthKey = toIstDateString(Date.parse(r.createdAt)).slice(0, 7);
        const arr = byMonth.get(monthKey) ?? [];
        arr.push(r.rating);
        byMonth.set(monthKey, arr);
      }
      const trend = Array.from(byMonth.entries())
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([periodLabel, ratings]) => ({
          periodLabel,
          averageRating: Number((ratings.reduce((s, n) => s + n, 0) / ratings.length).toFixed(1)),
          reviewCount: ratings.length,
        }));

      return {
        productId,
        productName: first.productTitle,
        productSku: first.productSku,
        category: first.productCategory,
        productImageUrl: first.productImagePublicId,
        averageRating: breakdown.averageRating,
        totalReviews: list.length,
        publishedReviews: pubTotal,
        fiveStarPercent: pubTotal > 0 ? Math.round((fiveCount / pubTotal) * 100) : 0,
        oneStarPercent: pubTotal > 0 ? Math.round((oneCount / pubTotal) * 100) : 0,
        pendingModerationCount: list.filter((r) => r.adminStatus === 'pending').length,
        reportedCount: list.filter((r) => r.reports.some((rep) => rep.status === 'open')).length,
        ratingDistribution: breakdown.distribution,
        trend,
        trendStatus: trend.length >= 2 ? 'available' : 'insufficient_data',
      };
    });
  }
}
