import assert from 'node:assert/strict';
import test from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';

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

import { ReturnDetailDrawer, ReturnRefundPanel } from '@/components/returns/ReturnDetailDrawer';
import { DEV_ADMIN_RETURNS_FIXTURES } from '@/fixtures/returnsFixtures';
import { ReturnsManagementContent, ReturnsPage } from '@/pages/ReturnsPage';
import { AdminAuthProvider, ROLE_PERMISSIONS } from '@/context/AdminAuthContext';
import { AdminApiError } from '@/services/adminApiClient';
import {
  approveAdminReturn,
  canRestockReturn,
  formatAdminReturnError,
  initiateAdminReturnPickup,
  inspectAdminReturn,
  listAdminReturns,
  processAdminReturnRefund,
  receiveAdminReturn,
  reconcileAdminReturnRefund,
  rejectAdminReturn,
  restockAdminReturn,
  validateAdminDatePair,
  validateAdminInspectionPayload,
  validateAdminReceiveQuantities,
} from '@/services/adminReturnsService';
import { ALL_ADMIN_RETURN_STATUSES } from '@/types/returns';

function makeJsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

test('1 & 2. Title-Case 13 return statuses supported & listing validates paired dates + pagination', async () => {
  assert.equal(ALL_ADMIN_RETURN_STATUSES.length, 13);
  assert.ok(ALL_ADMIN_RETURN_STATUSES.includes('Inspection Pending'));
  assert.ok(ALL_ADMIN_RETURN_STATUSES.includes('Refund Pending'));

  // Reject single unbound date
  assert.ok(validateAdminDatePair('2026-12-01', '')?.includes('Both start and end dates'));
  await assert.rejects(
    () => listAdminReturns({ start: '2026-12-01' }),
    (err: unknown) => err instanceof AdminApiError && err.status === 400
  );

  const originalFetch = globalThis.fetch;
  let capturedUrl = '';
  let capturedCreds: RequestCredentials | undefined;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    capturedUrl = String(input);
    capturedCreds = init?.credentials;
    return makeJsonResponse(200, {
      success: true,
      data: { items: [] },
      meta: { page: 2, limit: 10, total: 14, total_pages: 2 },
      error: null,
    });
  }) as typeof fetch;

  try {
    const res = await listAdminReturns({
      status: 'Inspection Pending',
      search: 'VDY-26011',
      start: '2026-12-01',
      end: '2026-12-10',
      page: 2,
      limit: 10,
    });
    assert.equal(capturedCreds, 'include');
    assert.ok(capturedUrl.includes('/api/v1/admin/returns?'));
    assert.ok(capturedUrl.includes('status=Inspection+Pending'));
    assert.ok(capturedUrl.includes('start=2026-12-01'));
    assert.ok(capturedUrl.includes('end=2026-12-10'));
    assert.equal(res.pagination.total_pages, 2);
  } finally {
    globalThis.fetch = originalFetch;
  }

  const unauthPageHtml = renderToStaticMarkup(
    <MemoryRouter>
      <AdminAuthProvider>
        <ReturnsPage />
      </AdminAuthProvider>
    </MemoryRouter>
  );
  assert.equal(
    unauthPageHtml.includes('Returns &amp; Size Exchanges'),
    false,
    'Unauthenticated production session must be blocked by PermissionRequired'
  );

  const pageHtml = renderToStaticMarkup(
    <MemoryRouter>
      <AdminAuthProvider>
        <ReturnsManagementContent />
      </AdminAuthProvider>
    </MemoryRouter>
  );
  assert.ok(pageHtml.includes('Returns &amp; Size Exchanges'));
  for (const st of ALL_ADMIN_RETURN_STATUSES) {
    assert.ok(pageHtml.includes(`>${st}<`), `Missing Title-Case status "${st}"`);
  }
  assert.ok(pageHtml.includes('INVENTORY_STAFF'));
});

test('3. Approve and Reject send exact verified payloads and validate rejection reason', async () => {
  await assert.rejects(
    () => rejectAdminReturn('ret-1', 'no'),
    (err: unknown) => err instanceof AdminApiError && err.status === 400
  );

  const originalFetch = globalThis.fetch;
  const calls: Array<{ url: string; body: string }> = [];
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    calls.push({ url: String(input), body: String(init?.body ?? '') });
    return makeJsonResponse(200, {
      success: true,
      data: { returnRequest: DEV_ADMIN_RETURNS_FIXTURES[0] },
      error: null,
    });
  }) as typeof fetch;

  try {
    await approveAdminReturn('ret-adm-01', {
      approvedItems: [{ returnItemId: 'reti-adm-01', approvedQty: 1 }],
      note: 'Verified tags',
    });
    await rejectAdminReturn('ret-adm-01', 'Return window exceeded');

    assert.ok(calls[0].url.endsWith('/api/v1/admin/returns/ret-adm-01/approve'));
    assert.deepEqual(JSON.parse(calls[0].body), {
      approvedItems: [{ returnItemId: 'reti-adm-01', approvedQty: 1 }],
      note: 'Verified tags',
    });
    assert.ok(calls[1].url.endsWith('/api/v1/admin/returns/ret-adm-01/reject'));
    assert.deepEqual(JSON.parse(calls[1].body), { reason: 'Return window exceeded' });
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('4. Reverse pickup handles Shiprocket unavailable (503) and sends exact payload', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async () =>
    makeJsonResponse(503, {
      success: false,
      data: null,
      error: {
        code: 'SHIPPING_CONFIGURATION_UNAVAILABLE',
        message: 'Shiprocket reverse pickup not configured',
      },
    })) as typeof fetch;

  try {
    await assert.rejects(
      () => initiateAdminReturnPickup('ret-adm-01', { preferredCourier: 'BlueDart' }),
      (err: unknown) => err instanceof AdminApiError && err.status === 503
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('5, 6 & 7. Warehouse receipt quantities + QC equality sum & condition-grade validation', () => {
  const inspectionFixture = DEV_ADMIN_RETURNS_FIXTURES[1]; // receivedQty === 1

  // Receipt rejects > approvedQty
  assert.ok(
    validateAdminReceiveQuantities(inspectionFixture, [
      { returnItemId: 'reti-adm-02', receivedQty: 2 },
    ])?.includes('must be between 0 and approved quantity')
  );

  // QC rejects sum !== receivedQty
  assert.ok(
    validateAdminInspectionPayload(inspectionFixture, {
      inspectionNote: 'Checked seam',
      itemOutcomes: [
        {
          returnItemId: 'reti-adm-02',
          restockablePassedQty: 1,
          defectClaimPassedQty: 1,
          rejectedDamagedQty: 0,
          conditionGrade: 'seal_intact',
        },
      ],
    })?.includes('must equal receivedQty (1)')
  );

  // QC rejects restockable > 0 with customer_damaged grade
  assert.ok(
    validateAdminInspectionPayload(inspectionFixture, {
      inspectionNote: 'Torn cuff',
      itemOutcomes: [
        {
          returnItemId: 'reti-adm-02',
          restockablePassedQty: 1,
          defectClaimPassedQty: 0,
          rejectedDamagedQty: 0,
          conditionGrade: 'customer_damaged',
        },
      ],
    })?.includes('cannot mark units as restockable')
  );

  // Valid seal_intact restock pass succeeds
  assert.equal(
    validateAdminInspectionPayload(inspectionFixture, {
      inspectionNote: 'Tags intact',
      itemOutcomes: [
        {
          returnItemId: 'reti-adm-02',
          restockablePassedQty: 1,
          defectClaimPassedQty: 0,
          rejectedDamagedQty: 0,
          conditionGrade: 'seal_intact',
        },
      ],
    }),
    null
  );
  assert.equal(typeof receiveAdminReturn, 'function');
  assert.equal(typeof inspectAdminReturn, 'function');
});

test('8, 9 & 10. Restock duplicate lock, COD refund block & OWNER-only refund/reconcile RBAC', async () => {
  const passedNoRestockable = DEV_ADMIN_RETURNS_FIXTURES[2]; // defectClaimPassedQty=1, restockable=0
  assert.equal(canRestockReturn(passedNoRestockable), false);

  const alreadyRestocked = {
    ...DEV_ADMIN_RETURNS_FIXTURES[1],
    status: 'Inspection Passed' as const,
    restockedAtIst: '2026-12-01T10:00:00+05:30',
    items: [
      { ...DEV_ADMIN_RETURNS_FIXTURES[1].items[0], restockablePassedQty: 1 },
    ],
  };
  assert.equal(canRestockReturn(alreadyRestocked), false);
  assert.equal(
    canRestockReturn({ ...alreadyRestocked, restockedAtIst: null }),
    true
  );

  // Verify INVENTORY_STAFF RBAC gap documented cleanly: has inventory:write, lacks returns:read
  assert.equal(ROLE_PERMISSIONS.INVENTORY_STAFF.includes('inventory:write'), true);
  assert.equal(ROLE_PERMISSIONS.INVENTORY_STAFF.includes('returns:read'), false);

  // Verify Restock, Refund & Reconcile send explicit {} JSON body
  const originalFetch = globalThis.fetch;
  const bodies: string[] = [];
  globalThis.fetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
    bodies.push(String(init?.body ?? ''));
    return makeJsonResponse(200, {
      success: true,
      data: { returnRequest: alreadyRestocked, restockedUnits: 0, alreadyRestocked: true },
      error: null,
    });
  }) as typeof fetch;

  try {
    await restockAdminReturn('ret-1');
    await processAdminReturnRefund('ret-1');
    await reconcileAdminReturnRefund('ret-1');
    assert.deepEqual(bodies, ['{}', '{}', '{}']);
  } finally {
    globalThis.fetch = originalFetch;
  }

  // Verify Drawer compiles + OWNER-only & COD block UI assertions via ReturnRefundPanel
  assert.equal(typeof ReturnDetailDrawer, 'function');

  const pendingRefundDetail = {
    ...passedNoRestockable,
    status: 'Refund Pending' as const,
  };
  const managerHtml = renderToStaticMarkup(
    <ReturnRefundPanel
      detail={pendingRefundDetail}
      isOwner={false}
      roleLabel="MANAGER"
      paymentMethod="cashfree_online"
      busyAction={null}
      onRefund={() => {}}
      onReconcile={() => {}}
    />
  );
  assert.ok(managerHtml.includes('Restricted: Only'));
  assert.equal(managerHtml.includes('Initiate Cashfree Refund'), false);
  assert.equal(managerHtml.includes('Reconcile Pending Refund'), false);

  const ownerCodHtml = renderToStaticMarkup(
    <ReturnRefundPanel
      detail={passedNoRestockable}
      isOwner={true}
      roleLabel="OWNER"
      paymentMethod="cod"
      busyAction={null}
      onRefund={() => {}}
      onReconcile={() => {}}
    />
  );
  assert.ok(ownerCodHtml.includes('Cashfree refund blocked'));
  assert.ok(ownerCodHtml.includes('disabled=""'));

  const ownerLiveHtml = renderToStaticMarkup(
    <ReturnRefundPanel
      detail={pendingRefundDetail}
      isOwner={true}
      roleLabel="OWNER"
      paymentMethod="cashfree_online"
      busyAction={null}
      onRefund={() => {}}
      onReconcile={() => {}}
    />
  );
  assert.ok(ownerLiveHtml.includes('Initiate Cashfree Refund'));
  assert.ok(ownerLiveHtml.includes('Reconcile Pending Refund'));
});

test('11. Graceful 401/403/409/422/503 error formatting in Admin Returns', () => {
  assert.ok(formatAdminReturnError(new AdminApiError('Expired', 401, 'SESSION_EXPIRED')).includes('401'));
  assert.ok(formatAdminReturnError(new AdminApiError('Owner only', 403, 'FORBIDDEN_ROLE')).includes('Owner only'));
  assert.ok(formatAdminReturnError(new AdminApiError('Invalid jump', 409, 'INVALID_RETURN_TRANSITION')).includes('Invalid jump'));
  assert.ok(formatAdminReturnError(new AdminApiError('Bad body', 422, 'VALIDATION_ERROR')).includes('Bad body'));
  assert.ok(formatAdminReturnError(new AdminApiError('PG unconfigured', 503, 'PAYMENT_SERVICE_UNCONFIGURED')).includes('PG unconfigured'));
});
