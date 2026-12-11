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
import { ALLOWED_SIZES } from '../catalog/validators.js';
import { CheckoutService, type CheckoutServiceDeps } from './service.js';
import {
  CheckoutQuoteBodySchema,
  SubmitCheckoutOrderBodySchema,
  ValidateCheckoutCartBodySchema,
  ValidateCouponBodySchema,
} from './validators.js';

const ValidatedCartLineSchema = z.object({
  item: z.object({
    productId: z.string(),
    slug: z.string(),
    title: z.string(),
    subtitle: z.string(),
    size: z.enum(ALLOWED_SIZES),
    colorName: z.string(),
    priceInr: z.number().int().nonnegative(),
    quantity: z.number().int().positive(),
    publicId: z.string(),
    tone: z.enum(['navy', 'obsidian', 'ivory', 'slate']).optional(),
    silhouette: z.enum(['coat', 'hoodie', 'jacket', 'trousers', 'knit', 'bag']).optional(),
  }),
  mrpUnitInr: z.number().int().nonnegative(),
  sellingUnitInr: z.number().int().nonnegative(),
  unitDiscountInr: z.number().int().nonnegative(),
  lineTotalInr: z.number().int().nonnegative(),
  availableQty: z.number().int().nonnegative().nullable(),
  availabilityStatus: z.enum([
    'in_stock',
    'low_stock',
    'out_of_stock',
    'insufficient_stock',
    'unverified',
  ]),
  hsnCode: z.string().nullable().optional(),
});

const CouponValidationSchema = z.object({
  code: z.string(),
  valid: z.boolean(),
  discountInr: z.number().int().nonnegative(),
  message: z.string(),
});

const CheckoutBillingQuoteSchema = z.object({
  quoteId: z.string(),
  currency: z.literal('INR'),
  taxMode: z.enum(['intra_state_cgst_sgst', 'inter_state_igst', 'unavailable']),
  shippingConfigurationAvailable: z.boolean(),
  taxConfigurationAvailable: z.boolean(),
  statusMessage: z.string().nullable().optional(),
  productMrpTotalInr: z.number().int().nonnegative(),
  productDiscountInr: z.number().int().nonnegative(),
  couponCode: z.string().nullable(),
  couponDiscountInr: z.number().int().nonnegative(),
  subtotalAfterDiscountsInr: z.number().int().nonnegative(),
  deliveryFeeInr: z.number().int().nullable(),
  packagingFeeInr: z.number().int().nullable(),
  otherChargesInr: z.number().int().nullable(),
  taxableAmountInr: z.number().int().nullable(),
  cgstInr: z.number().int().nullable(),
  sgstInr: z.number().int().nullable(),
  igstInr: z.number().int().nullable(),
  roundingAdjustmentInr: z.number().int(),
  finalPayableInr: z.number().int().nullable(),
  taxInclusive: z.boolean(),
  deliveryMethodLabel: z.string(),
  estimatedDispatchText: z.string(),
});

const PaymentMethodConfigSchema = z.object({
  id: z.enum(['cashfree_online', 'cod']),
  label: z.string(),
  description: z.string(),
  enabled: z.boolean(),
  unavailableReason: z.string().optional(),
});

const CheckoutOrderSubmissionResponseSchema = z.object({
  orderId: z.string(),
  orderNumber: z.string(),
  submissionState: z.enum([
    'order_created_pending_confirm',
    'payment_pending',
    'payment_successful',
    'payment_failed',
    'order_creation_failed',
  ]),
  paymentSessionId: z.string().nullable().optional(),
  paymentGatewayUrl: z.string().nullable().optional(),
  message: z.string(),
  invoiceNumber: z.string().nullable().optional(),
});

export interface CheckoutRoutesOptions {
  env: AppEnv;
  deps: CheckoutServiceDeps;
  guards: AuthGuards;
}

/**
 * Registers Checkout validation, GST/shipping quote, payment methods, and idempotent order creation routes.
 */
export async function checkoutRoutes(
  app: FastifyInstance,
  options: CheckoutRoutesOptions
): Promise<void> {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();
  const service = new CheckoutService(options.env, options.deps);

  typedApp.post(
    '/checkout/cart/validate',
    {
      schema: {
        tags: ['Checkout'],
        summary: 'Validate cart variants, stock, and authoritative selling prices on the server',
        body: ValidateCheckoutCartBodySchema,
        response: {
          200: createSuccessEnvelopeSchema(z.object({ lines: z.array(ValidatedCartLineSchema) })),
          400: ErrorEnvelopeSchema,
          404: ErrorEnvelopeSchema,
          422: ErrorEnvelopeSchema,
          503: ErrorEnvelopeSchema,
        },
      },
    },
    async (request, reply) => {
      const lines = await service.validateCartLines(request.body.items);
      return reply.code(200).send(buildSuccessEnvelope({ lines }));
    }
  );

  typedApp.post(
    '/checkout/coupons/validate',
    {
      preHandler: [options.guards.requireCustomerAuth],
      schema: {
        tags: ['Checkout'],
        summary: 'Validate discount coupon against authenticated customer and eligibility rules',
        body: ValidateCouponBodySchema,
        response: {
          200: createSuccessEnvelopeSchema(CouponValidationSchema),
          400: ErrorEnvelopeSchema,
          401: ErrorEnvelopeSchema,
          422: ErrorEnvelopeSchema,
          423: ErrorEnvelopeSchema,
          503: ErrorEnvelopeSchema,
        },
      },
    },
    async (request, reply) => {
      const result = await service.validateCoupon(
        request.customerAuth!.customer.id,
        request.body.code,
        request.body.subtotalInr
      );
      return reply.code(200).send(buildSuccessEnvelope(result));
    }
  );

  typedApp.post(
    '/checkout/quote',
    {
      preHandler: [options.guards.requireCustomerAuth],
      schema: {
        tags: ['Checkout'],
        summary: 'Compute authoritative server GST, shipping fees, discounts, and payable quote',
        body: CheckoutQuoteBodySchema,
        response: {
          200: createSuccessEnvelopeSchema(CheckoutBillingQuoteSchema),
          400: ErrorEnvelopeSchema,
          401: ErrorEnvelopeSchema,
          404: ErrorEnvelopeSchema,
          422: ErrorEnvelopeSchema,
          423: ErrorEnvelopeSchema,
          503: ErrorEnvelopeSchema,
        },
      },
    },
    async (request, reply) => {
      const quote = await service.generateBillingQuote(
        request.customerAuth!.customer.id,
        request.body
      );
      return reply.code(200).send(buildSuccessEnvelope(quote));
    }
  );

  typedApp.get(
    '/checkout/payment-methods',
    {
      preHandler: [options.guards.requireCustomerAuth],
      schema: {
        tags: ['Checkout'],
        summary: 'Return server-verified payment methods and live gateway availability',
        response: {
          200: createSuccessEnvelopeSchema(z.array(PaymentMethodConfigSchema)),
          401: ErrorEnvelopeSchema,
          423: ErrorEnvelopeSchema,
        },
      },
    },
    async (_request, reply) => {
      const methods = service.getPaymentMethods();
      return reply.code(200).send(buildSuccessEnvelope(methods));
    }
  );

  typedApp.post(
    '/checkout/orders',
    {
      preHandler: [options.guards.requireCustomerAuth],
      schema: {
        tags: ['Checkout'],
        summary: 'Idempotently reserve stock, snapshot order/GST, and initialize Cashfree payment',
        body: SubmitCheckoutOrderBodySchema,
        response: {
          200: createSuccessEnvelopeSchema(CheckoutOrderSubmissionResponseSchema),
          201: createSuccessEnvelopeSchema(CheckoutOrderSubmissionResponseSchema),
          400: ErrorEnvelopeSchema,
          401: ErrorEnvelopeSchema,
          403: ErrorEnvelopeSchema,
          404: ErrorEnvelopeSchema,
          409: ErrorEnvelopeSchema,
          422: ErrorEnvelopeSchema,
          423: ErrorEnvelopeSchema,
          502: ErrorEnvelopeSchema,
          503: ErrorEnvelopeSchema,
          504: ErrorEnvelopeSchema,
        },
      },
    },
    async (request, reply) => {
      const headerKey =
        typeof request.headers['idempotency-key'] === 'string'
          ? request.headers['idempotency-key']
          : undefined;

      const result = await service.submitOrder({
        customer: request.customerAuth!.customer,
        headerIdempotencyKey: headerKey,
        input: request.body,
      });

      return reply.code(result.statusCode).send(buildSuccessEnvelope(result.data));
    }
  );
}
