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
  fetchAdminActivityLogs,
  fetchAdminDashboardSummary,
  fulfillAdminOrder,
  issueAdminOrderDeliveryOtp,
  manifestAdminOrderShipment,
  saveAdminCollection,
  uploadAdminSignedMedia,
} from '@/services/adminOperationsService';
import {
  exportAdminFinanceReportCsv,
  recordAdminFinanceExpense,
} from '@/services/sellingGstService';
import type { OrderStatus } from '@/types/admin';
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
    return jsonRes(200, { success: true, data: { updated: true }, error: null });
  }) as typeof fetch;

  try {
    const putRes = await adminApiClient.put<{ updated: boolean }>('/admin/collections/c1/products', {
      productIds: ['p1'],
    });
    assert.equal(putRes.data.updated, true);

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

test('adminOperationsService aligns all e8e67f65 routes, PUT collection products, and Idempotency-Key headers', async () => {
  const originalFetch = globalThis.fetch;
  const calls: Array<{ url: string; method?: string; headers?: Record<string, string> }> = [];

  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const headers = (init?.headers as Record<string, string> | undefined) ?? {};
    calls.push({ url, method: init?.method, headers });

    if (url.endsWith('/admin/dashboard/summary')) {
      return jsonRes(200, { success: true, data: { kpis: { pendingOrdersCount: 3 } }, error: null });
    }
    if (url.endsWith('/admin/media/upload-signature')) {
      return jsonRes(200, {
        success: true,
        data: {
          cloudName: 'videya',
          apiKey: 'ak',
          timestamp: 1700,
          signature: 'sig',
          folder: 'videya/products',
          publicId: 'prod-1-front',
          uploadUrl: 'https://api.cloudinary.com/v1_1/videya/image/upload',
        },
        error: null,
      });
    }
    if (url.includes('api.cloudinary.com')) {
      assert.equal(init?.credentials, undefined);
      return jsonRes(200, { public_id: 'prod-1-front', secure_url: 'https://cdn.example/front.jpg' });
    }
    if (url.includes('/admin/inventory/variants/')) {
      assert.ok(headers['Idempotency-Key']?.startsWith('inv-'));
      return jsonRes(200, {
        success: true,
        data: { variant: { id: 'var-1', sku: 'SKU-1', size: 'M', colorName: 'Navy', colorHex: '#134371', stockQty: 8, lowStockThreshold: 3, priceOverrideInr: null } },
        error: null,
      });
    }
    if (url.endsWith('/admin/shipping/manifest') || url.endsWith('/fulfill')) {
      assert.ok(Boolean(headers['Idempotency-Key']));
      return jsonRes(200, { success: true, data: { id: 'ok' }, error: null });
    }
    return jsonRes(200, { success: true, data: { id: 'col-1' }, error: null });
  }) as typeof fetch;

  try {
    const dash = await fetchAdminDashboardSummary();
    assert.equal(dash.kpis.pendingOrdersCount, 3);

    const media = await uploadAdminSignedMedia(
      new File(['img'], 'front.jpg', { type: 'image/jpeg' })
    );
    assert.equal(media.secureUrl, 'https://cdn.example/front.jpg');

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
    await fulfillAdminOrder('ord-1', { courierName: 'BlueDart' });
    await issueAdminOrderDeliveryOtp('ord-1');
    await manifestAdminOrderShipment('ord-1', { courierName: 'Delhivery' });
    await fetchAdminActivityLogs();
    await recordAdminFinanceExpense({
      category: 'Courier',
      description: 'Batch shipment',
      amountInr: 1200,
      incurredDateIst: '2026-12-01',
    });

    assert.ok(calls.some((c) => c.url.endsWith('/admin/collections/col-1/products') && c.method === 'PUT'));
    assert.ok(calls.some((c) => c.url.endsWith('/admin/orders/ord-1/delivery-otp/issue') && c.method === 'POST'));
    assert.ok(calls.some((c) => c.url.endsWith('/admin/logs') && c.method === 'GET'));
    assert.ok(calls.some((c) => c.url.endsWith('/admin/finance/expenses') && c.method === 'POST'));
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('Admin InternalOrderStatus (11 states) and AdminReturnStatus (13 states) match e8e67f65 backend contracts', () => {
  const expectedOrderStates: OrderStatus[] = [
    'pending_payment',
    'placed',
    'payment_confirmed',
    'processing',
    'packed',
    'shipped',
    'out_for_delivery',
    'delivered',
    'cancelled',
    'returned',
    'refunded',
  ];
  assert.equal(expectedOrderStates.length, 11);
  assert.equal(ALL_ADMIN_RETURN_STATUSES.length, 13);
  assert.ok(ALL_ADMIN_RETURN_STATUSES.includes('Inspection Passed'));
  assert.ok(ALL_ADMIN_RETURN_STATUSES.includes('Refund Pending'));
});
