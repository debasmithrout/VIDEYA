import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import type { AppEnv } from '../../config/env.js';
import type { AuthGuards } from '../../middleware/auth.js';
import {
  buildSuccessEnvelope,
  createSuccessEnvelopeSchema,
  ErrorEnvelopeSchema,
} from '../../utils/response.js';
import type { AuthModuleDependencies } from '../auth/ports.js';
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

export interface CustomerProfileRoutesOptions {
  env: AppEnv;
  deps: AuthModuleDependencies;
  guards: AuthGuards;
}

/**
 * Registers authenticated customer profile endpoints under `/api/v1/customer/profile`.
 */
export async function customerProfileRoutes(
  app: FastifyInstance,
  options: CustomerProfileRoutesOptions
): Promise<void> {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();
  const service = new CustomerProfileService(options.env, options.deps);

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
}
