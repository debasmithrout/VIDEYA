import { describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { parseEnv } from '../src/config/env.js';
import { loadNotificationDispatcher } from '../src/integrations/providerLoader.js';
import type { TransactionalEmailPayload } from '../src/modules/auth/ports.js';
import {
  buildAdminStaffInviteEmail,
  buildAdminSupportTicketAlertEmail,
  buildSupportTicketAcknowledgementEmail,
} from '../src/modules/notifications/templates.js';

describe('Phase 3 — Customer Support & Admin Staff Invite Email Workflows', () => {
  it('renders secure Admin Staff Invite template with single-use token, role, and zero permanent password', () => {
    const rendered = buildAdminStaffInviteEmail({
      name: 'Priya <script>alert(1)</script>',
      role: 'MANAGER',
      inviteToken: 'tok_single_use_abc123',
      expiresInMinutes: 60,
      setupUrl: 'http://localhost:5174/accept-invite',
      supportEmail: 'videyastore@gmail.com',
    });

    expect(rendered.subject).toContain('MANAGER');
    expect(rendered.html).toContain('tok_single_use_abc123');
    expect(rendered.html).toContain('single-use');
    expect(rendered.html).toContain('60 minutes');
    expect(rendered.html).toContain('http://localhost:5174/accept-invite');
    expect(rendered.html).not.toContain('<script>');
    expect(rendered.html).toContain('&lt;script&gt;');
    expect(rendered.text).not.toMatch(/permanent password|default password/i);
  });

  it('routes sendAdminStaffInvite cleanly through email router when EMAIL_PROVIDER=mock', async () => {
    const env = parseEnv({
      NODE_ENV: 'test',
      EMAIL_PROVIDER: 'mock',
      EMAIL_LIVE_SEND_ENABLED: 'false',
      ADMIN_APP_URL: 'http://localhost:5174',
      SUPPORT_EMAIL: 'videyastore@gmail.com',
    });

    const dispatcher = await loadNotificationDispatcher(env);
    expect(dispatcher.isConfigured()).toBe(true);

    await expect(
      dispatcher.sendAdminStaffInvite({
        staffId: 'adm-man-test01',
        name: 'Aarav Ops',
        email: 'aarav.ops@videya.test',
        role: 'MANAGER',
        inviteToken: 'tok_inv_987654',
        expiresInMinutes: 60,
      })
    ).resolves.toBeUndefined();
  });

  it('renders Support Ticket ack & internal alert templates with HTML escaping and ticket reference', () => {
    const ack = buildSupportTicketAcknowledgementEmail({
      ticketReference: 'VDY-SUP-2026-AABBCCDD',
      customerName: 'Riya',
      subject: 'Sizing guidance',
      category: 'sizing_product',
      orderNumber: 'VDY-2026-0001',
      supportEmail: 'videyastore@gmail.com',
    });
    expect(ack.subject).toContain('VDY-SUP-2026-AABBCCDD');
    expect(ack.html).toContain('VDY-2026-0001');

    const alert = buildAdminSupportTicketAlertEmail({
      ticketReference: 'VDY-SUP-2026-AABBCCDD',
      customerName: 'Riya',
      customerEmail: 'riya@example.com',
      category: 'sizing_product',
      subject: 'Sizing guidance',
      message: 'Need help <img src=x onerror=alert(1)> choosing M vs L.',
      orderNumber: 'VDY-2026-0001',
      adminSupportUrl: 'http://localhost:5174/support',
      supportEmail: 'videyastore@gmail.com',
    });
    expect(alert.html).not.toContain('<img src=x');
    expect(alert.html).toContain('&lt;img src=x');
    expect(alert.html).toContain('riya@example.com');
  });

  it('POST /api/v1/support/tickets dispatches customer ack + internal alert with correct reply-to headers', async () => {
    const captured: TransactionalEmailPayload[] = [];
    const env = parseEnv({
      NODE_ENV: 'test',
      EMAIL_PROVIDER: 'mock',
      EMAIL_LIVE_SEND_ENABLED: 'false',
      SUPPORT_EMAIL: 'videyastore@gmail.com',
      OPS_ALERT_EMAIL: 'ops@videya.test',
      CUSTOMER_APP_URL: 'http://localhost:5173',
      ADMIN_APP_URL: 'http://localhost:5174',
    });

    const app = await buildApp({
      env,
      logger: false,
      enableOpenApi: false,
      authDependencies: {
        notifications: {
          isConfigured: () => true,
          sendCustomerRecoveryOtp: async () => undefined,
          sendCustomerContactVerification: async () => undefined,
          sendAdminRecoveryNotice: async () => undefined,
          sendAdminStaffInvite: async () => undefined,
          sendTransactionalEmail: async (payload) => {
            captured.push(payload);
            return { provider: 'mock', messageId: `mock-${captured.length}`, delivered: true };
          },
        },
      },
    });

    try {
      const res = await app.inject({
        method: 'POST',
        url: '/api/v1/support/tickets',
        headers: {
          'content-type': 'application/json',
          origin: 'http://localhost:5173',
        },
        payload: {
          name: 'Riya Kapoor',
          email: 'riya@example.com',
          category: 'order_issue',
          subject: 'Need invoice copy',
          message: 'Please share a copy of my GST invoice for my recent order.',
          orderNumber: 'VDY-2026-1234',
        },
      });

      expect(res.statusCode).toBe(201);
      const body = res.json();
      expect(body.success).toBe(true);
      expect(body.data.ticketReference).toMatch(/^VDY-SUP-\d{4}-[0-9A-F]{8}$/);
      expect(body.data.acknowledgementSent).toBe(true);
      expect(body.data.internalAlertSent).toBe(true);
      expect(body.data.persisted).toBe(false);

      expect(captured).toHaveLength(2);
      const [ackPayload, alertPayload] = captured;
      expect(ackPayload!.to).toBe('riya@example.com');
      expect(ackPayload!.replyTo).toBe('videyastore@gmail.com');
      expect(alertPayload!.to).toBe('ops@videya.test');
      expect(alertPayload!.replyTo).toBe('riya@example.com');
      expect(ackPayload!.idempotencyKey).not.toBe(alertPayload!.idempotencyKey);
    } finally {
      await app.close();
    }
  });

  it('POST /api/v1/support/tickets rejects header-injection CRLF attempts with 400', async () => {
    const env = parseEnv({
      NODE_ENV: 'test',
      EMAIL_PROVIDER: 'disabled',
      EMAIL_LIVE_SEND_ENABLED: 'false',
    });
    const app = await buildApp({ env, logger: false, enableOpenApi: false });
    try {
      const res = await app.inject({
        method: 'POST',
        url: '/api/v1/support/tickets',
        headers: { 'content-type': 'application/json', origin: 'http://localhost:5173' },
        payload: {
          name: 'Bad Actor',
          email: 'bad@example.com',
          category: 'general',
          subject: 'Hello\r\nBcc: victim@example.com',
          message: 'Attempting header injection via subject line.',
        },
      });
      expect(res.statusCode).toBe(400);
    } finally {
      await app.close();
    }
  });
});
