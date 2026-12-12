import { createHash, randomBytes } from 'node:crypto';
import { z } from 'zod';
import {
  ConflictError,
  NotFoundError,
  ServiceUnavailableError,
  UnauthorizedError,
  UnprocessableEntityError,
} from '../../utils/errors.js';
import type { CustomerRecord } from '../auth/types.js';
import type { OrderRepositoryPort } from '../orders/ports.js';
import { mapInternalToCustomerOrderStatus, mapOrderPaymentStatusForCustomer } from '../orders/stateMachine.js';
import type { OrderRecord } from '../orders/types.js';
import type { PaymentProviderPort, PaymentRepositoryPort } from './ports.js';
import type { CashfreeVerifiedPaymentState } from './types.js';

export const CashfreeWebhookPayloadSchema = z.object({
  type: z.string().min(1),
  event_time: z.string().optional(),
  data: z.object({
    order: z.object({
      order_id: z.string().min(1),
      order_amount: z.number(),
      order_currency: z.string().min(1),
    }),
    payment: z
      .object({
        cf_payment_id: z.union([z.string(), z.number()]).optional(),
        payment_status: z.string().min(1),
        payment_amount: z.number().optional(),
        payment_currency: z.string().optional(),
        payment_message: z.string().optional(),
      })
      .optional(),
  }),
});

export type CashfreeWebhookPayload = z.infer<typeof CashfreeWebhookPayloadSchema>;

function generateInvoiceNumber(): string {
  const year = new Date().getUTCFullYear();
  return `INV-${year}-${randomBytes(4).toString('hex').toUpperCase()}`;
}

function mapWebhookTypeAndStatus(
  eventType: string,
  paymentStatus?: string
): CashfreeVerifiedPaymentState {
  const statusUpper = (paymentStatus ?? '').toUpperCase();
  const typeUpper = eventType.toUpperCase();

  if (statusUpper === 'SUCCESS' || statusUpper === 'PAID' || typeUpper === 'PAYMENT_SUCCESS_WEBHOOK') {
    return 'PAID';
  }
  if (statusUpper === 'FAILED' || typeUpper === 'PAYMENT_FAILED_WEBHOOK') {
    return 'FAILED';
  }
  if (statusUpper === 'USER_DROPPED' || typeUpper === 'PAYMENT_USER_DROPPED_WEBHOOK') {
    return 'USER_DROPPED';
  }
  return 'PENDING';
}

export class PaymentService {
  constructor(
    private readonly orderRepo: OrderRepositoryPort,
    private readonly paymentRepo: PaymentRepositoryPort,
    private readonly paymentProvider: PaymentProviderPort
  ) {}

  private assertConfigured(): void {
    if (!this.orderRepo.isConfigured() || !this.paymentRepo.isConfigured()) {
      throw new ServiceUnavailableError(
        'Order or payment persistence integration is not configured yet.',
        'DATABASE_SERVICE_UNCONFIGURED'
      );
    }
    if (!this.paymentProvider.isConfigured()) {
      throw new ServiceUnavailableError(
        'Cashfree payment gateway credentials are not configured yet.',
        'PAYMENT_SERVICE_UNCONFIGURED'
      );
    }
  }

  private assertAmountsAndCurrencyMatch(
    order: OrderRecord,
    providerAmountPaise: number,
    providerCurrency: string,
    gatewayOrderRef: string
  ): void {
    if (gatewayOrderRef !== order.gatewayOrderRef) {
      throw new UnprocessableEntityError(
        'Payment provider order reference mismatch.',
        'PAYMENT_VERIFICATION_MISMATCH'
      );
    }
    if (providerCurrency.toUpperCase() !== order.billing.currency) {
      throw new UnprocessableEntityError(
        'Payment currency does not match internal order currency.',
        'PAYMENT_VERIFICATION_MISMATCH'
      );
    }
    if (providerAmountPaise !== order.billing.finalPayablePaise) {
      throw new UnprocessableEntityError(
        'Payment amount does not match authoritative order payable total.',
        'PAYMENT_VERIFICATION_MISMATCH',
        {
          expectedPaise: order.billing.finalPayablePaise,
          receivedPaise: providerAmountPaise,
        }
      );
    }
  }

  /**
   * Single authoritative reconciliation path shared by both Cashfree webhook callbacks
   * and synchronous customer payment verification (`/checkout/payments/verify`).
   */
  private async reconcileVerifiedPayment(params: {
    order: OrderRecord;
    verifiedState: CashfreeVerifiedPaymentState;
    cfPaymentId: string | null;
    cfOrderId: string | null;
    amountPaise: number;
    failureReason?: string;
    fromWebhook: boolean;
  }): Promise<OrderRecord> {
    const { order, verifiedState } = params;
    const nowIso = new Date().toISOString();
    const invoiceNumber = order.invoiceNumber ?? generateInvoiceNumber();

    const trackingEvent =
      verifiedState === 'PAID'
        ? {
            key: 'payment_confirmed' as const,
            label: 'Payment Confirmed',
            status: 'completed' as const,
            timestamp: nowIso,
            description: params.fromWebhook
              ? 'Payment verified via signed Cashfree webhook.'
              : 'Payment verified via Cashfree server status API.',
            locationOrHub: 'Cashfree PG',
          }
        : verifiedState === 'FAILED' || verifiedState === 'USER_DROPPED'
          ? {
              key: 'order_placed' as const,
              label: 'Payment Failed',
              status: 'completed' as const,
              timestamp: nowIso,
              description: params.failureReason ?? 'Payment failed or dropped by customer.',
              locationOrHub: 'Cashfree PG',
            }
          : null;

    const result = await this.paymentRepo.reconcileCashfreePaymentAtomic({
      orderId: order.id,
      gatewayOrderRef: order.gatewayOrderRef,
      verifiedState,
      cfOrderId: params.cfOrderId,
      cfPaymentId: params.cfPaymentId,
      amountPaise: params.amountPaise,
      currency: 'INR',
      invoiceNumber,
      reconciledAtIso: nowIso,
      failureReason: params.failureReason ?? null,
      fromWebhook: params.fromWebhook,
      trackingEvent,
    });

    return result.order;
  }

  public async verifyPaymentForCustomer(
    customerId: string,
    orderIdOrNumber: string
  ): Promise<{
    orderId: string;
    orderNumber: string;
    orderStatus: string;
    paymentStatus: string;
    invoiceNumber: string | null;
    verified: boolean;
  }> {
    this.assertConfigured();

    const order = await this.orderRepo.findByIdForCustomer(orderIdOrNumber, customerId);
    if (!order) {
      throw new NotFoundError('Order was not found.');
    }

    if (order.paymentMethod !== 'cashfree_online') {
      throw new UnprocessableEntityError(
        'Online Cashfree verification is not applicable for Cash on Delivery orders.',
        'INVALID_PAYMENT_METHOD'
      );
    }

    const providerStatus = await this.paymentProvider.fetchOrderPaymentStatus(order.gatewayOrderRef);

    this.assertAmountsAndCurrencyMatch(
      order,
      providerStatus.orderAmountPaise,
      providerStatus.orderCurrency,
      providerStatus.gatewayOrderRef
    );

    const updatedOrder = await this.reconcileVerifiedPayment({
      order,
      verifiedState: providerStatus.paymentStatus,
      cfOrderId: providerStatus.cfOrderId,
      cfPaymentId: providerStatus.cfPaymentId,
      amountPaise: providerStatus.orderAmountPaise,
      failureReason: providerStatus.paymentMessage,
      fromWebhook: false,
    });

    return {
      orderId: updatedOrder.id,
      orderNumber: updatedOrder.orderNumber,
      orderStatus: mapInternalToCustomerOrderStatus(updatedOrder.orderStatus),
      paymentStatus: mapOrderPaymentStatusForCustomer(updatedOrder.paymentStatus),
      invoiceNumber: updatedOrder.invoiceNumber,
      verified: updatedOrder.paymentStatus === 'paid',
    };
  }

  public async retryPaymentForCustomer(
    customer: CustomerRecord,
    orderIdOrNumber: string
  ): Promise<{
    orderId: string;
    orderNumber: string;
    paymentSessionId: string;
    orderStatus: string;
  }> {
    this.assertConfigured();

    const order = await this.orderRepo.findByIdForCustomer(orderIdOrNumber, customer.id);
    if (!order) {
      throw new NotFoundError('Order was not found.');
    }

    if (order.paymentMethod !== 'cashfree_online') {
      throw new UnprocessableEntityError(
        'Payment retry is supported only for Cashfree online orders.',
        'INVALID_PAYMENT_METHOD'
      );
    }

    if (order.paymentStatus === 'paid' || order.orderStatus === 'confirmed') {
      throw new ConflictError('Order has already been paid.', 'ORDER_ALREADY_PAID');
    }

    if (order.orderStatus !== 'payment_pending' && order.orderStatus !== 'failed') {
      throw new ConflictError(
        `Cannot retry payment when order is in "${order.orderStatus}" status.`,
        'INVALID_ORDER_TRANSITION'
      );
    }

    // Re-use active pending session if order is still reserved & has an existing session
    const latestTx = await this.paymentRepo.findLatestByOrderId(order.id);
    if (
      order.orderStatus === 'payment_pending' &&
      order.reservationStatus === 'reserved' &&
      latestTx?.status === 'pending' &&
      latestTx.paymentSessionId
    ) {
      return {
        orderId: order.id,
        orderNumber: order.orderNumber,
        paymentSessionId: latestTx.paymentSessionId,
        orderStatus: mapInternalToCustomerOrderStatus(order.orderStatus),
      };
    }

    // Re-reserve stock atomically if retrying a previously failed order before calling Cashfree
    if (order.orderStatus === 'failed' || order.reservationStatus === 'released') {
      const reReserve = await this.orderRepo.reReserveOrderForRetry(order.id);
      if (!reReserve.reserved) {
        throw new ConflictError(
          'Insufficient stock available to retry payment for this order.',
          'INSUFFICIENT_STOCK'
        );
      }
    }

    let cfResult;
    try {
      cfResult = await this.paymentProvider.createGatewayOrder({
        gatewayOrderRef: order.gatewayOrderRef,
        amountPaise: order.billing.finalPayablePaise,
        currency: 'INR',
        customer: {
          id: customer.id,
          name: customer.fullName,
          email: customer.email,
          phone: customer.mobile,
        },
      });
    } catch (providerErr) {
      await this.orderRepo
        .updateOrderStateAndReservation({
          orderId: order.id,
          nextOrderStatus: 'failed',
          nextPaymentStatus: 'failed',
          nextReservationStatus: 'released',
          releaseReservedStock: true,
        })
        .catch(() => undefined);
      throw providerErr;
    }

    await this.paymentRepo.createTransaction({
      orderId: order.id,
      customerId: customer.id,
      gatewayOrderRef: order.gatewayOrderRef,
      provider: 'cashfree',
      cfOrderId: cfResult.cfOrderId,
      paymentSessionId: cfResult.paymentSessionId,
      paymentGatewayUrl: cfResult.paymentGatewayUrl,
      amountPaise: order.billing.finalPayablePaise,
      currency: 'INR',
      status: 'pending',
    });

    return {
      orderId: order.id,
      orderNumber: order.orderNumber,
      paymentSessionId: cfResult.paymentSessionId,
      orderStatus: mapInternalToCustomerOrderStatus(order.orderStatus),
    };
  }

  public async processCashfreeWebhook(params: {
    rawBody: string;
    parsedBody: unknown;
    signatureHeader?: string;
    timestampHeader?: string;
  }): Promise<{
    received: true;
    duplicate: boolean;
    processed: boolean;
    orderId?: string;
  }> {
    this.assertConfigured();

    const signatureValid = this.paymentProvider.verifyWebhookSignature({
      signatureHeader: params.signatureHeader,
      timestampHeader: params.timestampHeader,
      rawBody: params.rawBody,
    });

    if (!signatureValid) {
      throw new UnauthorizedError(
        'Cashfree webhook signature or timestamp verification failed.',
        null,
        'WEBHOOK_SIGNATURE_INVALID'
      );
    }

    const parsed = CashfreeWebhookPayloadSchema.safeParse(params.parsedBody);
    if (!parsed.success) {
      throw new UnprocessableEntityError(
        'Malformed Cashfree webhook payload.',
        'VALIDATION_ERROR',
        { issues: parsed.error.issues }
      );
    }

    const payload = parsed.data;
    const gatewayOrderRef = payload.data.order.order_id;
    const paymentStatusRaw = payload.data.payment?.payment_status ?? '';
    const cfPaymentId = payload.data.payment?.cf_payment_id
      ? String(payload.data.payment.cf_payment_id)
      : 'none';

    const eventKey = createHash('sha256')
      .update(`${payload.type}:${gatewayOrderRef}:${cfPaymentId}:${paymentStatusRaw}`, 'utf8')
      .digest('hex');
    const payloadHash = createHash('sha256').update(params.rawBody, 'utf8').digest('hex');

    const order = await this.orderRepo.findByGatewayOrderRef(gatewayOrderRef);
    if (!order) {
      throw new NotFoundError('Referenced gateway order was not found internally.');
    }

    const providerAmountRupees =
      payload.data.payment?.payment_amount ?? payload.data.order.order_amount;
    const providerAmountPaise = Math.round(providerAmountRupees * 100);
    const providerCurrency =
      payload.data.payment?.payment_currency ?? payload.data.order.order_currency;

    this.assertAmountsAndCurrencyMatch(
      order,
      providerAmountPaise,
      providerCurrency,
      gatewayOrderRef
    );

    const verifiedState = mapWebhookTypeAndStatus(payload.type, paymentStatusRaw);
    await this.reconcileVerifiedPayment({
      order,
      verifiedState,
      cfOrderId: null,
      cfPaymentId: cfPaymentId === 'none' ? null : cfPaymentId,
      amountPaise: providerAmountPaise,
      failureReason: payload.data.payment?.payment_message,
      fromWebhook: true,
    });

    // Record deduplication key ONLY AFTER authoritative atomic reconciliation succeeds so transient
    // DB/network failures never drop valid Cashfree webhook retries.
    const dedupe = await this.paymentRepo.recordWebhookEventIfNew({
      provider: 'cashfree',
      eventKey,
      eventType: payload.type,
      gatewayOrderRef,
      payloadHash,
    });

    if (!dedupe.inserted) {
      return {
        received: true,
        duplicate: true,
        processed: false,
      };
    }

    return {
      received: true,
      duplicate: false,
      processed: true,
      orderId: order.id,
    };
  }
}
