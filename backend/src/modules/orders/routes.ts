import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import type { AuthGuards } from '../../middleware/auth.js';
import type { ReviewsRepositoryPort } from '../reviews/ports.js';
import type { TransactionalEmailService } from '../notifications/transactionalEmailService.js';
import {
  buildSuccessEnvelope,
  createSuccessEnvelopeSchema,
  ErrorEnvelopeSchema,
} from '../../utils/response.js';
import { ALLOWED_SIZES } from '../catalog/validators.js';
import { AddressTypeSchema } from '../customer-addresses/validators.js';
import type { OrderRepositoryPort } from './ports.js';
import { OrderService } from './service.js';

const OrderListQuerySchema = z.object({
  status: z.enum(['all', 'active', 'delivered', 'cancelled', 'returned']).default('all'),
  q: z.string().trim().max(100).optional(),
  sort: z.enum(['newest', 'oldest']).default('newest'),
  page: z.coerce.number().int().min(1).max(1000).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

const OrderIdParamsSchema = z.object({
  orderId: z.string().trim().min(1).max(120),
});

const OrderTrackingStageSchema = z.object({
  key: z.enum([
    'order_placed',
    'payment_confirmed',
    'processing',
    'packed',
    'shipped',
    'out_for_delivery',
    'delivered',
  ]),
  label: z.string(),
  status: z.enum(['completed', 'current', 'upcoming']),
  timestamp: z.string().nullable(),
  description: z.string(),
  locationOrHub: z.string().nullable().optional(),
});

const OrderLineItemDtoSchema = z.object({
  id: z.string(),
  productId: z.string(),
  slug: z.string(),
  title: z.string(),
  subtitle: z.string(),
  sku: z.string(),
  hsnCode: z.string().optional(),
  size: z.enum(ALLOWED_SIZES),
  colorName: z.string(),
  quantity: z.number().int().positive(),
  unitPriceInr: z.number().int().nonnegative(),
  discountInr: z.number().int().nonnegative(),
  lineTotalInr: z.number().int().nonnegative(),
  publicId: z.string(),
  tone: z.enum(['navy', 'obsidian', 'ivory', 'slate']).optional(),
  silhouette: z.enum(['coat', 'hoodie', 'jacket', 'trousers', 'knit', 'bag']).optional(),
  eligibleForReview: z.boolean(),
  existingReviewId: z.string().nullable().optional(),
});

const OrderBillingBreakdownDtoSchema = z.object({
  productSubtotalInr: z.number().int().nonnegative(),
  productDiscountInr: z.number().int().nonnegative(),
  couponCode: z.string().nullable().optional(),
  couponDiscountInr: z.number().int().nonnegative(),
  deliveryFeeInr: z.number().int().nonnegative(),
  packagingFeeInr: z.number().int().nonnegative(),
  otherFeeInr: z.number().int().nonnegative(),
  taxableAmountInr: z.number().int().nonnegative(),
  cgstInr: z.number().int().nonnegative(),
  sgstInr: z.number().int().nonnegative(),
  igstInr: z.number().int().nonnegative(),
  taxInclusive: z.boolean(),
  finalPayableInr: z.number().int().nonnegative(),
  invoiceNumber: z.string().nullable().optional(),
  invoiceAvailable: z.boolean(),
});

const CustomerAddressSnapshotSchema = z.object({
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
    .object({ lat: z.number(), lng: z.number() })
    .nullable()
    .optional(),
  selectedLocationLabel: z.string().nullable().optional(),
});

const CustomerOrderDtoSchema = z.object({
  id: z.string(),
  orderNumber: z.string(),
  orderDate: z.string(),
  orderStatus: z.enum([
    'placed',
    'payment_confirmed',
    'processing',
    'packed',
    'shipped',
    'out_for_delivery',
    'delivered',
    'cancelled',
    'returned',
  ]),
  paymentStatus: z.enum(['paid', 'pending', 'failed', 'refunded']),
  paymentMethod: z.string(),
  estimatedDeliveryText: z.string(),
  trackingNumber: z.string().nullable().optional(),
  courierName: z.string().nullable().optional(),
  deliveryOtpStatus: z.enum([
    'verification_pending',
    'otp_verified',
    'delivery_completed',
    'unavailable',
  ]),
  deliveryOtpVerifiedAt: z.string().nullable().optional(),
  shippingAddress: CustomerAddressSnapshotSchema,
  billing: OrderBillingBreakdownDtoSchema,
  items: z.array(OrderLineItemDtoSchema),
  timeline: z.array(OrderTrackingStageSchema),
});

const OrderInvoiceSummaryDtoSchema = z.object({
  invoiceNumber: z.string(),
  orderId: z.string(),
  orderNumber: z.string(),
  issuedAt: z.string(),
  sellerState: z.string(),
  sellerGstin: z.string(),
  supplyState: z.string(),
  taxMode: z.enum(['intra_state_cgst_sgst', 'inter_state_igst']),
  customerId: z.string(),
  shippingAddress: CustomerAddressSnapshotSchema,
  billing: OrderBillingBreakdownDtoSchema,
  lines: z.array(
    z.object({
      title: z.string(),
      sku: z.string(),
      hsnCode: z.string(),
      size: z.enum(ALLOWED_SIZES),
      quantity: z.number().int().positive(),
      unitSellingInr: z.number().int().nonnegative(),
      gstRatePercent: z.number().nonnegative(),
      taxableAmountInr: z.number().int().nonnegative(),
      cgstInr: z.number().int().nonnegative(),
      sgstInr: z.number().int().nonnegative(),
      igstInr: z.number().int().nonnegative(),
      lineTotalInr: z.number().int().nonnegative(),
    })
  ),
});

export interface OrderRoutesOptions {
  orderRepo: OrderRepositoryPort;
  reviewsRepo?: ReviewsRepositoryPort;
  guards: AuthGuards;
  transactionalEmail?: TransactionalEmailService;
}

/**
 * Registers customer-owned order history, detail, invoice summary, and cancellation routes.
 */
export async function customerOrderRoutes(
  app: FastifyInstance,
  options: OrderRoutesOptions
): Promise<void> {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();
  const service = new OrderService(
    options.orderRepo,
    options.reviewsRepo,
    options.transactionalEmail
  );

  typedApp.get(
    '/customer/orders',
    {
      preHandler: [options.guards.requireCustomerAuth],
      schema: {
        tags: ['Customer Orders'],
        summary: 'List orders belonging strictly to the authenticated customer',
        querystring: OrderListQuerySchema,
        response: {
          200: createSuccessEnvelopeSchema(z.array(CustomerOrderDtoSchema)),
          400: ErrorEnvelopeSchema,
          401: ErrorEnvelopeSchema,
          423: ErrorEnvelopeSchema,
          503: ErrorEnvelopeSchema,
        },
      },
    },
    async (request, reply) => {
      const result = await service.listCustomerOrders(
        request.customerAuth!.customer.id,
        request.query
      );
      return reply.code(200).send(buildSuccessEnvelope(result.items, result.meta));
    }
  );

  typedApp.get(
    '/customer/orders/:orderId',
    {
      preHandler: [options.guards.requireCustomerAuth],
      schema: {
        tags: ['Customer Orders'],
        summary: 'Retrieve a specific order owned by the authenticated customer',
        params: OrderIdParamsSchema,
        response: {
          200: createSuccessEnvelopeSchema(CustomerOrderDtoSchema),
          400: ErrorEnvelopeSchema,
          401: ErrorEnvelopeSchema,
          404: ErrorEnvelopeSchema,
          423: ErrorEnvelopeSchema,
          503: ErrorEnvelopeSchema,
        },
      },
    },
    async (request, reply) => {
      const order = await service.getCustomerOrder(
        request.customerAuth!.customer.id,
        request.params.orderId
      );
      return reply.code(200).send(buildSuccessEnvelope(order));
    }
  );

  typedApp.get(
    '/customer/orders/:orderId/invoice',
    {
      preHandler: [options.guards.requireCustomerAuth],
      schema: {
        tags: ['Customer Orders'],
        summary: 'Retrieve immutable GST invoice snapshot for a paid customer order',
        params: OrderIdParamsSchema,
        response: {
          200: createSuccessEnvelopeSchema(OrderInvoiceSummaryDtoSchema),
          400: ErrorEnvelopeSchema,
          401: ErrorEnvelopeSchema,
          404: ErrorEnvelopeSchema,
          409: ErrorEnvelopeSchema,
          423: ErrorEnvelopeSchema,
          503: ErrorEnvelopeSchema,
        },
      },
    },
    async (request, reply) => {
      const invoice = await service.getCustomerOrderInvoice(
        request.customerAuth!.customer.id,
        request.params.orderId
      );
      return reply.code(200).send(buildSuccessEnvelope(invoice));
    }
  );

  // QA-109: Authenticated customer GST invoice PDF download (reuses authoritative email PDF generator)
  typedApp.get(
    '/customer/orders/:orderId/invoice/pdf',
    {
      preHandler: [options.guards.requireCustomerAuth],
      schema: {
        tags: ['Customer Orders'],
        summary: 'Download authoritative GST tax invoice PDF for an eligible customer order',
        params: OrderIdParamsSchema,
      },
    },
    async (request, reply) => {
      const { filename, pdfBuffer } = await service.getCustomerOrderInvoicePdf(
        request.customerAuth!.customer.id,
        request.params.orderId
      );
      return reply
        .code(200)
        .header('Content-Type', 'application/pdf')
        .header('Content-Disposition', `attachment; filename="${filename}"`)
        .header('Cache-Control', 'private, no-store')
        .send(pdfBuffer);
    }
  );

  typedApp.post(
    '/customer/orders/:orderId/cancel',
    {
      preHandler: [options.guards.requireCustomerAuth],
      schema: {
        tags: ['Customer Orders'],
        summary: 'Cancel an eligible pre-dispatch order and release reserved stock once',
        params: OrderIdParamsSchema,
        body: z.object({}).optional(),
        response: {
          200: createSuccessEnvelopeSchema(CustomerOrderDtoSchema),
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
      const updated = await service.cancelCustomerOrder(
        request.customerAuth!.customer.id,
        request.params.orderId
      );
      return reply.code(200).send(buildSuccessEnvelope(updated));
    }
  );
}
