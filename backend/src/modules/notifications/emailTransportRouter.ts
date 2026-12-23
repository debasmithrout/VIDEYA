import type { FastifyBaseLogger } from 'fastify';
import type { Transporter } from 'nodemailer';
import type { AppEnv } from '../../config/env.js';
import { ServiceUnavailableError } from '../../utils/errors.js';
import type { TransactionalEmailPayload, TransactionalEmailResult } from '../auth/ports.js';
import { isMailpitConfigured, sendMailpitTransactionalEmail } from './mailpitTransport.js';
import { isResendDirectConfigured, sendResendTransactionalEmail } from './resendTransport.js';
import { isSmtpConfigured, sendSmtpTransactionalEmail } from './smtpTransport.js';

export interface EmailRouterOptions {
  fetchImpl?: typeof fetch;
  transporter?: Transporter;
  logger?: FastifyBaseLogger;
  maxIdempotentRetries?: number;
}

export function isEmailTransportConfigured(env: AppEnv): boolean {
  const provider = env.notifications.emailProvider;
  if (provider === 'mock') return true;
  if (provider === 'mailpit') return isMailpitConfigured(env);
  if (provider === 'smtp') return isSmtpConfigured(env);
  if (provider === 'resend') return isResendDirectConfigured(env);
  return false;
}

/**
 * Single provider-independent transactional email dispatch point.
 * Routes strictly to ONE configured provider (`smtp`, `resend`, or `mock`) —
 * never simultaneously delivers the same event through multiple providers.
 */
export async function sendTransactionalEmailViaConfiguredProvider(
  env: AppEnv,
  payload: TransactionalEmailPayload,
  options: EmailRouterOptions = {}
): Promise<TransactionalEmailResult> {
  const provider = env.notifications.emailProvider;

  if (provider === 'mock') {
    return {
      provider: 'mock',
      messageId: `mock-${payload.idempotencyKey?.trim() || Date.now()}`,
      delivered: true,
    };
  }

  if (provider === 'mailpit') {
    return sendMailpitTransactionalEmail(env, payload, {
      transporter: options.transporter,
      logger: options.logger,
    });
  }

  if (provider === 'smtp') {
    return sendSmtpTransactionalEmail(env, payload, {
      transporter: options.transporter,
      logger: options.logger,
    });
  }

  if (provider === 'resend') {
    return sendResendTransactionalEmail(env, payload, {
      fetchImpl: options.fetchImpl,
      logger: options.logger,
      maxIdempotentRetries: options.maxIdempotentRetries,
    });
  }

  throw new ServiceUnavailableError(
    'Transactional email provider is disabled (EMAIL_PROVIDER=disabled).',
    'NOTIFICATION_SERVICE_UNCONFIGURED'
  );
}
