import type { AdminRole, GarmentCategory } from './admin';

export type ReviewModerationStatus =
  | 'pending'
  | 'published'
  | 'rejected'
  | 'hidden'
  | 'reported';

export type ReviewRejectionReason =
  | 'Spam'
  | 'Abusive language'
  | 'Irrelevant content'
  | 'Fake or misleading content'
  | 'Personal information'
  | 'Policy violation'
  | 'Other';

export type ReviewFittingFeedback = 'Runs Small' | 'True to Fit' | 'Runs Large';

export type ReviewModerationActionType =
  | 'approve'
  | 'reject'
  | 'hide'
  | 'restore'
  | 'dismiss_report'
  | 'respond'
  | 'edit_response'
  | 'delete_response';

export interface ReviewMediaItem {
  id: string;
  url: string;
  alt: string;
  mimeType: string;
  uploadedAt: string;
}

export interface ReviewReport {
  id: string;
  reviewId: string;
  category:
    | 'Spam or Bot'
    | 'Offensive Language'
    | 'Misleading Claim'
    | 'Personal Info Leak'
    | 'Other';
  reasonDetail: string;
  reportedByRef: string;
  reportedAt: string;
  status: 'open' | 'dismissed' | 'actioned';
  dismissReason?: string;
}

export interface ReviewModerationHistory {
  id: string;
  reviewId: string;
  action: ReviewModerationActionType;
  previousStatus: ReviewModerationStatus;
  nextStatus: ReviewModerationStatus;
  actorId: string;
  actorName: string;
  actorRole: AdminRole;
  reason?: string;
  internalNote?: string;
  timestampIst: string;
}

export interface OfficialReviewResponse {
  id: string;
  reviewId: string;
  authorId: string;
  authorName: string;
  authorRole: AdminRole;
  message: string;
  createdAt: string;
  updatedAt?: string;
  canEdit?: boolean;
  canDelete?: boolean;
}

export interface AdminProductReview {
  id: string;
  customerId: string;
  customerDisplayName: string;
  customerEmail?: string;
  orderId?: string;
  orderNumber?: string;
  orderItemId?: string;
  purchaseDateIst?: string;
  deliveryStatus?: 'delivered' | 'in_transit' | 'returned' | 'cancelled' | 'unknown';
  productId: string;
  productName: string;
  productSku: string;
  productCategory: GarmentCategory;
  productImageUrl: string;
  purchasedSize?: string;
  purchasedVariant?: string;
  rating: number;
  fabricRating?: number;
  fitting?: ReviewFittingFeedback;
  qualityRating?: number;
  title?: string;
  comment: string;
  images: ReviewMediaItem[];
  /**
   * Trusted verified-purchase status computed strictly by backend order-item checks.
   * Client code never elevates a review to verified based on an orderNumber string alone.
   */
  verifiedPurchase: boolean | null;
  moderationStatus: ReviewModerationStatus;
  rejectionReason?: ReviewRejectionReason;
  internalNote?: string;
  hideReason?: string;
  reportCount: number;
  reports: ReviewReport[];
  officialResponse?: OfficialReviewResponse | null;
  moderationHistory: ReviewModerationHistory[];
  submittedAt: string;
  isDevFixture?: boolean;
}

export interface ReviewDashboardSummary {
  totalReviews: number;
  publishedReviews: number;
  pendingModeration: number;
  rejectedReviews: number;
  hiddenReviews: number;
  reportedReviews: number;
  averageProductRating: number | null;
  reviewsWithPhotos: number;
  trustedVerificationAvailable: boolean;
  isDevFixture?: boolean;
}

export type ReviewDateRangePreset = 'all' | 'today' | 'last_7_days' | 'last_30_days';

export interface ReviewFilters {
  search?: string;
  dateRange?: ReviewDateRangePreset;
  productId?: string;
  customerId?: string;
  category?: 'all' | GarmentCategory;
  rating?: 'all' | '5' | '4' | '3' | '2' | '1';
  status?: 'all' | ReviewModerationStatus;
  reportedOnly?: boolean;
  withPhotosOnly?: boolean;
  verifiedOnly?: boolean;
  sort?: 'newest' | 'oldest';
  page?: number;
  limit?: number;
}

export interface ReviewPagination {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface ProductRatingTrendPoint {
  periodLabel: string;
  averageRating: number;
  reviewCount: number;
}

export interface ProductReviewInsights {
  productId: string;
  productName: string;
  productSku: string;
  category: GarmentCategory;
  productImageUrl: string;
  averageRating: number | null;
  totalReviews: number;
  publishedReviews: number;
  fiveStarPercent: number;
  oneStarPercent: number;
  pendingModerationCount: number;
  reportedCount: number;
  ratingDistribution: Array<{ rating: 5 | 4 | 3 | 2 | 1; count: number; percentage: number }>;
  trend: ProductRatingTrendPoint[];
  trendStatus: 'available' | 'insufficient_data';
}

export interface CustomerReviewAggregate {
  customerId: string;
  totalReviews: number;
  publishedReviews: number;
  pendingReviews: number;
  reportedReviews: number;
}

export type AdminReviewDataSource =
  | 'backend_api'
  | 'dev_preview'
  | 'empty_live'
  | 'backend_offline';

export type AdminReviewErrorCategory =
  | 'session_expired'
  | 'forbidden'
  | 'server'
  | 'network';

export interface AdminReviewsQueryResult {
  reviews: AdminProductReview[];
  summary: ReviewDashboardSummary;
  pagination: ReviewPagination;
  source: AdminReviewDataSource;
  backendMessage?: string;
  errorCategory?: AdminReviewErrorCategory;
  httpStatus?: number;
}

export interface ReviewModerationMutationResult {
  ok: boolean;
  review?: AdminProductReview;
  message: string;
  source: AdminReviewDataSource;
}
