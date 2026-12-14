export {
  NotificationIntegrationError,
  NotificationConfigurationError,
  NotificationValidationError,
  NotificationTimeoutError,
  NotificationProviderError,
} from './errors.ts';

export {
  ResendMsg91NotificationAdapter,
  createNotificationsAdapterFromEnv,
} from './client.ts';

export type {
  CustomerContactInfo,
  CustomerContactResolver,
  NotificationDispatcherPort,
  NotificationLogger,
  NotificationConfig,
  NotificationAdapterOptions,
} from './types.ts';
