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

  it('validates Shiprocket, Cloudinary, and Resend/MSG91 integration env overrides cleanly', () => {
    expect(() =>
      parseEnv({
        NODE_ENV: 'test',
        SHIPROCKET_PICKUP_POSTCODE: '012345',
      })
    ).toThrow(/SHIPROCKET_PICKUP_POSTCODE/);

    expect(() =>
      parseEnv({
        NODE_ENV: 'test',
        SHIPROCKET_BASE_URL: 'ftp://invalid.example.com',
      })
    ).toThrow(/SHIPROCKET_BASE_URL/);

    expect(() =>
      parseEnv({
        NODE_ENV: 'test',
        OPS_ALERT_EMAIL: 'not-an-email',
      })
    ).toThrow(/OPS_ALERT_EMAIL/);

    const valid = parseEnv({
      NODE_ENV: 'test',
      SHIPROCKET_EMAIL: 'logistics@videya.shop',
      SHIPROCKET_PASSWORD: 'sr-password',
      SHIPROCKET_BASE_URL: 'https://apiv2.shiprocket.in/v1/external',
      SHIPROCKET_PICKUP_POSTCODE: '400001',
      SHIPROCKET_PICKUP_LOCATION: 'Mumbai Atelier',
      SHIPROCKET_CHANNEL_ID: '123456',
      SHIPROCKET_TIMEOUT_MS: '9000',
      SHIPROCKET_TOKEN_TTL_MS: '600000',
      CLOUDINARY_CLOUD_NAME: 'videya-prod',
      CLOUDINARY_API_KEY: 'cld-key',
      CLOUDINARY_API_SECRET: 'cld-secret',
      CLOUDINARY_UPLOAD_BASE_URL: 'https://api.cloudinary.com/v1_1',
      CLOUDINARY_ADMIN_BASE_URL: 'https://api.cloudinary.com/v1_1',
      CLOUDINARY_TIMEOUT_MS: '7000',
      RESEND_API_KEY: 're_test_123',
      RESEND_FROM_EMAIL: 'VIDEYA <noreply@videya.shop>',
      RESEND_BASE_URL: 'https://api.resend.com',
      MSG91_AUTH_KEY: 'msg91-key',
      MSG91_SENDER_ID: 'VIDEYA',
      MSG91_BASE_URL: 'https://control.msg91.com/api/v5',
      MSG91_DELIVERY_CONFIRMED_TEMPLATE_ID: 'tpl_deliv_ok',
      MSG91_ORDER_CONFIRMED_TEMPLATE_ID: 'tpl_ord_ok',
      OPS_ALERT_EMAIL: 'ops@videya.shop',
      NOTIFICATION_TIMEOUT_MS: '6000',
    });

    expect(valid.shiprocket.pickupPostcode).toBe('400001');
    expect(valid.shiprocket.pickupLocation).toBe('Mumbai Atelier');
    expect(valid.shiprocket.channelId).toBe('123456');
    expect(valid.shiprocket.timeoutMs).toBe(9000);
    expect(valid.shiprocket.tokenTtlMs).toBe(600_000);
    expect(valid.cloudinary.timeoutMs).toBe(7000);
    expect(valid.notifications.msg91DeliveryConfirmedTemplateId).toBe('tpl_deliv_ok');
    expect(valid.notifications.msg91OrderConfirmedTemplateId).toBe('tpl_ord_ok');
    expect(valid.notifications.opsAlertEmail).toBe('ops@videya.shop');
    expect(valid.notifications.timeoutMs).toBe(6000);
  });
});
