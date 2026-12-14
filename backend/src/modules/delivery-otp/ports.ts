import { ServiceUnavailableError } from '../../utils/errors.js';
import type { OrderRecord, OrderTrackingStageDto } from '../orders/types.js';
import type {
  DeliveryOtpChallengeRecord,
  DeliveryOtpChallengeStatus,
  DeliveryVerificationEventRecord,
} from './types.js';

export interface CreateDeliveryOtpChallengeInput {
  orderId: string;
  orderNumber: string;
  customerId: string;
  recipientMobile: string;
  codeHash: string;
  maxAttempts: number;
  expiresAt: string;
}

export interface DeliveryOtpRepositoryPort {
  isConfigured(): boolean;
  createChallengeAndInvalidatePreviousAtomic(
    input: CreateDeliveryOtpChallengeInput
  ): Promise<DeliveryOtpChallengeRecord>;
  markChallengeSent(challengeId: string, sentAt: string): Promise<DeliveryOtpChallengeRecord>;
  findLatestByOrderId(orderId: string): Promise<DeliveryOtpChallengeRecord | null>;
  findActiveByOrderId(orderId: string): Promise<DeliveryOtpChallengeRecord | null>;
  recordFailedAttemptAtomic(params: {
    challengeId: string;
    nextStatus?: DeliveryOtpChallengeStatus;
    event: Omit<DeliveryVerificationEventRecord, 'id'>;
  }): Promise<{ attempts: number; exhausted: boolean }>;
  consumeChallengeAtomic(params: {
    challengeId: string;
    consumedAt: string;
    verifiedByActor: string;
    event: Omit<DeliveryVerificationEventRecord, 'id'>;
    trackingEvent?: OrderTrackingStageDto;
  }): Promise<{ consumed: boolean; challenge: DeliveryOtpChallengeRecord; order?: OrderRecord }>;
}

function dbUnavailable(): ServiceUnavailableError {
  return new ServiceUnavailableError(
    'Supabase delivery OTP repository integration is not configured yet.',
    'DATABASE_SERVICE_UNCONFIGURED'
  );
}

export function createUnconfiguredDeliveryOtpRepository(): DeliveryOtpRepositoryPort {
  const fail = async () => {
    throw dbUnavailable();
  };
  return {
    isConfigured: () => false,
    createChallengeAndInvalidatePreviousAtomic: fail,
    markChallengeSent: fail,
    findLatestByOrderId: fail,
    findActiveByOrderId: fail,
    recordFailedAttemptAtomic: fail,
    consumeChallengeAtomic: fail,
  };
}
