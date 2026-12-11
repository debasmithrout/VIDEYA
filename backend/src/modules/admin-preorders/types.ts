import type { GarmentSize } from '../catalog/types.js';

export type PreOrderStatus =
  | 'Draft'
  | 'Scheduled'
  | 'Open'
  | 'Sold Out'
  | 'Closed'
  | 'Fulfillment'
  | 'Completed'
  | 'Cancelled';

export interface PreOrderCampaignRecord {
  id: string;
  productId: string | null;
  productName: string;
  skuPrefix: string;
  isNewDraft: boolean;
  imageUrl: string;
  preOrderPriceInr: number;
  openDateIst: string;
  closeDateIst: string;
  estimatedDispatchDateIst: string;
  maxQuantityLimit: number;
  reservedQty: number;
  fulfilledQty: number;
  pendingQty: number;
  enabled: boolean;
  status: PreOrderStatus;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface PreOrderCustomerRecord {
  id: string;
  preOrderId: string;
  orderNumber: string;
  customerName: string;
  customerEmail: string;
  size: GarmentSize;
  quantity: number;
  reservedAtIst: string;
  fulfillmentStatus: 'reserved' | 'in_production' | 'dispatched' | 'delivered' | 'cancelled';
}
