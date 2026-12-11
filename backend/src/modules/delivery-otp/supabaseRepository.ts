import type { SupabaseClient } from '@supabase/supabase-js';
import { ServiceUnavailableError } from '../../utils/errors.js';
import type {
  CreateDeliveryOtpChallengeInput,
  DeliveryOtpRepositoryPort,
} from './ports.js';
import type {
  DeliveryOtpChallengeRecord,
  DeliveryOtpChallengeStatus,
  DeliveryVerificationEventRecord,
} from './types.js';

function dbUnavailable(): ServiceUnavailableError {
  return new ServiceUnavailableError(
    'Supabase delivery OTP repository integration is not configured yet.',
    'DATABASE_SERVICE_UNCONFIGURED'
  );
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
    _input: CreateDeliveryOtpChallengeInput
  ): Promise<DeliveryOtpChallengeRecord> {
    this.ensureClient();
    throw dbUnavailable();
  }

  async markChallengeSent(
    _challengeId: string,
    _sentAt: string
  ): Promise<DeliveryOtpChallengeRecord> {
    this.ensureClient();
    throw dbUnavailable();
  }

  async findLatestByOrderId(_orderId: string): Promise<DeliveryOtpChallengeRecord | null> {
    this.ensureClient();
    throw dbUnavailable();
  }

  async findActiveByOrderId(_orderId: string): Promise<DeliveryOtpChallengeRecord | null> {
    this.ensureClient();
    throw dbUnavailable();
  }

  async recordFailedAttemptAtomic(_params: {
    challengeId: string;
    nextStatus?: DeliveryOtpChallengeStatus;
    event: Omit<DeliveryVerificationEventRecord, 'id'>;
  }): Promise<{ attempts: number; exhausted: boolean }> {
    this.ensureClient();
    throw dbUnavailable();
  }

  async consumeChallengeAtomic(_params: {
    challengeId: string;
    consumedAt: string;
    verifiedByActor: string;
    event: Omit<DeliveryVerificationEventRecord, 'id'>;
  }): Promise<{ consumed: boolean; challenge: DeliveryOtpChallengeRecord }> {
    this.ensureClient();
    throw dbUnavailable();
  }
}
