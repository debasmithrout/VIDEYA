import { afterEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { parseEnv } from '../src/config/env.js';

describe('Security foundation: CORS, Helmet headers, and Rate Limiting', () => {
  const appsToClose: Array<Awaited<ReturnType<typeof buildApp>>> = [];

  afterEach(async () => {
    while (appsToClose.length > 0) {
      const app = appsToClose.pop();
      if (app) {
        await app.close();
      }
    }
  });

  it('allows explicit Customer and Admin origins with credentials and Idempotency-Key header', async () => {
    const env = parseEnv({
      NODE_ENV: 'test',
      CORS_ORIGINS: 'http://localhost:5173,http://localhost:5174',
    });
    const app = await buildApp({ env, logger: false });
    appsToClose.push(app);

    for (const origin of ['http://localhost:5173', 'http://localhost:5174']) {
      const preflight = await app.inject({
        method: 'OPTIONS',
        url: '/api/v1/health',
        headers: {
          origin,
          'access-control-request-method': 'POST',
          'access-control-request-headers': 'Content-Type, Idempotency-Key',
        },
      });

      expect(preflight.statusCode).toBe(204);
      expect(preflight.headers['access-control-allow-origin']).toBe(origin);
      expect(preflight.headers['access-control-allow-credentials']).toBe('true');
      expect(preflight.headers['access-control-allow-headers']).toContain('Idempotency-Key');

      const getRes = await app.inject({
        method: 'GET',
        url: '/api/v1/health',
        headers: { origin },
      });

      expect(getRes.statusCode).toBe(200);
      expect(getRes.headers['access-control-allow-origin']).toBe(origin);
      expect(getRes.headers['access-control-allow-credentials']).toBe('true');
      expect(getRes.headers['access-control-expose-headers']).toContain('X-Request-Id');
      expect(getRes.headers['access-control-expose-headers']).toContain('Retry-After');
      expect(getRes.headers['x-content-type-options']).toBe('nosniff');
    }
  });

  it('does not issue CORS allow-origin headers for disallowed origins', async () => {
    const env = parseEnv({
      NODE_ENV: 'test',
      CORS_ORIGINS: 'http://localhost:5173,http://localhost:5174',
    });
    const app = await buildApp({ env, logger: false });
    appsToClose.push(app);

    const response = await app.inject({
      method: 'GET',
      url: '/api/v1/health',
      headers: {
        origin: 'https://untrusted.example.com',
      },
    });

    expect(response.headers['access-control-allow-origin']).toBeUndefined();
    expect(response.headers['access-control-allow-credentials']).toBeUndefined();
  });

  it('enforces rate limiting and returns standard 429 error envelope', async () => {
    const env = parseEnv({
      NODE_ENV: 'test',
      RATE_LIMIT_MAX: '3',
      RATE_LIMIT_WINDOW_MS: '60000',
    });
    const app = await buildApp({ env, logger: false });
    appsToClose.push(app);

    for (let i = 0; i < 3; i += 1) {
      const okRes = await app.inject({ method: 'GET', url: '/api/v1/health' });
      expect(okRes.statusCode).toBe(200);
    }

    const limitedRes = await app.inject({ method: 'GET', url: '/api/v1/health' });
    expect(limitedRes.statusCode).toBe(429);
    expect(limitedRes.headers['content-type']).toContain('application/json');
    expect(limitedRes.json()).toEqual({
      success: false,
      data: null,
      error: {
        code: 'RATE_LIMITED',
        message: expect.stringMatching(/Rate limit exceeded/i),
        details: null,
      },
    });
  });

  it('enforces strict CSP without unsafe-inline in production when OpenAPI is disabled', async () => {
    const env = parseEnv({
      NODE_ENV: 'production',
      CORS_ORIGINS: 'https://videya.in',
    });
    const app = await buildApp({ env, logger: false });
    appsToClose.push(app);

    const res = await app.inject({ method: 'GET', url: '/api/v1/health' });
    const csp = String(res.headers['content-security-policy'] ?? '');
    expect(csp).toContain("default-src 'none'");
    expect(csp).not.toContain('unsafe-inline');
  });

  it('applies rate limiting across unmatched 404 routes as well', async () => {
    const env = parseEnv({
      NODE_ENV: 'test',
      RATE_LIMIT_MAX: '2',
      RATE_LIMIT_WINDOW_MS: '60000',
    });
    const app = await buildApp({ env, logger: false, enableOpenApi: false });
    appsToClose.push(app);

    expect((await app.inject({ method: 'GET', url: '/api/v1/unknown' })).statusCode).toBe(404);
    expect((await app.inject({ method: 'GET', url: '/api/v1/unknown' })).statusCode).toBe(404);
    const blocked = await app.inject({ method: 'GET', url: '/api/v1/unknown' });
    expect(blocked.statusCode).toBe(429);
    expect(blocked.json().error.code).toBe('RATE_LIMITED');
  });
});
