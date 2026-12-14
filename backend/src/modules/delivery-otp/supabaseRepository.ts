import type { SupabaseClient } from '@supabase/supabase-js';
import {
  ConflictError,
  InternalServerError,
  NotFoundError,
  RateLimitError,
  ServiceUnavailableError,
} from '../../utils/errors.js';
import type { OrderRecord, OrderTrackingStageDto } from '../orders/types.js';
import type {
  CreateDeliveryOtpChallengeInput,
  DeliveryOtpRepositoryPort,
} from './ports.js';
import type {
  DeliveryOtpChallengeRecord,
  DeliveryOtpChallengeStatus,
  DeliveryVerificationEventRecord,
} from './types.js';

const OTP_CHALLENGE_COLUMNS =
  'id, order_id, order_number, customer_id, recipient_mobile, code_hash, attempts, max_attempts, status, expires_at, sent_at, consumed_at, verified_by_actor, created_at';

function dbUnavailable(): ServiceUnavailableError {
  return new ServiceUnavailableError(
    'Supabase delivery OTP repository integration is not configured yet.',
    'DATABASE_SERVICE_UNCONFIGURED'
  );
}

function mapChallengeRow(row: Record<string, unknown>): DeliveryOtpChallengeRecord {
  return {
    id: String(row.id),
    orderId: String(row.order_id ?? row.orderId),
    orderNumber: String(row.order_number ?? row.orderNumber),
    customerId: String(row.customer_id ?? row.customerId),
    recipientMobile: String(row.recipient_mobile ?? row.recipientMobile),
    codeHash: String(row.code_hash ?? row.codeHash),
    attempts: Number(row.attempts ?? 0),
    maxAttempts: Number(row.max_attempts ?? row.maxAttempts ?? 5),
    status: row.status as DeliveryOtpChallengeStatus,
    expiresAt: String(row.expires_at ?? row.expiresAt),
    sentAt:
      row.sent_at !== undefined
        ? row.sent_at
          ? String(row.sent_at)
          : null
        : row.sentAt
          ? String(row.sentAt)
          : null,
    consumedAt:
      row.consumed_at !== undefined
        ? row.consumed_at
          ? String(row.consumed_at)
          : null
        : row.consumedAt
          ? String(row.consumedAt)
          : null,
    verifiedByActor:
      row.verified_by_actor !== undefined
        ? row.verified_by_actor
          ? String(row.verified_by_actor)
          : null
        : row.verifiedByActor
          ? String(row.verifiedByActor)
          : null,
    createdAt: String(row.created_at ?? row.createdAt),
  };
}

function mapOtpRpcError(
  error: { code?: string; message?: string },
  fallbackMessage: string
): never {
  const msg = error.message ?? '';
  if (/otp_cooldown_active/i.test(msg)) {
    throw new RateLimitError('Please wait before requesting another Delivery OTP.');
  }
  if (/order_not_eligible_for_delivery_otp|order_already_delivered|otp_already_consumed/i.test(msg)) {
    throw new ConflictError(
      'Order or OTP challenge is no longer eligible for this operation.',
      /otp_already_consumed/i.test(msg)
        ? 'OTP_ALREADY_CONSUMED'
        : /order_already_delivered/i.test(msg)
          ? 'ORDER_ALREADY_DELIVERED'
          : 'ORDER_NOT_ELIGIBLE_FOR_DELIVERY_OTP'
    );
  }
  if (/challenge_not_found|order_not_found/i.test(msg)) {
    throw new NotFoundError('Delivery OTP challenge or order was not found.');
  }
  if (error.code === '23505') {
    throw new ConflictError(
      'An active Delivery OTP challenge already exists for this order.',
      'DELIVERY_OTP_CONFLICT'
    );
  }
  throw new InternalServerError(fallbackMessage);
}

export class SupabaseDeliveryOtpRepository implements DeliveryOtpRepositoryPort {
  constructor(private readonly client: SupabaseClient | null) {}

  isConfigured(): boolean {
    return this.client !== null;
  }

  private ensureClient(): SupabaseClient {
    if (!this.client) throw dbUnavailable();
    return this.client;
  }

  async createChallengeAndInvalidatePreviousAtomic(
    input: CreateDeliveryOtpChallengeInput
  ): Promise<DeliveryOtpChallengeRecord> {
    const db = this.ensureClient();
    const { data, error } = await db.rpc('issue_delivery_otp_atomic', {
      p_order_id: input.orderId,
      p_order_number: input.orderNumber,
      p_customer_id: input.customerId,
      p_recipient_mobile: input.recipientMobile,
      p_code_hash: input.codeHash,
      p_max_attempts: input.maxAttempts,
      p_expires_at: input.expiresAt,
    });

    if (error) {
      mapOtpRpcError(error, 'Failed to issue delivery OTP challenge atomically.');
    }
    if (!data) {
      throw new InternalServerError('issue_delivery_otp_atomic returned an empty payload.');
    }
    return mapChallengeRow(data as Record<string, unknown>);
  }

  async markChallengeSent(
    challengeId: string,
    sentAt: string
  ): Promise<DeliveryOtpChallengeRecord> {
    const db = this.ensureClient();
    const { data, error } = await db
      .from('delivery_otp_challenges')
      .update({
        status: 'sent',
        sent_at: sentAt,
      })
      .eq('id', challengeId)
      .select(OTP_CHALLENGE_COLUMNS)
      .single();

    if (error) {
      throw new InternalServerError('Failed to mark delivery OTP challenge as sent.');
    }
    if (!data) {
      throw new NotFoundError(`Delivery OTP challenge "${challengeId}" was not found.`);
    }
    return mapChallengeRow(data as Record<string, unknown>);
  }

  async findLatestByOrderId(orderId: string): Promise<DeliveryOtpChallengeRecord | null> {
    const db = this.ensureClient();
    const { data, error } = await db
      .from('delivery_otp_challenges')
      .select(OTP_CHALLENGE_COLUMNS)
      .eq('order_id', orderId)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (error) {
      throw new InternalServerError('Failed to fetch latest delivery OTP challenge.');
    }
    return data ? mapChallengeRow(data as Record<string, unknown>) : null;
  }

  async findActiveByOrderId(orderId: string): Promise<DeliveryOtpChallengeRecord | null> {
    const db = this.ensureClient();
    const { data, error } = await db
      .from('delivery_otp_challenges')
      .select(OTP_CHALLENGE_COLUMNS)
      .eq('order_id', orderId)
      .in('status', ['generated', 'sent'])
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (error) {
      throw new InternalServerError('Failed to fetch active delivery OTP challenge.');
    }
    return data ? mapChallengeRow(data as Record<string, unknown>) : null;
  }

  async recordFailedAttemptAtomic(params: {
    challengeId: string;
    nextStatus?: DeliveryOtpChallengeStatus;
    event: Omit<DeliveryVerificationEventRecord, 'id'>;
  }): Promise<{ attempts: number; exhausted: boolean }> {
    const db = this.ensureClient();
    const { data, error } = await db.rpc('verify_delivery_otp_atomic', {
      p_action: 'record_failure',
      p_challenge_id: params.challengeId,
      p_next_status: params.nextStatus ?? null,
      p_consumed_at: null,
      p_verified_by_actor: null,
      p_event: params.event,
    });

    if (error) {
      mapOtpRpcError(error, 'Failed to record delivery OTP verification attempt.');
    }
    if (!data || typeof data !== 'object') {
      throw new InternalServerError('verify_delivery_otp_atomic returned an empty payload.');
    }
    const raw = data as { attempts?: number; exhausted?: boolean };
    return {
      attempts: Number(raw.attempts ?? 0),
      exhausted: Boolean(raw.exhausted),
    };
  }

  async consumeChallengeAtomic(params: {
    challengeId: string;
    consumedAt: string;
    verifiedByActor: string;
    event: Omit<DeliveryVerificationEventRecord, 'id'>;
    trackingEvent?: OrderTrackingStageDto;
  }): Promise<{ consumed: boolean; challenge: DeliveryOtpChallengeRecord; order?: OrderRecord }> {
    const db = this.ensureClient();
    const { data, error } = await db.rpc('verify_delivery_otp_atomic', {
      p_action: 'consume',
      p_challenge_id: params.challengeId,
      p_next_status: 'consumed',
      p_consumed_at: params.consumedAt,
      p_verified_by_actor: params.verifiedByActor,
      p_event: params.event,
      p_tracking_event: params.trackingEvent ?? null,
    });

    if (error) {
      mapOtpRpcError(error, 'Failed to consume delivery OTP challenge atomically.');
    }
    if (!data || typeof data !== 'object') {
      throw new InternalServerError('verify_delivery_otp_atomic returned an empty payload.');
    }

    const raw = data as {
      consumed?: boolean;
      challenge: Record<string, unknown>;
      order?: OrderRecord;
    };
    return {
      consumed: Boolean(raw.consumed),
      challenge: mapChallengeRow(raw.challenge),
      ...(raw.order ? { order: raw.order } : {}),
    };
  }
}
