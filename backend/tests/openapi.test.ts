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

  it('exposes OpenAPI 3.0 spec at /api/v1/docs/json documenting only implemented Phase 1 routes', async () => {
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
    expect(Object.keys(spec.paths)).not.toContain('/api/v1/auth/login');
    expect(Object.keys(spec.paths)).not.toContain('/api/v1/checkout/orders');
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
