import { ServiceUnavailableError } from '../../utils/errors.js';
import type { GarmentCategory } from '../catalog/types.js';
import type {
  AdminReviewModerationStatus,
  CustomerReviewModerationStatus,
  OfficialReviewResponseRecord,
  ReviewMediaItem,
  ReviewModerationHistoryRecord,
  ReviewReportRecord,
  StoredReviewRecord,
} from './types.js';

export interface AddReviewMediaInput {
  reviewId: string;
  publicId: string;
  url: string;
  alt: string;
  mimeType: string;
  sizeBytes: number;
  uploadedAt: string;
}

export interface CreateReviewInput {
  customerId: string;
  customerDisplayName: string;
  customerEmail: string;
  orderId: string;
  orderNumber: string;
  orderItemId: string;
  purchaseDateIst: string;
  productId: string;
  productSlug: string;
  productTitle: string;
  productSku: string;
  productCategory: GarmentCategory;
  productImagePublicId: string;
  purchasedSize: StoredReviewRecord['purchasedSize'];
  purchasedColor: string;
  rating: number;
  fabricRating?: number;
  qualityRating?: number;
  fitting?: StoredReviewRecord['fitting'];
  title?: string;
  comment: string;
  verifiedPurchase: boolean;
}

export interface ReviewsRepositoryPort {
  isConfigured(): boolean;
  /**
   * Inserts review strictly enforcing database uniqueness on `(order_item_id)` & `(customer_id, order_item_id)`.
   */
  createReviewAtomic(input: CreateReviewInput): Promise<StoredReviewRecord>;
  findById(reviewId: string): Promise<StoredReviewRecord | null>;
  findByOrderItemId(orderItemId: string): Promise<StoredReviewRecord | null>;
  findReviewIdsByOrderItemIds(
    customerId: string,
    orderItemIds: string[]
  ): Promise<Record<string, string>>;
  listPublicPublishedByProduct(productId: string): Promise<StoredReviewRecord[]>;
  listByCustomerId(customerId: string): Promise<StoredReviewRecord[]>;
  updateCustomerReview(
    reviewId: string,
    customerId: string,
    patch: {
      rating?: number;
      fabricRating?: number;
      qualityRating?: number;
      fitting?: StoredReviewRecord['fitting'];
      title?: string;
      comment?: string;
      moderationStatus?: CustomerReviewModerationStatus;
      adminStatus?: AdminReviewModerationStatus;
      withdrawnAt?: string | null;
    }
  ): Promise<StoredReviewRecord | null>;

  listAllForAdmin(): Promise<StoredReviewRecord[]>;
  listReports(): Promise<ReviewReportRecord[]>;
  findReportById(reportId: string): Promise<ReviewReportRecord | null>;
  updateAdminModeration(params: {
    reviewId: string;
    moderationStatus: CustomerReviewModerationStatus;
    adminStatus: AdminReviewModerationStatus;
    rejectionReason?: string | null;
    hideReason?: string | null;
    internalNote?: string | null;
    historyEntry: Omit<ReviewModerationHistoryRecord, 'id'>;
  }): Promise<StoredReviewRecord>;
  dismissReportAtomic(params: {
    reportId: string;
    dismissReason: string;
    resolvedByAdminId: string;
    historyEntry: Omit<ReviewModerationHistoryRecord, 'id'>;
  }): Promise<{ report: ReviewReportRecord; review: StoredReviewRecord }>;
  upsertOfficialResponse(params: {
    reviewId: string;
    response: Omit<OfficialReviewResponseRecord, 'id'>;
    historyEntry: Omit<ReviewModerationHistoryRecord, 'id'>;
  }): Promise<StoredReviewRecord>;
  softDeleteOfficialResponse(params: {
    reviewId: string;
    responseId: string;
    deletedAt: string;
    historyEntry: Omit<ReviewModerationHistoryRecord, 'id'>;
  }): Promise<StoredReviewRecord>;
  addReviewMedia?(input: AddReviewMediaInput): Promise<ReviewMediaItem>;
}

function dbUnavailable(): ServiceUnavailableError {
  return new ServiceUnavailableError(
    'Supabase product reviews repository integration is not configured yet.',
    'DATABASE_SERVICE_UNCONFIGURED'
  );
}

export function createUnconfiguredReviewsRepository(): ReviewsRepositoryPort {
  const fail = async () => {
    throw dbUnavailable();
  };
  return {
    isConfigured: () => false,
    createReviewAtomic: fail,
    findById: fail,
    findByOrderItemId: fail,
    findReviewIdsByOrderItemIds: fail,
    listPublicPublishedByProduct: fail,
    listByCustomerId: fail,
    updateCustomerReview: fail,
    listAllForAdmin: fail,
    listReports: fail,
    findReportById: fail,
    updateAdminModeration: fail,
    dismissReportAtomic: fail,
    upsertOfficialResponse: fail,
    softDeleteOfficialResponse: fail,
    addReviewMedia: fail,
  };
}
