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
    setInterval,
    clearInterval,
    addEventListener: () => {},
    removeEventListener: () => {},
  },
  configurable: true,
});

import { ApiClientError, setCustomerUnauthorizedHandler } from '@/lib/apiClient';
import {
  addCartVariantItem,
  canCommitCartSessionOutcome,
  type CartItem,
  formatCartMutationError,
} from '@/context/StorefrontContext';
import {
  addServerCartItem,
  CART_MUTATION_TIMEOUT_MS,
  CART_READ_TIMEOUT_MS,
  CART_SYNC_TIMEOUT_MS,
  clearServerCart,
  fetchServerCart,
  reconcileAuthenticatedCart,
  recoverCartFromMutationFailure,
  removeServerCartItem,
  syncGuestCartOnLogin,
  updateServerCartItemQuantity,
} from '@/services/cartSyncService';
import type { Product } from '@/types/catalog';

function jsonRes(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

const sampleItem: CartItem = {
  id: 'line-1',
  variantId: 'var-tee-m',
  productId: 'prod-local-test-tee',
  slug: 'local-test-tee',
  title: 'Local Test T-Shirt',
  subtitle: 'Heavyweight Tee',
  size: 'M',
  colorName: 'Obsidian',
  priceInr: 1999,
  quantity: 1,
  publicId: 'tee-ob',
};

const sampleProduct: Product = {
  id: 'prod-local-test-tee',
  slug: 'local-test-tee',
  title: 'Local Test T-Shirt',
  subtitle: 'Heavyweight Tee',
  category: 't-shirts',
  collection: 'streetwear',
  price_inr: 1999,
  available_sizes: ['M', 'L'],
  available_colors: [{ name: 'Obsidian', hex: '#111111' }],
  stock_by_size: { M: 10, L: 5 },
  variants: [],
  fit: 'Relaxed',
  fabric: 'Cotton',
  description: 'Test product',
  care: ['Wash cold'],
  images: [{ public_id: 'tee-ob', alt: 'Tee', is_primary: true }],
  featured: false,
  is_new_drop: false,
};

test('CartSync 1: Reload for already-synced user fetches GET /cart ONLY without double-POSTing quantities', async () => {
  const originalFetch = globalThis.fetch;
  const calls: Array<{ method: string; url: string }> = [];
  globalThis.fetch = (async (input, init) => {
    const url = typeof input === 'string' ? input : input.toString();
    const method = init?.method ?? 'GET';
    calls.push({ method, url });
    return jsonRes({ success: true, data: { items: [sampleItem] }, error: null });
  }) as typeof fetch;

  try {
    const result = await reconcileAuthenticatedCart({
      userId: 'cust-1',
      currentItems: [sampleItem],
      prevSyncedUserId: 'cust-1',
    });
    assert.equal(result.merged, true);
    assert.equal(result.items?.length, 1);
    assert.equal(result.items?.[0]?.id, 'line-1');
    assert.deepEqual(
      calls.map((c) => `${c.method} ${new URL(c.url).pathname}`),
      ['GET /api/v1/cart']
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('CartSync 2: Switching accounts never merges previous customer bag into new account', async () => {
  const originalFetch = globalThis.fetch;
  const calls: Array<{ method: string; path: string }> = [];
  globalThis.fetch = (async (input, init) => {
    const url = typeof input === 'string' ? input : input.toString();
    const method = init?.method ?? 'GET';
    calls.push({ method, path: new URL(url).pathname });
    return jsonRes({ success: true, data: { items: [] }, error: null });
  }) as typeof fetch;

  try {
    const result = await reconcileAuthenticatedCart({
      userId: 'cust-2',
      currentItems: [sampleItem],
      prevSyncedUserId: 'cust-1',
    });
    assert.equal(result.merged, true);
    assert.equal(result.items?.length, 0);
    assert.deepEqual(calls, [{ method: 'GET', path: '/api/v1/cart' }]);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('CartSync 3: Guest-to-authenticated login pushes guest lines once and merges partial stock notices cleanly', async () => {
  const originalFetch = globalThis.fetch;
  const calls: Array<{ method: string; path: string; body?: string }> = [];
  globalThis.fetch = (async (input, init) => {
    const url = typeof input === 'string' ? input : input.toString();
    const method = init?.method ?? 'GET';
    const path = new URL(url).pathname;
    calls.push({ method, path, body: init?.body ? String(init.body) : undefined });
    if (method === 'POST' && path === '/api/v1/cart/items') {
      return jsonRes(
        { success: true, data: { items: [{ ...sampleItem, quantity: 2 }] }, error: null },
        201
      );
    }
    return jsonRes({ success: true, data: { items: [{ ...sampleItem, quantity: 2 }] }, error: null });
  }) as typeof fetch;

  try {
    const result = await reconcileAuthenticatedCart({
      userId: 'cust-1',
      currentItems: [{ ...sampleItem, quantity: 2 }],
      prevSyncedUserId: null,
    });
    assert.equal(result.merged, true);
    assert.equal(result.items?.[0]?.quantity, 2);
    assert.equal(calls.filter((c) => c.method === 'POST').length, 1);
    assert.equal(calls.filter((c) => c.method === 'GET').length, 0);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('CartSync 4: Add, quantity update, remove, and clear call exact backend cart endpoints', async () => {
  const originalFetch = globalThis.fetch;
  const log: string[] = [];
  globalThis.fetch = (async (input, init) => {
    const url = typeof input === 'string' ? input : input.toString();
    const method = init?.method ?? 'GET';
    const path = new URL(url).pathname;
    log.push(`${method} ${path}`);
    assert.equal(init?.credentials, 'include');
    if (method === 'DELETE' && path === '/api/v1/cart') {
      return jsonRes({ success: true, data: { items: [] }, error: null });
    }
    if (method === 'DELETE' && path === '/api/v1/cart/items/line-1') {
      return jsonRes({ success: true, data: { items: [] }, error: null });
    }
    return jsonRes({ success: true, data: { items: [sampleItem] }, error: null }, method === 'POST' ? 201 : 200);
  }) as typeof fetch;

  try {
    const added = await addServerCartItem({
      productId: 'prod-local-test-tee',
      size: 'M',
      colorName: 'Obsidian',
      quantity: 3,
    });
    assert.equal(added[0]?.id, 'line-1');

    const patched = await updateServerCartItemQuantity('line-1', 4);
    assert.equal(patched.length, 1);

    const removed = await removeServerCartItem('line-1');
    assert.equal(removed.length, 0);

    const cleared = await clearServerCart();
    assert.equal(cleared.length, 0);

    assert.deepEqual(log, [
      'POST /api/v1/cart/items',
      'PATCH /api/v1/cart/items/line-1',
      'DELETE /api/v1/cart/items/line-1',
      'DELETE /api/v1/cart',
    ]);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('CartSync 5: Backend 409 stock rejection, 401 session expiry, and network failure propagate honestly', async () => {
  const originalFetch = globalThis.fetch;
  let unauthorizedCalled = 0;
  setCustomerUnauthorizedHandler(() => {
    unauthorizedCalled += 1;
  });

  try {
    globalThis.fetch = (async () =>
      jsonRes(
        {
          success: false,
          data: null,
          error: { code: 'INSUFFICIENT_STOCK', message: 'Only 10 unit(s) in stock.', details: null },
        },
        409
      )) as typeof fetch;

    await assert.rejects(
      () => updateServerCartItemQuantity('line-1', 11),
      (err: unknown) => err instanceof ApiClientError && err.status === 409 && err.code === 'INSUFFICIENT_STOCK'
    );

    globalThis.fetch = (async () =>
      jsonRes(
        {
          success: false,
          data: null,
          error: { code: 'UNAUTHORIZED', message: 'Session expired.', details: null },
        },
        401
      )) as typeof fetch;

    await assert.rejects(
      () => removeServerCartItem('line-1'),
      (err: unknown) => err instanceof ApiClientError && err.status === 401
    );
    assert.equal(unauthorizedCalled, 1);

    globalThis.fetch = (async () => {
      throw new TypeError('Failed to fetch');
    }) as typeof fetch;

    await assert.rejects(
      () =>
        addServerCartItem({
          productId: 'prod-local-test-tee',
          size: 'M',
          colorName: 'Obsidian',
          quantity: 1,
        }),
      (err: unknown) => err instanceof ApiClientError && err.status === 0
    );
  } finally {
    setCustomerUnauthorizedHandler(null);
    globalThis.fetch = originalFetch;
  }
});

test('CartSync 6: Multi-unit addCartVariantItem applies exact quantity cleanly in one line', () => {
  const updated = addCartVariantItem([], sampleProduct, 'M', 'Obsidian', 3);
  assert.equal(updated.length, 1);
  assert.equal(updated[0]?.quantity, 3);
  const incremented = addCartVariantItem(updated, sampleProduct, 'M', 'Obsidian', 2);
  assert.equal(incremented.length, 1);
  assert.equal(incremented[0]?.quantity, 5);
});

test('CartSync 7: Default timeout budgets are >= 12000ms across read, CRUD, and login sync paths', async () => {
  assert.ok(CART_READ_TIMEOUT_MS >= 12_000);
  assert.ok(CART_MUTATION_TIMEOUT_MS >= 15_000);
  assert.ok(CART_SYNC_TIMEOUT_MS >= 15_000);

  const originalFetch = globalThis.fetch;
  const originalSetTimeout = window.setTimeout;
  const observedTimeouts: number[] = [];

  window.setTimeout = ((fn: TimerHandler, ms?: number, ...args: unknown[]) => {
    if (typeof ms === 'number') observedTimeouts.push(ms);
    return originalSetTimeout(fn, ms, ...(args as []));
  }) as typeof window.setTimeout;

  globalThis.fetch = (async () =>
    jsonRes({ success: true, data: { items: [sampleItem] }, error: null }, 200)) as typeof fetch;

  try {
    await fetchServerCart();
    await addServerCartItem({ productId: 'prod-local-test-tee', size: 'M', colorName: 'Obsidian', quantity: 1 });
    await updateServerCartItemQuantity('line-1', 2);
    await removeServerCartItem('line-1');
    await clearServerCart();
    await syncGuestCartOnLogin([sampleItem]);

    assert.ok(observedTimeouts.length >= 6);
    assert.equal(
      observedTimeouts.every((ms) => ms >= 12_000),
      true,
      `Expected all cart timeouts >= 12000ms, got: ${observedTimeouts.join(', ')}`
    );
  } finally {
    window.setTimeout = originalSetTimeout;
    globalThis.fetch = originalFetch;
  }
});

test('CartSync 8: 408 timeout after server commit reconciles from GET /cart with zero duplicate POST across reload', async () => {
  const originalFetch = globalThis.fetch;
  const serverCommittedItems: CartItem[] = [];
  let postCount = 0;
  let getCount = 0;

  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const path = new URL(String(input)).pathname;
    const method = init?.method ?? 'GET';
    if (method === 'POST' && path === '/api/v1/cart/items') {
      postCount += 1;
      // Server actually commits the item, then client aborts with AbortError (simulated timeout)
      serverCommittedItems.push({ ...sampleItem, quantity: 1 });
      const err = new Error('The operation was aborted.');
      Object.defineProperty(err, 'name', { value: 'AbortError' });
      Object.setPrototypeOf(err, DOMException.prototype);
      throw err;
    }
    if (method === 'GET' && path === '/api/v1/cart') {
      getCount += 1;
      return jsonRes({ success: true, data: { items: serverCommittedItems }, error: null });
    }
    return jsonRes({ success: false, data: null }, 500);
  }) as typeof fetch;

  try {
    // Guest -> Auth reconciliation hits aborted POST (408) after server commit
    const firstSync = await reconcileAuthenticatedCart({
      userId: 'cust-timeout-1',
      currentItems: [{ ...sampleItem, quantity: 1 }],
      prevSyncedUserId: null,
    });
    assert.equal(firstSync.merged, true);
    assert.equal(firstSync.items?.length, 1);
    assert.equal(firstSync.items?.[0]?.quantity, 1);
    assert.equal(postCount, 1, 'Must NOT retry additive POST /cart/items after server-committed 408');
    assert.equal(getCount, 1);

    // Next page reload with owner persisted must ONLY fetch GET /cart
    const reloadSync = await reconcileAuthenticatedCart({
      userId: 'cust-timeout-1',
      currentItems: firstSync.items ?? [],
      prevSyncedUserId: 'cust-timeout-1',
    });
    assert.equal(reloadSync.merged, true);
    assert.equal(reloadSync.items?.[0]?.quantity, 1);
    assert.equal(postCount, 1);

    // Also verify direct syncGuestCartOnLogin avoids retrying committed POST on 408
    postCount = 0;
    serverCommittedItems.length = 0;
    const directRes = await syncGuestCartOnLogin([{ ...sampleItem, quantity: 1 }]);
    assert.equal(directRes.merged, true);
    assert.equal(directRes.items?.[0]?.quantity, 1);
    assert.equal(postCount, 1);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('CartSync 9: 408 timeout when follow-up GET /cart also fails preserves guest bag without unhandled rejection', async () => {
  const originalFetch = globalThis.fetch;
  let postCount = 0;

  globalThis.fetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
    if ((init?.method ?? 'GET') === 'POST') postCount += 1;
    const err = new Error('Timed out');
    Object.defineProperty(err, 'name', { value: 'AbortError' });
    Object.setPrototypeOf(err, DOMException.prototype);
    throw err;
  }) as typeof fetch;

  try {
    const res1 = await reconcileAuthenticatedCart({
      userId: 'cust-timeout-2',
      currentItems: [sampleItem],
      prevSyncedUserId: null,
    });
    assert.equal(res1.merged, false);
    assert.equal(res1.items, null);
    assert.ok(res1.statusMessage);
    assert.equal(postCount, 1);

    postCount = 0;
    const res2 = await syncGuestCartOnLogin([sampleItem]);
    assert.equal(res2.merged, false);
    assert.equal(res2.items, null);
    assert.ok(res2.statusMessage);
    assert.equal(postCount, 1);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('CartSync 10: Concurrent reconcileAuthenticatedCart calls for same user share single-flight sync (1 POST only)', async () => {
  const originalFetch = globalThis.fetch;
  let postCount = 0;

  globalThis.fetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
    if ((init?.method ?? 'GET') === 'POST') {
      postCount += 1;
      await new Promise((r) => setTimeout(r, 20));
      return jsonRes({ success: true, data: { items: [{ ...sampleItem, quantity: 2 }] }, error: null }, 201);
    }
    return jsonRes({ success: true, data: { items: [{ ...sampleItem, quantity: 2 }] }, error: null }, 200);
  }) as typeof fetch;

  try {
    const [a, b] = await Promise.all([
      reconcileAuthenticatedCart({
        userId: 'cust-concurrent-1',
        currentItems: [{ ...sampleItem, quantity: 2 }],
        prevSyncedUserId: null,
      }),
      reconcileAuthenticatedCart({
        userId: 'cust-concurrent-1',
        currentItems: [{ ...sampleItem, quantity: 2 }],
        prevSyncedUserId: null,
      }),
    ]);
    assert.equal(postCount, 1);
    assert.equal(a.merged, true);
    assert.equal(b.merged, true);
    assert.equal(a.items?.[0]?.quantity, 2);
    assert.equal(b.items?.[0]?.quantity, 2);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('CartSync 11: recoverCartFromMutationFailure adopts server state when GET /cart succeeds after 408', async () => {
  const originalFetch = globalThis.fetch;
  const staleSnapshot: CartItem[] = [{ ...sampleItem, quantity: 1 }];
  const committedServerCart: CartItem[] = [{ ...sampleItem, quantity: 2 }];

  globalThis.fetch = (async () =>
    jsonRes({ success: true, data: { items: committedServerCart }, error: null }, 200)) as typeof fetch;

  try {
    const timeoutErr = new ApiClientError('API request timed out', 408, 'REQUEST_TIMEOUT');
    const recovered = await recoverCartFromMutationFailure(timeoutErr, staleSnapshot);
    assert.equal(recovered.isServerAuthoritative, true);
    assert.equal(recovered.recoveredFromTimeout, true);
    assert.equal(recovered.items[0]?.quantity, 2);

    globalThis.fetch = (async () => {
      throw new ApiClientError('API request timed out', 408, 'REQUEST_TIMEOUT');
    }) as typeof fetch;
    const failed = await recoverCartFromMutationFailure(timeoutErr, staleSnapshot);
    assert.equal(failed.isServerAuthoritative, false);
    assert.equal(failed.recoveredFromTimeout, false);
    assert.equal(failed.items[0]?.quantity, 1);

    const unconfirmedErrMsg = formatCartMutationError(timeoutErr);
    assert.ok(unconfirmedErrMsg.includes('before server state could be confirmed'));
    assert.equal(unconfirmedErrMsg.includes('reconciled'), false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('CartSync 12: 408 timeout when GET /cart returns empty never re-POSTs timed-out item (prevents in-flight race duplicates)', async () => {
  const originalFetch = globalThis.fetch;
  let postCount = 0;

  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const path = new URL(String(input)).pathname;
    const method = init?.method ?? 'GET';
    if (method === 'POST' && path === '/api/v1/cart/items') {
      postCount += 1;
      const err = new Error('Timed out');
      Object.defineProperty(err, 'name', { value: 'AbortError' });
      Object.setPrototypeOf(err, DOMException.prototype);
      throw err;
    }
    return jsonRes({ success: true, data: { items: [] }, error: null }, 200);
  }) as typeof fetch;

  try {
    const res1 = await reconcileAuthenticatedCart({
      userId: 'cust-inflight-race-1',
      currentItems: [sampleItem],
      prevSyncedUserId: null,
    });
    assert.equal(res1.merged, false);
    assert.equal(res1.items, null);
    assert.equal(postCount, 1, 'Must NEVER re-POST timed-out item when GET /cart shows empty');

    postCount = 0;
    const res2 = await syncGuestCartOnLogin([sampleItem]);
    assert.equal(res2.merged, false);
    assert.equal(res2.items, null);
    assert.equal(postCount, 1, 'syncGuestCartOnLogin must NEVER re-POST timed-out item when GET /cart shows empty');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('CartSync 13: Late server cart mutation completion after logout or account switch is discarded cleanly (SC13)', async () => {
  const originalFetch = globalThis.fetch;
  let resolveSlowPost!: (res: Response) => void;

  globalThis.fetch = (async () =>
    new Promise<Response>((resolve) => {
      resolveSlowPost = resolve;
    })) as typeof fetch;

  try {
    // Capture epoch/user at mutation start
    const captured = { userId: 'cust-sc13-a', epoch: 1 };
    let currentUserId: string | null = 'cust-sc13-a';
    let currentEpoch = 1;
    let appliedToUi = false;

    const mutationPromise = addServerCartItem({
      productId: sampleItem.productId,
      size: sampleItem.size,
      colorName: sampleItem.colorName,
      quantity: 1,
    }).then((items) => {
      if (canCommitCartSessionOutcome(captured, currentUserId, currentEpoch)) {
        appliedToUi = items.length > 0;
      }
    });

    // Simulate logout before POST /cart/items finishes
    currentUserId = null;
    currentEpoch += 1;

    resolveSlowPost(jsonRes({ success: true, data: { items: [sampleItem] }, error: null }, 201));
    await mutationPromise;
    assert.equal(appliedToUi, false, 'Late 201 after logout must NOT write into signed-out UI cart');

    // Simulate re-login as same OR different account before an even earlier epoch resolves
    currentUserId = 'cust-sc13-a';
    currentEpoch += 1;
    assert.equal(
      canCommitCartSessionOutcome(captured, currentUserId, currentEpoch),
      false,
      'Previous session epoch must stay invalidated even if the same customer logs back in'
    );
    assert.equal(
      canCommitCartSessionOutcome(captured, 'cust-sc13-b', 1),
      false,
      'Different customer userId must never commit previous account cart response'
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});
