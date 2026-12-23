import type { AppEnv } from '../../config/env.js';
import {
  ConflictError,
  NotFoundError,
  RateLimitError,
  ServiceUnavailableError,
  UnauthorizedError,
  ValidationError,
} from '../../utils/errors.js';
import { toIstIsoTimestamp } from '../../utils/ist.js';
import type { AdminOrdersRepositoryPort } from '../admin-orders/ports.js';
import { generateNumericOtp, hashWithSecret, safeEqualDigest } from '../auth/crypto.js';
import type { AdminAuditLogRepositoryPort, NotificationDispatcherPort } from '../auth/ports.js';
import type { AdminStaffRecord } from '../auth/types.js';
import type { OrderRepositoryPort } from '../orders/ports.js';
import { assertValidOrderTransition } from '../orders/stateMachine.js';
import type { ShippingProviderPort } from '../shipping/ports.js';
import type { LoyaltyLifecyclePort } from '../loyalty/service.js';
import type { TransactionalEmailService } from '../notifications/transactionalEmailService.js';
import type { DeliveryOtpRepositoryPort } from './ports.js';
import type { CustomerDeliveryOtpStatusDto } from './types.js';

const RESEND_COOLDOWN_MS = 60_000;
const DELIVERY_OTP_TTL_MINUTES = 60;
const DELIVERY_OTP_MAX_ATTEMPTS = 5;

export class DeliveryOtpService {
  constructor(
    private readonly env: AppEnv,
    private readonly otpRepo: DeliveryOtpRepositoryPort,
    private readonly orderRepo: OrderRepositoryPort,
    private readonly adminOrdersRepo: AdminOrdersRepositoryPort,
    private readonly notifications: NotificationDispatcherPort,
    private readonly shippingProvider: ShippingProviderPort,
    private readonly auditRepo: AdminAuditLogRepositoryPort,
    private readonly transactionalEmail?: TransactionalEmailService,
    private readonly loyalty?: LoyaltyLifecyclePort
  ) {}

  private requireOtpHashSecret(): string {
    if (!this.env.auth.secretsConfigured || !this.env.auth.otpHashSecret) {
      throw new ServiceUnavailableError(
        'OTP_HASH_SECRET is not configured for delivery OTP hashing.',
        'AUTH_SERVICE_UNCONFIGURED'
      );
    }
    return this.env.auth.otpHashSecret;
  }

  private assertOrderEligibleForDeliveryOtp(orderStatus: string): void {
    if (orderStatus !== 'shipped' && orderStatus !== 'out_for_delivery') {
      throw new ConflictError(
        `Delivery OTP can only be issued when order is shipped or out_for_delivery (current: "${orderStatus}").`,
        'ORDER_NOT_ELIGIBLE_FOR_DELIVERY_OTP'
      );
    }
  }

  async issueOrResendDeliveryOtp(params: {
    orderId: string;
    actorLabel: string;
    actorStaff?: AdminStaffRecord;
    requestId?: string;
    isResend?: boolean;
  }): Promise<{
    challengeId: string;
    orderId: string;
    orderNumber: string;
    expiresAt: string;
    sent: true;
  }> {
    const secret = this.requireOtpHashSecret();
    const order = await this.adminOrdersRepo.findOrderById(params.orderId);
    if (!order) {
      throw new NotFoundError(`Order "${params.orderId}" was not found.`);
    }

    if (order.orderStatus === 'delivered' || order.deliveryOtpStatus === 'delivery_completed') {
      throw new ConflictError(
        `Order ${order.orderNumber} is already delivered.`,
        'ORDER_ALREADY_DELIVERED'
      );
    }

    this.assertOrderEligibleForDeliveryOtp(order.orderStatus);

    if (!this.notifications.isConfigured() || !this.notifications.sendDeliveryOtp) {
      throw new ServiceUnavailableError(
        'Notification provider integration (integrations/notifications) is not configured yet.',
        'NOTIFICATIONS_NOT_CONFIGURED'
      );
    }

    const latest = await this.otpRepo.findLatestByOrderId(order.id);
    if (latest && latest.sentAt) {
      const elapsed = Date.now() - Date.parse(latest.sentAt);
      if (elapsed < RESEND_COOLDOWN_MS) {
        const retrySeconds = Math.ceil((RESEND_COOLDOWN_MS - elapsed) / 1000);
        throw new RateLimitError(
          `Please wait ${retrySeconds}s before requesting another Delivery OTP.`,
          { retryAfterSeconds: retrySeconds }
        );
      }
    }

    const rawOtp = generateNumericOtp();
    const codeHash = hashWithSecret(`${order.id}:${rawOtp}`, secret);
    const expiresAt = new Date(Date.now() + DELIVERY_OTP_TTL_MINUTES * 60_000).toISOString();

    const challenge = await this.otpRepo.createChallengeAndInvalidatePreviousAtomic({
      orderId: order.id,
      orderNumber: order.orderNumber,
      customerId: order.customerId,
      recipientMobile: order.shippingAddress.mobileNumber,
      codeHash,
      maxAttempts: DELIVERY_OTP_MAX_ATTEMPTS,
      expiresAt,
    });

    // Dispatch strictly via notification abstraction using immutable address snapshot contact
    await this.notifications.sendDeliveryOtp({
      orderId: order.id,
      orderNumber: order.orderNumber,
      customerName: order.shippingAddress.fullName,
      mobile: order.shippingAddress.mobileNumber,
      otpCode: rawOtp,
      expiresInMinutes: DELIVERY_OTP_TTL_MINUTES,
    });

    await this.otpRepo.markChallengeSent(challenge.id, new Date().toISOString());

    await this.auditRepo.appendLog({
      adminId: params.actorStaff?.id ?? 'SYSTEM_DELIVERY_OTP',
      adminName: params.actorStaff?.name ?? params.actorLabel,
      adminRole: params.actorStaff?.role ?? 'ORDER_STAFF',
      action: params.isResend ? 'delivery_otp.resent' : 'delivery_otp.issued',
      resourceType: 'delivery_otp',
      resourceLabel: order.orderNumber,
      metadataJson: {
        requestId: params.requestId,
        orderId: order.id,
        challengeId: challenge.id,
        expiresAt,
      },
    });

    if (!params.isResend) {
      await this.transactionalEmail
        ?.notifyOrderShipmentMilestone({
          order,
          milestone: 'out_for_delivery',
        })
        .catch(() => undefined);
    }

    return {
      challengeId: challenge.id,
      orderId: order.id,
      orderNumber: order.orderNumber,
      expiresAt,
      sent: true,
    };
  }

  async getCustomerDeliveryOtpStatus(
    customerId: string,
    orderIdOrNumber: string
  ): Promise<CustomerDeliveryOtpStatusDto> {
    const order = await this.orderRepo.findByIdForCustomer(orderIdOrNumber, customerId);
    if (!order) {
      throw new NotFoundError(`Order "${orderIdOrNumber}" was not found.`);
    }

    const latest = await this.otpRepo.findLatestByOrderId(order.id);
    const eligibleState =
      order.orderStatus === 'shipped' || order.orderStatus === 'out_for_delivery';

    let resendAvailableAt: string | null = null;
    let canResend = eligibleState && order.deliveryOtpStatus !== 'delivery_completed';

    if (latest?.sentAt) {
      const nextAllowedMs = Date.parse(latest.sentAt) + RESEND_COOLDOWN_MS;
      if (nextAllowedMs > Date.now()) {
        canResend = false;
        resendAvailableAt = toIstIsoTimestamp(nextAllowedMs);
      }
    }

    return {
      orderId: order.id,
      orderNumber: order.orderNumber,
      orderStatus: order.orderStatus,
      deliveryOtpStatus: order.deliveryOtpStatus,
      deliveryOtpVerifiedAt: order.deliveryOtpVerifiedAt,
      activeChallengeStatus: latest?.status ?? null,
      expiresAt: latest?.expiresAt ?? null,
      canResend,
      resendAvailableAt,
      instructions:
        'Share the SMS Delivery PIN directly with the courier upon inspecting the sealed VIDEYA parcel.',
    };
  }

  async resendCustomerDeliveryOtp(
    customerId: string,
    orderIdOrNumber: string,
    requestId?: string
  ): Promise<{
    challengeId: string;
    orderId: string;
    orderNumber: string;
    expiresAt: string;
    sent: true;
  }> {
    const order = await this.orderRepo.findByIdForCustomer(orderIdOrNumber, customerId);
    if (!order) {
      throw new NotFoundError(`Order "${orderIdOrNumber}" was not found.`);
    }

    return this.issueOrResendDeliveryOtp({
      orderId: order.id,
      actorLabel: `Customer:${customerId}`,
      requestId,
      isResend: true,
    });
  }

  /**
   * Authorized courier/provider Delivery OTP verification handler.
   * Rejects unverified callers cleanly via ShippingProviderPort.verifyWebhookSignature.
   */
  async verifyDeliveryOtpByCourier(params: {
    tokenHeader?: string;
    signatureHeader?: string;
    rawBody: string;
    payload: {
      orderId?: string;
      awbCode?: string;
      otpCode: string;
      courierActor?: string;
      location?: string;
    };
    requestId?: string;
  }): Promise<{
    verified: boolean;
    alreadyDelivered: boolean;
    orderId: string;
    orderStatus: string;
    verifiedAtIst: string;
  }> {
    if (
      !this.shippingProvider.verifyWebhookSignature ||
      !this.shippingProvider.verifyWebhookSignature({
        tokenHeader: params.tokenHeader,
        signatureHeader: params.signatureHeader,
        rawBody: params.rawBody,
      })
    ) {
      throw new UnauthorizedError(
        'Courier provider authentication signature is missing or invalid.',
        null,
        'WEBHOOK_SIGNATURE_INVALID'
      );
    }

    const secret = this.requireOtpHashSecret();
    const cleanedOtp = params.payload.otpCode.trim();
    if (!/^\d{6}$/.test(cleanedOtp)) {
      throw new ValidationError('Delivery OTP must be a valid 6-digit numeric code.');
    }

    let targetOrderId = params.payload.orderId;
    if (params.payload.awbCode) {
      const shipment = await this.adminOrdersRepo.findShipmentByAwb(params.payload.awbCode);
      if (!shipment) {
        throw new NotFoundError(`Shipment for AWB "${params.payload.awbCode}" was not found.`);
      }
      if (targetOrderId && targetOrderId !== shipment.orderId) {
        throw new ValidationError('Submitted awbCode does not match target orderId.');
      }
      targetOrderId = shipment.orderId;
    }

    if (!targetOrderId) {
      throw new ValidationError('Provide either orderId or awbCode to identify delivery.');
    }

    const order = await this.adminOrdersRepo.findOrderById(targetOrderId);
    if (!order) {
      throw new NotFoundError(`Order "${targetOrderId}" was not found.`);
    }

    if (order.orderStatus === 'delivered' && order.deliveryOtpStatus === 'delivery_completed') {
      return {
        verified: true,
        alreadyDelivered: true,
        orderId: order.id,
        orderStatus: order.orderStatus,
        verifiedAtIst: order.deliveryOtpVerifiedAt ?? toIstIsoTimestamp(),
      };
    }

    // Strict pre-condition check BEFORE inspecting/consuming OTP challenge:
    // cancelled/returned/packed/non-dispatched orders must NEVER consume an OTP challenge.
    this.assertOrderEligibleForDeliveryOtp(order.orderStatus);
    assertValidOrderTransition(order.orderStatus, 'delivered');

    let challenge = await this.otpRepo.findActiveByOrderId(order.id);
    if (!challenge) {
      const latest = await this.otpRepo.findLatestByOrderId(order.id);
      if (latest?.status === 'verification_failed') {
        throw new ConflictError(
          'Maximum Delivery OTP verification attempts exceeded. Issue a fresh OTP.',
          'OTP_ATTEMPTS_EXCEEDED'
        );
      }
      if (latest?.status === 'expired') {
        throw new ConflictError('Delivery OTP challenge has expired. Request a resend.', 'OTP_EXPIRED');
      }
      if (latest?.status === 'consumed') {
        throw new ConflictError('Delivery OTP was already consumed.', 'OTP_ALREADY_CONSUMED');
      }
      throw new ConflictError(
        'No active delivery OTP challenge exists for this order.',
        'DELIVERY_OTP_UNAVAILABLE'
      );
    }

    const courierActor = params.payload.courierActor?.trim() || 'Shiprocket Courier';
    const nowMs = Date.now();

    if (nowMs > Date.parse(challenge.expiresAt)) {
      await this.otpRepo.recordFailedAttemptAtomic({
        challengeId: challenge.id,
        nextStatus: 'expired',
        event: {
          orderId: order.id,
          challengeId: challenge.id,
          outcome: 'failed_expired',
          courierActor,
          occurredAtIst: toIstIsoTimestamp(nowMs),
        },
      });
      throw new ConflictError('Delivery OTP challenge has expired. Request a resend.', 'OTP_EXPIRED');
    }

    if (challenge.attempts >= challenge.maxAttempts) {
      await this.otpRepo.recordFailedAttemptAtomic({
        challengeId: challenge.id,
        nextStatus: 'verification_failed',
        event: {
          orderId: order.id,
          challengeId: challenge.id,
          outcome: 'failed_attempts_exceeded',
          courierActor,
          occurredAtIst: toIstIsoTimestamp(nowMs),
        },
      });
      throw new ConflictError(
        'Maximum Delivery OTP verification attempts exceeded. Issue a fresh OTP.',
        'OTP_ATTEMPTS_EXCEEDED'
      );
    }

    const submittedDigest = hashWithSecret(`${order.id}:${cleanedOtp}`, secret);
    if (!safeEqualDigest(submittedDigest, challenge.codeHash)) {
      const attemptOutcome = await this.otpRepo.recordFailedAttemptAtomic({
        challengeId: challenge.id,
        nextStatus:
          challenge.attempts + 1 >= challenge.maxAttempts ? 'verification_failed' : undefined,
        event: {
          orderId: order.id,
          challengeId: challenge.id,
          outcome: 'failed_wrong_code',
          courierActor,
          occurredAtIst: toIstIsoTimestamp(nowMs),
        },
      });

      await this.auditRepo.appendLog({
        adminId: 'SYSTEM_COURIER_VERIFY',
        adminName: courierActor,
        adminRole: 'ORDER_STAFF',
        action: 'delivery_otp.verification_failed',
        resourceType: 'delivery_otp',
        resourceLabel: order.orderNumber,
        metadataJson: {
          requestId: params.requestId,
          orderId: order.id,
          attempts: attemptOutcome.attempts,
          exhausted: attemptOutcome.exhausted,
        },
      });

      throw new UnauthorizedError('Invalid delivery OTP.', null, 'INVALID_DELIVERY_OTP');
    }

    const verifiedAtIso = new Date(nowMs).toISOString();
    const verifiedAtIst = toIstIsoTimestamp(nowMs);
    const deliveryTrackingEvent = {
      key: 'delivered' as const,
      label: 'Delivered (OTP Verified)',
      status: 'completed' as const,
      timestamp: verifiedAtIst,
      description: `Parcel handoff confirmed via 6-digit Delivery OTP (${courierActor})`,
      locationOrHub: params.payload.location ?? courierActor,
    };

    const consumeRes = await this.otpRepo.consumeChallengeAtomic({
      challengeId: challenge.id,
      consumedAt: verifiedAtIso,
      verifiedByActor: courierActor,
      event: {
        orderId: order.id,
        challengeId: challenge.id,
        outcome: 'verified',
        courierActor,
        occurredAtIst: verifiedAtIst,
      },
      trackingEvent: deliveryTrackingEvent,
    });

    if (!consumeRes.consumed) {
      throw new ConflictError('Delivery OTP was already consumed.', 'OTP_ALREADY_CONSUMED');
    }

    // Fallback ONLY for minimal test doubles that omit transactional `order` in consumeChallengeAtomic;
    // PostgreSQL `verify_delivery_otp_atomic` and InMemoryDeliveryOtpRepository complete all updates in 1 TX.
    if (!consumeRes.order) {
      await this.orderRepo.updateOrderStateAndReservation({
        orderId: order.id,
        nextOrderStatus: 'delivered',
        nextPaymentStatus: order.paymentMethod === 'cod' && order.paymentStatus === 'pending'
          ? 'paid'
          : order.paymentStatus,
        trackingEvent: deliveryTrackingEvent,
      });

      await this.adminOrdersRepo.updateOrderTrackingAndDelivery({
        orderId: order.id,
        trackingNumber: order.trackingNumber,
        courierName: order.courierName,
        deliveryOtpVerifiedAt: verifiedAtIst,
        deliveryCompleted: true,
      });
    }

    if (this.notifications.isConfigured() && this.notifications.sendDeliveryConfirmedNotice) {
      try {
        await this.notifications.sendDeliveryConfirmedNotice({
          orderId: order.id,
          orderNumber: order.orderNumber,
          customerName: order.shippingAddress.fullName,
          mobile: order.shippingAddress.mobileNumber,
          verifiedAtIst,
        });
      } catch {
        // Post-delivery notice failure must not revert or 500 an already committed delivery.
      }
    }

    await this.loyalty?.recordDeliveredOrder(order.id).catch(() => undefined);

    await this.transactionalEmail
      ?.notifyOrderDelivered({
        order: consumeRes.order ?? order,
        verifiedAtIst,
      })
      .catch(() => undefined);

    await this.auditRepo.appendLog({
      adminId: 'SYSTEM_COURIER_VERIFY',
      adminName: courierActor,
      adminRole: 'ORDER_STAFF',
      action: 'delivery_otp.verified',
      resourceType: 'delivery_otp',
      resourceLabel: order.orderNumber,
      metadataJson: {
        requestId: params.requestId,
        orderId: order.id,
        challengeId: challenge.id,
        verifiedAtIst,
      },
    });

    return {
      verified: true,
      alreadyDelivered: false,
      orderId: order.id,
      orderStatus: 'delivered',
      verifiedAtIst,
    };
  }
}
