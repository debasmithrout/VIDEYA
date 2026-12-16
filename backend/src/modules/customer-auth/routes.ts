import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import type { AppEnv } from '../../config/env.js';
import type { AuthGuards } from '../../middleware/auth.js';
import { buildSuccessEnvelope, createSuccessEnvelopeSchema, ErrorEnvelopeSchema } from '../../utils/response.js';
import {
  clearCustomerSessionCookie,
  CUSTOMER_SESSION_COOKIE,
  setCustomerSessionCookie,
} from '../auth/cookies.js';
import type { AuthModuleDependencies } from '../auth/ports.js';
import {
  CustomerLoginBodySchema,
  CustomerPasswordResetBodySchema,
  CustomerRecoveryRequestBodySchema,
  CustomerRegisterBodySchema,
  CustomerVerifyContactBodySchema,
} from '../auth/validators.js';
import type { TransactionalEmailService } from '../notifications/transactionalEmailService.js';
import { CustomerAuthService, toCustomerUser } from './service.js';

const CustomerUserSchema = z.object({
  id: z.string(),
  fullName: z.string(),
  email: z.string(),
  mobile: z.string(),
  emailVerified: z.boolean(),
  mobileVerified: z.boolean(),
  role: z.literal('customer'),
});

const CustomerSessionDataSchema = z.object({
  user: CustomerUserSchema,
  expiresAt: z.string().optional(),
});

const CustomerRegisterDataSchema = CustomerSessionDataSchema.extend({
  verificationRequired: z.boolean().optional(),
});

const RecoveryRequestDataSchema = z.object({
  message: z.string(),
  channelHint: z.string().optional(),
});

const MessageDataSchema = z.object({
  message: z.string(),
});

const VerifyContactDataSchema = z.object({
  verified: z.boolean(),
  emailVerified: z.boolean(),
  mobileVerified: z.boolean(),
  message: z.string(),
});

const NullDataResponseSchema = z.object({
  success: z.literal(true),
  data: z.null(),
  error: z.null(),
});

export interface CustomerAuthRoutesOptions {
  env: AppEnv;
  deps: AuthModuleDependencies;
  guards: AuthGuards;
  transactionalEmail?: TransactionalEmailService;
}

/**
 * Registers Customer authentication endpoints cleanly under `/api/v1/auth/*`.
 */
export async function customerAuthRoutes(
  app: FastifyInstance,
  options: CustomerAuthRoutesOptions
): Promise<void> {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();
  const service = new CustomerAuthService(options.env, options.deps, options.transactionalEmail);

  typedApp.post(
    '/auth/register',
    {
      config: {
        rateLimit: {
          max: Math.min(options.env.rateLimitMax, 15),
          timeWindow: options.env.rateLimitWindowMs,
        },
      },
      schema: {
        tags: ['Customer Auth'],
        summary: 'Register customer account',
        body: CustomerRegisterBodySchema,
        response: {
          201: createSuccessEnvelopeSchema(CustomerRegisterDataSchema),
          400: ErrorEnvelopeSchema,
          403: ErrorEnvelopeSchema,
          409: ErrorEnvelopeSchema,
          429: ErrorEnvelopeSchema,
          503: ErrorEnvelopeSchema,
        },
      },
    },
    async (request, reply) => {
      const result = await service.registerCustomer({
        fullName: request.body.fullName,
        email: request.body.email,
        mobile: request.body.mobile,
        password: request.body.password,
        ipAddress: request.ip,
        userAgent: request.headers['user-agent'],
      });

      if (result.rawSessionToken) {
        setCustomerSessionCookie(reply, options.env, result.rawSessionToken);
      }
      return reply.code(201).send(
        buildSuccessEnvelope({
          user: result.user,
          verificationRequired: result.verificationRequired,
          ...(result.expiresAt ? { expiresAt: result.expiresAt } : {}),
        })
      );
    }
  );

  typedApp.post(
    '/auth/login',
    {
      config: {
        rateLimit: {
          max: Math.min(options.env.rateLimitMax, 20),
          timeWindow: options.env.rateLimitWindowMs,
        },
      },
      schema: {
        tags: ['Customer Auth'],
        summary: 'Sign in with customer email/mobile and password',
        body: CustomerLoginBodySchema,
        response: {
          200: createSuccessEnvelopeSchema(CustomerSessionDataSchema),
          400: ErrorEnvelopeSchema,
          401: ErrorEnvelopeSchema,
          403: ErrorEnvelopeSchema,
          423: ErrorEnvelopeSchema,
          429: ErrorEnvelopeSchema,
          503: ErrorEnvelopeSchema,
        },
      },
    },
    async (request, reply) => {
      const result = await service.loginCustomer({
        identifier: request.body.identifier,
        password: request.body.password,
        ipAddress: request.ip,
        userAgent: request.headers['user-agent'],
      });

      setCustomerSessionCookie(reply, options.env, result.rawSessionToken);
      return reply.code(200).send(
        buildSuccessEnvelope({
          user: result.user,
          expiresAt: result.expiresAt,
        })
      );
    }
  );

  typedApp.get(
    '/auth/session',
    {
      preHandler: [options.guards.requireCustomerAuth],
      schema: {
        tags: ['Customer Auth'],
        summary: 'Validate active customer HttpOnly session cookie',
        response: {
          200: createSuccessEnvelopeSchema(CustomerSessionDataSchema),
          401: ErrorEnvelopeSchema,
          423: ErrorEnvelopeSchema,
          503: ErrorEnvelopeSchema,
        },
      },
    },
    async (request, reply) => {
      const auth = request.customerAuth!;
      return reply.code(200).send(
        buildSuccessEnvelope({
          user: toCustomerUser(auth.customer),
          expiresAt: auth.session.expiresAt,
        })
      );
    }
  );

  typedApp.post(
    '/auth/logout',
    {
      schema: {
        tags: ['Customer Auth'],
        summary: 'Revoke active customer session and clear cookie',
        body: z.object({}).optional(),
        response: {
          200: NullDataResponseSchema,
          403: ErrorEnvelopeSchema,
        },
      },
    },
    async (request, reply) => {
      await service.logoutCustomer(request.cookies?.[CUSTOMER_SESSION_COOKIE]);
      clearCustomerSessionCookie(reply, options.env);
      return reply.code(200).send({
        success: true,
        data: null,
        error: null,
      });
    }
  );

  typedApp.post(
    '/auth/forgot-password',
    {
      config: {
        rateLimit: {
          max: Math.min(options.env.rateLimitMax, 10),
          timeWindow: options.env.rateLimitWindowMs,
        },
      },
      schema: {
        tags: ['Customer Auth'],
        summary: 'Request OTP challenge for customer password recovery',
        body: CustomerRecoveryRequestBodySchema,
        response: {
          200: createSuccessEnvelopeSchema(RecoveryRequestDataSchema),
          400: ErrorEnvelopeSchema,
          403: ErrorEnvelopeSchema,
          429: ErrorEnvelopeSchema,
          503: ErrorEnvelopeSchema,
        },
      },
    },
    async (request, reply) => {
      const data = await service.requestPasswordRecovery(request.body.identifier);
      return reply.code(200).send(buildSuccessEnvelope(data));
    }
  );

  typedApp.post(
    '/auth/reset-password',
    {
      config: {
        rateLimit: {
          max: Math.min(options.env.rateLimitMax, 10),
          timeWindow: options.env.rateLimitWindowMs,
        },
      },
      schema: {
        tags: ['Customer Auth'],
        summary: 'Verify recovery OTP, update password, and revoke all customer sessions',
        body: CustomerPasswordResetBodySchema,
        response: {
          200: createSuccessEnvelopeSchema(MessageDataSchema),
          400: ErrorEnvelopeSchema,
          403: ErrorEnvelopeSchema,
          422: ErrorEnvelopeSchema,
          429: ErrorEnvelopeSchema,
          503: ErrorEnvelopeSchema,
        },
      },
    },
    async (request, reply) => {
      const data = await service.resetPasswordWithOtp(request.body);
      clearCustomerSessionCookie(reply, options.env);
      return reply.code(200).send(buildSuccessEnvelope(data));
    }
  );

  typedApp.post(
    '/auth/verify-contact',
    {
      config: {
        rateLimit: {
          max: Math.min(options.env.rateLimitMax, 15),
          timeWindow: options.env.rateLimitWindowMs,
        },
      },
      schema: {
        tags: ['Customer Auth'],
        summary: 'Verify customer email or mobile OTP challenge',
        body: CustomerVerifyContactBodySchema,
        response: {
          200: createSuccessEnvelopeSchema(VerifyContactDataSchema),
          400: ErrorEnvelopeSchema,
          403: ErrorEnvelopeSchema,
          422: ErrorEnvelopeSchema,
          429: ErrorEnvelopeSchema,
          503: ErrorEnvelopeSchema,
        },
      },
    },
    async (request, reply) => {
      const data = await service.verifyContactWithOtp(request.body);
      return reply.code(200).send(buildSuccessEnvelope(data));
    }
  );
}
