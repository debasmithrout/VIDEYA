export type DeliveryOtpChallengeStatus =
  | 'generated'
  | 'sent'
  | 'expired'
  | 'consumed'
  | 'invalidated'
  | 'verification_failed';

export interface DeliveryOtpChallengeRecord {
  id: string;
  orderId: string;
  orderNumber: string;
  customerId: string;
  recipientMobile: string;
  codeHash: string;
  attempts: number;
  maxAttempts: number;
  status: DeliveryOtpChallengeStatus;
  expiresAt: string;
  sentAt: string | null;
  consumedAt: string | null;
  verifiedByActor: string | null;
  createdAt: string;
}

export interface DeliveryVerificationEventRecord {
  id: string;
  orderId: string;
  challengeId: string;
  outcome: 'verified' | 'failed_wrong_code' | 'failed_expired' | 'failed_attempts_exceeded';
  courierActor: string;
  occurredAtIst: string;
}

export interface CustomerDeliveryOtpStatusDto {
  orderId: string;
  orderNumber: string;
  orderStatus: string;
  deliveryOtpStatus: string;
  deliveryOtpVerifiedAt: string | null;
  activeChallengeStatus: DeliveryOtpChallengeStatus | null;
  expiresAt: string | null;
  canResend: boolean;
  resendAvailableAt: string | null;
  instructions: string;
}
