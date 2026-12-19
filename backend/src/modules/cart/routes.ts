import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import type { AuthGuards } from '../../middleware/auth.js';
import {
  buildSuccessEnvelope,
  createSuccessEnvelopeSchema,
  ErrorEnvelopeSchema,
} from '../../utils/response.js';
import type { CatalogRepositoryPort } from '../catalog/ports.js';
import { ALLOWED_SIZES } from '../catalog/validators.js';
import type { CartRepositoryPort } from './ports.js';
import { normalizeCartIdempotencyKey } from './idempotency.js';
import { CartService } from './service.js';
import {
  AddCartItemBodySchema,
  CartItemIdParamsSchema,
  UpdateCartItemQuantityBodySchema,
} from './validators.js';

const CartLineItemDtoSchema = z.object({
  id: z.string(),
  productId: z.string(),
  variantId: z.string(),
  slug: z.string(),
  title: z.string(),
  subtitle: z.string(),
  sku: z.string(),
  size: z.enum(ALLOWED_SIZES),
  colorName: z.string(),
  colorHex: z.string(),
  publicId: z.string(),
  tone: z.enum(['navy', 'obsidian', 'ivory', 'slate']).optional(),
  silhouette: z.enum(['coat', 'hoodie', 'jacket', 'trousers', 'knit', 'bag']).optional(),
  quantity: z.number().int().positive(),
  availableQty: z.number().int().nonnegative(),
  purchasable: z.boolean(),
  availabilityStatus: z.enum(['in_stock', 'low_stock', 'out_of_stock', 'insufficient_stock']),
  unavailableReason: z.string().nullable(),
  mrpUnitInr: z.number().int().nonnegative(),
  sellingUnitInr: z.number().int().nonnegative(),
  unitDiscountInr: z.number().int().nonnegative(),
  lineTotalInr: z.number().int().nonnegative(),
  mrpUnitPaise: z.number().int().nonnegative(),
  sellingUnitPaise: z.number().int().nonnegative(),
  lineTotalPaise: z.number().int().nonnegative(),
});

const CartSummaryDtoSchema = z.object({
  currency: z.literal('INR'),
  items: z.array(CartLineItemDtoSchema),
  itemCount: z.number().int().nonnegative(),
  lineCount: z.number().int().nonnegative(),
  purchasableItemCount: z.number().int().nonnegative(),
  unavailableLineCount: z.number().int().nonnegative(),
  hasAvailabilityIssues: z.boolean(),
  mrpTotalInr: z.number().int().nonnegative(),
  discountTotalInr: z.number().int().nonnegative(),
  subtotalInr: z.number().int().nonnegative(),
  mrpTotalPaise: z.number().int().nonnegative(),
  discountTotalPaise: z.number().int().nonnegative(),
  subtotalPaise: z.number().int().nonnegative(),
});

export interface CartRoutesOptions {
  cartRepo: CartRepositoryPort;
  catalogRepo: CatalogRepositoryPort;
  guards: AuthGuards;
}

/**
 * Registers authenticated customer shopping cart endpoints under `/api/v1/cart`.
 */
export async function cartRoutes(
  app: FastifyInstance,
  options: CartRoutesOptions
): Promise<void> {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();
  const service = new CartService(options.cartRepo, options.catalogRepo);

  typedApp.get(
    '/cart',
    {
      preHandler: [options.guards.requireCustomerAuth],
      schema: {
        tags: ['Shopping Cart'],
        summary: 'Retrieve authenticated customer cart with live price and stock revalidation',
        response: {
          200: createSuccessEnvelopeSchema(CartSummaryDtoSchema),
          401: ErrorEnvelopeSchema,
          423: ErrorEnvelopeSchema,
          503: ErrorEnvelopeSchema,
        },
      },
    },
    async (request, reply) => {
      const cart = await service.getCart(request.customerAuth!.customer.id);
      return reply.code(200).send(buildSuccessEnvelope(cart));
    }
  );

  typedApp.post(
    '/cart/items',
    {
      preHandler: [options.guards.requireCustomerAuth],
      schema: {
        tags: ['Shopping Cart'],
        summary: 'Add a validated published product variant to the authenticated customer cart',
        body: AddCartItemBodySchema,
        response: {
          200: createSuccessEnvelopeSchema(CartSummaryDtoSchema),
          201: createSuccessEnvelopeSchema(CartSummaryDtoSchema),
          400: ErrorEnvelopeSchema,
          401: ErrorEnvelopeSchema,
          403: ErrorEnvelopeSchema,
          404: ErrorEnvelopeSchema,
          409: ErrorEnvelopeSchema,
          422: ErrorEnvelopeSchema,
          423: ErrorEnvelopeSchema,
          503: ErrorEnvelopeSchema,
        },
      },
    },
    async (request, reply) => {
      const idempotencyKey = normalizeCartIdempotencyKey(request.headers['idempotency-key']);
      const { cart, replayed } = await service.addItemWithMeta(
        request.customerAuth!.customer.id,
        request.body,
        idempotencyKey
      );
      if (replayed) {
        reply.header('X-Idempotency-Replayed', 'true');
        return reply.code(200).send(buildSuccessEnvelope(cart));
      }
      return reply.code(201).send(buildSuccessEnvelope(cart));
    }
  );

  typedApp.patch(
    '/cart/items/:itemId',
    {
      preHandler: [options.guards.requireCustomerAuth],
      schema: {
        tags: ['Shopping Cart'],
        summary: 'Update quantity of a cart line item owned by the authenticated customer',
        params: CartItemIdParamsSchema,
        body: UpdateCartItemQuantityBodySchema,
        response: {
          200: createSuccessEnvelopeSchema(CartSummaryDtoSchema),
          400: ErrorEnvelopeSchema,
          401: ErrorEnvelopeSchema,
          403: ErrorEnvelopeSchema,
          404: ErrorEnvelopeSchema,
          409: ErrorEnvelopeSchema,
          422: ErrorEnvelopeSchema,
          423: ErrorEnvelopeSchema,
          503: ErrorEnvelopeSchema,
        },
      },
    },
    async (request, reply) => {
      const cart = await service.updateItemQuantity(
        request.customerAuth!.customer.id,
        request.params.itemId,
        request.body.quantity
      );
      return reply.code(200).send(buildSuccessEnvelope(cart));
    }
  );

  typedApp.delete(
    '/cart/items/:itemId',
    {
      preHandler: [options.guards.requireCustomerAuth],
      schema: {
        tags: ['Shopping Cart'],
        summary: 'Remove a specific line item from the authenticated customer cart',
        params: CartItemIdParamsSchema,
        response: {
          200: createSuccessEnvelopeSchema(CartSummaryDtoSchema),
          400: ErrorEnvelopeSchema,
          401: ErrorEnvelopeSchema,
          403: ErrorEnvelopeSchema,
          404: ErrorEnvelopeSchema,
          423: ErrorEnvelopeSchema,
          503: ErrorEnvelopeSchema,
        },
      },
    },
    async (request, reply) => {
      const cart = await service.removeItem(
        request.customerAuth!.customer.id,
        request.params.itemId
      );
      return reply.code(200).send(buildSuccessEnvelope(cart));
    }
  );

  typedApp.delete(
    '/cart',
    {
      preHandler: [options.guards.requireCustomerAuth],
      schema: {
        tags: ['Shopping Cart'],
        summary: 'Clear all items in the authenticated customer cart',
        response: {
          200: createSuccessEnvelopeSchema(CartSummaryDtoSchema),
          401: ErrorEnvelopeSchema,
          403: ErrorEnvelopeSchema,
          423: ErrorEnvelopeSchema,
          503: ErrorEnvelopeSchema,
        },
      },
    },
    async (request, reply) => {
      const cart = await service.clearCart(request.customerAuth!.customer.id);
      return reply.code(200).send(buildSuccessEnvelope(cart));
    }
  );
}
