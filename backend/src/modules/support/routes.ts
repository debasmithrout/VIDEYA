import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import type { AppEnv } from '../../config/env.js';
import {
  buildSuccessEnvelope,
  createSuccessEnvelopeSchema,
  ErrorEnvelopeSchema,
} from '../../utils/response.js';
import type { NotificationDispatcherPort } from '../auth/ports.js';
import type { SupportTicketRepositoryPort } from './ports.js';
import { SupportService } from './service.js';
import {
  CreateSupportTicketBodySchema,
  SupportTicketResponseDataSchema,
} from './validators.js';

export interface SupportRoutesOptions {
  env: AppEnv;
  notifications?: NotificationDispatcherPort;
  supportRepo?: SupportTicketRepositoryPort;
}

/**
 * Registers public customer support ticket endpoint under `/api/v1/support/tickets`.
 * Strictly rate-limited, Zod-validated, and header-injection safe.
 */
export async function supportRoutes(
  app: FastifyInstance,
  options: SupportRoutesOptions
): Promise<void> {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();
  const service = new SupportService(
    options.env,
    options.notifications,
    app.log,
    options.supportRepo
  );

  typedApp.post(
    '/support/tickets',
    {
      config: {
        rateLimit: {
          max: Math.min(options.env.rateLimitMax, 5),
          timeWindow: options.env.rateLimitWindowMs,
        },
      },
      schema: {
        tags: ['Customer Support'],
        summary: 'Submit a customer support ticket and send acknowledgement + internal alert',
        body: CreateSupportTicketBodySchema,
        response: {
          201: createSuccessEnvelopeSchema(SupportTicketResponseDataSchema),
          400: ErrorEnvelopeSchema,
          429: ErrorEnvelopeSchema,
        },
      },
    },
    async (request, reply) => {
      const result = await service.submitTicket(request.body);
      return reply.code(201).send(buildSuccessEnvelope(result));
    }
  );
}
