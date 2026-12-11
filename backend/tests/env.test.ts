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

  it('rejects short auth secrets when explicitly configured and enables secure cookies in production', () => {
    expect(() =>
      parseEnv({
        NODE_ENV: 'production',
        CORS_ORIGINS: 'https://www.videya.shop',
        AUTH_COOKIE_SECRET: 'too-short',
      })
    ).toThrow(/AUTH_COOKIE_SECRET/);

    const prodConfigured = parseEnv({
      NODE_ENV: 'production',
      CORS_ORIGINS: 'https://www.videya.shop,https://admin.videya.shop',
      AUTH_COOKIE_SECRET: 'a-very-strong-cookie-secret-at-least-32-chars',
      OTP_HASH_SECRET: 'a-very-strong-otp-hash-secret-at-least-32-chars',
    });
    expect(prodConfigured.auth.secretsConfigured).toBe(true);
    expect(prodConfigured.auth.cookieSecure).toBe(true);
    expect(prodConfigured.auth.customerSessionTtlSeconds).toBe(604_800);
    expect(prodConfigured.auth.adminSessionTtlSeconds).toBe(28_800);
  });

  it('validates SELLER_GSTIN, GST_TAX_INCLUSIVE, and Cashfree settings cleanly', () => {
    expect(() =>
      parseEnv({
        NODE_ENV: 'test',
        SELLER_GSTIN: 'INVALID-GSTIN',
      })
    ).toThrow(/SELLER_GSTIN/);

    const configured = parseEnv({
      NODE_ENV: 'test',
      SELLER_STATE: 'Maharashtra',
      SELLER_GSTIN: '27aaacv1234f1z5',
      GST_TAX_INCLUSIVE: 'true',
      CASHFREE_APP_ID: 'cf_app_live_1',
      CASHFREE_SECRET_KEY: 'cf_secret_live_1',
      CASHFREE_ENV: 'PRODUCTION',
    });

    expect(configured.gst.configured).toBe(true);
    expect(configured.gst.sellerGstin).toBe('27AAACV1234F1Z5');
    expect(configured.gst.taxInclusive).toBe(true);
    expect(configured.cashfree.configured).toBe(true);
    expect(configured.cashfree.webhookSecret).toBe('cf_secret_live_1');
    expect(configured.cashfree.env).toBe('PRODUCTION');
  });
});
