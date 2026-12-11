import type { SupabaseClient } from '@supabase/supabase-js';
import { ServiceUnavailableError } from '../../utils/errors.js';
import type { CreateReviewInput, ReviewsRepositoryPort } from './ports.js';
import type {
  AdminReviewModerationStatus,
  CustomerReviewModerationStatus,
  OfficialReviewResponseRecord,
  ReviewModerationHistoryRecord,
  ReviewReportRecord,
  StoredReviewRecord,
} from './types.js';

function dbUnavailable(): ServiceUnavailableError {
  return new ServiceUnavailableError(
    'Supabase product reviews repository integration is not configured yet.',
    'DATABASE_SERVICE_UNCONFIGURED'
  );
}

export class SupabaseReviewsRepository implements ReviewsRepositoryPort {
  constructor(private readonly client: SupabaseClient | null) {}

  isConfigured(): boolean {
    return this.client !== null;
  }

  private ensureClient(): SupabaseClient {
    if (!this.client) throw dbUnavailable();
    return this.client;
  }

  async createReviewAtomic(_input: CreateReviewInput): Promise<StoredReviewRecord> {
    this.ensureClient();
    throw dbUnavailable();
  }

  async findById(_reviewId: string): Promise<StoredReviewRecord | null> {
    this.ensureClient();
    throw dbUnavailable();
  }

  async findByOrderItemId(_orderItemId: string): Promise<StoredReviewRecord | null> {
    this.ensureClient();
    throw dbUnavailable();
  }

  async listPublicPublishedByProduct(_productId: string): Promise<StoredReviewRecord[]> {
    this.ensureClient();
    throw dbUnavailable();
  }

  async listByCustomerId(_customerId: string): Promise<StoredReviewRecord[]> {
    this.ensureClient();
    throw dbUnavailable();
  }

  async updateCustomerReview(
    _reviewId: string,
    _customerId: string,
    _patch: {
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
  ): Promise<StoredReviewRecord | null> {
    this.ensureClient();
    throw dbUnavailable();
  }

  async listAllForAdmin(): Promise<StoredReviewRecord[]> {
    this.ensureClient();
    throw dbUnavailable();
  }

  async listReports(): Promise<ReviewReportRecord[]> {
    this.ensureClient();
    throw dbUnavailable();
  }

  async findReportById(_reportId: string): Promise<ReviewReportRecord | null> {
    this.ensureClient();
    throw dbUnavailable();
  }

  async updateAdminModeration(_params: {
    reviewId: string;
    moderationStatus: CustomerReviewModerationStatus;
    adminStatus: AdminReviewModerationStatus;
    rejectionReason?: string | null;
    hideReason?: string | null;
    internalNote?: string | null;
    historyEntry: Omit<ReviewModerationHistoryRecord, 'id'>;
  }): Promise<StoredReviewRecord> {
    this.ensureClient();
    throw dbUnavailable();
  }

  async dismissReportAtomic(_params: {
    reportId: string;
    dismissReason: string;
    resolvedByAdminId: string;
    historyEntry: Omit<ReviewModerationHistoryRecord, 'id'>;
  }): Promise<{ report: ReviewReportRecord; review: StoredReviewRecord }> {
    this.ensureClient();
    throw dbUnavailable();
  }

  async upsertOfficialResponse(_params: {
    reviewId: string;
    response: Omit<OfficialReviewResponseRecord, 'id'>;
    historyEntry: Omit<ReviewModerationHistoryRecord, 'id'>;
  }): Promise<StoredReviewRecord> {
    this.ensureClient();
    throw dbUnavailable();
  }

  async softDeleteOfficialResponse(_params: {
    reviewId: string;
    responseId: string;
    deletedAt: string;
    historyEntry: Omit<ReviewModerationHistoryRecord, 'id'>;
  }): Promise<StoredReviewRecord> {
    this.ensureClient();
    throw dbUnavailable();
  }
}
