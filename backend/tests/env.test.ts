import { describe, expect, it } from 'vitest';
import { parseEnv } from '../src/config/env.js';

describe('Environment validation (parseEnv)', () => {
  it('applies safe development defaults without requiring production credentials', () => {
    const env = parseEnv({});

    expect(env.nodeEnv).toBe('development');
    expect(env.host).toBe('0.0.0.0');
    expect(env.port).toBe(5000);
    expect(env.apiPrefix).toBe('/api/v1');
    expect(env.corsOrigins).toEqual(['http://localhost:5173', 'http://localhost:5174']);
    expect(env.bodyLimitBytes).toBe(1_048_576);
    expect(env.rateLimitMax).toBe(100);
    expect(env.rateLimitWindowMs).toBe(60_000);
    expect(env.providersConfigured).toEqual({
      supabase: false,
      cashfree: false,
      shiprocket: false,
      cloudinary: false,
    });
  });

  it('treats template placeholder values as unconfigured dependencies', () => {
    const env = parseEnv({
      SUPABASE_URL: 'https://your-project.supabase.co',
      SUPABASE_ANON_KEY: 'your-supabase-anon-key',
      SUPABASE_SERVICE_ROLE_KEY: 'your-supabase-service-role-key',
      CASHFREE_APP_ID: 'your-cashfree-app-id',
      CASHFREE_SECRET_KEY: 'your-cashfree-secret-key',
    });

    expect(env.providersConfigured.supabase).toBe(false);
    expect(env.providersConfigured.cashfree).toBe(false);
  });

  it('requires explicit CORS_ORIGINS in production', () => {
    expect(() =>
      parseEnv({
        NODE_ENV: 'production',
      })
    ).toThrow(/CORS_ORIGINS/);
  });

  it('rejects wildcard origins when credentials are enabled', () => {
    expect(() =>
      parseEnv({
        NODE_ENV: 'development',
        CORS_ORIGINS: '*',
      })
    ).toThrow(/Wildcard origins are prohibited/);

    expect(() =>
      parseEnv({
        NODE_ENV: 'production',
        CORS_ORIGINS: 'https://*.videya.in',
      })
    ).toThrow(/Wildcard origins are prohibited/);
  });

  it('normalizes trailing slashes in CORS_ORIGINS and defaults enableOpenApi by environment', () => {
    const devEnv = parseEnv({
      NODE_ENV: 'development',
      CORS_ORIGINS: 'http://localhost:5173/, http://localhost:5174/',
    });
    expect(devEnv.corsOrigins).toEqual(['http://localhost:5173', 'http://localhost:5174']);
    expect(devEnv.enableOpenApi).toBe(true);

    const prodEnv = parseEnv({
      NODE_ENV: 'production',
      CORS_ORIGINS: 'https://videya.in/',
    });
    expect(prodEnv.corsOrigins).toEqual(['https://videya.in']);
    expect(prodEnv.enableOpenApi).toBe(false);

    const prodWithOpenApi = parseEnv({
      NODE_ENV: 'production',
      CORS_ORIGINS: 'https://videya.in',
      ENABLE_OPENAPI: 'true',
    });
    expect(prodWithOpenApi.enableOpenApi).toBe(true);
  });

  it('rejects invalid CORS URLs and malformed API_PREFIX or PORT', () => {
    expect(() =>
      parseEnv({
        CORS_ORIGINS: 'not-a-valid-url',
      })
    ).toThrow(/invalid URL/i);

    expect(() =>
      parseEnv({
        API_PREFIX: 'api/v1/',
      })
    ).toThrow(/API_PREFIX/);

    expect(() =>
      parseEnv({
        PORT: '99999',
      })
    ).toThrow(/PORT/);
  });
});
