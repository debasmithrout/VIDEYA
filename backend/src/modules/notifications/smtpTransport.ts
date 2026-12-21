import type { FastifyBaseLogger } from 'fastify';
import nodemailer, { type Transporter } from 'nodemailer';
import type { AppEnv } from '../../config/env.js';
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

export interface SmtpTransportOptions {
  transporter?: Transporter;
  logger?: FastifyBaseLogger;
}

export function isSmtpConfigured(env: AppEnv): boolean {
  const s = env.notifications.smtp;
  return Boolean(s.host && s.user && s.password && s.fromEmail && s.configured);
}

function assertNoHeaderInjection(value: string, field: string): void {
  if (CRLF_RE.test(value)) {
    throw new ValidationError(`Invalid header characters detected in "${field}".`, { field });
  }
}

export function buildSmtpTransporter(env: AppEnv): Transporter {
  const s = env.notifications.smtp;
  const timeoutMs = env.notifications.emailTimeoutMs || 15_000;

  return nodemailer.createTransport({
    host: s.host,
    port: s.port,
    secure: s.secure,
    requireTLS: s.requireTls,
    auth: {
      user: s.user,
      pass: s.password,
    },
    tls: {
      rejectUnauthorized: true,
    },
    connectionTimeout: timeoutMs,
    greetingTimeout: timeoutMs,
    socketTimeout: timeoutMs,
  });
}

function normalizeSmtpError(err: unknown): Error {
  const rec = (typeof err === 'object' && err !== null ? err : {}) as {
    code?: string;
    responseCode?: number;
    message?: string;
  };
  const code = rec.code ?? '';
  const responseCode = rec.responseCode;

  if (code === 'ETIMEDOUT' || code === 'ESOCKET') {
    return new GatewayTimeoutError(
      'SMTP email provider request timed out.',
      'NOTIFICATION_PROVIDER_TIMEOUT'
    );
  }
  if (code === 'EAUTH' || responseCode === 535 || responseCode === 534) {
    return new BadGatewayError(
      'SMTP authentication failed. Verify Google App Password configuration.',
      'SMTP_AUTH_FAILED'
    );
  }
  if (code === 'ECONNECTION' || code === 'ECONNREFUSED' || code === 'ENOTFOUND') {
    return new BadGatewayError(
      'Unable to connect to SMTP email server.',
      'NOTIFICATION_PROVIDER_UNAVAILABLE'
    );
  }
  if (responseCode && responseCode >= 400 && responseCode < 500) {
    return new ServiceUnavailableError(
      `SMTP temporary rejection (${responseCode}).`,
      'NOTIFICATION_PROVIDER_TEMP_REJECTED'
    );
  }
  if (responseCode && responseCode >= 500) {
    return new BadGatewayError(
      `SMTP permanent rejection (${responseCode}).`,
      'NOTIFICATION_PROVIDER_REJECTED'
    );
  }
  return new BadGatewayError(
    'SMTP email delivery failed.',
    'NOTIFICATION_PROVIDER_ERROR'
  );
}

/**
 * Dispatches transactional HTML+text emails (with optional PDF attachments) via SMTP
 * (e.g., Google SMTP STARTTLS port 587 or implicit TLS port 465).
 * Enforces explicit `EMAIL_LIVE_SEND_ENABLED=true`, strict recipient allowlisting in non-production,
 * certificate validation (`rejectUnauthorized: true`), and header-injection protection.
 * Never logs SMTP passwords, App Passwords, raw OTPs, or HTML email bodies.
 */
export async function sendSmtpTransactionalEmail(
  env: AppEnv,
  payload: TransactionalEmailPayload,
  options: SmtpTransportOptions = {}
): Promise<TransactionalEmailResult> {
  if (!isSmtpConfigured(env)) {
    throw new ServiceUnavailableError(
      'SMTP email credentials (SMTP_HOST, SMTP_USER, SMTP_PASSWORD, SMTP_FROM_EMAIL) are not configured.',
      'NOTIFICATION_SERVICE_UNCONFIGURED'
    );
  }

  if (!env.notifications.emailLiveSendEnabled) {
    throw new ServiceUnavailableError(
      'Live SMTP email delivery is disabled (EMAIL_LIVE_SEND_ENABLED=false).',
      'EMAIL_LIVE_SEND_DISABLED'
    );
  }

  const to = payload.to.trim();
  assertNoHeaderInjection(to, 'to');
  if (!EMAIL_RE.test(to)) {
    throw new ValidationError('Recipient email address is invalid.', { field: 'to' });
  }

  const allowlist = env.notifications.emailAllowedRecipients;
  if (env.nodeEnv !== 'production' && allowlist.length === 0) {
    throw new ForbiddenError(
      'SMTP live sending in non-production requires EMAIL_ALLOWED_RECIPIENTS to be configured.',
      'EMAIL_ALLOWLIST_REQUIRED'
    );
  }
  if (allowlist.length > 0 && !allowlist.includes(to.toLowerCase())) {
    throw new ForbiddenError(
      'Recipient email address is not in EMAIL_ALLOWED_RECIPIENTS.',
      'EMAIL_RECIPIENT_NOT_ALLOWED'
    );
  }

  const subject = payload.subject.trim();
  assertNoHeaderInjection(subject, 'subject');
  if (!subject || !payload.text.trim() || !payload.html.trim()) {
    throw new ValidationError('Transactional email requires non-empty subject, text, and html.');
  }

  const s = env.notifications.smtp;
  const fromEmail = s.fromEmail!.trim();
  const fromName = s.fromName.trim();
  assertNoHeaderInjection(fromEmail, 'fromEmail');
  assertNoHeaderInjection(fromName, 'fromName');

  const replyTo = (payload.replyTo ?? env.notifications.supportEmail)?.trim();
  if (replyTo) {
    assertNoHeaderInjection(replyTo, 'replyTo');
    if (!EMAIL_RE.test(replyTo)) {
      throw new ValidationError('Reply-To email address is invalid.', { field: 'replyTo' });
    }
  }

  const transporter = options.transporter ?? buildSmtpTransporter(env);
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
      headers: payload.idempotencyKey
        ? { 'X-VIDEYA-Idempotency-Key': payload.idempotencyKey.trim() }
        : undefined,
    });

    if (Array.isArray(info.rejected) && info.rejected.length > 0) {
      throw new BadGatewayError(
        'SMTP server rejected recipient address.',
        'NOTIFICATION_PROVIDER_REJECTED'
      );
    }

    options.logger?.info(
      {
        provider: 'smtp',
        acceptedCount: Array.isArray(info.accepted) ? info.accepted.length : 1,
        hasMessageId: Boolean(info.messageId),
        durationMs: Date.now() - startedAt,
      },
      'SMTP transactional email accepted by server'
    );

    return {
      provider: 'smtp',
      messageId: info.messageId || `smtp-${Date.now()}`,
      delivered: true,
    };
  } catch (err) {
    if (
      err instanceof ValidationError ||
      err instanceof ForbiddenError ||
      err instanceof BadGatewayError ||
      err instanceof GatewayTimeoutError ||
      err instanceof ServiceUnavailableError
    ) {
      throw err;
    }
    const normalized = normalizeSmtpError(err);
    options.logger?.warn(
      {
        provider: 'smtp',
        errorCode: (normalized as { code?: string }).code ?? 'SMTP_ERROR',
        durationMs: Date.now() - startedAt,
      },
      'SMTP transactional email attempt failed'
    );
    throw normalized;
  }
}
