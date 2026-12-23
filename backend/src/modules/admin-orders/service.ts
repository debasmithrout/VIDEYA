import crypto from 'node:crypto';
import {
  BadGatewayError,
  ConflictError,
  NotFoundError,
  ServiceUnavailableError,
  UnauthorizedError,
  ValidationError,
} from '../../utils/errors.js';
import { recordAdminMutationLog } from '../../utils/adminAudit.js';
import { toIstIsoTimestamp } from '../../utils/ist.js';
import type { AdminAuditLogRepositoryPort } from '../auth/ports.js';
import type { AdminStaffRecord } from '../auth/types.js';
import type { OrderRepositoryPort } from '../orders/ports.js';
import { assertValidOrderTransition } from '../orders/stateMachine.js';
import type { InternalOrderStatus, OrderRecord, OrderTrackingStageKey } from '../orders/types.js';
import type { PaymentProviderPort, PaymentRepositoryPort } from '../payments/ports.js';
import type { ShippingProviderPort } from '../shipping/ports.js';
import type { CreditNoteLifecyclePort } from '../credit-notes/service.js';
import type { LoyaltyLifecyclePort } from '../loyalty/service.js';
import type { TransactionalEmailService } from '../notifications/transactionalEmailService.js';
import type { AdminOrdersRepositoryPort } from './ports.js';
import type {
  AdminOrderDetailDto,
  AdminOrderFilter,
  AdminOrderRefundRecord,
  AdminOrderSummaryDto,
  AdminShipmentDeliveryStatus,
  AdminShipmentRecord,
} from './types.js';

function mapStatusToStageKey(status: InternalOrderStatus): OrderTrackingStageKey {
  switch (status) {
    case 'payment_pending':
      return 'order_placed';
    case 'confirmed':
      return 'payment_confirmed';
    case 'processing':
      return 'processing';
    case 'packed':
      return 'packed';
    case 'shipped':
      return 'shipped';
    case 'out_for_delivery':
      return 'out_for_delivery';
    case 'delivered':
    case 'cancelled':
    case 'failed':
    case 'returned':
    case 'refunded':
      return 'delivered';
  }
}

export function toAdminOrderSummary(order: OrderRecord): AdminOrderSummaryDto {
  return {
    id: order.id,
    orderNumber: order.orderNumber,
    customerId: order.customerId,
    customerName: order.shippingAddress.fullName,
    customerPhone: order.shippingAddress.mobileNumber,
    destinationCity: order.shippingAddress.city,
    destinationState: order.shippingAddress.state,
    orderStatus: order.orderStatus,
    paymentStatus: order.paymentStatus,
    paymentMethod: order.paymentMethod,
    paymentProvider: order.paymentMethod === 'cod' ? 'COD' : 'Cashfree',
    refundEligible:
      order.paymentMethod === 'cashfree_online' &&
      (order.paymentStatus === 'paid' || order.paymentStatus === 'refund_required'),
    totalAmountInr: order.billing.finalPayableInr,
    discountAppliedInr: Math.round(
      (order.billing.productDiscountPaise + order.billing.couponDiscountPaise) / 100
    ),
    itemCount: order.items.reduce((sum, item) => sum + item.quantity, 0),
    trackingNumber: order.trackingNumber,
    courierName: order.courierName,
    deliveryOtpStatus: order.deliveryOtpStatus,
    createdAt: order.createdAt,
    updatedAt: order.updatedAt,
  };
}

export class AdminOrdersService {
  constructor(
    private readonly adminOrdersRepo: AdminOrdersRepositoryPort,
    private readonly orderRepo: OrderRepositoryPort,
    private readonly shippingProvider: ShippingProviderPort,
    private readonly paymentProvider: PaymentProviderPort,
    private readonly paymentRepo: PaymentRepositoryPort,
    private readonly auditRepo: AdminAuditLogRepositoryPort,
    private readonly transactionalEmail?: TransactionalEmailService,
    private readonly loyalty?: LoyaltyLifecyclePort,
    private readonly creditNotes?: CreditNoteLifecyclePort
  ) {}

  async listOrders(filter: AdminOrderFilter): Promise<{
    items: AdminOrderSummaryDto[];
    total: number;
  }> {
    const result = await this.adminOrdersRepo.listOrders(filter);
    return {
      items: result.items.map(toAdminOrderSummary),
      total: result.total,
    };
  }

  async getOrderDetail(idOrNumber: string): Promise<AdminOrderDetailDto> {
    const order = await this.adminOrdersRepo.findOrderById(idOrNumber);
    if (!order) {
      throw new NotFoundError(`Order "${idOrNumber}" was not found.`);
    }
    const [shipment, refund] = await Promise.all([
      this.adminOrdersRepo.findShipmentByOrderId(order.id),
      this.adminOrdersRepo.findRefundByOrderId(order.id),
    ]);

    return {
      ...toAdminOrderSummary(order),
      shippingAddress: order.shippingAddress,
      billing: order.billing,
      items: order.items,
      timeline: order.timeline,
      reservationStatus: order.reservationStatus,
      shipment,
      refund,
    };
  }

  async transitionOrderStatus(
    actor: { staff: AdminStaffRecord; requestId?: string },
    orderId: string,
    input: {
      nextStatus: InternalOrderStatus;
      note?: string;
    }
  ): Promise<OrderRecord> {
    const order = await this.adminOrdersRepo.findOrderById(orderId);
    if (!order) {
      throw new NotFoundError(`Order "${orderId}" was not found.`);
    }

    if (input.nextStatus === 'delivered') {
      throw new ConflictError(
        'Orders cannot be manually forced to delivered without verified courier delivery scan webhook or verified delivery OTP confirmation.',
        'DELIVERY_VERIFICATION_REQUIRED'
      );
    }

    if (input.nextStatus === 'cancelled') {
      return (await this.cancelOrder(actor, orderId, { reason: input.note ?? 'Cancelled by admin' })).order;
    }

    if (input.nextStatus === 'shipped') {
      const shipment = await this.adminOrdersRepo.findShipmentByOrderId(order.id);
      if (!shipment || !shipment.awbCode) {
        throw new ConflictError(
          'Cannot mark order as shipped before creating a manifest/shipment with valid AWB.',
          'SHIPMENT_REQUIRED'
        );
      }
    }

    assertValidOrderTransition(order.orderStatus, input.nextStatus);

    const updated = await this.orderRepo.updateOrderStateAndReservation({
      orderId: order.id,
      nextOrderStatus: input.nextStatus,
      nextPaymentStatus: order.paymentStatus,
      trackingEvent: {
        key: mapStatusToStageKey(input.nextStatus),
        label: `Status updated to ${input.nextStatus}`,
        status: 'completed',
        timestamp: toIstIsoTimestamp(),
        description: input.note?.trim() || `Updated by ${actor.staff.name} (${actor.staff.role})`,
      },
    });

    await recordAdminMutationLog({
      auditRepo: this.auditRepo,
      staff: actor.staff,
      action: 'order.status_updated',
      resourceType: 'order',
      resourceLabel: order.orderNumber,
      requestId: actor.requestId,
      beforeValue: { orderStatus: order.orderStatus },
      afterValue: { orderStatus: updated.orderStatus, note: input.note },
    });

    if (updated.orderStatus === 'packed' || updated.orderStatus === 'shipped') {
      await this.transactionalEmail
        ?.notifyOrderShipmentMilestone({
          order: updated,
          milestone: updated.orderStatus,
        })
        .catch(() => undefined);
    }

    return updated;
  }

  async addInternalNote(
    actor: { staff: AdminStaffRecord; requestId?: string },
    orderId: string,
    note: string
  ): Promise<OrderRecord> {
    const trimmed = note.trim();
    if (trimmed.length < 2) {
      throw new ValidationError('Internal order note cannot be empty.');
    }
    const order = await this.adminOrdersRepo.findOrderById(orderId);
    if (!order) {
      throw new NotFoundError(`Order "${orderId}" was not found.`);
    }

    const updated = await this.orderRepo.updateOrderStateAndReservation({
      orderId: order.id,
      nextOrderStatus: order.orderStatus,
      nextPaymentStatus: order.paymentStatus,
      trackingEvent: {
        key: mapStatusToStageKey(order.orderStatus),
        label: 'Admin Staff Note',
        status: 'completed',
        timestamp: toIstIsoTimestamp(),
        description: `[${actor.staff.name}] ${trimmed}`,
      },
    });

    await recordAdminMutationLog({
      auditRepo: this.auditRepo,
      staff: actor.staff,
      action: 'order.note_added',
      resourceType: 'order',
      resourceLabel: order.orderNumber,
      requestId: actor.requestId,
      afterValue: { note: trimmed },
    });

    return updated;
  }

  async cancelOrder(
    actor: { staff: AdminStaffRecord; requestId?: string },
    orderId: string,
    input: { reason: string }
  ): Promise<{ order: OrderRecord; stockReleasedNow: boolean }> {
    const reason = input.reason.trim();
    if (reason.length < 3) {
      throw new ValidationError('Cancellation reason must be at least 3 characters.');
    }

    const order = await this.adminOrdersRepo.findOrderById(orderId);
    if (!order) {
      throw new NotFoundError(`Order "${orderId}" was not found.`);
    }

    if (
      order.orderStatus === 'shipped' ||
      order.orderStatus === 'out_for_delivery' ||
      order.orderStatus === 'delivered' ||
      order.orderStatus === 'returned'
    ) {
      throw new ConflictError(
        `Order ${order.orderNumber} is already ${order.orderStatus} and cannot be cancelled pre-dispatch.`,
        'ORDER_ALREADY_DISPATCHED'
      );
    }

    if (order.orderStatus === 'cancelled' || order.orderStatus === 'refunded') {
      throw new ConflictError(
        `Order ${order.orderNumber} is already ${order.orderStatus}.`,
        'ORDER_ALREADY_CANCELLED'
      );
    }

    assertValidOrderTransition(order.orderStatus, 'cancelled');

    const shouldReleaseStock = order.reservationStatus !== 'released';
    const nextPaymentStatus = order.paymentStatus === 'paid' ? 'refund_required' : order.paymentStatus;

    let updated: OrderRecord;
    if (order.paymentMethod === 'cod' && order.paymentStatus === 'pending') {
      const codReleased = await this.orderRepo.releaseCodOrderReservationsAtomic({
        orderId: order.id,
        releaseReason: 'cancelled',
        nextOrderStatus: 'cancelled',
        trackingEvent: {
          key: 'order_placed',
          label: 'COD Order Cancelled by Admin',
          status: 'completed',
          timestamp: toIstIsoTimestamp(),
          description: `Cancelled by ${actor.staff.name}: ${reason}`,
        },
      });
      updated = codReleased.order;
    } else {
      updated = await this.orderRepo.updateOrderStateAndReservation({
        orderId: order.id,
        nextOrderStatus: 'cancelled',
        nextPaymentStatus,
        nextReservationStatus: 'released',
        releaseReservedStock: shouldReleaseStock,
        trackingEvent: {
          key: 'order_placed',
          label: 'Order Cancelled by Admin',
          status: 'completed',
          timestamp: toIstIsoTimestamp(),
          description: `Cancelled by ${actor.staff.name}: ${reason}`,
        },
      });
    }

    await recordAdminMutationLog({
      auditRepo: this.auditRepo,
      staff: actor.staff,
      action: 'order.cancelled',
      resourceType: 'order',
      resourceLabel: order.orderNumber,
      requestId: actor.requestId,
      beforeValue: {
        orderStatus: order.orderStatus,
        paymentStatus: order.paymentStatus,
        reservationStatus: order.reservationStatus,
      },
      afterValue: {
        orderStatus: updated.orderStatus,
        paymentStatus: updated.paymentStatus,
        reservationStatus: updated.reservationStatus,
        stockReleasedNow: shouldReleaseStock,
        reason,
      },
    });

    await this.transactionalEmail
      ?.notifyOrderCancelled({
        order: updated,
        cancelledBy: `Admin (${actor.staff.name})`,
        reason,
      })
      .catch(() => undefined);

    return { order: updated, stockReleasedNow: shouldReleaseStock };
  }

  async refundOrder(
    actor: { staff: AdminStaffRecord; requestId?: string },
    orderId: string,
    input: { reason: string; amountPaise?: number; cfPaymentId?: string; outboxDedupKey?: string }
  ): Promise<{ order: OrderRecord; refund: AdminOrderRefundRecord }> {
    const reason = input.reason.trim();
    if (reason.length < 3) {
      throw new ValidationError('Refund reason must be at least 3 characters.');
    }

    const order = await this.adminOrdersRepo.findOrderById(orderId);
    if (!order) {
      throw new NotFoundError(`Order "${orderId}" was not found.`);
    }

    const existingRefund =
      input.cfPaymentId && this.adminOrdersRepo.findRefundByCfPaymentId
        ? await this.adminOrdersRepo.findRefundByCfPaymentId(input.cfPaymentId)
        : await this.adminOrdersRepo.findRefundByOrderId(order.id);
    if (existingRefund && existingRefund.status === 'completed') {
      throw new ConflictError(
        `Order ${order.orderNumber} has already been refunded (${existingRefund.refundId}).`,
        'ALREADY_REFUNDED'
      );
    }
    if (existingRefund && existingRefund.status === 'pending') {
      throw new ConflictError(
        `A refund (${existingRefund.refundId}) is already pending provider confirmation for order ${order.orderNumber}.`,
        'REFUND_ALREADY_IN_PROGRESS'
      );
    }
    if (order.paymentStatus === 'refunded') {
      throw new ConflictError(`Order ${order.orderNumber} is already refunded.`, 'ALREADY_REFUNDED');
    }
    if (order.paymentStatus !== 'paid' && order.paymentStatus !== 'refund_required') {
      throw new ConflictError(
        `Order ${order.orderNumber} is not eligible for refund in payment status "${order.paymentStatus}".`,
        'REFUND_NOT_ELIGIBLE'
      );
    }
    if (order.paymentMethod !== 'cashfree_online') {
      throw new ConflictError(
        'Cashfree gateway refund applies only to cashfree_online paid orders.',
        'REFUND_METHOD_UNSUPPORTED'
      );
    }

    const existingRefunds = this.adminOrdersRepo.listRefundsByOrderId
      ? await this.adminOrdersRepo.listRefundsByOrderId(order.id)
      : existingRefund
        ? [existingRefund]
        : [];
    const priorRefundedPaise = existingRefunds
      .filter((r) => r.status === 'completed' || r.status === 'pending')
      .reduce((sum, r) => sum + r.amountPaise, 0);
    const remainingRefundablePaise = Math.max(0, order.billing.finalPayablePaise - priorRefundedPaise);

    const refundAmountPaise = input.amountPaise ?? order.billing.finalPayablePaise;
    if (
      !Number.isInteger(refundAmountPaise) ||
      refundAmountPaise <= 0 ||
      refundAmountPaise > remainingRefundablePaise
    ) {
      throw new ValidationError(
        `Refund amount must be a positive integer paise value not exceeding ${remainingRefundablePaise}.`,
        { maxRefundablePaise: remainingRefundablePaise, requestedPaise: refundAmountPaise }
      );
    }

    if (!this.paymentProvider.isConfigured() || !this.paymentProvider.initiateRefund) {
      throw new ServiceUnavailableError(
        'Cashfree payment gateway credentials are not configured yet.',
        'PAYMENT_SERVICE_UNCONFIGURED'
      );
    }

    const refundId = `RFND-${order.orderNumber}-${Date.now().toString().slice(-6)}-${crypto.randomBytes(2).toString('hex')}`;
    const gatewayResult = await this.paymentProvider.initiateRefund({
      gatewayOrderRef: order.gatewayOrderRef,
      refundId,
      refundAmountPaise,
      refundNote: reason,
    });

    if (gatewayResult.refundStatus === 'CANCELLED') {
      await this.adminOrdersRepo.createRefundRecord({
        orderId: order.id,
        orderNumber: order.orderNumber,
        gatewayOrderRef: order.gatewayOrderRef,
        refundId: gatewayResult.refundId,
        cfRefundId: gatewayResult.cfRefundId,
        cfPaymentId: input.cfPaymentId ?? null,
        outboxDedupKey: input.outboxDedupKey ?? null,
        amountPaise: gatewayResult.refundAmountPaise,
        status: 'failed',
        reason,
        initiatedByAdminId: actor.staff.id,
      });
      throw new BadGatewayError(
        `Payment gateway cancelled/rejected refund ${gatewayResult.refundId}.`,
        'REFUND_REJECTED'
      );
    }

    const isConfirmed = gatewayResult.refundStatus === 'SUCCESS';
    const refundRecord = await this.adminOrdersRepo.createRefundRecord({
      orderId: order.id,
      orderNumber: order.orderNumber,
      gatewayOrderRef: order.gatewayOrderRef,
      refundId: gatewayResult.refundId,
      cfRefundId: gatewayResult.cfRefundId,
      cfPaymentId: input.cfPaymentId ?? null,
      outboxDedupKey: input.outboxDedupKey ?? null,
      amountPaise: gatewayResult.refundAmountPaise,
      status: isConfirmed ? 'completed' : 'pending',
      reason,
      initiatedByAdminId: actor.staff.id,
    });

    const isFullyRefundedOrder =
      !input.cfPaymentId || priorRefundedPaise + refundRecord.amountPaise >= order.billing.finalPayablePaise;

    let updatedOrder = order;
    if (isConfirmed && isFullyRefundedOrder) {
      const tx = await this.paymentRepo.findLatestByOrderId(order.id);
      if (tx) {
        await this.paymentRepo.updateTransaction(tx.id, { status: 'refunded' });
      }

      assertValidOrderTransition(order.orderStatus, 'refunded');
      updatedOrder = await this.orderRepo.updateOrderStateAndReservation({
        orderId: order.id,
        nextOrderStatus: 'refunded',
        nextPaymentStatus: 'refunded',
        nextReservationStatus: 'released',
        releaseReservedStock: order.reservationStatus !== 'released',
        trackingEvent: {
          key: 'order_placed',
          label: 'Refund Confirmed',
          status: 'completed',
          timestamp: toIstIsoTimestamp(),
          description: `Refund ${refundRecord.refundId} confirmed by gateway (actor: ${actor.staff.name})`,
        },
      });
    } else if (isConfirmed) {
      updatedOrder = await this.orderRepo.updateOrderStateAndReservation({
        orderId: order.id,
        nextOrderStatus: order.orderStatus,
        nextPaymentStatus: order.paymentStatus,
        trackingEvent: {
          key: 'order_placed',
          label: 'Partial Capture Refund Confirmed',
          status: 'completed',
          timestamp: toIstIsoTimestamp(),
          description: `Capture refund ${refundRecord.refundId} (${input.cfPaymentId}) confirmed by gateway (actor: ${actor.staff.name})`,
        },
      });
    } else {
      updatedOrder = await this.orderRepo.updateOrderStateAndReservation({
        orderId: order.id,
        nextOrderStatus: order.orderStatus,
        nextPaymentStatus: 'refund_required',
        trackingEvent: {
          key: 'order_placed',
          label: 'Refund Initiated (Pending Provider Confirmation)',
          status: 'completed',
          timestamp: toIstIsoTimestamp(),
          description: `Refund ${refundRecord.refundId} awaiting gateway settlement confirmation`,
        },
      });
    }

    await recordAdminMutationLog({
      auditRepo: this.auditRepo,
      staff: actor.staff,
      action: isConfirmed ? 'order.refunded' : 'order.refund_initiated',
      resourceType: 'order_refund',
      resourceLabel: order.orderNumber,
      requestId: actor.requestId,
      afterValue: {
        refundId: refundRecord.refundId,
        refundStatus: refundRecord.status,
        amountPaise: refundRecord.amountPaise,
        reason,
      },
    });

    if (isConfirmed) {
      await this.creditNotes
        ?.issueForRefund({
          order: updatedOrder,
          refundId: refundRecord.refundId,
          refundAmountPaise: refundRecord.amountPaise,
        })
        .catch(() => undefined);
      if (isFullyRefundedOrder) {
        await this.loyalty
          ?.excludeRefundedOrder(order.id, 'full_order_refund')
          .catch(() => undefined);
      }
    }

    await this.transactionalEmail
      ?.notifyRefundStatus({
        stage: isConfirmed ? 'completed' : 'initiated',
        order: updatedOrder,
        refundId: refundRecord.refundId,
        cfRefundId: refundRecord.cfRefundId,
        amountPaise: refundRecord.amountPaise,
        settledAtIst: isConfirmed ? toIstIsoTimestamp() : undefined,
      })
      .catch(() => undefined);

    return { order: updatedOrder, refund: refundRecord };
  }

  // ---- Fulfilment & Shipments (Module H) ----

  async listShipments(filter: {
    orderId?: string;
    deliveryStatus?: AdminShipmentDeliveryStatus;
    page: number;
    limit: number;
  }): Promise<{ items: AdminShipmentRecord[]; total: number }> {
    return this.adminOrdersRepo.listShipments(filter);
  }

  async getShipmentForOrder(orderId: string): Promise<AdminShipmentRecord | null> {
    const order = await this.adminOrdersRepo.findOrderById(orderId);
    if (!order) {
      throw new NotFoundError(`Order "${orderId}" was not found.`);
    }
    return this.adminOrdersRepo.findShipmentByOrderId(order.id);
  }

  async createOrGetShipment(
    actor: { staff: AdminStaffRecord; requestId?: string },
    input: {
      orderId: string;
      preferredCourier?: string;
      dispatchNow?: boolean;
      idempotencyKey?: string;
    }
  ): Promise<{ shipment: AdminShipmentRecord; order: OrderRecord; created: boolean }> {
    const order = await this.adminOrdersRepo.findOrderById(input.orderId);
    if (!order) {
      throw new NotFoundError(`Order "${input.orderId}" was not found.`);
    }

    const existing = await this.adminOrdersRepo.findShipmentByOrderId(order.id);
    if (existing && existing.dispatchStatus !== 'cancelled') {
      return { shipment: existing, order, created: false };
    }

    if (order.orderStatus !== 'confirmed' && order.orderStatus !== 'processing' && order.orderStatus !== 'packed') {
      throw new ConflictError(
        `Order ${order.orderNumber} in status "${order.orderStatus}" is not eligible for shipment creation.`,
        'FULFILMENT_NOT_ELIGIBLE'
      );
    }

    if (order.paymentMethod === 'cashfree_online' && order.paymentStatus !== 'paid') {
      throw new ConflictError(
        `Prepaid order ${order.orderNumber} cannot be manifested before verified payment capture.`,
        'PAYMENT_NOT_CAPTURED'
      );
    }

    if (!this.shippingProvider.isConfigured() || !this.shippingProvider.createShipment) {
      throw new ServiceUnavailableError(
        'Shipping & Shiprocket integration (integrations/shiprocket) is not configured yet.',
        'SHIPPING_CONFIGURATION_UNAVAILABLE'
      );
    }

    const shipmentRes = await this.shippingProvider.createShipment({
      orderId: order.id,
      orderNumber: order.orderNumber,
      customerName: order.shippingAddress.fullName,
      customerPhone: order.shippingAddress.mobileNumber,
      shippingAddressLine: `${order.shippingAddress.houseFlatNumber}, ${order.shippingAddress.streetArea}`,
      destinationCity: order.shippingAddress.city,
      destinationState: order.shippingAddress.state,
      destinationPinCode: order.shippingAddress.pinCode,
      paymentMethod: order.paymentMethod,
      collectibleAmountPaise: order.paymentMethod === 'cod' ? order.billing.finalPayablePaise : 0,
      items: order.items.map((item) => ({
        sku: item.sku,
        name: item.title,
        quantity: item.quantity,
        unitSellingPaise: item.unitSellingPaise,
      })),
      preferredCourier: input.preferredCourier,
      idempotencyKey: input.idempotencyKey ?? `manifest:${order.id}`,
    });

    const dispatchNow = input.dispatchNow ?? true;
    const shipment = await this.adminOrdersRepo.createShipmentRecord({
      orderId: order.id,
      orderNumber: order.orderNumber,
      provider: 'shiprocket',
      providerShipmentId: shipmentRes.providerShipmentId,
      courierName: shipmentRes.courierName,
      awbCode: shipmentRes.awbCode,
      trackingNumber: shipmentRes.trackingNumber,
      trackingUrl: shipmentRes.trackingUrl,
      dispatchStatus: dispatchNow ? 'dispatched' : 'manifested',
      deliveryStatus: dispatchNow ? 'in_transit' : 'not_shipped',
    });

    let updatedOrder = await this.adminOrdersRepo.updateOrderTrackingAndDelivery({
      orderId: order.id,
      trackingNumber: shipment.trackingNumber,
      courierName: shipment.courierName,
    });

    const targetStatus: InternalOrderStatus = dispatchNow ? 'shipped' : 'packed';
    if (updatedOrder.orderStatus === 'confirmed' && targetStatus === 'shipped') {
      updatedOrder = await this.orderRepo.updateOrderStateAndReservation({
        orderId: order.id,
        nextOrderStatus: 'processing',
        nextPaymentStatus: order.paymentStatus,
      });
    }
    if (updatedOrder.orderStatus !== targetStatus) {
      assertValidOrderTransition(updatedOrder.orderStatus, targetStatus);
      updatedOrder = await this.orderRepo.updateOrderStateAndReservation({
        orderId: order.id,
        nextOrderStatus: targetStatus,
        nextPaymentStatus: order.paymentStatus,
        trackingEvent: {
          key: targetStatus === 'shipped' ? 'shipped' : 'packed',
          label: targetStatus === 'shipped' ? 'Dispatched via Shiprocket' : 'Manifest Generated',
          status: 'completed',
          timestamp: toIstIsoTimestamp(),
          description: `Courier ${shipment.courierName}, AWB ${shipment.awbCode}`,
          locationOrHub: shipment.courierName,
        },
      });
    }

    await recordAdminMutationLog({
      auditRepo: this.auditRepo,
      staff: actor.staff,
      action: 'order.shipment_created',
      resourceType: 'shipment',
      resourceLabel: `${order.orderNumber}:${shipment.awbCode}`,
      requestId: actor.requestId,
      afterValue: {
        awbCode: shipment.awbCode,
        courierName: shipment.courierName,
        orderStatus: updatedOrder.orderStatus,
      },
    });

    await this.transactionalEmail
      ?.notifyOrderShipmentMilestone({
        order: updatedOrder,
        milestone: targetStatus === 'shipped' ? 'shipped' : 'packed',
        courierName: shipment.courierName,
        awbCode: shipment.awbCode,
        trackingUrl: shipment.trackingUrl,
      })
      .catch(() => undefined);

    return { shipment, order: updatedOrder, created: true };
  }

  async processShiprocketWebhook(params: {
    tokenHeader?: string;
    signatureHeader?: string;
    rawBody: string;
    payload: {
      awbCode: string;
      event: 'in_transit' | 'out_for_delivery' | 'delivered' | 'rto';
      location?: string;
      occurredAt?: string;
    };
  }): Promise<{
    processed: boolean;
    reason?: 'stale_or_duplicate' | 'delivery_otp_pending';
    shipment: AdminShipmentRecord;
    order: OrderRecord;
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
        'Invalid Shiprocket webhook signature.',
        null,
        'WEBHOOK_SIGNATURE_INVALID'
      );
    }

    const targetOrderStatus: InternalOrderStatus =
      params.payload.event === 'in_transit'
        ? 'shipped'
        : params.payload.event === 'out_for_delivery'
          ? 'out_for_delivery'
          : params.payload.event === 'delivered'
            ? 'delivered'
            : 'returned';

    const eventTimestamp = params.payload.occurredAt ?? toIstIsoTimestamp();
    const payloadHash = crypto.createHash('sha256').update(params.rawBody).digest('hex');
    const eventKey = `${params.payload.awbCode}:${params.payload.event}:${params.payload.occurredAt ?? payloadHash.slice(0, 16)}`;

    if (this.adminOrdersRepo.processShiprocketForwardWebhookAtomic) {
      const atomicRes = await this.adminOrdersRepo.processShiprocketForwardWebhookAtomic({
        awbCode: params.payload.awbCode,
        event: params.payload.event,
        location: params.payload.location,
        eventTimestamp,
        eventKey,
        payloadHash,
        trackingEvent: {
          key: mapStatusToStageKey(targetOrderStatus),
          label: `Courier Scan: ${params.payload.event}`,
          status: 'completed',
          timestamp: eventTimestamp,
          description: `Verified Shiprocket delivery update (${params.payload.event})`,
          locationOrHub: params.payload.location ?? null,
        },
      });
      if (atomicRes.processed) {
        await this.dispatchShiprocketWebhookEmailSafely(
          params.payload.event,
          atomicRes.order,
          atomicRes.shipment,
          eventTimestamp,
          params.payload.location
        );
      }
      return atomicRes;
    }

    const shipment = await this.adminOrdersRepo.findShipmentByAwb(params.payload.awbCode);
    if (!shipment) {
      throw new NotFoundError(`Shipment with AWB "${params.payload.awbCode}" was not found.`);
    }

    const order = await this.adminOrdersRepo.findOrderById(shipment.orderId);
    if (!order) {
      throw new NotFoundError(`Order "${shipment.orderId}" was not found.`);
    }

    const eventRank: Record<AdminShipmentDeliveryStatus, number> = {
      not_shipped: 0,
      in_transit: 1,
      out_for_delivery: 2,
      delivered: 3,
      rto: 3,
    };

    // Duplicate or out-of-order stale courier scans must not regress terminal delivery state
    if (
      eventRank[params.payload.event] <= eventRank[shipment.deliveryStatus] ||
      order.orderStatus === targetOrderStatus
    ) {
      return { processed: false, reason: 'stale_or_duplicate', shipment, order };
    }

    // Security Gate: block Shiprocket `delivered` override while Delivery OTP verification is pending.
    const otpPermittedForDelivery =
      order.deliveryOtpStatus === 'otp_verified' ||
      order.deliveryOtpStatus === 'delivery_completed' ||
      order.deliveryOtpStatus === 'unavailable';
    if (params.payload.event === 'delivered' && !otpPermittedForDelivery) {
      if (this.adminOrdersRepo.recordCourierWebhookEventIfNew) {
        await this.adminOrdersRepo.recordCourierWebhookEventIfNew({
          provider: 'shiprocket',
          eventKey,
          awbCode: params.payload.awbCode,
          eventType: params.payload.event,
          payloadHash,
        });
      }
      return { processed: false, reason: 'delivery_otp_pending', shipment, order };
    }

    const updatedShipment = await this.adminOrdersRepo.updateShipmentStatus({
      shipmentId: shipment.id,
      deliveryStatus: params.payload.event,
      verifiedDeliveryAt: params.payload.event === 'delivered' ? eventTimestamp : null,
    });

    assertValidOrderTransition(order.orderStatus, targetOrderStatus);
    let updatedOrder: OrderRecord;
    if (
      params.payload.event === 'rto' &&
      order.paymentMethod === 'cod' &&
      order.paymentStatus === 'pending'
    ) {
      const rtoRelease = await this.orderRepo.releaseCodOrderReservationsAtomic({
        orderId: order.id,
        releaseReason: 'rto',
        nextOrderStatus: 'returned',
        trackingEvent: {
          key: mapStatusToStageKey(targetOrderStatus),
          label: 'Courier Scan: rto',
          status: 'completed',
          timestamp: eventTimestamp,
          description: 'Verified Shiprocket RTO update for unpaid COD order; stock & coupon released.',
          locationOrHub: params.payload.location ?? shipment.courierName,
        },
      });
      updatedOrder = rtoRelease.order;
    } else {
      updatedOrder = await this.orderRepo.updateOrderStateAndReservation({
        orderId: order.id,
        nextOrderStatus: targetOrderStatus,
        nextPaymentStatus: order.paymentStatus,
        trackingEvent: {
          key: mapStatusToStageKey(targetOrderStatus),
          label: `Courier Scan: ${params.payload.event}`,
          status: 'completed',
          timestamp: eventTimestamp,
          description: `Verified Shiprocket delivery update (${params.payload.event})`,
          locationOrHub: params.payload.location ?? shipment.courierName,
        },
      });
    }

    if (params.payload.event === 'delivered') {
      updatedOrder = await this.adminOrdersRepo.updateOrderTrackingAndDelivery({
        orderId: order.id,
        trackingNumber: shipment.trackingNumber,
        courierName: shipment.courierName,
        deliveryOtpVerifiedAt: eventTimestamp,
        deliveryCompleted: true,
      });
    }

    // Record courier webhook dedupe AFTER state updates succeed so failed attempts stay retryable.
    if (this.adminOrdersRepo.recordCourierWebhookEventIfNew) {
      const dedupe = await this.adminOrdersRepo.recordCourierWebhookEventIfNew({
        provider: 'shiprocket',
        eventKey,
        awbCode: params.payload.awbCode,
        eventType: params.payload.event,
        payloadHash,
      });
      if (!dedupe.inserted) {
        return {
          processed: false,
          reason: 'stale_or_duplicate',
          shipment: updatedShipment,
          order: updatedOrder,
        };
      }
    }

    await this.dispatchShiprocketWebhookEmailSafely(
      params.payload.event,
      updatedOrder,
      updatedShipment,
      eventTimestamp,
      params.payload.location
    );

    return { processed: true, shipment: updatedShipment, order: updatedOrder };
  }

  private async dispatchShiprocketWebhookEmailSafely(
    event: 'in_transit' | 'out_for_delivery' | 'delivered' | 'rto',
    order: OrderRecord,
    shipment: AdminShipmentRecord,
    eventTimestamp: string,
    location?: string
  ): Promise<void> {
    if (event === 'delivered') {
      await this.loyalty?.recordDeliveredOrder(order.id).catch(() => undefined);
    }
    if (!this.transactionalEmail) return;
    if (event === 'in_transit') {
      await this.transactionalEmail
        .notifyOrderShipmentMilestone({
          order,
          milestone: 'shipped',
          courierName: shipment.courierName,
          awbCode: shipment.awbCode,
          trackingUrl: shipment.trackingUrl,
          location,
        })
        .catch(() => undefined);
    } else if (event === 'out_for_delivery') {
      await this.transactionalEmail
        .notifyOrderShipmentMilestone({
          order,
          milestone: 'out_for_delivery',
          courierName: shipment.courierName,
          awbCode: shipment.awbCode,
          location,
        })
        .catch(() => undefined);
    } else if (event === 'delivered') {
      await this.transactionalEmail
        .notifyOrderDelivered({
          order,
          verifiedAtIst: eventTimestamp,
        })
        .catch(() => undefined);
    } else if (event === 'rto') {
      await this.transactionalEmail
        .notifyAdminRtoAlert({
          order,
          awbCode: shipment.awbCode,
          location,
        })
        .catch(() => undefined);
      await this.transactionalEmail
        .notifyOrderCancelled({
          order,
          cancelledBy: 'courier (RTO)',
          reason: location
            ? `Shipment returned to origin (${location})`
            : 'Shipment returned to origin (RTO)',
        })
        .catch(() => undefined);
    }
  }
}
