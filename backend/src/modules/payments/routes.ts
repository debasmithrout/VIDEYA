import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import type { AuthGuards } from '../../middleware/auth.js';
import { NotFoundError, ValidationError } from '../../utils/errors.js';
import {
  buildSuccessEnvelope,
  createSuccessEnvelopeSchema,
  ErrorEnvelopeSchema,
} from '../../utils/response.js';
import type { CartRepositoryPort } from '../cart/ports.js';
import type { OrderRepositoryPort } from '../orders/ports.js';
import type { LocalPaymentSimulatorAdapter } from './localSimulatorAdapter.js';
import type { PaymentProviderPort, PaymentRepositoryPort } from './ports.js';
import type { ReturnRepositoryPort } from '../returns/ports.js';
import type { TransactionalEmailService } from '../notifications/transactionalEmailService.js';
import { PaymentService } from './service.js';

declare module 'fastify' {
  interface FastifyRequest {
    rawWebhookBody?: string;
  }
}

const VerifyPaymentBodySchema = z
  .object({
    orderId: z.string().trim().min(1).max(120),
  })
  .strict();

const VerifyPaymentResponseSchema = z.object({
  orderId: z.string(),
  orderNumber: z.string(),
  orderStatus: z.string(),
  paymentStatus: z.string(),
  invoiceNumber: z.string().nullable(),
  verified: z.boolean(),
});

const RetryPaymentResponseSchema = z.object({
  orderId: z.string(),
  orderNumber: z.string(),
  paymentSessionId: z.string(),
  orderStatus: z.string(),
});

const WebhookAckSchema = z.object({
  received: z.literal(true),
  duplicate: z.boolean(),
  processed: z.boolean(),
  orderId: z.string().optional(),
});

export interface PaymentRoutesOptions {
  orderRepo: OrderRepositoryPort;
  paymentRepo: PaymentRepositoryPort;
  paymentProvider: PaymentProviderPort;
  localPaymentSimulator?: LocalPaymentSimulatorAdapter;
  cartRepo?: CartRepositoryPort;
  returnRepo?: ReturnRepositoryPort;
  guards: AuthGuards;
  transactionalEmail?: TransactionalEmailService;
}

/**
 * Registers authenticated customer payment verification & retry routes,
 * plus an encapsulated Cashfree webhook plugin preserving the untouched raw JSON payload.
 */
export async function paymentRoutes(
  app: FastifyInstance,
  options: PaymentRoutesOptions
): Promise<void> {
  const service = new PaymentService(
    options.orderRepo,
    options.paymentRepo,
    options.paymentProvider,
    options.returnRepo,
    options.transactionalEmail,
    options.cartRepo
  );

  // Authenticated Customer payment endpoints
  const typedApp = app.withTypeProvider<ZodTypeProvider>();

  typedApp.post(
    '/checkout/payments/verify',
    {
      preHandler: [options.guards.requireCustomerAuth],
      schema: {
        tags: ['Payments'],
        summary: 'Verify payment status server-side against Cashfree PG for customer order',
        body: VerifyPaymentBodySchema,
        response: {
          200: createSuccessEnvelopeSchema(VerifyPaymentResponseSchema),
          400: ErrorEnvelopeSchema,
          401: ErrorEnvelopeSchema,
          404: ErrorEnvelopeSchema,
          422: ErrorEnvelopeSchema,
          423: ErrorEnvelopeSchema,
          502: ErrorEnvelopeSchema,
          503: ErrorEnvelopeSchema,
          504: ErrorEnvelopeSchema,
        },
      },
    },
    async (request, reply) => {
      const result = await service.verifyPaymentForCustomer(
        request.customerAuth!.customer.id,
        request.body.orderId
      );
      return reply.code(200).send(buildSuccessEnvelope(result));
    }
  );

  typedApp.post(
    '/customer/orders/:orderId/retry-payment',
    {
      preHandler: [options.guards.requireCustomerAuth],
      schema: {
        tags: ['Payments'],
        summary: 'Create or reuse Cashfree payment session for an unpaid/retryable order',
        params: z.object({ orderId: z.string().trim().min(1).max(120) }),
        body: z.object({}).optional(),
        response: {
          200: createSuccessEnvelopeSchema(RetryPaymentResponseSchema),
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
      const result = await service.retryPaymentForCustomer(
        request.customerAuth!.customer,
        request.params.orderId
      );
      return reply.code(200).send(buildSuccessEnvelope(result));
    }
  );

  // Local-only guarded simulation control endpoint (NEVER registered unless local simulation is active)
  if (options.localPaymentSimulator) {
    const simulator = options.localPaymentSimulator;
    typedApp.post(
      '/checkout/payments/local-sim/outcome',
      {
        preHandler: [options.guards.requireCustomerAuth],
        schema: {
          tags: ['Payments'],
          summary: '[LOCAL SIM ONLY] Set simulated payment outcome before calling /checkout/payments/verify',
          body: z
            .object({
              orderId: z.string().trim().min(1).max(120),
              outcome: z.enum(['PAID', 'FAILED', 'PENDING', 'USER_DROPPED']),
              message: z.string().trim().max(240).optional(),
            })
            .strict(),
          response: {
            200: createSuccessEnvelopeSchema(
              z.object({
                orderId: z.string(),
                orderNumber: z.string(),
                gatewayOrderRef: z.string(),
                simulatedOutcome: z.enum(['PAID', 'FAILED', 'PENDING', 'USER_DROPPED']),
              })
            ),
            401: ErrorEnvelopeSchema,
            404: ErrorEnvelopeSchema,
          },
        },
      },
      async (request, reply) => {
        const order = await options.orderRepo.findByIdForCustomer(
          request.body.orderId,
          request.customerAuth!.customer.id
        );
        if (!order) {
          throw new NotFoundError('Order was not found.');
        }

        const updated = simulator.setSimulatedOutcome({
          gatewayOrderRef: order.gatewayOrderRef,
          outcome: request.body.outcome,
          amountPaise: order.billing.finalPayablePaise,
          currency: order.billing.currency,
          message: request.body.message,
        });

        return reply.code(200).send(
          buildSuccessEnvelope({
            orderId: order.id,
            orderNumber: order.orderNumber,
            gatewayOrderRef: updated.gatewayOrderRef,
            simulatedOutcome: request.body.outcome,
          })
        );
      }
    );
  }

  // Encapsulated Cashfree webhook plugin preserving raw body bytes without affecting other routes
  await app.register(async (webhookApp) => {
    webhookApp.addContentTypeParser(
      'application/json',
      { parseAs: 'buffer' },
      (request: FastifyRequest, body: Buffer, done) => {
        const rawText = body.toString('utf8');
        request.rawWebhookBody = rawText;
        try {
          const parsed = rawText.length > 0 ? (JSON.parse(rawText) as unknown) : {};
          done(null, parsed);
        } catch {
          done(new ValidationError('Malformed JSON webhook body.'));
        }
      }
    );

    const typedWebhook = webhookApp.withTypeProvider<ZodTypeProvider>();
    typedWebhook.post(
      '/webhooks/cashfree',
      {
        schema: {
          tags: ['Webhooks'],
          summary: 'Receive and cryptographically verify signed Cashfree PG webhooks',
          response: {
            200: createSuccessEnvelopeSchema(WebhookAckSchema),
            400: ErrorEnvelopeSchema,
            401: ErrorEnvelopeSchema,
            404: ErrorEnvelopeSchema,
            422: ErrorEnvelopeSchema,
            503: ErrorEnvelopeSchema,
          },
        },
      },
      async (request, reply) => {
        const sigHeader =
          typeof request.headers['x-webhook-signature'] === 'string'
            ? request.headers['x-webhook-signature']
            : undefined;
        const tsHeader =
          typeof request.headers['x-webhook-timestamp'] === 'string'
            ? request.headers['x-webhook-timestamp']
            : undefined;

        const result = await service.processCashfreeWebhook({
          rawBody: request.rawWebhookBody ?? '',
          parsedBody: request.body,
          signatureHeader: sigHeader,
          timestampHeader: tsHeader,
        });

        request.log.info(
          {
            requestId: request.id,
            webhookDuplicate: result.duplicate,
            webhookProcessed: result.processed,
            orderId: result.orderId,
          },
          'Processed Cashfree webhook callback'
        );

        return reply.code(200).send(buildSuccessEnvelope(result));
      }
    );
  });
}
