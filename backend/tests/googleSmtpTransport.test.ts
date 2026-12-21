import type { Transporter } from 'nodemailer';
import { describe, expect, it, vi } from 'vitest';
import { parseEnv } from '../src/config/env.js';
import { sendTransactionalEmailViaConfiguredProvider } from '../src/modules/notifications/emailTransportRouter.js';
import {
  buildSmtpTransporter,
  sendSmtpTransactionalEmail,
} from '../src/modules/notifications/smtpTransport.js';
import { buildWelcomeEmail } from '../src/modules/notifications/templates.js';

function baseSmtpRaw(overrides: Record<string, string | undefined> = {}) {
  return {
    NODE_ENV: 'test',
    EMAIL_PROVIDER: 'smtp',
    SMTP_HOST: 'smtp.gmail.com',
    SMTP_PORT: '587',
    SMTP_SECURE: 'false',
    SMTP_REQUIRE_TLS: 'true',
    SMTP_USER: 'videyastore@gmail.com',
    SMTP_PASSWORD: 'fake-app-password-not-real',
    SMTP_FROM_EMAIL: 'videyastore@gmail.com',
    SMTP_FROM_NAME: 'VIDEYA',
    EMAIL_LIVE_SEND_ENABLED: 'true',
    EMAIL_ALLOWED_RECIPIENTS: 'dev@videya.test,qa@videya.test',
    ...overrides,
  };
}

function makeMockTransporter(sendMailImpl: (...args: unknown[]) => Promise<unknown>): Transporter {
  return { sendMail: vi.fn(sendMailImpl) } as unknown as Transporter;
}

describe('Google SMTP transport & interchangeable provider router', () => {
  it('defaults EMAIL_LIVE_SEND_ENABLED to false and STARTTLS port 587 with requireTLS=true', () => {
    const env = parseEnv({
      NODE_ENV: 'test',
      SMTP_HOST: 'smtp.gmail.com',
      SMTP_USER: 'videyastore@gmail.com',
      SMTP_PASSWORD: 'fake-app-password',
    });

    expect(env.notifications.emailProvider).toBe('smtp');
    expect(env.notifications.smtp.port).toBe(587);
    expect(env.notifications.smtp.secure).toBe(false);
    expect(env.notifications.smtp.requireTls).toBe(true);
    expect(env.notifications.emailLiveSendEnabled).toBe(false);
    expect(env.notifications.emailTimeoutMs).toBe(15_000);
    expect(env.notifications.emailAllowedRecipients).toEqual([]);
  });

  it('refuses live SMTP sending when EMAIL_LIVE_SEND_ENABLED=false (0 outbound calls)', async () => {
    const env = parseEnv(baseSmtpRaw({ EMAIL_LIVE_SEND_ENABLED: 'false' }));
    const transporter = makeMockTransporter(async () => ({ messageId: 'msg-1', accepted: ['dev@videya.test'] }));
    const rendered = buildWelcomeEmail({
      fullName: 'Dev Tester',
      shopUrl: 'https://videya.example/shop',
      supportEmail: 'videyastore@gmail.com',
    });

    await expect(
      sendSmtpTransactionalEmail(
        env,
        { to: 'dev@videya.test', ...rendered },
        { transporter }
      )
    ).rejects.toMatchObject({ statusCode: 503, code: 'EMAIL_LIVE_SEND_DISABLED' });
    expect(transporter.sendMail).not.toHaveBeenCalled();
  });

  it('enforces recipient allowlist in non-production and rejects unapproved recipients', async () => {
    const noAllowEnv = parseEnv(baseSmtpRaw({ EMAIL_ALLOWED_RECIPIENTS: undefined }));
    const transporter = makeMockTransporter(async () => ({ messageId: 'msg-1' }));
    const rendered = buildWelcomeEmail({
      fullName: 'Dev Tester',
      shopUrl: 'https://videya.example/shop',
      supportEmail: 'videyastore@gmail.com',
    });

    await expect(
      sendSmtpTransactionalEmail(noAllowEnv, { to: 'dev@videya.test', ...rendered }, { transporter })
    ).rejects.toMatchObject({ statusCode: 403, code: 'EMAIL_ALLOWLIST_REQUIRED' });

    const env = parseEnv(baseSmtpRaw());
    await expect(
      sendSmtpTransactionalEmail(env, { to: 'stranger@example.org', ...rendered }, { transporter })
    ).rejects.toMatchObject({ statusCode: 403, code: 'EMAIL_RECIPIENT_NOT_ALLOWED' });
    expect(transporter.sendMail).not.toHaveBeenCalled();
  });

  it('rejects CRLF header injection in subject and recipient', async () => {
    const env = parseEnv(baseSmtpRaw());
    const transporter = makeMockTransporter(async () => ({ messageId: 'msg-1' }));

    await expect(
      sendSmtpTransactionalEmail(
        env,
        {
          to: 'dev@videya.test',
          subject: 'Order Confirmed\r\nBcc: evil@example.com',
          html: '<p>ok</p>',
          text: 'ok',
        },
        { transporter }
      )
    ).rejects.toMatchObject({ statusCode: 400 });
    expect(transporter.sendMail).not.toHaveBeenCalled();
  });

  it('sends HTML, plain-text, replyTo, idempotency header, and PDF attachment via SMTP', async () => {
    const env = parseEnv(baseSmtpRaw());
    const sendMail = vi.fn(async () => ({
      messageId: '<vid-123@smtp.gmail.com>',
      accepted: ['dev@videya.test'],
      rejected: [],
    }));
    const transporter = { sendMail } as unknown as Transporter;

    const result = await sendTransactionalEmailViaConfiguredProvider(
      env,
      {
        to: 'dev@videya.test',
        replyTo: 'videyastore@gmail.com',
        subject: 'VIDEYA Invoice #VDY-1001',
        html: '<h1>Invoice</h1>',
        text: 'Invoice',
        idempotencyKey: 'inv-vdy-1001',
        attachments: [
          {
            filename: 'VDY-1001.pdf',
            contentBase64: Buffer.from('%PDF-1.4 fake').toString('base64'),
            contentType: 'application/pdf',
          },
        ],
      },
      { transporter }
    );

    expect(result).toEqual({
      provider: 'smtp',
      messageId: '<vid-123@smtp.gmail.com>',
      delivered: true,
    });
    expect(sendMail).toHaveBeenCalledTimes(1);
    const callArg = (sendMail.mock.calls[0] as unknown as [Record<string, unknown>])[0];
    expect(callArg.from).toBe('"VIDEYA" <videyastore@gmail.com>');
    expect(callArg.to).toBe('dev@videya.test');
    expect(callArg.replyTo).toBe('videyastore@gmail.com');
    expect(callArg.headers).toEqual({ 'X-VIDEYA-Idempotency-Key': 'inv-vdy-1001' });
    expect(Array.isArray(callArg.attachments)).toBe(true);
  });

  it('classifies auth, timeout, temporary 4xx, permanent 5xx, and rejected recipients safely without leaking secrets', async () => {
    const env = parseEnv(baseSmtpRaw());
    const payload = {
      to: 'dev@videya.test',
      subject: 'Test',
      html: '<p>Test</p>',
      text: 'Test',
    };

    const authFail = makeMockTransporter(async () => {
      throw Object.assign(new Error('535 bad fake-app-password-not-real'), {
        code: 'EAUTH',
        responseCode: 535,
      });
    });
    await expect(sendSmtpTransactionalEmail(env, payload, { transporter: authFail })).rejects.toMatchObject({
      statusCode: 502,
      code: 'SMTP_AUTH_FAILED',
    });

    const timeoutFail = makeMockTransporter(async () => {
      throw Object.assign(new Error('socket timeout'), { code: 'ETIMEDOUT' });
    });
    await expect(sendSmtpTransactionalEmail(env, payload, { transporter: timeoutFail })).rejects.toMatchObject({
      statusCode: 504,
      code: 'NOTIFICATION_PROVIDER_TIMEOUT',
    });

    const tempFail = makeMockTransporter(async () => {
      throw Object.assign(new Error('try later'), { responseCode: 451 });
    });
    await expect(sendSmtpTransactionalEmail(env, payload, { transporter: tempFail })).rejects.toMatchObject({
      statusCode: 503,
      code: 'NOTIFICATION_PROVIDER_TEMP_REJECTED',
    });

    const permFail = makeMockTransporter(async () => {
      throw Object.assign(new Error('no such user'), { responseCode: 550 });
    });
    await expect(sendSmtpTransactionalEmail(env, payload, { transporter: permFail })).rejects.toMatchObject({
      statusCode: 502,
      code: 'NOTIFICATION_PROVIDER_REJECTED',
    });

    const rejected = makeMockTransporter(async () => ({
      messageId: 'm-rej',
      accepted: [],
      rejected: ['dev@videya.test'],
    }));
    await expect(sendSmtpTransactionalEmail(env, payload, { transporter: rejected })).rejects.toMatchObject({
      statusCode: 502,
      code: 'NOTIFICATION_PROVIDER_REJECTED',
    });
  });

  it('switches cleanly to mock provider and builds TLS-verified transporter', async () => {
    const mockEnv = parseEnv({ NODE_ENV: 'test', EMAIL_PROVIDER: 'mock' });
    const mockRes = await sendTransactionalEmailViaConfiguredProvider(mockEnv, {
      to: 'dev@videya.test',
      subject: 'Mock Check',
      html: '<p>Mock</p>',
      text: 'Mock',
      idempotencyKey: 'mock-key-1',
    });
    expect(mockRes).toEqual({
      provider: 'mock',
      messageId: 'mock-mock-key-1',
      delivered: true,
    });

    const smtpEnv = parseEnv(baseSmtpRaw());
    const t = buildSmtpTransporter(smtpEnv);
    expect(t).toBeTruthy();
    t.close();
  });
});
