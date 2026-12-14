/**
 * Operational error hierarchy for the Cloudinary media storage & verification adapter.
 */
export class CloudinaryIntegrationError extends Error {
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

export class CloudinaryConfigurationError extends CloudinaryIntegrationError {
  constructor(
    message = 'Media storage provider (integrations/cloudinary) is not configured yet.',
    details: unknown = null
  ) {
    super(503, 'MEDIA_STORAGE_UNCONFIGURED', message, details);
  }
}

export class CloudinaryValidationError extends CloudinaryIntegrationError {
  constructor(message: string, details: unknown = null) {
    super(400, 'VALIDATION_ERROR', message, details);
  }
}

export class CloudinaryTimeoutError extends CloudinaryIntegrationError {
  constructor(
    message = 'Cloudinary media API request timed out.',
    details: unknown = null
  ) {
    super(504, 'MEDIA_PROVIDER_TIMEOUT', message, details);
  }
}

export class CloudinaryProviderError extends CloudinaryIntegrationError {
  constructor(
    message: string,
    code: 'MEDIA_PROVIDER_ERROR' | 'MEDIA_PROVIDER_UNAVAILABLE' = 'MEDIA_PROVIDER_ERROR',
    details: unknown = null
  ) {
    super(502, code, message, details);
  }
}
