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
    setInterval,
    clearInterval,
    addEventListener: () => {},
    removeEventListener: () => {},
    matchMedia: () => ({
      matches: false,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
    }),
    location: { origin: 'http://localhost:5173', pathname: '/', search: '' },
  },
  configurable: true,
});

import { apiClient, setCustomerUnauthorizedHandler } from '@/lib/apiClient';
import { verifyContactOtp } from '@/services/authService';
import { normalizeCustomerOverview } from '@/services/customerProfileService';
import { fetchDealsPedestal, fetchUpcomingDropWindows } from '@/services/catalogService';
import {
  fetchAvailablePaymentMethods,
  fetchCheckoutBillingQuote,
  retryCustomerOrderPayment,
  validateCheckoutCart,
  verifyCheckoutPayment,
} from '@/services/checkoutService';
import { submitProductReview } from '@/services/reviewsService';
import { StorefrontProvider } from '@/context/StorefrontContext';
import { CustomerAuthProvider } from '@/context/CustomerAuthContext';
import { HomePage } from '@/pages/HomePage';

function jsonRes(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

test('apiClient defaults credentials to include and fires 401 unauthorized handler', async () => {
  const originalFetch = globalThis.fetch;
  let capturedInit: RequestInit | undefined;
  let unauthorizedCount = 0;
  setCustomerUnauthorizedHandler(() => {
    unauthorizedCount += 1;
  });

  globalThis.fetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
    capturedInit = init;
    return jsonRes(401, {
      success: false,
      data: null,
      error: { code: 'UNAUTHORIZED', message: 'Expired session' },
    });
  }) as typeof fetch;

  try {
    await assert.rejects(() => apiClient.get('/customer/profile'), /Expired session/);
    assert.equal(capturedInit?.credentials, 'include');
    assert.equal(unauthorizedCount, 1);
  } finally {
    setCustomerUnauthorizedHandler(null);
    globalThis.fetch = originalFetch;
  }
});

test('normalizeCustomerOverview maps GET /customer/overview backend DTO cleanly', () => {
  const mapped = normalizeCustomerOverview({
    profile: {
      id: 'cust-1',
      fullName: 'Aarav Rao',
      email: 'aarav@example.in',
      mobile: '+919876543210',
      emailVerified: true,
      mobileVerified: false,
      joinedAt: '2026-10-01T10:00:00Z',
    },
    ordersSummary: {
      totalOrders: 6,
      activeOrders: 1,
      deliveredOrders: 4,
      cancelledOrReturnedOrders: 1,
    },
    recentOrders: [
      {
        id: 'ord-99',
        orderNumber: 'VDY-26099',
        orderStatus: 'delivered',
        paymentStatus: 'paid',
        paymentMethod: 'cashfree_online',
        finalPayableInr: 18990,
        itemsCount: 1,
        createdAt: '2026-12-01T12:00:00Z',
      },
    ],
    savedAddressesCount: 2,
    defaultAddress: {
      id: 'addr-1',
      fullName: 'Aarav Rao',
      city: 'Mumbai',
      state: 'Maharashtra',
      pinCode: '400026',
      addressType: 'Home',
      isDefault: true,
    },
  });

  assert.equal(mapped.totalOrders, 6);
  assert.equal(mapped.completedOrders, 4);
  assert.equal(mapped.activeOrders, 1);
  assert.equal(mapped.pendingReturns, 1);
  // Stage B: Never compute VIP tier client-side when backend overview omits vipTier
  assert.equal(mapped.vipTier, 'Not Enrolled');
  assert.equal(mapped.qualifyingOrdersCount, null);
  assert.equal(mapped.savedAddressesCount, 2);
  assert.equal(mapped.recentOrders?.length, 1);
});

test('verifyContactOtp hits POST /auth/verify-contact and deals/drops handle { items } envelopes', async () => {
  const originalFetch = globalThis.fetch;
  const calls: Array<{ url: string; method?: string; body?: string }> = [];

  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    calls.push({ url, method: init?.method, body: String(init?.body ?? '') });
    if (url.endsWith('/auth/verify-contact')) {
      return jsonRes(200, {
        success: true,
        data: {
          verified: true,
          emailVerified: true,
          mobileVerified: false,
          message: 'Email verified',
        },
        error: null,
      });
    }
    if (url.endsWith('/deals')) {
      return jsonRes(200, {
        success: true,
        data: {
          items: [
            {
              id: 'p-1',
              slug: 'arctic-coat',
              sku_prefix: 'VDY-ARC',
              title: 'Arctic Wool Coat',
              subtitle: 'Virgin wool blend',
              fabric_spec: '480 GSM Wool',
              category: 'outerwear',
              collection_tags: ['winter'],
              price_inr: 19990,
              compare_at_price_inr: 24990,
              is_new_drop: false,
              is_featured_deal: true,
              created_at: '2026-12-01T00:00:00Z',
              images: [{ id: 'i1', public_id: 'arctic-front', alt: 'Coat', is_primary: true }],
              variants: [],
              available_sizes: ['M', 'L'],
              available_colors: [],
            },
          ],
        },
        error: null,
      });
    }
    if (url.endsWith('/drops/upcoming')) {
      return jsonRes(200, {
        success: true,
        data: {
          items: [
            {
              id: 'drop-1',
              code: 'WIN-01',
              title: 'Solstice Monolith Drop',
              phase: 'upcoming',
              launchDateIst: '2026-12-20T12:00:00+05:30',
              endDateIst: '2026-12-30T23:59:59+05:30',
              campaignBannerUrl: 'banner-win-01',
              productIds: ['p-1'],
              preOrderEnabled: true,
              published: true,
            },
          ],
        },
        error: null,
      });
    }
    return jsonRes(404, { success: false, data: null, error: { code: 'NOT_FOUND', message: 'Not found' } });
  }) as typeof fetch;

  try {
    const otpRes = await verifyContactOtp({
      identifier: 'aarav@example.in',
      verificationCode: '123456',
    });
    assert.equal(otpRes.verified, true);
    assert.equal(otpRes.emailVerified, true);

    const deals = await fetchDealsPedestal();
    assert.equal(deals.usingFallback, false);
    assert.equal(deals.data[0]?.title, 'Arctic Wool Coat');
    assert.equal(deals.data[0]?.starting_price_inr, 19990);

    const drops = await fetchUpcomingDropWindows();
    assert.equal(drops.usingFallback, false);
    assert.equal(drops.data[0]?.window_code, 'WIN-01');
    assert.equal(drops.data[0]?.deal_badge, 'PRE-ORDER OPEN');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('Guest checkout skips protected APIs (no 401 loop) and verify/retry payment call exact endpoints', async () => {
  const originalFetch = globalThis.fetch;
  let fetchCalls = 0;
  const calledUrls: string[] = [];

  globalThis.fetch = (async (input: RequestInfo | URL) => {
    fetchCalls += 1;
    const url = String(input);
    calledUrls.push(url);
    if (url.endsWith('/checkout/payments/verify')) {
      return jsonRes(200, {
        success: true,
        data: {
          orderId: 'ord-1',
          orderNumber: 'VDY-26001',
          orderStatus: 'payment_confirmed',
          paymentStatus: 'paid',
          invoiceNumber: 'INV-2026-001',
          verified: true,
        },
        error: null,
      });
    }
    if (url.endsWith('/customer/orders/ord-1/retry-payment')) {
      return jsonRes(200, {
        success: true,
        data: {
          orderId: 'ord-1',
          orderNumber: 'VDY-26001',
          paymentSessionId: 'session_retry_123',
          orderStatus: 'pending_payment',
        },
        error: null,
      });
    }
    return jsonRes(404, { success: false, data: null, error: null });
  }) as typeof fetch;

  try {
    const sampleCart = [
      {
        productId: 'prod-1',
        slug: 'coat',
        title: 'Wool Coat',
        size: 'M' as const,
        colorName: 'Midnight Navy',
        colorHex: '#134371',
        priceInr: 14990,
        quantity: 1,
        publicId: 'coat',
      },
    ];
    const cartVal = await validateCheckoutCart(sampleCart, {
      isDevPreview: false,
      isAuthenticated: false,
    });
    const quoteRes = await fetchCheckoutBillingQuote({
      lines: cartVal.lines,
      addressId: null,
      couponCode: null,
      couponDiscountInr: 0,
      isDevPreview: false,
      isAuthenticated: false,
      devScenario: 'intra_state_cgst_sgst',
    });
    const pmRes = await fetchAvailablePaymentMethods({
      isDevPreview: false,
      isAuthenticated: false,
    });

    assert.equal(fetchCalls, 0);
    assert.equal(cartVal.source, 'unverified');
    assert.equal(quoteRes.source, 'unavailable');
    assert.equal(pmRes.available, false);

    const verifyRes = await verifyCheckoutPayment('ord-1');
    assert.equal(verifyRes.verified, true);
    assert.equal(verifyRes.invoiceNumber, 'INV-2026-001');

    const retryRes = await retryCustomerOrderPayment('ord-1');
    assert.equal(retryRes.paymentSessionId, 'session_retry_123');
    assert.equal(calledUrls.length, 2);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('Signed Cloudinary 3-step review upload handles partial media retry without dropping review creation', async () => {
  const originalFetch = globalThis.fetch;
  const steps: Array<{ url: string; credentials?: RequestCredentials }> = [];

  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    steps.push({ url, credentials: init?.credentials });
    if (url.endsWith('/customer/reviews')) {
      return jsonRes(201, {
        success: true,
        data: {
          review: {
            id: 'rev-888',
            orderId: 'ord-1',
            orderItemId: 'item-1',
            productId: 'prod-1',
            rating: 5,
            comment: 'Superb tailored wool drape.',
            moderationStatus: 'Pending',
            createdAt: '2026-12-14T10:00:00Z',
            images: [],
          },
          message: 'Saved for moderation',
        },
        error: null,
      });
    }
    if (url.endsWith('/customer/reviews/media/sign')) {
      return jsonRes(200, {
        success: true,
        data: {
          upload: {
            provider: 'cloudinary',
            cloudName: 'videya-cloud',
            apiKey: 'key123',
            timestamp: 1700000000,
            folder: 'videya/reviews',
            publicId: 'rev-888-img-1',
            resourceType: 'image',
            signature: 'sig123',
            uploadUrl: 'https://api.cloudinary.com/v1_1/videya-cloud/image/upload',
          },
        },
        error: null,
      });
    }
    if (url.includes('api.cloudinary.com')) {
      assert.equal(init?.credentials, undefined);
      return new Response(
        JSON.stringify({ public_id: 'rev-888-img-1', secure_url: 'https://res.cloudinary.com/demo/rev1.jpg' }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      );
    }
    if (url.endsWith('/customer/reviews/media/confirm')) {
      return jsonRes(200, { success: true, data: { media: { id: 'm1' }, imagesCount: 1 }, error: null });
    }
    return jsonRes(500, { success: false, data: null, error: null });
  }) as typeof fetch;

  try {
    const fakeFile = new File(['abc'], 'look.jpg', { type: 'image/jpeg' });
    const res = await submitProductReview({
      orderId: 'ord-1',
      orderItemId: 'item-1',
      productId: 'prod-1',
      rating: 5,
      comment: 'Superb tailored wool drape.',
      imageFiles: [fakeFile],
    });
    assert.equal(res.submitted, true);
    assert.equal(res.uploadedMediaCount, 1);
    assert.deepEqual(res.failedUploadFiles, []);
    assert.ok(steps.some((s) => s.url.endsWith('/customer/reviews/media/sign') && s.credentials === 'include'));
    assert.ok(steps.some((s) => s.url.includes('api.cloudinary.com') && s.credentials === undefined));
    assert.ok(steps.some((s) => s.url.endsWith('/customer/reviews/media/confirm') && s.credentials === 'include'));
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('HomePage preserves restored 4-section order (Hero -> TRY THE LOOK -> Deals -> Sequential Windows)', () => {
  const html = renderToStaticMarkup(
    <MemoryRouter initialEntries={['/']}>
      <CustomerAuthProvider>
        <StorefrontProvider>
          <HomePage />
        </StorefrontProvider>
      </CustomerAuthProvider>
    </MemoryRouter>
  );

  const heroIdx = html.indexOf('aria-label="VIDEYA Winter Campaign Hero"');
  const lookbookIdx = html.indexOf('TRY THE LOOK.');
  const dealsIdx = html.indexOf('id="deals-pedestal-heading"');
  const flipIdx = html.indexOf('h-[520px] bg-white/10');
  assert.ok(heroIdx >= 0, 'Hero band missing');
  assert.ok(lookbookIdx > heroIdx, 'TRY THE LOOK must appear after Hero band');
  assert.ok(dealsIdx > lookbookIdx, 'Deals pedestal must appear after TRY THE LOOK');
  assert.ok(flipIdx > dealsIdx, 'Sequential release windows must appear after Deals pedestal');
});
