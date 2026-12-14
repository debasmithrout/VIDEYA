/**
 * Operational error hierarchy for the Resend & MSG91 notification adapter.
 */
export class NotificationIntegrationError extends Error {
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

export class NotificationConfigurationError extends NotificationIntegrationError {
  constructor(
    message = 'Notification dispatcher provider is not configured.',
    details: unknown = null
  ) {
    // Matches OutboxRelayWorker's exact defer check: err.code === 'NOTIFICATION_SERVICE_UNCONFIGURED'
    super(503, 'NOTIFICATION_SERVICE_UNCONFIGURED', message, details);
  }
}

export class NotificationValidationError extends NotificationIntegrationError {
  constructor(message: string, details: unknown = null) {
    super(400, 'VALIDATION_ERROR', message, details);
  }
}

export class NotificationTimeoutError extends NotificationIntegrationError {
  constructor(message = 'Notification provider request timed out.', details: unknown = null) {
    super(504, 'NOTIFICATION_PROVIDER_TIMEOUT', message, details);
  }
}

export class NotificationProviderError extends NotificationIntegrationError {
  constructor(
    message: string,
    code: 'NOTIFICATION_PROVIDER_ERROR' | 'NOTIFICATION_PROVIDER_UNAVAILABLE' = 'NOTIFICATION_PROVIDER_ERROR',
    details: unknown = null
  ) {
    super(502, code, message, details);
  }
}
