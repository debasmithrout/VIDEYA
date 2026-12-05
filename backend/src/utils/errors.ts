export type ErrorDetails = Record<string, unknown> | unknown[] | null;

/**
 * Base operational error class mapped to the standard VIDEYA API error envelope.
 */
export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: string;
  public readonly details: ErrorDetails;
  public readonly isOperational: boolean;

  constructor(options: {
    statusCode: number;
    code: string;
    message: string;
    details?: ErrorDetails;
    isOperational?: boolean;
  }) {
    super(options.message);
    this.name = new.target.name;
    this.statusCode = options.statusCode;
    this.code = options.code;
    this.details = options.details ?? null;
    this.isOperational = options.isOperational ?? true;
    Error.captureStackTrace?.(this, new.target);
  }
}

export class ValidationError extends AppError {
  constructor(message = 'Request validation failed.', details: ErrorDetails = null) {
    super({
      statusCode: 400,
      code: 'VALIDATION_ERROR',
      message,
      details,
    });
  }
}

export class UnauthorizedError extends AppError {
  constructor(message = 'Authentication is required.', details: ErrorDetails = null) {
    super({
      statusCode: 401,
      code: 'UNAUTHORIZED',
      message,
      details,
    });
  }
}

export class ForbiddenError extends AppError {
  constructor(
    message = 'You do not have permission to perform this action.',
    code = 'FORBIDDEN_ROLE',
    details: ErrorDetails = null
  ) {
    super({
      statusCode: 403,
      code,
      message,
      details,
    });
  }
}

export class NotFoundError extends AppError {
  constructor(message = 'Requested resource was not found.', details: ErrorDetails = null) {
    super({
      statusCode: 404,
      code: 'NOT_FOUND',
      message,
      details,
    });
  }
}

export class ConflictError extends AppError {
  constructor(
    message = 'Resource conflict detected.',
    code = 'CONFLICT',
    details: ErrorDetails = null
  ) {
    super({
      statusCode: 409,
      code,
      message,
      details,
    });
  }
}

export class RateLimitError extends AppError {
  constructor(message = 'Too many requests. Please try again later.', details: ErrorDetails = null) {
    super({
      statusCode: 429,
      code: 'RATE_LIMITED',
      message,
      details,
    });
  }
}

export class InternalServerError extends AppError {
  constructor(message = 'An unexpected server error occurred.') {
    super({
      statusCode: 500,
      code: 'INTERNAL_SERVER_ERROR',
      message,
      details: null,
      isOperational: false,
    });
  }
}
