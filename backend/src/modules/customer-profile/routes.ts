import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { isLocalMailpitActive, type AppEnv } from '../../config/env.js';
import type { AuthGuards } from '../../middleware/auth.js';
import {
  ConflictError,
  ForbiddenError,
  RateLimitError,
  ServiceUnavailableError,
} from '../../utils/errors.js';
import { hashWithSecret } from '../auth/crypto.js';
import { createOtpChallenge, verifyAndConsumeOtpChallenge } from '../auth/sessionService.js';
import {
  buildSuccessEnvelope,
  createSuccessEnvelopeSchema,
  ErrorEnvelopeSchema,
} from '../../utils/response.js';
import type { AuthModuleDependencies } from '../auth/ports.js';
import type { CustomerAddressRepositoryPort } from '../customer-addresses/ports.js';
import type { OrderRepositoryPort } from '../orders/ports.js';
import type { TransactionalEmailService } from '../notifications/transactionalEmailService.js';
import { CustomerProfileService } from './service.js';
import { UpdateCustomerProfileBodySchema } from './validators.js';

export const CustomerProfileDtoSchema = z.object({
  id: z.string(),
  fullName: z.string(),
  email: z.string(),
  mobile: z.string(),
  avatarUrl: z.string().nullable().optional(),
  emailVerified: z.boolean(),
  mobileVerified: z.boolean(),
  joinedAt: z.string(),
});

export const CustomerOverviewDtoSchema = z.object({
  profile: CustomerProfileDtoSchema,
  ordersSummary: z.object({
    totalOrders: z.number().int().nonnegative(),
    activeOrders: z.number().int().nonnegative(),
    deliveredOrders: z.number().int().nonnegative(),
    cancelledOrReturnedOrders: z.number().int().nonnegative(),
  }),
  recentOrders: z.array(
    z.object({
      id: z.string(),
      orderNumber: z.string(),
      orderStatus: z.string(),
      paymentStatus: z.string(),
      paymentMethod: z.string(),
      finalPayableInr: z.number().int().nonnegative(),
      itemsCount: z.number().int().nonnegative(),
      createdAt: z.string(),
    })
  ),
  savedAddressesCount: z.number().int().nonnegative(),
  defaultAddress: z
    .object({
      id: z.string(),
      fullName: z.string(),
      city: z.string(),
      state: z.string(),
      pinCode: z.string(),
      addressType: z.string(),
      isDefault: z.boolean(),
    })
    .nullable(),
});

export interface CustomerProfileRoutesOptions {
  env: AppEnv;
  deps: AuthModuleDependencies;
  guards: AuthGuards;
  orderRepo?: OrderRepositoryPort;
  addressRepo?: CustomerAddressRepositoryPort;
  transactionalEmail?: TransactionalEmailService;
}

/**
 * Registers authenticated customer profile endpoints under `/api/v1/customer/profile`.
 */
export async function customerProfileRoutes(
  app: FastifyInstance,
  options: CustomerProfileRoutesOptions
): Promise<void> {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();
  const service = new CustomerProfileService(
    options.env,
    options.deps,
    options.orderRepo,
    options.addressRepo,
    options.transactionalEmail
  );

  typedApp.get(
    '/customer/overview',
    {
      preHandler: [options.guards.requireCustomerAuth],
      schema: {
        tags: ['Customer Profile'],
        summary: 'Retrieve customer account overview with order and address summaries',
        response: {
          200: createSuccessEnvelopeSchema(CustomerOverviewDtoSchema),
          401: ErrorEnvelopeSchema,
          423: ErrorEnvelopeSchema,
          503: ErrorEnvelopeSchema,
        },
      },
    },
    async (request, reply) => {
      const data = await service.getOverview(request.customerAuth!.customer);
      return reply.code(200).send(buildSuccessEnvelope(data));
    }
  );

  typedApp.get(
    '/customer/profile',
    {
      preHandler: [options.guards.requireCustomerAuth],
      schema: {
        tags: ['Customer Profile'],
        summary: 'Retrieve the authenticated customer profile',
        response: {
          200: createSuccessEnvelopeSchema(CustomerProfileDtoSchema),
          401: ErrorEnvelopeSchema,
          423: ErrorEnvelopeSchema,
          503: ErrorEnvelopeSchema,
        },
      },
    },
    async (request, reply) => {
      const data = await service.getProfile(request.customerAuth!.customer);
      return reply.code(200).send(buildSuccessEnvelope(data));
    }
  );

  typedApp.patch(
    '/customer/profile',
    {
      preHandler: [options.guards.requireCustomerAuth],
      schema: {
        tags: ['Customer Profile'],
        summary: 'Update permitted fields of the authenticated customer profile',
        body: UpdateCustomerProfileBodySchema,
        response: {
          200: createSuccessEnvelopeSchema(CustomerProfileDtoSchema),
          400: ErrorEnvelopeSchema,
          401: ErrorEnvelopeSchema,
          403: ErrorEnvelopeSchema,
          409: ErrorEnvelopeSchema,
          423: ErrorEnvelopeSchema,
          503: ErrorEnvelopeSchema,
        },
      },
    },
    async (request, reply) => {
      const data = await service.updateProfile(request.customerAuth!.customer, request.body);
      return reply.code(200).send(buildSuccessEnvelope(data));
    }
  );

  // QA-AUTH-002 / QA-119: Legitimate customer mobile OTP send/verify endpoints.
  // Local dev delivers strictly via Mailpit when isLocalMailpitActive(env) is true.
  // Never exposes OTPs in API responses, never uses a universal test OTP, fails closed in prod.
  typedApp.post(
    '/customer/profile/mobile/send-otp',
    {
      preHandler: [options.guards.requireCustomerAuth],
      schema: {
        tags: ['Customer Profile'],
        summary: 'Issue a mobile verification OTP challenge for the customer current mobile number',
        response: {
          200: createSuccessEnvelopeSchema(
            z.object({
              sent: z.boolean(),
              channel: z.enum(['local_mailpit', 'sms']),
              expiresInSeconds: z.number().int().positive(),
              maskedMobile: z.string(),
            })
          ),
          401: ErrorEnvelopeSchema,
          409: ErrorEnvelopeSchema,
          429: ErrorEnvelopeSchema,
          503: ErrorEnvelopeSchema,
        },
      },
    },
    async (request, reply) => {
      const customer = request.customerAuth!.customer;
      if (customer.mobileVerified) {
        throw new ConflictError('Mobile number is already verified.', 'MOBILE_ALREADY_VERIFIED');
      }

      if (!isLocalMailpitActive(options.env)) {
        throw new ServiceUnavailableError(
          'SMS provider for mobile verification is not configured yet.',
          'SMS_PROVIDER_UNCONFIGURED'
        );
      }

      const otpHashSecret = options.env.auth.otpHashSecret;
      if (!otpHashSecret) {
        throw new ServiceUnavailableError(
          'OTP signing secret is not configured.',
          'AUTH_SERVICE_UNCONFIGURED'
        );
      }
      const identifierHash = hashWithSecret(`contact_verify:${customer.mobile}`, otpHashSecret);
      const existing = await options.deps.otpChallenges.findLatestActiveChallenge(
        'contact_verify',
        identifierHash
      );
      if (existing) {
        const elapsedMs = Date.now() - Date.parse(existing.createdAt);
        if (elapsedMs < 60_000) {
          const retryAfterSeconds = Math.max(1, Math.ceil((60_000 - elapsedMs) / 1000));
          throw new RateLimitError(
            `Please wait ${retryAfterSeconds}s before requesting another mobile verification code.`,
            { retryAfterSeconds }
          );
        }
      }

      const challenge = await createOtpChallenge(options.env, options.deps, {
        purpose: 'contact_verify',
        normalizedIdentifier: customer.mobile,
        principalId: customer.id,
        tokenFormat: 'otp',
      });

      const last4 = customer.mobile.replace(/\D/g, '').slice(-4) || '0000';
      if (options.deps.notifications.sendTransactionalEmail) {
        await options.deps.notifications.sendTransactionalEmail({
          to: `mobile-otp+${last4}@videya.local`,
          subject: `[LOCAL MOBILE OTP] Verification Code for ••••${last4}`,
          text: `Your VIDEYA local QA mobile verification code for ${customer.mobile} is ${challenge.rawCode}. Expires in ${Math.round(options.env.auth.otpTtlSeconds / 60)} minutes. No external SMS was sent.`,
          html: `<h2>VIDEYA Local Mobile Verification</h2><p><strong>Mobile:</strong> ${customer.mobile}</p><p><strong>OTP Code:</strong> <code style="font-size:18px;letter-spacing:4px;">${challenge.rawCode}</code></p><p>Expires in ${Math.round(options.env.auth.otpTtlSeconds / 60)} minutes. Captured locally in Mailpit — no external SMS sent.</p>`,
          idempotencyKey: `local-mobile-otp:${customer.id}:${Date.now()}`,
        });
      } else {
        throw new ServiceUnavailableError(
          'Local Mailpit notification transport is unavailable.',
          'MAILPIT_UNAVAILABLE'
        );
      }

      return reply.code(200).send(
        buildSuccessEnvelope({
          sent: true,
          channel: 'local_mailpit',
          expiresInSeconds: options.env.auth.otpTtlSeconds,
          maskedMobile: `••••••${last4}`,
        })
      );
    }
  );

  typedApp.post(
    '/customer/profile/mobile/verify-otp',
    {
      preHandler: [options.guards.requireCustomerAuth],
      schema: {
        tags: ['Customer Profile'],
        summary: 'Verify the customer current mobile number using the issued OTP challenge',
        body: z
          .object({
            verificationCode: z.string().trim().regex(/^\d{6}$/, 'OTP must be a 6-digit code'),
          })
          .strict(),
        response: {
          200: createSuccessEnvelopeSchema(CustomerProfileDtoSchema),
          400: ErrorEnvelopeSchema,
          401: ErrorEnvelopeSchema,
          403: ErrorEnvelopeSchema,
          409: ErrorEnvelopeSchema,
          503: ErrorEnvelopeSchema,
        },
      },
    },
    async (request, reply) => {
      const customer = request.customerAuth!.customer;
      if (customer.mobileVerified) {
        return reply.code(200).send(buildSuccessEnvelope(await service.getProfile(customer)));
      }

      const consumed = await verifyAndConsumeOtpChallenge(options.env, options.deps, {
        purpose: 'contact_verify',
        normalizedIdentifier: customer.mobile,
        submittedCode: request.body.verificationCode,
      });

      if (consumed.principalId !== customer.id) {
        throw new ForbiddenError(
          'Verification code does not belong to this customer.',
          'OTP_CUSTOMER_MISMATCH'
        );
      }

      await options.deps.customers.markContactVerified(customer.id, 'mobile');
      const updated = (await options.deps.customers.findById(customer.id)) ?? {
        ...customer,
        mobileVerified: true,
      };
      return reply.code(200).send(buildSuccessEnvelope(await service.getProfile(updated)));
    }
  );
}
