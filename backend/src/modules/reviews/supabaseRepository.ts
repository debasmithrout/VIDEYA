import crypto from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  ConflictError,
  InternalServerError,
  NotFoundError,
  ServiceUnavailableError,
} from '../../utils/errors.js';
import type { AdminRole } from '../auth/types.js';
import type { GarmentCategory, GarmentSize } from '../catalog/types.js';
import type { AddReviewMediaInput, CreateReviewInput, ReviewsRepositoryPort } from './ports.js';
import type {
  AdminReviewModerationStatus,
  CustomerReviewModerationStatus,
  OfficialReviewResponseRecord,
  ReviewFittingFeedback,
  ReviewMediaItem,
  ReviewModerationActionType,
  ReviewModerationHistoryRecord,
  ReviewReportRecord,
  StoredReviewRecord,
} from './types.js';

const REVIEW_ADMIN_COLUMNS =
  'id, customer_id, customer_display_name, customer_email, order_id, order_number, order_item_id, purchase_date_ist, product_id, product_slug, product_title, product_sku, product_category, product_image_public_id, purchased_size, purchased_color, rating, fabric_rating, quality_rating, fitting, title, comment, verified_purchase, moderation_status, admin_status, rejection_reason, internal_note, hide_reason, helpful_count, withdrawn_at, created_at, updated_at';

// Strictly public-safe columns ONLY — excludes customer_email, internal_note, hide_reason, rejection_reason.
const REVIEW_PUBLIC_SAFE_COLUMNS =
  'id, product_id, product_slug, product_title, product_image_public_id, customer_display_name, purchased_size, purchased_color, rating, fabric_rating, quality_rating, fitting, title, comment, verified_purchase, moderation_status, admin_status, helpful_count, created_at, updated_at';

const REVIEW_MEDIA_COLUMNS = 'id, review_id, public_id, url, alt, mime_type, size_bytes, uploaded_at';

const REVIEW_REPORT_COLUMNS =
  'id, review_id, category, reason_detail, reported_by_ref, reported_at, status, dismiss_reason';

const REVIEW_RESPONSE_COLUMNS =
  'id, review_id, author_id, author_name, author_role, message, created_at, updated_at, deleted_at';

const REVIEW_HISTORY_COLUMNS =
  'id, review_id, action, previous_status, next_status, actor_id, actor_name, actor_role, reason, internal_note, timestamp_ist';

function dbUnavailable(): ServiceUnavailableError {
  return new ServiceUnavailableError(
    'Supabase product reviews repository integration is not configured yet.',
    'DATABASE_SERVICE_UNCONFIGURED'
  );
}

function isUniqueViolation(error: { code?: string; message?: string } | null | undefined): boolean {
  return Boolean(
    error && (error.code === '23505' || /duplicate key|unique constraint/i.test(error.message ?? ''))
  );
}

function mapMediaRow(row: Record<string, unknown>): ReviewMediaItem {
  return {
    id: String(row.id),
    ...(row.public_id ?? row.publicId
      ? { publicId: String(row.public_id ?? row.publicId) }
      : {}),
    url: String(row.url),
    alt: String(row.alt ?? ''),
    mimeType: String(row.mime_type ?? row.mimeType ?? 'image/jpeg'),
    ...(row.size_bytes !== undefined && row.size_bytes !== null
      ? { sizeBytes: Number(row.size_bytes) }
      : row.sizeBytes !== undefined && row.sizeBytes !== null
        ? { sizeBytes: Number(row.sizeBytes) }
        : {}),
    uploadedAt: String(row.uploaded_at ?? row.uploadedAt ?? ''),
  };
}

function mapReportRow(row: Record<string, unknown>): ReviewReportRecord {
  return {
    id: String(row.id),
    reviewId: String(row.review_id ?? row.reviewId),
    category: row.category as ReviewReportRecord['category'],
    reasonDetail: String(row.reason_detail ?? row.reasonDetail ?? ''),
    reportedByRef: String(row.reported_by_ref ?? row.reportedByRef ?? ''),
    reportedAt: String(row.reported_at ?? row.reportedAt ?? ''),
    status: row.status as ReviewReportRecord['status'],
    ...(row.dismiss_reason ?? row.dismissReason
      ? { dismissReason: String(row.dismiss_reason ?? row.dismissReason) }
      : {}),
  };
}

function mapResponseRow(row: Record<string, unknown>): OfficialReviewResponseRecord {
  return {
    id: String(row.id),
    reviewId: String(row.review_id ?? row.reviewId),
    authorId: String(row.author_id ?? row.authorId),
    authorName: String(row.author_name ?? row.authorName),
    authorRole: (row.author_role ?? row.authorRole) as AdminRole,
    message: String(row.message),
    createdAt: String(row.created_at ?? row.createdAt),
    ...(row.updated_at ?? row.updatedAt
      ? { updatedAt: String(row.updated_at ?? row.updatedAt) }
      : {}),
    deletedAt:
      row.deleted_at !== undefined
        ? row.deleted_at
          ? String(row.deleted_at)
          : null
        : row.deletedAt
          ? String(row.deletedAt)
          : null,
  };
}

function mapHistoryRow(row: Record<string, unknown>): ReviewModerationHistoryRecord {
  return {
    id: String(row.id),
    reviewId: String(row.review_id ?? row.reviewId),
    action: row.action as ReviewModerationActionType,
    previousStatus: (row.previous_status ?? row.previousStatus) as AdminReviewModerationStatus,
    nextStatus: (row.next_status ?? row.nextStatus) as AdminReviewModerationStatus,
    actorId: String(row.actor_id ?? row.actorId),
    actorName: String(row.actor_name ?? row.actorName),
    actorRole: (row.actor_role ?? row.actorRole) as AdminRole,
    ...(row.reason ? { reason: String(row.reason) } : {}),
    ...(row.internal_note ?? row.internalNote
      ? { internalNote: String(row.internal_note ?? row.internalNote) }
      : {}),
    timestampIst: String(row.timestamp_ist ?? row.timestampIst),
  };
}

function mapStoredReviewRow(
  row: Record<string, unknown>,
  relations: {
    images?: ReviewMediaItem[];
    reports?: ReviewReportRecord[];
    officialResponse?: OfficialReviewResponseRecord | null;
    moderationHistory?: ReviewModerationHistoryRecord[];
  } = {},
  publicOnly = false
): StoredReviewRecord {
  const inlineImages = Array.isArray(row.images)
    ? (row.images as Array<Record<string, unknown>>).map(mapMediaRow)
    : [];
  const inlineReports =
    !publicOnly && Array.isArray(row.reports)
      ? (row.reports as Array<Record<string, unknown>>).map(mapReportRow)
      : [];
  const inlineHistory =
    !publicOnly && Array.isArray(row.moderationHistory ?? row.moderation_history)
      ? ((row.moderationHistory ?? row.moderation_history) as Array<Record<string, unknown>>).map(
          mapHistoryRow
        )
      : [];
  const rawResp = (row.officialResponse ?? row.official_response) as
    | Record<string, unknown>
    | null
    | undefined;
  const inlineResp = rawResp && typeof rawResp === 'object' ? mapResponseRow(rawResp) : null;

  return {
    id: String(row.id),
    customerId: publicOnly ? '' : String(row.customer_id ?? row.customerId ?? ''),
    customerDisplayName: String(row.customer_display_name ?? row.customerDisplayName ?? 'VIDEYA Client'),
    customerEmail: publicOnly ? '' : String(row.customer_email ?? row.customerEmail ?? ''),
    orderId: publicOnly ? '' : String(row.order_id ?? row.orderId ?? ''),
    orderNumber: publicOnly ? '' : String(row.order_number ?? row.orderNumber ?? ''),
    orderItemId: publicOnly ? '' : String(row.order_item_id ?? row.orderItemId ?? ''),
    purchaseDateIst: String(row.purchase_date_ist ?? row.purchaseDateIst ?? ''),
    productId: String(row.product_id ?? row.productId),
    productSlug: String(row.product_slug ?? row.productSlug ?? ''),
    productTitle: String(row.product_title ?? row.productTitle ?? ''),
    productSku: String(row.product_sku ?? row.productSku ?? ''),
    productCategory: ((row.product_category ?? row.productCategory ?? 'outerwear') as GarmentCategory),
    productImagePublicId: String(row.product_image_public_id ?? row.productImagePublicId ?? ''),
    purchasedSize: ((row.purchased_size ?? row.purchasedSize ?? 'M') as GarmentSize),
    purchasedColor: String(row.purchased_color ?? row.purchasedColor ?? ''),
    rating: Number(row.rating),
    ...(row.fabric_rating ?? row.fabricRating
      ? { fabricRating: Number(row.fabric_rating ?? row.fabricRating) }
      : {}),
    ...(row.quality_rating ?? row.qualityRating
      ? { qualityRating: Number(row.quality_rating ?? row.qualityRating) }
      : {}),
    ...(row.fitting ? { fitting: row.fitting as ReviewFittingFeedback } : {}),
    ...(row.title ? { title: String(row.title) } : {}),
    comment: String(row.comment ?? ''),
    images: relations.images ?? inlineImages,
    verifiedPurchase: Boolean(row.verified_purchase ?? row.verifiedPurchase ?? true),
    moderationStatus: (row.moderation_status ?? row.moderationStatus ?? 'Submitted') as
      | CustomerReviewModerationStatus,
    adminStatus: (row.admin_status ?? row.adminStatus ?? 'pending') as AdminReviewModerationStatus,
    ...(!publicOnly && (row.rejection_reason ?? row.rejectionReason)
      ? { rejectionReason: String(row.rejection_reason ?? row.rejectionReason) }
      : {}),
    ...(!publicOnly && (row.internal_note ?? row.internalNote)
      ? { internalNote: String(row.internal_note ?? row.internalNote) }
      : {}),
    ...(!publicOnly && (row.hide_reason ?? row.hideReason)
      ? { hideReason: String(row.hide_reason ?? row.hideReason) }
      : {}),
    helpfulCount: Number(row.helpful_count ?? row.helpfulCount ?? 0),
    withdrawnAt:
      !publicOnly && (row.withdrawn_at !== undefined || row.withdrawnAt !== undefined)
        ? (row.withdrawn_at ?? row.withdrawnAt)
          ? String(row.withdrawn_at ?? row.withdrawnAt)
          : null
        : null,
    reports: publicOnly ? [] : (relations.reports ?? inlineReports),
    officialResponse:
      relations.officialResponse !== undefined ? relations.officialResponse : inlineResp,
    moderationHistory: publicOnly ? [] : (relations.moderationHistory ?? inlineHistory),
    createdAt: String(row.created_at ?? row.createdAt),
    updatedAt: String(row.updated_at ?? row.updatedAt ?? row.created_at ?? row.createdAt ?? ''),
  };
}

function mapModerationRpcError(
  error: { code?: string; message?: string },
  fallbackMessage: string
): never {
  const msg = error.message ?? '';
  if (/review_withdrawn/i.test(msg)) {
    throw new ConflictError('Withdrawn reviews cannot be moderated.', 'REVIEW_WITHDRAWN');
  }
  if (/report_already_resolved/i.test(msg)) {
    throw new ConflictError('Report has already been resolved.', 'REPORT_ALREADY_RESOLVED');
  }
  if (/review_not_found|report_not_found|response_not_found/i.test(msg)) {
    throw new NotFoundError('Review, report, or official response record was not found.');
  }
  if (isUniqueViolation(error)) {
    throw new ConflictError('Duplicate review or moderation record conflict.', 'CONFLICT');
  }
  throw new InternalServerError(fallbackMessage);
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

  private async hydrateReviews(
    db: SupabaseClient,
    reviewRows: Array<Record<string, unknown>>,
    publicOnly = false
  ): Promise<StoredReviewRecord[]> {
    if (reviewRows.length === 0) return [];
    const reviewIds = reviewRows.map((r) => String(r.id));

    const [{ data: mediaRows, error: mediaErr }, { data: respRows, error: respErr }] =
      await Promise.all([
        db.from('review_media').select(REVIEW_MEDIA_COLUMNS).in('review_id', reviewIds),
        db
          .from('review_official_responses')
          .select(REVIEW_RESPONSE_COLUMNS)
          .in('review_id', reviewIds),
      ]);
    if (mediaErr || respErr) {
      throw new InternalServerError('Failed to load review media and official responses.');
    }

    let reportRows: Array<Record<string, unknown>> = [];
    let historyRows: Array<Record<string, unknown>> = [];
    if (!publicOnly) {
      const [{ data: repData, error: repErr }, { data: histData, error: histErr }] =
        await Promise.all([
          db.from('review_reports').select(REVIEW_REPORT_COLUMNS).in('review_id', reviewIds),
          db
            .from('review_moderation_history')
            .select(REVIEW_HISTORY_COLUMNS)
            .in('review_id', reviewIds)
            .order('timestamp_ist', { ascending: true }),
        ]);
      if (repErr || histErr) {
        throw new InternalServerError('Failed to load review moderation metadata.');
      }
      reportRows = (repData ?? []) as Array<Record<string, unknown>>;
      historyRows = (histData ?? []) as Array<Record<string, unknown>>;
    }

    const mediaByReview = new Map<string, ReviewMediaItem[]>();
    for (const row of (mediaRows ?? []) as Array<Record<string, unknown>>) {
      const reviewId = String(row.review_id);
      const list = mediaByReview.get(reviewId) ?? [];
      list.push(mapMediaRow(row));
      mediaByReview.set(reviewId, list);
    }

    const respByReview = new Map<string, OfficialReviewResponseRecord>();
    for (const row of (respRows ?? []) as Array<Record<string, unknown>>) {
      const mapped = mapResponseRow(row);
      if (!publicOnly || !mapped.deletedAt) {
        respByReview.set(mapped.reviewId, mapped);
      }
    }

    const reportsByReview = new Map<string, ReviewReportRecord[]>();
    for (const row of reportRows) {
      const mapped = mapReportRow(row);
      const list = reportsByReview.get(mapped.reviewId) ?? [];
      list.push(mapped);
      reportsByReview.set(mapped.reviewId, list);
    }

    const historyByReview = new Map<string, ReviewModerationHistoryRecord[]>();
    for (const row of historyRows) {
      const mapped = mapHistoryRow(row);
      const list = historyByReview.get(mapped.reviewId) ?? [];
      list.push(mapped);
      historyByReview.set(mapped.reviewId, list);
    }

    return reviewRows.map((row) => {
      const id = String(row.id);
      return mapStoredReviewRow(
        row,
        {
          images: mediaByReview.get(id) ?? [],
          reports: publicOnly ? [] : (reportsByReview.get(id) ?? []),
          officialResponse: respByReview.get(id) ?? null,
          moderationHistory: publicOnly ? [] : (historyByReview.get(id) ?? []),
        },
        publicOnly
      );
    });
  }

  async createReviewAtomic(input: CreateReviewInput): Promise<StoredReviewRecord> {
    const db = this.ensureClient();
    const now = new Date().toISOString();
    const reviewId = crypto.randomUUID();

    const { data, error } = await db
      .from('product_reviews')
      .insert({
        id: reviewId,
        customer_id: input.customerId,
        customer_display_name: input.customerDisplayName,
        customer_email: input.customerEmail,
        order_id: input.orderId,
        order_number: input.orderNumber,
        order_item_id: input.orderItemId,
        purchase_date_ist: input.purchaseDateIst,
        product_id: input.productId,
        product_slug: input.productSlug,
        product_title: input.productTitle,
        product_sku: input.productSku,
        product_category: input.productCategory,
        product_image_public_id: input.productImagePublicId,
        purchased_size: input.purchasedSize,
        purchased_color: input.purchasedColor,
        rating: input.rating,
        fabric_rating: input.fabricRating ?? null,
        quality_rating: input.qualityRating ?? null,
        fitting: input.fitting ?? null,
        title: input.title ?? null,
        comment: input.comment,
        verified_purchase: input.verifiedPurchase,
        moderation_status: 'Submitted',
        admin_status: 'pending',
        helpful_count: 0,
        withdrawn_at: null,
        created_at: now,
        updated_at: now,
      })
      .select(REVIEW_ADMIN_COLUMNS)
      .single();

    if (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictError(
          `A review already exists for order item "${input.orderItemId}".`,
          'DUPLICATE_REVIEW'
        );
      }
      throw new InternalServerError('Failed to create verified purchase review.');
    }
    if (!data) {
      throw new InternalServerError('Failed to create verified purchase review.');
    }
    return mapStoredReviewRow(data as Record<string, unknown>);
  }

  async findById(reviewId: string): Promise<StoredReviewRecord | null> {
    const db = this.ensureClient();
    const { data, error } = await db
      .from('product_reviews')
      .select(REVIEW_ADMIN_COLUMNS)
      .eq('id', reviewId)
      .maybeSingle();

    if (error) throw new InternalServerError('Failed to find product review by ID.');
    if (!data) return null;
    const [hydrated] = await this.hydrateReviews(db, [data as Record<string, unknown>]);
    return hydrated ?? null;
  }

  async findByOrderItemId(orderItemId: string): Promise<StoredReviewRecord | null> {
    const db = this.ensureClient();
    const { data, error } = await db
      .from('product_reviews')
      .select(REVIEW_ADMIN_COLUMNS)
      .eq('order_item_id', orderItemId)
      .is('withdrawn_at', null)
      .maybeSingle();

    if (error) throw new InternalServerError('Failed to look up review by order item ID.');
    if (!data) return null;
    const [hydrated] = await this.hydrateReviews(db, [data as Record<string, unknown>]);
    return hydrated ?? null;
  }

  async addReviewMedia(input: AddReviewMediaInput): Promise<ReviewMediaItem> {
    const db = this.ensureClient();
    const { data, error } = await db
      .from('review_media')
      .insert({
        review_id: input.reviewId,
        public_id: input.publicId,
        url: input.url,
        alt: input.alt,
        mime_type: input.mimeType,
        size_bytes: input.sizeBytes,
        uploaded_at: input.uploadedAt,
      })
      .select(REVIEW_MEDIA_COLUMNS)
      .single();

    if (error || !data) {
      throw new InternalServerError('Failed to persist review media attachment.');
    }

    return mapMediaRow(data as Record<string, unknown>);
  }

  async findReviewIdsByOrderItemIds(
    customerId: string,
    orderItemIds: string[]
  ): Promise<Record<string, string>> {
    const db = this.ensureClient();
    if (orderItemIds.length === 0) return {};

    const { data, error } = await db
      .from('product_reviews')
      .select('id, order_item_id')
      .eq('customer_id', customerId)
      .in('order_item_id', orderItemIds)
      .is('withdrawn_at', null);

    if (error) {
      throw new InternalServerError('Failed to batch resolve customer review IDs.');
    }

    const result: Record<string, string> = {};
    for (const row of (data ?? []) as Array<Record<string, unknown>>) {
      const orderItemId = String(row.order_item_id ?? '');
      const reviewId = String(row.id ?? '');
      if (orderItemId && reviewId) {
        result[orderItemId] = reviewId;
      }
    }
    return result;
  }

  async listPublicPublishedByProduct(productId: string): Promise<StoredReviewRecord[]> {
    const db = this.ensureClient();
    const { data, error } = await db
      .from('product_reviews')
      .select(REVIEW_PUBLIC_SAFE_COLUMNS)
      .eq('product_id', productId)
      .eq('moderation_status', 'Published')
      .is('withdrawn_at', null)
      .order('created_at', { ascending: false });

    if (error) {
      throw new InternalServerError('Failed to query published product reviews.');
    }
    return this.hydrateReviews(db, (data ?? []) as Array<Record<string, unknown>>, true);
  }

  async listByCustomerId(customerId: string): Promise<StoredReviewRecord[]> {
    const db = this.ensureClient();
    const { data, error } = await db
      .from('product_reviews')
      .select(REVIEW_ADMIN_COLUMNS)
      .eq('customer_id', customerId)
      .order('created_at', { ascending: false });

    if (error) throw new InternalServerError('Failed to list customer product reviews.');
    return this.hydrateReviews(db, (data ?? []) as Array<Record<string, unknown>>);
  }

  async updateCustomerReview(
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
  ): Promise<StoredReviewRecord | null> {
    const db = this.ensureClient();
    const updateBody: Record<string, unknown> = {
      updated_at: new Date().toISOString(),
    };
    if (patch.rating !== undefined) updateBody.rating = patch.rating;
    if (patch.fabricRating !== undefined) updateBody.fabric_rating = patch.fabricRating;
    if (patch.qualityRating !== undefined) updateBody.quality_rating = patch.qualityRating;
    if (patch.fitting !== undefined) updateBody.fitting = patch.fitting;
    if (patch.title !== undefined) updateBody.title = patch.title;
    if (patch.comment !== undefined) updateBody.comment = patch.comment;
    if (patch.moderationStatus !== undefined) updateBody.moderation_status = patch.moderationStatus;
    if (patch.adminStatus !== undefined) updateBody.admin_status = patch.adminStatus;
    if (patch.withdrawnAt !== undefined) updateBody.withdrawn_at = patch.withdrawnAt;

    const { data, error } = await db
      .from('product_reviews')
      .update(updateBody)
      .eq('id', reviewId)
      .eq('customer_id', customerId)
      .select(REVIEW_ADMIN_COLUMNS)
      .maybeSingle();

    if (error) throw new InternalServerError('Failed to update customer review.');
    if (!data) return null;
    const [hydrated] = await this.hydrateReviews(db, [data as Record<string, unknown>]);
    return hydrated ?? null;
  }

  async listAllForAdmin(): Promise<StoredReviewRecord[]> {
    const db = this.ensureClient();
    const { data, error } = await db
      .from('product_reviews')
      .select(REVIEW_ADMIN_COLUMNS)
      .order('created_at', { ascending: false });

    if (error) throw new InternalServerError('Failed to load admin product reviews queue.');
    return this.hydrateReviews(db, (data ?? []) as Array<Record<string, unknown>>);
  }

  async listReports(): Promise<ReviewReportRecord[]> {
    const db = this.ensureClient();
    const { data, error } = await db
      .from('review_reports')
      .select(REVIEW_REPORT_COLUMNS)
      .order('reported_at', { ascending: false });

    if (error) throw new InternalServerError('Failed to list review reports.');
    return ((data ?? []) as Array<Record<string, unknown>>).map(mapReportRow);
  }

  async findReportById(reportId: string): Promise<ReviewReportRecord | null> {
    const db = this.ensureClient();
    const { data, error } = await db
      .from('review_reports')
      .select(REVIEW_REPORT_COLUMNS)
      .eq('id', reportId)
      .maybeSingle();

    if (error) throw new InternalServerError('Failed to look up review report.');
    return data ? mapReportRow(data as Record<string, unknown>) : null;
  }

  async updateAdminModeration(params: {
    reviewId: string;
    moderationStatus: CustomerReviewModerationStatus;
    adminStatus: AdminReviewModerationStatus;
    rejectionReason?: string | null;
    hideReason?: string | null;
    internalNote?: string | null;
    historyEntry: Omit<ReviewModerationHistoryRecord, 'id'>;
  }): Promise<StoredReviewRecord> {
    const db = this.ensureClient();
    const { data, error } = await db.rpc('moderate_product_review_atomic', {
      p_action: 'moderate',
      p_review_id: params.reviewId,
      p_moderation_status: params.moderationStatus,
      p_admin_status: params.adminStatus,
      p_rejection_reason: params.rejectionReason ?? null,
      p_hide_reason: params.hideReason ?? null,
      p_internal_note: params.internalNote ?? null,
      p_report_id: null,
      p_dismiss_reason: null,
      p_resolved_by_admin_id: null,
      p_response: null,
      p_response_id: null,
      p_deleted_at: null,
      p_history_entry: params.historyEntry,
    });

    if (error) {
      mapModerationRpcError(error, 'Failed to apply admin review moderation atomically.');
    }
    if (!data) {
      throw new InternalServerError('moderate_product_review_atomic returned an empty payload.');
    }
    return mapStoredReviewRow(data as Record<string, unknown>);
  }

  async dismissReportAtomic(params: {
    reportId: string;
    dismissReason: string;
    resolvedByAdminId: string;
    historyEntry: Omit<ReviewModerationHistoryRecord, 'id'>;
  }): Promise<{ report: ReviewReportRecord; review: StoredReviewRecord }> {
    const db = this.ensureClient();
    const { data, error } = await db.rpc('moderate_product_review_atomic', {
      p_action: 'dismiss_report',
      p_review_id: params.historyEntry.reviewId,
      p_moderation_status: null,
      p_admin_status: null,
      p_rejection_reason: null,
      p_hide_reason: null,
      p_internal_note: null,
      p_report_id: params.reportId,
      p_dismiss_reason: params.dismissReason,
      p_resolved_by_admin_id: params.resolvedByAdminId,
      p_response: null,
      p_response_id: null,
      p_deleted_at: null,
      p_history_entry: params.historyEntry,
    });

    if (error) {
      mapModerationRpcError(error, 'Failed to dismiss review report atomically.');
    }
    if (!data || typeof data !== 'object') {
      throw new InternalServerError('moderate_product_review_atomic returned an empty payload.');
    }
    const raw = data as { report: Record<string, unknown>; review: Record<string, unknown> };
    return {
      report: mapReportRow(raw.report),
      review: mapStoredReviewRow(raw.review),
    };
  }

  async upsertOfficialResponse(params: {
    reviewId: string;
    response: Omit<OfficialReviewResponseRecord, 'id'>;
    historyEntry: Omit<ReviewModerationHistoryRecord, 'id'>;
  }): Promise<StoredReviewRecord> {
    const db = this.ensureClient();
    const { data, error } = await db.rpc('moderate_product_review_atomic', {
      p_action: 'upsert_response',
      p_review_id: params.reviewId,
      p_moderation_status: null,
      p_admin_status: null,
      p_rejection_reason: null,
      p_hide_reason: null,
      p_internal_note: null,
      p_report_id: null,
      p_dismiss_reason: null,
      p_resolved_by_admin_id: null,
      p_response: {
        id: crypto.randomUUID(),
        ...params.response,
      },
      p_response_id: null,
      p_deleted_at: null,
      p_history_entry: params.historyEntry,
    });

    if (error) {
      mapModerationRpcError(error, 'Failed to upsert official brand review response.');
    }
    if (!data) {
      throw new InternalServerError('moderate_product_review_atomic returned an empty payload.');
    }
    return mapStoredReviewRow(data as Record<string, unknown>);
  }

  async softDeleteOfficialResponse(params: {
    reviewId: string;
    responseId: string;
    deletedAt: string;
    historyEntry: Omit<ReviewModerationHistoryRecord, 'id'>;
  }): Promise<StoredReviewRecord> {
    const db = this.ensureClient();
    const { data, error } = await db.rpc('moderate_product_review_atomic', {
      p_action: 'soft_delete_response',
      p_review_id: params.reviewId,
      p_moderation_status: null,
      p_admin_status: null,
      p_rejection_reason: null,
      p_hide_reason: null,
      p_internal_note: null,
      p_report_id: null,
      p_dismiss_reason: null,
      p_resolved_by_admin_id: null,
      p_response: null,
      p_response_id: params.responseId,
      p_deleted_at: params.deletedAt,
      p_history_entry: params.historyEntry,
    });

    if (error) {
      mapModerationRpcError(error, 'Failed to remove official brand review response.');
    }
    if (!data) {
      throw new InternalServerError('moderate_product_review_atomic returned an empty payload.');
    }
    return mapStoredReviewRow(data as Record<string, unknown>);
  }
}
