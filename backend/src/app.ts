import { randomUUID } from 'node:crypto';
import cookie from '@fastify/cookie';
import Fastify, { type FastifyInstance } from 'fastify';
import { serializerCompiler, validatorCompiler } from 'fastify-type-provider-zod';
import { loadEnv, type AppEnv } from './config/env.js';
import { registerErrorHandlers } from './middleware/errorHandler.js';
import { registerOpenApi } from './middleware/openapi.js';
import { registerSecurityPlugins } from './middleware/security.js';
import type { AuthModuleDependencies } from './modules/auth/ports.js';
import {
  registerApiRoutes,
  type Phase3Dependencies,
  type Phase4Dependencies,
  type Phase5Dependencies,
  type Phase6Dependencies,
} from './routes/index.js';

const SAFE_REQUEST_ID_RE = /^[A-Za-z0-9._-]{1,64}$/;

export interface BuildAppOptions {
  env?: AppEnv;
  logger?: boolean;
  enableOpenApi?: boolean;
  authDependencies?: Partial<AuthModuleDependencies>;
  phase3Dependencies?: Partial<Phase3Dependencies>;
  phase4Dependencies?: Partial<Phase4Dependencies>;
  phase5Dependencies?: Partial<Phase5Dependencies>;
  phase6Dependencies?: Partial<Phase6Dependencies>;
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
                '*.newPassword',
                '*.passwordHash',
                '*.token',
                '*.accessToken',
                '*.refreshToken',
                '*.recoveryToken',
                '*.inviteToken',
                '*.verificationCode',
                '*.otpCode',
                '*.secret',
                '*.cookieSecret',
                '*.otpHashSecret',
                '*.apiKey',
                '*.serviceRoleKey',
                '*.secretKey',
                '*.webhookSecret',
                '*.paymentSessionId',
                'req.headers["x-client-secret"]',
                'req.headers["x-client-id"]',
                'req.headers["x-webhook-signature"]',
                'req.headers["x-api-key"]',
                'req.headers["x-shiprocket-signature"]',
                '*.apiSecret',
              ],
              censor: '[REDACTED]',
            },
          },
  });

  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);

  await app.register(cookie);
  await registerSecurityPlugins(app, env, { allowSwaggerCsp: openApiEnabled });

  if (openApiEnabled) {
    await registerOpenApi(app, env);
  }

  registerErrorHandlers(app, env);
  await registerApiRoutes(app, env, {
    authDependencies: options.authDependencies,
    phase3Dependencies: options.phase3Dependencies,
    phase4Dependencies: options.phase4Dependencies,
    phase5Dependencies: options.phase5Dependencies,
    phase6Dependencies: options.phase6Dependencies,
  });

  return app;
}
