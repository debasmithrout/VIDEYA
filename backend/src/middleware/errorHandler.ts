import '@fastify/rate-limit';
import type { FastifyError, FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import {
  hasZodFastifySchemaValidationErrors,
  isResponseSerializationError,
} from 'fastify-type-provider-zod';
import { ZodError } from 'zod';
import type { AppEnv } from '../config/env.js';
import { AppError } from '../utils/errors.js';
import { sendError } from '../utils/response.js';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Registers centralized error and 404 handlers matching the standard VIDEYA ApiEnvelope.
 */
export function registerErrorHandlers(app: FastifyInstance, env: AppEnv): void {
  app.setNotFoundHandler(
    {
      preHandler: app.rateLimit(),
    },
    (request: FastifyRequest, reply: FastifyReply) => {
      return sendError(
        reply,
        404,
        'NOT_FOUND',
        `Route ${request.method} ${request.url} was not found.`,
        null
      );
    }
  );

  app.setErrorHandler((error: FastifyError | Error, request: FastifyRequest, reply: FastifyReply) => {
    if (hasZodFastifySchemaValidationErrors(error)) {
      const issues = error.validation.map((item) => {
        const params = isRecord(item.params) ? item.params : undefined;
        const issue = params && isRecord(params.issue) ? params.issue : undefined;
        return {
          path: item.instancePath || '/',
          message: item.message ?? 'Invalid input',
          code: typeof issue?.code === 'string' ? issue.code : 'invalid_value',
        };
      });

      request.log.warn({ requestId: request.id, issues }, 'Request validation failed');
      return sendError(reply, 400, 'VALIDATION_ERROR', 'Request validation failed.', {
        issues,
      });
    }

    if (error instanceof ZodError) {
      const issues = error.issues.map((item) => ({
        path: `/${item.path.join('/')}`,
        message: item.message,
        code: item.code,
      }));

      request.log.warn({ requestId: request.id, issues }, 'Request validation failed');
      return sendError(reply, 400, 'VALIDATION_ERROR', 'Request validation failed.', {
        issues,
      });
    }

    if (isResponseSerializationError(error)) {
      request.log.error({ err: error, requestId: request.id }, 'Response serialization mismatch');
      return sendError(
        reply,
        500,
        'INTERNAL_SERVER_ERROR',
        'An unexpected server error occurred.',
        null
      );
    }

    if (error instanceof AppError) {
      if (error.statusCode >= 500) {
        request.log.error({ err: error, requestId: request.id }, error.message);
      } else {
        request.log.warn(
          { requestId: request.id, code: error.code, statusCode: error.statusCode },
          error.message
        );
      }

      const safeMessage =
        env.nodeEnv === 'production' && error.statusCode >= 500
          ? 'An unexpected server error occurred.'
          : error.message;

      return sendError(
        reply,
        error.statusCode,
        error.code,
        safeMessage,
        env.nodeEnv === 'production' && error.statusCode >= 500 ? null : error.details
      );
    }

    if (
      isRecord(error) &&
      error.isOperational === true &&
      typeof error.statusCode === 'number' &&
      typeof error.code === 'string'
    ) {
      const opStatus = error.statusCode;
      const opCode = error.code;
      if (opStatus >= 500) {
        request.log.error({ err: error, requestId: request.id }, error.message);
      } else {
        request.log.warn({ requestId: request.id, code: opCode, statusCode: opStatus }, error.message);
      }
      const safeMessage =
        env.nodeEnv === 'production' && opStatus >= 500
          ? 'An unexpected server error occurred.'
          : error.message;
      const opDetails =
        env.nodeEnv === 'production' && opStatus >= 500
          ? null
          : isRecord(error.details) || Array.isArray(error.details)
            ? error.details
            : null;
      return sendError(reply, opStatus, opCode, safeMessage, opDetails);
    }

    const fastifyErr = error as FastifyError;
    const statusCode = typeof fastifyErr.statusCode === 'number' ? fastifyErr.statusCode : 500;

    if (statusCode === 429) {
      return sendError(
        reply,
        429,
        'RATE_LIMITED',
        fastifyErr.message || 'Too many requests. Please try again later.',
        null
      );
    }

    if (statusCode === 413) {
      return sendError(
        reply,
        413,
        'PAYLOAD_TOO_LARGE',
        'Request payload exceeds maximum allowed size.',
        null
      );
    }

    if (statusCode === 400) {
      return sendError(
        reply,
        400,
        'BAD_REQUEST',
        fastifyErr.message || 'Malformed request payload.',
        null
      );
    }

    request.log.error({ err: error, requestId: request.id }, 'Unhandled server error');

    return sendError(
      reply,
      statusCode >= 400 && statusCode < 600 ? statusCode : 500,
      'INTERNAL_SERVER_ERROR',
      env.nodeEnv === 'production'
        ? 'An unexpected server error occurred.'
        : error.message || 'An unexpected server error occurred.',
      null
    );
  });
}
