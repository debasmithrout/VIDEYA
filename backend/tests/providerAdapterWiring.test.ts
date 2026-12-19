import type { FastifyInstance } from 'fastify';
import { afterEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { parseEnv } from '../src/config/env.js';
import {
  buildIntegrationEnvMap,
  loadExternalProviders,
  loadMediaStorageProvider,
  loadNotificationDispatcher,
  loadShiprocketShippingProvider,
  translateIntegrationError,
} from '../src/integrations/providerLoader.js';
import { CUSTOMER_SESSION_COOKIE } from '../src/modules/auth/cookies.js';
import { ServiceUnavailableError } from '../src/utils/errors.js';
import { createInMemoryAuthHarness } from './helpers/inMemoryAuthDeps.js';
import { createInMemoryPhase3Harness } from './helpers/inMemoryPhase3Deps.js';
import { createInMemoryPhase4Harness } from './helpers/inMemoryPhase4Deps.js';
import { createInMemoryPhase5Harness } from './helpers/inMemoryPhase5Deps.js';
import { createInMemoryPhase6Harness } from './helpers/inMemoryPhase6Deps.js';

describe('Runtime Provider Adapter Loader & Integrations Bridges', () => {
  const appsToClose: FastifyInstance[] = [];

  afterEach(async () => {
    while (appsToClose.length > 0) {
      await appsToClose.pop()!.close();
    }
  });

  it('falls back cleanly to unconfigured ports and env-signed Cloudinary when integrations/ is absent on backend branch', async () => {
    const env = parseEnv({
      NODE_ENV: 'test',
      SHIPROCKET_EMAIL: 'ops@videya.shop',
      SHIPROCKET_PASSWORD: 'sr-password',
      RESEND_API_KEY: 're_live_123',
      RESEND_FROM_EMAIL: 'VIDEYA <noreply@videya.shop>',
      CLOUDINARY_CLOUD_NAME: 'videya-cloud',
      CLOUDINARY_API_KEY: 'cld-key',
      CLOUDINARY_API_SECRET: 'cld-secret',
    });

    const loaded = await loadExternalProviders(env, {
      exists: () => false,
    });

    expect(loaded.shippingProvider.isConfigured()).toBe(false);
    expect(loaded.notifications.isConfigured()).toBe(false);
    expect(loaded.mediaProvider.isConfigured()).toBe(true);
    expect(loaded.mediaProvider.getCloudName?.()).toBe('videya-cloud');

    const sig = await loaded.mediaProvider.createUploadSignature({
      folder: 'reviews',
      publicIdPrefix: 'rev-1',
      resourceType: 'image',
    });
    expect(sig.folder).toBe('videya/reviews');

    await expect(
      loaded.shippingProvider.calculateShippingQuote({
        destinationPinCode: '400001',
        destinationState: 'Maharashtra',
        subtotalPaise: 500_000,
        totalWeightGrams: 500,
        itemCount: 1,
      })
    ).rejects.toMatchObject({ statusCode: 503, code: 'SHIPPING_CONFIGURATION_UNAVAILABLE' });

    await expect(
      loaded.notifications.sendAdminRecoveryNotice({
        adminId: 'adm-1',
        email: 'admin@videya.shop',
        recoveryToken: 'tok-123',
        expiresInMinutes: 15,
      })
    ).rejects.toMatchObject({ statusCode: 503, code: 'NOTIFICATIONS_NOT_CONFIGURED' });
  });

  it('bridges Shiprocket, Resend+MSG91 (with CustomerRepository contact resolver), and Cloudinary adapters & translates errors cleanly', async () => {
    const auth = createInMemoryAuthHarness();
    const seededCustomer = await auth.deps.customers.createCustomer({
      id: 'cust-bridge-1',
      authUserId: 'auth-bridge-1',
      fullName: 'Rohan Mehta',
      email: 'rohan.bridge@example.com',
      mobile: '+919877777777',
    });

    const env = parseEnv({
      NODE_ENV: 'test',
      SHIPROCKET_EMAIL: 'logistics@videya.shop',
      SHIPROCKET_QUOTES_ENABLED: 'true',
      SHIPROCKET_SHIPMENTS_ENABLED: 'true',
      COD_ENABLED: 'true',
      SHIPROCKET_PASSWORD: 'sr-password',
      SHIPROCKET_WEBHOOK_TOKEN: 'sr-hook-tok',
      SHIPROCKET_WEBHOOK_SECRET: 'sr-hook-sec',
      SHIPROCKET_BASE_URL: 'https://sr.mock.local/v1/external',
      SHIPROCKET_PICKUP_POSTCODE: '400001',
      SHIPROCKET_PICKUP_LOCATION: 'Worli Atelier',
      SHIPROCKET_CHANNEL_ID: '9988',
      SHIPROCKET_TIMEOUT_MS: '6500',
      SHIPROCKET_TOKEN_TTL_MS: '600000',
      RESEND_API_KEY: 're_live_bridge',
      RESEND_FROM_EMAIL: 'VIDEYA <noreply@videya.shop>',
      RESEND_BASE_URL: 'https://resend.mock.local',
      MSG91_AUTH_KEY: 'msg91-bridge',
      MSG91_SENDER_ID: 'VIDEYA',
      MSG91_BASE_URL: 'https://msg91.mock.local/api/v5',
      MSG91_RECOVERY_OTP_TEMPLATE_ID: 'tpl-rec',
      MSG91_CONTACT_VERIFY_TEMPLATE_ID: 'tpl-cnt',
      MSG91_DELIVERY_OTP_TEMPLATE_ID: 'tpl-otp',
      MSG91_DELIVERY_CONFIRMED_TEMPLATE_ID: 'tpl-deliv',
      MSG91_ORDER_CONFIRMED_TEMPLATE_ID: 'tpl-order',
      OPS_ALERT_EMAIL: 'ops-bridge@videya.shop',
      NOTIFICATION_TIMEOUT_MS: '5500',
      CLOUDINARY_CLOUD_NAME: 'videya-bridge',
      CLOUDINARY_API_KEY: 'cld-bridge-key',
      CLOUDINARY_API_SECRET: 'cld-bridge-secret',
      CLOUDINARY_UPLOAD_BASE_URL: 'https://upload.cld.mock.local/v1_1',
      CLOUDINARY_ADMIN_BASE_URL: 'https://admin.cld.mock.local/v1_1',
      CLOUDINARY_TIMEOUT_MS: '4500',
    });

    const capturedEnvSnapshots: Record<string, Record<string, string | undefined>> = {};
    let resolvedContactFromBridge: unknown = null;

    const shiprocket = await loadShiprocketShippingProvider(env, {
      integrationsRootDir: 'C:\\virtual\\integrations',
      exists: (p) => p.endsWith('shiprocket\\index.ts') || p.endsWith('shiprocket/index.ts'),
      importModule: async () => ({
        createShiprocketAdapterFromEnv: (envMap: Record<string, string | undefined>) => {
          capturedEnvSnapshots.shiprocket = envMap;
          return {
            isConfigured: () => true,
            calculateShippingQuote: async () => ({
              serviceable: true,
              deliveryFeePaise: 15_000,
              packagingFeePaise: 0,
              otherChargesPaise: 0,
              deliveryMethodLabel: 'BlueDart Standard',
              estimatedDispatchText: 'Estimated delivery in 2 days',
              courierName: 'BlueDart',
            }),
            checkCodServiceability: async () => {
              throw {
                statusCode: 504,
                code: 'SHIPPING_PROVIDER_TIMEOUT',
                message: 'Shiprocket timed out.',
                isOperational: true,
              };
            },
            verifyWebhookSignature: ({ tokenHeader }: { tokenHeader?: string }) =>
              tokenHeader === 'sr-hook-tok',
          };
        },
      }),
    });

    expect(shiprocket.isConfigured()).toBe(true);
    expect(shiprocket.verifyWebhookSignature?.({ tokenHeader: 'sr-hook-tok', rawBody: '{}' })).toBe(true);
    expect(capturedEnvSnapshots.shiprocket?.SHIPROCKET_PICKUP_POSTCODE).toBe('400001');
    expect(capturedEnvSnapshots.shiprocket?.SHIPROCKET_TIMEOUT_MS).toBe('6500');
    await expect(shiprocket.checkCodServiceability('400001', 100_000)).rejects.toMatchObject({
      statusCode: 504,
      code: 'SHIPPING_PROVIDER_TIMEOUT',
    });

    const notifications = await loadNotificationDispatcher(env, {
      integrationsRootDir: 'C:\\virtual\\integrations',
      customers: auth.deps.customers,
      exists: (p) => p.endsWith('notifications\\index.ts') || p.endsWith('notifications/index.ts'),
      importModule: async () => ({
        createNotificationsAdapterFromEnv: (
          envMap: Record<string, string | undefined>,
          opts?: {
            resolveCustomerContact?: (
              customerId: string
            ) => Promise<{ email?: string | null; mobile?: string | null; fullName?: string | null } | null>;
          }
        ) => {
          capturedEnvSnapshots.notifications = envMap;
          return {
            isConfigured: () => true,
            sendCustomerRecoveryOtp: async () => undefined,
            sendCustomerContactVerification: async () => undefined,
            sendAdminRecoveryNotice: async () => undefined,
            sendAdminStaffInvite: async () => undefined,
            sendOrderConfirmedNotice: async (params: { customerId: string }) => {
              resolvedContactFromBridge = opts?.resolveCustomerContact
                ? await opts.resolveCustomerContact(params.customerId)
                : null;
              return { providerRef: 'resend_ok_1' };
            },
            sendOrderRefundRequiredNotice: async () => {
              throw {
                statusCode: 503,
                code: 'NOTIFICATION_SERVICE_UNCONFIGURED',
                message: 'Resend not ready',
                isOperational: true,
              };
            },
          };
        },
      }),
    });

    expect(notifications.isConfigured()).toBe(true);
    expect(capturedEnvSnapshots.notifications?.OPS_ALERT_EMAIL).toBe('ops-bridge@videya.shop');
    expect(capturedEnvSnapshots.notifications?.MSG91_ORDER_CONFIRMED_TEMPLATE_ID).toBe('tpl-order');
    const orderNoticeRes = await notifications.sendOrderConfirmedNotice!({
      orderId: 'ord-1',
      orderNumber: 'VDY-100',
      customerId: seededCustomer.id,
      invoiceNumber: 'INV-100',
      amountPaise: 500_000,
    });
    expect(orderNoticeRes).toEqual({ providerRef: 'resend_ok_1' });
    expect(resolvedContactFromBridge).toEqual({
      email: 'rohan.bridge@example.com',
      mobile: '+919877777777',
      fullName: 'Rohan Mehta',
    });

    // Translated configuration error MUST be a native ServiceUnavailableError so OutboxRelayWorker defers cleanly
    await expect(
      notifications.sendOrderRefundRequiredNotice!({
        orderId: 'ord-1',
        orderNumber: 'VDY-100',
        customerId: seededCustomer.id,
        gatewayOrderRef: 'gw-1',
        cfPaymentId: null,
        reason: 'refund',
      })
    ).rejects.toBeInstanceOf(ServiceUnavailableError);

    const media = await loadMediaStorageProvider(env, {
      integrationsRootDir: 'C:\\virtual\\integrations',
      exists: (p) => p.endsWith('cloudinary\\index.ts') || p.endsWith('cloudinary/index.ts'),
      importModule: async () => ({
        createCloudinaryAdapterFromEnv: (envMap: Record<string, string | undefined>) => {
          capturedEnvSnapshots.cloudinary = envMap;
          return {
            isConfigured: () => true,
            getCloudName: () => 'videya-bridge',
            createUploadSignature: async () => ({
              provider: 'cloudinary' as const,
              cloudName: 'videya-bridge',
              apiKey: 'cld-bridge-key',
              timestamp: 1765000000,
              folder: 'videya/reviews',
              publicId: 'rev-bridge-1',
              resourceType: 'image' as const,
              signature: 'sig',
              uploadUrl: 'https://upload.cld.mock.local/v1_1/videya-bridge/image/upload',
            }),
            verifyReviewMediaAsset: async (input: { publicId: string; secureUrl?: string }) => ({
              publicId: input.publicId,
              secureUrl:
                input.secureUrl ??
                `https://res.cloudinary.com/videya-bridge/image/upload/v1/${input.publicId}.webp`,
              mimeType: 'image/webp',
              sizeBytes: 320_000,
              verifiedAt: new Date().toISOString(),
            }),
          };
        },
      }),
    });

    expect(media.getCloudName?.()).toBe('videya-bridge');
    expect(capturedEnvSnapshots.cloudinary?.CLOUDINARY_ADMIN_BASE_URL).toBe(
      'https://admin.cld.mock.local/v1_1'
    );
    const verifiedAsset = await media.verifyReviewMediaAsset?.({
      publicId: 'videya/reviews/coat-1',
    });
    expect(verifiedAsset?.sizeBytes).toBe(320_000);
    expect(verifiedAsset?.mimeType).toBe('image/webp');

    const mapped = translateIntegrationError({
      statusCode: 502,
      code: 'MEDIA_PROVIDER_ERROR',
      message: 'Cloudinary rejected request',
      isOperational: true,
    });
    expect(mapped).toMatchObject({ statusCode: 502, code: 'MEDIA_PROVIDER_ERROR' });
    expect(buildIntegrationEnvMap(env).SHIPROCKET_CHANNEL_ID).toBe('9988');
  });

  it('invokes Cloudinary verifyReviewMediaAsset inside POST /customer/reviews/media/confirm when adapter provides it', async () => {
    const env = parseEnv({
      NODE_ENV: 'test',
      CORS_ORIGINS: 'http://localhost:5173,http://localhost:5174',
    });
    const auth = createInMemoryAuthHarness();
    const phase3 = createInMemoryPhase3Harness();
    phase3.seedDefaultCatalog();
    const phase4 = createInMemoryPhase4Harness(env, phase3);
    const phase5 = createInMemoryPhase5Harness({ phase3, phase4 });
    const phase6 = createInMemoryPhase6Harness({ auth, phase4, phase5 });

    let verifierCalls = 0;
    const enhancedMediaProvider = {
      ...phase5.deps.mediaProvider,
      verifyReviewMediaAsset: async (input: { publicId: string; secureUrl?: string }) => {
        verifierCalls += 1;
        return {
          publicId: input.publicId,
          secureUrl: input.secureUrl!,
          mimeType: 'image/png',
          sizeBytes: 412_000,
          verifiedAt: new Date().toISOString(),
        };
      },
    };

    const app = await buildApp({
      env,
      logger: false,
      enableOpenApi: false,
      authDependencies: auth.deps,
      phase3Dependencies: phase3.deps,
      phase4Dependencies: phase4.deps,
      phase5Dependencies: {
        ...phase5.deps,
        mediaProvider: enhancedMediaProvider,
      },
      phase6Dependencies: phase6.deps,
    });
    appsToClose.push(app);

    await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register',
      headers: { origin: 'http://localhost:5173' },
      payload: {
        fullName: 'Tara Nair',
        email: 'tara@example.com',
        mobile: '+919866666666',
        password: 'Password@2026',
        acceptedTerms: true,
      },
    });
    const loginRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      headers: { origin: 'http://localhost:5173' },
      payload: { identifier: 'tara@example.com', password: 'Password@2026' },
    });
    const setCookie = String(loginRes.headers['set-cookie']);
    const custCookie = setCookie.split(';')[0]!.split('=')[1]!;
    const customerId = loginRes.json().data.user.id as string;

    const prod = Array.from(phase3.productsById.values())[0]!;
    const variant = prod.variants[0]!;
    phase4.ordersById.set('ord-cld-verify', {
      id: 'ord-cld-verify',
      orderNumber: 'VDY-CLD-1',
      gatewayOrderRef: 'gw-cld-1',
      customerId,
      orderStatus: 'delivered',
      paymentStatus: 'paid',
      paymentMethod: 'cashfree_online',
      estimatedDeliveryText: 'Delivered',
      trackingNumber: 'AWB-CLD-1',
      courierName: 'BlueDart',
      deliveryOtpStatus: 'delivery_completed',
      deliveryOtpVerifiedAt: new Date().toISOString(),
      invoiceNumber: 'INV-CLD-1',
      invoiceIssuedAt: new Date().toISOString(),
      invoiceAvailable: true,
      expiresAt: new Date().toISOString(),
      shippingAddress: {
        id: 'addr-c',
        fullName: 'Tara Nair',
        mobileNumber: '9866666666',
        houseFlatNumber: '9',
        streetArea: 'Indiranagar',
        city: 'Bengaluru',
        state: 'Karnataka',
        pinCode: '560038',
        country: 'India',
        addressType: 'Home',
        isDefault: true,
      },
      billing: {
        currency: 'INR',
        productSubtotalPaise: 500_000,
        productDiscountPaise: 0,
        couponCode: null,
        couponDiscountPaise: 0,
        deliveryFeePaise: 0,
        packagingFeePaise: 0,
        otherFeePaise: 0,
        taxableAmountPaise: 446_429,
        cgstPaise: 0,
        sgstPaise: 0,
        igstPaise: 53_571,
        roundingAdjustmentInr: 0,
        taxInclusive: true,
        taxMode: 'inter_state',
        sellerState: 'Maharashtra',
        sellerGstin: '27AAACV1234F1Z5',
        supplyState: 'Karnataka',
        finalPayablePaise: 500_000,
        finalPayableInr: 5000,
      },
      items: [
        {
          id: 'oi-cld-1',
          orderId: 'ord-cld-verify',
          productId: prod.id,
          variantId: variant.id,
          slug: prod.slug,
          title: prod.title,
          subtitle: prod.subtitle,
          sku: variant.sku,
          hsnCode: '620111',
          size: variant.size,
          colorName: variant.colorName,
          quantity: 1,
          unitPriceInr: 5000,
          discountInr: 0,
          lineTotalInr: 5000,
          gstRatePercent: 12,
          taxableAmountPaise: 446_429,
          cgstPaise: 0,
          sgstPaise: 0,
          igstPaise: 53_571,
          totalTaxPaise: 53_571,
          publicId: prod.images[0]!.public_id,
          eligibleForReview: true,
        },
      ],
      timeline: [],
      reservationStatus: 'committed',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });

    const revRes = await app.inject({
      method: 'POST',
      url: '/api/v1/customer/reviews',
      headers: { origin: 'http://localhost:5173' },
      cookies: { [CUSTOMER_SESSION_COOKIE]: custCookie },
      payload: {
        productId: prod.id,
        orderId: 'ord-cld-verify',
        orderItemId: 'oi-cld-1',
        rating: 5,
        comment: 'Fit and heavyweight wool drape match the studio photos completely.',
      },
    });
    expect(revRes.statusCode).toBe(201);
    const reviewId = revRes.json().data.review.id as string;

    const confirmRes = await app.inject({
      method: 'POST',
      url: '/api/v1/customer/reviews/media/confirm',
      headers: { origin: 'http://localhost:5173' },
      cookies: { [CUSTOMER_SESSION_COOKIE]: custCookie },
      payload: {
        reviewId,
        publicId: 'videya/reviews/coat-verified-1',
        secureUrl:
          'https://res.cloudinary.com/videya-test-cloud/image/upload/v1/videya/reviews/coat-verified-1.png',
        mimeType: 'image/jpeg',
        sizeBytes: 999_999,
      },
    });
    expect(confirmRes.statusCode).toBe(201);
    expect(verifierCalls).toBe(1);
    // Stores server-verified metadata rather than untrusted client MIME/bytes
    expect(confirmRes.json().data.media.mimeType).toBe('image/png');
    expect(confirmRes.json().data.media.sizeBytes).toBe(412_000);
  });
});
