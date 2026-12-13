import type { AdminRole } from '../auth/types.js';
import type { GarmentCategory, GarmentSize } from '../catalog/types.js';

export type CustomerReviewModerationStatus =
  | 'Submitted'
  | 'Pending Moderation'
  | 'Published'
  | 'Rejected'
  | 'Hidden';

export type AdminReviewModerationStatus =
  | 'pending'
  | 'published'
  | 'rejected'
  | 'hidden'
  | 'reported';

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
  publicId?: string;
  url: string;
  alt: string;
  mimeType: string;
  sizeBytes?: number;
  uploadedAt: string;
}

export interface ReviewReportRecord {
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

export interface ReviewModerationHistoryRecord {
  id: string;
  reviewId: string;
  action: ReviewModerationActionType;
  previousStatus: AdminReviewModerationStatus;
  nextStatus: AdminReviewModerationStatus;
  actorId: string;
  actorName: string;
  actorRole: AdminRole;
  reason?: string;
  internalNote?: string;
  timestampIst: string;
}

export interface OfficialReviewResponseRecord {
  id: string;
  reviewId: string;
  authorId: string;
  authorName: string;
  authorRole: AdminRole;
  message: string;
  createdAt: string;
  updatedAt?: string;
  deletedAt?: string | null;
}

export interface StoredReviewRecord {
  id: string;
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
  purchasedSize: GarmentSize;
  purchasedColor: string;
  rating: number;
  fabricRating?: number;
  qualityRating?: number;
  fitting?: ReviewFittingFeedback;
  title?: string;
  comment: string;
  images: ReviewMediaItem[];
  verifiedPurchase: boolean;
  moderationStatus: CustomerReviewModerationStatus;
  adminStatus: AdminReviewModerationStatus;
  rejectionReason?: string;
  internalNote?: string;
  hideReason?: string;
  helpfulCount: number;
  withdrawnAt: string | null;
  reports: ReviewReportRecord[];
  officialResponse: OfficialReviewResponseRecord | null;
  moderationHistory: ReviewModerationHistoryRecord[];
  createdAt: string;
  updatedAt: string;
}

export interface PublicProductReviewDto {
  id: string;
  productId: string;
  productSlug?: string;
  productTitle?: string;
  reviewerName: string;
  rating: number;
  fabricRating?: number;
  qualityRating?: number;
  fitting?: ReviewFittingFeedback;
  title?: string;
  comment: string;
  images: Array<{ id: string; url: string; alt?: string; mimeType?: string }>;
  purchasedSize?: string;
  purchasedColor?: string;
  verifiedPurchase: boolean;
  moderationStatus: CustomerReviewModerationStatus;
  helpfulCount: number;
  helpfulVotesSupported: boolean;
  officialResponse?: {
    id: string;
    authorName: string;
    authorRole: AdminRole;
    message: string;
    createdAt: string;
  } | null;
  createdAt: string;
}

export interface CustomerProductReviewDto {
  id: string;
  productId: string;
  productSlug: string;
  productTitle: string;
  productImagePublicId: string;
  orderId: string;
  orderNumber: string;
  orderItemId: string;
  reviewerName: string;
  rating: number;
  fabricRating?: number;
  qualityRating?: number;
  fitting?: ReviewFittingFeedback;
  title?: string;
  comment: string;
  images: Array<{ id: string; url: string; alt?: string; mimeType?: string }>;
  purchasedSize: GarmentSize;
  purchasedColor: string;
  verifiedPurchase: boolean;
  moderationStatus: CustomerReviewModerationStatus;
  rejectionReason?: string;
  helpfulCount: number;
  helpfulVotesSupported: boolean;
  officialResponse?: {
    id: string;
    authorName: string;
    authorRole: AdminRole;
    message: string;
    createdAt: string;
  } | null;
  createdAt: string;
  updatedAt: string;
}

export interface ReviewRatingBreakdownDto {
  productId: string;
  averageRating: number | null;
  totalReviews: number;
  verifiedReviewsCount: number;
  withPhotosCount: number;
  helpfulVotesSupported: boolean;
  distribution: Array<{ rating: 5 | 4 | 3 | 2 | 1; count: number; percentage: number }>;
}

export interface EligibleReviewOrderItemDto {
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
  existingReviewId: string | null;
}

export interface AdminProductReviewDto {
  id: string;
  customerId: string;
  customerDisplayName: string;
  customerEmail?: string;
  orderId?: string;
  orderNumber?: string;
  orderItemId?: string;
  purchaseDateIst?: string;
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
  verifiedPurchase: boolean;
  moderationStatus: AdminReviewModerationStatus;
  rejectionReason?: string;
  internalNote?: string;
  hideReason?: string;
  reportCount: number;
  reports: ReviewReportRecord[];
  officialResponse?: {
    id: string;
    reviewId: string;
    authorId: string;
    authorName: string;
    authorRole: AdminRole;
    message: string;
    createdAt: string;
    updatedAt?: string;
  } | null;
  moderationHistory: ReviewModerationHistoryRecord[];
  submittedAt: string;
}

export interface AdminReviewDashboardSummaryDto {
  totalReviews: number;
  publishedReviews: number;
  pendingModeration: number;
  rejectedReviews: number;
  hiddenReviews: number;
  reportedReviews: number;
  averageProductRating: number | null;
  reviewsWithPhotos: number;
  trustedVerificationAvailable: boolean;
}
