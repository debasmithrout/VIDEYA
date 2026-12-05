import swagger from '@fastify/swagger';
import swaggerUi from '@fastify/swagger-ui';
import type { FastifyInstance } from 'fastify';
import { jsonSchemaTransform } from 'fastify-type-provider-zod';
import type { AppEnv } from '../config/env.js';

/**
 * Registers OpenAPI 3.0 specification and Swagger UI under `<apiPrefix>/docs`.
 * Only currently implemented endpoints are documented.
 */
export async function registerOpenApi(app: FastifyInstance, env: AppEnv): Promise<void> {
  await app.register(swagger, {
    openapi: {
      openapi: '3.0.3',
      info: {
        title: 'VIDEYA Backend API',
        version: '0.1.0',
        description:
          'VIDEYA e-commerce backend REST API foundation. Business domain endpoints will be documented incrementally as each phase is implemented.',
      },
      servers: [
        {
          url: `http://localhost:${env.port}`,
          description: 'Local development server',
        },
      ],
      tags: [
        {
          name: 'System',
          description: 'Application foundation and operational health endpoints',
        },
      ],
    },
    transform: jsonSchemaTransform,
  });

  await app.register(swaggerUi, {
    routePrefix: `${env.apiPrefix}/docs`,
    uiConfig: {
      docExpansion: 'list',
      deepLinking: false,
    },
  });
}
