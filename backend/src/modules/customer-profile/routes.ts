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
}
