export type GarmentCategory =
  | 'tailoring'
  | 'streetwear'
  | 'outerwear'
  | 'trousers'
  | 'knitwear'
  | 'dresses'
  | 'accessories';

export type GarmentSize =
  | 'XXS'
  | 'XS'
  | 'S'
  | 'M'
  | 'L'
  | 'XL'
  | 'XXL'
  | 'XXXL'
  | '28'
  | '30'
  | '32'
  | '34'
  | '36'
  | '38'
  | '40'
  | '42'
  | '6'
  | '7'
  | '8'
  | '9'
  | '10'
  | '11'
  | '12';

export type AdminSizingCategory =
  | 'tops_outerwear'
  | 'trousers'
  | 'footwear'
  | 'non_sized';

export type AdminFitType =
  | 'slim'
  | 'regular'
  | 'relaxed'
  | 'oversized'
  | 'tailored'
  | 'true_to_size'
  | 'runs_small'
  | 'runs_large';

export interface AdminSizeChartRow {
  size: string;
  chestMinCm?: number;
  chestMaxCm?: number;
  garmentChestCm?: number;
  shoulderCm?: number;
  lengthCm?: number;
  waistMinCm?: number;
  waistMaxCm?: number;
  hipMinCm?: number;
  hipMaxCm?: number;
  inseamCm?: number;
  footLengthCm?: number;
  euEquivalent?: string;
}

export interface AdminProductSizeChart {
  sizingCategory: AdminSizingCategory;
  fitType?: AdminFitType;
  fitLabel?: string;
  fitGuidance?: string;
  defaultUnit: 'cm' | 'in';
  sizeChart: AdminSizeChartRow[];
}

export type AdminRole =
  | 'OWNER'
  | 'MANAGER'
  | 'INVENTORY_STAFF'
  | 'ORDER_STAFF'
  | 'CONTENT_STAFF'
  | 'CUSTOMER_SUPPORT';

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
  | 'settings:write'
  | 'support:read'
  | 'support:write';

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
  styleTag?: string;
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
  fitProfile?: AdminProductSizeChart;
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

export interface AdminLookbookOutfit {
  id: string;
  lookCode: string;
  title: string;
  subtitle: string;
  editorialDescription: string;
  modelImage: string;
  modelCutoutImage?: string;
  productIds: string[];
  displayOrder: number;
  published: boolean;
  campaignLabel?: string;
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

export type HeroCampaignStatus = 'draft' | 'scheduled' | 'published' | 'paused' | 'expired';

export interface HeroCampaignRecord {
  id: string;
  name: string;
  internalDescription: string;
  desktopBannerUrl: string;
  mobileBannerUrl: string;
  headline: string;
  supportingText: string;
  ctaLabel: string;
  ctaDestination: string;
  startDateIst: string;
  endDateIst: string;
  priority: number;
  linkedCollectionSlug?: string;
  linkedDiscountCode?: string;
  status: HeroCampaignStatus;
}

export interface HomepageContentSchema {
  schemaVersion: string;
  status: 'draft' | 'published';
  lastSavedAtIst: string;
  lastPublishedAtIst: string;
  campaigns?: HeroCampaignRecord[];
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
  | 'payment_pending'
  | 'confirmed'
  | 'processing'
  | 'packed'
  | 'shipped'
  | 'out_for_delivery'
  | 'delivered'
  | 'cancelled'
  | 'failed'
  | 'returned'
  | 'refunded';

export type PaymentStatus = 'pending' | 'authorized' | 'paid' | 'refunded' | 'refund_required' | 'failed';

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
  paymentProvider: 'Cashfree' | 'COD';
  paymentStatus: PaymentStatus;
  refundEligible?: boolean;
  paymentRefId: string;
  orderStatus: OrderStatus;
  shippingStatus:
    | 'pending_pickup'
    | 'manifested'
    | 'dispatched'
    | 'cancelled'
    | 'not_shipped'
    | 'in_transit'
    | 'out_for_delivery'
    | 'delivered'
    | 'rto';
  trackingNumber: string | null;
  courierName: string | null;
  totalAmountInr: number;
  discountAppliedInr: number;
  refundStatus: 'none' | 'requested' | 'approved' | 'completed';
  itemCount?: number;
  items: OrderItemLine[];
  timeline: OrderTimelineEvent[];
}

export type LoyaltyTier = 'Not Enrolled' | 'Regular' | 'Loyal' | 'Elite' | 'VIP';

export type LoyaltyMembershipStatus =
  | 'active'
  | 'expired'
  | 'not_enrolled'
  | 'pending_review';

export interface AdminCustomer {
  id: string;
  fullName: string;
  email: string;
  phone: string;
  city: string;
  accountStatus: 'active' | 'restricted' | 'vip';
  totalOrders: number;
  totalSpentInr: number | null;
  joinedAtIst: string;
  lastOrderAtIst: string;
  orderNumbers: string[];
  emailVerified?: boolean | null;
  phoneVerified?: boolean | null;
  savedAddressesCount?: number | null;
  eligibleCompletedOrders?: number | null;
  deliveredOrdersCount?: number | null;
  returnedOrdersCount?: number | null;
  cancelledOrdersCount?: number | null;
  grossSpentInr?: number | null;
  refundedAmountInr?: number | null;
  netSpentInr?: number | null;
  loyaltyTier?: LoyaltyTier | null;
  loyaltyStatus?: LoyaltyMembershipStatus | null;
  loyaltyStartedAtIst?: string | null;
  loyaltyExpiresAtIst?: string | null;
  loyaltyBenefits?: string[];
  lastEligiblePurchaseAtIst?: string | null;
  hasIncompleteOrderHistory?: boolean;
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
  dispatchStatus: 'pending_pickup' | 'manifested' | 'dispatched' | 'cancelled';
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
  lastActiveAt?: string | null;
  createdAt?: string | null;
  mfaEnabled: boolean;
}

export type KnownActivityResourceType =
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

export interface ActivityLogEntry {
  id: string;
  adminId: string;
  adminName: string;
  adminRole: AdminRole;
  action: string;
  resourceType: KnownActivityResourceType | (string & {});
  resourceLabel: string;
  beforeValue?: string;
  afterValue?: string;
  metadataJson?: Record<string, unknown>;
  createdAt?: string;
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
