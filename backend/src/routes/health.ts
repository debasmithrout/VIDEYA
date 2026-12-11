import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import type { AppEnv } from '../config/env.js';
import { getApplicationHealth } from '../services/healthService.js';
import {
  buildSuccessEnvelope,
  createSuccessEnvelopeSchema,
  ErrorEnvelopeSchema,
} from '../utils/response.js';

const HealthDataSchema = z.object({
  status: z.literal('ok'),
  service: z.literal('@videya/backend'),
  version: z.string(),
  environment: z.enum(['development', 'test', 'production']),
  uptimeSeconds: z.number().int().nonnegative(),
  timestamp: z.string(),
  dependencies: z.object({
    database: z.enum(['not_configured', 'configured']),
    auth: z.enum(['not_configured', 'configured']),
  }),
});

const HealthResponseSchema = createSuccessEnvelopeSchema(HealthDataSchema);

/**
 * Registers the `GET /api/v1/health` application health endpoint.
 */
export async function healthRoutes(app: FastifyInstance, options: { env: AppEnv }): Promise<void> {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();

  typedApp.get(
    '/health',
    {
      schema: {
        tags: ['System'],
        summary: 'Application foundation health check',
        description:
          'Reports backend application liveness separately from unconfigured external dependencies.',
        response: {
          200: HealthResponseSchema,
          429: ErrorEnvelopeSchema,
          500: ErrorEnvelopeSchema,
        },
      },
    },
    async (_request, reply) => {
      const report = getApplicationHealth(options.env);
      return reply.code(200).send(buildSuccessEnvelope(report));
    }
  );
}
