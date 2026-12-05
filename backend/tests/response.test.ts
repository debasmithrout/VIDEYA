import { describe, expect, it } from 'vitest';
import {
  ConflictError,
  ForbiddenError,
  InternalServerError,
  NotFoundError,
  RateLimitError,
  UnauthorizedError,
  ValidationError,
} from '../src/utils/errors.js';
import { buildErrorEnvelope, buildSuccessEnvelope } from '../src/utils/response.js';

describe('Standard API response envelopes and error classes', () => {
  it('builds success envelope without meta when omitted', () => {
    const envelope = buildSuccessEnvelope({ ok: true });

    expect(envelope).toEqual({
      success: true,
      data: { ok: true },
      error: null,
    });
    expect('meta' in envelope).toBe(false);
  });

  it('builds success envelope with pagination meta when provided', () => {
    const envelope = buildSuccessEnvelope([{ id: '1' }], {
      page: 1,
      limit: 12,
      total: 40,
      total_pages: 4,
    });

    expect(envelope).toEqual({
      success: true,
      data: [{ id: '1' }],
      error: null,
      meta: {
        page: 1,
        limit: 12,
        total: 40,
        total_pages: 4,
      },
    });
  });

  it('builds standard error envelope', () => {
    const envelope = buildErrorEnvelope('VALIDATION_ERROR', 'Invalid payload', {
      field: 'email',
    });

    expect(envelope).toEqual({
      success: false,
      data: null,
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Invalid payload',
        details: { field: 'email' },
      },
    });
  });

  it('maps operational and internal error classes to expected codes and statuses', () => {
    expect(new ValidationError().statusCode).toBe(400);
    expect(new UnauthorizedError().statusCode).toBe(401);
    expect(new ForbiddenError().statusCode).toBe(403);
    expect(new NotFoundError().statusCode).toBe(404);
    expect(new ConflictError().statusCode).toBe(409);
    expect(new RateLimitError().statusCode).toBe(429);

    const internal = new InternalServerError();
    expect(internal.statusCode).toBe(500);
    expect(internal.isOperational).toBe(false);
  });
});
