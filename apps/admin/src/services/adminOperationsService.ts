import { adminApiClient } from '@/services/adminApiClient';
import type {
  ActivityLogEntry,
  AdminCollection,
  AdminOrder,
  AdminProduct,
  AdminProductVariant,
  AdminRole,
  DropScheduleItem,
  OrderStatus,
  PreOrderCampaign,
  PreOrderCustomerRecord,
  PreOrderStatus,
  ProductStatus,
  ShipmentRecord,
  StaffMember,
  StockMovementRecord,
} from '@/types/admin';

function makeIdempotencyKey(prefix: string): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(16).slice(2, 10)}`;
  return `${prefix}-${rand}`;
}

export interface AdminDashboardSummaryDto {
  kpis: {
    pendingOrdersCount?: number;
    shippedOrdersCount?: number;
    deliveredOrdersCount?: number;
    lowStockVariantsCount?: number;
    outOfStockVariantsCount?: number;
    activePreOrdersCount?: number;
    upcomingDropsCount?: number;
    pendingReturnsCount?: number;
  };
  recentLogs?: ActivityLogEntry[];
}

export async function fetchAdminDashboardSummary(): Promise<AdminDashboardSummaryDto> {
  const res = await adminApiClient.get<AdminDashboardSummaryDto>('/admin/dashboard/summary');
  return res.data;
}

// ============================================================================
// Catalog, Variants & Signed Cloudinary Media (e8e67f65)
// ============================================================================

export async function fetchAdminProducts(): Promise<AdminProduct[]> {
  const res = await adminApiClient.get<{ items: AdminProduct[] } | AdminProduct[]>('/admin/products');
  return Array.isArray(res.data) ? res.data : (res.data?.items ?? []);
}

export async function createAdminProduct(
  product: AdminProduct
): Promise<AdminProduct> {
  const res = await adminApiClient.post<{ product?: AdminProduct } | AdminProduct>('/admin/products', {
    slug: product.slug,
    skuPrefix: product.skuPrefix,
    name: product.name,
    description: product.description || product.name,
    brand: product.brand,
    category: product.category,
    collection: product.collection,
    regularPriceInr: product.regularPriceInr,
    salePriceInr: product.salePriceInr,
    costPriceInr: product.costPriceInr,
    status: product.status,
    preOrderEnabled: product.preOrderEnabled,
    media: product.media,
    specs: product.specs,
    variants: product.variants.map((v) => ({
      sku: v.sku,
      size: v.size,
      colorName: v.colorName,
      colorHex: v.colorHex,
      initialStockQty: v.stockQty,
      lowStockThreshold: v.lowStockThreshold,
      priceOverrideInr: v.priceOverrideInr,
    })),
  });
  return 'product' in res.data && res.data.product
    ? res.data.product
    : (res.data as AdminProduct);
}

export async function updateAdminProduct(product: AdminProduct): Promise<AdminProduct> {
  const res = await adminApiClient.patch<{ product?: AdminProduct } | AdminProduct>(
    `/admin/products/${encodeURIComponent(product.id)}`,
    {
      slug: product.slug,
      skuPrefix: product.skuPrefix,
      name: product.name,
      description: product.description,
      brand: product.brand,
      category: product.category,
      collection: product.collection,
      regularPriceInr: product.regularPriceInr,
      salePriceInr: product.salePriceInr,
      costPriceInr: product.costPriceInr,
      preOrderEnabled: product.preOrderEnabled,
      media: product.media,
      specs: product.specs,
    }
  );
  return 'product' in res.data && res.data.product
    ? res.data.product
    : (res.data as AdminProduct);
}

export async function updateAdminProductStatus(
  productId: string,
  status: ProductStatus
): Promise<AdminProduct> {
  const action =
    status === 'published' ? 'publish' : status === 'archived' ? 'archive' : 'unpublish';
  const res = await adminApiClient.post<{ product?: AdminProduct } | AdminProduct>(
    `/admin/products/${encodeURIComponent(productId)}/${action}`,
    {}
  );
  return 'product' in res.data && res.data.product
    ? res.data.product
    : (res.data as AdminProduct);
}

export async function duplicateAdminProduct(productId: string): Promise<AdminProduct> {
  const res = await adminApiClient.post<{ product?: AdminProduct } | AdminProduct>(
    `/admin/products/${encodeURIComponent(productId)}/duplicate`,
    {}
  );
  return 'product' in res.data && res.data.product
    ? res.data.product
    : (res.data as AdminProduct);
}

export async function createAdminProductVariant(
  productId: string,
  variant: Omit<AdminProductVariant, 'id' | 'stockQty'>
): Promise<AdminProductVariant> {
  const res = await adminApiClient.post<{ variant?: AdminProductVariant } | AdminProductVariant>(
    `/admin/products/${encodeURIComponent(productId)}/variants`,
    variant
  );
  return 'variant' in res.data && res.data.variant
    ? res.data.variant
    : (res.data as AdminProductVariant);
}

export async function updateAdminVariant(
  variantId: string,
  payload: Partial<Omit<AdminProductVariant, 'id' | 'stockQty'>>
): Promise<AdminProductVariant> {
  const res = await adminApiClient.patch<{ variant?: AdminProductVariant } | AdminProductVariant>(
    `/admin/variants/${encodeURIComponent(variantId)}`,
    payload
  );
  return 'variant' in res.data && res.data.variant
    ? res.data.variant
    : (res.data as AdminProductVariant);
}

export interface AdminMediaSignatureResult {
  provider?: 'cloudinary';
  uploadUrl?: string;
  cloudName: string;
  apiKey: string;
  timestamp: number;
  signature: string;
  folder: string;
  publicId: string;
  resourceType?: string;
}

/**
 * 2-step signed Cloudinary upload for Admin Catalog media:
 * 1) POST /api/v1/admin/media/upload-signature ({ folder: 'products'|'collections'|'drops'|'homepage', resourceType })
 * 2) Direct Cloudinary upload without cookies
 */
export async function uploadAdminSignedMedia(
  file: File,
  folder: 'products' | 'collections' | 'drops' | 'homepage' = 'products',
  resourceType: 'image' | 'video' | 'raw' = 'image'
): Promise<{ publicId: string; secureUrl: string }> {
  const publicIdPrefix = file.name.replace(/\.[^/.]+$/, '').slice(0, 48) || undefined;
  const sigRes = await adminApiClient.post<
    { upload?: AdminMediaSignatureResult } | AdminMediaSignatureResult
  >('/admin/media/upload-signature', {
    folder,
    ...(publicIdPrefix ? { publicIdPrefix } : {}),
    resourceType,
  });

  const sig =
    'upload' in sigRes.data && sigRes.data.upload
      ? sigRes.data.upload
      : (sigRes.data as AdminMediaSignatureResult);

  const uploadUrl =
    sig.uploadUrl ||
    `https://api.cloudinary.com/v1_1/${encodeURIComponent(sig.cloudName)}/${encodeURIComponent(sig.resourceType || resourceType)}/upload`;

  const fd = new FormData();
  fd.append('file', file);
  fd.append('api_key', sig.apiKey);
  fd.append('timestamp', String(sig.timestamp));
  fd.append('signature', sig.signature);
  if (sig.folder) fd.append('folder', sig.folder);
  if (sig.publicId) fd.append('public_id', sig.publicId);

  const cloudRes = await fetch(uploadUrl, { method: 'POST', body: fd });
  if (!cloudRes.ok) {
    throw new Error(`Cloudinary Admin media upload failed (${cloudRes.status}).`);
  }
  const body = (await cloudRes.json()) as { public_id?: string; secure_url?: string };
  if (!body.secure_url) {
    throw new Error('Cloudinary did not return a secure URL.');
  }
  return {
    publicId: body.public_id || sig.publicId,
    secureUrl: body.secure_url,
  };
}

export async function attachAdminProductImage(
  productId: string,
  payload: {
    publicId: string;
    url: string;
    alt?: string;
    isPrimary?: boolean;
    sortOrder?: number;
    variantType?: 'front' | 'back' | 'detail' | 'gallery';
  }
): Promise<unknown> {
  const res = await adminApiClient.post(
    `/admin/products/${encodeURIComponent(productId)}/images`,
    payload
  );
  return res.data;
}

// ============================================================================
// Inventory & Movements (e8e67f65)
// ============================================================================

export async function fetchAdminInventoryMovements(): Promise<StockMovementRecord[]> {
  const res = await adminApiClient.get<{ items: StockMovementRecord[] } | StockMovementRecord[]>(
    '/admin/inventory/movements'
  );
  return Array.isArray(res.data) ? res.data : (res.data?.items ?? []);
}

export async function adjustAdminInventoryVariant(
  variantId: string,
  payload: { newQty?: number; deltaQty?: number; lowStockThreshold?: number; reason: string }
): Promise<{ variant: AdminProductVariant; movement?: StockMovementRecord }> {
  const res = await adminApiClient.patch<{
    variant: AdminProductVariant;
    movement?: StockMovementRecord;
  }>(`/admin/inventory/variants/${encodeURIComponent(variantId)}`, payload, {
    headers: { 'Idempotency-Key': makeIdempotencyKey(`inv-${variantId}`) },
  });
  return res.data;
}

// ============================================================================
// Collections & Drops (e8e67f65)
// ============================================================================

export async function fetchAdminCollections(): Promise<AdminCollection[]> {
  const res = await adminApiClient.get<{ items: AdminCollection[] } | AdminCollection[]>(
    '/admin/collections'
  );
  return Array.isArray(res.data) ? res.data : (res.data?.items ?? []);
}

export async function saveAdminCollection(
  collection: AdminCollection,
  isNew: boolean
): Promise<AdminCollection> {
  const unwrapCol = (d: { collection?: AdminCollection } | AdminCollection): AdminCollection =>
    'collection' in d && d.collection ? d.collection : (d as AdminCollection);

  const saved = isNew
    ? unwrapCol(
      (
        await adminApiClient.post<{ collection?: AdminCollection } | AdminCollection>(
          '/admin/collections',
          {
            slug: collection.slug,
            title: collection.title,
            description: collection.description,
            coverImageUrl: collection.coverImageUrl,
            productIds: collection.productIds,
            sortOrder: collection.sortOrder,
            published: collection.published,
            launchDateIst: collection.launchDateIst,
            closingDateIst: collection.closingDateIst,
          }
        )
      ).data
    )
    : unwrapCol(
      (
        await adminApiClient.patch<{ collection?: AdminCollection } | AdminCollection>(
          `/admin/collections/${encodeURIComponent(collection.id)}`,
          {
            title: collection.title,
            description: collection.description,
            coverImageUrl: collection.coverImageUrl,
            sortOrder: collection.sortOrder,
            launchDateIst: collection.launchDateIst,
            closingDateIst: collection.closingDateIst,
          }
        )
      ).data
    );

  if (Array.isArray(collection.productIds)) {
    const putRes = await adminApiClient.put<{ collection?: AdminCollection } | AdminCollection>(
      `/admin/collections/${encodeURIComponent(saved.id || collection.id)}/products`,
      { productIds: collection.productIds }
    );
    return unwrapCol(putRes.data);
  }
  return saved;
}

export async function toggleAdminCollectionPublished(
  id: string,
  published: boolean
): Promise<AdminCollection> {
  const endpoint = published
    ? `/admin/collections/${encodeURIComponent(id)}/activate`
    : `/admin/collections/${encodeURIComponent(id)}/archive`;
  const res = await adminApiClient.post<{ collection?: AdminCollection } | AdminCollection>(
    endpoint,
    {}
  );
  return 'collection' in res.data && res.data.collection
    ? res.data.collection
    : (res.data as AdminCollection);
}

export async function fetchAdminDrops(): Promise<DropScheduleItem[]> {
  const res = await adminApiClient.get<{ items: DropScheduleItem[] } | DropScheduleItem[]>(
    '/admin/drops'
  );
  return Array.isArray(res.data) ? res.data : (res.data?.items ?? []);
}

export async function saveAdminDrop(
  drop: DropScheduleItem,
  isNew: boolean
): Promise<DropScheduleItem> {
  const unwrapDrop = (d: { drop?: DropScheduleItem } | DropScheduleItem): DropScheduleItem =>
    'drop' in d && d.drop ? d.drop : (d as DropScheduleItem);

  if (isNew) {
    const res = await adminApiClient.post<{ drop?: DropScheduleItem } | DropScheduleItem>(
      '/admin/drops',
      {
        code: drop.code,
        title: drop.title,
        launchDateIst: drop.launchDateIst,
        endDateIst: drop.endDateIst,
        campaignBannerUrl: drop.campaignBannerUrl,
        productIds: drop.productIds,
        preOrderEnabled: drop.preOrderEnabled,
      }
    );
    return unwrapDrop(res.data);
  }

  const res = await adminApiClient.patch<{ drop?: DropScheduleItem } | DropScheduleItem>(
    `/admin/drops/${encodeURIComponent(drop.id)}`,
    {
      title: drop.title,
      launchDateIst: drop.launchDateIst,
      endDateIst: drop.endDateIst,
      campaignBannerUrl: drop.campaignBannerUrl,
      productIds: drop.productIds,
      preOrderEnabled: drop.preOrderEnabled,
    }
  );
  return unwrapDrop(res.data);
}

export async function evaluateAdminDropSchedule(
  id: string,
  atTimeIso?: string
): Promise<DropScheduleItem> {
  const res = await adminApiClient.post<{ drop?: DropScheduleItem } | DropScheduleItem>(
    `/admin/drops/${encodeURIComponent(id)}/evaluate-schedule`,
    atTimeIso ? { atTimeIso } : {}
  );
  return 'drop' in res.data && res.data.drop ? res.data.drop : (res.data as DropScheduleItem);
}

// ============================================================================
// Pre-Orders (e8e67f65)
// ============================================================================

export async function fetchAdminPreOrders(): Promise<PreOrderCampaign[]> {
  const res = await adminApiClient.get<{ items: PreOrderCampaign[] } | PreOrderCampaign[]>(
    '/admin/pre-orders'
  );
  return Array.isArray(res.data) ? res.data : (res.data?.items ?? []);
}

export async function saveAdminPreOrder(
  campaign: PreOrderCampaign,
  isNew: boolean
): Promise<PreOrderCampaign> {
  const unwrap = (d: { campaign?: PreOrderCampaign } | PreOrderCampaign): PreOrderCampaign =>
    'campaign' in d && d.campaign ? d.campaign : (d as PreOrderCampaign);

  if (isNew) {
    const res = await adminApiClient.post<{ campaign?: PreOrderCampaign } | PreOrderCampaign>(
      '/admin/pre-orders',
      {
        productId: campaign.productId,
        productName: campaign.productName,
        skuPrefix: campaign.skuPrefix,
        isNewDraft: campaign.isNewDraft,
        imageUrl: campaign.imageUrl,
        preOrderPriceInr: campaign.preOrderPriceInr,
        openDateIst: campaign.openDateIst,
        closeDateIst: campaign.closeDateIst,
        estimatedDispatchDateIst: campaign.estimatedDispatchDateIst,
        maxQuantityLimit: campaign.maxQuantityLimit,
        enabled: campaign.enabled,
        status: campaign.status,
        notes: campaign.notes,
      }
    );
    return unwrap(res.data);
  }

  const res = await adminApiClient.patch<{ campaign?: PreOrderCampaign } | PreOrderCampaign>(
    `/admin/pre-orders/${encodeURIComponent(campaign.id)}`,
    {
      productName: campaign.productName,
      preOrderPriceInr: campaign.preOrderPriceInr,
      openDateIst: campaign.openDateIst,
      closeDateIst: campaign.closeDateIst,
      estimatedDispatchDateIst: campaign.estimatedDispatchDateIst,
      maxQuantityLimit: campaign.maxQuantityLimit,
      status: campaign.status,
      notes: campaign.notes,
    }
  );
  return unwrap(res.data);
}

export async function updateAdminPreOrderStatus(
  id: string,
  status: PreOrderStatus
): Promise<PreOrderCampaign> {
  const res = await adminApiClient.patch<{ campaign?: PreOrderCampaign } | PreOrderCampaign>(
    `/admin/pre-orders/${encodeURIComponent(id)}`,
    { status }
  );
  return 'campaign' in res.data && res.data.campaign
    ? res.data.campaign
    : (res.data as PreOrderCampaign);
}

export async function toggleAdminPreOrderEnabled(
  id: string,
  enabled: boolean
): Promise<PreOrderCampaign> {
  const endpoint = enabled
    ? `/admin/pre-orders/${encodeURIComponent(id)}/activate`
    : `/admin/pre-orders/${encodeURIComponent(id)}/deactivate`;
  const res = await adminApiClient.post<{ campaign?: PreOrderCampaign } | PreOrderCampaign>(
    endpoint,
    {}
  );
  return 'campaign' in res.data && res.data.campaign
    ? res.data.campaign
    : (res.data as PreOrderCampaign);
}

export async function fetchAdminPreOrderCustomers(
  campaignId: string
): Promise<PreOrderCustomerRecord[]> {
  const res = await adminApiClient.get<
    { items: PreOrderCustomerRecord[] } | PreOrderCustomerRecord[]
  >(`/admin/pre-orders/${encodeURIComponent(campaignId)}/customers`);
  return Array.isArray(res.data) ? res.data : (res.data?.items ?? []);
}

import { formatIstShort } from '@/utils/format';

// ============================================================================
// Orders, Fulfillments, Shipments, Refunds & Delivery OTP Issue (e8e67f65)
// ============================================================================

function deriveShippingStatusFromOrder(
  orderStatus: OrderStatus,
  rawShippingStatus?: unknown
): AdminOrder['shippingStatus'] {
  if (typeof rawShippingStatus === 'string' && rawShippingStatus.length > 0) {
    return rawShippingStatus as AdminOrder['shippingStatus'];
  }
  switch (orderStatus) {
    case 'delivered':
      return 'delivered';
    case 'out_for_delivery':
      return 'out_for_delivery';
    case 'shipped':
      return 'in_transit';
    case 'packed':
      return 'manifested';
    case 'cancelled':
    case 'failed':
      return 'cancelled';
    case 'returned':
    case 'refunded':
      // Never invent courier RTO when no shipment delivery status exists.
      return 'not_shipped';
    default:
      return 'not_shipped';
  }
}

function formatShippingAddressValue(raw: unknown, rec: Record<string, unknown>): string {
  if (typeof raw === 'string' && raw.trim().length > 0) return raw.trim();
  if (raw && typeof raw === 'object') {
    const addr = raw as Record<string, unknown>;
    const parts = [
      addr.houseFlatNumber,
      addr.streetArea,
      addr.city,
      addr.state,
      addr.pinCode,
    ]
      .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
      .map((v) => v.trim());
    if (parts.length > 0) return parts.join(', ');
  }
  const city = typeof rec.destinationCity === 'string' ? rec.destinationCity.trim() : '';
  const state = typeof rec.destinationState === 'string' ? rec.destinationState.trim() : '';
  if (city && state) return `${city}, ${state}`;
  return city || state || 'Address available in detail view';
}

function normalizeOrderItemLine(raw: unknown): AdminOrder['items'][number] {
  if (!raw || typeof raw !== 'object') {
    throw new Error('Malformed order item received from Admin API.');
  }
  const item = raw as Record<string, unknown>;
  const qty = Number(item.quantity ?? 1);
  const unitPriceInr =
    typeof item.unitPriceInr === 'number'
      ? item.unitPriceInr
      : typeof item.unitSellingPaise === 'number'
        ? Math.round(item.unitSellingPaise / 100)
        : 0;
  return {
    id: String(item.id ?? `${item.productId ?? 'item'}-${item.sku ?? 'sku'}`),
    productId: String(item.productId ?? ''),
    productName: String(item.productName ?? item.title ?? 'Order item'),
    sku: String(item.sku ?? ''),
    size: (item.size as AdminOrder['items'][number]['size']) ?? 'M',
    colorName: String(item.colorName ?? 'Default'),
    quantity: Number.isFinite(qty) && qty > 0 ? qty : 1,
    unitPriceInr: Number.isFinite(unitPriceInr) ? unitPriceInr : 0,
    isPreOrder: Boolean(item.isPreOrder),
  };
}

function normalizeOrderTimelineEvent(raw: unknown, index = 0): AdminOrder['timeline'][number] {
  if (!raw || typeof raw !== 'object') {
    throw new Error('Malformed order timeline entry received from Admin API.');
  }
  const ev = raw as Record<string, unknown>;
  const timestamp = String(ev.timestamp ?? '');
  return {
    id: String(ev.id ?? `${ev.key ?? 'ev'}-${timestamp || index}`),
    timestampIst: String(ev.timestampIst ?? (timestamp ? formatIstShort(timestamp) : '—')),
    statusLabel: String(ev.statusLabel ?? ev.label ?? ev.status ?? ev.key ?? 'Updated'),
    actor: String(ev.actor ?? ev.locationOrHub ?? 'VIDEYA System'),
    note: String(ev.note ?? ev.description ?? ''),
  };
}

/**
 * Normalizes backend AdminOrderSummaryDto, AdminOrderDetailDto, or OrderRecord
 * into the AdminOrder view model. Fails closed on non-object or malformed payloads.
 */
export function normalizeAdminOrder(raw: unknown): AdminOrder {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('Malformed order payload received from Admin API.');
  }
  const rec = raw as Record<string, unknown>;
  const id = typeof rec.id === 'string' ? rec.id.trim() : '';
  const orderNumber = typeof rec.orderNumber === 'string' ? rec.orderNumber.trim() : '';
  const orderStatus = typeof rec.orderStatus === 'string' ? (rec.orderStatus as OrderStatus) : null;
  const paymentStatus =
    typeof rec.paymentStatus === 'string' ? (rec.paymentStatus as AdminOrder['paymentStatus']) : null;

  if (!id || !orderNumber || !orderStatus || !paymentStatus) {
    throw new Error('Incomplete order payload received from Admin API.');
  }

  const billing =
    rec.billing && typeof rec.billing === 'object'
      ? (rec.billing as Record<string, unknown>)
      : null;

  const rawItems = rec.items;
  if (rawItems !== undefined && !Array.isArray(rawItems)) {
    throw new Error('Malformed order items field received from Admin API.');
  }
  const items = Array.isArray(rawItems) ? rawItems.map(normalizeOrderItemLine) : [];

  const rawTimeline = rec.timeline;
  if (rawTimeline !== undefined && !Array.isArray(rawTimeline)) {
    throw new Error('Malformed order timeline field received from Admin API.');
  }
  const timeline = Array.isArray(rawTimeline) ? rawTimeline.map(normalizeOrderTimelineEvent) : [];

  const computedItemCount =
    items.length > 0
      ? items.reduce((sum, i) => sum + i.quantity, 0)
      : typeof rec.itemCount === 'number' && Number.isFinite(rec.itemCount)
        ? Math.max(0, Math.floor(rec.itemCount))
        : 0;

  const totalAmountInr =
    typeof rec.totalAmountInr === 'number' && Number.isFinite(rec.totalAmountInr)
      ? rec.totalAmountInr
      : billing && typeof billing.finalPayableInr === 'number'
        ? billing.finalPayableInr
        : 0;

  const discountAppliedInr =
    typeof rec.discountAppliedInr === 'number' && Number.isFinite(rec.discountAppliedInr)
      ? rec.discountAppliedInr
      : billing
        ? Math.round(
          (Number(billing.productDiscountPaise ?? 0) +
            Number(billing.couponDiscountPaise ?? 0)) /
          100
        )
        : 0;

  const createdAtRaw = typeof rec.createdAt === 'string' ? rec.createdAt : '';
  const orderDateIst =
    typeof rec.orderDateIst === 'string' && rec.orderDateIst.trim().length > 0
      ? rec.orderDateIst
      : createdAtRaw
        ? formatIstShort(createdAtRaw)
        : '—';

  const shippingObj =
    rec.shippingAddress && typeof rec.shippingAddress === 'object'
      ? (rec.shippingAddress as Record<string, unknown>)
      : null;

  const shipmentObj =
    rec.shipment && typeof rec.shipment === 'object'
      ? (rec.shipment as Record<string, unknown>)
      : null;

  const refundObj =
    rec.refund && typeof rec.refund === 'object'
      ? (rec.refund as Record<string, unknown>)
      : null;

  const refundStatus: AdminOrder['refundStatus'] =
    rec.refundStatus === 'requested' ||
      rec.refundStatus === 'approved' ||
      rec.refundStatus === 'completed'
      ? rec.refundStatus
      : refundObj?.status === 'completed' || paymentStatus === 'refunded'
        ? 'completed'
        : refundObj?.status === 'pending'
          ? 'requested'
          : 'none';

  return {
    id,
    orderNumber,
    customerId: String(rec.customerId ?? ''),
    customerName: String(rec.customerName ?? shippingObj?.fullName ?? 'Customer'),
    customerEmail: String(rec.customerEmail ?? ''),
    customerPhone: String(rec.customerPhone ?? shippingObj?.mobileNumber ?? ''),
    shippingAddress: formatShippingAddressValue(rec.shippingAddress, rec),
    orderDateIst,
    paymentProvider:
      rec.paymentProvider === 'COD' || rec.paymentMethod === 'cod' ? 'COD' : 'Cashfree',
    paymentStatus,
    ...(typeof rec.refundEligible === 'boolean' ? { refundEligible: rec.refundEligible } : {}),
    paymentRefId: String(rec.paymentRefId ?? rec.gatewayOrderRef ?? ''),
    orderStatus,
    shippingStatus: deriveShippingStatusFromOrder(
      orderStatus,
      rec.shippingStatus ?? shipmentObj?.deliveryStatus
    ),
    trackingNumber:
      typeof rec.trackingNumber === 'string'
        ? rec.trackingNumber
        : typeof shipmentObj?.trackingNumber === 'string'
          ? shipmentObj.trackingNumber
          : null,
    courierName:
      typeof rec.courierName === 'string'
        ? rec.courierName
        : typeof shipmentObj?.courierName === 'string'
          ? shipmentObj.courierName
          : null,
    totalAmountInr,
    discountAppliedInr,
    refundStatus,
    itemCount: computedItemCount,
    items,
    timeline,
  };
}

export async function fetchAdminOrders(): Promise<AdminOrder[]> {
  const res = await adminApiClient.get<{ items?: unknown[] } | unknown[]>('/admin/orders');
  const rawList = Array.isArray(res.data)
    ? res.data
    : res.data && typeof res.data === 'object' && Array.isArray(res.data.items)
      ? res.data.items
      : null;
  if (rawList === null) {
    throw new Error('Malformed orders list response received from Admin API.');
  }
  return rawList.map(normalizeAdminOrder);
}

export async function fetchAdminOrderDetail(orderId: string): Promise<AdminOrder> {
  const res = await adminApiClient.get<{ order?: unknown } | unknown>(
    `/admin/orders/${encodeURIComponent(orderId)}`
  );
  const rawOrder =
    res.data && typeof res.data === 'object' && 'order' in res.data
      ? (res.data as { order?: unknown }).order
      : res.data;
  return normalizeAdminOrder(rawOrder);
}

export async function updateAdminOrderStatus(
  orderId: string,
  nextStatus: OrderStatus,
  note?: string
): Promise<AdminOrder> {
  const res = await adminApiClient.patch<{ order?: unknown } | unknown>(
    `/admin/orders/${encodeURIComponent(orderId)}/status`,
    { nextStatus, ...(note?.trim() ? { note: note.trim() } : {}) }
  );
  const rawOrder =
    res.data && typeof res.data === 'object' && 'order' in res.data
      ? (res.data as { order?: unknown }).order
      : res.data;
  return normalizeAdminOrder(rawOrder);
}

export async function cancelAdminOrder(orderId: string, reason: string): Promise<AdminOrder> {
  const res = await adminApiClient.post<{ order?: unknown } | unknown>(
    `/admin/orders/${encodeURIComponent(orderId)}/cancel`,
    { reason: reason.trim() }
  );
  const rawOrder =
    res.data && typeof res.data === 'object' && 'order' in res.data
      ? (res.data as { order?: unknown }).order
      : res.data;
  return normalizeAdminOrder(rawOrder);
}

export async function refundAdminOrder(
  orderId: string,
  payload: { reason: string; amountPaise?: number }
): Promise<unknown> {
  const res = await adminApiClient.post(
    `/admin/orders/${encodeURIComponent(orderId)}/refund`,
    {
      reason: payload.reason.trim(),
      ...(typeof payload.amountPaise === 'number' ? { amountPaise: payload.amountPaise } : {}),
      outboxDedupKey: makeIdempotencyKey(`ord-refund-${orderId}`),
    }
  );
  return res.data;
}

export async function fulfillAdminOrder(
  orderId: string,
  payload: { preferredCourier?: string; dispatchNow?: boolean } = {}
): Promise<{ order?: AdminOrder; shipment?: ShipmentRecord; created?: boolean }> {
  const idempotencyKey = makeIdempotencyKey(`fulfill-${orderId}`);
  const res = await adminApiClient.post<
    { order?: AdminOrder; shipment?: ShipmentRecord; created?: boolean }
  >(
    `/admin/orders/${encodeURIComponent(orderId)}/fulfill`,
    {
      ...(payload.preferredCourier ? { preferredCourier: payload.preferredCourier } : {}),
      ...(typeof payload.dispatchNow === 'boolean' ? { dispatchNow: payload.dispatchNow } : {}),
      idempotencyKey,
    },
    { headers: { 'Idempotency-Key': idempotencyKey } }
  );
  return {
    ...res.data,
    ...(res.data?.order ? { order: normalizeAdminOrder(res.data.order) } : {}),
  };
}

export async function issueAdminOrderDeliveryOtp(
  orderId: string
): Promise<{ challengeId: string; orderId: string; orderNumber: string; expiresAt: string; sent: boolean }> {
  const res = await adminApiClient.post<{
    challengeId: string;
    orderId: string;
    orderNumber: string;
    expiresAt: string;
    sent: boolean;
  }>(`/admin/orders/${encodeURIComponent(orderId)}/delivery-otp/issue`, {});
  return res.data;
}

export async function fetchAdminShipments(): Promise<ShipmentRecord[]> {
  const res = await adminApiClient.get<{ items: ShipmentRecord[] } | ShipmentRecord[]>(
    '/admin/shipments'
  );
  return Array.isArray(res.data) ? res.data : (res.data?.items ?? []);
}

export async function manifestAdminOrderShipment(
  orderId: string,
  payload: { preferredCourier?: string; dispatchNow?: boolean } = {}
): Promise<ShipmentRecord> {
  const idempotencyKey = makeIdempotencyKey(`manifest-${orderId}`);
  const res = await adminApiClient.post<{ shipment?: ShipmentRecord; created?: boolean } | ShipmentRecord>(
    '/admin/shipping/manifest',
    {
      orderId,
      ...(payload.preferredCourier ? { preferredCourier: payload.preferredCourier } : {}),
      ...(typeof payload.dispatchNow === 'boolean' ? { dispatchNow: payload.dispatchNow } : {}),
      idempotencyKey,
    },
    { headers: { 'Idempotency-Key': idempotencyKey } }
  );
  return 'shipment' in res.data && res.data.shipment
    ? res.data.shipment
    : (res.data as ShipmentRecord);
}

// ============================================================================
// Staff & Activity Logs (e8e67f65)
// ============================================================================

function formatOpsTimestampIst(raw?: string | null, fallback = 'Never'): string {
  const clean = (raw ?? '').trim();
  if (!clean) return fallback;
  if (/ist$/i.test(clean)) return clean;
  const parsed = Date.parse(clean);
  if (Number.isNaN(parsed)) return clean;
  return (
    new Date(parsed).toLocaleString('en-IN', {
      timeZone: 'Asia/Kolkata',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    }) + ' IST'
  );
}

const SENSITIVE_AUDIT_KEY_RE =
  /(password|passphrase|secret|token|hash|otp|cookie|authorization|apikey|api_key|private|session_key|recovery_code)/i;

function redactAuditValue(input: unknown, depth = 0): unknown {
  if (input === null || input === undefined) return undefined;
  if (depth > 4) return '[TRUNCATED]';
  if (typeof input === 'string') {
    if (/Bearer\s+[A-Za-z0-9._-]+/i.test(input)) return '[REDACTED_BEARER]';
    if (/eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/.test(input)) return '[REDACTED_JWT]';
    return input;
  }
  if (Array.isArray(input)) {
    return input.map((v) => redactAuditValue(v, depth + 1));
  }
  if (typeof input === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(input as Record<string, unknown>)) {
      if (SENSITIVE_AUDIT_KEY_RE.test(k)) {
        out[k] = '[REDACTED]';
      } else {
        out[k] = redactAuditValue(v, depth + 1);
      }
    }
    return out;
  }
  return input;
}

function serializeAuditSnapshot(raw: unknown): string | undefined {
  if (raw === null || raw === undefined) return undefined;
  const safe = redactAuditValue(raw);
  if (typeof safe === 'string') return safe.trim() || undefined;
  try {
    return JSON.stringify(safe);
  } catch {
    return '[UNSERIALIZABLE_SNAPSHOT]';
  }
}

export function normalizeStaffMemberDto(raw: StaffMember & { lastActiveAt?: string | null; createdAt?: string | null }): StaffMember {
  return {
    id: raw.id,
    name: raw.name || 'Unnamed Staff',
    email: raw.email,
    role: raw.role,
    active: Boolean(raw.active),
    mfaEnabled: Boolean(raw.mfaEnabled),
    lastActiveAt: raw.lastActiveAt ?? null,
    createdAt: raw.createdAt ?? null,
    lastActiveIst:
      raw.lastActiveIst && raw.lastActiveIst.trim()
        ? raw.lastActiveIst
        : formatOpsTimestampIst(raw.lastActiveAt, 'Never'),
  };
}

export function normalizeActivityLogDto(
  raw: ActivityLogEntry & { beforeValue?: unknown; afterValue?: unknown; metadataJson?: unknown; createdAt?: string }
): ActivityLogEntry {
  const createdAt = raw.createdAt ?? undefined;
  const safeMeta =
    raw.metadataJson && typeof raw.metadataJson === 'object' && !Array.isArray(raw.metadataJson)
      ? (redactAuditValue(raw.metadataJson) as Record<string, unknown>)
      : undefined;

  return {
    id: raw.id,
    adminId: raw.adminId || 'system',
    adminName: raw.adminName || 'System / Unspecified',
    adminRole: raw.adminRole,
    action: raw.action || 'UNSPECIFIED_ACTION',
    resourceType: raw.resourceType || 'system',
    resourceLabel: raw.resourceLabel || '—',
    beforeValue: serializeAuditSnapshot(raw.beforeValue),
    afterValue: serializeAuditSnapshot(raw.afterValue),
    metadataJson: safeMeta,
    createdAt,
    timestampIst:
      raw.timestampIst && raw.timestampIst.trim()
        ? raw.timestampIst
        : formatOpsTimestampIst(createdAt, 'Unknown Time'),
  };
}

export async function fetchAdminStaffMembers(): Promise<StaffMember[]> {
  const res = await adminApiClient.get<StaffMember[] | { items: StaffMember[] }>('/admin/staff');
  const rows = Array.isArray(res.data) ? res.data : (res.data?.items ?? []);
  return rows.map(normalizeStaffMemberDto);
}

export async function inviteAdminStaffMember(payload: {
  name: string;
  email: string;
  role: AdminRole;
}): Promise<{ staff?: StaffMember; invitation?: unknown }> {
  const res = await adminApiClient.post<{ staff?: StaffMember; invitation?: unknown }>(
    '/admin/staff/invite',
    payload
  );
  return {
    ...res.data,
    staff: res.data?.staff ? normalizeStaffMemberDto(res.data.staff) : undefined,
  };
}

export async function updateAdminStaffStatus(
  staffId: string,
  active: boolean
): Promise<StaffMember> {
  const res = await adminApiClient.patch<StaffMember | { staff: StaffMember }>(
    `/admin/staff/${encodeURIComponent(staffId)}/status`,
    { active }
  );
  const member = 'staff' in res.data && res.data.staff ? res.data.staff : (res.data as StaffMember);
  return normalizeStaffMemberDto(member);
}

export async function fetchAdminActivityLogs(): Promise<ActivityLogEntry[]> {
  const res = await adminApiClient.get<ActivityLogEntry[] | { items: ActivityLogEntry[] }>(
    '/admin/logs'
  );
  const rows = Array.isArray(res.data) ? res.data : (res.data?.items ?? []);
  return rows.map(normalizeActivityLogDto);
}
