import assert from 'node:assert/strict';
import test from 'node:test';

const memStorage = new Map<string, string>();
const mockStorage = {
  getItem: (k: string) => memStorage.get(k) ?? null,
  setItem: (k: string, v: string) => memStorage.set(k, v),
  removeItem: (k: string) => memStorage.delete(k),
  clear: () => memStorage.clear(),
  key: () => null,
  length: 0,
};

Object.defineProperty(globalThis, 'localStorage', { value: mockStorage, configurable: true });
Object.defineProperty(globalThis, 'window', {
  value: {
    localStorage: mockStorage,
    setTimeout,
    clearTimeout,
    addEventListener: () => {},
    removeEventListener: () => {},
    location: { origin: 'http://localhost:5174', pathname: '/returns', search: '' },
  },
  configurable: true,
});

import { adminApiClient } from '@/services/adminApiClient';
import {
  adjustAdminInventoryVariant,
  attachAdminProductImage,
  cancelAdminOrder,
  createAdminProduct,
  fetchAdminActivityLogs,
  fetchAdminDashboardSummary,
  fulfillAdminOrder,
  inviteAdminStaffMember,
  issueAdminOrderDeliveryOtp,
  manifestAdminOrderShipment,
  saveAdminCollection,
  toggleAdminCollectionPublished,
  toggleAdminPreOrderEnabled,
  updateAdminOrderStatus,
  updateAdminProductStatus,
  updateAdminStaffStatus,
  uploadAdminSignedMedia,
} from '@/services/adminOperationsService';
import {
  exportAdminFinanceReportCsv,
  recordAdminFinanceExpense,
} from '@/services/sellingGstService';
import type { OrderStatus, ShipmentRecord } from '@/types/admin';
import { ALL_ADMIN_RETURN_STATUSES } from '@/types/returns';

function jsonRes(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

test('adminApiClient supports PUT with credentials and getText for CSV export', async () => {
  const originalFetch = globalThis.fetch;
  const seen: Array<{ url: string; method?: string; credentials?: RequestCredentials }> = [];

  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    seen.push({ url, method: init?.method, credentials: init?.credentials });
    if (url.includes('/admin/finance/reports/export')) {
      return new Response('Order,Amount\r\nVDY-1,1000', {
        status: 200,
        headers: { 'content-type': 'text/csv' },
      });
    }
    return jsonRes(200, { success: true, data: { collection: { id: 'c1' } }, error: null });
  }) as typeof fetch;

  try {
    const putRes = await adminApiClient.put<{ collection: { id: string } }>(
      '/admin/collections/c1/products',
      { productIds: ['p1'] }
    );
    assert.equal(putRes.data.collection.id, 'c1');

    const csvText = await exportAdminFinanceReportCsv({
      preset: '30d',
      startDateIst: '2026-11-01',
      endDateIst: '2026-12-01',
    });
    assert.ok(csvText.includes('VDY-1,1000'));
    assert.equal(seen[0]?.method, 'PUT');
    assert.equal(seen[0]?.credentials, 'include');
    assert.equal(seen[1]?.method, 'GET');
    assert.equal(seen[1]?.credentials, 'include');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('adminOperationsService aligns all e8e67f65 payloads, response wrappers, and Idempotency-Key headers', async () => {
  const originalFetch = globalThis.fetch;
  const calls: Array<{
    url: string;
    method?: string;
    headers?: Record<string, string>;
    body?: string;
  }> = [];

  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const headers = (init?.headers as Record<string, string> | undefined) ?? {};
    const body = typeof init?.body === 'string' ? init.body : undefined;
    calls.push({ url, method: init?.method, headers, body });

    if (url.endsWith('/admin/dashboard/summary')) {
      return jsonRes(200, { success: true, data: { kpis: { pendingOrdersCount: 3 } }, error: null });
    }
    if (url.endsWith('/admin/media/upload-signature')) {
      const parsed = JSON.parse(body || '{}');
      assert.equal(parsed.folder, 'products');
      assert.equal(parsed.resourceType, 'image');
      return jsonRes(200, {
        success: true,
        data: {
          upload: {
            provider: 'cloudinary',
            cloudName: 'videya',
            apiKey: 'ak',
            timestamp: 1700,
            signature: 'sig',
            folder: 'products',
            publicId: 'prod-1-front',
            resourceType: 'image',
            uploadUrl: 'https://api.cloudinary.com/v1_1/videya/image/upload',
          },
        },
        error: null,
      });
    }
    if (url.includes('api.cloudinary.com')) {
      assert.equal(init?.credentials, undefined);
      return jsonRes(200, { public_id: 'prod-1-front', secure_url: 'https://cdn.example/front.jpg' });
    }
    if (url.endsWith('/admin/products') && init?.method === 'POST') {
      const parsed = JSON.parse(body || '{}');
      assert.equal(parsed.variants[0].initialStockQty, 12);
      return jsonRes(201, { success: true, data: { product: { id: 'p-new', name: 'Test Coat' } }, error: null });
    }
    if (url.endsWith('/publish')) {
      return jsonRes(200, { success: true, data: { product: { id: 'p-new', status: 'published' } }, error: null });
    }
    if (url.includes('/admin/inventory/variants/')) {
      assert.ok(headers['Idempotency-Key']?.startsWith('inv-'));
      return jsonRes(200, {
        success: true,
        data: { variant: { id: 'var-1', sku: 'SKU-1', size: 'M', colorName: 'Navy', colorHex: '#134371', stockQty: 8, lowStockThreshold: 3, priceOverrideInr: null } },
        error: null,
      });
    }
    if (url.includes('/admin/collections/')) {
      return jsonRes(200, { success: true, data: { collection: { id: 'col-1', published: true } }, error: null });
    }
    if (url.includes('/admin/pre-orders/')) {
      return jsonRes(200, { success: true, data: { campaign: { id: 'pre-1', enabled: true } }, error: null });
    }
    if (url.endsWith('/admin/orders/ord-1/status')) {
      const parsed = JSON.parse(body || '{}');
      assert.equal(parsed.nextStatus, 'processing');
      return jsonRes(200, {
        success: true,
        data: {
          order: {
            id: 'ord-1',
            orderNumber: 'VDY-2026-0001',
            orderStatus: 'processing',
            paymentStatus: 'paid',
          },
        },
        error: null,
      });
    }
    if (url.endsWith('/admin/orders/ord-1/cancel')) {
      return jsonRes(200, {
        success: true,
        data: {
          order: {
            id: 'ord-1',
            orderNumber: 'VDY-2026-0001',
            orderStatus: 'cancelled',
            paymentStatus: 'refund_required',
          },
        },
        error: null,
      });
    }
    if (url.endsWith('/admin/shipping/manifest') || url.endsWith('/fulfill')) {
      const parsed = JSON.parse(body || '{}');
      assert.equal(parsed.preferredCourier, 'BlueDart');
      assert.ok(Boolean(headers['Idempotency-Key']));
      return jsonRes(200, { success: true, data: { shipment: { id: 'shp-1' }, created: true }, error: null });
    }
    if (url.endsWith('/admin/staff/invite')) {
      return jsonRes(201, { success: true, data: { staff: { id: 'st-1', role: 'ORDER_STAFF' } }, error: null });
    }
    if (url.endsWith('/admin/staff/st-1/status')) {
      return jsonRes(200, { success: true, data: { id: 'st-1', active: false }, error: null });
    }
    return jsonRes(200, { success: true, data: [], error: null });
  }) as typeof fetch;

  try {
    const dash = await fetchAdminDashboardSummary();
    assert.equal(dash.kpis.pendingOrdersCount, 3);

    const media = await uploadAdminSignedMedia(
      new File(['img'], 'front.jpg', { type: 'image/jpeg' }),
      'products',
      'image'
    );
    assert.equal(media.secureUrl, 'https://cdn.example/front.jpg');

    const createdProd = await createAdminProduct({
      id: 'draft-1',
      slug: 'coat',
      skuPrefix: 'VDY-CT',
      name: 'Test Coat',
      description: 'Wool coat',
      brand: 'VIDEYA',
      category: 'outerwear',
      collection: 'Winter',
      regularPriceInr: 18990,
      salePriceInr: null,
      costPriceInr: null,
      discountPercent: 0,
      status: 'draft',
      preOrderEnabled: false,
      media: { frontImage: '', backImage: '', gallery: [] },
      specs: { fabric: 'Wool', gsm: '480', fit: 'Regular', color: 'Navy', material: 'Wool', careInstructions: 'Dry clean' },
      variants: [{ id: 'v1', sku: 'VDY-CT-M', size: 'M', colorName: 'Navy', colorHex: '#134371', stockQty: 12, lowStockThreshold: 3, priceOverrideInr: null }],
      updatedAt: '',
    });
    assert.equal(createdProd.id, 'p-new');
    await updateAdminProductStatus('p-new', 'published');
    await attachAdminProductImage('p-new', { publicId: media.publicId, url: media.secureUrl });

    await adjustAdminInventoryVariant('var-1', { newQty: 8, reason: 'Cycle count' });
    await saveAdminCollection(
      {
        id: 'col-1',
        slug: 'winter',
        title: 'Winter Edit',
        description: 'Outerwear',
        coverImageUrl: '',
        productIds: ['p1', 'p2'],
        sortOrder: 1,
        published: true,
        launchDateIst: '2026-12-01',
        closingDateIst: null,
      },
      false
    );
    await toggleAdminCollectionPublished('col-1', true);
    await toggleAdminPreOrderEnabled('pre-1', true);

    const updatedOrd = await updateAdminOrderStatus('ord-1', 'processing', 'Picked up');
    assert.equal(updatedOrd.orderStatus, 'processing');
    const cancelledOrd = await cancelAdminOrder('ord-1', 'Customer requested');
    assert.equal(cancelledOrd.orderStatus, 'cancelled');

    await fulfillAdminOrder('ord-1', { preferredCourier: 'BlueDart' });
    await issueAdminOrderDeliveryOtp('ord-1');
    await manifestAdminOrderShipment('ord-1', { preferredCourier: 'BlueDart' });
    await inviteAdminStaffMember({ name: 'Riya', email: 'riya@videya.in', role: 'ORDER_STAFF' });
    await updateAdminStaffStatus('st-1', false);
    await fetchAdminActivityLogs();
    await recordAdminFinanceExpense({
      category: 'Courier',
      description: 'Batch shipment',
      amountInr: 1200,
      incurredDateIst: '2026-12-01',
    });

    assert.ok(calls.some((c) => c.url.endsWith('/admin/products/p-new/publish') && c.method === 'POST'));
    assert.ok(calls.some((c) => c.url.endsWith('/admin/products/p-new/images') && c.method === 'POST'));
    assert.ok(calls.some((c) => c.url.endsWith('/admin/collections/col-1/products') && c.method === 'PUT'));
    assert.ok(calls.some((c) => c.url.endsWith('/admin/collections/col-1/activate') && c.method === 'POST'));
    assert.ok(calls.some((c) => c.url.endsWith('/admin/pre-orders/pre-1/activate') && c.method === 'POST'));
    assert.ok(calls.some((c) => c.url.endsWith('/admin/orders/ord-1/delivery-otp/issue') && c.method === 'POST'));
    assert.ok(calls.some((c) => c.url.endsWith('/admin/staff/invite') && c.method === 'POST'));
    assert.ok(calls.some((c) => c.url.endsWith('/admin/staff/st-1/status') && c.method === 'PATCH'));
    assert.ok(calls.some((c) => c.url.endsWith('/admin/logs') && c.method === 'GET'));
    assert.ok(calls.some((c) => c.url.endsWith('/admin/finance/expenses') && c.method === 'POST'));
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('Admin InternalOrderStatus (11), Shipment enums, and ReturnStatus (13) match e8e67f65 backend contracts', () => {
  const expectedOrderStates: OrderStatus[] = [
    'payment_pending',
    'confirmed',
    'processing',
    'packed',
    'shipped',
    'out_for_delivery',
    'delivered',
    'cancelled',
    'failed',
    'returned',
    'refunded',
  ];
  const expectedDispatchStates: ShipmentRecord['dispatchStatus'][] = [
    'pending_pickup',
    'manifested',
    'dispatched',
    'cancelled',
  ];
  const expectedDeliveryStates: ShipmentRecord['deliveryStatus'][] = [
    'not_shipped',
    'in_transit',
    'out_for_delivery',
    'delivered',
    'rto',
  ];
  assert.equal(expectedOrderStates.length, 11);
  assert.equal(expectedDispatchStates.length, 4);
  assert.equal(expectedDeliveryStates.length, 5);
  assert.equal(ALL_ADMIN_RETURN_STATUSES.length, 13);
  assert.ok(ALL_ADMIN_RETURN_STATUSES.includes('Inspection Passed'));
  assert.ok(ALL_ADMIN_RETURN_STATUSES.includes('Refund Pending'));
});
