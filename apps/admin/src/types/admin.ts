export type GarmentCategory =
  | 'tailoring'
  | 'streetwear'
  | 'outerwear'
  | 'trousers'
  | 'knitwear'
  | 'dresses'
  | 'accessories';

export type GarmentSize = 'XXS' | 'XS' | 'S' | 'M' | 'L' | 'XL' | 'XXL' | 'XXXL';

export type AdminRole =
  | 'OWNER'
  | 'MANAGER'
  | 'INVENTORY_STAFF'
  | 'ORDER_STAFF'
  | 'CONTENT_STAFF';

export type AdminPermission =
  | 'dashboard:view'
  | 'orders:read'
  | 'orders:write'
  | 'products:read'
  | 'products:write'
  | 'products:cost_read'
  | 'inventory:read'
  | 'inventory:write'
  | 'preorders:read'
  | 'preorders:write'
  | 'collections:read'
  | 'collections:write'
  | 'homepage:read'
  | 'homepage:write'
  | 'customers:read'
  | 'discounts:read'
  | 'discounts:write'
  | 'shipping:read'
  | 'shipping:write'
  | 'returns:read'
  | 'returns:write'
  | 'reviews:read'
  | 'reviews:moderate'
  | 'reviews:respond'
  | 'reviews:customer_pii'
  | 'reviews:analytics'
  | 'reviews:permissions_manage'
  | 'analytics:read'
  | 'analytics:financial_details'
  | 'finance:read'
  | 'finance:export'
  | 'staff:read'
  | 'staff:write'
  | 'logs:read'
  | 'settings:read'
  | 'settings:write';

export interface ApiEnvelope<T> {
  success: boolean;
  data: T;
  error: {
    code: string;
    message: string;
    details?: Record<string, unknown>;
  } | null;
}

export type ProductStatus = 'published' | 'draft' | 'archived';

export interface AdminProductVariant {
  id: string;
  sku: string;
  size: GarmentSize;
  colorName: string;
  colorHex: string;
  stockQty: number;
  lowStockThreshold: number;
  priceOverrideInr: number | null;
}

export interface AdminProductMedia {
  frontImage: string;
  backImage: string;
  gallery: string[];
  videoUrl?: string;
  model3DUrl?: string;
}

export interface AdminProductSpecs {
  fabric: string;
  gsm: string;
  fit: string;
  color: string;
  material: string;
  careInstructions: string;
}

export interface AdminProduct {
  id: string;
  slug: string;
  skuPrefix: string;
  name: string;
  description: string;
  brand: string;
  category: GarmentCategory;
  collection: string;
  regularPriceInr: number;
  salePriceInr: number | null;
  costPriceInr: number | null;
  discountPercent: number;
  status: ProductStatus;
  preOrderEnabled: boolean;
  media: AdminProductMedia;
  specs: AdminProductSpecs;
  variants: AdminProductVariant[];
  updatedAt: string;
}

export interface StockMovementRecord {
  id: string;
  productId: string;
  productName: string;
  variantSku: string;
  size: GarmentSize;
  deltaQty: number;
  beforeQty: number;
  afterQty: number;
  reason: string;
  adminId: string;
  adminName: string;
  adminRole: AdminRole;
  timestamp: string;
}

export type PreOrderStatus =
  | 'Draft'
  | 'Scheduled'
  | 'Open'
  | 'Sold Out'
  | 'Closed'
  | 'Fulfillment'
  | 'Completed'
  | 'Cancelled';

export interface PreOrderCampaign {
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

export interface AdminCollection {
  id: string;
  slug: string;
  title: string;
  description: string;
  coverImageUrl: string;
  productIds: string[];
  sortOrder: number;
  published: boolean;
  launchDateIst: string;
  closingDateIst: string | null;
}

export type DropPhase = 'upcoming' | 'live' | 'past';

export interface DropScheduleItem {
  id: string;
  code: string;
  title: string;
  phase: DropPhase;
  launchDateIst: string;
  endDateIst: string;
  campaignBannerUrl: string;
  productIds: string[];
  preOrderEnabled: boolean;
  autoPublishBlockedReason: string;
}

export interface HomepageSectionConfig {
  id:
    | 'hero'
    | 'lookbook'
    | 'deals'
    | 'drops'
    | 'categories'
    | 'size_matrix'
    | 'product_grid'
    | 'craftsmanship';
  label: string;
  enabled: boolean;
  order: number;
}

export interface HomepageContentSchema {
  schemaVersion: string;
  status: 'draft' | 'published';
  lastSavedAtIst: string;
  lastPublishedAtIst: string;
  saleBanner: {
    enabled: boolean;
    badgeText: string;
    message: string;
    ctaLabel: string;
    ctaDestination: string;
  };
  hero: {
    backgroundImageUrl: string;
    offerBadgeText: string;
    offerHeadline: string;
    heading: string;
    description: string;
    primaryCtaLabel: string;
    primaryCtaHref: string;
    secondaryCtaLabel: string;
    secondaryCtaHref: string;
  };
  featuredProductIds: string[];
  featuredCollectionSlugs: string[];
  categoryImages: Record<GarmentCategory, string>;
  lookbookCampaign: {
    enabled: boolean;
    eyebrow: string;
    heading: string;
    subtitle: string;
  };
  dealsSectionVisible: boolean;
  sections: HomepageSectionConfig[];
}

export type OrderStatus =
  | 'pending'
  | 'confirmed'
  | 'processing'
  | 'ready_for_dispatch'
  | 'shipped'
  | 'delivered'
  | 'cancelled';

export type PaymentStatus = 'pending' | 'authorized' | 'paid' | 'refunded' | 'failed';

export interface OrderItemLine {
  id: string;
  productId: string;
  productName: string;
  sku: string;
  size: GarmentSize;
  colorName: string;
  quantity: number;
  unitPriceInr: number;
  isPreOrder: boolean;
}

export interface OrderTimelineEvent {
  id: string;
  timestampIst: string;
  statusLabel: string;
  actor: string;
  note: string;
}

export interface AdminOrder {
  id: string;
  orderNumber: string;
  customerId: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  shippingAddress: string;
  orderDateIst: string;
  paymentProvider: 'Cashfree';
  paymentStatus: PaymentStatus;
  paymentRefId: string;
  orderStatus: OrderStatus;
  shippingStatus: 'awaiting_manifest' | 'manifested' | 'in_transit' | 'delivered' | 'cancelled';
  trackingNumber: string | null;
  courierName: string | null;
  totalAmountInr: number;
  discountAppliedInr: number;
  refundStatus: 'none' | 'requested' | 'approved' | 'completed';
  items: OrderItemLine[];
  timeline: OrderTimelineEvent[];
}

export interface AdminCustomer {
  id: string;
  fullName: string;
  email: string;
  phone: string;
  city: string;
  accountStatus: 'active' | 'restricted' | 'vip';
  totalOrders: number;
  totalSpentInr: number;
  joinedAtIst: string;
  lastOrderAtIst: string;
  orderNumbers: string[];
}

export type DiscountType = 'percentage' | 'fixed_inr';
export type DiscountScope = 'all' | 'product' | 'collection';

export interface DiscountOffer {
  id: string;
  code: string;
  title: string;
  type: DiscountType;
  value: number;
  scope: DiscountScope;
  targetIds: string[];
  minOrderInr: number;
  startDateIst: string;
  endDateIst: string;
  usageLimit: number | null;
  usageCount: number;
  active: boolean;
}

export interface ShipmentRecord {
  id: string;
  orderId: string;
  orderNumber: string;
  customerName: string;
  destinationCity: string;
  courierName: string;
  trackingNumber: string | null;
  dispatchStatus: 'pending_pickup' | 'ready_to_manifest' | 'dispatched';
  deliveryStatus: 'not_shipped' | 'in_transit' | 'out_for_delivery' | 'delivered' | 'rto';
  updatedAtIst: string;
  syncNote: string;
}

export interface ReturnExchangeRequest {
  id: string;
  orderNumber: string;
  customerName: string;
  productId: string;
  productName: string;
  originalSize: GarmentSize;
  requestType: 'return' | 'exchange';
  requestedSize: GarmentSize | null;
  reason: string;
  status: 'pending_review' | 'approved' | 'rejected' | 'pickup_scheduled' | 'completed';
  requestedAtIst: string;
}

export interface FinancialBreakdown {
  periodLabel: string;
  grossSalesInr: number;
  discountsInr: number;
  refundsInr: number;
  netRevenueInr: number;
  productCostInr: number | null;
  shippingCostInr: number | null;
  otherExpensesInr: number | null;
  estimatedGrossProfitInr: number | null;
  costCoverageNote: string;
}

export interface TrendPoint {
  label: string;
  revenueInr: number;
  ordersCount: number;
}

export interface StaffMember {
  id: string;
  name: string;
  email: string;
  role: AdminRole;
  active: boolean;
  lastActiveIst: string;
  mfaEnabled: boolean;
}

export interface ActivityLogEntry {
  id: string;
  adminId: string;
  adminName: string;
  adminRole: AdminRole;
  action: string;
  resourceType:
    | 'product'
    | 'inventory'
    | 'order'
    | 'preorder'
    | 'collection'
    | 'homepage'
    | 'discount'
    | 'shipping'
    | 'return'
    | 'review'
    | 'staff'
    | 'settings';
  resourceLabel: string;
  beforeValue?: string;
  afterValue?: string;
  timestampIst: string;
}

export interface StoreSettings {
  storeName: string;
  legalEntity: string;
  supportEmail: string;
  supportPhone: string;
  currency: 'INR';
  gstNumberPlaceholder: string;
  defaultGstPercent: number;
  complimentaryShippingThresholdInr: number;
  standardShippingFeeInr: number;
  defaultLowStockThreshold: number;
  notifyLowStockEmail: boolean;
  notifyNewPreOrderEmail: boolean;
  notifyReturnRequestEmail: boolean;
  homepageDraftAutoSaveNote: string;
}
