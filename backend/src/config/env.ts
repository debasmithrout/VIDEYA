import dotenv from 'dotenv';
import { z } from 'zod';

const PLACEHOLDER_RE = /^(your-|placeholder|example|changeme)/i;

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

    // Deferred Phase 2+ variables (optional in Phase 1 foundation)
    SUPABASE_URL: optionalNonEmptyString,
    SUPABASE_ANON_KEY: optionalNonEmptyString,
    SUPABASE_SERVICE_ROLE_KEY: optionalNonEmptyString,
    CASHFREE_APP_ID: optionalNonEmptyString,
    CASHFREE_SECRET_KEY: optionalNonEmptyString,
    CASHFREE_ENV: z.enum(['TEST', 'PRODUCTION']).optional(),
    SHIPROCKET_EMAIL: optionalNonEmptyString,
    SHIPROCKET_PASSWORD: optionalNonEmptyString,
    CLOUDINARY_CLOUD_NAME: optionalNonEmptyString,
    CLOUDINARY_API_KEY: optionalNonEmptyString,
    CLOUDINARY_API_SECRET: optionalNonEmptyString,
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
    providersConfigured: {
      supabase:
        isConfiguredValue(v.SUPABASE_URL) &&
        isConfiguredValue(v.SUPABASE_ANON_KEY) &&
        isConfiguredValue(v.SUPABASE_SERVICE_ROLE_KEY),
      cashfree: isConfiguredValue(v.CASHFREE_APP_ID) && isConfiguredValue(v.CASHFREE_SECRET_KEY),
      shiprocket:
        isConfiguredValue(v.SHIPROCKET_EMAIL) && isConfiguredValue(v.SHIPROCKET_PASSWORD),
      cloudinary:
        isConfiguredValue(v.CLOUDINARY_CLOUD_NAME) &&
        isConfiguredValue(v.CLOUDINARY_API_KEY) &&
        isConfiguredValue(v.CLOUDINARY_API_SECRET),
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
