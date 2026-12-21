import type { GarmentSilhouette } from '@/lib/cloudinary';
import type { GarmentSize } from '@/types/catalog';

export type AddressType = 'Home' | 'Work' | 'Other';

export interface CustomerProfile {
  id: string;
  fullName: string;
  email: string;
  mobile: string;
  avatarUrl?: string | null;
  emailVerified: boolean;
  mobileVerified: boolean;
  joinedAt: string;
}

export interface UpdateCustomerProfilePayload {
  fullName: string;
  mobile: string;
  avatarUrl?: string | null;
}

export interface RecentPurchaseSummary {
  productId: string;
  slug: string;
  title: string;
  size: GarmentSize;
  purchasedAt: string;
  publicId: string;
  tone?: 'navy' | 'obsidian' | 'ivory' | 'slate';
  silhouette?: GarmentSilhouette;
}

export interface OverviewRecentOrderSummary {
  id: string;
  orderNumber: string;
  orderStatus: string;
  paymentStatus: string;
  paymentMethod: string;
  finalPayableInr: number;
  itemsCount: number;
  createdAt: string;
}

export interface DefaultAddressPreview {
  id: string;
  fullName: string;
  city: string;
  state: string;
  pinCode: string;
  addressType: AddressType | string;
  isDefault: boolean;
}

export interface BackendCustomerOverviewResponse {
  profile: CustomerProfile;
  ordersSummary: {
    totalOrders: number;
    activeOrders: number;
    deliveredOrders: number;
    cancelledOrReturnedOrders: number;
  };
  vipTier?: 'Regular' | 'Loyal' | 'Elite' | 'VIP' | 'Not Enrolled' | null;
  qualifyingOrdersCount?: number | null;
  recentOrders: OverviewRecentOrderSummary[];
  savedAddressesCount: number;
  defaultAddress: DefaultAddressPreview | null;
}

export interface CustomerAccountOverview {
  totalOrders: number;
  completedOrders: number;
  activeOrders: number;
  pendingReturns: number;
  vipTier: 'Regular' | 'Loyal' | 'Elite' | 'VIP' | 'Not Enrolled';
  qualifyingOrdersCount: number | null;
  recentPurchases: RecentPurchaseSummary[];
  recentOrders?: OverviewRecentOrderSummary[];
  savedAddressesCount?: number;
  defaultAddress?: DefaultAddressPreview | null;
}

export interface MapCoordinates {
  lat: number;
  lng: number;
}

export interface CustomerAddress {
  id: string;
  fullName: string;
  mobileNumber: string;
  houseFlatNumber: string;
  streetArea: string;
  landmark?: string;
  city: string;
  state: string;
  pinCode: string;
  country: string;
  addressType: AddressType;
  isDefault: boolean;
  mapCoordinates?: MapCoordinates | null;
  selectedLocationLabel?: string | null;
}

export type CustomerAddressInput = Omit<CustomerAddress, 'id'>;

export type OrderFilterTab = 'all' | 'active' | 'delivered' | 'cancelled' | 'returned';

export type OrderSortOrder = 'newest' | 'oldest';

export type CustomerOrderStatus =
  | 'placed'
  | 'payment_confirmed'
  | 'processing'
  | 'packed'
  | 'shipped'
  | 'out_for_delivery'
  | 'delivered'
  | 'cancelled'
  | 'returned';

export type PaymentStatus = 'paid' | 'pending' | 'failed' | 'refunded' | 'refund_required';

export type DeliveryOtpStatus =
  | 'verification_pending'
  | 'otp_verified'
  | 'delivery_completed'
  | 'unavailable';

export type OrderTrackingStageKey =
  | 'order_placed'
  | 'payment_confirmed'
  | 'processing'
  | 'packed'
  | 'shipped'
  | 'out_for_delivery'
  | 'delivered';

export interface OrderTrackingStage {
  key: OrderTrackingStageKey;
  label: string;
  status: 'completed' | 'current' | 'upcoming';
  timestamp: string | null;
  description: string;
  locationOrHub?: string | null;
}

export interface OrderLineItem {
  id: string;
  productId: string;
  slug: string;
  title: string;
  subtitle: string;
  sku: string;
  hsnCode?: string;
  size: GarmentSize;
  colorName: string;
  quantity: number;
  unitPriceInr: number;
  discountInr: number;
  lineTotalInr: number;
  publicId: string;
  tone?: 'navy' | 'obsidian' | 'ivory' | 'slate';
  silhouette?: GarmentSilhouette;
  eligibleForReview: boolean;
  existingReviewId?: string | null;
}

export interface OrderBillingBreakdown {
  productSubtotalInr: number;
  productDiscountInr: number;
  couponCode?: string | null;
  couponDiscountInr: number;
  deliveryFeeInr: number;
  packagingFeeInr: number;
  otherFeeInr: number;
  taxableAmountInr: number;
  cgstInr: number;
  sgstInr: number;
  igstInr: number;
  taxInclusive: boolean;
  finalPayableInr: number;
  invoiceNumber?: string | null;
  invoiceAvailable: boolean;
}

export interface CustomerOrder {
  id: string;
  orderNumber: string;
  orderDate: string;
  orderStatus: CustomerOrderStatus;
  paymentStatus: PaymentStatus;
  paymentMethod: string;
  estimatedDeliveryText: string;
  trackingNumber?: string | null;
  courierName?: string | null;
  deliveryOtpStatus: DeliveryOtpStatus;
  deliveryOtpVerifiedAt?: string | null;
  shippingAddress: CustomerAddress;
  billing: OrderBillingBreakdown;
  items: OrderLineItem[];
  timeline: OrderTrackingStage[];
}

export type FittingFeedback = 'Runs Small' | 'True to Fit' | 'Runs Large';

export interface ProductReviewInput {
  orderId: string;
  productId: string;
  rating: number;
  fabricRating: number;
  qualityRating: number;
  fitting: FittingFeedback;
  comment: string;
  photoNames: string[];
}

export interface ProductReviewRecord {
  id: string;
  orderId: string;
  orderNumber: string;
  productId: string;
  productSlug: string;
  productTitle: string;
  rating: number;
  fabricRating: number;
  qualityRating: number;
  fitting: FittingFeedback;
  comment: string;
  verifiedPurchase: boolean;
  moderationStatus: 'pending_review' | 'approved' | 'rejected';
  createdAt: string;
  photoUrls: string[];
}

export interface AccountDataResult<T> {
  data: T;
  source: 'api' | 'dev_fixture';
}
