import type { AdminRole } from '../auth/types.js';
import type { GarmentCategory, GarmentSize } from '../catalog/types.js';

export type ReturnStatus =
  | 'Requested'
  | 'Approved'
  | 'Rejected'
  | 'Pickup Scheduled'
  | 'In Transit'
  | 'Received'
  | 'Inspection Pending'
  | 'Inspection Passed'
  | 'Inspection Failed'
  | 'Refund Pending'
  | 'Refunded'
  | 'Closed'
  | 'Cancelled';

export type ReturnReason =
  | 'size_fit'
  | 'defective_damaged'
  | 'wrong_item_delivered'
  | 'quality_expectation'
  | 'changed_mind'
  | 'other';

export type ReturnRequestType = 'return' | 'exchange';

export type ReturnedConditionGrade =
  | 'seal_intact'
  | 'like_new'
  | 'factory_defective'
  | 'customer_damaged'
  | 'missing_tags';

export interface ReturnPolicyConfig {
  returnWindowDays: number;
  nonReturnableCategories: GarmentCategory[];
  allowExchange: boolean;
  requireEvidenceForReasons: ReturnReason[];
  refundShippingFeeOnDefectOnly: boolean;
  restockEligibleGrades: Array<'seal_intact' | 'like_new'>;
  refundTimelineText: string;
}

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

export interface OrderReturnEligibilityDto {
  orderId: string;
  orderNumber: string;
  orderStatus: string;
  eligible: boolean;
  ineligibleReason: string | null;
  returnWindowExpiresAtIst: string | null;
  items: Array<{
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
  }>;
}

export interface AdminReturnSummaryDto {
  id: string;
  returnNumber: string;
  orderId: string;
  orderNumber: string;
  customerId: string;
  customerName: string;
  requestType: ReturnRequestType;
  reason: ReturnReason;
  status: ReturnStatus;
  totalRequestedQty: number;
  estimatedRefundInr: number;
  createdAt: string;
  updatedAt: string;
}

export type AdminReturnActorRole = AdminRole;
