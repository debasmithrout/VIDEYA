import type { PaginationMeta } from '../../utils/response.js';
import {
  ConflictError,
  NotFoundError,
  ServiceUnavailableError,
} from '../../utils/errors.js';
import { paiseToRoundedInr } from '../gst/service.js';
import type { ReviewsRepositoryPort } from '../reviews/ports.js';
import type { TransactionalEmailService } from '../notifications/transactionalEmailService.js';
import { buildOrderInvoiceDtoForDocument, generateGstInvoicePdfBuffer } from './invoicePdf.js';
import type { OrderRepositoryPort } from './ports.js';
import {
  assertValidOrderTransition,
  mapInternalToCustomerOrderStatus,
  mapOrderPaymentStatusForCustomer,
} from './stateMachine.js';
import type {
  CustomerOrderDto,
  OrderInvoiceSummaryDto,
  OrderRecord,
  OrderTrackingStageDto,
  OrderTrackingStageKey,
} from './types.js';

const CANONICAL_STAGES: Array<{
  key: OrderTrackingStageKey;
  label: string;
  fallbackDesc: string;
}> = [
  { key: 'order_placed', label: 'Order Placed', fallbackDesc: 'Order received.' },
  {
    key: 'payment_confirmed',
    label: 'Payment Confirmed',
    fallbackDesc: 'Awaiting server-verified payment confirmation.',
  },
  { key: 'processing', label: 'Processing', fallbackDesc: 'Atelier garment prep & QC.' },
  { key: 'packed', label: 'Packed', fallbackDesc: 'Sealed packaging & invoice enclosure.' },
  { key: 'shipped', label: 'Shipped', fallbackDesc: 'Courier pickup & AWB tracking.' },
  { key: 'out_for_delivery', label: 'Out for Delivery', fallbackDesc: 'Assigned for delivery.' },
  { key: 'delivered', label: 'Delivered', fallbackDesc: 'Awaiting delivery verification.' },
];

export function normalizeOrderTimeline(events: OrderTrackingStageDto[]): OrderTrackingStageDto[] {
  const byKey = new Map(events.map((ev) => [ev.key, ev]));
  return CANONICAL_STAGES.map((stage) => {
    const found = byKey.get(stage.key);
    if (found) return found;
    return {
      key: stage.key,
      label: stage.label,
      status: 'upcoming',
      timestamp: null,
      description: stage.fallbackDesc,
      locationOrHub: null,
    };
  });
}

/**
 * Maps internal order snapshot to customer-safe Order DTO matching `apps/customer/src/types/account.ts`.
 * Confidential admin fields (`cost_price_inr`, internal notes) never exist here.
 */
export function toCustomerOrderDto(
  record: OrderRecord,
  reviewIdByOrderItemId: Record<string, string> = {}
): CustomerOrderDto {
  const customerOrderStatus = mapInternalToCustomerOrderStatus(record.orderStatus);
  return {
    id: record.id,
    orderNumber: record.orderNumber,
    orderDate: record.createdAt,
    orderStatus: customerOrderStatus,
    paymentStatus: mapOrderPaymentStatusForCustomer(record.paymentStatus),
    paymentMethod:
      record.paymentMethod === 'cashfree_online'
        ? 'Online Payment (Cashfree)'
        : 'Cash on Delivery (COD)',
    estimatedDeliveryText: record.estimatedDeliveryText,
    trackingNumber: record.trackingNumber,
    courierName: record.courierName,
    deliveryOtpStatus: record.deliveryOtpStatus,
    deliveryOtpVerifiedAt: record.deliveryOtpVerifiedAt,
    shippingAddress: record.shippingAddress,
    billing: {
      productSubtotalInr: paiseToRoundedInr(record.billing.productSubtotalPaise),
      productDiscountInr: paiseToRoundedInr(record.billing.productDiscountPaise),
      couponCode: record.billing.couponCode,
      couponDiscountInr: paiseToRoundedInr(record.billing.couponDiscountPaise),
      deliveryFeeInr: paiseToRoundedInr(record.billing.deliveryFeePaise),
      packagingFeeInr: paiseToRoundedInr(record.billing.packagingFeePaise),
      otherFeeInr: paiseToRoundedInr(record.billing.otherFeePaise),
      taxableAmountInr: paiseToRoundedInr(record.billing.taxableAmountPaise),
      cgstInr: paiseToRoundedInr(record.billing.cgstPaise),
      sgstInr: paiseToRoundedInr(record.billing.sgstPaise),
      igstInr: paiseToRoundedInr(record.billing.igstPaise),
      taxInclusive: record.billing.taxInclusive,
      finalPayableInr: record.billing.finalPayableInr,
      invoiceNumber: record.invoiceNumber,
      invoiceAvailable: record.invoiceAvailable,
    },
    items: record.items.map((item) => ({
      id: item.id,
      productId: item.productId,
      slug: item.slug,
      title: item.title,
      subtitle: item.subtitle,
      sku: item.sku,
      hsnCode: item.hsnCode,
      size: item.size,
      colorName: item.colorName,
      quantity: item.quantity,
      unitPriceInr: paiseToRoundedInr(item.unitSellingPaise),
      discountInr: paiseToRoundedInr(item.unitDiscountPaise),
      lineTotalInr: paiseToRoundedInr(item.lineTotalWithTaxPaise),
      publicId: item.publicId,
      ...(item.tone ? { tone: item.tone } : {}),
      ...(item.silhouette ? { silhouette: item.silhouette } : {}),
      eligibleForReview: customerOrderStatus === 'delivered',
      existingReviewId: reviewIdByOrderItemId[item.id] ?? null,
    })),
    timeline: normalizeOrderTimeline(record.timeline),
  };
}

export function toOrderInvoiceSummaryDto(record: OrderRecord): OrderInvoiceSummaryDto {
  const dto = toCustomerOrderDto(record);
  return {
    invoiceNumber: record.invoiceNumber!,
    orderId: record.id,
    orderNumber: record.orderNumber,
    issuedAt: record.invoiceIssuedAt ?? record.updatedAt,
    sellerState: record.billing.sellerState,
    sellerGstin: record.billing.sellerGstin,
    supplyState: record.billing.supplyState,
    taxMode: record.billing.taxMode,
    customerId: record.customerId,
    shippingAddress: record.shippingAddress,
    billing: dto.billing,
    lines: record.items.map((item) => ({
      title: item.title,
      sku: item.sku,
      hsnCode: item.hsnCode,
      size: item.size,
      quantity: item.quantity,
      unitSellingInr: paiseToRoundedInr(item.unitSellingPaise),
      gstRatePercent: item.gstRatePercent,
      taxableAmountInr: paiseToRoundedInr(item.taxableAmountPaise),
      cgstInr: paiseToRoundedInr(item.cgstPaise),
      sgstInr: paiseToRoundedInr(item.sgstPaise),
      igstInr: paiseToRoundedInr(item.igstPaise),
      lineTotalInr: paiseToRoundedInr(item.lineTotalWithTaxPaise),
    })),
  };
}

export class OrderService {
  constructor(
    private readonly orderRepo: OrderRepositoryPort,
    private readonly reviewsRepo?: ReviewsRepositoryPort,
    private readonly transactionalEmail?: TransactionalEmailService
  ) {}

  private async loadReviewIdMapSafely(
    customerId: string,
    records: OrderRecord[]
  ): Promise<Record<string, string>> {
    if (!this.reviewsRepo || !this.reviewsRepo.isConfigured()) {
      return {};
    }
    const orderItemIds = Array.from(
      new Set(records.flatMap((record) => record.items.map((item) => item.id)))
    );
    if (orderItemIds.length === 0) {
      return {};
    }
    try {
      return await this.reviewsRepo.findReviewIdsByOrderItemIds(customerId, orderItemIds);
    } catch {
      return {};
    }
  }

  private assertConfigured(): void {
    if (!this.orderRepo.isConfigured()) {
      throw new ServiceUnavailableError(
        'Supabase orders repository is not configured yet.',
        'DATABASE_SERVICE_UNCONFIGURED'
      );
    }
  }

  public async listCustomerOrders(
    customerId: string,
    query: {
      status: 'all' | 'active' | 'delivered' | 'cancelled' | 'returned';
      q?: string;
      sort: 'newest' | 'oldest';
      page: number;
      limit: number;
    }
  ): Promise<{ items: CustomerOrderDto[]; meta: PaginationMeta }> {
    this.assertConfigured();

    const records = await this.orderRepo.listByCustomerId(customerId);
    const mapped = records.map((record) => toCustomerOrderDto(record));
    const searchLower = query.q?.trim().toLowerCase() ?? '';

    const filtered = mapped.filter((order) => {
      if (query.status === 'active') {
        if (['delivered', 'cancelled', 'returned'].includes(order.orderStatus)) return false;
      } else if (query.status !== 'all' && order.orderStatus !== query.status) {
        return false;
      }

      if (!searchLower) return true;
      return (
        order.orderNumber.toLowerCase().includes(searchLower) ||
        order.items.some((item) => item.title.toLowerCase().includes(searchLower))
      );
    });

    const sorted = [...filtered].sort((a, b) => {
      const ta = Date.parse(a.orderDate);
      const tb = Date.parse(b.orderDate);
      return query.sort === 'oldest' ? ta - tb : tb - ta;
    });

    const total = sorted.length;
    const totalPages = total === 0 ? 0 : Math.ceil(total / query.limit);
    const start = (query.page - 1) * query.limit;
    const pagedDtos = sorted.slice(start, start + query.limit);
    const pagedIds = new Set(pagedDtos.map((d) => d.id));
    const pagedRecords = records.filter((r) => pagedIds.has(r.id));
    const reviewIdMap = await this.loadReviewIdMapSafely(customerId, pagedRecords);
    const enrichedItems =
      Object.keys(reviewIdMap).length === 0
        ? pagedDtos
        : pagedDtos.map((dto) => ({
            ...dto,
            items: dto.items.map((item) => ({
              ...item,
              existingReviewId: reviewIdMap[item.id] ?? null,
            })),
          }));

    return {
      items: enrichedItems,
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        total_pages: totalPages,
      },
    };
  }

  public async getCustomerOrder(customerId: string, orderIdOrNumber: string): Promise<CustomerOrderDto> {
    this.assertConfigured();

    const record = await this.orderRepo.findByIdForCustomer(orderIdOrNumber, customerId);
    if (!record) {
      throw new NotFoundError('Order was not found.');
    }
    const reviewIdMap = await this.loadReviewIdMapSafely(customerId, [record]);
    return toCustomerOrderDto(record, reviewIdMap);
  }

  public async getCustomerOrderInvoice(
    customerId: string,
    orderIdOrNumber: string
  ): Promise<OrderInvoiceSummaryDto> {
    this.assertConfigured();

    const record = await this.orderRepo.findByIdForCustomer(orderIdOrNumber, customerId);
    if (!record) {
      throw new NotFoundError('Order was not found.');
    }

    if (!record.invoiceAvailable || !record.invoiceNumber) {
      throw new ConflictError(
        'Invoice is not available until payment confirmation is completed.',
        'INVOICE_NOT_AVAILABLE'
      );
    }

    return toOrderInvoiceSummaryDto(record);
  }

  public async getCustomerOrderInvoicePdf(
    customerId: string,
    orderIdOrNumber: string
  ): Promise<{ filename: string; pdfBuffer: Buffer }> {
    this.assertConfigured();

    const record = await this.orderRepo.findByIdForCustomer(orderIdOrNumber, customerId);
    if (!record) {
      throw new NotFoundError('Order was not found.');
    }

    if (!record.invoiceAvailable || !record.invoiceNumber) {
      throw new ConflictError(
        'Invoice PDF is not available until payment confirmation is completed.',
        'INVOICE_NOT_AVAILABLE'
      );
    }

    const { invoice } = buildOrderInvoiceDtoForDocument(record);
    const pdfBuffer = generateGstInvoicePdfBuffer(invoice);
    const safeOrderNo = record.orderNumber.replace(/[^A-Za-z0-9_-]/g, '');
    return {
      filename: `VIDEYA-Invoice-${safeOrderNo}.pdf`,
      pdfBuffer,
    };
  }

  public async cancelCustomerOrder(
    customerId: string,
    orderIdOrNumber: string
  ): Promise<CustomerOrderDto> {
    this.assertConfigured();

    const record = await this.orderRepo.findByIdForCustomer(orderIdOrNumber, customerId);
    if (!record) {
      throw new NotFoundError('Order was not found.');
    }

    assertValidOrderTransition(record.orderStatus, 'cancelled');

    const nowIso = new Date().toISOString();
    if (record.paymentMethod === 'cod' && record.paymentStatus === 'pending') {
      const released = await this.orderRepo.releaseCodOrderReservationsAtomic({
        orderId: record.id,
        releaseReason: 'cancelled',
        nextOrderStatus: 'cancelled',
        trackingEvent: {
          key: 'order_placed',
          label: 'COD Order Cancelled',
          status: 'completed',
          timestamp: nowIso,
          description: 'Cancelled by customer prior to delivery; inventory and coupon released.',
        },
      });
      await this.transactionalEmail
        ?.notifyOrderCancelled({
          order: released.order,
          cancelledBy: 'customer',
          reason: 'Cancelled by customer prior to dispatch',
        })
        .catch(() => undefined);
      return toCustomerOrderDto(released.order);
    }

    const shouldReleaseStock = record.reservationStatus !== 'released';
    const nextPaymentStatus =
      record.paymentStatus === 'paid' ? 'refund_required' : record.paymentStatus;

    const updated = await this.orderRepo.updateOrderStateAndReservation({
      orderId: record.id,
      nextOrderStatus: 'cancelled',
      nextPaymentStatus,
      nextReservationStatus: 'released',
      releaseReservedStock: shouldReleaseStock,
    });

    await this.transactionalEmail
      ?.notifyOrderCancelled({
        order: updated,
        cancelledBy: 'customer',
        reason: 'Cancelled by customer',
      })
      .catch(() => undefined);

    return toCustomerOrderDto(updated);
  }

  /**
   * Releases stock + coupon commitments strictly for unpaid COD orders on pre-delivery cancel or RTO.
   */
  public async releaseCodOrderReservations(params: {
    orderId: string;
    releaseReason: 'cancelled' | 'rto';
    nextOrderStatus: 'cancelled' | 'returned';
    description?: string;
  }): Promise<{ released: boolean; order: CustomerOrderDto }> {
    this.assertConfigured();
    const nowIso = new Date().toISOString();
    const res = await this.orderRepo.releaseCodOrderReservationsAtomic({
      orderId: params.orderId,
      releaseReason: params.releaseReason,
      nextOrderStatus: params.nextOrderStatus,
      trackingEvent: {
        key: 'order_placed',
        label: params.releaseReason === 'rto' ? 'COD Order RTO' : 'COD Order Cancelled',
        status: 'completed',
        timestamp: nowIso,
        description:
          params.description ??
          `COD reservation released due to ${params.releaseReason} while payment pending.`,
      },
    });
    return {
      released: res.released,
      order: toCustomerOrderDto(res.order),
    };
  }

  /**
   * Typed expiration worker contract for releasing inventory and coupon holds on abandoned
   * Cashfree online pending orders. Strictly never touches COD orders.
   */
  public async expireStalePendingOrders(nowIso = new Date().toISOString()): Promise<{ expiredCount: number }> {
    this.assertConfigured();

    const expiredOrders = await this.orderRepo.listExpiredPendingPaymentOrders(nowIso);
    let expiredCount = 0;

    for (const order of expiredOrders) {
      if (
        order.paymentMethod !== 'cashfree_online' ||
        order.orderStatus !== 'payment_pending' ||
        order.paymentStatus !== 'pending'
      ) {
        continue;
      }

      const result = await this.orderRepo.expireOnlinePendingOrderAtomic({
        orderId: order.id,
        nowIso,
        trackingEvent: {
          key: 'order_placed',
          label: 'Payment Hold Expired',
          status: 'completed',
          timestamp: nowIso,
          description: 'Cashfree online payment session expired; reserved stock and coupon hold released.',
        },
      });
      if (result.expired) {
        expiredCount += 1;
        await this.transactionalEmail
          ?.notifyOrderCancelled({
            order: result.order ?? order,
            cancelledBy: 'system',
            reason: 'Online payment session expired prior to completion.',
          })
          .catch(() => undefined);
      }
    }

    return { expiredCount };
  }
}
