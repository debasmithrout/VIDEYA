import type { FastifyInstance } from 'fastify';
import type { AppEnv } from '../config/env.js';
import { healthRoutes } from './health.js';

/**
 * Registers all versioned API routes under `<apiPrefix>` (default `/api/v1`).
 */
export async function registerApiRoutes(app: FastifyInstance, env: AppEnv): Promise<void> {
  await app.register(
    async (v1App) => {
      await v1App.register(healthRoutes, { env });
    },
    { prefix: env.apiPrefix }
  );
}
