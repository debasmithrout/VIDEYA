import { afterEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { parseEnv } from '../src/config/env.js';

describe('OpenAPI documentation availability', () => {
  const appsToClose: Array<Awaited<ReturnType<typeof buildApp>>> = [];

  afterEach(async () => {
    while (appsToClose.length > 0) {
      const app = appsToClose.pop();
      if (app) {
        await app.close();
      }
    }
  });

  it('exposes OpenAPI 3.0 spec at /api/v1/docs/json documenting implemented Phase 1 & Phase 2 routes', async () => {
    const env = parseEnv({ NODE_ENV: 'test' });
    const app = await buildApp({ env, logger: false });
    appsToClose.push(app);

    const specRes = await app.inject({
      method: 'GET',
      url: '/api/v1/docs/json',
    });

    expect(specRes.statusCode).toBe(200);
    const spec = specRes.json();
    expect(spec.openapi).toMatch(/^3\.0\./);
    expect(spec.info.title).toBe('VIDEYA Backend API');
    expect(Object.keys(spec.paths)).toContain('/api/v1/health');
    expect(Object.keys(spec.paths)).toContain('/api/v1/auth/login');
    expect(Object.keys(spec.paths)).toContain('/api/v1/auth/register');
    expect(Object.keys(spec.paths)).toContain('/api/v1/admin/auth/login');
    expect(Object.keys(spec.paths)).toContain('/api/v1/admin/staff/invite');
    expect(Object.keys(spec.paths)).toContain('/api/v1/customer/profile');
    expect(Object.keys(spec.paths)).toContain('/api/v1/products');
    expect(Object.keys(spec.paths)).toContain('/api/v1/categories');
    expect(Object.keys(spec.paths)).toContain('/api/v1/customer/addresses');
    expect(Object.keys(spec.paths)).toContain('/api/v1/cart');
    expect(Object.keys(spec.paths)).toContain('/api/v1/checkout/orders');
    expect(Object.keys(spec.paths)).toContain('/api/v1/checkout/quote');
    expect(Object.keys(spec.paths)).toContain('/api/v1/customer/orders');
    expect(Object.keys(spec.paths)).toContain('/api/v1/webhooks/cashfree');
    expect(Object.keys(spec.paths)).toContain('/api/v1/webhooks/shiprocket');
    expect(Object.keys(spec.paths)).toContain('/api/v1/admin/dashboard/summary');
    expect(Object.keys(spec.paths)).toContain('/api/v1/admin/products');
    expect(Object.keys(spec.paths)).toContain('/api/v1/admin/inventory');
    expect(Object.keys(spec.paths)).toContain('/api/v1/admin/orders');
    expect(Object.keys(spec.paths)).toContain('/api/v1/admin/shipping/manifest');
    expect(Object.keys(spec.paths)).toContain('/api/v1/admin/collections');
    expect(Object.keys(spec.paths)).toContain('/api/v1/admin/pre-orders');
    expect(Object.keys(spec.paths)).toContain('/api/v1/admin/finance/overview');
    expect(Object.keys(spec.paths)).toContain('/api/v1/admin/logs');
    expect(Object.keys(spec.paths)).toContain('/api/v1/customer/returns');
    expect(Object.keys(spec.paths)).toContain('/api/v1/admin/returns');
    expect(Object.keys(spec.paths)).toContain('/api/v1/webhooks/delivery-otp/verify');
    expect(Object.keys(spec.paths)).toContain('/api/v1/customer/reviews');
    expect(Object.keys(spec.paths)).toContain('/api/v1/admin/reviews');
  });

  it('serves Swagger UI at /api/v1/docs', async () => {
    const env = parseEnv({ NODE_ENV: 'test' });
    const app = await buildApp({ env, logger: false });
    appsToClose.push(app);

    const uiRes = await app.inject({
      method: 'GET',
      url: '/api/v1/docs',
    });

    expect([200, 302]).toContain(uiRes.statusCode);
  });

  it('disables OpenAPI and Swagger UI by default in production', async () => {
    const env = parseEnv({
      NODE_ENV: 'production',
      CORS_ORIGINS: 'https://videya.in',
    });
    const app = await buildApp({ env, logger: false });
    appsToClose.push(app);

    const specRes = await app.inject({ method: 'GET', url: '/api/v1/docs/json' });
    expect(specRes.statusCode).toBe(404);
  });
});
