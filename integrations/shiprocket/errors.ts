/**
 * Operational error hierarchy for the Shiprocket logistics adapter.
 * Matches backend AppError semantics (`statusCode`, `code`, `details`, `isOperational`).
 */
export class ShiprocketIntegrationError extends Error {
  public readonly statusCode: number;
  public readonly code: string;
  public readonly details: unknown;
  public readonly isOperational = true;

  constructor(statusCode: number, code: string, message: string, details: unknown = null) {
    super(message);
    this.name = new.target.name;
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

export class ShiprocketConfigurationError extends ShiprocketIntegrationError {
  constructor(
    message = 'Shipping & Shiprocket integration (integrations/shiprocket) is not configured yet.',
    code = 'SHIPPING_CONFIGURATION_UNAVAILABLE',
    details: unknown = null
  ) {
    super(503, code, message, details);
  }
}

export class ShiprocketValidationError extends ShiprocketIntegrationError {
  constructor(message: string, details: unknown = null) {
    super(400, 'VALIDATION_ERROR', message, details);
  }
}

export class ShiprocketTimeoutError extends ShiprocketIntegrationError {
  constructor(
    message = 'Shiprocket shipping provider request timed out.',
    details: unknown = null
  ) {
    super(504, 'SHIPPING_PROVIDER_TIMEOUT', message, details);
  }
}

export class ShiprocketProviderError extends ShiprocketIntegrationError {
  constructor(
    message: string,
    code: 'SHIPPING_PROVIDER_ERROR' | 'SHIPPING_PROVIDER_UNAVAILABLE' = 'SHIPPING_PROVIDER_ERROR',
    details: unknown = null
  ) {
    super(502, code, message, details);
  }
}
