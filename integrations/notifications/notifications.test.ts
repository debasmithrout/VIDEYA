import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  NotificationConfigurationError,
  NotificationProviderError,
  NotificationTimeoutError,
  ResendMsg91NotificationAdapter,
  createNotificationsAdapterFromEnv,
} from './index.ts';

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

describe('integrations/notifications (mocked Resend & MSG91 HTTP)', () => {
  it('treats placeholders as unconfigured and throws NOTIFICATION_SERVICE_UNCONFIGURED (503)', async () => {
    const adapter = createNotificationsAdapterFromEnv({
      RESEND_API_KEY: 'your-resend-api-key',
      RESEND_FROM_EMAIL: 'VIDEYA <noreply@example.com>',
      MSG91_AUTH_KEY: 'your-msg91-auth-key',
      MSG91_SENDER_ID: 'VIDEYA',
    });

    assert.equal(adapter.isConfigured(), false);

    await assert.rejects(
      () =>
        adapter.sendOrderConfirmedNotice({
          orderId: 'ord-1',
          orderNumber: 'ORD-1001',
          customerId: 'cus-1',
          amountPaise: 500000,
          idempotencyKey: 'outbox-dedup-1',
        }),
      (err: unknown) =>
        err instanceof NotificationConfigurationError &&
        err.statusCode === 503 &&
        err.code === 'NOTIFICATION_SERVICE_UNCONFIGURED'
    );

    await assert.rejects(
      () =>
        adapter.sendDeliveryOtp({
          orderId: 'ord-1',
          orderNumber: 'ORD-1001',
          customerName: 'Aarav',
          mobile: '+919822211111',
          otpCode: '123456',
          expiresInMinutes: 15,
        }),
      (err: unknown) =>
        err instanceof NotificationConfigurationError &&
        err.code === 'NOTIFICATION_SERVICE_UNCONFIGURED'
    );
  });

  it('dispatches email/SMS OTPs, admin notices, and delivery OTP while redacting secrets and OTPs from logs', async () => {
    const requests: Array<{ url: string; headers: Record<string, string>; body: unknown }> = [];
    const logs: Array<{ meta: Record<string, unknown>; msg: string }> = [];

    const adapter = new ResendMsg91NotificationAdapter(
      {
        resendApiKey: 're_live_secret_key_999',
        resendFromEmail: 'VIDEYA <concierge@videya.shop>',
        msg91AuthKey: 'msg91_secret_auth_888',
        msg91SenderId: 'VIDEYA',
        msg91RecoveryOtpTemplateId: 'tmpl_rec',
        msg91ContactVerifyTemplateId: 'tmpl_cv',
        msg91DeliveryOtpTemplateId: 'tmpl_del',
      },
      {
        logger: {
          info: (meta, msg) => logs.push({ meta, msg }),
          warn: (meta, msg) => logs.push({ meta, msg }),
          error: (meta, msg) => logs.push({ meta, msg }),
        },
        fetchImpl: async (input, init) => {
          const url = String(input);
          const headers = Object.fromEntries(new Headers(init?.headers).entries());
          const body = init?.body ? JSON.parse(String(init.body)) : null;
          requests.push({ url, headers, body });

          if (url.includes('/emails')) {
            return jsonResponse(200, { id: `email_${requests.length}` });
          }
          return jsonResponse(200, { type: 'success', request_id: `msg91_${requests.length}` });
        },
      }
    );

    assert.equal(adapter.isConfigured(), true);

    await adapter.sendCustomerRecoveryOtp({
      email: 'client@example.org',
      mobile: null,
      channel: 'email',
      otpCode: '849201',
      expiresInMinutes: 15,
    });

    await adapter.sendCustomerRecoveryOtp({
      email: null,
      mobile: '9822211111',
      channel: 'mobile',
      otpCode: '774411',
      expiresInMinutes: 15,
    });

    await adapter.sendCustomerContactVerification({
      email: 'client@example.org',
      mobile: '+91 9822211111',
      otpCode: '332211',
      expiresInMinutes: 10,
    });

    await adapter.sendAdminRecoveryNotice({
      adminId: 'adm-1',
      email: 'owner@videya.shop',
      recoveryToken: 'secret-adm-recovery-tok',
      expiresInMinutes: 15,
    });

    await adapter.sendAdminStaffInvite({
      staffId: 'adm-2',
      name: 'Neha',
      email: 'neha@videya.shop',
      role: 'ORDER_STAFF',
      inviteToken: 'secret-staff-invite-tok',
      expiresInMinutes: 60,
    });

    await adapter.sendDeliveryOtp({
      orderId: 'ord-1',
      orderNumber: 'ORD-2026-77',
      customerName: 'Ananya',
      mobile: '9822211111',
      otpCode: '654321',
      expiresInMinutes: 30,
    });

    assert.equal(requests.length, 7);
    assert.equal(requests[0]!.url, 'https://api.resend.com/emails');
    assert.equal(requests[1]!.url, 'https://control.msg91.com/api/v5/flow/');
    assert.equal((requests[6]!.body as { template_id: string }).template_id, 'tmpl_del');

    // Never log OTP values, tokens, API keys, or recipient addresses
    const serializedLogs = JSON.stringify(logs);
    for (const secret of [
      're_live_secret_key_999',
      'msg91_secret_auth_888',
      '849201',
      '774411',
      '332211',
      '654321',
      'secret-adm-recovery-tok',
      'secret-staff-invite-tok',
      'client@example.org',
      '9822211111',
    ]) {
      assert.equal(serializedLogs.includes(secret), false, `Log leaked ${secret}`);
    }
  });

  it('fails closed upfront on sendCustomerContactVerification if mobile template is missing', async () => {
    let fetchCount = 0;
    const adapter = new ResendMsg91NotificationAdapter(
      {
        resendApiKey: 're_live_ok',
        resendFromEmail: 'VIDEYA <noreply@videya.shop>',
        msg91AuthKey: 'msg91_ok',
        msg91SenderId: 'VIDEYA',
        // Missing msg91ContactVerifyTemplateId
      },
      {
        fetchImpl: async () => {
          fetchCount += 1;
          return jsonResponse(200, { id: 'em-1' });
        },
      }
    );

    await assert.rejects(
      () =>
        adapter.sendCustomerContactVerification({
          email: 'client@example.org',
          mobile: '9822211111',
          otpCode: '123456',
          expiresInMinutes: 10,
        }),
      (err: unknown) =>
        err instanceof NotificationConfigurationError &&
        err.code === 'NOTIFICATION_SERVICE_UNCONFIGURED'
    );
    assert.equal(fetchCount, 0);
  });

  it('dispatches order confirmation and refund alerts with Idempotency-Key and safe idempotent retry', async () => {
    let resendCalls = 0;

    const adapter = new ResendMsg91NotificationAdapter(
      {
        resendApiKey: 're_live_ok',
        resendFromEmail: 'VIDEYA <concierge@videya.shop>',
        opsAlertEmail: 'ops@videya.shop',
      },
      {
        resolveCustomerContact: async (customerId) =>
          customerId === 'cus-1'
            ? { email: 'customer@example.org', mobile: '9822211111', fullName: 'Aarav' }
            : null,
        fetchImpl: async (input, init) => {
          const url = String(input);
          const idemp = new Headers(init?.headers).get('Idempotency-Key');
          resendCalls += 1;
          assert.equal(url, 'https://api.resend.com/emails');
          if (idemp === 'outbox-ord-1' && resendCalls === 1) {
            return jsonResponse(503, { message: 'Temporary Resend unavailability' });
          }
          return jsonResponse(200, { id: `re_msg_${resendCalls}` });
        },
      }
    );

    const confirmed = await adapter.sendOrderConfirmedNotice({
      orderId: 'ord-uuid-1',
      orderNumber: 'ORD-2026-0009',
      customerId: 'cus-1',
      invoiceNumber: 'INV-2026-0009',
      amountPaise: 499900,
      idempotencyKey: 'outbox-ord-1',
    });
    assert.equal(confirmed.providerRef, 're_msg_2');
    assert.equal(resendCalls, 2);

    const refundAlert = await adapter.sendOrderRefundRequiredNotice({
      orderId: 'ord-uuid-2',
      orderNumber: 'ORD-2026-0010',
      customerId: 'cus-missing',
      gatewayOrderRef: 'cf-ord-10',
      cfPaymentId: 'cf-pay-10',
      reason: 'duplicate_payment_refund_required',
      duplicatePayment: true,
      idempotencyKey: 'outbox-ref-1',
    });
    assert.equal(refundAlert.providerRef, 're_msg_3');
  });

  it('does NOT retry non-idempotent OTP requests on 5xx and maps timeouts to 504', async () => {
    let otpAttempts = 0;
    const failingOtpAdapter = new ResendMsg91NotificationAdapter(
      {
        resendApiKey: 're_live_ok',
        resendFromEmail: 'VIDEYA <noreply@videya.shop>',
      },
      {
        fetchImpl: async () => {
          otpAttempts += 1;
          return jsonResponse(500, { error: 'Upstream error' });
        },
      }
    );

    await assert.rejects(
      () =>
        failingOtpAdapter.sendCustomerRecoveryOtp({
          email: 'u@example.org',
          mobile: null,
          channel: 'email',
          otpCode: '123456',
          expiresInMinutes: 10,
        }),
      (err: unknown) => err instanceof NotificationProviderError && err.statusCode === 502
    );
    assert.equal(otpAttempts, 1);

    const timeoutAdapter = new ResendMsg91NotificationAdapter(
      {
        msg91AuthKey: 'msg91_ok',
        msg91SenderId: 'VIDEYA',
        msg91DeliveryOtpTemplateId: 'tmpl_del',
      },
      {
        fetchImpl: async () => {
          const err = new Error('Timed out');
          err.name = 'TimeoutError';
          throw err;
        },
      }
    );

    await assert.rejects(
      () =>
        timeoutAdapter.sendDeliveryOtp({
          orderId: 'ord-1',
          orderNumber: 'ORD-1',
          customerName: 'Ravi',
          mobile: '9822211111',
          otpCode: '111222',
          expiresInMinutes: 15,
        }),
      (err: unknown) => err instanceof NotificationTimeoutError && err.statusCode === 504
    );
  });
});
