import { describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { parseEnv } from '../src/config/env.js';
import {
  computeCartAddFingerprint,
  normalizeCartIdempotencyKey,
} from '../src/modules/cart/idempotency.js';
import type { AddCartItemIdempotentParams, AddCartItemIdempotentResult } from '../src/modules/cart/ports.js';
import { SupabaseCartRepository } from '../src/modules/cart/supabaseRepository.js';
import { createInMemoryAuthHarness } from './helpers/inMemoryAuthDeps.js';
import { createInMemoryPhase3Harness } from './helpers/inMemoryPhase3Deps.js';

function createAtomicIdempotentStore(baseCartRepo: ReturnType<typeof createInMemoryPhase3Harness>['deps']['cartRepo']) {
  const keys = new Map<
    string,
    { requestHash: string; itemId: string; expiresAtMs: number; inProgress: boolean }
  >();
  let nowMs = Date.parse('2026-12-19T10:00:00.000Z');

  return {
    advanceMs: (ms: number) => {
      nowMs += ms;
    },
    markInProgress: (customerId: string, idempotencyKey: string, requestHash: string) => {
      keys.set(`${customerId}::${idempotencyKey}`, {
        requestHash,
        itemId: '',
        expiresAtMs: nowMs + 60_000,
        inProgress: true,
      });
    },
    addItemIdempotent: async (
      params: AddCartItemIdempotentParams
    ): Promise<AddCartItemIdempotentResult> => {
      const composite = `${params.customerId}::${params.idempotencyKey}`;
      const existing = keys.get(composite);

      if (existing && existing.expiresAtMs > nowMs) {
        if (existing.requestHash !== params.requestHash) {
          return { status: 'conflict' };
        }
        if (existing.inProgress) {
          return { status: 'in_progress' };
        }
        const item = await baseCartRepo.findItemByIdForCustomer(existing.itemId, params.customerId);
        if (item) {
          return { status: 'replayed', item, replayed: true };
        }
      }

      const currentLine = await baseCartRepo.findItemByCustomerProductVariant(
        params.customerId,
        params.productId,
        params.variantId
      );
      const nextQty = (currentLine?.quantity ?? 0) + params.quantity;
      const item = currentLine
        ? (await baseCartRepo.updateItemQuantity(currentLine.id, params.customerId, nextQty))!
        : await baseCartRepo.insertItem(params.customerId, params.productId, params.variantId, nextQty);

      keys.set(composite, {
        requestHash: params.requestHash,
        itemId: item.id,
        expiresAtMs: nowMs + params.ttlSeconds * 1000,
        inProgress: false,
      });
      return { status: 'applied', item, replayed: false };
    },
  };
}

describe('Cart mutation idempotency (SC10 durable contract)', () => {
  it('validates Idempotency-Key format and produces deterministic fingerprints', () => {
    expect(normalizeCartIdempotencyKey(undefined)).toBeUndefined();
    expect(normalizeCartIdempotencyKey('   ')).toBeUndefined();
    expect(normalizeCartIdempotencyKey('cart-add-12345678')).toBe('cart-add-12345678');
    expect(() => normalizeCartIdempotencyKey('short')).toThrow();
    expect(() => normalizeCartIdempotencyKey('bad key with spaces')).toThrow();

    const h1 = computeCartAddFingerprint(
      'cust-1',
      { productId: 'prod-1', size: 'M', quantity: 1 },
      'prod-1',
      'var-1'
    );
    const h2 = computeCartAddFingerprint(
      'cust-1',
      { productId: 'prod-1', size: 'M', quantity: 1 },
      'prod-1',
      'var-1'
    );
    const h3 = computeCartAddFingerprint(
      'cust-1',
      { productId: 'prod-1', size: 'M', quantity: 2 },
      'prod-1',
      'var-1'
    );
    expect(h1).toBe(h2);
    expect(h1).not.toBe(h3);
  });

  it('prevents SC10 duplicate quantity across replay, concurrent retries, conflict, cross-customer isolation and expiry', async () => {
    const auth = createInMemoryAuthHarness();
    const p3 = createInMemoryPhase3Harness();
    p3.seedDefaultCatalog();

    const idemStore = createAtomicIdempotentStore(p3.deps.cartRepo);
    const env = parseEnv({ NODE_ENV: 'test', LOG_LEVEL: 'silent' });
    const app = await buildApp({
      env,
      logger: false,
      enableOpenApi: false,
      authDependencies: auth.deps,
      phase3Dependencies: {
        ...p3.deps,
        cartRepo: {
          ...p3.deps.cartRepo,
          addItemIdempotent: idemStore.addItemIdempotent,
        },
      },
    });

    try {
      const loginUser = async (fullName: string, email: string, mobile: string) => {
        const reg = await app.inject({
          method: 'POST',
          url: '/api/v1/auth/register',
          headers: { origin: 'http://localhost:5173' },
          payload: { fullName, email, mobile, password: 'Password@123', acceptedTerms: true },
        });
        expect(reg.statusCode).toBe(201);
        const setCookie = reg.headers['set-cookie'];
        const list = Array.isArray(setCookie) ? setCookie : [String(setCookie ?? '')];
        const custCookie = list.find((c) => c.startsWith('videya_cust_session='));
        if (custCookie) return custCookie.split(';')[0]!;
        const login = await app.inject({
          method: 'POST',
          url: '/api/v1/auth/login',
          headers: { origin: 'http://localhost:5173' },
          payload: { identifier: email, password: 'Password@123' },
        });
        expect(login.statusCode).toBe(200);
        const loginCookies = login.headers['set-cookie'];
        const lList = Array.isArray(loginCookies) ? loginCookies : [String(loginCookies ?? '')];
        return lList.find((c) => c.startsWith('videya_cust_session='))!.split(';')[0]!;
      };

      const cookieA = await loginUser('Customer A', 'a@videya.test', '+919900000011');
      const cookieB = await loginUser('Customer B', 'b@videya.test', '+919900000012');
      const payload = {
        productId: 'prod-vdy-01',
        variantId: 'var-coat-m-navy',
        size: 'M',
        quantity: 1,
      };
      const key = 'merge-op-prod-vdy-01-var-coat-m-navy';

      // SC10: Concurrent duplicate POSTs with same Idempotency-Key MUST commit qty === 1
      const [r1, r2] = await Promise.all([
        app.inject({
          method: 'POST',
          url: '/api/v1/cart/items',
          headers: { origin: 'http://localhost:5173', cookie: cookieA, 'idempotency-key': key },
          payload,
        }),
        app.inject({
          method: 'POST',
          url: '/api/v1/cart/items',
          headers: { origin: 'http://localhost:5173', cookie: cookieA, 'idempotency-key': key },
          payload,
        }),
      ]);

      expect([r1.statusCode, r2.statusCode].sort()).toEqual([200, 201]);
      expect(r1.json().data.itemCount).toBe(1);
      expect(r2.json().data.itemCount).toBe(1);

      // Replay after reload with same key -> 200 X-Idempotency-Replayed: true, qty STILL 1
      const replay = await app.inject({
        method: 'POST',
        url: '/api/v1/cart/items',
        headers: { origin: 'http://localhost:5173', cookie: cookieA, 'idempotency-key': key },
        payload,
      });
      expect(replay.statusCode).toBe(200);
      expect(replay.headers['x-idempotency-replayed']).toBe('true');
      expect(replay.json().data.itemCount).toBe(1);

      // Conflicting payload with same key -> 409 IDEMPOTENCY_KEY_REUSE_CONFLICT
      const conflict = await app.inject({
        method: 'POST',
        url: '/api/v1/cart/items',
        headers: { origin: 'http://localhost:5173', cookie: cookieA, 'idempotency-key': key },
        payload: { ...payload, quantity: 2 },
      });
      expect(conflict.statusCode).toBe(409);
      expect(conflict.json().error.code).toBe('IDEMPOTENCY_KEY_REUSE_CONFLICT');

      // Cross-customer isolation: Customer B using SAME key starts cleanly at qty 1
      const custBRes = await app.inject({
        method: 'POST',
        url: '/api/v1/cart/items',
        headers: { origin: 'http://localhost:5173', cookie: cookieB, 'idempotency-key': key },
        payload,
      });
      expect(custBRes.statusCode).toBe(201);
      expect(custBRes.json().data.itemCount).toBe(1);

      // Expired key allows fresh mutation after 24h TTL
      idemStore.advanceMs(25 * 60 * 60 * 1000);
      const afterExpiry = await app.inject({
        method: 'POST',
        url: '/api/v1/cart/items',
        headers: { origin: 'http://localhost:5173', cookie: cookieA, 'idempotency-key': key },
        payload,
      });
      expect(afterExpiry.statusCode).toBe(201);
      expect(afterExpiry.json().data.itemCount).toBe(2);
    } finally {
      await app.close();
    }
  });

  it('fails closed with 503 CART_IDEMPOTENCY_UNAVAILABLE when RPC is not yet deployed', async () => {
    const mockClient = {
      rpc: async () => ({
        data: null,
        error: { code: 'PGRST202', message: 'Could not find the function' },
      }),
    };
    const repo = new SupabaseCartRepository(mockClient as never);
    await expect(
      repo.addItemIdempotent({
        customerId: 'c1',
        productId: 'p1',
        variantId: 'v1',
        quantity: 1,
        maxQuantity: 10,
        idempotencyKey: 'cart-op-12345678',
        requestHash: 'abc',
        ttlSeconds: 86_400,
      })
    ).rejects.toMatchObject({
      statusCode: 503,
      code: 'CART_IDEMPOTENCY_UNAVAILABLE',
    });
  });
});
