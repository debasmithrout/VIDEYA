import { DEV_CUSTOMER_ORDERS_FIXTURE } from '@/data/accountDevFixtures';
import { ApiClientError, apiClient } from '@/lib/apiClient';
import type { DeliveryOtpStatus } from '@/types/account';

export type DeliveryOtpChallengeStatus =
  | 'generated'
  | 'sent'
  | 'expired'
  | 'consumed'
  | 'invalidated'
  | 'verification_failed';

export interface CustomerDeliveryOtpStatusDto {
  orderId: string;
  orderNumber: string;
  orderStatus: string;
  deliveryOtpStatus: DeliveryOtpStatus | string;
  deliveryOtpVerifiedAt: string | null;
  activeChallengeStatus: DeliveryOtpChallengeStatus | null;
  expiresAt: string | null;
  canResend: boolean;
  resendAvailableAt: string | null;
  instructions: string;
}

export interface ResendDeliveryOtpResponse {
  challengeId: string;
  orderId: string;
  orderNumber: string;
  expiresAt: string;
  sent: true;
}

export interface DeliveryOtpServiceOptions {
  isDevPreview?: boolean;
}

const RESEND_ELIGIBLE_ORDER_STATUSES = new Set(['shipped', 'out_for_delivery']);

export function canRenderResendDeliveryOtp(
  status: Pick<
    CustomerDeliveryOtpStatusDto,
    'deliveryOtpStatus' | 'orderStatus' | 'canResend'
  > | null
): boolean {
  if (!status) return false;
  return (
    status.deliveryOtpStatus === 'verification_pending' &&
    RESEND_ELIGIBLE_ORDER_STATUSES.has(status.orderStatus) &&
    status.canResend === true
  );
}

export function formatDeliveryOtpError(error: unknown): {
  message: string;
  retryAfterSeconds?: number;
} {
  if (error instanceof ApiClientError) {
    const retryAfter =
      typeof error.details?.retryAfterSeconds === 'number'
        ? error.details.retryAfterSeconds
        : undefined;

    if (error.status === 429 || error.code === 'RATE_LIMITED') {
      return {
        message:
          error.message ||
          (retryAfter
            ? `Please wait ${retryAfter}s before requesting another Delivery OTP.`
            : 'Please wait for the 60-second cooldown before requesting another Delivery OTP.'),
        retryAfterSeconds: retryAfter,
      };
    }

    if (error.status === 401 || error.code === 'SESSION_EXPIRED' || error.code === 'UNAUTHORIZED') {
      return {
        message: 'Your session has expired. Sign in again to check Delivery OTP status.',
      };
    }

    if (
      error.code === 'NOTIFICATIONS_NOT_CONFIGURED' ||
      error.code === 'AUTH_SERVICE_UNCONFIGURED' ||
      error.status === 503
    ) {
      return {
        message:
          error.message ||
          'SMS notification provider for Delivery OTP is not configured on the backend yet.',
      };
    }

    if (
      error.code === 'ORDER_ALREADY_DELIVERED' ||
      error.code === 'ORDER_NOT_ELIGIBLE_FOR_DELIVERY_OTP' ||
      error.code === 'OTP_ATTEMPTS_EXCEEDED' ||
      error.code === 'OTP_EXPIRED' ||
      error.status === 409
    ) {
      return {
        message: error.message || 'Delivery OTP action is not permitted for this order state.',
      };
    }

    if (
      error.status === 0 ||
      error.code === 'NETWORK_UNREACHABLE' ||
      error.code === 'REQUEST_TIMEOUT'
    ) {
      return {
        message: 'Delivery OTP service is currently unreachable. Please try again shortly.',
      };
    }

    return { message: error.message || 'Unable to load Delivery OTP details.' };
  }

  return {
    message:
      error instanceof Error ? error.message : 'Unable to reach Delivery OTP service.',
  };
}

export async function getCustomerDeliveryOtpStatus(
  orderId: string,
  options: DeliveryOtpServiceOptions = {}
): Promise<CustomerDeliveryOtpStatusDto> {
  if (options.isDevPreview && (import.meta.env.DEV || __VIDEYA_PREVIEW_DEMO__)) {
    const ord = DEV_CUSTOMER_ORDERS_FIXTURE.find(
      (o) => o.id === orderId || o.orderNumber === orderId
    );
    const eligible = Boolean(
      ord &&
        RESEND_ELIGIBLE_ORDER_STATUSES.has(ord.orderStatus) &&
        ord.deliveryOtpStatus === 'verification_pending'
    );
    return {
      orderId: ord?.id ?? orderId,
      orderNumber: ord?.orderNumber ?? orderId,
      orderStatus: ord?.orderStatus ?? 'unavailable',
      deliveryOtpStatus: ord?.deliveryOtpStatus ?? 'unavailable',
      deliveryOtpVerifiedAt: ord?.deliveryOtpVerifiedAt ?? null,
      activeChallengeStatus:
        ord?.deliveryOtpStatus === 'delivery_completed'
          ? 'consumed'
          : eligible
            ? 'sent'
            : null,
      expiresAt: eligible ? new Date(Date.now() + 45 * 60_000).toISOString() : null,
      canResend: eligible,
      resendAvailableAt: null,
      instructions:
        'Share the SMS Delivery PIN directly with the courier upon inspecting the sealed VIDEYA parcel.',
    };
  }

  const res = await apiClient.get<CustomerDeliveryOtpStatusDto>(
    `/customer/orders/${encodeURIComponent(orderId)}/delivery-otp/status`,
    { credentials: 'include' }
  );
  return res.data;
}

export async function resendCustomerDeliveryOtp(
  orderId: string,
  options: DeliveryOtpServiceOptions = {}
): Promise<ResendDeliveryOtpResponse> {
  if (options.isDevPreview && (import.meta.env.DEV || __VIDEYA_PREVIEW_DEMO__)) {
    return {
      challengeId: `otp-dev-${Date.now()}`,
      orderId,
      orderNumber: orderId,
      expiresAt: new Date(Date.now() + 60 * 60_000).toISOString(),
      sent: true,
    };
  }

  // Send explicit {} JSON body to satisfy backend CSRF Content-Type enforcement
  const res = await apiClient.post<ResendDeliveryOtpResponse>(
    `/customer/orders/${encodeURIComponent(orderId)}/delivery-otp/resend`,
    {},
    { credentials: 'include' }
  );
  return res.data;
}
