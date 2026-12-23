import { randomBytes } from 'node:crypto';
import dotenv from 'dotenv';
import { z } from 'zod';

const PLACEHOLDER_RE = /^(your-|placeholder|example|changeme)/i;
const GSTIN_RE = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

const booleanFlagSchema = z
  .enum(['true', 'false'])
  .default('false')
  .transform((val) => val === 'true');

const optionalNonEmptyString = z
  .string()
  .trim()
  .optional()
  .transform((val) => (val && val.length > 0 ? val : undefined));

function parseCorsOrigins(raw: string): string[] {
  return raw
    .split(',')
    .map((origin) => origin.trim())
    .filter((origin) => origin.length > 0);
}

const rawEnvSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    HOST: z.string().trim().min(1).default('0.0.0.0'),
    PORT: z.coerce.number().int().min(0).max(65535).default(5000),
    LOG_LEVEL: z
      .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
      .default('info'),
    API_PREFIX: z
      .string()
      .trim()
      .default('/api/v1')
      .refine((val) => val.startsWith('/') && !val.endsWith('/'), {
        message: 'API_PREFIX must start with "/" and not end with "/"',
      }),
    CORS_ORIGINS: z.string().trim().optional(),
    BODY_LIMIT_BYTES: z.coerce.number().int().min(1024).max(10_485_760).default(1_048_576),
    RATE_LIMIT_MAX: z.coerce.number().int().min(1).max(100_000).default(100),
    RATE_LIMIT_WINDOW_MS: z.coerce.number().int().min(1000).max(3_600_000).default(60_000),
    TRUST_PROXY: booleanFlagSchema,
    ENABLE_OPENAPI: z.enum(['true', 'false']).optional(),
    LOCAL_COMMERCE_SIMULATION_ENABLED: booleanFlagSchema,

    // Deferred Phase 2+ variables (optional in Phase 1 foundation)
    SUPABASE_URL: optionalNonEmptyString,
    SUPABASE_ANON_KEY: optionalNonEmptyString,
    SUPABASE_SERVICE_ROLE_KEY: optionalNonEmptyString,
    AUTH_COOKIE_SECRET: optionalNonEmptyString,
    OTP_HASH_SECRET: optionalNonEmptyString,
    CUSTOMER_SESSION_TTL_SECONDS: z.coerce.number().int().min(300).max(2_592_000).default(604_800),
    ADMIN_SESSION_TTL_SECONDS: z.coerce.number().int().min(300).max(86_400).default(28_800),
    OTP_TTL_SECONDS: z.coerce.number().int().min(60).max(3600).default(900),
    AUTH_MAX_FAILED_ATTEMPTS: z.coerce.number().int().min(3).max(20).default(5),
    AUTH_LOCKOUT_SECONDS: z.coerce.number().int().min(60).max(86_400).default(900),
    AUTH_COOKIE_SECURE: z.enum(['true', 'false']).optional(),
    AUTH_COOKIE_SAME_SITE: z.enum(['lax', 'strict', 'none']).default('lax'),
    AUTH_COOKIE_DOMAIN: optionalNonEmptyString,
    CASHFREE_APP_ID: optionalNonEmptyString,
    CASHFREE_SECRET_KEY: optionalNonEmptyString,
    CASHFREE_ENV: z.enum(['TEST', 'PRODUCTION']).optional(),
    CASHFREE_API_VERSION: optionalNonEmptyString,
    CASHFREE_WEBHOOK_SECRET: optionalNonEmptyString,
    CASHFREE_RETURN_URL: optionalNonEmptyString,
    CASHFREE_TIMEOUT_MS: z.coerce.number().int().min(1000).max(30_000).default(8000),
    CASHFREE_WEBHOOK_TOLERANCE_SECONDS: z.coerce.number().int().min(30).max(3600).default(300),
    SELLER_STATE: optionalNonEmptyString,
    SELLER_GSTIN: optionalNonEmptyString,
    GST_TAX_INCLUSIVE: z.enum(['true', 'false']).optional(),
    SHIPROCKET_EMAIL: optionalNonEmptyString,
    SHIPROCKET_PASSWORD: optionalNonEmptyString,
    SHIPROCKET_WEBHOOK_TOKEN: optionalNonEmptyString,
    SHIPROCKET_WEBHOOK_SECRET: optionalNonEmptyString,
    SHIPROCKET_BASE_URL: optionalNonEmptyString,
    SHIPROCKET_PICKUP_POSTCODE: optionalNonEmptyString,
    SHIPROCKET_PICKUP_LOCATION: optionalNonEmptyString,
    SHIPROCKET_CHANNEL_ID: optionalNonEmptyString,
    SHIPROCKET_TIMEOUT_MS: z.coerce.number().int().min(1000).max(60_000).optional(),
    SHIPROCKET_TOKEN_TTL_MS: z.coerce.number().int().min(60_000).max(1_296_000_000).optional(),
    CLOUDINARY_CLOUD_NAME: optionalNonEmptyString,
    CLOUDINARY_API_KEY: optionalNonEmptyString,
    CLOUDINARY_API_SECRET: optionalNonEmptyString,
    CLOUDINARY_UPLOAD_BASE_URL: optionalNonEmptyString,
    CLOUDINARY_ADMIN_BASE_URL: optionalNonEmptyString,
    CLOUDINARY_TIMEOUT_MS: z.coerce.number().int().min(1000).max(60_000).optional(),
    RESEND_API_KEY: optionalNonEmptyString,
    RESEND_FROM_EMAIL: optionalNonEmptyString,
    RESEND_BASE_URL: optionalNonEmptyString,
    EMAIL_PROVIDER: z.enum(['resend', 'smtp', 'mailpit', 'mock', 'disabled']).optional(),
    LOCAL_MAILPIT_SMTP_ENABLED: booleanFlagSchema,
    LOCAL_MAILPIT_SMTP_HOST: optionalNonEmptyString,
    LOCAL_MAILPIT_SMTP_PORT: z.coerce.number().int().min(1).max(65535).default(54325),
    LOCAL_MAILPIT_FROM_EMAIL: optionalNonEmptyString,
    LOCAL_MAILPIT_FROM_NAME: optionalNonEmptyString,
    SMTP_HOST: optionalNonEmptyString,
    SMTP_PORT: z.coerce.number().int().min(1).max(65535).optional(),
    SMTP_SECURE: z.enum(['true', 'false']).optional(),
    SMTP_REQUIRE_TLS: z.enum(['true', 'false']).optional(),
    SMTP_USER: optionalNonEmptyString,
    SMTP_PASSWORD: optionalNonEmptyString,
    SMTP_FROM_EMAIL: optionalNonEmptyString,
    SMTP_FROM_NAME: optionalNonEmptyString,
    EMAIL_LIVE_SEND_ENABLED: booleanFlagSchema,
    EMAIL_ALLOWED_RECIPIENTS: optionalNonEmptyString,
    EMAIL_TIMEOUT_MS: z.coerce.number().int().min(1000).max(60_000).optional(),
    MSG91_AUTH_KEY: optionalNonEmptyString,
    MSG91_SENDER_ID: optionalNonEmptyString,
    MSG91_BASE_URL: optionalNonEmptyString,
    MSG91_RECOVERY_OTP_TEMPLATE_ID: optionalNonEmptyString,
    MSG91_CONTACT_VERIFY_TEMPLATE_ID: optionalNonEmptyString,
    MSG91_DELIVERY_OTP_TEMPLATE_ID: optionalNonEmptyString,
    MSG91_DELIVERY_CONFIRMED_TEMPLATE_ID: optionalNonEmptyString,
    MSG91_ORDER_CONFIRMED_TEMPLATE_ID: optionalNonEmptyString,
    OPS_ALERT_EMAIL: optionalNonEmptyString,
    SUPPORT_EMAIL: optionalNonEmptyString,
    CUSTOMER_APP_URL: optionalNonEmptyString,
    ADMIN_APP_URL: optionalNonEmptyString,
    NOTIFICATION_TIMEOUT_MS: z.coerce.number().int().min(1000).max(60_000).optional(),
    PYTHON_SERVICE_URL: optionalNonEmptyString,
  })
  .superRefine((data, ctx) => {
    if (data.NODE_ENV === 'production' && (!data.CORS_ORIGINS || data.CORS_ORIGINS.length === 0)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['CORS_ORIGINS'],
        message: 'CORS_ORIGINS must be explicitly configured in production',
      });
      return;
    }

    const rawOrigins =
      data.CORS_ORIGINS && data.CORS_ORIGINS.length > 0
        ? data.CORS_ORIGINS
        : 'http://localhost:5173,http://localhost:5174';

    const origins = parseCorsOrigins(rawOrigins);
    if (origins.length === 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['CORS_ORIGINS'],
        message: 'CORS_ORIGINS must contain at least one explicit origin',
      });
      return;
    }

    for (const origin of origins) {
      if (origin === '*' || origin.includes('*')) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['CORS_ORIGINS'],
          message: 'Wildcard origins are prohibited when credentials are enabled',
        });
        break;
      }

      try {
        const parsed = new URL(origin);
        if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['CORS_ORIGINS'],
            message: 'CORS_ORIGINS entries must use http:// or https://',
          });
          break;
        }
      } catch {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['CORS_ORIGINS'],
          message: 'CORS_ORIGINS contains an invalid URL entry',
        });
        break;
      }
    }
    if (isConfiguredValue(data.SUPABASE_URL)) {
      try {
        const parsedSupabase = new URL(data.SUPABASE_URL as string);
        if (parsedSupabase.protocol !== 'http:' && parsedSupabase.protocol !== 'https:') {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['SUPABASE_URL'],
            message: 'SUPABASE_URL must use http:// or https://',
          });
        }
      } catch {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['SUPABASE_URL'],
          message: 'SUPABASE_URL must be a valid URL',
        });
      }
    }

    if (isConfiguredValue(data.AUTH_COOKIE_SECRET) && (data.AUTH_COOKIE_SECRET as string).length < 32) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['AUTH_COOKIE_SECRET'],
        message: 'AUTH_COOKIE_SECRET must be at least 32 characters long',
      });
    }

    if (isConfiguredValue(data.OTP_HASH_SECRET) && (data.OTP_HASH_SECRET as string).length < 32) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['OTP_HASH_SECRET'],
        message: 'OTP_HASH_SECRET must be at least 32 characters long',
      });
    }

    if (isConfiguredValue(data.SELLER_GSTIN) && !GSTIN_RE.test((data.SELLER_GSTIN as string).toUpperCase())) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['SELLER_GSTIN'],
        message: 'SELLER_GSTIN must be a valid 15-character Indian GSTIN',
      });
    }

    if (isConfiguredValue(data.CASHFREE_RETURN_URL)) {
      try {
        const parsedReturn = new URL(data.CASHFREE_RETURN_URL as string);
        if (parsedReturn.protocol !== 'http:' && parsedReturn.protocol !== 'https:') {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['CASHFREE_RETURN_URL'],
            message: 'CASHFREE_RETURN_URL must use http:// or https://',
          });
        }
      } catch {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['CASHFREE_RETURN_URL'],
          message: 'CASHFREE_RETURN_URL must be a valid URL',
        });
      }
    }

    const effectiveCookieSecure =
      data.AUTH_COOKIE_SECURE !== undefined
        ? data.AUTH_COOKIE_SECURE === 'true'
        : data.NODE_ENV === 'production';

    if (data.AUTH_COOKIE_SAME_SITE === 'none' && !effectiveCookieSecure) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['AUTH_COOKIE_SAME_SITE'],
        message: 'AUTH_COOKIE_SAME_SITE=none requires AUTH_COOKIE_SECURE=true',
      });
    }

    for (const urlField of [
      'SHIPROCKET_BASE_URL',
      'RESEND_BASE_URL',
      'MSG91_BASE_URL',
      'CLOUDINARY_UPLOAD_BASE_URL',
      'CLOUDINARY_ADMIN_BASE_URL',
    ] as const) {
      const candidate = data[urlField];
      if (isConfiguredValue(candidate)) {
        try {
          const parsedUrl = new URL(candidate as string);
          if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              path: [urlField],
              message: `${urlField} must use http:// or https://`,
            });
          }
        } catch {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: [urlField],
            message: `${urlField} must be a valid URL`,
          });
        }
      }
    }

    if (
      isConfiguredValue(data.SHIPROCKET_PICKUP_POSTCODE) &&
      !/^[1-9][0-9]{5}$/.test(data.SHIPROCKET_PICKUP_POSTCODE as string)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['SHIPROCKET_PICKUP_POSTCODE'],
        message: 'SHIPROCKET_PICKUP_POSTCODE must be a valid 6-digit Indian PIN code',
      });
    }

    if (
      isConfiguredValue(data.OPS_ALERT_EMAIL) &&
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.OPS_ALERT_EMAIL as string)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['OPS_ALERT_EMAIL'],
        message: 'OPS_ALERT_EMAIL must be a valid email address',
      });
    }

    if (
      isConfiguredValue(data.SUPPORT_EMAIL) &&
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.SUPPORT_EMAIL as string)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['SUPPORT_EMAIL'],
        message: 'SUPPORT_EMAIL must be a valid email address',
      });
    }

    for (const appUrlField of ['CUSTOMER_APP_URL', 'ADMIN_APP_URL'] as const) {
      const candidate = data[appUrlField];
      if (isConfiguredValue(candidate)) {
        try {
          const parsedUrl = new URL(candidate as string);
          if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              path: [appUrlField],
              message: `${appUrlField} must use http:// or https://`,
            });
          }
        } catch {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: [appUrlField],
            message: `${appUrlField} must be a valid URL`,
          });
        }
      }
    }

    if (data.LOCAL_COMMERCE_SIMULATION_ENABLED) {
      if (data.NODE_ENV === 'production') {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['LOCAL_COMMERCE_SIMULATION_ENABLED'],
          message: 'LOCAL_COMMERCE_SIMULATION_ENABLED is strictly prohibited when NODE_ENV=production',
        });
      }
      if (isConfiguredValue(data.SUPABASE_URL) && !isLoopbackUrl(data.SUPABASE_URL)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['LOCAL_COMMERCE_SIMULATION_ENABLED'],
          message: 'LOCAL_COMMERCE_SIMULATION_ENABLED requires SUPABASE_URL to target a loopback host (127.0.0.1, localhost, or ::1)',
        });
      }
      if (isConfiguredValue(data.CASHFREE_APP_ID) || isConfiguredValue(data.CASHFREE_SECRET_KEY)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['LOCAL_COMMERCE_SIMULATION_ENABLED'],
          message: 'Conflicting configuration: LOCAL_COMMERCE_SIMULATION_ENABLED=true cannot be combined with Cashfree credentials (CASHFREE_APP_ID/CASHFREE_SECRET_KEY). Remove real credentials or disable simulation.',
        });
      }
      if (isConfiguredValue(data.SHIPROCKET_EMAIL) || isConfiguredValue(data.SHIPROCKET_PASSWORD)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['LOCAL_COMMERCE_SIMULATION_ENABLED'],
          message: 'Conflicting configuration: LOCAL_COMMERCE_SIMULATION_ENABLED=true cannot be combined with Shiprocket credentials (SHIPROCKET_EMAIL/SHIPROCKET_PASSWORD). Remove real credentials or disable simulation.',
        });
      }
    }

    if (data.LOCAL_MAILPIT_SMTP_ENABLED || data.EMAIL_PROVIDER === 'mailpit') {
      if (data.NODE_ENV === 'production') {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['LOCAL_MAILPIT_SMTP_ENABLED'],
          message: 'Local Mailpit SMTP is strictly prohibited when NODE_ENV=production',
        });
      }
      const mailpitHost = (data.LOCAL_MAILPIT_SMTP_HOST ?? '127.0.0.1').trim().toLowerCase();
      if (!isLoopbackHostname(mailpitHost)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['LOCAL_MAILPIT_SMTP_HOST'],
          message: 'LOCAL_MAILPIT_SMTP_HOST must be a loopback host (127.0.0.1, localhost, or ::1)',
        });
      }
    }
  });

export interface AppEnv {
  nodeEnv: 'development' | 'test' | 'production';
  host: string;
  port: number;
  logLevel: 'fatal' | 'error' | 'warn' | 'info' | 'debug' | 'trace' | 'silent';
  apiPrefix: string;
  corsOrigins: string[];
  bodyLimitBytes: number;
  rateLimitMax: number;
  rateLimitWindowMs: number;
  trustProxy: boolean;
  enableOpenApi: boolean;
  localCommerceSimulation: {
    enabled: boolean;
  };
  supabase: {
    url?: string;
    anonKey?: string;
    serviceRoleKey?: string;
    configured: boolean;
  };
  auth: {
    cookieSecret?: string;
    otpHashSecret?: string;
    secretsConfigured: boolean;
    customerSessionTtlSeconds: number;
    adminSessionTtlSeconds: number;
    otpTtlSeconds: number;
    maxFailedAttempts: number;
    lockoutSeconds: number;
    cookieSecure: boolean;
    cookieSameSite: 'lax' | 'strict' | 'none';
    cookieDomain?: string;
  };
  cashfree: {
    appId?: string;
    secretKey?: string;
    webhookSecret?: string;
    env: 'TEST' | 'PRODUCTION';
    apiVersion: string;
    returnUrl?: string;
    timeoutMs: number;
    webhookToleranceSeconds: number;
    configured: boolean;
  };
  gst: {
    sellerState?: string;
    sellerGstin?: string;
    taxInclusive?: boolean;
    configured: boolean;
  };
  shiprocket: {
    email?: string;
    password?: string;
    webhookToken?: string;
    webhookSecret?: string;
    baseUrl?: string;
    pickupPostcode?: string;
    pickupLocation?: string;
    channelId?: string;
    timeoutMs?: number;
    tokenTtlMs?: number;
    configured: boolean;
  };
  cloudinary: {
    cloudName?: string;
    apiKey?: string;
    apiSecret?: string;
    uploadBaseUrl?: string;
    adminBaseUrl?: string;
    timeoutMs?: number;
    configured: boolean;
  };
  notifications: {
    resendApiKey?: string;
    resendFromEmail?: string;
    resendBaseUrl?: string;
    emailProvider: 'resend' | 'smtp' | 'mailpit' | 'mock' | 'disabled';
    mailpit: {
      enabled: boolean;
      host: string;
      port: number;
      fromEmail: string;
      fromName: string;
    };
    smtp: {
      host?: string;
      port: number;
      secure: boolean;
      requireTls: boolean;
      user?: string;
      password?: string;
      fromEmail?: string;
      fromName: string;
      configured: boolean;
    };
    emailLiveSendEnabled: boolean;
    emailAllowedRecipients: string[];
    emailTimeoutMs: number;
    msg91AuthKey?: string;
    msg91SenderId?: string;
    msg91BaseUrl?: string;
    msg91RecoveryOtpTemplateId?: string;
    msg91ContactVerifyTemplateId?: string;
    msg91DeliveryOtpTemplateId?: string;
    msg91DeliveryConfirmedTemplateId?: string;
    msg91OrderConfirmedTemplateId?: string;
    opsAlertEmail?: string;
    supportEmail: string;
    customerAppUrl: string;
    adminAppUrl: string;
    timeoutMs?: number;
    configured: boolean;
  };
  providersConfigured: {
    supabase: boolean;
    cashfree: boolean;
    shiprocket: boolean;
    cloudinary: boolean;
  };
}

function isConfiguredValue(val: string | undefined): boolean {
  return Boolean(val && val.length > 0 && !PLACEHOLDER_RE.test(val) && !val.includes('your-project'));
}

export function isLoopbackHostname(hostname: string): boolean {
  const host = hostname.trim().toLowerCase();
  return host === 'localhost' || host === '127.0.0.1' || host === '::1' || host === '[::1]';
}

export function isLoopbackUrl(rawUrl: string | undefined): boolean {
  if (!rawUrl) return false;
  try {
    const parsed = new URL(rawUrl);
    return isLoopbackHostname(parsed.hostname);
  } catch {
    return false;
  }
}

export function isLocalCommerceSimulationActive(env: AppEnv): boolean {
  if (!env.localCommerceSimulation.enabled) return false;
  if (env.nodeEnv === 'production') return false;
  if (env.supabase.url && !isLoopbackUrl(env.supabase.url)) return false;
  return true;
}

export function isLocalMailpitActive(env: AppEnv): boolean {
  if (!env.notifications.mailpit.enabled) return false;
  if (env.nodeEnv === 'production') return false;
  return isLoopbackHostname(env.notifications.mailpit.host);
}

/**
 * Validates raw environment variables using Zod without logging or exposing secret values.
 */
export function parseEnv(rawEnv: Record<string, string | undefined>): AppEnv {
  const result = rawEnvSchema.safeParse(rawEnv);

  if (!result.success) {
    const formatted = result.error.issues
      .map((issue) => `${issue.path.join('.') || 'ENV'}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid backend environment configuration: ${formatted}`);
  }

  const v = result.data;
  const corsRaw =
    v.CORS_ORIGINS && v.CORS_ORIGINS.length > 0
      ? v.CORS_ORIGINS
      : 'http://localhost:5173,http://localhost:5174';

  const normalizedCorsOrigins = Array.from(
    new Set(parseCorsOrigins(corsRaw).map((origin) => new URL(origin).origin))
  );

  const enableOpenApi =
    v.ENABLE_OPENAPI !== undefined ? v.ENABLE_OPENAPI === 'true' : v.NODE_ENV !== 'production';

  const supabaseConfigured =
    isConfiguredValue(v.SUPABASE_URL) &&
    isConfiguredValue(v.SUPABASE_ANON_KEY) &&
    isConfiguredValue(v.SUPABASE_SERVICE_ROLE_KEY);

  const explicitCookieSecret = isConfiguredValue(v.AUTH_COOKIE_SECRET)
    ? v.AUTH_COOKIE_SECRET
    : undefined;
  const explicitOtpSecret = isConfiguredValue(v.OTP_HASH_SECRET) ? v.OTP_HASH_SECRET : undefined;

  const isNonProd = v.NODE_ENV !== 'production';
  const cookieSecret = explicitCookieSecret ?? (isNonProd ? randomBytes(32).toString('hex') : undefined);
  const otpHashSecret = explicitOtpSecret ?? (isNonProd ? randomBytes(32).toString('hex') : undefined);
  const secretsConfigured = Boolean(cookieSecret && otpHashSecret);

  const cookieSecure =
    v.AUTH_COOKIE_SECURE !== undefined ? v.AUTH_COOKIE_SECURE === 'true' : v.NODE_ENV === 'production';

  const cashfreeAppId = isConfiguredValue(v.CASHFREE_APP_ID) ? v.CASHFREE_APP_ID : undefined;
  const cashfreeSecretKey = isConfiguredValue(v.CASHFREE_SECRET_KEY)
    ? v.CASHFREE_SECRET_KEY
    : undefined;
  const cashfreeWebhookSecret = isConfiguredValue(v.CASHFREE_WEBHOOK_SECRET)
    ? v.CASHFREE_WEBHOOK_SECRET
    : cashfreeSecretKey;
  const cashfreeConfigured = Boolean(cashfreeAppId && cashfreeSecretKey);

  const sellerState = isConfiguredValue(v.SELLER_STATE) ? v.SELLER_STATE : undefined;
  const sellerGstin = isConfiguredValue(v.SELLER_GSTIN)
    ? (v.SELLER_GSTIN as string).toUpperCase()
    : undefined;
  const taxInclusive =
    v.GST_TAX_INCLUSIVE !== undefined ? v.GST_TAX_INCLUSIVE === 'true' : undefined;
  const gstConfigured = Boolean(sellerState && sellerGstin && taxInclusive !== undefined);

  const cloudinaryCloudName = isConfiguredValue(v.CLOUDINARY_CLOUD_NAME)
    ? v.CLOUDINARY_CLOUD_NAME
    : undefined;
  const cloudinaryApiKey = isConfiguredValue(v.CLOUDINARY_API_KEY)
    ? v.CLOUDINARY_API_KEY
    : undefined;
  const cloudinaryApiSecret = isConfiguredValue(v.CLOUDINARY_API_SECRET)
    ? v.CLOUDINARY_API_SECRET
    : undefined;
  const cloudinaryConfigured = Boolean(
    cloudinaryCloudName && cloudinaryApiKey && cloudinaryApiSecret
  );

  const shiprocketEmail = isConfiguredValue(v.SHIPROCKET_EMAIL) ? v.SHIPROCKET_EMAIL : undefined;
  const shiprocketPassword = isConfiguredValue(v.SHIPROCKET_PASSWORD)
    ? v.SHIPROCKET_PASSWORD
    : undefined;
  const shiprocketWebhookToken = isConfiguredValue(v.SHIPROCKET_WEBHOOK_TOKEN)
    ? v.SHIPROCKET_WEBHOOK_TOKEN
    : undefined;
  const shiprocketWebhookSecret = isConfiguredValue(v.SHIPROCKET_WEBHOOK_SECRET)
    ? v.SHIPROCKET_WEBHOOK_SECRET
    : undefined;
  const shiprocketConfigured = Boolean(shiprocketEmail && shiprocketPassword);

  const resendApiKey = isConfiguredValue(v.RESEND_API_KEY) ? v.RESEND_API_KEY : undefined;
  const resendFromEmail = isConfiguredValue(v.RESEND_FROM_EMAIL) ? v.RESEND_FROM_EMAIL : undefined;
  const smtpHost = isConfiguredValue(v.SMTP_HOST) ? v.SMTP_HOST : undefined;
  const smtpPort = v.SMTP_PORT ?? 587;
  const smtpSecure = v.SMTP_SECURE !== undefined ? v.SMTP_SECURE === 'true' : smtpPort === 465;
  const smtpRequireTls = v.SMTP_REQUIRE_TLS !== undefined ? v.SMTP_REQUIRE_TLS === 'true' : !smtpSecure;
  const smtpUser = isConfiguredValue(v.SMTP_USER) ? v.SMTP_USER : undefined;
  const smtpPassword = isConfiguredValue(v.SMTP_PASSWORD) ? v.SMTP_PASSWORD : undefined;
  const smtpFromEmail = isConfiguredValue(v.SMTP_FROM_EMAIL) ? v.SMTP_FROM_EMAIL : smtpUser;
  const smtpFromName = isConfiguredValue(v.SMTP_FROM_NAME) ? (v.SMTP_FROM_NAME as string) : 'VIDEYA';
  const smtpConfigured = Boolean(smtpHost && smtpUser && smtpPassword && smtpFromEmail);
  const emailAllowedRecipients = v.EMAIL_ALLOWED_RECIPIENTS
    ? Array.from(
        new Set(
          v.EMAIL_ALLOWED_RECIPIENTS.split(',')
            .map((entry) => entry.trim().toLowerCase())
            .filter((entry) => entry.length > 0)
        )
      )
    : [];
  const mailpitEnabled = v.LOCAL_MAILPIT_SMTP_ENABLED;
  const mailpitHost = isConfiguredValue(v.LOCAL_MAILPIT_SMTP_HOST)
    ? (v.LOCAL_MAILPIT_SMTP_HOST as string)
    : '127.0.0.1';
  const mailpitPort = v.LOCAL_MAILPIT_SMTP_PORT;
  const mailpitFromEmail = isConfiguredValue(v.LOCAL_MAILPIT_FROM_EMAIL)
    ? (v.LOCAL_MAILPIT_FROM_EMAIL as string)
    : 'noreply@videya.local';
  const mailpitFromName = isConfiguredValue(v.LOCAL_MAILPIT_FROM_NAME)
    ? (v.LOCAL_MAILPIT_FROM_NAME as string)
    : 'VIDEYA Local QA';
  const emailProvider: 'resend' | 'smtp' | 'mailpit' | 'mock' | 'disabled' =
    v.EMAIL_PROVIDER ??
    (mailpitEnabled && v.NODE_ENV !== 'production'
      ? 'mailpit'
      : resendApiKey && resendFromEmail
        ? 'resend'
        : smtpConfigured
          ? 'smtp'
          : 'disabled');
  const emailTimeoutMs = v.EMAIL_TIMEOUT_MS ?? v.NOTIFICATION_TIMEOUT_MS ?? 15_000;
  const msg91AuthKey = isConfiguredValue(v.MSG91_AUTH_KEY) ? v.MSG91_AUTH_KEY : undefined;
  const msg91SenderId = isConfiguredValue(v.MSG91_SENDER_ID) ? v.MSG91_SENDER_ID : undefined;
  const msg91RecoveryOtpTemplateId = isConfiguredValue(v.MSG91_RECOVERY_OTP_TEMPLATE_ID)
    ? v.MSG91_RECOVERY_OTP_TEMPLATE_ID
    : undefined;
  const msg91ContactVerifyTemplateId = isConfiguredValue(v.MSG91_CONTACT_VERIFY_TEMPLATE_ID)
    ? v.MSG91_CONTACT_VERIFY_TEMPLATE_ID
    : undefined;
  const msg91DeliveryOtpTemplateId = isConfiguredValue(v.MSG91_DELIVERY_OTP_TEMPLATE_ID)
    ? v.MSG91_DELIVERY_OTP_TEMPLATE_ID
    : undefined;
  const notificationsConfigured = Boolean(
    (emailProvider === 'mailpit' && mailpitEnabled && v.NODE_ENV !== 'production') ||
      (emailProvider === 'resend' && resendApiKey && resendFromEmail) ||
      (emailProvider === 'smtp' && smtpConfigured) ||
      emailProvider === 'mock' ||
      (msg91AuthKey && msg91SenderId)
  );
  const cookieDomain = isConfiguredValue(v.AUTH_COOKIE_DOMAIN) ? v.AUTH_COOKIE_DOMAIN : undefined;

  return {
    nodeEnv: v.NODE_ENV,
    host: v.HOST,
    port: v.PORT,
    logLevel: v.LOG_LEVEL,
    apiPrefix: v.API_PREFIX,
    corsOrigins: normalizedCorsOrigins,
    bodyLimitBytes: v.BODY_LIMIT_BYTES,
    rateLimitMax: v.RATE_LIMIT_MAX,
    rateLimitWindowMs: v.RATE_LIMIT_WINDOW_MS,
    trustProxy: v.TRUST_PROXY,
    enableOpenApi,
    localCommerceSimulation: {
      enabled: v.LOCAL_COMMERCE_SIMULATION_ENABLED,
    },
    supabase: {
      url: isConfiguredValue(v.SUPABASE_URL) ? v.SUPABASE_URL : undefined,
      anonKey: isConfiguredValue(v.SUPABASE_ANON_KEY) ? v.SUPABASE_ANON_KEY : undefined,
      serviceRoleKey: isConfiguredValue(v.SUPABASE_SERVICE_ROLE_KEY)
        ? v.SUPABASE_SERVICE_ROLE_KEY
        : undefined,
      configured: supabaseConfigured,
    },
    auth: {
      cookieSecret,
      otpHashSecret,
      secretsConfigured,
      customerSessionTtlSeconds: v.CUSTOMER_SESSION_TTL_SECONDS,
      adminSessionTtlSeconds: v.ADMIN_SESSION_TTL_SECONDS,
      otpTtlSeconds: v.OTP_TTL_SECONDS,
      maxFailedAttempts: v.AUTH_MAX_FAILED_ATTEMPTS,
      lockoutSeconds: v.AUTH_LOCKOUT_SECONDS,
      cookieSecure,
      cookieSameSite: v.AUTH_COOKIE_SAME_SITE,
      ...(cookieDomain ? { cookieDomain } : {}),
    },
    cashfree: {
      appId: cashfreeAppId,
      secretKey: cashfreeSecretKey,
      webhookSecret: cashfreeWebhookSecret,
      env: v.CASHFREE_ENV ?? 'TEST',
      apiVersion: v.CASHFREE_API_VERSION ?? '2025-01-01',
      returnUrl: isConfiguredValue(v.CASHFREE_RETURN_URL) ? v.CASHFREE_RETURN_URL : undefined,
      timeoutMs: v.CASHFREE_TIMEOUT_MS,
      webhookToleranceSeconds: v.CASHFREE_WEBHOOK_TOLERANCE_SECONDS,
      configured: cashfreeConfigured,
    },
    gst: {
      sellerState,
      sellerGstin,
      taxInclusive,
      configured: gstConfigured,
    },
    shiprocket: {
      email: shiprocketEmail,
      password: shiprocketPassword,
      webhookToken: shiprocketWebhookToken,
      webhookSecret: shiprocketWebhookSecret,
      baseUrl: isConfiguredValue(v.SHIPROCKET_BASE_URL) ? v.SHIPROCKET_BASE_URL : undefined,
      pickupPostcode: isConfiguredValue(v.SHIPROCKET_PICKUP_POSTCODE)
        ? v.SHIPROCKET_PICKUP_POSTCODE
        : undefined,
      pickupLocation: isConfiguredValue(v.SHIPROCKET_PICKUP_LOCATION)
        ? v.SHIPROCKET_PICKUP_LOCATION
        : undefined,
      channelId: isConfiguredValue(v.SHIPROCKET_CHANNEL_ID) ? v.SHIPROCKET_CHANNEL_ID : undefined,
      timeoutMs: v.SHIPROCKET_TIMEOUT_MS,
      tokenTtlMs: v.SHIPROCKET_TOKEN_TTL_MS,
      configured: shiprocketConfigured,
    },
    cloudinary: {
      cloudName: cloudinaryCloudName,
      apiKey: cloudinaryApiKey,
      apiSecret: cloudinaryApiSecret,
      uploadBaseUrl: isConfiguredValue(v.CLOUDINARY_UPLOAD_BASE_URL)
        ? v.CLOUDINARY_UPLOAD_BASE_URL
        : undefined,
      adminBaseUrl: isConfiguredValue(v.CLOUDINARY_ADMIN_BASE_URL)
        ? v.CLOUDINARY_ADMIN_BASE_URL
        : undefined,
      timeoutMs: v.CLOUDINARY_TIMEOUT_MS,
      configured: cloudinaryConfigured,
    },
    notifications: {
      resendApiKey,
      resendFromEmail,
      resendBaseUrl: isConfiguredValue(v.RESEND_BASE_URL) ? v.RESEND_BASE_URL : undefined,
      emailProvider,
      mailpit: {
        enabled: mailpitEnabled,
        host: mailpitHost,
        port: mailpitPort,
        fromEmail: mailpitFromEmail,
        fromName: mailpitFromName,
      },
      smtp: {
        host: smtpHost,
        port: smtpPort,
        secure: smtpSecure,
        requireTls: smtpRequireTls,
        user: smtpUser,
        password: smtpPassword,
        fromEmail: smtpFromEmail,
        fromName: smtpFromName,
        configured: smtpConfigured,
      },
      emailLiveSendEnabled: v.EMAIL_LIVE_SEND_ENABLED,
      emailAllowedRecipients,
      emailTimeoutMs,
      msg91AuthKey,
      msg91SenderId,
      msg91BaseUrl: isConfiguredValue(v.MSG91_BASE_URL) ? v.MSG91_BASE_URL : undefined,
      msg91RecoveryOtpTemplateId,
      msg91ContactVerifyTemplateId,
      msg91DeliveryOtpTemplateId,
      msg91DeliveryConfirmedTemplateId: isConfiguredValue(v.MSG91_DELIVERY_CONFIRMED_TEMPLATE_ID)
        ? v.MSG91_DELIVERY_CONFIRMED_TEMPLATE_ID
        : undefined,
      msg91OrderConfirmedTemplateId: isConfiguredValue(v.MSG91_ORDER_CONFIRMED_TEMPLATE_ID)
        ? v.MSG91_ORDER_CONFIRMED_TEMPLATE_ID
        : undefined,
      opsAlertEmail: isConfiguredValue(v.OPS_ALERT_EMAIL) ? v.OPS_ALERT_EMAIL : undefined,
      supportEmail: isConfiguredValue(v.SUPPORT_EMAIL)
        ? (v.SUPPORT_EMAIL as string)
        : 'videyastore@gmail.com',
      customerAppUrl: (isConfiguredValue(v.CUSTOMER_APP_URL)
        ? (v.CUSTOMER_APP_URL as string)
        : 'http://localhost:5173'
      ).replace(/\/+$/, ''),
      adminAppUrl: (isConfiguredValue(v.ADMIN_APP_URL)
        ? (v.ADMIN_APP_URL as string)
        : 'http://localhost:5174'
      ).replace(/\/+$/, ''),
      timeoutMs: v.NOTIFICATION_TIMEOUT_MS,
      configured: notificationsConfigured,
    },
    providersConfigured: {
      supabase: supabaseConfigured,
      cashfree: cashfreeConfigured,
      shiprocket: shiprocketConfigured,
      cloudinary: cloudinaryConfigured,
    },
  };
}

/**
 * Loads `.env` if present and validates `process.env` at startup.
 */
export function loadEnv(): AppEnv {
  dotenv.config({ quiet: true });
  return parseEnv(process.env);
}
