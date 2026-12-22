import type { FittingFeedback } from './account';
import type { GarmentSize } from './catalog';

export type ReviewModerationStatus =
  | 'Submitted'
  | 'Pending Moderation'
  | 'Published'
  | 'Rejected'
  | 'Hidden';

export type ReviewSortOption =
  | 'most_recent'
  | 'highest_rated'
  | 'lowest_rated'
  | 'most_helpful';

export type ReviewStarFilter = 'all' | '5' | '4' | '3' | '2' | '1';

export type DevReviewScenario =
  | 'with_reviews'
  | 'empty'
  | 'api_offline';

export interface ReviewFilters {
  rating?: ReviewStarFilter;
  withPhotos?: boolean;
  verifiedOnly?: boolean;
  sort?: ReviewSortOption;
  page?: number;
  limit?: number;
}

export interface ReviewImage {
  id: string;
  url: string;
  alt?: string;
  width?: number;
  height?: number;
  mimeType?: string;
}

export interface ReviewImageUploadConfig {
  maxImages: number;
  maxSizeBytes: number;
  acceptedMimeTypes: readonly string[];
  acceptedExtensionsLabel: string;
}

export interface OfficialReviewResponse {
  id: string;
  reviewId: string;
  authorId: string;
  authorName: string;
  authorRole: string;
  message: string;
  createdAt: string;
  updatedAt?: string;
  deletedAt?: string | null;
}

export interface ProductReview {
  id: string;
  productId: string;
  productSlug?: string;
  productTitle?: string;
  orderId?: string;
  orderItemId?: string;
  orderNumber?: string;
  reviewerName: string;
  rating: number;
  fabricRating?: number;
  qualityRating?: number;
  fitting?: FittingFeedback;
  title?: string;
  comment: string;
  images: ReviewImage[];
  purchasedSize?: string;
  purchasedColor?: string;
  /**
   * Verified purchase must come strictly from trusted backend order-linkage.
   * Client code never elevates an unverified/dev review into a server-verified one.
   */
  verifiedPurchase: boolean;
  moderationStatus?: ReviewModerationStatus;
  officialResponse?: OfficialReviewResponse | null;
  helpfulCount?: number;
  helpfulVotesSupported?: boolean;
  createdAt: string;
  isDevFixture?: boolean;
}

export interface ReviewRatingStarBucket {
  rating: 5 | 4 | 3 | 2 | 1;
  count: number;
  percentage: number;
}

export interface ReviewRatingBreakdown {
  productId: string;
  averageRating: number | null;
  totalReviews: number;
  verifiedReviewsCount: number;
  withPhotosCount: number;
  helpfulVotesSupported: boolean;
  distribution: ReviewRatingStarBucket[];
  isDevFixture?: boolean;
}

export interface PaginatedProductReviewsResponse {
  reviews: ProductReview[];
  summary: ReviewRatingBreakdown;
  page: number;
  limit: number;
  totalMatching: number;
  hasMore: boolean;
  source: 'backend_api' | 'dev_preview' | 'empty_live' | 'backend_offline';
  backendMessage?: string;
}

export interface EligibleReviewOrderItem {
  orderId: string;
  orderNumber: string;
  orderDate: string;
  deliveredAt?: string;
  orderItemId: string;
  productId: string;
  productSlug: string;
  productTitle: string;
  productImagePublicId: string;
  size: GarmentSize;
  colorName: string;
  existingReviewId?: string | null;
  isDevFixture?: boolean;
}

export interface ReviewSubmissionPayload {
  productId: string;
  orderId?: string;
  orderItemId?: string;
  rating: number;
  fabricRating?: number;
  qualityRating?: number;
  fitting?: FittingFeedback;
  title?: string;
  comment: string;
  /**
   * Client-validated File objects queued for signed multipart/direct upload
   * once backend review creation & upload-intent endpoints are live.
   */
  imageFiles?: File[];
}

export interface ReviewSubmissionResult {
  submitted: boolean;
  review?: ProductReview;
  statusMessage: string;
  moderationNote?: string;
  pendingBackendConnection?: boolean;
  uploadedMediaCount?: number;
  failedUploadFiles?: string[];
}

export interface CustomerReviewHistoryItem extends ProductReview {
  productSlug: string;
  productTitle: string;
  productImagePublicId: string;
  moderationStatus: ReviewModerationStatus;
}

export interface CustomerReviewHistoryResponse {
  reviews: CustomerReviewHistoryItem[];
  source: 'backend_api' | 'dev_preview' | 'backend_offline';
  backendMessage?: string;
}
