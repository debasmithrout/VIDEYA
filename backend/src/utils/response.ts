import type { FastifyReply } from 'fastify';
import { z } from 'zod';
import type { ErrorDetails } from './errors.js';

export type PaginationMeta = {
  page: number;
  limit: number;
  total: number;
  total_pages: number;
};

export interface ApiErrorBody {
  code: string;
  message: string;
  details: ErrorDetails;
}

export interface ApiSuccessEnvelope<T> {
  success: true;
  data: T;
  error: null;
  meta?: PaginationMeta | Record<string, unknown>;
}

export interface ApiErrorEnvelope {
  success: false;
  data: null;
  error: ApiErrorBody;
}

export type ApiEnvelope<T> = ApiSuccessEnvelope<T> | ApiErrorEnvelope;

export const PaginationMetaSchema = z.object({
  page: z.number().int().min(1),
  limit: z.number().int().min(1),
  total: z.number().int().min(0),
  total_pages: z.number().int().min(0),
});

export const ApiErrorBodySchema = z.object({
  code: z.string(),
  message: z.string(),
  details: z.union([z.record(z.unknown()), z.array(z.unknown()), z.null()]),
});

export const ErrorEnvelopeSchema = z.object({
  success: z.literal(false),
  data: z.null(),
  error: ApiErrorBodySchema,
});

/**
 * Builds a reusable Zod success envelope schema for Fastify OpenAPI & response serialization.
 */
export function createSuccessEnvelopeSchema<T extends z.ZodTypeAny>(dataSchema: T) {
  return z.object({
    success: z.literal(true),
    data: dataSchema,
    error: z.null(),
    meta: z.union([PaginationMetaSchema, z.record(z.unknown())]).optional(),
  });
}

export function buildSuccessEnvelope<T>(
  data: T,
  meta?: PaginationMeta | Record<string, unknown>
): ApiSuccessEnvelope<T> {
  if (meta !== undefined) {
    return {
      success: true,
      data,
      error: null,
      meta,
    };
  }
  return {
    success: true,
    data,
    error: null,
  };
}

export function buildErrorEnvelope(
  code: string,
  message: string,
  details: ErrorDetails = null
): ApiErrorEnvelope {
  return {
    success: false,
    data: null,
    error: {
      code,
      message,
      details,
    },
  };
}

export function sendSuccess<T>(
  reply: FastifyReply,
  data: T,
  statusCode = 200,
  meta?: PaginationMeta | Record<string, unknown>
): FastifyReply {
  return reply.code(statusCode).send(buildSuccessEnvelope(data, meta));
}

export function sendError(
  reply: FastifyReply,
  statusCode: number,
  code: string,
  message: string,
  details: ErrorDetails = null
): FastifyReply {
  return reply.code(statusCode).send(buildErrorEnvelope(code, message, details));
}
