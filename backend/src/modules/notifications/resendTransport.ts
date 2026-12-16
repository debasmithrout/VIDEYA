import type { FastifyBaseLogger } from 'fastify';
import type { AppEnv } from '../../config/env.js';
import {
  BadGatewayError,
  GatewayTimeoutError,
  ServiceUnavailableError,
  ValidationError,
} from '../../utils/errors.js';
import type {
  TransactionalEmailPayload,
  TransactionalEmailResult,
} from '../auth/ports.js';

const PLACEHOLDER_RE = /^(your-|placeholder|example|changeme)/i;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DEFAULT_RESEND_BASE_URL = 'https://api.resend.com';
const DEFAULT_TIMEOUT_MS = 8000;

interface ResendSendResponse {
  id?: string;
}

export interface ResendHttpOptions {
  fetchImpl?: typeof fetch;
  logger?: FastifyBaseLogger;
  maxIdempotentRetries?: number;
}

function cleanCred(value: string | undefined): string | undefined {
  if (!value) return undefined;
  const trimmed = value.trim();
  if (!trimmed || PLACEHOLDER_RE.test(trimmed)) return undefined;
  return trimmed;
}

export function isResendDirectConfigured(env: AppEnv): boolean {
  return Boolean(
    cleanCred(env.notifications.resendApiKey) && cleanCred(env.notifications.resendFromEmail)
  );
}

/**
 * Dispatches transactional HTML+text emails (including optional `reply_to`, `attachments`, and `tags`)
 * directly via Resend's official HTTPS REST API (`POST /emails`) with `Idempotency-Key` support.
 * Never logs `RESEND_API_KEY`, raw OTPs, or HTML bodies.
 */
export async function sendResendTransactionalEmail(
  env: AppEnv,
  payload: TransactionalEmailPayload,
  options: ResendHttpOptions = {}
): Promise<TransactionalEmailResult> {
  const apiKey = cleanCred(env.notifications.resendApiKey);
  const fromEmail = cleanCred(env.notifications.resendFromEmail);
  if (!apiKey || !fromEmail) {
    throw new ServiceUnavailableError(
      'Resend email credentials (RESEND_API_KEY, RESEND_FROM_EMAIL) are not configured.',
      'NOTIFICATION_SERVICE_UNCONFIGURED'
    );
  }

  const to = payload.to.trim();
  if (!EMAIL_RE.test(to)) {
    throw new ValidationError('Recipient email address is invalid.', { field: 'to' });
  }

  const replyTo = (payload.replyTo ?? env.notifications.supportEmail)?.trim();
  if (replyTo && !EMAIL_RE.test(replyTo)) {
    throw new ValidationError('Reply-To email address is invalid.', { field: 'replyTo' });
  }

  if (!payload.subject.trim() || !payload.text.trim() || !payload.html.trim()) {
    throw new ValidationError('Transactional email requires non-empty subject, text, and html.');
  }

  const baseUrl = (
    env.notifications.resendBaseUrl?.trim() || DEFAULT_RESEND_BASE_URL
  ).replace(/\/+$/, '');
  const timeoutMs =
    env.notifications.timeoutMs && env.notifications.timeoutMs > 0
      ? env.notifications.timeoutMs
      : DEFAULT_TIMEOUT_MS;
  const fetchImpl = options.fetchImpl ?? fetch;
  const maxRetries =
    options.maxIdempotentRetries !== undefined && options.maxIdempotentRetries >= 0
      ? options.maxIdempotentRetries
      : 1;
  const idempotencyKey = payload.idempotencyKey?.trim() || undefined;
  const maxAttempts = 1 + (idempotencyKey ? maxRetries : 0);

  const requestBody: Record<string, unknown> = {
    from: fromEmail,
    to: [to],
    subject: payload.subject.trim(),
    html: payload.html,
    text: payload.text,
  };

  if (replyTo) {
    requestBody.reply_to = replyTo;
  }

  if (payload.attachments && payload.attachments.length > 0) {
    requestBody.attachments = payload.attachments.map((att) => ({
      filename: att.filename,
      content: att.contentBase64,
      content_type: att.contentType,
    }));
  }

  if (payload.tags && payload.tags.length > 0) {
    requestBody.tags = payload.tags;
  }

  const serializedBody = JSON.stringify(requestBody);

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    const startedAt = Date.now();
    let response: Response;
    try {
      response = await fetchImpl(`${baseUrl}/emails`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          Authorization: `Bearer ${apiKey}`,
          ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {}),
        },
        body: serializedBody,
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (error) {
      const isTimeout =
        error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError');
      options.logger?.warn(
        {
          provider: 'resend',
          attempt,
          isTimeout,
          hasIdempotencyKey: Boolean(idempotencyKey),
          durationMs: Date.now() - startedAt,
        },
        'Resend transactional email network attempt failed'
      );
      if (attempt < maxAttempts) {
        continue;
      }
      if (isTimeout) {
        throw new GatewayTimeoutError(
          'Resend email provider request timed out.',
          'NOTIFICATION_PROVIDER_TIMEOUT'
        );
      }
      throw new BadGatewayError(
        'Unable to reach Resend email provider.',
        'NOTIFICATION_PROVIDER_UNAVAILABLE'
      );
    }

    if (response.status >= 500 && attempt < maxAttempts) {
      options.logger?.warn(
        {
          provider: 'resend',
          statusCode: response.status,
          attempt,
          durationMs: Date.now() - startedAt,
        },
        'Resend transient 5xx response; retrying idempotent email'
      );
      continue;
    }

    if (!response.ok) {
      options.logger?.error(
        {
          provider: 'resend',
          statusCode: response.status,
          hasIdempotencyKey: Boolean(idempotencyKey),
          durationMs: Date.now() - startedAt,
        },
        'Resend transactional email request rejected'
      );
      throw new BadGatewayError(
        `Resend email delivery failed with HTTP ${response.status}.`,
        'NOTIFICATION_PROVIDER_ERROR',
        { provider: 'resend', statusCode: response.status }
      );
    }

    const parsed = (await response.json().catch(() => ({}))) as ResendSendResponse;
    options.logger?.info(
      {
        provider: 'resend',
        statusCode: response.status,
        messageId: parsed.id ?? null,
        hasAttachments: Boolean(payload.attachments?.length),
        durationMs: Date.now() - startedAt,
      },
      'Resend transactional email accepted'
    );
    return {
      provider: 'resend',
      messageId: parsed.id ?? null,
      delivered: true,
    };
  }

  throw new BadGatewayError(
    'Resend email delivery failed unexpectedly.',
    'NOTIFICATION_PROVIDER_ERROR'
  );
}
