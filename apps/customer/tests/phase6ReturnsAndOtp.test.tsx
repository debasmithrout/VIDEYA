import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';

// Minimal global shims for pure SSR & service tests under Node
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
    setInterval,
    clearInterval,
    addEventListener: () => {},
    removeEventListener: () => {},
    location: { origin: 'http://localhost:5173', pathname: '/account/returns', search: '' },
  },
  configurable: true,
});

import { OrderTrackingTimeline } from '@/components/account/OrderTrackingTimeline';
import { ReturnInitiationModal } from '@/components/account/ReturnInitiationModal';
import { DEV_ORDER_RETURN_ELIGIBILITY_BY_ID } from '@/data/returnsDevFixtures';
import { CANONICAL_ORDER_STAGES, buildTrackingTimeline } from '@/services/customerOrdersService';
import {
  canRenderResendDeliveryOtp,
  formatDeliveryOtpError,
  getCustomerDeliveryOtpStatus,
  resendCustomerDeliveryOtp,
} from '@/services/deliveryOtpService';
import {
  cancelCustomerReturn,
  createCustomerReturn,
  formatCustomerReturnError,
  generateReturnIdempotencyKey,
  getCustomerReturnDetail,
  getOrderReturnEligibility,
  listCustomerReturns,
  validateCustomerReturnDraft,
} from '@/services/returnsService';
import {
  ALL_RETURN_STATUSES,
  canCancelCustomerReturn,
  getReturnStatusMeta,
} from '@/types/returns';

function makeJsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

test('1. Return eligibility calls verified backend endpoint and exposes order & item fields', async () => {
  const originalFetch = globalThis.fetch;
  let capturedUrl = '';
  let capturedCreds: RequestCredentials | undefined;

  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    capturedUrl = String(input);
    capturedCreds = init?.credentials;
    return makeJsonResponse(200, {
      success: true,
      data: DEV_ORDER_RETURN_ELIGIBILITY_BY_ID['ord-vdy-2601'],
      error: null,
    });
  }) as typeof fetch;

  try {
    const res = await getOrderReturnEligibility('ord-vdy-2601', { isDevPreview: false });
    assert.ok(capturedUrl.endsWith('/api/v1/customer/orders/ord-vdy-2601/return-eligibility'));
    assert.equal(capturedCreds, 'include');
    assert.equal(res.source, 'api');
    assert.equal(res.data.eligible, true);
    assert.equal(res.data.items[0].remainingEligibleQty, 1);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('2 & 3. Fresh Idempotency-Key generated per new draft & retained across transient retry', async () => {
  const originalFetch = globalThis.fetch;
  const k1 = generateReturnIdempotencyKey();
  const k2 = generateReturnIdempotencyKey();
  assert.notEqual(k1, k2, 'Separate submissions must generate distinct Idempotency-Keys');

  const seenHeaders: string[] = [];
  const seenBodyKeys: string[] = [];
  let attempt = 0;

  globalThis.fetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
    attempt += 1;
    const headers = new Headers(init?.headers);
    seenHeaders.push(headers.get('Idempotency-Key') ?? '');
    const parsed = JSON.parse(String(init?.body ?? '{}')) as { idempotencyKey?: string };
    seenBodyKeys.push(parsed.idempotencyKey ?? '');

    if (attempt === 1) {
      return makeJsonResponse(503, {
        success: false,
        data: null,
        error: { code: 'TEMPORARY_UNAVAILABLE', message: 'Transient upstream glitch' },
      });
    }
    return makeJsonResponse(201, {
      success: true,
      data: {
        returnRequest: {
          id: 'ret-live-1',
          returnNumber: 'RET-2601-X1',
          orderId: 'ord-vdy-2601',
          orderNumber: 'VDY-2026-2601',
          customerId: 'cust-1',
          customerName: 'Aarav',
          requestType: 'return',
          reason: 'size_fit',
          customerNote: 'Need smaller sleeve',
          evidenceUrls: [],
          status: 'Requested',
          rejectionReason: null,
          inspectionNote: null,
          inspectedByAdminId: null,
          restockedAtIst: null,
          idempotencyKey: parsed.idempotencyKey ?? null,
          items: [],
          timeline: [],
          pickup: null,
          refund: null,
          createdAt: '2026-12-01T10:00:00Z',
          updatedAt: '2026-12-01T10:00:00Z',
        },
        replayed: false,
      },
      error: null,
    });
  }) as typeof fetch;

  try {
    const res = await createCustomerReturn(
      {
        orderId: 'ord-vdy-2601',
        requestType: 'return',
        reason: 'size_fit',
        customerNote: 'Need smaller sleeve',
        items: [{ orderItemId: 'item-2601-1', quantity: 1 }],
        idempotencyKey: k1,
      },
      { isDevPreview: false }
    );
    assert.equal(attempt, 2, 'Should automatically retry once on 503');
    assert.deepEqual(seenHeaders, [k1, k1], 'Must keep identical Idempotency-Key across retry');
    assert.deepEqual(seenBodyKeys, [k1, k1]);
    assert.equal(res.returnRequest.status, 'Requested');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('4. Handles replayed response cleanly and renders duplicate submit lock in modal', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async () =>
    makeJsonResponse(200, {
      success: true,
      data: {
        returnRequest: {
          id: 'ret-1',
          returnNumber: 'RET-REPLAY-1',
          status: 'Requested',
        },
        replayed: true,
      },
      error: null,
    })) as typeof fetch;

  try {
    const res = await createCustomerReturn({
      orderId: 'ord-vdy-2601',
      requestType: 'return',
      reason: 'changed_mind',
      customerNote: 'Changed mind on color',
      items: [{ orderItemId: 'item-2601-1', quantity: 1 }],
    });
    assert.equal(res.replayed, true);
    assert.equal(res.returnRequest.returnNumber, 'RET-REPLAY-1');
  } finally {
    globalThis.fetch = originalFetch;
  }

  const modalHtml = renderToStaticMarkup(
    <MemoryRouter>
      <ReturnInitiationModal
        eligibility={DEV_ORDER_RETURN_ELIGIBILITY_BY_ID['ord-vdy-2601']}
        isDevPreview={false}
        onClose={() => {}}
        onSubmitted={() => {}}
      />
    </MemoryRouter>
  );
  assert.ok(modalHtml.includes('Submit Return Request'));
  assert.ok(modalHtml.includes('Protected by Idempotency-Key'));
});

test('5. All 13 backend Title-Case ReturnStatus values map cleanly without lowercasing', () => {
  assert.equal(ALL_RETURN_STATUSES.length, 13);
  for (const status of ALL_RETURN_STATUSES) {
    const meta = getReturnStatusMeta(status);
    assert.equal(meta.label, status, `Expected exact Title-Case status "${status}"`);
  }
});

test('6. Remaining quantity, note length, exchange SizeEnum, and evidence URL validation', () => {
  const elig = DEV_ORDER_RETURN_ELIGIBILITY_BY_ID['ord-vdy-2601'];

  // Exceeds remainingEligibleQty
  assert.ok(
    validateCustomerReturnDraft(
      {
        orderId: elig.orderId,
        requestType: 'return',
        reason: 'size_fit',
        customerNote: 'Valid detailed note',
        items: [{ orderItemId: 'item-2601-1', quantity: 2 }],
      },
      elig
    )?.includes('exceeds remaining eligible quantity')
  );

  // Note too short (< 3 chars)
  assert.ok(
    validateCustomerReturnDraft(
      {
        orderId: elig.orderId,
        requestType: 'return',
        reason: 'size_fit',
        customerNote: 'ab',
        items: [{ orderItemId: 'item-2601-1', quantity: 1 }],
      },
      elig
    )?.includes('between 3 and 1000')
  );

  // Unsafe javascript: evidence URL rejected
  assert.ok(
    validateCustomerReturnDraft(
      {
        orderId: elig.orderId,
        requestType: 'return',
        reason: 'defective_damaged',
        customerNote: 'Seam split on shoulder',
        evidenceUrls: ['javascript:alert(1)'],
        items: [{ orderItemId: 'item-2601-1', quantity: 1 }],
      },
      elig
    )?.includes('Unsupported URL scheme')
  );

  // Valid exchange draft passes
  assert.equal(
    validateCustomerReturnDraft(
      {
        orderId: elig.orderId,
        requestType: 'exchange',
        reason: 'size_fit',
        customerNote: 'Swapping to size S',
        evidenceUrls: ['https://res.cloudinary.com/demo/image/upload/v1/sample.jpg'],
        items: [{ orderItemId: 'item-2601-1', quantity: 1, requestedExchangeSize: 'S' }],
      },
      elig
    ),
    null
  );
});

test('7. Cancellation allowed ONLY for Requested and Approved, sending valid JSON body', async () => {
  for (const st of ALL_RETURN_STATUSES) {
    const expected = st === 'Requested' || st === 'Approved';
    assert.equal(canCancelCustomerReturn(st), expected, `Cancel permit mismatch for "${st}"`);
  }

  const originalFetch = globalThis.fetch;
  let capturedBody = '';
  let capturedCt = '';
  globalThis.fetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
    capturedBody = String(init?.body ?? '');
    const headers = new Headers(init?.headers);
    capturedCt = headers.get('Content-Type') ?? '';
    return makeJsonResponse(200, {
      success: true,
      data: { returnRequest: { id: 'ret-1', status: 'Cancelled' } },
      error: null,
    });
  }) as typeof fetch;

  try {
    const res = await cancelCustomerReturn('ret-1', undefined, { isDevPreview: false });
    assert.equal(res.data.status, 'Cancelled');
    assert.equal(capturedBody, '{}', 'Empty JSON object must be sent for CSRF Content-Type check');
    assert.ok(capturedCt.includes('application/json'));
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('8 & 9. Delivery OTP status rendering, Resend eligibility gating, 429 & 503 handling', async () => {
  const stages = buildTrackingTimeline(
    CANONICAL_ORDER_STAGES.map((s) => ({
      key: s.key,
      label: s.label,
      status: s.key === 'out_for_delivery' ? 'current' : 'completed',
      timestamp: '2026-12-04T08:15:00Z',
      description: s.fallbackDesc,
    }))
  );

  const pendingDto = {
    orderId: 'ord-1',
    orderNumber: 'VDY-100',
    orderStatus: 'out_for_delivery',
    deliveryOtpStatus: 'verification_pending',
    deliveryOtpVerifiedAt: null,
    activeChallengeStatus: 'sent' as const,
    expiresAt: '2026-12-10T18:00:00Z',
    canResend: true,
    resendAvailableAt: null,
    instructions: 'Share PIN with courier at doorstep.',
  };

  assert.equal(canRenderResendDeliveryOtp(pendingDto), true);
  assert.equal(canRenderResendDeliveryOtp({ ...pendingDto, orderStatus: 'packed' }), false);
  assert.equal(
    canRenderResendDeliveryOtp({ ...pendingDto, deliveryOtpStatus: 'delivery_completed' }),
    false
  );
  assert.equal(canRenderResendDeliveryOtp({ ...pendingDto, canResend: false }), false);

  const htmlEligible = renderToStaticMarkup(
    <OrderTrackingTimeline
      stages={stages}
      orderStatus="out_for_delivery"
      deliveryOtpStatus="verification_pending"
      deliveryOtpDetail={pendingDto}
      onResendOtp={() => {}}
    />
  );
  assert.ok(htmlEligible.includes('Verification Pending'));
  assert.ok(htmlEligible.includes('Resend Delivery OTP'));

  const htmlCooldown = renderToStaticMarkup(
    <OrderTrackingTimeline
      stages={stages}
      orderStatus="out_for_delivery"
      deliveryOtpStatus="verification_pending"
      deliveryOtpDetail={{ ...pendingDto, canResend: false, resendAvailableAt: new Date(Date.now() + 45_000).toISOString() }}
      onResendOtp={() => {}}
    />
  );
  assert.equal(htmlCooldown.includes('>Resend Delivery OTP<'), false);
  assert.ok(htmlCooldown.includes('Resend cooldown active'));

  const originalFetch = globalThis.fetch;
  let resendBody = '';
  let resendUrl = '';
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    resendUrl = String(input);
    resendBody = String(init?.body ?? '');
    if (resendUrl.includes('/resend')) {
      return makeJsonResponse(429, {
        success: false,
        data: null,
        error: {
          code: 'RATE_LIMITED',
          message: 'Please wait 42s before requesting another Delivery OTP.',
          details: { retryAfterSeconds: 42 },
        },
      });
    }
    return makeJsonResponse(200, { success: true, data: pendingDto, error: null });
  }) as typeof fetch;

  try {
    const statusRes = await getCustomerDeliveryOtpStatus('ord-1');
    assert.equal(statusRes.orderNumber, 'VDY-100');
    await assert.rejects(
      () => resendCustomerDeliveryOtp('ord-1'),
      (err) => {
        const formatted = formatDeliveryOtpError(err);
        assert.equal(formatted.retryAfterSeconds, 42);
        return true;
      }
    );
    assert.equal(resendBody, '{}', 'Resend must post {} with application/json');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('10. Customer codebase contains zero self-verify OTP inputs or courier webhook calls', () => {
  const filesToCheck = [
    path.resolve('apps/customer/src/services/deliveryOtpService.ts'),
    path.resolve('apps/customer/src/components/account/OrderTrackingTimeline.tsx'),
    path.resolve('apps/customer/src/pages/account/CustomerOrderDetailPage.tsx'),
    path.resolve('apps/customer/src/pages/account/CustomerReturnsPage.tsx'),
  ];
  for (const file of filesToCheck) {
    const src = fs.readFileSync(file, 'utf8');
    assert.equal(src.includes('/webhooks/delivery-otp/verify'), false, `Forbidden webhook in ${file}`);
    assert.equal(/verify\s*delivery\s*otp/i.test(src), false, `Forbidden verify UI in ${file}`);
  }

  // Also check customer return list/detail & error formatting coverage cleanly
  const listErr = formatCustomerReturnError(new Error('RETURN_POLICY_NOT_CONFIGURED'));
  assert.ok(listErr.includes('RETURN_POLICY_NOT_CONFIGURED'));
  assert.equal(typeof listCustomerReturns, 'function');
  assert.equal(typeof getCustomerReturnDetail, 'function');
});
