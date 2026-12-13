import { randomUUID } from 'node:crypto';
import type { AppEnv } from '../../src/config/env.js';
import type { CouponRepositoryPort } from '../../src/modules/checkout/ports.js';
import type { CouponRecord } from '../../src/modules/checkout/types.js';
import type { ProductTaxRepositoryPort } from '../../src/modules/gst/ports.js';
import { inrToPaise } from '../../src/modules/gst/service.js';
import type { ProductTaxRule, SellerTaxConfig } from '../../src/modules/gst/types.js';
import type {
  AcquireIdempotencyResult,
  CreateOrderAtomicInput,
  IdempotencyRepositoryPort,
  OrderRepositoryPort,
} from '../../src/modules/orders/ports.js';
import type { IdempotencyRecord, OrderRecord } from '../../src/modules/orders/types.js';
import type { OutboxRepositoryPort } from '../../src/modules/outbox/ports.js';
import type {
  OutboxConsumerReceiptRecord,
  OutboxEventRecord,
  OutboxEventStatus,
  OutboxEventType,
} from '../../src/modules/outbox/types.js';
import { CashfreeHttpAdapter } from '../../src/modules/payments/cashfreeAdapter.js';
import type {
  CreatePaymentTransactionInput,
  PaymentProviderPort,
  PaymentRepositoryPort,
  UpdatePaymentTransactionPatch,
} from '../../src/modules/payments/ports.js';
import type {
  CashfreeCreateOrderInput,
  CashfreeCreateOrderResult,
  CashfreePaymentStatusResult,
  PaymentTransactionRecord,
  ReconcileCashfreePaymentInput,
  ReconcileCashfreePaymentResult,
  ReconcileOrderRefundSettlementInput,
  ReconcileOrderRefundSettlementResult,
  WebhookEventDedupeInput,
} from '../../src/modules/payments/types.js';
import type { AdminOrderRefundRecord } from '../../src/modules/admin-orders/types.js';
import type { ShippingProviderPort } from '../../src/modules/shipping/ports.js';
import type { Phase4Dependencies } from '../../src/routes/index.js';
import { ConflictError, NotFoundError, UnprocessableEntityError } from '../../src/utils/errors.js';
import type { InMemoryPhase3Harness } from './inMemoryPhase3Deps.js';

export type CouponRedemptionStatus = 'reserved' | 'committed' | 'released';

export interface InMemoryCouponRedemption {
  id: string;
  couponId: string;
  orderId: string;
  customerId: string;
  status: CouponRedemptionStatus;
  createdAt: string;
  updatedAt: string;
}

export interface InMemoryOrderItemCostSnapshot {
  id: string;
  orderId: string;
  orderItemId: string;
  productId: string;
  variantId: string;
  unitCostPaise: number | null;
  capturedAt: string;
}

export interface InMemoryPhase4Harness {
  deps: Phase4Dependencies & { outboxRepo: OutboxRepositoryPort };
  ordersById: Map<string, OrderRecord>;
  idempotencyByKey: Map<string, IdempotencyRecord>;
  paymentTxById: Map<string, PaymentTransactionRecord>;
  webhookEvents: Set<string>;
  taxRulesByProductId: Map<string, ProductTaxRule>;
  couponsByCode: Map<string, CouponRecord>;
  couponRedemptionsByOrderId: Map<string, InMemoryCouponRedemption>;
  orderItemCostSnapshotsByItemId: Map<string, InMemoryOrderItemCostSnapshot>;
  outboxEventsById: Map<string, OutboxEventRecord>;
  outboxReceiptsByKey: Map<string, OutboxConsumerReceiptRecord>;
  allOrderRefunds: AdminOrderRefundRecord[];
  sellerTaxConfig: SellerTaxConfig | null;
  stockReleaseCountByOrderId: Map<string, number>;
  couponReleaseCountByOrderId: Map<string, number>;
  setShippingServiceable(serviceable: boolean): void;
  setCodEligible(eligible: boolean): void;
  setMockCreateOrderImpl(
    fn: ((input: CashfreeCreateOrderInput) => Promise<CashfreeCreateOrderResult>) | null
  ): void;
  setMockFetchStatusImpl(
    fn: ((gatewayOrderRef: string) => Promise<CashfreePaymentStatusResult>) | null
  ): void;
  seedDefaultTaxAndCoupons(): void;
}

/**
 * Test-only in-memory Phase 4 dependencies cleanly enforcing single-threaded atomic
 * inventory reservation, idempotency states, webhook deduplication, and real Cashfree HMAC verification.
 */
export function createInMemoryPhase4Harness(
  env: AppEnv,
  phase3: InMemoryPhase3Harness
): InMemoryPhase4Harness {
  const ordersById = new Map<string, OrderRecord>();
  const idempotencyByKey = new Map<string, IdempotencyRecord>();
  const paymentTxById = new Map<string, PaymentTransactionRecord>();
  const webhookEvents = new Set<string>();
  const taxRulesByProductId = new Map<string, ProductTaxRule>();
  const couponsByCode = new Map<string, CouponRecord>();
  const couponRedemptionsByOrderId = new Map<string, InMemoryCouponRedemption>();
  const orderItemCostSnapshotsByItemId = new Map<string, InMemoryOrderItemCostSnapshot>();
  const outboxEventsById = new Map<string, OutboxEventRecord>();
  const outboxReceiptsByKey = new Map<string, OutboxConsumerReceiptRecord>();
  const allOrderRefunds: AdminOrderRefundRecord[] = [];
  const stockReleaseCountByOrderId = new Map<string, number>();
  const couponReleaseCountByOrderId = new Map<string, number>();
  const orderLocks = new Map<string, Promise<void>>();

  const withOrderLock = async <T>(orderId: string, fn: () => Promise<T>): Promise<T> => {
    const prior = orderLocks.get(orderId) ?? Promise.resolve();
    let release!: () => void;
    const current = new Promise<void>((resolve) => {
      release = resolve;
    });
    const tail = prior.catch(() => undefined).then(() => current);
    orderLocks.set(orderId, tail);
    await prior.catch(() => undefined);
    try {
      return await fn();
    } finally {
      release();
      if (orderLocks.get(orderId) === tail) {
        orderLocks.delete(orderId);
      }
    }
  };

  const findCouponById = (couponId: string): CouponRecord | undefined => {
    for (const coupon of couponsByCode.values()) {
      if (coupon.id === couponId) return coupon;
    }
    return undefined;
  };

  const countActiveCustomerRedemptions = (couponId: string, customerId: string): number => {
    let count = 0;
    for (const r of couponRedemptionsByOrderId.values()) {
      if (
        r.couponId === couponId &&
        r.customerId === customerId &&
        (r.status === 'reserved' || r.status === 'committed')
      ) {
        count += 1;
      }
    }
    return count;
  };

  const enqueueOutboxEvent = (params: {
    aggregateType: 'order' | 'payment';
    aggregateId: string;
    eventType: OutboxEventType;
    dedupKey: string;
    payload: Record<string, unknown>;
    nowIso: string;
  }): boolean => {
    for (const existing of outboxEventsById.values()) {
      if (existing.dedupKey === params.dedupKey) {
        return false;
      }
    }
    const id = randomUUID();
    outboxEventsById.set(id, {
      id,
      aggregateType: params.aggregateType,
      aggregateId: params.aggregateId,
      eventType: params.eventType,
      dedupKey: params.dedupKey,
      payload: params.payload,
      status: 'pending',
      attempts: 0,
      maxAttempts: 5,
      availableAt: params.nowIso,
      leaseToken: null,
      lockedUntil: null,
      lastError: null,
      processedAt: null,
      createdAt: params.nowIso,
      updatedAt: params.nowIso,
    });
    return true;
  };

  const releaseOrderCouponRedemption = (orderId: string, nowIso: string): boolean => {
    const redemption = couponRedemptionsByOrderId.get(orderId);
    if (!redemption || redemption.status === 'released') {
      return false;
    }
    redemption.status = 'released';
    redemption.updatedAt = nowIso;
    const coupon = findCouponById(redemption.couponId);
    if (coupon) {
      if (coupon.currentGlobalUses <= 0) {
        throw new Error('Coupon currentGlobalUses check constraint violation (< 0).');
      }
      coupon.currentGlobalUses -= 1;
    }
    couponReleaseCountByOrderId.set(orderId, (couponReleaseCountByOrderId.get(orderId) ?? 0) + 1);
    return true;
  };

  const canReReserveCoupon = (orderId: string): boolean => {
    const redemption = couponRedemptionsByOrderId.get(orderId);
    if (!redemption || redemption.status !== 'released') return true;
    const coupon = findCouponById(redemption.couponId);
    if (!coupon || !coupon.active) return false;
    if (coupon.maxGlobalUses !== null && coupon.currentGlobalUses >= coupon.maxGlobalUses) {
      return false;
    }
    if (countActiveCustomerRedemptions(coupon.id, redemption.customerId) >= coupon.maxUsesPerCustomer) {
      return false;
    }
    return true;
  };

  const reReserveCoupon = (orderId: string, targetStatus: 'reserved' | 'committed', nowIso: string): void => {
    const redemption = couponRedemptionsByOrderId.get(orderId);
    if (!redemption || redemption.status !== 'released') return;
    const coupon = findCouponById(redemption.couponId)!;
    coupon.currentGlobalUses += 1;
    redemption.status = targetStatus;
    redemption.updatedAt = nowIso;
  };

  const commitOrderCouponRedemption = (orderId: string, nowIso: string): void => {
    const redemption = couponRedemptionsByOrderId.get(orderId);
    if (redemption && redemption.status === 'reserved') {
      redemption.status = 'committed';
      redemption.updatedAt = nowIso;
    }
  };

  let shippingServiceable = true;
  let codEligible = true;
  let sellerTaxConfig: SellerTaxConfig | null = {
    sellerState: 'Maharashtra',
    sellerGstin: '27AAACV1234F1Z5',
    taxInclusive: true,
  };

  let mockCreateOrderImpl:
    | ((input: CashfreeCreateOrderInput) => Promise<CashfreeCreateOrderResult>)
    | null = null;
  let mockFetchStatusImpl:
    | ((gatewayOrderRef: string) => Promise<CashfreePaymentStatusResult>)
    | null = null;

  const realCashfreeVerifier = new CashfreeHttpAdapter(env);

  const orderRepo: OrderRepositoryPort = {
    isConfigured: () => true,
    createOrderWithAtomicReservation: async (input: CreateOrderAtomicInput) => {
      // Phase A: verify ALL variant stock AND coupon capacity BEFORE mutating any state
      for (const item of input.items) {
        const prod = phase3.productsById.get(item.productId);
        const variant = prod?.variants.find((v) => v.id === item.variantId);
        if (!prod || prod.status !== 'published' || !variant || !variant.active) {
          throw new UnprocessableEntityError('Product or variant unavailable.', 'INVALID_VARIANT');
        }
        if (variant.stockQty < item.quantity) {
          throw new ConflictError(
            `Insufficient stock for ${prod.title} (${variant.size}).`,
            'INSUFFICIENT_STOCK',
            { availableQty: variant.stockQty, requestedQty: item.quantity }
          );
        }
      }

      const selectedCoupon = input.couponId ? findCouponById(input.couponId) : undefined;
      if (input.couponId) {
        if (!selectedCoupon || !selectedCoupon.active) {
          throw new ConflictError('Coupon is unavailable.', 'COUPON_LIMIT_EXCEEDED');
        }
        if (
          selectedCoupon.maxGlobalUses !== null &&
          selectedCoupon.currentGlobalUses >= selectedCoupon.maxGlobalUses
        ) {
          throw new ConflictError('Coupon global usage limit exceeded.', 'COUPON_LIMIT_EXCEEDED');
        }
        if (
          countActiveCustomerRedemptions(selectedCoupon.id, input.customerId) >=
          selectedCoupon.maxUsesPerCustomer
        ) {
          throw new ConflictError(
            'Coupon per-customer usage limit exceeded.',
            'COUPON_LIMIT_EXCEEDED'
          );
        }
      }

      // Phase B: decrement stock + record COGS + record coupon redemption atomically
      const now = new Date().toISOString();
      const orderId = randomUUID();
      const initialReservationStatus = input.paymentMethod === 'cod' ? 'committed' : 'reserved';

      for (const item of input.items) {
        const prod = phase3.productsById.get(item.productId)!;
        const variant = prod.variants.find((v) => v.id === item.variantId)!;
        variant.stockQty -= item.quantity;
      }

      if (selectedCoupon) {
        selectedCoupon.currentGlobalUses += 1;
        couponRedemptionsByOrderId.set(orderId, {
          id: randomUUID(),
          couponId: selectedCoupon.id,
          orderId,
          customerId: input.customerId,
          status: initialReservationStatus,
          createdAt: now,
          updatedAt: now,
        });
      }

      const orderItems = input.items.map((item) => {
        const orderItemId = randomUUID();
        const prod = phase3.productsById.get(item.productId)!;
        const rawCostInr = prod.cost_price_inr ?? prod.costPriceInr;
        orderItemCostSnapshotsByItemId.set(orderItemId, {
          id: randomUUID(),
          orderId,
          orderItemId,
          productId: item.productId,
          variantId: item.variantId,
          unitCostPaise:
            rawCostInr !== undefined && rawCostInr !== null ? inrToPaise(rawCostInr) : null,
          capturedAt: now,
        });
        return {
          id: orderItemId,
          orderId,
          ...item.snapshot,
        };
      });

      const record: OrderRecord = {
        id: orderId,
        orderNumber: input.orderNumber,
        gatewayOrderRef: input.gatewayOrderRef,
        customerId: input.customerId,
        orderStatus: input.orderStatus,
        paymentStatus: input.paymentStatus,
        paymentMethod: input.paymentMethod,
        estimatedDeliveryText: input.estimatedDeliveryText,
        trackingNumber: null,
        courierName: null,
        deliveryOtpStatus: 'unavailable',
        deliveryOtpVerifiedAt: null,
        invoiceNumber: null,
        invoiceIssuedAt: null,
        invoiceAvailable: false,
        expiresAt: input.expiresAt,
        shippingAddress: { ...input.shippingAddress },
        billing: { ...input.billing },
        items: orderItems,
        timeline: [...input.initialTimeline],
        reservationStatus: initialReservationStatus,
        createdAt: now,
        updatedAt: now,
      };
      ordersById.set(orderId, record);
      return structuredClone(record);
    },

    findByIdForCustomer: async (orderIdOrNumber, customerId) => {
      const cleaned = orderIdOrNumber.trim();
      for (const order of ordersById.values()) {
        if (
          order.customerId === customerId &&
          (order.id === cleaned || order.orderNumber === cleaned)
        ) {
          return structuredClone(order);
        }
      }
      return null;
    },

    findByIdInternal: async (orderId) => {
      const order = ordersById.get(orderId);
      return order ? structuredClone(order) : null;
    },

    findByGatewayOrderRef: async (gatewayOrderRef) => {
      for (const order of ordersById.values()) {
        if (order.gatewayOrderRef === gatewayOrderRef) {
          return structuredClone(order);
        }
      }
      return null;
    },

    listByCustomerId: async (customerId) =>
      Array.from(ordersById.values())
        .filter((o) => o.customerId === customerId)
        .map((o) => structuredClone(o)),

    updateOrderStateAndReservation: async (params) =>
      withOrderLock(params.orderId, async () => {
        const order = ordersById.get(params.orderId)!;
        const nowIso = new Date().toISOString();
        if (params.releaseReservedStock && order.reservationStatus !== 'released') {
          for (const item of order.items) {
            const prod = phase3.productsById.get(item.productId);
            const variant = prod?.variants.find((v) => v.id === item.variantId);
            if (variant) {
              variant.stockQty += item.quantity;
            }
          }
          stockReleaseCountByOrderId.set(
            order.id,
            (stockReleaseCountByOrderId.get(order.id) ?? 0) + 1
          );
          if (order.paymentStatus !== 'refunded') {
            releaseOrderCouponRedemption(order.id, nowIso);
          }
        }

        order.orderStatus = params.nextOrderStatus;
        order.paymentStatus = params.nextPaymentStatus;
        if (params.nextReservationStatus) {
          order.reservationStatus = params.nextReservationStatus;
        }
        if (params.invoiceNumber) {
          order.invoiceNumber = order.invoiceNumber ?? params.invoiceNumber;
          order.invoiceIssuedAt = order.invoiceIssuedAt ?? params.invoiceIssuedAt ?? nowIso;
          order.invoiceAvailable = true;
        }
        if (params.trackingEvent) {
          order.timeline = [
            ...order.timeline.filter((ev) => ev.key !== params.trackingEvent!.key),
            params.trackingEvent,
          ];
        }
        order.updatedAt = nowIso;
        return structuredClone(order);
      }),

    reReserveOrderForRetry: async (orderId) =>
      withOrderLock(orderId, async () => {
        const order = ordersById.get(orderId)!;
        const nowIso = new Date().toISOString();
        for (const item of order.items) {
          const prod = phase3.productsById.get(item.productId);
          const variant = prod?.variants.find((v) => v.id === item.variantId);
          if (
            !prod ||
            prod.status !== 'published' ||
            !variant ||
            !variant.active ||
            variant.stockQty < item.quantity
          ) {
            return { reserved: false, order: structuredClone(order) };
          }
        }
        if (!canReReserveCoupon(order.id)) {
          throw new ConflictError('Coupon usage limit has been exceeded.', 'COUPON_LIMIT_EXCEEDED');
        }
        for (const item of order.items) {
          const variant = phase3.productsById
            .get(item.productId)!
            .variants.find((v) => v.id === item.variantId)!;
          variant.stockQty -= item.quantity;
        }
        reReserveCoupon(order.id, 'reserved', nowIso);
        order.orderStatus = 'payment_pending';
        order.paymentStatus = 'pending';
        order.reservationStatus = 'reserved';
        order.updatedAt = nowIso;
        return { reserved: true, order: structuredClone(order) };
      }),

    listExpiredPendingPaymentOrders: async (nowIso) => {
      const nowMs = Date.parse(nowIso);
      return Array.from(ordersById.values())
        .filter(
          (o) =>
            o.paymentMethod === 'cashfree_online' &&
            o.orderStatus === 'payment_pending' &&
            o.paymentStatus === 'pending' &&
            Date.parse(o.expiresAt) <= nowMs
        )
        .map((o) => structuredClone(o));
    },

    expireOnlinePendingOrderAtomic: async (params) =>
      withOrderLock(params.orderId, async () => {
        const order = ordersById.get(params.orderId);
        if (
          !order ||
          order.paymentMethod !== 'cashfree_online' ||
          order.orderStatus !== 'payment_pending' ||
          order.paymentStatus !== 'pending' ||
          Date.parse(order.expiresAt) > Date.parse(params.nowIso)
        ) {
          return { expired: false, order: order ? structuredClone(order) : null };
        }

        if (order.reservationStatus === 'reserved') {
          for (const item of order.items) {
            const prod = phase3.productsById.get(item.productId);
            const variant = prod?.variants.find((v) => v.id === item.variantId);
            if (variant) variant.stockQty += item.quantity;
          }
          stockReleaseCountByOrderId.set(
            order.id,
            (stockReleaseCountByOrderId.get(order.id) ?? 0) + 1
          );
          releaseOrderCouponRedemption(order.id, params.nowIso);
        }

        order.orderStatus = 'failed';
        order.paymentStatus = 'failed';
        order.reservationStatus = 'released';
        order.timeline = [
          ...order.timeline.filter((ev) => ev.key !== params.trackingEvent.key),
          params.trackingEvent,
        ];
        order.updatedAt = params.nowIso;
        return { expired: true, order: structuredClone(order) };
      }),

    releaseCodOrderReservationsAtomic: async (params) =>
      withOrderLock(params.orderId, async () => {
        const order = ordersById.get(params.orderId)!;
        const nowIso = new Date().toISOString();
        if (
          order.paymentMethod !== 'cod' ||
          order.paymentStatus !== 'pending' ||
          order.reservationStatus === 'released'
        ) {
          return { released: false, order: structuredClone(order) };
        }

        for (const item of order.items) {
          const prod = phase3.productsById.get(item.productId);
          const variant = prod?.variants.find((v) => v.id === item.variantId);
          if (variant) variant.stockQty += item.quantity;
        }
        stockReleaseCountByOrderId.set(
          order.id,
          (stockReleaseCountByOrderId.get(order.id) ?? 0) + 1
        );
        releaseOrderCouponRedemption(order.id, nowIso);

        order.orderStatus = params.nextOrderStatus;
        order.reservationStatus = 'released';
        order.timeline = [
          ...order.timeline.filter((ev) => ev.key !== params.trackingEvent.key),
          params.trackingEvent,
        ];
        order.updatedAt = nowIso;
        return { released: true, order: structuredClone(order) };
      }),
  };

  const idempotencyRepo: IdempotencyRepositoryPort = {
    isConfigured: () => true,
    acquireOrReuseKey: async (customerId, key, requestHash): Promise<AcquireIdempotencyResult> => {
      const composite = `${customerId}::${key}`;
      const existing = idempotencyByKey.get(composite);
      if (!existing) {
        const now = new Date().toISOString();
        idempotencyByKey.set(composite, {
          id: randomUUID(),
          customerId,
          idempotencyKey: key,
          requestHash,
          status: 'in_progress',
          orderId: null,
          responsePayload: null,
          createdAt: now,
          updatedAt: now,
        });
        return { state: 'acquired' };
      }

      if (existing.requestHash !== requestHash) {
        return { state: 'conflict' };
      }
      if (existing.status === 'completed') {
        return { state: 'replay', record: structuredClone(existing) };
      }
      if (existing.status === 'failed') {
        existing.status = 'in_progress';
        existing.updatedAt = new Date().toISOString();
        return { state: 'acquired' };
      }
      return { state: 'in_progress' };
    },
    markCompleted: async (customerId, key, orderId, responsePayload) => {
      const rec = idempotencyByKey.get(`${customerId}::${key}`);
      if (rec) {
        rec.status = 'completed';
        rec.orderId = orderId;
        rec.responsePayload = responsePayload;
        rec.updatedAt = new Date().toISOString();
      }
    },
    markFailed: async (customerId, key) => {
      const rec = idempotencyByKey.get(`${customerId}::${key}`);
      if (rec && rec.status !== 'completed') {
        rec.status = 'failed';
        rec.updatedAt = new Date().toISOString();
      }
    },
  };

  const paymentRepo: PaymentRepositoryPort = {
    isConfigured: () => true,
    createTransaction: async (input: CreatePaymentTransactionInput) => {
      const now = new Date().toISOString();
      const tx: PaymentTransactionRecord = {
        id: randomUUID(),
        orderId: input.orderId,
        customerId: input.customerId,
        gatewayOrderRef: input.gatewayOrderRef,
        provider: input.provider,
        cfOrderId: input.cfOrderId ?? null,
        cfPaymentId: null,
        paymentSessionId: input.paymentSessionId ?? null,
        paymentGatewayUrl: input.paymentGatewayUrl ?? null,
        amountPaise: input.amountPaise,
        currency: input.currency,
        status: input.status,
        failureReason: null,
        signatureVerified: false,
        createdAt: now,
        updatedAt: now,
      };
      paymentTxById.set(tx.id, tx);
      return structuredClone(tx);
    },
    findLatestByOrderId: async (orderId) => {
      const matches = Array.from(paymentTxById.values()).filter((t) => t.orderId === orderId);
      const latest = matches[matches.length - 1];
      return latest ? structuredClone(latest) : null;
    },
    findByGatewayOrderRef: async (gatewayOrderRef) => {
      const matches = Array.from(paymentTxById.values()).filter(
        (t) => t.gatewayOrderRef === gatewayOrderRef
      );
      const latest = matches[matches.length - 1];
      return latest ? structuredClone(latest) : null;
    },
    updateTransaction: async (id, patch: UpdatePaymentTransactionPatch) => {
      const tx = paymentTxById.get(id);
      if (!tx) return null;
      Object.assign(tx, patch, { updatedAt: new Date().toISOString() });
      return structuredClone(tx);
    },
    recordWebhookEventIfNew: async (input: WebhookEventDedupeInput) => {
      const key = `${input.provider}::${input.eventKey}`;
      if (webhookEvents.has(key)) {
        return { inserted: false };
      }
      webhookEvents.add(key);
      return { inserted: true };
    },
    reconcileCashfreePaymentAtomic: async (
      input: ReconcileCashfreePaymentInput
    ): Promise<ReconcileCashfreePaymentResult<OrderRecord>> =>
      withOrderLock(input.orderId, async () => {
        const order = ordersById.get(input.orderId)!;
        if (order.paymentMethod !== 'cashfree_online') {
          throw new ConflictError(
            'Payment reconciliation is restricted to cashfree_online orders.',
            'INVALID_RECONCILIATION_STATE'
          );
        }

        const matches = Array.from(paymentTxById.values()).filter((t) => t.orderId === order.id);
        let latestTx = matches[matches.length - 1] ?? null;

        if (input.verifiedState === 'PENDING' || input.verifiedState === 'NOT_ATTEMPTED') {
          return {
            outcome: 'pending_no_op',
            order: structuredClone(order),
            paymentTransaction: latestTx ? structuredClone(latestTx) : null,
            outboxEventQueued: false,
          };
        }

        if (input.verifiedState === 'FAILED' || input.verifiedState === 'USER_DROPPED') {
          if (
            order.paymentStatus === 'paid' ||
            order.paymentStatus === 'refunded' ||
            order.orderStatus === 'confirmed' ||
            order.orderStatus === 'processing' ||
            order.orderStatus === 'packed' ||
            order.orderStatus === 'shipped' ||
            order.orderStatus === 'out_for_delivery' ||
            order.orderStatus === 'delivered' ||
            order.orderStatus === 'returned' ||
            order.orderStatus === 'refunded'
          ) {
            return {
              outcome: 'already_reconciled',
              order: structuredClone(order),
              paymentTransaction: latestTx ? structuredClone(latestTx) : null,
              outboxEventQueued: false,
            };
          }

          if (order.reservationStatus === 'reserved') {
            for (const item of order.items) {
              const prod = phase3.productsById.get(item.productId);
              const variant = prod?.variants.find((v) => v.id === item.variantId);
              if (variant) variant.stockQty += item.quantity;
            }
            stockReleaseCountByOrderId.set(
              order.id,
              (stockReleaseCountByOrderId.get(order.id) ?? 0) + 1
            );
            releaseOrderCouponRedemption(order.id, input.reconciledAtIso);
          }

          if (order.orderStatus === 'payment_pending') {
            order.orderStatus = 'failed';
          }
          order.paymentStatus = 'failed';
          order.reservationStatus = 'released';
          order.updatedAt = input.reconciledAtIso;

          if (latestTx) {
            latestTx.cfPaymentId = input.cfPaymentId ?? latestTx.cfPaymentId;
            latestTx.status = 'failed';
            latestTx.failureReason = input.failureReason ?? 'Payment failed or dropped by customer.';
            latestTx.signatureVerified = latestTx.signatureVerified || input.fromWebhook;
            latestTx.updatedAt = input.reconciledAtIso;
          }

          return {
            outcome: 'failed',
            order: structuredClone(order),
            paymentTransaction: latestTx ? structuredClone(latestTx) : null,
            outboxEventQueued: false,
          };
        }

        // verifiedState === 'PAID'
        // Outcome 1: Already paid
        if (order.paymentStatus === 'paid') {
          const alreadySeenPaymentId =
            !input.cfPaymentId ||
            matches.some((t) => t.status === 'paid' && t.cfPaymentId === input.cfPaymentId);

          if (!alreadySeenPaymentId && input.cfPaymentId) {
            const paidWithDiffId = matches.some(
              (t) => t.status === 'paid' && t.cfPaymentId && t.cfPaymentId !== input.cfPaymentId
            );
            if (paidWithDiffId) {
              const dupTx: PaymentTransactionRecord = {
                id: randomUUID(),
                orderId: order.id,
                customerId: order.customerId,
                gatewayOrderRef: order.gatewayOrderRef,
                provider: 'cashfree',
                cfOrderId: input.cfOrderId,
                cfPaymentId: input.cfPaymentId,
                paymentSessionId: null,
                paymentGatewayUrl: null,
                amountPaise: input.amountPaise,
                currency: 'INR',
                status: 'paid',
                failureReason: null,
                signatureVerified: input.fromWebhook,
                createdAt: input.reconciledAtIso,
                updatedAt: input.reconciledAtIso,
              };
              paymentTxById.set(dupTx.id, dupTx);
              const queued = enqueueOutboxEvent({
                aggregateType: 'payment',
                aggregateId: order.id,
                eventType: 'duplicate_payment_refund_required',
                dedupKey: `duplicate_payment_refund_required:${input.cfPaymentId}`,
                payload: {
                  orderId: order.id,
                  orderNumber: order.orderNumber,
                  customerId: order.customerId,
                  gatewayOrderRef: order.gatewayOrderRef,
                  cfPaymentId: input.cfPaymentId,
                  amountPaise: input.amountPaise,
                  reason: 'Duplicate Cashfree payment captured for an already-paid order.',
                },
                nowIso: input.reconciledAtIso,
              });
              return {
                outcome: 'refund_required',
                order: structuredClone(order),
                paymentTransaction: structuredClone(dupTx),
                outboxEventQueued: queued,
              };
            }
          }

          if (latestTx && latestTx.status !== 'paid') {
            latestTx.cfOrderId = input.cfOrderId ?? latestTx.cfOrderId;
            latestTx.cfPaymentId = input.cfPaymentId ?? latestTx.cfPaymentId;
            latestTx.status = 'paid';
            latestTx.signatureVerified = latestTx.signatureVerified || input.fromWebhook;
            latestTx.updatedAt = input.reconciledAtIso;
          }

          return {
            outcome: 'already_reconciled',
            order: structuredClone(order),
            paymentTransaction: latestTx ? structuredClone(latestTx) : null,
            outboxEventQueued: false,
          };
        }

        // Outcome 4: Late Cashfree success after explicit cancellation
        if (order.orderStatus === 'cancelled') {
          order.paymentStatus = 'paid';
          order.invoiceAvailable = false;
          order.invoiceNumber = null;
          order.invoiceIssuedAt = null;
          order.reservationStatus = 'released';
          order.timeline = [
            ...order.timeline,
            {
              key: 'payment_confirmed',
              label: 'Late Payment Captured (Refund Required)',
              status: 'completed',
              timestamp: input.reconciledAtIso,
              description:
                'Cashfree payment succeeded after explicit order cancellation; refund queued for Phase 5.',
              locationOrHub: 'Cashfree PG',
            },
          ];
          order.updatedAt = input.reconciledAtIso;

          if (latestTx) {
            latestTx.cfOrderId = input.cfOrderId ?? latestTx.cfOrderId;
            latestTx.cfPaymentId = input.cfPaymentId ?? latestTx.cfPaymentId;
            latestTx.status = 'paid';
            latestTx.failureReason = null;
            latestTx.signatureVerified = latestTx.signatureVerified || input.fromWebhook;
            latestTx.updatedAt = input.reconciledAtIso;
          }

          const queued = enqueueOutboxEvent({
            aggregateType: 'order',
            aggregateId: order.id,
            eventType: 'order_refund_required',
            dedupKey: `order_refund_required:${order.id}`,
            payload: {
              orderId: order.id,
              orderNumber: order.orderNumber,
              customerId: order.customerId,
              gatewayOrderRef: order.gatewayOrderRef,
              cfPaymentId: input.cfPaymentId,
              amountPaise: input.amountPaise,
              reason: 'Payment captured after explicit order cancellation.',
            },
            nowIso: input.reconciledAtIso,
          });

          return {
            outcome: 'refund_required',
            order: structuredClone(order),
            paymentTransaction: latestTx ? structuredClone(latestTx) : null,
            outboxEventQueued: queued,
          };
        }

        // Outcome 2: Active online reservation
        if (
          order.orderStatus === 'payment_pending' &&
          order.paymentStatus === 'pending' &&
          order.reservationStatus === 'reserved'
        ) {
          commitOrderCouponRedemption(order.id, input.reconciledAtIso);
          order.orderStatus = 'confirmed';
          order.paymentStatus = 'paid';
          order.reservationStatus = 'committed';
          order.invoiceNumber = order.invoiceNumber ?? input.invoiceNumber;
          order.invoiceIssuedAt = order.invoiceIssuedAt ?? input.reconciledAtIso;
          order.invoiceAvailable = true;
          if (input.trackingEvent) {
            order.timeline = [
              ...order.timeline.filter((ev) => ev.key !== input.trackingEvent!.key),
              input.trackingEvent,
            ];
          }
          order.updatedAt = input.reconciledAtIso;

          if (latestTx) {
            latestTx.cfOrderId = input.cfOrderId ?? latestTx.cfOrderId;
            latestTx.cfPaymentId = input.cfPaymentId ?? latestTx.cfPaymentId;
            latestTx.status = 'paid';
            latestTx.failureReason = null;
            latestTx.signatureVerified = latestTx.signatureVerified || input.fromWebhook;
            latestTx.updatedAt = input.reconciledAtIso;
          }

          const queued = enqueueOutboxEvent({
            aggregateType: 'order',
            aggregateId: order.id,
            eventType: 'order_confirmed',
            dedupKey: `order_confirmed:${order.id}`,
            payload: {
              orderId: order.id,
              orderNumber: order.orderNumber,
              customerId: order.customerId,
              invoiceNumber: order.invoiceNumber,
              amountPaise: order.billing.finalPayablePaise,
            },
            nowIso: input.reconciledAtIso,
          });

          return {
            outcome: 'confirmed',
            order: structuredClone(order),
            paymentTransaction: latestTx ? structuredClone(latestTx) : null,
            outboxEventQueued: queued,
          };
        }

        // Outcome 3: Late Cashfree success after expiry or prior failure (`reservationStatus === 'released'`)
        let canReserveAll = true;
        for (const item of order.items) {
          const prod = phase3.productsById.get(item.productId);
          const variant = prod?.variants.find((v) => v.id === item.variantId);
          if (
            !prod ||
            prod.status !== 'published' ||
            !variant ||
            !variant.active ||
            variant.stockQty < item.quantity
          ) {
            canReserveAll = false;
            break;
          }
        }
        const couponAvailable = canReReserveCoupon(order.id);

        if (!canReserveAll || !couponAvailable) {
          order.orderStatus = 'cancelled';
          order.paymentStatus = 'paid';
          order.reservationStatus = 'released';
          order.invoiceAvailable = false;
          order.invoiceNumber = null;
          order.invoiceIssuedAt = null;
          order.timeline = [
            ...order.timeline,
            {
              key: 'payment_confirmed',
              label: 'Late Payment Captured (Refund Required)',
              status: 'completed',
              timestamp: input.reconciledAtIso,
              description: !canReserveAll
                ? 'Delayed Cashfree payment captured after stock depletion; refund queued for Phase 5.'
                : 'Delayed Cashfree payment captured after coupon capacity exhaustion; refund queued for Phase 5.',
              locationOrHub: 'Cashfree PG',
            },
          ];
          order.updatedAt = input.reconciledAtIso;

          if (latestTx) {
            latestTx.cfOrderId = input.cfOrderId ?? latestTx.cfOrderId;
            latestTx.cfPaymentId = input.cfPaymentId ?? latestTx.cfPaymentId;
            latestTx.status = 'paid';
            latestTx.failureReason = null;
            latestTx.signatureVerified = latestTx.signatureVerified || input.fromWebhook;
            latestTx.updatedAt = input.reconciledAtIso;
          }

          const queued = enqueueOutboxEvent({
            aggregateType: 'order',
            aggregateId: order.id,
            eventType: 'order_refund_required',
            dedupKey: `order_refund_required:${order.id}`,
            payload: {
              orderId: order.id,
              orderNumber: order.orderNumber,
              customerId: order.customerId,
              gatewayOrderRef: order.gatewayOrderRef,
              cfPaymentId: input.cfPaymentId,
              amountPaise: input.amountPaise,
              reason: !canReserveAll ? 'insufficient_stock_on_delayed_payment' : 'coupon_limit_exceeded_on_delayed_payment',
            },
            nowIso: input.reconciledAtIso,
          });

          return {
            outcome: 'refund_required',
            order: structuredClone(order),
            paymentTransaction: latestTx ? structuredClone(latestTx) : null,
            outboxEventQueued: queued,
          };
        }

        // Outcome 3a: Both stock and coupon available -> re-reserve & confirm
        for (const item of order.items) {
          const variant = phase3.productsById
            .get(item.productId)!
            .variants.find((v) => v.id === item.variantId)!;
          variant.stockQty -= item.quantity;
        }
        reReserveCoupon(order.id, 'committed', input.reconciledAtIso);

        order.orderStatus = 'confirmed';
        order.paymentStatus = 'paid';
        order.reservationStatus = 'committed';
        order.invoiceNumber = order.invoiceNumber ?? input.invoiceNumber;
        order.invoiceIssuedAt = order.invoiceIssuedAt ?? input.reconciledAtIso;
        order.invoiceAvailable = true;
        if (input.trackingEvent) {
          order.timeline = [
            ...order.timeline.filter((ev) => ev.key !== input.trackingEvent!.key),
            input.trackingEvent,
          ];
        }
        order.updatedAt = input.reconciledAtIso;

        if (latestTx) {
          latestTx.cfOrderId = input.cfOrderId ?? latestTx.cfOrderId;
          latestTx.cfPaymentId = input.cfPaymentId ?? latestTx.cfPaymentId;
          latestTx.status = 'paid';
          latestTx.failureReason = null;
          latestTx.signatureVerified = latestTx.signatureVerified || input.fromWebhook;
          latestTx.updatedAt = input.reconciledAtIso;
        }

        const queued = enqueueOutboxEvent({
          aggregateType: 'order',
          aggregateId: order.id,
          eventType: 'order_confirmed',
          dedupKey: `order_confirmed:${order.id}`,
          payload: {
            orderId: order.id,
            orderNumber: order.orderNumber,
            customerId: order.customerId,
            invoiceNumber: order.invoiceNumber,
            amountPaise: order.billing.finalPayablePaise,
          },
          nowIso: input.reconciledAtIso,
        });

        return {
          outcome: 'confirmed',
          order: structuredClone(order),
          paymentTransaction: latestTx ? structuredClone(latestTx) : null,
          outboxEventQueued: queued,
        };
      }),
    reconcileOrderRefundSettlementAtomic: async (
      input: ReconcileOrderRefundSettlementInput
    ): Promise<ReconcileOrderRefundSettlementResult<OrderRecord>> => {
      const refund = allOrderRefunds.find((r) => r.refundId === input.refundId);
      if (!refund) {
        throw new NotFoundError(`Referenced order refund "${input.refundId}" was not found.`);
      }

      return withOrderLock(refund.orderId, async () => {
        const order = ordersById.get(refund.orderId);
        if (!order || order.gatewayOrderRef !== input.gatewayOrderRef) {
          throw new NotFoundError('Referenced gateway order for refund settlement was not found.');
        }

        if (refund.amountPaise !== input.amountPaise) {
          throw new UnprocessableEntityError(
            `Cashfree refund amount ${input.amountPaise} paise mismatches recorded ${refund.amountPaise} paise.`,
            'PAYMENT_AMOUNT_MISMATCH'
          );
        }

        if (refund.status === 'completed') {
          return {
            settled: false,
            replayed: true,
            refundStatus: 'completed',
            order: structuredClone(order),
          };
        }

        if (input.refundStatus === 'SUCCESS') {
          refund.status = 'completed';
          if (input.cfRefundId) {
            refund.cfRefundId = input.cfRefundId;
          }
          order.paymentStatus = 'refunded';
          const latestTx = Array.from(paymentTxById.values()).find((t) => t.orderId === order.id);
          if (latestTx) {
            latestTx.status = 'refunded';
            latestTx.updatedAt = input.settledAtIst;
          }
        } else {
          refund.status = 'failed';
          if (input.cfRefundId) {
            refund.cfRefundId = input.cfRefundId;
          }
          if (order.paymentStatus === 'refund_initiated' || order.paymentStatus === 'paid') {
            order.paymentStatus = 'refund_required';
          }
        }

        if (input.trackingEvent) {
          order.timeline = [
            ...(order.timeline ?? []).filter((ev) => ev.key !== input.trackingEvent!.key),
            input.trackingEvent,
          ];
        }
        order.updatedAt = input.settledAtIst;

        return {
          settled: true,
          replayed: false,
          refundStatus: refund.status,
          order: structuredClone(order),
        };
      });
    },
  };

  const paymentProvider: PaymentProviderPort = {
    isConfigured: () => env.cashfree.configured,
    createGatewayOrder: async (input) => {
      if (mockCreateOrderImpl) {
        return mockCreateOrderImpl(input);
      }
      return {
        cfOrderId: `cf_${randomUUID().slice(0, 8)}`,
        gatewayOrderRef: input.gatewayOrderRef,
        paymentSessionId: `session_${randomUUID().replace(/-/g, '')}`,
        paymentGatewayUrl: null,
        orderStatus: 'ACTIVE',
      };
    },
    fetchOrderPaymentStatus: async (gatewayOrderRef) => {
      if (mockFetchStatusImpl) {
        return mockFetchStatusImpl(gatewayOrderRef);
      }
      const order = await orderRepo.findByGatewayOrderRef(gatewayOrderRef);
      return {
        gatewayOrderRef,
        cfOrderId: 'cf_default',
        cfPaymentId: 'pay_default',
        orderAmountPaise: order?.billing.finalPayablePaise ?? 0,
        orderCurrency: 'INR',
        paymentStatus: 'PAID',
      };
    },
    verifyWebhookSignature: (params) => realCashfreeVerifier.verifyWebhookSignature(params),
  };

  const shippingProvider: ShippingProviderPort = {
    isConfigured: () => true,
    calculateShippingQuote: async (input) => {
      if (!shippingServiceable) {
        return {
          serviceable: false,
          deliveryFeePaise: 0,
          packagingFeePaise: 0,
          otherChargesPaise: 0,
          deliveryMethodLabel: 'Unavailable',
          estimatedDispatchText: 'Unserviceable',
          unavailableReason: `PIN ${input.destinationPinCode} is not serviceable.`,
        };
      }
      return {
        serviceable: true,
        deliveryFeePaise: input.subtotalPaise >= 1_500_000 ? 0 : 19_900, // Free >= INR 15,000, else INR 199
        packagingFeePaise: 4_900, // INR 49
        otherChargesPaise: 0,
        deliveryMethodLabel: 'Shiprocket Express Courier',
        estimatedDispatchText: 'Dispatched within 24 hours (IST)',
        courierName: 'BlueDart Air',
      };
    },
    checkCodServiceability: async (_pin, payablePaise) => {
      if (!codEligible || payablePaise > 2_500_000) {
        return { eligible: false, reason: 'COD unavailable for this order amount or PIN.' };
      }
      return { eligible: true, maxCodPayablePaise: 2_500_000 };
    },
  };

  const taxRepo: ProductTaxRepositoryPort = {
    isConfigured: () => sellerTaxConfig !== null,
    getSellerTaxConfig: async () => sellerTaxConfig,
    getTaxRulesForProducts: async (productIds) => {
      const map = new Map<string, ProductTaxRule>();
      for (const pid of productIds) {
        const rule = taxRulesByProductId.get(pid);
        if (rule) map.set(pid, rule);
      }
      return map;
    },
  };

  const couponRepo: CouponRepositoryPort = {
    isConfigured: () => true,
    findByCode: async (code) => couponsByCode.get(code.trim().toUpperCase()) ?? null,
    countCustomerRedemptions: async (couponId, customerId) =>
      countActiveCustomerRedemptions(couponId, customerId),
  };

  const outboxRepo: OutboxRepositoryPort = {
    isConfigured: () => true,
    claimEvents: async ({ limit, leaseSeconds, nowIso }) => {
      const now = nowIso ?? new Date().toISOString();
      const nowMs = Date.parse(now);
      const lockedUntil = new Date(nowMs + leaseSeconds * 1000).toISOString();
      const candidates = Array.from(outboxEventsById.values())
        .filter(
          (ev) =>
            (ev.status === 'pending' && Date.parse(ev.availableAt) <= nowMs) ||
            (ev.status === 'processing' &&
              ev.lockedUntil !== null &&
              Date.parse(ev.lockedUntil) <= nowMs)
        )
        .sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt))
        .slice(0, limit);

      const claimed: OutboxEventRecord[] = [];
      for (const ev of candidates) {
        ev.status = 'processing';
        ev.attempts += 1;
        ev.leaseToken = randomUUID();
        ev.lockedUntil = lockedUntil;
        ev.updatedAt = now;
        claimed.push(structuredClone(ev));
      }
      return claimed;
    },
    completeEvent: async ({ eventId, leaseToken, nowIso }) => {
      const ev = outboxEventsById.get(eventId);
      if (!ev || ev.status !== 'processing' || ev.leaseToken !== leaseToken) {
        return false;
      }
      const now = nowIso ?? new Date().toISOString();
      ev.status = 'processed';
      ev.leaseToken = null;
      ev.lockedUntil = null;
      ev.processedAt = now;
      ev.updatedAt = now;
      return true;
    },
    failEvent: async ({ eventId, leaseToken, errorMessage, nextAvailableAtIso, nowIso }) => {
      const ev = outboxEventsById.get(eventId);
      if (!ev || ev.status !== 'processing' || ev.leaseToken !== leaseToken) {
        return { status: (ev?.status ?? 'pending') as OutboxEventStatus, attempts: ev?.attempts ?? 0 };
      }
      const now = nowIso ?? new Date().toISOString();
      ev.leaseToken = null;
      ev.lockedUntil = null;
      ev.lastError = errorMessage;
      ev.updatedAt = now;
      if (ev.attempts >= ev.maxAttempts) {
        ev.status = 'dead_letter';
      } else {
        ev.status = 'pending';
        ev.availableAt = nextAvailableAtIso;
      }
      return { status: ev.status, attempts: ev.attempts };
    },
    deferEvent: async ({ eventId, leaseToken, nextAvailableAtIso, nowIso }) => {
      const ev = outboxEventsById.get(eventId);
      if (!ev || ev.status !== 'processing' || ev.leaseToken !== leaseToken) {
        return false;
      }
      const now = nowIso ?? new Date().toISOString();
      ev.status = 'pending';
      ev.leaseToken = null;
      ev.lockedUntil = null;
      ev.availableAt = nextAvailableAtIso;
      ev.attempts = Math.max(0, ev.attempts - 1);
      ev.updatedAt = now;
      return true;
    },
    hasConsumerReceipt: async (consumerName, dedupKey) =>
      outboxReceiptsByKey.has(`${consumerName}::${dedupKey}`),
    recordConsumerReceipt: async ({ consumerName, dedupKey, eventId, providerRef, processedAtIso }) => {
      const key = `${consumerName}::${dedupKey}`;
      if (outboxReceiptsByKey.has(key)) {
        return { inserted: false };
      }
      outboxReceiptsByKey.set(key, {
        id: randomUUID(),
        consumerName,
        dedupKey,
        eventId: eventId ?? null,
        providerRef: providerRef ?? null,
        processedAt: processedAtIso ?? new Date().toISOString(),
      });
      return { inserted: true };
    },
  };

  const seedDefaultTaxAndCoupons = () => {
    taxRulesByProductId.set('prod-vdy-01', {
      productId: 'prod-vdy-01',
      hsnCode: '620111',
      gstRatePercent: 12,
      weightGrams: 1200,
    });
    taxRulesByProductId.set('prod-vdy-02', {
      productId: 'prod-vdy-02',
      hsnCode: '611020',
      gstRatePercent: 5,
      weightGrams: 450,
    });

    couponsByCode.set('ATELIER10', {
      id: 'cpn-atelier10',
      code: 'ATELIER10',
      discountType: 'percent',
      discountValue: 10,
      maxDiscountInr: 3000,
      minOrderSubtotalInr: 5000,
      active: true,
      startsAt: null,
      expiresAt: '2099-12-31T23:59:59.000Z',
      maxGlobalUses: 1000,
      currentGlobalUses: 0,
      maxUsesPerCustomer: 1,
    });
  };

  return {
    deps: {
      orderRepo,
      idempotencyRepo,
      paymentRepo,
      paymentProvider,
      shippingProvider,
      taxRepo,
      couponRepo,
      outboxRepo,
    },
    ordersById,
    idempotencyByKey,
    paymentTxById,
    webhookEvents,
    taxRulesByProductId,
    couponsByCode,
    couponRedemptionsByOrderId,
    orderItemCostSnapshotsByItemId,
    outboxEventsById,
    outboxReceiptsByKey,
    allOrderRefunds,
    sellerTaxConfig,
    stockReleaseCountByOrderId,
    couponReleaseCountByOrderId,
    setShippingServiceable: (val) => {
      shippingServiceable = val;
    },
    setCodEligible: (val) => {
      codEligible = val;
    },
    setMockCreateOrderImpl: (fn) => {
      mockCreateOrderImpl = fn;
    },
    setMockFetchStatusImpl: (fn) => {
      mockFetchStatusImpl = fn;
    },
    seedDefaultTaxAndCoupons,
  };
}
