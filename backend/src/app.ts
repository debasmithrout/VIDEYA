import { randomUUID } from 'node:crypto';
import Fastify, { type FastifyInstance } from 'fastify';
import { serializerCompiler, validatorCompiler } from 'fastify-type-provider-zod';
import { loadEnv, type AppEnv } from './config/env.js';
import { registerErrorHandlers } from './middleware/errorHandler.js';
import { registerOpenApi } from './middleware/openapi.js';
import { registerSecurityPlugins } from './middleware/security.js';
import { registerApiRoutes } from './routes/index.js';

const SAFE_REQUEST_ID_RE = /^[A-Za-z0-9._-]{1,64}$/;

export interface BuildAppOptions {
  env?: AppEnv;
  logger?: boolean;
  enableOpenApi?: boolean;
}

/**
 * Builds and configures the Fastify application without binding a network port.
 * Safe to import directly in Vitest integration tests using `app.inject()`.
 */
export async function buildApp(options: BuildAppOptions = {}): Promise<FastifyInstance> {
  const env = options.env ?? loadEnv();
  const openApiEnabled = options.enableOpenApi ?? env.enableOpenApi;

  const app = Fastify({
    trustProxy: env.trustProxy,
    bodyLimit: env.bodyLimitBytes,
    genReqId: (req) => {
      const incoming = req.headers['x-request-id'];
      if (typeof incoming === 'string' && SAFE_REQUEST_ID_RE.test(incoming)) {
        return incoming;
      }
      return randomUUID();
    },
    logger:
      options.logger === false
        ? false
        : {
            level: env.logLevel,
            redact: {
              paths: [
                'req.headers.authorization',
                'req.headers.cookie',
                'req.headers["x-webhook-signature"]',
                'res.headers["set-cookie"]',
                '*.password',
                '*.passwordHash',
                '*.token',
                '*.accessToken',
                '*.refreshToken',
                '*.secret',
                '*.apiKey',
                '*.serviceRoleKey',
              ],
              censor: '[REDACTED]',
            },
          },
  });

  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);

  await registerSecurityPlugins(app, env, { allowSwaggerCsp: openApiEnabled });

  if (openApiEnabled) {
    await registerOpenApi(app, env);
  }

  registerErrorHandlers(app, env);
  await registerApiRoutes(app, env);

  return app;
}
