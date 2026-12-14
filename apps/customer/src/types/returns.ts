import type { GarmentCategory, GarmentSize } from '@/types/catalog';

export const ALL_RETURN_STATUSES = [
  'Requested',
  'Approved',
  'Rejected',
  'Pickup Scheduled',
  'In Transit',
  'Received',
  'Inspection Pending',
  'Inspection Passed',
  'Inspection Failed',
  'Refund Pending',
  'Refunded',
  'Closed',
  'Cancelled',
] as const;

export type ReturnStatus = (typeof ALL_RETURN_STATUSES)[number];

export const RETURN_REASON_OPTIONS = [
  { value: 'size_fit', label: 'Size / Fit Issue' },
  { value: 'defective_damaged', label: 'Defective or Damaged Item' },
  { value: 'wrong_item_delivered', label: 'Wrong Item Delivered' },
  { value: 'quality_expectation', label: 'Fabric / Quality Below Expectation' },
  { value: 'changed_mind', label: 'Changed Mind' },
  { value: 'other', label: 'Other Reason' },
] as const;

export type ReturnReason = (typeof RETURN_REASON_OPTIONS)[number]['value'];

export type ReturnRequestType = 'return' | 'exchange';

export type ReturnedConditionGrade =
  | 'seal_intact'
  | 'like_new'
  | 'factory_defective'
  | 'customer_damaged'
  | 'missing_tags';

export const EXCHANGE_ALLOWED_SIZES = ['XXS', 'XS', 'S', 'M', 'L', 'XL', 'XXL', 'XXXL'] as const;
export type BackendExchangeSize = (typeof EXCHANGE_ALLOWED_SIZES)[number];

export interface ReturnItemRecord {
  id: string;
  returnId: string;
  orderItemId: string;
  productId: string;
  variantId: string;
  sku: string;
  title: string;
  size: GarmentSize;
  colorName: string;
  category: GarmentCategory;
  purchasedQty: number;
  requestedQty: number;
  approvedQty: number;
  receivedQty: number;
  restockablePassedQty: number;
  defectClaimPassedQty: number;
  rejectedDamagedQty: number;
  conditionGrade: ReturnedConditionGrade | null;
  lineTotalWithTaxPaise: number;
  taxableAmountPaise: number;
  cgstPaise: number;
  sgstPaise: number;
  igstPaise: number;
  totalTaxPaise: number;
  requestedExchangeSize: GarmentSize | null;
}

export interface ReturnTimelineEvent {
  id: string;
  timestampIst: string;
  status: ReturnStatus;
  actorType: 'customer' | 'admin' | 'courier' | 'payment_gateway' | 'system';
  actorId: string;
  actorName: string;
  note: string;
}

export interface ReturnPickupRecord {
  id: string;
  returnId: string;
  provider: 'shiprocket';
  providerPickupId: string;
  awbCode: string;
  trackingUrl: string;
  courierName: string;
  status: 'scheduled' | 'in_transit' | 'delivered_to_warehouse' | 'failed';
  scheduledAtIst: string;
  updatedAtIst: string;
}

export interface ReturnRefundRecord {
  id: string;
  returnId: string;
  orderId: string;
  refundId: string;
  cfRefundId: string | null;
  productRefundPaise: number;
  gstReversalPaise: number;
  shippingRefundPaise: number;
  totalRefundPaise: number;
  status: 'pending' | 'completed' | 'failed';
  initiatedByAdminId: string;
  createdAtIst: string;
  confirmedAtIst: string | null;
}

export interface ReturnRequestRecord {
  id: string;
  returnNumber: string;
  orderId: string;
  orderNumber: string;
  customerId: string;
  customerName: string;
  requestType: ReturnRequestType;
  reason: ReturnReason;
  customerNote: string;
  evidenceUrls: string[];
  status: ReturnStatus;
  rejectionReason: string | null;
  inspectionNote: string | null;
  inspectedByAdminId: string | null;
  restockedAtIst: string | null;
  idempotencyKey: string | null;
  items: ReturnItemRecord[];
  timeline: ReturnTimelineEvent[];
  pickup: ReturnPickupRecord | null;
  refund: ReturnRefundRecord | null;
  createdAt: string;
  updatedAt: string;
}

export interface OrderReturnEligibilityItemDto {
  orderItemId: string;
  productId: string;
  variantId: string;
  sku: string;
  title: string;
  size: GarmentSize;
  colorName: string;
  category: GarmentCategory;
  purchasedQty: number;
  alreadyReturnedOrPendingQty: number;
  remainingEligibleQty: number;
  eligible: boolean;
  ineligibleReason: string | null;
}

export interface OrderReturnEligibilityDto {
  orderId: string;
  orderNumber: string;
  orderStatus: string;
  eligible: boolean;
  ineligibleReason: string | null;
  returnWindowExpiresAtIst: string | null;
  items: OrderReturnEligibilityItemDto[];
}

export interface CreateCustomerReturnItemInput {
  orderItemId: string;
  quantity: number;
  requestedExchangeSize?: BackendExchangeSize;
}

export interface CreateCustomerReturnInput {
  orderId: string;
  requestType: ReturnRequestType;
  reason: ReturnReason;
  customerNote: string;
  evidenceUrls?: string[];
  items: CreateCustomerReturnItemInput[];
  idempotencyKey?: string;
}

export interface ReturnStatusMeta {
  label: ReturnStatus;
  badgeClass: string;
  summary: string;
  canCustomerCancel: boolean;
}

export const RETURN_STATUS_META: Record<ReturnStatus, ReturnStatusMeta> = {
  Requested: {
    label: 'Requested',
    badgeClass: 'bg-[var(--color-ice-blue)] text-[var(--color-deep-blue)] border-[var(--color-deep-blue)]/30',
    summary: 'Return request submitted and awaiting VIDEYA Operations review.',
    canCustomerCancel: true,
  },
  Approved: {
    label: 'Approved',
    badgeClass: 'bg-[var(--color-deep-blue)]/10 text-[var(--color-deep-blue)] border-[var(--color-deep-blue)]',
    summary: 'Approved for reverse pickup or warehouse receipt.',
    canCustomerCancel: true,
  },
  Rejected: {
    label: 'Rejected',
    badgeClass: 'bg-[var(--color-fuchsia)]/12 text-[var(--color-fuchsia)] border-[var(--color-fuchsia)]',
    summary: 'Request declined after policy verification.',
    canCustomerCancel: false,
  },
  'Pickup Scheduled': {
    label: 'Pickup Scheduled',
    badgeClass: 'bg-[var(--color-deep-blue)]/12 text-[var(--color-deep-blue)] border-[var(--color-deep-blue)]/40',
    summary: 'Reverse courier pickup has been assigned.',
    canCustomerCancel: false,
  },
  'In Transit': {
    label: 'In Transit',
    badgeClass: 'bg-[var(--color-deep-blue)] text-white border-[var(--color-deep-blue)]',
    summary: 'Courier parcel is on its way back to VIDEYA warehouse.',
    canCustomerCancel: false,
  },
  Received: {
    label: 'Received',
    badgeClass: 'bg-[var(--color-deep-blue)] text-white border-[var(--color-deep-blue)]',
    summary: 'Returned parcel received at VIDEYA fulfillment facility.',
    canCustomerCancel: false,
  },
  'Inspection Pending': {
    label: 'Inspection Pending',
    badgeClass: 'bg-[var(--color-ice-blue)]/80 text-[var(--color-deep-blue)] border-[var(--color-deep-blue)]',
    summary: 'Garment is queued for quality & seal inspection.',
    canCustomerCancel: false,
  },
  'Inspection Passed': {
    label: 'Inspection Passed',
    badgeClass: 'bg-[var(--color-deep-blue)] text-white border-[var(--color-deep-blue)]',
    summary: 'QC inspection passed; awaiting refund settlement or closure.',
    canCustomerCancel: false,
  },
  'Inspection Failed': {
    label: 'Inspection Failed',
    badgeClass: 'bg-[var(--color-fuchsia)]/12 text-[var(--color-fuchsia)] border-[var(--color-fuchsia)]',
    summary: 'Returned units did not meet condition eligibility during QC.',
    canCustomerCancel: false,
  },
  'Refund Pending': {
    label: 'Refund Pending',
    badgeClass: 'bg-[var(--color-fuchsia)]/15 text-[var(--color-fuchsia)] border-[var(--color-fuchsia)]',
    summary: 'Cashfree refund initiated and awaiting payment gateway confirmation.',
    canCustomerCancel: false,
  },
  Refunded: {
    label: 'Refunded',
    badgeClass: 'bg-[var(--color-deep-blue)] text-white border-[var(--color-deep-blue)]',
    summary: 'Refund confirmed by Cashfree payment gateway.',
    canCustomerCancel: false,
  },
  Closed: {
    label: 'Closed',
    badgeClass: 'bg-[var(--color-ice-blue)] text-[var(--color-deep-blue)] border-[var(--border-strong)]',
    summary: 'Return case completed and archived.',
    canCustomerCancel: false,
  },
  Cancelled: {
    label: 'Cancelled',
    badgeClass: 'bg-gray-100 text-gray-600 border-gray-300',
    summary: 'Cancelled prior to courier transit.',
    canCustomerCancel: false,
  },
};

export function getReturnStatusMeta(status: ReturnStatus): ReturnStatusMeta {
  return (
    RETURN_STATUS_META[status] ?? {
      label: status,
      badgeClass: 'bg-[var(--color-ice-blue)] text-[var(--color-deep-blue)] border-[var(--border-strong)]',
      summary: `Current return status: ${status}`,
      canCustomerCancel: false,
    }
  );
}

export function canCancelCustomerReturn(status: ReturnStatus): boolean {
  return status === 'Requested' || status === 'Approved';
}

export function isBackendExchangeSizeSupported(size: string): size is BackendExchangeSize {
  return (EXCHANGE_ALLOWED_SIZES as readonly string[]).includes(size);
}
