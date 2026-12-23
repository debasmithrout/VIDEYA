import type { FastifyBaseLogger } from 'fastify';
import nodemailer, { type Transporter } from 'nodemailer';
import type { AppEnv } from '../../config/env.js';
import { isLocalMailpitActive } from '../../config/env.js';
import {
  BadGatewayError,
  ForbiddenError,
  GatewayTimeoutError,
  ServiceUnavailableError,
  ValidationError,
} from '../../utils/errors.js';
import type { TransactionalEmailPayload, TransactionalEmailResult } from '../auth/ports.js';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const CRLF_RE = /[\r\n]/;
const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '::1', '[::1]']);

export interface MailpitTransportOptions {
  transporter?: Transporter;
  logger?: FastifyBaseLogger;
}

function assertNoHeaderInjection(value: string, field: string): void {
  if (CRLF_RE.test(value)) {
    throw new ValidationError(`Invalid header characters detected in "${field}".`, { field });
  }
}

export function isMailpitConfigured(env: AppEnv): boolean {
  if (!isLocalMailpitActive(env)) return false;
  const host = env.notifications.mailpit.host.trim().toLowerCase();
  return LOOPBACK_HOSTS.has(host) && env.notifications.mailpit.port > 0;
}

export function buildMailpitTransporter(env: AppEnv): Transporter {
  const m = env.notifications.mailpit;
  const host = m.host.trim().toLowerCase();
  if (!LOOPBACK_HOSTS.has(host)) {
    throw new ForbiddenError(
      'Local Mailpit SMTP transport refuses non-loopback hosts.',
      'MAILPIT_NON_LOOPBACK_FORBIDDEN'
    );
  }
  const timeoutMs = env.notifications.emailTimeoutMs || 10_000;

  return nodemailer.createTransport({
    host: m.host,
    port: m.port,
    secure: false,
    ignoreTLS: true,
    connectionTimeout: timeoutMs,
    greetingTimeout: timeoutMs,
    socketTimeout: timeoutMs,
  });
}

/**
 * Local-only SMTP transport targeting the existing Mailpit instance.
 * Completely isolated from external SMTP (`smtp.gmail.com`) and Resend.
 * Never activates in production and never accepts non-loopback hosts.
 */
export async function sendMailpitTransactionalEmail(
  env: AppEnv,
  payload: TransactionalEmailPayload,
  options: MailpitTransportOptions = {}
): Promise<TransactionalEmailResult> {
  if (env.nodeEnv === 'production') {
    throw new ForbiddenError(
      'Local Mailpit SMTP transport is strictly prohibited in production.',
      'MAILPIT_FORBIDDEN_IN_PRODUCTION'
    );
  }

  if (!isMailpitConfigured(env)) {
    throw new ServiceUnavailableError(
      'Local Mailpit SMTP transport is disabled (LOCAL_MAILPIT_SMTP_ENABLED=false).',
      'MAILPIT_DISABLED'
    );
  }

  const m = env.notifications.mailpit;
  const host = m.host.trim().toLowerCase();
  if (!LOOPBACK_HOSTS.has(host)) {
    throw new ForbiddenError(
      'Local Mailpit SMTP transport refuses non-loopback hosts.',
      'MAILPIT_NON_LOOPBACK_FORBIDDEN'
    );
  }

  const to = payload.to.trim();
  assertNoHeaderInjection(to, 'to');
  if (!EMAIL_RE.test(to)) {
    throw new ValidationError('Recipient email address is invalid.', { field: 'to' });
  }

  const subject = payload.subject.trim();
  assertNoHeaderInjection(subject, 'subject');
  if (!subject || !payload.text.trim() || !payload.html.trim()) {
    throw new ValidationError('Transactional email requires non-empty subject, text, and html.');
  }

  const fromEmail = m.fromEmail.trim();
  const fromName = m.fromName.trim();
  assertNoHeaderInjection(fromEmail, 'fromEmail');
  assertNoHeaderInjection(fromName, 'fromName');

  const replyTo = (payload.replyTo ?? env.notifications.supportEmail)?.trim();
  if (replyTo) {
    assertNoHeaderInjection(replyTo, 'replyTo');
    if (!EMAIL_RE.test(replyTo)) {
      throw new ValidationError('Reply-To email address is invalid.', { field: 'replyTo' });
    }
  }

  const transporter = options.transporter ?? buildMailpitTransporter(env);
  const startedAt = Date.now();

  try {
    const info = await transporter.sendMail({
      from: fromName ? `"${fromName}" <${fromEmail}>` : fromEmail,
      to,
      replyTo: replyTo || undefined,
      subject,
      text: payload.text,
      html: payload.html,
      attachments:
        payload.attachments && payload.attachments.length > 0
          ? payload.attachments.map((att) => ({
              filename: att.filename,
              content: Buffer.from(att.contentBase64, 'base64'),
              contentType: att.contentType,
            }))
          : undefined,
      headers: {
        'X-VIDEYA-Local-Mailpit': 'true',
        ...(payload.idempotencyKey
          ? { 'X-VIDEYA-Idempotency-Key': payload.idempotencyKey.trim() }
          : {}),
      },
    });

    options.logger?.info(
      {
        provider: 'mailpit',
        host: m.host,
        port: m.port,
        acceptedCount: Array.isArray(info.accepted) ? info.accepted.length : 1,
        hasMessageId: Boolean(info.messageId),
        attachmentCount: payload.attachments?.length ?? 0,
        durationMs: Date.now() - startedAt,
      },
      'Transactional email captured in local Mailpit'
    );

    return {
      provider: 'mailpit',
      messageId: info.messageId || `mailpit-${Date.now()}`,
      delivered: true,
    };
  } catch (err) {
    if (
      err instanceof ValidationError ||
      err instanceof ForbiddenError ||
      err instanceof ServiceUnavailableError
    ) {
      throw err;
    }
    const rec = (typeof err === 'object' && err !== null ? err : {}) as { code?: string };
    if (rec.code === 'ETIMEDOUT' || rec.code === 'ESOCKET') {
      throw new GatewayTimeoutError(
        'Local Mailpit SMTP request timed out.',
        'MAILPIT_TIMEOUT'
      );
    }
    throw new BadGatewayError(
      'Unable to deliver email to local Mailpit SMTP relay.',
      'MAILPIT_UNAVAILABLE'
    );
  }
}
