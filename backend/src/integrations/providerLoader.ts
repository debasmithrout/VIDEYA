import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import type { FastifyBaseLogger } from 'fastify';
import { isLocalMailpitActive, type AppEnv } from '../config/env.js';
import {
  createUnconfiguredMediaStorageProvider,
  type MediaStorageProviderPort,
} from '../modules/admin-catalog/ports.js';
import { createEnvCloudinarySignatureProvider } from '../modules/admin-catalog/supabaseRepository.js';
import {
  createUnconfiguredNotificationDispatcher,
  type CustomerRepositoryPort,
  type NotificationDispatcherPort,
  type TransactionalEmailPayload,
  type TransactionalEmailResult,
} from '../modules/auth/ports.js';
import { sendTransactionalEmailViaConfiguredProvider } from '../modules/notifications/emailTransportRouter.js';
import {
  buildAdminStaffInviteEmail,
  buildEmailVerificationOtpEmail,
  buildPasswordRecoveryEmail,
} from '../modules/notifications/templates.js';
import {
  createUnconfiguredShippingProvider,
  type ShippingProviderPort,
} from '../modules/shipping/ports.js';
import {
  AppError,
  BadGatewayError,
  type ErrorDetails,
  GatewayTimeoutError,
  ServiceUnavailableError,
  ValidationError,
} from '../utils/errors.js';

export type DynamicModuleImporter = (specifier: string) => Promise<unknown>;

export interface ProviderLoaderOptions {
  integrationsRootDir?: string;
  customers?: CustomerRepositoryPort;
  logger?: FastifyBaseLogger;
  importModule?: DynamicModuleImporter;
  exists?: (filePath: string) => boolean;
}

export interface ReviewMediaVerificationPort {
  getCloudName?: () => string | undefined;
  verifyReviewMediaAsset?: (input: {
    publicId: string;
    secureUrl?: string;
    existingReviewImagesCount?: number;
  }) => Promise<{
    publicId: string;
    secureUrl: string;
    mimeType: string;
    sizeBytes: number;
    width?: number;
    height?: number;
    verifiedAt: string;
  }>;
}

export type ExtendedMediaStorageProviderPort = MediaStorageProviderPort & ReviewMediaVerificationPort;

interface RawShiprocketAdapterModule {
  createShiprocketAdapterFromEnv?: (
    env: Record<string, string | undefined>,
    options?: { logger?: FastifyBaseLogger }
  ) => ShippingProviderPort;
}

interface RawNotificationsAdapterModule {
  createNotificationsAdapterFromEnv?: (
    env: Record<string, string | undefined>,
    options?: {
      logger?: FastifyBaseLogger;
      resolveCustomerContact?: (
        customerId: string
      ) => Promise<{ email?: string | null; mobile?: string | null; fullName?: string | null } | null>;
    }
  ) => NotificationDispatcherPort;
}

interface RawCloudinaryAdapterModule {
  createCloudinaryAdapterFromEnv?: (
    env: Record<string, string | undefined>,
    options?: { logger?: FastifyBaseLogger }
  ) => ExtendedMediaStorageProviderPort;
}

interface DuckTypedOperationalError {
  statusCode: number;
  code: string;
  message: string;
  details?: unknown;
  isOperational?: boolean;
}

const DEFAULT_IMPORTER: DynamicModuleImporter = async (specifier: string) => import(specifier);

function resolveDefaultIntegrationsRoot(): string {
  const currentFile = fileURLToPath(import.meta.url);
  // Works from both `backend/src/integrations/providerLoader.ts` and `backend/dist/integrations/providerLoader.js`
  return path.resolve(path.dirname(currentFile), '..', '..', '..', 'integrations');
}

function isDuckTypedOperationalError(err: unknown): err is DuckTypedOperationalError {
  if (typeof err !== 'object' || err === null) return false;
  const rec = err as Record<string, unknown>;
  return (
    typeof rec.statusCode === 'number' &&
    typeof rec.code === 'string' &&
    typeof rec.message === 'string' &&
    rec.isOperational === true
  );
}

function sanitizeDetails(details: unknown): ErrorDetails {
  if (details === undefined || details === null) return null;
  if (Array.isArray(details)) return details;
  if (typeof details === 'object') return details as Record<string, unknown>;
  return { value: String(details) };
}

/**
 * Translates operational errors thrown by Sadar's `integrations/*` packages into
 * native backend `AppError` subclasses so `errorHandler` and `OutboxRelayWorker`
 * preserve exact status codes and domain error codes (`NOTIFICATION_SERVICE_UNCONFIGURED`, etc.).
 */
export function translateIntegrationError(err: unknown): Error {
  if (err instanceof AppError) {
    return err;
  }
  if (!isDuckTypedOperationalError(err)) {
    return err instanceof Error ? err : new Error(String(err));
  }

  const details = sanitizeDetails(err.details);
  if (err.statusCode === 400) {
    return new ValidationError(err.message, details);
  }
  if (err.statusCode === 503) {
    return new ServiceUnavailableError(err.message, err.code, details);
  }
  if (err.statusCode === 504) {
    return new GatewayTimeoutError(err.message, err.code, details);
  }
  if (err.statusCode === 502) {
    return new BadGatewayError(err.message, err.code, details);
  }
  return new AppError({
    statusCode: err.statusCode,
    code: err.code,
    message: err.message,
    details,
  });
}

async function wrapIntegrationAsync<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    throw translateIntegrationError(err);
  }
}

/**
 * Reconstructs canonical env key-value map strictly from validated `AppEnv`
 * without leaking or re-reading raw unvalidated process environment variables.
 */
export function buildIntegrationEnvMap(env: AppEnv): Record<string, string | undefined> {
  return {
    SHIPROCKET_EMAIL: env.shiprocket.email,
    SHIPROCKET_PASSWORD: env.shiprocket.password,
    SHIPROCKET_WEBHOOK_TOKEN: env.shiprocket.webhookToken,
    SHIPROCKET_WEBHOOK_SECRET: env.shiprocket.webhookSecret,
    SHIPROCKET_BASE_URL: env.shiprocket.baseUrl,
    SHIPROCKET_PICKUP_POSTCODE: env.shiprocket.pickupPostcode,
    SHIPROCKET_PICKUP_LOCATION: env.shiprocket.pickupLocation,
    SHIPROCKET_CHANNEL_ID: env.shiprocket.channelId,
    SHIPROCKET_TIMEOUT_MS:
      env.shiprocket.timeoutMs !== undefined ? String(env.shiprocket.timeoutMs) : undefined,
    SHIPROCKET_TOKEN_TTL_MS:
      env.shiprocket.tokenTtlMs !== undefined ? String(env.shiprocket.tokenTtlMs) : undefined,

    RESEND_API_KEY: env.notifications.resendApiKey,
    RESEND_FROM_EMAIL: env.notifications.resendFromEmail,
    RESEND_BASE_URL: env.notifications.resendBaseUrl,
    MSG91_AUTH_KEY: env.notifications.msg91AuthKey,
    MSG91_SENDER_ID: env.notifications.msg91SenderId,
    MSG91_BASE_URL: env.notifications.msg91BaseUrl,
    MSG91_RECOVERY_OTP_TEMPLATE_ID: env.notifications.msg91RecoveryOtpTemplateId,
    MSG91_CONTACT_VERIFY_TEMPLATE_ID: env.notifications.msg91ContactVerifyTemplateId,
    MSG91_DELIVERY_OTP_TEMPLATE_ID: env.notifications.msg91DeliveryOtpTemplateId,
    MSG91_DELIVERY_CONFIRMED_TEMPLATE_ID: env.notifications.msg91DeliveryConfirmedTemplateId,
    MSG91_ORDER_CONFIRMED_TEMPLATE_ID: env.notifications.msg91OrderConfirmedTemplateId,
    OPS_ALERT_EMAIL: env.notifications.opsAlertEmail,
    NOTIFICATION_TIMEOUT_MS:
      env.notifications.timeoutMs !== undefined ? String(env.notifications.timeoutMs) : undefined,

    CLOUDINARY_CLOUD_NAME: env.cloudinary.cloudName,
    CLOUDINARY_API_KEY: env.cloudinary.apiKey,
    CLOUDINARY_API_SECRET: env.cloudinary.apiSecret,
    CLOUDINARY_UPLOAD_BASE_URL: env.cloudinary.uploadBaseUrl,
    CLOUDINARY_ADMIN_BASE_URL: env.cloudinary.adminBaseUrl,
    CLOUDINARY_TIMEOUT_MS:
      env.cloudinary.timeoutMs !== undefined ? String(env.cloudinary.timeoutMs) : undefined,
  };
}

async function tryImportIntegrationPackage<T>(
  pkgName: 'shiprocket' | 'notifications' | 'cloudinary',
  options: ProviderLoaderOptions
): Promise<T | null> {
  const rootDir = options.integrationsRootDir ?? resolveDefaultIntegrationsRoot();
  const checkExists = options.exists ?? existsSync;
  const importer = options.importModule ?? DEFAULT_IMPORTER;

  const candidates = [
    path.join(rootDir, pkgName, 'dist', 'index.js'),
    path.join(rootDir, pkgName, 'index.js'),
    path.join(rootDir, pkgName, 'index.ts'),
  ];

  const existingPath = candidates.find((candidate) => checkExists(candidate));
  if (!existingPath) {
    return null;
  }

  try {
    const specifier = pathToFileURL(existingPath).href;
    const mod = await importer(specifier);
    return (mod as T) ?? null;
  } catch (err) {
    options.logger?.warn(
      { pkgName, err },
      'External integrations module exists but failed dynamic import; using fail-closed fallback'
    );
    return null;
  }
}

function bridgeShippingAdapter(adapter: ShippingProviderPort): ShippingProviderPort {
  return {
    isConfigured: () => adapter.isConfigured(),
    calculateShippingQuote: (input) =>
      wrapIntegrationAsync(() => adapter.calculateShippingQuote(input)),
    checkCodServiceability: (destinationPinCode, payablePaise) =>
      wrapIntegrationAsync(() =>
        adapter.checkCodServiceability(destinationPinCode, payablePaise)
      ),
    ...(adapter.createShipment
      ? {
          createShipment: (input) => wrapIntegrationAsync(() => adapter.createShipment!(input)),
        }
      : {}),
    ...(adapter.createReversePickup
      ? {
          createReversePickup: (input) =>
            wrapIntegrationAsync(() => adapter.createReversePickup!(input)),
        }
      : {}),
    ...(adapter.verifyWebhookSignature
      ? {
          verifyWebhookSignature: (params) => adapter.verifyWebhookSignature!(params),
        }
      : {}),
  };
}

function bridgeNotificationAdapter(
  adapter: NotificationDispatcherPort,
  env: AppEnv,
  logger?: FastifyBaseLogger
): NotificationDispatcherPort {
  return {
    isConfigured: () => adapter.isConfigured(),
    sendCustomerRecoveryOtp: (params) =>
      wrapIntegrationAsync(() => adapter.sendCustomerRecoveryOtp(params)),
    sendCustomerContactVerification: (params) =>
      wrapIntegrationAsync(() => adapter.sendCustomerContactVerification(params)),
    sendAdminRecoveryNotice: (params) =>
      wrapIntegrationAsync(() => adapter.sendAdminRecoveryNotice(params)),
    sendAdminStaffInvite: (params) =>
      wrapIntegrationAsync(() => adapter.sendAdminStaffInvite(params)),
    ...(adapter.sendDeliveryOtp
      ? {
          sendDeliveryOtp: (params) => wrapIntegrationAsync(() => adapter.sendDeliveryOtp!(params)),
        }
      : {}),
    ...(adapter.sendDeliveryConfirmedNotice
      ? {
          sendDeliveryConfirmedNotice: (params) =>
            wrapIntegrationAsync(() => adapter.sendDeliveryConfirmedNotice!(params)),
        }
      : {}),
    ...(adapter.sendOrderConfirmedNotice
      ? {
          sendOrderConfirmedNotice: (params) =>
            wrapIntegrationAsync(() => adapter.sendOrderConfirmedNotice!(params)),
        }
      : {}),
    ...(adapter.sendOrderRefundRequiredNotice
      ? {
          sendOrderRefundRequiredNotice: (params) =>
            wrapIntegrationAsync(() => adapter.sendOrderRefundRequiredNotice!(params)),
        }
      : {}),
    sendTransactionalEmail: async (
      payload: TransactionalEmailPayload
    ): Promise<TransactionalEmailResult> => {
      const enrichedPayload: TransactionalEmailPayload = {
        ...payload,
        replyTo: payload.replyTo ?? env.notifications.supportEmail,
      };
      if (adapter.sendTransactionalEmail) {
        return wrapIntegrationAsync(() => adapter.sendTransactionalEmail!(enrichedPayload));
      }
      return sendTransactionalEmailViaConfiguredProvider(env, enrichedPayload, { logger });
    },
  };
}

function bridgeMediaAdapter(
  adapter: ExtendedMediaStorageProviderPort
): ExtendedMediaStorageProviderPort {
  return {
    isConfigured: () => adapter.isConfigured(),
    ...(adapter.getCloudName ? { getCloudName: () => adapter.getCloudName!() } : {}),
    createUploadSignature: (input) =>
      wrapIntegrationAsync(() => adapter.createUploadSignature(input)),
    ...(adapter.verifyReviewMediaAsset
      ? {
          verifyReviewMediaAsset: (input) =>
            wrapIntegrationAsync(() => adapter.verifyReviewMediaAsset!(input)),
        }
      : {}),
  };
}

export async function loadShiprocketShippingProvider(
  env: AppEnv,
  options: ProviderLoaderOptions = {}
): Promise<ShippingProviderPort> {
  const hasShiprocketEnv =
    env.shiprocket.configured ||
    Boolean(env.shiprocket.webhookToken || env.shiprocket.webhookSecret);

  if (!hasShiprocketEnv) {
    return createUnconfiguredShippingProvider();
  }

  const mod = await tryImportIntegrationPackage<RawShiprocketAdapterModule>('shiprocket', options);
  if (!mod || typeof mod.createShiprocketAdapterFromEnv !== 'function') {
    return createUnconfiguredShippingProvider();
  }

  const rawAdapter = mod.createShiprocketAdapterFromEnv(buildIntegrationEnvMap(env), {
    logger: options.logger,
  });
  return bridgeShippingAdapter(rawAdapter);
}

function createEmailRouterNotificationDispatcher(
  base: NotificationDispatcherPort,
  env: AppEnv,
  logger?: FastifyBaseLogger
): NotificationDispatcherPort {
  const dispatchEmail = async (payload: TransactionalEmailPayload) =>
    sendTransactionalEmailViaConfiguredProvider(
      env,
      { ...payload, replyTo: payload.replyTo ?? env.notifications.supportEmail },
      { logger }
    );

  return {
    ...base,
    isConfigured: () => true,
    sendCustomerContactVerification: async (params) => {
      const rendered = buildEmailVerificationOtpEmail({
        fullName: 'VIDEYA Customer',
        otpCode: params.otpCode,
        expiresInMinutes: params.expiresInMinutes,
        supportEmail: env.notifications.supportEmail,
      });
      await dispatchEmail({
        to: params.email,
        subject: rendered.subject,
        html: rendered.html,
        text: rendered.text,
      });
    },
    ...(isLocalMailpitActive(env)
      ? {
          sendDeliveryOtp: async (params: {
            orderId: string;
            orderNumber: string;
            customerName: string;
            mobile: string;
            otpCode: string;
            expiresInMinutes: number;
          }) => {
            const safeOrderNo = params.orderNumber.replace(/[^A-Za-z0-9_-]/g, '');
            const toAddress = `delivery-otp+${safeOrderNo}@videya.local`;
            await dispatchEmail({
              to: toAddress,
              subject: `[LOCAL DELIVERY OTP] Order #${params.orderNumber}`,
              text: `Local QA Delivery OTP for order #${params.orderNumber} (${params.customerName}, ${params.mobile}): ${params.otpCode}. Expires in ${params.expiresInMinutes} minutes. Never sent via external SMS.`,
              html: `<h2>VIDEYA Local Delivery OTP</h2><p><strong>Order:</strong> #${params.orderNumber}</p><p><strong>Recipient:</strong> ${params.customerName} (${params.mobile})</p><p><strong>OTP Code:</strong> <code style="font-size:18px;letter-spacing:4px;">${params.otpCode}</code></p><p>Expires in ${params.expiresInMinutes} minutes. Captured locally in Mailpit — no external SMS sent.</p>`,
              idempotencyKey: `local-delivery-otp:${params.orderId}:${Date.now()}`,
            });
          },
        }
      : {}),
    sendCustomerRecoveryOtp: async (params) => {
      if (params.channel !== 'email') {
        throw new ServiceUnavailableError(
          'SMS recovery OTP is disabled in local email testing mode.',
          'SMS_PROVIDER_UNCONFIGURED'
        );
      }
      const rendered = buildPasswordRecoveryEmail({
        portal: 'customer',
        codeOrToken: params.otpCode,
        expiresInMinutes: params.expiresInMinutes,
        supportEmail: env.notifications.supportEmail,
      });
      await dispatchEmail({
        to: params.email,
        subject: rendered.subject,
        html: rendered.html,
        text: rendered.text,
      });
    },
    sendAdminRecoveryNotice: async (params) => {
      const rendered = buildPasswordRecoveryEmail({
        portal: 'admin',
        codeOrToken: params.recoveryToken,
        expiresInMinutes: params.expiresInMinutes,
        supportEmail: env.notifications.supportEmail,
      });
      await dispatchEmail({
        to: params.email,
        subject: rendered.subject,
        html: rendered.html,
        text: rendered.text,
      });
    },
    sendAdminStaffInvite: async (params) => {
      const setupUrl = `${env.notifications.adminAppUrl}/accept-invite`;
      const rendered = buildAdminStaffInviteEmail({
        name: params.name,
        role: params.role,
        inviteToken: params.inviteToken,
        expiresInMinutes: params.expiresInMinutes,
        setupUrl,
        supportEmail: env.notifications.supportEmail,
      });
      await dispatchEmail({
        to: params.email,
        subject: rendered.subject,
        html: rendered.html,
        text: rendered.text,
        tags: [
          { name: 'event_type', value: 'admin_staff_invite' },
          { name: 'role', value: params.role },
        ],
      });
    },
    sendTransactionalEmail: dispatchEmail,
  };
}

export async function loadNotificationDispatcher(
  env: AppEnv,
  options: ProviderLoaderOptions = {}
): Promise<NotificationDispatcherPort> {
  if (!env.notifications.configured) {
    return createUnconfiguredNotificationDispatcher();
  }

  // Local Mailpit mode MUST stay strictly isolated from any external notification adapter.
  if (env.notifications.emailProvider === 'mailpit') {
    return createEmailRouterNotificationDispatcher(
      createUnconfiguredNotificationDispatcher(),
      env,
      options.logger
    );
  }

  const useEmailRouterOverride =
    (env.notifications.emailProvider === 'smtp' && env.notifications.smtp.configured) ||
    env.notifications.emailProvider === 'mock';

  const mod = await tryImportIntegrationPackage<RawNotificationsAdapterModule>(
    'notifications',
    options
  );
  if (!mod || typeof mod.createNotificationsAdapterFromEnv !== 'function') {
    if (useEmailRouterOverride) {
      return createEmailRouterNotificationDispatcher(
        createUnconfiguredNotificationDispatcher(),
        env,
        options.logger
      );
    }
    return createUnconfiguredNotificationDispatcher();
  }

  const customersRepo = options.customers;
  const resolveCustomerContact = customersRepo
    ? async (customerId: string) => {
        const customer = await customersRepo.findById(customerId);
        if (!customer) return null;
        return {
          email: customer.email,
          mobile: customer.mobile,
          fullName: customer.fullName,
        };
      }
    : undefined;

  const rawAdapter = mod.createNotificationsAdapterFromEnv(buildIntegrationEnvMap(env), {
    logger: options.logger,
    ...(resolveCustomerContact ? { resolveCustomerContact } : {}),
  });
  const bridged = bridgeNotificationAdapter(rawAdapter, env, options.logger);
  if (useEmailRouterOverride) {
    return createEmailRouterNotificationDispatcher(bridged, env, options.logger);
  }
  return bridged;
}

export async function loadMediaStorageProvider(
  env: AppEnv,
  options: ProviderLoaderOptions = {}
): Promise<ExtendedMediaStorageProviderPort> {
  if (!env.cloudinary.configured) {
    return createUnconfiguredMediaStorageProvider();
  }

  const mod = await tryImportIntegrationPackage<RawCloudinaryAdapterModule>('cloudinary', options);
  if (!mod || typeof mod.createCloudinaryAdapterFromEnv !== 'function') {
    return createEnvCloudinarySignatureProvider(env);
  }

  const rawAdapter = mod.createCloudinaryAdapterFromEnv(buildIntegrationEnvMap(env), {
    logger: options.logger,
  });
  return bridgeMediaAdapter(rawAdapter);
}

export interface LoadedExternalProviders {
  shippingProvider: ShippingProviderPort;
  notifications: NotificationDispatcherPort;
  mediaProvider: ExtendedMediaStorageProviderPort;
}

export async function loadExternalProviders(
  env: AppEnv,
  options: ProviderLoaderOptions = {}
): Promise<LoadedExternalProviders> {
  const [shippingProvider, notifications, mediaProvider] = await Promise.all([
    loadShiprocketShippingProvider(env, options),
    loadNotificationDispatcher(env, options),
    loadMediaStorageProvider(env, options),
  ]);

  return {
    shippingProvider,
    notifications,
    mediaProvider,
  };
}
