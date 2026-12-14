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
  product: AdminProduct,
  initialStockQty?: number
): Promise<AdminProduct> {
  const res = await adminApiClient.post<AdminProduct>('/admin/products', {
    ...product,
    ...(typeof initialStockQty === 'number' ? { initialStockQty } : {}),
  });
  return res.data;
}

export async function updateAdminProduct(product: AdminProduct): Promise<AdminProduct> {
  const res = await adminApiClient.patch<AdminProduct>(
    `/admin/products/${encodeURIComponent(product.id)}`,
    product
  );
  return res.data;
}

export async function updateAdminProductStatus(
  productId: string,
  status: ProductStatus
): Promise<AdminProduct> {
  const res = await adminApiClient.patch<AdminProduct>(
    `/admin/products/${encodeURIComponent(productId)}/status`,
    { status }
  );
  return res.data;
}

export async function duplicateAdminProduct(productId: string): Promise<AdminProduct> {
  const res = await adminApiClient.post<AdminProduct>(
    `/admin/products/${encodeURIComponent(productId)}/duplicate`,
    {}
  );
  return res.data;
}

export async function createAdminProductVariant(
  productId: string,
  variant: Omit<AdminProductVariant, 'id'>
): Promise<AdminProductVariant> {
  const res = await adminApiClient.post<AdminProductVariant>(
    `/admin/products/${encodeURIComponent(productId)}/variants`,
    variant
  );
  return res.data;
}

export async function updateAdminVariant(
  variantId: string,
  payload: Partial<AdminProductVariant>
): Promise<AdminProductVariant> {
  const res = await adminApiClient.patch<AdminProductVariant>(
    `/admin/variants/${encodeURIComponent(variantId)}`,
    payload
  );
  return res.data;
}

export interface AdminMediaSignatureResponse {
  uploadUrl?: string;
  cloudName: string;
  apiKey: string;
  timestamp: number;
  signature: string;
  folder: string;
  publicId: string;
}

/**
 * 2-step signed Cloudinary upload for Admin Catalog media:
 * 1) POST /api/v1/admin/media/upload-signature
 * 2) Direct Cloudinary upload without cookies
 */
export async function uploadAdminSignedMedia(
  file: File,
  folder = 'videya/products'
): Promise<{ publicId: string; secureUrl: string }> {
  const sigRes = await adminApiClient.post<AdminMediaSignatureResponse>(
    '/admin/media/upload-signature',
    {
      filename: file.name,
      mimeType: file.type,
      sizeBytes: file.size,
      folder,
    }
  );
  const sig = sigRes.data;
  const uploadUrl =
    sig.uploadUrl ||
    `https://api.cloudinary.com/v1_1/${encodeURIComponent(sig.cloudName)}/auto/upload`;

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

export async function attachAdminProductMedia(
  productId: string,
  payload: { publicId: string; secureUrl: string; alt?: string; isPrimary?: boolean }
): Promise<unknown> {
  const res = await adminApiClient.post(
    `/admin/products/${encodeURIComponent(productId)}/media`,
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
  const saved = isNew
    ? (await adminApiClient.post<AdminCollection>('/admin/collections', collection)).data
    : (
        await adminApiClient.patch<AdminCollection>(
          `/admin/collections/${encodeURIComponent(collection.id)}`,
          collection
        )
      ).data;

  if (Array.isArray(collection.productIds)) {
    await adminApiClient.put(
      `/admin/collections/${encodeURIComponent(saved.id || collection.id)}/products`,
      { productIds: collection.productIds }
    );
  }
  return saved;
}

export async function toggleAdminCollectionPublished(
  id: string,
  published: boolean
): Promise<AdminCollection> {
  const res = await adminApiClient.patch<AdminCollection>(
    `/admin/collections/${encodeURIComponent(id)}`,
    { published }
  );
  return res.data;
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
  if (isNew) {
    return (await adminApiClient.post<DropScheduleItem>('/admin/drops', drop)).data;
  }
  return (
    await adminApiClient.patch<DropScheduleItem>(
      `/admin/drops/${encodeURIComponent(drop.id)}`,
      drop
    )
  ).data;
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
  if (isNew) {
    return (await adminApiClient.post<PreOrderCampaign>('/admin/pre-orders', campaign)).data;
  }
  return (
    await adminApiClient.patch<PreOrderCampaign>(
      `/admin/pre-orders/${encodeURIComponent(campaign.id)}`,
      campaign
    )
  ).data;
}

export async function updateAdminPreOrderStatus(
  id: string,
  status: PreOrderStatus
): Promise<PreOrderCampaign> {
  return (
    await adminApiClient.patch<PreOrderCampaign>(`/admin/pre-orders/${encodeURIComponent(id)}`, {
      status,
    })
  ).data;
}

export async function toggleAdminPreOrderEnabled(
  id: string,
  enabled: boolean
): Promise<PreOrderCampaign> {
  return (
    await adminApiClient.patch<PreOrderCampaign>(`/admin/pre-orders/${encodeURIComponent(id)}`, {
      enabled,
    })
  ).data;
}

export async function fetchAdminPreOrderCustomers(
  campaignId: string
): Promise<PreOrderCustomerRecord[]> {
  const res = await adminApiClient.get<
    { items: PreOrderCustomerRecord[] } | PreOrderCustomerRecord[]
  >(`/admin/pre-orders/${encodeURIComponent(campaignId)}/customers`);
  return Array.isArray(res.data) ? res.data : (res.data?.items ?? []);
}

// ============================================================================
// Orders, Fulfillments, Shipments, Refunds & Delivery OTP Issue (e8e67f65)
// ============================================================================

export async function fetchAdminOrders(): Promise<AdminOrder[]> {
  const res = await adminApiClient.get<{ items: AdminOrder[] } | AdminOrder[]>('/admin/orders');
  return Array.isArray(res.data) ? res.data : (res.data?.items ?? []);
}

export async function updateAdminOrderStatus(
  orderId: string,
  orderStatus: OrderStatus,
  note?: string
): Promise<AdminOrder> {
  const res = await adminApiClient.patch<AdminOrder>(
    `/admin/orders/${encodeURIComponent(orderId)}/status`,
    { status: orderStatus, ...(note?.trim() ? { note: note.trim() } : {}) }
  );
  return res.data;
}

export async function fulfillAdminOrder(
  orderId: string,
  payload: { courierName?: string; trackingNumber?: string; note?: string } = {}
): Promise<AdminOrder> {
  const res = await adminApiClient.post<AdminOrder>(
    `/admin/orders/${encodeURIComponent(orderId)}/fulfill`,
    payload,
    { headers: { 'Idempotency-Key': makeIdempotencyKey(`fulfill-${orderId}`) } }
  );
  return res.data;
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
  payload: { courierName?: string; warehouseId?: string } = {}
): Promise<ShipmentRecord> {
  const res = await adminApiClient.post<ShipmentRecord>(
    '/admin/shipping/manifest',
    { orderId, ...payload },
    { headers: { 'Idempotency-Key': makeIdempotencyKey(`manifest-${orderId}`) } }
  );
  return res.data;
}

// ============================================================================
// Staff & Activity Logs (e8e67f65)
// ============================================================================

export async function fetchAdminStaffMembers(): Promise<StaffMember[]> {
  const res = await adminApiClient.get<{ items: StaffMember[] } | StaffMember[]>('/admin/staff');
  return Array.isArray(res.data) ? res.data : (res.data?.items ?? []);
}

export async function updateAdminStaffMember(
  staffId: string,
  payload: { role: AdminRole; active: boolean }
): Promise<StaffMember> {
  const res = await adminApiClient.patch<StaffMember>(
    `/admin/staff/${encodeURIComponent(staffId)}`,
    payload
  );
  return res.data;
}

export async function fetchAdminActivityLogs(): Promise<ActivityLogEntry[]> {
  const res = await adminApiClient.get<{ items: ActivityLogEntry[] } | ActivityLogEntry[]>(
    '/admin/logs'
  );
  return Array.isArray(res.data) ? res.data : (res.data?.items ?? []);
}
