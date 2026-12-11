import { randomUUID } from 'node:crypto';
import type { AppEnv } from '../../src/config/env.js';
import type { CouponRepositoryPort } from '../../src/modules/checkout/ports.js';
import type { CouponRecord } from '../../src/modules/checkout/types.js';
import type { ProductTaxRepositoryPort } from '../../src/modules/gst/ports.js';
import type { ProductTaxRule, SellerTaxConfig } from '../../src/modules/gst/types.js';
import type {
  AcquireIdempotencyResult,
  CreateOrderAtomicInput,
  IdempotencyRepositoryPort,
  OrderRepositoryPort,
} from '../../src/modules/orders/ports.js';
import type { IdempotencyRecord, OrderRecord } from '../../src/modules/orders/types.js';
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
  WebhookEventDedupeInput,
} from '../../src/modules/payments/types.js';
import type { ShippingProviderPort } from '../../src/modules/shipping/ports.js';
import type { Phase4Dependencies } from '../../src/routes/index.js';
import { ConflictError } from '../../src/utils/errors.js';
import type { InMemoryPhase3Harness } from './inMemoryPhase3Deps.js';

export interface InMemoryPhase4Harness {
  deps: Phase4Dependencies;
  ordersById: Map<string, OrderRecord>;
  idempotencyByKey: Map<string, IdempotencyRecord>;
  paymentTxById: Map<string, PaymentTransactionRecord>;
  webhookEvents: Set<string>;
  taxRulesByProductId: Map<string, ProductTaxRule>;
  couponsByCode: Map<string, CouponRecord>;
  sellerTaxConfig: SellerTaxConfig | null;
  stockReleaseCountByOrderId: Map<string, number>;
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
  const stockReleaseCountByOrderId = new Map<string, number>();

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
      // Phase A: verify ALL variant stock BEFORE mutating any variant (transactional rollback behavior)
      for (const item of input.items) {
        const prod = phase3.productsById.get(item.productId);
        const variant = prod?.variants.find((v) => v.id === item.variantId);
        if (!prod || prod.status !== 'published' || !variant || !variant.active) {
          throw new ConflictError('Product or variant unavailable.', 'VARIANT_UNAVAILABLE');
        }
        if (variant.stockQty < item.quantity) {
          throw new ConflictError(
            `Insufficient stock for ${prod.title} (${variant.size}).`,
            'INSUFFICIENT_STOCK',
            { availableQty: variant.stockQty, requestedQty: item.quantity }
          );
        }
      }

      // Phase B: decrement atomically
      for (const item of input.items) {
        const prod = phase3.productsById.get(item.productId)!;
        const variant = prod.variants.find((v) => v.id === item.variantId)!;
        variant.stockQty -= item.quantity;
      }

      if (input.couponId) {
        for (const coupon of couponsByCode.values()) {
          if (coupon.id === input.couponId) {
            coupon.currentGlobalUses += 1;
          }
        }
      }

      const now = new Date().toISOString();
      const orderId = randomUUID();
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
        items: input.items.map((item) => ({
          id: randomUUID(),
          orderId,
          ...item.snapshot,
        })),
        timeline: [...input.initialTimeline],
        reservationStatus: 'reserved',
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

    updateOrderStateAndReservation: async (params) => {
      const order = ordersById.get(params.orderId)!;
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
      }

      order.orderStatus = params.nextOrderStatus;
      order.paymentStatus = params.nextPaymentStatus;
      if (params.nextReservationStatus) {
        order.reservationStatus = params.nextReservationStatus;
      }
      if (params.invoiceNumber) {
        order.invoiceNumber = params.invoiceNumber;
        order.invoiceIssuedAt = params.invoiceIssuedAt ?? new Date().toISOString();
        order.invoiceAvailable = true;
      }
      if (params.trackingEvent) {
        order.timeline = [
          ...order.timeline.filter((ev) => ev.key !== params.trackingEvent!.key),
          params.trackingEvent,
        ];
      }
      order.updatedAt = new Date().toISOString();
      return structuredClone(order);
    },

    tryReReserveAndConfirmDelayedPayment: async (params) => {
      const order = ordersById.get(params.orderId)!;
      let canReserveAll = true;

      for (const item of order.items) {
        const prod = phase3.productsById.get(item.productId);
        const variant = prod?.variants.find((v) => v.id === item.variantId);
        if (!prod || prod.status !== 'published' || !variant || !variant.active || variant.stockQty < item.quantity) {
          canReserveAll = false;
          break;
        }
      }

      if (!canReserveAll) {
        order.paymentStatus = 'refund_required';
        order.updatedAt = new Date().toISOString();
        return { reReserved: false, order: structuredClone(order) };
      }

      for (const item of order.items) {
        const variant = phase3.productsById
          .get(item.productId)!
          .variants.find((v) => v.id === item.variantId)!;
        variant.stockQty -= item.quantity;
      }

      order.orderStatus = 'confirmed';
      order.paymentStatus = 'paid';
      order.reservationStatus = 'committed';
      order.invoiceNumber = params.invoiceNumber;
      order.invoiceIssuedAt = params.invoiceIssuedAt;
      order.invoiceAvailable = true;
      order.timeline = [
        ...order.timeline.filter((ev) => ev.key !== params.trackingEvent.key),
        params.trackingEvent,
      ];
      order.updatedAt = new Date().toISOString();
      return { reReserved: true, order: structuredClone(order) };
    },

    reReserveOrderForRetry: async (orderId) => {
      const order = ordersById.get(orderId)!;
      for (const item of order.items) {
        const prod = phase3.productsById.get(item.productId);
        const variant = prod?.variants.find((v) => v.id === item.variantId);
        if (!prod || prod.status !== 'published' || !variant || !variant.active || variant.stockQty < item.quantity) {
          return { reserved: false, order: structuredClone(order) };
        }
      }
      for (const item of order.items) {
        const variant = phase3.productsById
          .get(item.productId)!
          .variants.find((v) => v.id === item.variantId)!;
        variant.stockQty -= item.quantity;
      }
      order.orderStatus = 'payment_pending';
      order.paymentStatus = 'pending';
      order.reservationStatus = 'reserved';
      order.updatedAt = new Date().toISOString();
      return { reserved: true, order: structuredClone(order) };
    },

    listExpiredPendingPaymentOrders: async (nowIso) => {
      const nowMs = Date.parse(nowIso);
      return Array.from(ordersById.values())
        .filter(
          (o) =>
            o.orderStatus === 'payment_pending' &&
            o.paymentStatus === 'pending' &&
            Date.parse(o.expiresAt) <= nowMs
        )
        .map((o) => structuredClone(o));
    },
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
    countCustomerRedemptions: async (couponId, customerId) => {
      let count = 0;
      for (const order of ordersById.values()) {
        const code = order.billing.couponCode;
        if (order.customerId === customerId && code) {
          const coupon = couponsByCode.get(code);
          if (coupon?.id === couponId && order.orderStatus !== 'failed') {
            count += 1;
          }
        }
      }
      return count;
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
    },
    ordersById,
    idempotencyByKey,
    paymentTxById,
    webhookEvents,
    taxRulesByProductId,
    couponsByCode,
    sellerTaxConfig,
    stockReleaseCountByOrderId,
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
