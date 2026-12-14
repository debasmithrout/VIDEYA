import type { GarmentCategory, GarmentSize } from '@/types/admin';

export const ALL_ADMIN_RETURN_STATUSES = [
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

export type AdminReturnStatus = (typeof ALL_ADMIN_RETURN_STATUSES)[number];

export type AdminReturnReason =
  | 'size_fit'
  | 'defective_damaged'
  | 'wrong_item_delivered'
  | 'quality_expectation'
  | 'changed_mind'
  | 'other';

export const ADMIN_RETURN_REASON_LABELS: Record<AdminReturnReason, string> = {
  size_fit: 'Size / Fit Issue',
  defective_damaged: 'Defective / Damaged',
  wrong_item_delivered: 'Wrong Item Delivered',
  quality_expectation: 'Quality Expectation',
  changed_mind: 'Changed Mind',
  other: 'Other',
};

export type AdminReturnRequestType = 'return' | 'exchange';

export const ADMIN_CONDITION_GRADES = [
  'seal_intact',
  'like_new',
  'factory_defective',
  'customer_damaged',
  'missing_tags',
] as const;

export type AdminReturnedConditionGrade = (typeof ADMIN_CONDITION_GRADES)[number];

export const RESTOCK_ELIGIBLE_CONDITION_GRADES: ReadonlySet<AdminReturnedConditionGrade> = new Set([
  'seal_intact',
  'like_new',
]);

export interface AdminReturnItemRecord {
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
  conditionGrade: AdminReturnedConditionGrade | null;
  lineTotalWithTaxPaise: number;
  taxableAmountPaise: number;
  cgstPaise: number;
  sgstPaise: number;
  igstPaise: number;
  totalTaxPaise: number;
  requestedExchangeSize: GarmentSize | null;
}

export interface AdminReturnTimelineEvent {
  id: string;
  timestampIst: string;
  status: AdminReturnStatus;
  actorType: 'customer' | 'admin' | 'courier' | 'payment_gateway' | 'system';
  actorId: string;
  actorName: string;
  note: string;
}

export interface AdminReturnPickupRecord {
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

export interface AdminReturnRefundRecord {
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

export interface AdminReturnDetailRecord {
  id: string;
  returnNumber: string;
  orderId: string;
  orderNumber: string;
  customerId: string;
  customerName: string;
  requestType: AdminReturnRequestType;
  reason: AdminReturnReason;
  customerNote: string;
  evidenceUrls: string[];
  status: AdminReturnStatus;
  rejectionReason: string | null;
  inspectionNote: string | null;
  inspectedByAdminId: string | null;
  restockedAtIst: string | null;
  idempotencyKey: string | null;
  items: AdminReturnItemRecord[];
  timeline: AdminReturnTimelineEvent[];
  pickup: AdminReturnPickupRecord | null;
  refund: AdminReturnRefundRecord | null;
  createdAt: string;
  updatedAt: string;
}

export interface AdminReturnSummaryDto {
  id: string;
  returnNumber: string;
  orderId: string;
  orderNumber: string;
  customerId: string;
  customerName: string;
  requestType: AdminReturnRequestType;
  reason: AdminReturnReason;
  status: AdminReturnStatus;
  totalRequestedQty: number;
  estimatedRefundInr: number;
  createdAt: string;
  updatedAt: string;
}

export interface AdminReturnsListQuery {
  status?: AdminReturnStatus | '';
  search?: string;
  start?: string;
  end?: string;
  page?: number;
  limit?: number;
}

export interface AdminReturnsPaginationMeta {
  page: number;
  limit: number;
  total: number;
  total_pages: number;
}

export interface ApproveAdminReturnPayload {
  approvedItems?: Array<{ returnItemId: string; approvedQty: number }>;
  note?: string;
}

export interface PickupAdminReturnPayload {
  preferredCourier?: string;
  idempotencyKey?: string;
}

export interface ReceiveAdminReturnPayload {
  receivedItems: Array<{ returnItemId: string; receivedQty: number }>;
  note?: string;
}

export interface InspectAdminReturnItemOutcome {
  returnItemId: string;
  restockablePassedQty: number;
  defectClaimPassedQty: number;
  rejectedDamagedQty: number;
  conditionGrade: AdminReturnedConditionGrade;
}

export interface InspectAdminReturnPayload {
  inspectionNote: string;
  itemOutcomes: InspectAdminReturnItemOutcome[];
}

export type AdminOrderPaymentMethod = 'cashfree_online' | 'cod';
