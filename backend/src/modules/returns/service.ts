import { randomUUID } from 'node:crypto';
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
import { assertSafeMediaUrl } from '../../utils/url.js';
import type { AdminCatalogRepositoryPort } from '../admin-catalog/ports.js';
import type { AdminInventoryRepositoryPort } from '../admin-inventory/ports.js';
import type { AdminAuditLogRepositoryPort } from '../auth/ports.js';
import type { AdminStaffRecord, CustomerRecord } from '../auth/types.js';
import type { GarmentSize } from '../catalog/types.js';
import type { OrderRepositoryPort } from '../orders/ports.js';
import type { OrderRecord } from '../orders/types.js';
import type { PaymentProviderPort, PaymentRepositoryPort } from '../payments/ports.js';
import type { ShippingProviderPort } from '../shipping/ports.js';
import type { CreditNoteLifecyclePort } from '../credit-notes/service.js';
import type { LoyaltyLifecyclePort } from '../loyalty/service.js';
import type { TransactionalEmailService } from '../notifications/transactionalEmailService.js';
import { ACTIVE_NON_TERMINAL_RETURN_STATUSES, assertValidReturnTransition } from './stateMachine.js';
import type { ReturnListFilter, ReturnPolicyPort, ReturnRepositoryPort } from './ports.js';
import type {
  AdminReturnSummaryDto,
  OrderReturnEligibilityDto,
  ReturnPolicyConfig,
  ReturnReason,
  ReturnRequestRecord,
  ReturnRequestType,
  ReturnedConditionGrade,
} from './types.js';

const DAY_MS = 24 * 60 * 60 * 1000;

function computeDeliveredTimestampMs(order: OrderRecord): number {
  if (order.deliveryOtpVerifiedAt) {
    const parsed = Date.parse(order.deliveryOtpVerifiedAt);
    if (Number.isFinite(parsed)) return parsed;
  }
  const deliveredStage = order.timeline.find(
    (s) => s.key === 'delivered' && s.status === 'completed' && s.timestamp
  );
  if (deliveredStage?.timestamp) {
    const parsed = Date.parse(deliveredStage.timestamp);
    if (Number.isFinite(parsed)) return parsed;
  }
  const updatedMs = Date.parse(order.updatedAt);
  return Number.isFinite(updatedMs) ? updatedMs : Date.now();
}

export class ReturnsService {
  constructor(
    private readonly returnRepo: ReturnRepositoryPort,
    private readonly policyPort: ReturnPolicyPort,
    private readonly orderRepo: OrderRepositoryPort,
    private readonly catalogRepo: AdminCatalogRepositoryPort,
    private readonly inventoryRepo: AdminInventoryRepositoryPort,
    private readonly shippingProvider: ShippingProviderPort,
    private readonly paymentProvider: PaymentProviderPort,
    private readonly paymentRepo: PaymentRepositoryPort,
    private readonly auditRepo: AdminAuditLogRepositoryPort,
    private readonly transactionalEmail?: TransactionalEmailService,
    private readonly loyalty?: LoyaltyLifecyclePort,
    private readonly creditNotes?: CreditNoteLifecyclePort
  ) {}

  private async requireConfiguredPolicy(): Promise<ReturnPolicyConfig> {
    if (!this.policyPort.isConfigured()) {
      throw new ServiceUnavailableError(
        'Store return & refund policy configuration is not configured yet.',
        'RETURN_POLICY_NOT_CONFIGURED'
      );
    }
    return this.policyPort.getPolicy();
  }

  private async calculatePreviouslyCommittedQtyMap(orderId: string): Promise<Map<string, number>> {
    const existingReturns = await this.returnRepo.listByOrderId(orderId);
    const map = new Map<string, number>();

    for (const ret of existingReturns) {
      if (ret.status === 'Closed') {
        const hadAcceptedReturn =
          ret.refund?.status === 'completed' ||
          ret.items.some((it) => it.restockablePassedQty + it.defectClaimPassedQty > 0);
        if (!hadAcceptedReturn) continue;
        for (const item of ret.items) {
          const accepted = item.restockablePassedQty + item.defectClaimPassedQty;
          if (accepted > 0) {
            map.set(item.orderItemId, (map.get(item.orderItemId) ?? 0) + accepted);
          }
        }
        continue;
      }

      if (!ACTIVE_NON_TERMINAL_RETURN_STATUSES.has(ret.status)) continue;
      for (const item of ret.items) {
        const consumed =
          ret.status === 'Inspection Failed'
            ? item.rejectedDamagedQty + item.restockablePassedQty + item.defectClaimPassedQty
            : ret.status === 'Requested'
              ? item.requestedQty
              : Math.max(item.approvedQty, item.restockablePassedQty + item.defectClaimPassedQty);
        map.set(item.orderItemId, (map.get(item.orderItemId) ?? 0) + consumed);
      }
    }
    return map;
  }

  private async computeOrderRefundCommitments(orderId: string): Promise<{
    completedRefundPaise: number;
    committedOrPendingRefundPaise: number;
    committedShippingPaise: number;
  }> {
    const existingReturns = await this.returnRepo.listByOrderId(orderId);
    let completedRefundPaise = 0;
    let committedOrPendingRefundPaise = 0;
    let committedShippingPaise = 0;

    for (const ret of existingReturns) {
      if (!ret.refund) continue;
      if (ret.refund.status === 'completed') {
        completedRefundPaise += ret.refund.totalRefundPaise;
        committedOrPendingRefundPaise += ret.refund.totalRefundPaise;
        committedShippingPaise += ret.refund.shippingRefundPaise;
      } else if (ret.refund.status === 'pending') {
        committedOrPendingRefundPaise += ret.refund.totalRefundPaise;
        committedShippingPaise += ret.refund.shippingRefundPaise;
      }
    }
    return {
      completedRefundPaise,
      committedOrPendingRefundPaise,
      committedShippingPaise,
    };
  }

  async checkOrderReturnEligibility(
    customerId: string,
    orderIdOrNumber: string
  ): Promise<OrderReturnEligibilityDto> {
    const order = await this.orderRepo.findByIdForCustomer(orderIdOrNumber, customerId);
    if (!order) {
      throw new NotFoundError(`Order "${orderIdOrNumber}" was not found for this customer.`);
    }

    const policy = await this.requireConfiguredPolicy();
    const committedQtyByItem = await this.calculatePreviouslyCommittedQtyMap(order.id);

    const deliveredMs = computeDeliveredTimestampMs(order);
    const expiryMs = deliveredMs + policy.returnWindowDays * DAY_MS;
    const expiryIst = toIstIsoTimestamp(expiryMs);
    const nowMs = Date.now();

    let orderEligible = true;
    let orderIneligibleReason: string | null = null;

    if (order.orderStatus !== 'delivered') {
      orderEligible = false;
      orderIneligibleReason = `Order must be in "delivered" status before initiating a return (current: "${order.orderStatus}").`;
    } else if (order.paymentStatus === 'refunded') {
      orderEligible = false;
      orderIneligibleReason = 'Order has already been fully refunded.';
    } else if (nowMs > expiryMs) {
      orderEligible = false;
      orderIneligibleReason = `Return window of ${policy.returnWindowDays} day(s) expired at ${expiryIst}.`;
    }

    const items = await Promise.all(
      order.items.map(async (item) => {
        const product = this.catalogRepo.isConfigured()
          ? await this.catalogRepo.findProductById(item.productId)
          : null;
        const category = product?.category ?? 'outerwear';
        const committed = committedQtyByItem.get(item.id) ?? 0;
        const remaining = Math.max(0, item.quantity - committed);

        let itemEligible = orderEligible;
        let itemReason = orderIneligibleReason;

        if (itemEligible && policy.nonReturnableCategories.includes(category)) {
          itemEligible = false;
          itemReason = `Category "${category}" is non-returnable under store return policy.`;
        } else if (itemEligible && remaining <= 0) {
          itemEligible = false;
          itemReason = 'No returnable units remain for this order item.';
        }

        return {
          orderItemId: item.id,
          productId: item.productId,
          variantId: item.variantId,
          sku: item.sku,
          title: item.title,
          size: item.size,
          colorName: item.colorName,
          category,
          purchasedQty: item.quantity,
          alreadyReturnedOrPendingQty: committed,
          remainingEligibleQty: remaining,
          eligible: itemEligible,
          ineligibleReason: itemReason,
        };
      })
    );

    const anyItemEligible = items.some((i) => i.eligible);

    return {
      orderId: order.id,
      orderNumber: order.orderNumber,
      orderStatus: order.orderStatus,
      eligible: orderEligible && anyItemEligible,
      ineligibleReason: orderIneligibleReason ?? (!anyItemEligible ? 'No eligible items remain on this order.' : null),
      returnWindowExpiresAtIst: order.orderStatus === 'delivered' ? expiryIst : null,
      items,
    };
  }

  async createReturnRequest(
    customer: CustomerRecord,
    params: {
      orderId: string;
      requestType: ReturnRequestType;
      reason: ReturnReason;
      customerNote: string;
      evidenceUrls?: string[];
      items: Array<{
        orderItemId: string;
        quantity: number;
        requestedExchangeSize?: GarmentSize;
      }>;
      idempotencyKey?: string;
      requestId?: string;
    }
  ): Promise<{ returnRequest: ReturnRequestRecord; replayed: boolean }> {
    if (!params.items || params.items.length === 0) {
      throw new ValidationError('At least one order item must be selected for return.');
    }

    for (const url of params.evidenceUrls ?? []) {
      assertSafeMediaUrl(url, 'evidenceUrls');
    }

    const order = await this.orderRepo.findByIdForCustomer(params.orderId, customer.id);
    if (!order) {
      throw new NotFoundError(`Order "${params.orderId}" was not found for this customer.`);
    }

    // Check idempotency BEFORE quantity/eligibility guards so replaying an already-accepted
    // return request returns the original record instead of RETURN_QUANTITY_EXCEEDED.
    const trimmedKey = params.idempotencyKey?.trim();
    if (trimmedKey) {
      const existingReturns = await this.returnRepo.listByOrderId(order.id);
      const existingMatch = existingReturns.find(
        (r) => r.customerId === customer.id && r.idempotencyKey === trimmedKey
      );
      if (existingMatch) {
        const canonicalRequested = [...params.items]
          .map((it) => `${it.orderItemId}:${it.quantity}:${it.requestedExchangeSize ?? ''}`)
          .sort()
          .join('|');
        const canonicalExisting = [...existingMatch.items]
          .map((it) => `${it.orderItemId}:${it.requestedQty}:${it.requestedExchangeSize ?? ''}`)
          .sort()
          .join('|');
        const normalizedRequestedNote = (params.customerNote ?? '').trim();
        const normalizedExistingNote = (existingMatch.customerNote ?? '').trim();
        if (
          existingMatch.requestType !== params.requestType ||
          existingMatch.reason !== params.reason ||
          normalizedExistingNote !== normalizedRequestedNote ||
          canonicalRequested !== canonicalExisting
        ) {
          throw new ConflictError(
            'Idempotency key was already used for a different return request payload.',
            'IDEMPOTENCY_KEY_REUSED_WITH_DIFFERENT_PAYLOAD'
          );
        }
        return { returnRequest: existingMatch, replayed: true };
      }
    }

    const policy = await this.requireConfiguredPolicy();

    if (params.requestType === 'exchange' && !policy.allowExchange) {
      throw new ValidationError('Size/variant exchanges are disabled by current return policy.');
    }

    if (
      policy.requireEvidenceForReasons.includes(params.reason) &&
      (!params.evidenceUrls || params.evidenceUrls.length === 0)
    ) {
      throw new ValidationError(
        `Photo/video evidence URLs are required for reason "${params.reason}".`,
        { reason: params.reason }
      );
    }

    if (order.orderStatus !== 'delivered') {
      throw new ConflictError(
        `Returns require delivered orders (current orderStatus: "${order.orderStatus}").`,
        'RETURN_ORDER_NOT_DELIVERED'
      );
    }

    if (order.paymentStatus === 'refunded') {
      throw new ConflictError('Order has already been refunded.', 'ORDER_ALREADY_REFUNDED');
    }

    const deliveredMs = computeDeliveredTimestampMs(order);
    const expiryMs = deliveredMs + policy.returnWindowDays * DAY_MS;
    if (Date.now() > expiryMs) {
      throw new ConflictError(
        `Return window of ${policy.returnWindowDays} day(s) expired at ${toIstIsoTimestamp(expiryMs)}.`,
        'RETURN_WINDOW_EXPIRED'
      );
    }

    const committedQtyByItem = await this.calculatePreviouslyCommittedQtyMap(order.id);
    const seenItemIds = new Set<string>();
    const preparedItems = [];

    for (const reqItem of params.items) {
      if (!Number.isInteger(reqItem.quantity) || reqItem.quantity <= 0) {
        throw new ValidationError('Returned item quantity must be a positive integer.');
      }
      if (seenItemIds.has(reqItem.orderItemId)) {
        throw new ValidationError(`Duplicate orderItemId "${reqItem.orderItemId}" in return payload.`);
      }
      seenItemIds.add(reqItem.orderItemId);

      const snapshotItem = order.items.find((it) => it.id === reqItem.orderItemId);
      if (!snapshotItem) {
        throw new ValidationError(
          `Order item "${reqItem.orderItemId}" does not belong to order "${order.orderNumber}".`
        );
      }

      const product = this.catalogRepo.isConfigured()
        ? await this.catalogRepo.findProductById(snapshotItem.productId)
        : null;
      const category = product?.category ?? 'outerwear';
      if (policy.nonReturnableCategories.includes(category)) {
        throw new ConflictError(
          `Product "${snapshotItem.title}" belongs to non-returnable category "${category}".`,
          'NON_RETURNABLE_CATEGORY'
        );
      }

      const alreadyCommitted = committedQtyByItem.get(snapshotItem.id) ?? 0;
      const remaining = snapshotItem.quantity - alreadyCommitted;
      if (reqItem.quantity > remaining) {
        throw new ConflictError(
          `Requested return quantity (${reqItem.quantity}) exceeds remaining eligible quantity (${Math.max(0, remaining)}) for SKU ${snapshotItem.sku}.`,
          'RETURN_QUANTITY_EXCEEDED',
          { purchasedQty: snapshotItem.quantity, alreadyCommitted, requestedQty: reqItem.quantity }
        );
      }

      preparedItems.push({
        orderItemId: snapshotItem.id,
        productId: snapshotItem.productId,
        variantId: snapshotItem.variantId,
        sku: snapshotItem.sku,
        title: snapshotItem.title,
        size: snapshotItem.size,
        colorName: snapshotItem.colorName,
        category,
        purchasedQty: snapshotItem.quantity,
        requestedQty: reqItem.quantity,
        lineTotalWithTaxPaise: snapshotItem.lineTotalWithTaxPaise,
        taxableAmountPaise: snapshotItem.taxableAmountPaise,
        cgstPaise: snapshotItem.cgstPaise,
        sgstPaise: snapshotItem.sgstPaise,
        igstPaise: snapshotItem.igstPaise,
        totalTaxPaise: snapshotItem.totalTaxPaise,
        requestedExchangeSize:
          params.requestType === 'exchange' ? (reqItem.requestedExchangeSize ?? null) : null,
      });
    }

    const returnNumber = `RET-${order.orderNumber}-${randomUUID().slice(0, 4).toUpperCase()}`;
    const result = await this.returnRepo.createReturnWithQuantityLockAtomic({
      returnNumber,
      orderId: order.id,
      orderNumber: order.orderNumber,
      customerId: customer.id,
      customerName: customer.fullName,
      requestType: params.requestType,
      reason: params.reason,
      customerNote: params.customerNote.trim(),
      evidenceUrls: params.evidenceUrls ?? [],
      idempotencyKey: params.idempotencyKey?.trim() || undefined,
      items: preparedItems,
      initialEvent: {
        id: `ret-ev-${randomUUID().slice(0, 8)}`,
        timestampIst: toIstIsoTimestamp(),
        status: 'Requested',
        actorType: 'customer',
        actorId: customer.id,
        actorName: customer.fullName,
        note: `Return requested (${params.reason}): ${params.customerNote.trim()}`,
      },
    });

    if (!result.replayed) {
      await this.auditRepo.appendLog({
        adminId: 'SYSTEM_CUSTOMER_ACTION',
        adminName: customer.fullName,
        adminRole: 'ORDER_STAFF',
        action: 'return.requested',
        resourceType: 'return',
        resourceLabel: result.record.returnNumber,
        metadataJson: {
          requestId: params.requestId,
          customerId: customer.id,
          orderId: order.id,
          reason: params.reason,
        },
      });

      await this.transactionalEmail
        ?.notifyReturnRequested({
          returnRequest: result.record,
          customer,
        })
        .catch(() => undefined);
    }

    return { returnRequest: result.record, replayed: result.replayed };
  }

  async listCustomerReturns(customerId: string): Promise<ReturnRequestRecord[]> {
    return this.returnRepo.listByCustomerId(customerId);
  }

  async getCustomerReturn(customerId: string, returnId: string): Promise<ReturnRequestRecord> {
    const found = await this.returnRepo.findByIdForCustomer(returnId, customerId);
    if (!found) {
      throw new NotFoundError(`Return request "${returnId}" was not found.`);
    }
    return found;
  }

  async cancelCustomerReturn(
    customer: CustomerRecord,
    returnId: string,
    note?: string
  ): Promise<ReturnRequestRecord> {
    const ret = await this.getCustomerReturn(customer.id, returnId);

    if (ret.status !== 'Requested' && ret.status !== 'Approved') {
      throw new ConflictError(
        `Return ${ret.returnNumber} cannot be cancelled by customer once in status "${ret.status}".`,
        'RETURN_CANCEL_NOT_PERMITTED'
      );
    }

    assertValidReturnTransition(ret.status, 'Cancelled');
    return this.returnRepo.updateStatusAndAppendEvent({
      returnId: ret.id,
      expectedFromStatus: ret.status,
      nextStatus: 'Cancelled',
      event: {
        id: `ret-ev-${randomUUID().slice(0, 8)}`,
        timestampIst: toIstIsoTimestamp(),
        status: 'Cancelled',
        actorType: 'customer',
        actorId: customer.id,
        actorName: customer.fullName,
        note: note?.trim() || 'Cancelled by customer',
      },
    });
  }

  // ---- Admin Return Management (Module C, D, E, F, G) ----

  async listAdminReturns(filter: ReturnListFilter): Promise<{
    items: AdminReturnSummaryDto[];
    total: number;
  }> {
    const res = await this.returnRepo.listAdminReturns(filter);
    return {
      items: res.items.map((r) => {
        const estPaise = r.items.reduce(
          (sum, it) => sum + Math.round((it.lineTotalWithTaxPaise * it.requestedQty) / it.purchasedQty),
          0
        );
        return {
          id: r.id,
          returnNumber: r.returnNumber,
          orderId: r.orderId,
          orderNumber: r.orderNumber,
          customerId: r.customerId,
          customerName: r.customerName,
          requestType: r.requestType,
          reason: r.reason,
          status: r.status,
          totalRequestedQty: r.items.reduce((s, it) => s + it.requestedQty, 0),
          estimatedRefundInr: Number((estPaise / 100).toFixed(2)),
          createdAt: r.createdAt,
          updatedAt: r.updatedAt,
        };
      }),
      total: res.total,
    };
  }

  async getAdminReturnDetail(returnId: string): Promise<ReturnRequestRecord> {
    const ret = await this.returnRepo.findById(returnId);
    if (!ret) throw new NotFoundError(`Return request "${returnId}" was not found.`);
    return ret;
  }

  async approveReturn(
    actor: { staff: AdminStaffRecord; requestId?: string },
    returnId: string,
    input?: {
      approvedItems?: Array<{ returnItemId: string; approvedQty: number }>;
      note?: string;
    }
  ): Promise<ReturnRequestRecord> {
    const ret = await this.getAdminReturnDetail(returnId);
    assertValidReturnTransition(ret.status, 'Approved');

    const approvedByItemId: Record<string, number> = {};
    for (const it of ret.items) {
      const override = input?.approvedItems?.find((x) => x.returnItemId === it.id);
      const qty = override ? override.approvedQty : it.requestedQty;
      if (!Number.isInteger(qty) || qty <= 0 || qty > it.requestedQty) {
        throw new ValidationError(
          `approvedQty (${qty}) for SKU ${it.sku} must be between 1 and requestedQty (${it.requestedQty}).`
        );
      }
      approvedByItemId[it.id] = qty;
    }

    const updated = await this.returnRepo.updateStatusAndAppendEvent({
      returnId: ret.id,
      expectedFromStatus: ret.status,
      nextStatus: 'Approved',
      approvedQuantitiesByItemId: approvedByItemId,
      event: {
        id: `ret-ev-${randomUUID().slice(0, 8)}`,
        timestampIst: toIstIsoTimestamp(),
        status: 'Approved',
        actorType: 'admin',
        actorId: actor.staff.id,
        actorName: actor.staff.name,
        note: input?.note?.trim() || 'Return request approved for pickup/receipt',
      },
    });

    await recordAdminMutationLog({
      auditRepo: this.auditRepo,
      staff: actor.staff,
      action: 'return.approved',
      resourceType: 'return',
      resourceLabel: ret.returnNumber,
      requestId: actor.requestId,
      beforeValue: { status: ret.status },
      afterValue: { status: updated.status, approvedByItemId },
    });

    await this.transactionalEmail
      ?.notifyReturnDecision({
        returnRequest: updated,
        decision: 'Approved',
        reason: input?.note?.trim() || undefined,
      })
      .catch(() => undefined);

    return updated;
  }

  async rejectReturn(
    actor: { staff: AdminStaffRecord; requestId?: string },
    returnId: string,
    reason: string
  ): Promise<ReturnRequestRecord> {
    const trimmed = reason.trim();
    if (trimmed.length < 3) {
      throw new ValidationError('Rejection reason must be at least 3 characters.');
    }
    const ret = await this.getAdminReturnDetail(returnId);
    assertValidReturnTransition(ret.status, 'Rejected');

    const updated = await this.returnRepo.updateStatusAndAppendEvent({
      returnId: ret.id,
      expectedFromStatus: ret.status,
      nextStatus: 'Rejected',
      rejectionReason: trimmed,
      event: {
        id: `ret-ev-${randomUUID().slice(0, 8)}`,
        timestampIst: toIstIsoTimestamp(),
        status: 'Rejected',
        actorType: 'admin',
        actorId: actor.staff.id,
        actorName: actor.staff.name,
        note: `Rejected: ${trimmed}`,
      },
    });

    await recordAdminMutationLog({
      auditRepo: this.auditRepo,
      staff: actor.staff,
      action: 'return.rejected',
      resourceType: 'return',
      resourceLabel: ret.returnNumber,
      requestId: actor.requestId,
      beforeValue: { status: ret.status },
      afterValue: { status: updated.status, reason: trimmed },
    });

    await this.transactionalEmail
      ?.notifyReturnDecision({
        returnRequest: updated,
        decision: 'Rejected',
        reason: trimmed,
      })
      .catch(() => undefined);

    return updated;
  }

  async initiateReturnPickup(
    actor: { staff: AdminStaffRecord; requestId?: string },
    returnId: string,
    input?: { preferredCourier?: string; idempotencyKey?: string }
  ): Promise<{ returnRequest: ReturnRequestRecord; created: boolean }> {
    const ret = await this.getAdminReturnDetail(returnId);
    if (ret.pickup && ret.pickup.status !== 'failed') {
      return { returnRequest: ret, created: false };
    }

    assertValidReturnTransition(ret.status, 'Pickup Scheduled');

    const order = await this.orderRepo.findByIdInternal(ret.orderId);
    if (!order) {
      throw new NotFoundError(`Original order "${ret.orderId}" not found.`);
    }

    if (!this.shippingProvider.isConfigured() || !this.shippingProvider.createReversePickup) {
      throw new ServiceUnavailableError(
        'Shipping & Shiprocket reverse-pickup integration (integrations/shiprocket) is not configured yet.',
        'SHIPPING_CONFIGURATION_UNAVAILABLE'
      );
    }

    const pickupRes = await this.shippingProvider.createReversePickup({
      returnId: ret.id,
      orderId: order.id,
      orderNumber: order.orderNumber,
      customerName: order.shippingAddress.fullName,
      customerPhone: order.shippingAddress.mobileNumber,
      pickupAddressLine: `${order.shippingAddress.houseFlatNumber}, ${order.shippingAddress.streetArea}`,
      pickupCity: order.shippingAddress.city,
      pickupState: order.shippingAddress.state,
      pickupPinCode: order.shippingAddress.pinCode,
      items: ret.items.map((it) => ({
        sku: it.sku,
        name: it.title,
        quantity: it.approvedQty > 0 ? it.approvedQty : it.requestedQty,
      })),
      preferredCourier: input?.preferredCourier,
      idempotencyKey: input?.idempotencyKey ?? `rev-pickup:${ret.id}`,
    });

    const nowIst = toIstIsoTimestamp();
    const updated = await this.returnRepo.recordPickupScheduled({
      returnId: ret.id,
      pickup: {
        provider: 'shiprocket',
        providerPickupId: pickupRes.providerPickupId,
        awbCode: pickupRes.awbCode,
        trackingUrl: pickupRes.trackingUrl,
        courierName: pickupRes.courierName,
        status: 'scheduled',
        scheduledAtIst: pickupRes.scheduledAt,
        updatedAtIst: nowIst,
      },
      event: {
        id: `ret-ev-${randomUUID().slice(0, 8)}`,
        timestampIst: nowIst,
        status: 'Pickup Scheduled',
        actorType: 'admin',
        actorId: actor.staff.id,
        actorName: actor.staff.name,
        note: `Reverse pickup scheduled with ${pickupRes.courierName} (AWB: ${pickupRes.awbCode})`,
      },
    });

    await recordAdminMutationLog({
      auditRepo: this.auditRepo,
      staff: actor.staff,
      action: 'return.pickup_initiated',
      resourceType: 'return',
      resourceLabel: ret.returnNumber,
      requestId: actor.requestId,
      afterValue: { awbCode: pickupRes.awbCode, courierName: pickupRes.courierName },
    });

    await this.transactionalEmail
      ?.notifyReturnPickup({
        returnRequest: updated,
        courierName: pickupRes.courierName,
        awbCode: pickupRes.awbCode,
        status: 'scheduled',
      })
      .catch(() => undefined);

    return { returnRequest: updated, created: true };
  }

  async processReturnPickupWebhook(params: {
    tokenHeader?: string;
    signatureHeader?: string;
    rawBody: string;
    payload: {
      awbCode: string;
      event: 'in_transit' | 'delivered_to_warehouse' | 'failed';
      note?: string;
    };
  }): Promise<{ processed: boolean; returnRequest: ReturnRequestRecord }> {
    if (
      !this.shippingProvider.verifyWebhookSignature ||
      !this.shippingProvider.verifyWebhookSignature({
        tokenHeader: params.tokenHeader,
        signatureHeader: params.signatureHeader,
        rawBody: params.rawBody,
      })
    ) {
      throw new UnauthorizedError(
        'Invalid Shiprocket return webhook signature.',
        null,
        'WEBHOOK_SIGNATURE_INVALID'
      );
    }

    const ret = await this.returnRepo.findByPickupAwb(params.payload.awbCode);
    if (!ret || !ret.pickup) {
      throw new NotFoundError(`Return pickup with AWB "${params.payload.awbCode}" was not found.`);
    }

    const nextReturnStatus =
      params.payload.event === 'in_transit'
        ? 'In Transit'
        : params.payload.event === 'delivered_to_warehouse'
          ? 'Received'
          : undefined;

    const postTransitOrTerminal = new Set<ReturnRequestRecord['status']>([
      'Received',
      'Inspection Pending',
      'Inspection Passed',
      'Inspection Failed',
      'Refund Pending',
      'Refunded',
      'Closed',
      'Rejected',
      'Cancelled',
    ]);

    if (
      postTransitOrTerminal.has(ret.status) ||
      ret.pickup.status === 'delivered_to_warehouse' ||
      ret.pickup.status === params.payload.event ||
      ret.status === nextReturnStatus
    ) {
      return { processed: false, returnRequest: ret };
    }

    if (nextReturnStatus) {
      assertValidReturnTransition(ret.status, nextReturnStatus);
    }

    const updated = await this.returnRepo.updatePickupStatus({
      returnId: ret.id,
      pickupStatus: params.payload.event,
      nextReturnStatus,
      event: nextReturnStatus
        ? {
            id: `ret-ev-${randomUUID().slice(0, 8)}`,
            timestampIst: toIstIsoTimestamp(),
            status: nextReturnStatus,
            actorType: 'courier',
            actorId: 'shiprocket',
            actorName: ret.pickup.courierName,
            note: params.payload.note ?? `Reverse shipment update: ${params.payload.event}`,
          }
        : undefined,
    });

    await this.transactionalEmail
      ?.notifyReturnPickup({
        returnRequest: updated,
        courierName: updated.pickup?.courierName ?? ret.pickup.courierName,
        awbCode: params.payload.awbCode,
        status: params.payload.event,
        note: params.payload.note,
      })
      .catch(() => undefined);

    return { processed: true, returnRequest: updated };
  }

  async confirmReturnReceived(
    actor: { staff: AdminStaffRecord; requestId?: string },
    returnId: string,
    input: {
      receivedItems: Array<{ returnItemId: string; receivedQty: number }>;
      note?: string;
    }
  ): Promise<ReturnRequestRecord> {
    const ret = await this.getAdminReturnDetail(returnId);
    if (ret.status === 'Approved' || ret.status === 'Pickup Scheduled' || ret.status === 'In Transit') {
      assertValidReturnTransition(ret.status, 'Received');
    } else if (ret.status !== 'Received') {
      assertValidReturnTransition(ret.status, 'Received');
    }

    const validItemIds = new Set(ret.items.map((it) => it.id));
    const seenReceivedIds = new Set<string>();
    for (const entry of input.receivedItems) {
      if (!validItemIds.has(entry.returnItemId)) {
        throw new ValidationError(
          `Return item "${entry.returnItemId}" does not belong to return ${ret.returnNumber}.`
        );
      }
      if (seenReceivedIds.has(entry.returnItemId)) {
        throw new ValidationError(
          `Duplicate returnItemId "${entry.returnItemId}" in receivedItems.`
        );
      }
      seenReceivedIds.add(entry.returnItemId);
    }

    const receivedByItemId: Record<string, number> = {};
    for (const it of ret.items) {
      const match = input.receivedItems.find((x) => x.returnItemId === it.id);
      const qty = match ? match.receivedQty : it.approvedQty;
      const cap = it.approvedQty > 0 ? it.approvedQty : it.requestedQty;
      if (!Number.isInteger(qty) || qty < 0 || qty > cap) {
        throw new ValidationError(
          `receivedQty (${qty}) for SKU ${it.sku} cannot exceed approvedQty (${cap}).`
        );
      }
      receivedByItemId[it.id] = qty;
    }

    // Move Received -> Inspection Pending
    const receivedDoc =
      ret.status === 'Received'
        ? ret
        : await this.returnRepo.updateStatusAndAppendEvent({
            returnId: ret.id,
            expectedFromStatus: ret.status,
            nextStatus: 'Received',
            receivedQuantitiesByItemId: receivedByItemId,
            event: {
              id: `ret-ev-${randomUUID().slice(0, 8)}`,
              timestampIst: toIstIsoTimestamp(),
              status: 'Received',
              actorType: 'admin',
              actorId: actor.staff.id,
              actorName: actor.staff.name,
              note: input.note?.trim() || 'Physical parcel received at warehouse',
            },
          });

    const pendingInspection = await this.returnRepo.updateStatusAndAppendEvent({
      returnId: receivedDoc.id,
      expectedFromStatus: 'Received',
      nextStatus: 'Inspection Pending',
      receivedQuantitiesByItemId: receivedByItemId,
      event: {
        id: `ret-ev-${randomUUID().slice(0, 8)}`,
        timestampIst: toIstIsoTimestamp(),
        status: 'Inspection Pending',
        actorType: 'admin',
        actorId: actor.staff.id,
        actorName: actor.staff.name,
        note: 'Queued for garment QC inspection',
      },
    });

    await recordAdminMutationLog({
      auditRepo: this.auditRepo,
      staff: actor.staff,
      action: 'return.received',
      resourceType: 'return',
      resourceLabel: ret.returnNumber,
      requestId: actor.requestId,
      afterValue: { receivedByItemId, status: pendingInspection.status },
    });

    return pendingInspection;
  }

  async inspectReturnedItems(
    actor: { staff: AdminStaffRecord; requestId?: string },
    returnId: string,
    input: {
      inspectionNote: string;
      itemOutcomes: Array<{
        returnItemId: string;
        restockablePassedQty: number;
        defectClaimPassedQty: number;
        rejectedDamagedQty: number;
        conditionGrade: ReturnedConditionGrade;
      }>;
    }
  ): Promise<ReturnRequestRecord> {
    const ret = await this.getAdminReturnDetail(returnId);
    if (ret.status !== 'Inspection Pending') {
      assertValidReturnTransition(ret.status, 'Inspection Passed');
    }

    const note = input.inspectionNote.trim();
    if (note.length < 3) {
      throw new ValidationError('Inspection note must be at least 3 characters.');
    }

    const policy = await this.requireConfiguredPolicy();
    let totalPassedUnits = 0;
    const seenOutcomeIds = new Set<string>();

    for (const outcome of input.itemOutcomes) {
      if (seenOutcomeIds.has(outcome.returnItemId)) {
        throw new ValidationError(
          `Duplicate returnItemId "${outcome.returnItemId}" in itemOutcomes.`
        );
      }
      seenOutcomeIds.add(outcome.returnItemId);

      const retItem = ret.items.find((i) => i.id === outcome.returnItemId);
      if (!retItem) {
        throw new ValidationError(`Return item "${outcome.returnItemId}" does not belong to return.`);
      }
      const total =
        outcome.restockablePassedQty + outcome.defectClaimPassedQty + outcome.rejectedDamagedQty;
      if (
        !Number.isInteger(outcome.restockablePassedQty) ||
        !Number.isInteger(outcome.defectClaimPassedQty) ||
        !Number.isInteger(outcome.rejectedDamagedQty) ||
        outcome.restockablePassedQty < 0 ||
        outcome.defectClaimPassedQty < 0 ||
        outcome.rejectedDamagedQty < 0
      ) {
        throw new ValidationError('Inspection quantities must be integers >= 0.');
      }
      if (total > retItem.receivedQty) {
        throw new ConflictError(
          `Inspected quantity total (${total}) exceeds received quantity (${retItem.receivedQty}) for SKU ${retItem.sku}.`,
          'INSPECTION_QTY_EXCEEDED'
        );
      }

      if (
        outcome.restockablePassedQty > 0 &&
        !policy.restockEligibleGrades.includes(outcome.conditionGrade as 'seal_intact' | 'like_new')
      ) {
        throw new ValidationError(
          `Condition grade "${outcome.conditionGrade}" cannot mark units as restockable.`
        );
      }

      totalPassedUnits += outcome.restockablePassedQty + outcome.defectClaimPassedQty;
    }

    for (const retItem of ret.items) {
      if (retItem.receivedQty > 0 && !seenOutcomeIds.has(retItem.id)) {
        throw new ValidationError(
          `Inspection outcome missing for received item "${retItem.sku}" (${retItem.id}).`
        );
      }
    }

    const nextStatus = totalPassedUnits > 0 ? 'Inspection Passed' : 'Inspection Failed';
    assertValidReturnTransition(ret.status, nextStatus);

    const updated = await this.returnRepo.recordInspectionAtomic({
      returnId: ret.id,
      nextStatus,
      inspectedByAdminId: actor.staff.id,
      inspectionNote: note,
      itemOutcomes: input.itemOutcomes,
      event: {
        id: `ret-ev-${randomUUID().slice(0, 8)}`,
        timestampIst: toIstIsoTimestamp(),
        status: nextStatus,
        actorType: 'admin',
        actorId: actor.staff.id,
        actorName: actor.staff.name,
        note: `QC ${nextStatus}: ${note}`,
      },
    });

    await recordAdminMutationLog({
      auditRepo: this.auditRepo,
      staff: actor.staff,
      action:
        nextStatus === 'Inspection Passed'
          ? 'return.inspection_passed'
          : 'return.inspection_failed',
      resourceType: 'return',
      resourceLabel: ret.returnNumber,
      requestId: actor.requestId,
      afterValue: { status: nextStatus, totalPassedUnits, inspectionNote: note },
    });

    return updated;
  }

  async restockPassedReturnItems(
    actor: { staff: AdminStaffRecord; requestId?: string },
    returnId: string
  ): Promise<{ returnRequest: ReturnRequestRecord; restockedUnits: number; alreadyRestocked: boolean }> {
    const ret = await this.getAdminReturnDetail(returnId);

    if (
      ret.status !== 'Inspection Passed' &&
      ret.status !== 'Refund Pending' &&
      ret.status !== 'Refunded'
    ) {
      throw new ConflictError(
        `Inventory cannot be restocked before Inspection Passed (current status: "${ret.status}").`,
        'RESTOCK_REQUIRES_PASSED_INSPECTION'
      );
    }

    if (ret.restockedAtIst !== null) {
      return { returnRequest: ret, restockedUnits: 0, alreadyRestocked: true };
    }

    let restockedUnits = 0;
    for (const item of ret.items) {
      // STRICT SAFETY: Only restockablePassedQty enters sellable stock; damaged/defective units are excluded.
      // Execute durable idempotent stock adjustment BEFORE marking return restocked so transient failures can retry safely.
      if (item.restockablePassedQty > 0) {
        const adj = await this.inventoryRepo.adjustVariantStockAtomic({
          variantId: item.variantId,
          deltaQty: item.restockablePassedQty,
          reason: `Return restock (${ret.returnNumber}, grade=${item.conditionGrade ?? 'verified'})`,
          movementType: 'RESTOCK',
          idempotencyKey: `return-restock:${ret.id}:${item.id}`,
          adminId: actor.staff.id,
          adminName: actor.staff.name,
          adminRole: actor.staff.role,
        });
        if (!adj.replayed) {
          restockedUnits += item.restockablePassedQty;
        }
      }
    }

    const lockRes = await this.returnRepo.markRestockedOnceAtomic({
      returnId: ret.id,
      restockedAtIst: toIstIsoTimestamp(),
      event: {
        id: `ret-ev-${randomUUID().slice(0, 8)}`,
        timestampIst: toIstIsoTimestamp(),
        status: ret.status,
        actorType: 'admin',
        actorId: actor.staff.id,
        actorName: actor.staff.name,
        note: 'Restocked inspection-passed sellable units into inventory ledger',
      },
    });

    if (lockRes.alreadyRestocked) {
      return { returnRequest: lockRes.record, restockedUnits: 0, alreadyRestocked: true };
    }

    await recordAdminMutationLog({
      auditRepo: this.auditRepo,
      staff: actor.staff,
      action: 'return.inventory_restocked',
      resourceType: 'return',
      resourceLabel: ret.returnNumber,
      requestId: actor.requestId,
      afterValue: { restockedUnits },
    });

    return { returnRequest: lockRes.record, restockedUnits, alreadyRestocked: false };
  }

  async processReturnRefund(
    actor: { staff: AdminStaffRecord; requestId?: string },
    returnId: string
  ): Promise<ReturnRequestRecord> {
    const ret = await this.getAdminReturnDetail(returnId);

    if (ret.refund && ret.refund.status === 'completed') {
      throw new ConflictError(
        `Return ${ret.returnNumber} has already been refunded (${ret.refund.refundId}).`,
        'RETURN_ALREADY_REFUNDED'
      );
    }
    if (ret.refund && ret.refund.status === 'pending') {
      throw new ConflictError(
        `Refund ${ret.refund.refundId} is already pending payment gateway confirmation.`,
        'REFUND_ALREADY_IN_PROGRESS'
      );
    }

    if (ret.status !== 'Inspection Passed' && ret.status !== 'Refund Pending') {
      throw new ConflictError(
        `Return ${ret.returnNumber} must pass inspection before executing refund (current status: "${ret.status}").`,
        'REFUND_REQUIRES_PASSED_INSPECTION'
      );
    }

    const order = await this.orderRepo.findByIdInternal(ret.orderId);
    if (!order) {
      throw new NotFoundError(`Order "${ret.orderId}" not found.`);
    }
    if (order.paymentMethod !== 'cashfree_online') {
      throw new ConflictError(
        'Cashfree gateway refund applies only to cashfree_online paid orders.',
        'REFUND_METHOD_UNSUPPORTED'
      );
    }
    if (order.paymentStatus !== 'paid' && order.paymentStatus !== 'refund_required') {
      throw new ConflictError(
        `Order ${order.orderNumber} paymentStatus "${order.paymentStatus}" cannot be refunded.`,
        'REFUND_NOT_ELIGIBLE'
      );
    }

    const policy = await this.requireConfiguredPolicy();

    // Server-authoritative integer-paise calculation strictly from frozen order snapshots
    let rawProductRefundPaise = 0;
    let rawGstReversalPaise = 0;
    let eligibleTotalQty = 0;

    for (const item of ret.items) {
      const eligibleQty = item.restockablePassedQty + item.defectClaimPassedQty;
      if (eligibleQty <= 0) continue;
      eligibleTotalQty += eligibleQty;
      const proratedLinePaise = Math.round(
        (item.lineTotalWithTaxPaise * eligibleQty) / item.purchasedQty
      );
      const proratedGstPaise = Math.round(
        (item.totalTaxPaise * eligibleQty) / item.purchasedQty
      );
      rawProductRefundPaise += proratedLinePaise;
      rawGstReversalPaise += proratedGstPaise;
    }

    if (eligibleTotalQty <= 0 || rawProductRefundPaise <= 0) {
      throw new ConflictError(
        'No inspection-passed quantities are eligible for refund.',
        'ZERO_REFUNDABLE_AMOUNT'
      );
    }

    const commitments = await this.computeOrderRefundCommitments(order.id);
    const fullOrderShippingPaise = order.billing.deliveryFeePaise + order.billing.packagingFeePaise;
    const remainingShippingRefundable = Math.max(
      0,
      fullOrderShippingPaise - commitments.committedShippingPaise
    );

    const isDefectClaim =
      ret.reason === 'defective_damaged' || ret.reason === 'wrong_item_delivered';
    const rawShippingRefundPaise =
      !policy.refundShippingFeeOnDefectOnly || isDefectClaim
        ? remainingShippingRefundable
        : 0;

    const maxRemainingPayablePaise = Math.max(
      0,
      order.billing.finalPayablePaise - commitments.committedOrPendingRefundPaise
    );

    const productRefundPaise = Math.min(rawProductRefundPaise, maxRemainingPayablePaise);
    const shippingRefundPaise = Math.min(
      rawShippingRefundPaise,
      Math.max(0, maxRemainingPayablePaise - productRefundPaise)
    );
    const gstReversalPaise =
      rawProductRefundPaise > 0
        ? Math.min(rawGstReversalPaise, productRefundPaise)
        : 0;

    const totalRefundPaise = productRefundPaise + shippingRefundPaise;

    if (totalRefundPaise <= 0) {
      throw new ConflictError(
        `Remaining refundable paid balance on order ${order.orderNumber} is 0.`,
        'REFUND_BALANCE_EXHAUSTED'
      );
    }

    if (!this.paymentProvider.isConfigured() || !this.paymentProvider.initiateRefund) {
      throw new ServiceUnavailableError(
        'Cashfree payment gateway credentials are not configured yet.',
        'PAYMENT_SERVICE_UNCONFIGURED'
      );
    }

    // Deterministic per-return refundId guarantees Cashfree deduplication across retries after timeout
    const refundId = `RET-RFND-${ret.returnNumber}`.slice(0, 40);
    const gatewayRes = await this.paymentProvider.initiateRefund({
      gatewayOrderRef: order.gatewayOrderRef,
      refundId,
      refundAmountPaise: totalRefundPaise,
      refundNote: `Return refund for ${ret.returnNumber}`,
    });

    if (gatewayRes.refundStatus === 'CANCELLED') {
      await recordAdminMutationLog({
        auditRepo: this.auditRepo,
        staff: actor.staff,
        action: 'return.refund_failed',
        resourceType: 'return_refund',
        resourceLabel: ret.returnNumber,
        requestId: actor.requestId,
        afterValue: { refundId, status: 'CANCELLED', totalRefundPaise },
      });
      throw new BadGatewayError(
        `Cashfree rejected/cancelled refund ${refundId}.`,
        'REFUND_REJECTED'
      );
    }

    const isConfirmed = gatewayRes.refundStatus === 'SUCCESS';
    const nextReturnStatus = isConfirmed ? 'Refunded' : 'Refund Pending';
    assertValidReturnTransition(ret.status, nextReturnStatus);

    const nowIst = toIstIsoTimestamp();
    const updatedReturn = await this.returnRepo.recordRefundAtomic({
      returnId: ret.id,
      nextReturnStatus,
      refund: {
        orderId: order.id,
        refundId: gatewayRes.refundId,
        cfRefundId: gatewayRes.cfRefundId,
        productRefundPaise,
        gstReversalPaise,
        shippingRefundPaise,
        totalRefundPaise: gatewayRes.refundAmountPaise || totalRefundPaise,
        status: isConfirmed ? 'completed' : 'pending',
        initiatedByAdminId: actor.staff.id,
        createdAtIst: nowIst,
        confirmedAtIst: isConfirmed ? nowIst : null,
      },
      event: {
        id: `ret-ev-${randomUUID().slice(0, 8)}`,
        timestampIst: nowIst,
        status: nextReturnStatus,
        actorType: 'payment_gateway',
        actorId: 'cashfree',
        actorName: 'Cashfree PG',
        note: isConfirmed
          ? `Refund ${gatewayRes.refundId} confirmed (${totalRefundPaise} paise)`
          : `Refund ${gatewayRes.refundId} pending provider confirmation`,
      },
    });

    if (isConfirmed) {
      const tx = await this.paymentRepo.findLatestByOrderId(order.id);
      const isFullOrderRefunded =
        commitments.completedRefundPaise + totalRefundPaise >= order.billing.finalPayablePaise;
      if (tx && isFullOrderRefunded) {
        await this.paymentRepo.updateTransaction(tx.id, { status: 'refunded' });
      }
      await this.orderRepo.updateOrderStateAndReservation({
        orderId: order.id,
        nextOrderStatus: isFullOrderRefunded ? 'returned' : order.orderStatus,
        nextPaymentStatus: isFullOrderRefunded ? 'refunded' : order.paymentStatus,
      });
      await this.creditNotes
        ?.issueForRefund({
          order,
          returnId: ret.id,
          refundId: gatewayRes.refundId,
          refundAmountPaise: gatewayRes.refundAmountPaise || totalRefundPaise,
        })
        .catch(() => undefined);
      if (isFullOrderRefunded) {
        await this.loyalty
          ?.excludeRefundedOrder(order.id, 'full_return_refund')
          .catch(() => undefined);
      }
    }

    await recordAdminMutationLog({
      auditRepo: this.auditRepo,
      staff: actor.staff,
      action: isConfirmed ? 'return.refund_confirmed' : 'return.refund_initiated',
      resourceType: 'return_refund',
      resourceLabel: ret.returnNumber,
      requestId: actor.requestId,
      afterValue: {
        refundId: gatewayRes.refundId,
        status: isConfirmed ? 'completed' : 'pending',
        totalRefundPaise,
      },
    });

    await this.transactionalEmail
      ?.notifyRefundStatus({
        stage: isConfirmed ? 'completed' : 'initiated',
        order,
        returnNumber: ret.returnNumber,
        refundId: gatewayRes.refundId,
        cfRefundId: gatewayRes.cfRefundId,
        amountPaise: gatewayRes.refundAmountPaise || totalRefundPaise,
        settledAtIst: isConfirmed ? nowIst : undefined,
      })
      .catch(() => undefined);

    return updatedReturn;
  }

  /**
   * Queries Cashfree PG for a Return in `Refund Pending` state and transitions it
   * strictly based on verified server-side Cashfree status (`SUCCESS` -> `Refunded`,
   * `CANCELLED` -> failed / reverted to `Inspection Passed` for retry).
   */
  async reconcilePendingReturnRefund(
    actor: { staff: AdminStaffRecord; requestId?: string },
    returnId: string
  ): Promise<ReturnRequestRecord> {
    const ret = await this.getAdminReturnDetail(returnId);
    if (!ret.refund) {
      throw new ConflictError('No refund record exists to reconcile for this return.', 'REFUND_NOT_FOUND');
    }
    if (ret.refund.status === 'completed') {
      return ret;
    }
    if (ret.status !== 'Refund Pending') {
      throw new ConflictError(
        `Return ${ret.returnNumber} is in status "${ret.status}", not "Refund Pending".`,
        'INVALID_RETURN_TRANSITION'
      );
    }
    if (!this.paymentProvider.isConfigured() || !this.paymentProvider.fetchRefundStatus) {
      throw new ServiceUnavailableError(
        'Cashfree refund status query is not configured yet.',
        'PAYMENT_SERVICE_UNCONFIGURED'
      );
    }

    const order = await this.orderRepo.findByIdInternal(ret.orderId);
    if (!order) {
      throw new NotFoundError(`Order "${ret.orderId}" not found.`);
    }

    const gwStatus = await this.paymentProvider.fetchRefundStatus(
      order.gatewayOrderRef,
      ret.refund.refundId
    );

    if (gwStatus.refundStatus === 'PENDING' || gwStatus.refundStatus === 'ONHOLD') {
      return ret;
    }

    const nowIst = toIstIsoTimestamp();
    if (gwStatus.refundStatus === 'CANCELLED') {
      assertValidReturnTransition(ret.status, 'Inspection Passed');
      const reverted = await this.returnRepo.recordRefundAtomic({
        returnId: ret.id,
        nextReturnStatus: 'Inspection Passed',
        refund: {
          ...ret.refund,
          cfRefundId: gwStatus.cfRefundId || ret.refund.cfRefundId,
          status: 'failed',
          confirmedAtIst: null,
        },
        event: {
          id: `ret-ev-${randomUUID().slice(0, 8)}`,
          timestampIst: nowIst,
          status: 'Inspection Passed',
          actorType: 'payment_gateway',
          actorId: 'cashfree',
          actorName: 'Cashfree PG',
          note: `Refund ${ret.refund.refundId} failed/cancelled by gateway`,
        },
      });
      await recordAdminMutationLog({
        auditRepo: this.auditRepo,
        staff: actor.staff,
        action: 'return.refund_failed',
        resourceType: 'return_refund',
        resourceLabel: ret.returnNumber,
        requestId: actor.requestId,
        afterValue: { refundId: ret.refund.refundId, status: 'failed' },
      });
      return reverted;
    }

    // Confirmed SUCCESS
    assertValidReturnTransition(ret.status, 'Refunded');
    const commitments = await this.computeOrderRefundCommitments(order.id);
    const updatedReturn = await this.returnRepo.recordRefundAtomic({
      returnId: ret.id,
      nextReturnStatus: 'Refunded',
      refund: {
        ...ret.refund,
        cfRefundId: gwStatus.cfRefundId || ret.refund.cfRefundId,
        status: 'completed',
        confirmedAtIst: nowIst,
      },
      event: {
        id: `ret-ev-${randomUUID().slice(0, 8)}`,
        timestampIst: nowIst,
        status: 'Refunded',
        actorType: 'payment_gateway',
        actorId: 'cashfree',
        actorName: 'Cashfree PG',
        note: `Pending refund ${ret.refund.refundId} confirmed by gateway reconciliation`,
      },
    });

    const isFullOrderRefunded =
      commitments.completedRefundPaise + ret.refund.totalRefundPaise >= order.billing.finalPayablePaise;
    if (isFullOrderRefunded) {
      const tx = await this.paymentRepo.findLatestByOrderId(order.id);
      if (tx) {
        await this.paymentRepo.updateTransaction(tx.id, { status: 'refunded' });
      }
      await this.orderRepo.updateOrderStateAndReservation({
        orderId: order.id,
        nextOrderStatus: 'returned',
        nextPaymentStatus: 'refunded',
      });
    }

    await recordAdminMutationLog({
      auditRepo: this.auditRepo,
      staff: actor.staff,
      action: 'return.refund_confirmed',
      resourceType: 'return_refund',
      resourceLabel: ret.returnNumber,
      requestId: actor.requestId,
      afterValue: { refundId: ret.refund.refundId, status: 'completed' },
    });

    await this.creditNotes
      ?.issueForRefund({
        order,
        returnId: ret.id,
        refundId: ret.refund.refundId,
        refundAmountPaise: ret.refund.totalRefundPaise,
      })
      .catch(() => undefined);
    if (isFullOrderRefunded) {
      await this.loyalty
        ?.excludeRefundedOrder(order.id, 'full_return_refund')
        .catch(() => undefined);
    }

    await this.transactionalEmail
      ?.notifyRefundStatus({
        stage: 'completed',
        order,
        returnNumber: ret.returnNumber,
        refundId: ret.refund.refundId,
        cfRefundId: gwStatus.cfRefundId || ret.refund.cfRefundId,
        amountPaise: ret.refund.totalRefundPaise,
        settledAtIst: nowIst,
      })
      .catch(() => undefined);

    return updatedReturn;
  }
}
