import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { afterEach, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { buildApp } from '../src/app.js';
import { parseEnv } from '../src/config/env.js';
import { AppError } from '../src/utils/errors.js';

describe('Application initialization, health, validation, and error handling', () => {
  const appsToClose: Array<Awaited<ReturnType<typeof buildApp>>> = [];

  afterEach(async () => {
    while (appsToClose.length > 0) {
      const app = appsToClose.pop();
      if (app) {
        await app.close();
      }
    }
  });

  it('initializes Fastify app cleanly without starting a listening socket', async () => {
    const env = parseEnv({ NODE_ENV: 'test' });
    const app = await buildApp({ env, logger: false });
    appsToClose.push(app);

    expect(app.server.listening).toBe(false);
  });

  it('returns 200 standard envelope on GET /api/v1/health with unconfigured dependencies', async () => {
    const env = parseEnv({ NODE_ENV: 'test' });
    const app = await buildApp({ env, logger: false });
    appsToClose.push(app);

    const response = await app.inject({
      method: 'GET',
      url: '/api/v1/health',
    });

    expect(response.statusCode).toBe(200);
    expect(response.headers['content-type']).toContain('application/json');
    expect(response.headers['x-request-id']).toBeTruthy();

    const body = response.json();
    expect(body.success).toBe(true);
    expect(body.error).toBeNull();
    expect(body.data.status).toBe('ok');
    expect(body.data.service).toBe('@videya/backend');
    expect(body.data.environment).toBe('test');
    expect(body.data.dependencies).toEqual({
      database: 'not_configured',
      auth: 'not_configured',
    });
  });

  it('returns standard 404 JSON envelope for unknown routes', async () => {
    const env = parseEnv({ NODE_ENV: 'test' });
    const app = await buildApp({ env, logger: false });
    appsToClose.push(app);

    const response = await app.inject({
      method: 'GET',
      url: '/api/v1/does-not-exist',
    });

    expect(response.statusCode).toBe(404);
    expect(response.headers['content-type']).toContain('application/json');
    expect(response.json()).toEqual({
      success: false,
      data: null,
      error: {
        code: 'NOT_FOUND',
        message: 'Route GET /api/v1/does-not-exist was not found.',
        details: null,
      },
    });
  });

  it('returns standard 400 VALIDATION_ERROR envelope on Zod schema failure', async () => {
    const env = parseEnv({ NODE_ENV: 'test' });
    const app = await buildApp({ env, logger: false, enableOpenApi: false });
    appsToClose.push(app);

    const typed = app.withTypeProvider<ZodTypeProvider>();
    typed.post(
      '/api/v1/_test/validate',
      {
        schema: {
          body: z.object({
            quantity: z.number().int().min(1),
          }),
        },
      },
      async () => ({ success: true, data: { ok: true }, error: null })
    );

    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/_test/validate',
      payload: { quantity: 0 },
    });

    expect(response.statusCode).toBe(400);
    const body = response.json();
    expect(body.success).toBe(false);
    expect(body.data).toBeNull();
    expect(body.error.code).toBe('VALIDATION_ERROR');
    expect(body.error.details.issues.length).toBeGreaterThan(0);
  });

  it('sanitizes unexpected errors in production so stack traces and internals never leak', async () => {
    const env = parseEnv({
      NODE_ENV: 'production',
      CORS_ORIGINS: 'https://videya.in,https://admin.videya.in',
    });
    const app = await buildApp({ env, logger: false, enableOpenApi: false });
    appsToClose.push(app);

    app.get('/api/v1/_test/crash', async () => {
      throw new Error('postgres://secret_user:secret_pass@db.internal:5432/videya');
    });

    app.get('/api/v1/_test/operational-500', async () => {
      throw new AppError({
        statusCode: 500,
        code: 'UPSTREAM_FAILURE',
        message: 'Internal token abc-123 failed',
        details: { raw: 'sensitive' },
      });
    });

    const crashRes = await app.inject({
      method: 'GET',
      url: '/api/v1/_test/crash',
    });

    expect(crashRes.statusCode).toBe(500);
    expect(crashRes.json()).toEqual({
      success: false,
      data: null,
      error: {
        code: 'INTERNAL_SERVER_ERROR',
        message: 'An unexpected server error occurred.',
        details: null,
      },
    });

    const opRes = await app.inject({
      method: 'GET',
      url: '/api/v1/_test/operational-500',
    });

    expect(opRes.statusCode).toBe(500);
    expect(opRes.json()).toEqual({
      success: false,
      data: null,
      error: {
        code: 'UPSTREAM_FAILURE',
        message: 'An unexpected server error occurred.',
        details: null,
      },
    });
  });

  it('returns 400 BAD_REQUEST envelope on malformed JSON and 413 PAYLOAD_TOO_LARGE on oversized body', async () => {
    const env = parseEnv({
      NODE_ENV: 'test',
      BODY_LIMIT_BYTES: '1024',
    });
    const app = await buildApp({ env, logger: false, enableOpenApi: false });
    appsToClose.push(app);

    app.post('/api/v1/_test/echo', async () => ({ success: true, data: { ok: true }, error: null }));

    const badJsonRes = await app.inject({
      method: 'POST',
      url: '/api/v1/_test/echo',
      headers: { 'content-type': 'application/json' },
      payload: '{invalid-json',
    });

    expect(badJsonRes.statusCode).toBe(400);
    expect(badJsonRes.json().success).toBe(false);
    expect(badJsonRes.json().data).toBeNull();
    expect(badJsonRes.json().error.code).toBe('BAD_REQUEST');

    const bigBodyRes = await app.inject({
      method: 'POST',
      url: '/api/v1/_test/echo',
      headers: { 'content-type': 'application/json' },
      payload: JSON.stringify({ data: 'x'.repeat(2000) }),
    });

    expect(bigBodyRes.statusCode).toBe(413);
    expect(bigBodyRes.json()).toEqual({
      success: false,
      data: null,
      error: {
        code: 'PAYLOAD_TOO_LARGE',
        message: 'Request payload exceeds maximum allowed size.',
        details: null,
      },
    });
  });

  it('propagates safe x-request-id headers and replaces unsafe values', async () => {
    const env = parseEnv({ NODE_ENV: 'test' });
    const app = await buildApp({ env, logger: false, enableOpenApi: false });
    appsToClose.push(app);

    const safeRes = await app.inject({
      method: 'GET',
      url: '/api/v1/health',
      headers: { 'x-request-id': 'req-checkout-001' },
    });
    expect(safeRes.headers['x-request-id']).toBe('req-checkout-001');

    const unsafeRes = await app.inject({
      method: 'GET',
      url: '/api/v1/health',
      headers: { 'x-request-id': 'bad id with spaces/slashes' },
    });
    expect(unsafeRes.headers['x-request-id']).toBeTruthy();
    expect(unsafeRes.headers['x-request-id']).not.toBe('bad id with spaces/slashes');
  });
});
