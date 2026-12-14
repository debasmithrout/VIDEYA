import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import type { AuthGuards } from '../../middleware/auth.js';
import {
  buildSuccessEnvelope,
  createSuccessEnvelopeSchema,
  ErrorEnvelopeSchema,
} from '../../utils/response.js';
import type { CustomerAddressRepositoryPort } from './ports.js';
import { CustomerAddressService } from './service.js';
import {
  AddressIdParamsSchema,
  AddressTypeSchema,
  CreateAddressBodySchema,
  UpdateAddressBodySchema,
} from './validators.js';

const CustomerAddressDtoSchema = z.object({
  id: z.string(),
  fullName: z.string(),
  mobileNumber: z.string(),
  houseFlatNumber: z.string(),
  streetArea: z.string(),
  landmark: z.string().optional(),
  city: z.string(),
  state: z.string(),
  pinCode: z.string(),
  country: z.string(),
  addressType: AddressTypeSchema,
  isDefault: z.boolean(),
  mapCoordinates: z
    .object({
      lat: z.number(),
      lng: z.number(),
    })
    .nullable()
    .optional(),
  selectedLocationLabel: z.string().nullable().optional(),
});

const NullDataResponseSchema = z.object({
  success: z.literal(true),
  data: z.null(),
  error: z.null(),
});

export interface CustomerAddressRoutesOptions {
  addressRepo: CustomerAddressRepositoryPort;
  guards: AuthGuards;
}

/**
 * Registers authenticated customer address endpoints under `/api/v1/customer/addresses`.
 */
export async function customerAddressRoutes(
  app: FastifyInstance,
  options: CustomerAddressRoutesOptions
): Promise<void> {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();
  const service = new CustomerAddressService(options.addressRepo);

  typedApp.get(
    '/customer/addresses',
    {
      preHandler: [options.guards.requireCustomerAuth],
      schema: {
        tags: ['Saved Addresses'],
        summary: 'List all saved addresses owned by the authenticated customer',
        response: {
          200: createSuccessEnvelopeSchema(z.array(CustomerAddressDtoSchema)),
          401: ErrorEnvelopeSchema,
          423: ErrorEnvelopeSchema,
          503: ErrorEnvelopeSchema,
        },
      },
    },
    async (request, reply) => {
      const addresses = await service.listAddresses(request.customerAuth!.customer.id);
      return reply.code(200).send(buildSuccessEnvelope(addresses));
    }
  );

  typedApp.get(
    '/customer/addresses/:addressId',
    {
      preHandler: [options.guards.requireCustomerAuth],
      schema: {
        tags: ['Saved Addresses'],
        summary: 'Retrieve a specific saved address owned by the authenticated customer',
        params: AddressIdParamsSchema,
        response: {
          200: createSuccessEnvelopeSchema(CustomerAddressDtoSchema),
          400: ErrorEnvelopeSchema,
          401: ErrorEnvelopeSchema,
          404: ErrorEnvelopeSchema,
          423: ErrorEnvelopeSchema,
          503: ErrorEnvelopeSchema,
        },
      },
    },
    async (request, reply) => {
      const address = await service.getAddress(
        request.customerAuth!.customer.id,
        request.params.addressId
      );
      return reply.code(200).send(buildSuccessEnvelope(address));
    }
  );

  typedApp.post(
    '/customer/addresses',
    {
      preHandler: [options.guards.requireCustomerAuth],
      schema: {
        tags: ['Saved Addresses'],
        summary: 'Create a new saved shipping address for the authenticated customer',
        body: CreateAddressBodySchema,
        response: {
          201: createSuccessEnvelopeSchema(CustomerAddressDtoSchema),
          400: ErrorEnvelopeSchema,
          401: ErrorEnvelopeSchema,
          403: ErrorEnvelopeSchema,
          409: ErrorEnvelopeSchema,
          422: ErrorEnvelopeSchema,
          423: ErrorEnvelopeSchema,
          503: ErrorEnvelopeSchema,
        },
      },
    },
    async (request, reply) => {
      const created = await service.createAddress(request.customerAuth!.customer.id, request.body);
      return reply.code(201).send(buildSuccessEnvelope(created));
    }
  );

  typedApp.patch(
    '/customer/addresses/:addressId',
    {
      preHandler: [options.guards.requireCustomerAuth],
      schema: {
        tags: ['Saved Addresses'],
        summary: 'Update an existing saved address owned by the authenticated customer',
        params: AddressIdParamsSchema,
        body: UpdateAddressBodySchema,
        response: {
          200: createSuccessEnvelopeSchema(CustomerAddressDtoSchema),
          400: ErrorEnvelopeSchema,
          401: ErrorEnvelopeSchema,
          403: ErrorEnvelopeSchema,
          404: ErrorEnvelopeSchema,
          409: ErrorEnvelopeSchema,
          423: ErrorEnvelopeSchema,
          503: ErrorEnvelopeSchema,
        },
      },
    },
    async (request, reply) => {
      const updated = await service.updateAddress(
        request.customerAuth!.customer.id,
        request.params.addressId,
        request.body
      );
      return reply.code(200).send(buildSuccessEnvelope(updated));
    }
  );

  typedApp.patch(
    '/customer/addresses/:addressId/default',
    {
      preHandler: [options.guards.requireCustomerAuth],
      schema: {
        tags: ['Saved Addresses'],
        summary: 'Promote a saved address as the default address for the authenticated customer',
        params: AddressIdParamsSchema,
        response: {
          200: createSuccessEnvelopeSchema(CustomerAddressDtoSchema),
          400: ErrorEnvelopeSchema,
          401: ErrorEnvelopeSchema,
          403: ErrorEnvelopeSchema,
          404: ErrorEnvelopeSchema,
          409: ErrorEnvelopeSchema,
          423: ErrorEnvelopeSchema,
          503: ErrorEnvelopeSchema,
        },
      },
    },
    async (request, reply) => {
      const updated = await service.setDefaultAddress(
        request.customerAuth!.customer.id,
        request.params.addressId
      );
      return reply.code(200).send(buildSuccessEnvelope(updated));
    }
  );

  typedApp.delete(
    '/customer/addresses/:addressId',
    {
      preHandler: [options.guards.requireCustomerAuth],
      schema: {
        tags: ['Saved Addresses'],
        summary: 'Delete a saved address owned by the authenticated customer',
        params: AddressIdParamsSchema,
        response: {
          200: NullDataResponseSchema,
          400: ErrorEnvelopeSchema,
          401: ErrorEnvelopeSchema,
          403: ErrorEnvelopeSchema,
          404: ErrorEnvelopeSchema,
          409: ErrorEnvelopeSchema,
          423: ErrorEnvelopeSchema,
          503: ErrorEnvelopeSchema,
        },
      },
    },
    async (request, reply) => {
      await service.deleteAddress(request.customerAuth!.customer.id, request.params.addressId);
      return reply.code(200).send({
        success: true,
        data: null,
        error: null,
      });
    }
  );
}
