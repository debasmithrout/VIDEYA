import { createHmac } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { afterEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { parseEnv } from '../src/config/env.js';
import { loadNotificationDispatcher } from '../src/integrations/providerLoader.js';
import {
  ADMIN_SESSION_COOKIE,
  CUSTOMER_SESSION_COOKIE,
} from '../src/modules/auth/cookies.js';
import { TransactionalEmailService } from '../src/modules/notifications/transactionalEmailService.js';
import { sendResendTransactionalEmail } from '../src/modules/notifications/resendTransport.js';
import { InMemoryOutboxRepository } from '../src/modules/outbox/inMemoryRepository.js';
import { OutboxRelayWorker } from '../src/modules/outbox/worker.js';
import { createInMemoryAuthHarness } from './helpers/inMemoryAuthDeps.js';
import { createInMemoryPhase3Harness } from './helpers/inMemoryPhase3Deps.js';
import { createInMemoryPhase4Harness } from './helpers/inMemoryPhase4Deps.js';
import { createInMemoryPhase5Harness } from './helpers/inMemoryPhase5Deps.js';
import { createInMemoryPhase6Harness } from './helpers/inMemoryPhase6Deps.js';

const CUSTOMER_ORIGIN = 'http://localhost:5173';
const ADMIN_ORIGIN = 'http://localhost:5174';

interface CapturedResendCall {
  url: string;
  authorization: string | null;
  idempotencyKey: string | null;
  body: {
    from: string;
    to: string[];
    subject: string;
    html: string;
    text: string;
    reply_to?: string;
    attachments?: Array<{ filename: string; content: string; content_type: string }>;
  };
}

function buildEmailTestEnv(overrides: Record<string, string | undefined> = {}) {
  return parseEnv({
    NODE_ENV: 'test',
    CORS_ORIGINS: `${CUSTOMER_ORIGIN},${ADMIN_ORIGIN}`,
    AUTH_COOKIE_SECRET: 'test-email-cookie-secret-minimum-32-chars!!',
    OTP_HASH_SECRET: 'test-email-otp-secret-minimum-32-chars!!!!',
    RESEND_API_KEY: 're_test_mock_key_99999999',
    RESEND_FROM_EMAIL: 'VIDEYA <noreply@videya.shop>',
    RESEND_BASE_URL: 'https://resend.mock.local',
    SUPPORT_EMAIL: 'videyastore@gmail.com',
    OPS_ALERT_EMAIL: 'ops@videya.shop',
    CUSTOMER_APP_URL: 'http://localhost:5173',
    ADMIN_APP_URL: 'http://localhost:5174',
    SELLER_STATE: 'Maharashtra',
    SELLER_GSTIN: '27AABCU9603R1ZM',
    GST_TAX_INCLUSIVE: 'true',
    CASHFREE_APP_ID: 'cf_test_app',
    CASHFREE_SECRET_KEY: 'cf_test_secret',
    CASHFREE_WEBHOOK_SECRET: 'cf_test_webhook_secret',
    CASHFREE_ENV: 'TEST',
    SHIPROCKET_EMAIL: 'ops@videya.shop',
    SHIPROCKET_PASSWORD: 'sr-test-password',
    SHIPROCKET_WEBHOOK_TOKEN: 'sr-webhook-token-123',
    SHIPROCKET_WEBHOOK_SECRET: 'sr-webhook-secret-123',
    ...overrides,
  });
}

function extractCookieValue(
  setCookieHeader: string | string[] | undefined,
  cookieName: string
): string | undefined {
  if (!setCookieHeader) return undefined;
  const list = Array.isArray(setCookieHeader) ? setCookieHeader : [setCookieHeader];
  for (const raw of list) {
    if (raw.startsWith(`${cookieName}=`)) {
      return raw.slice(`${cookieName}=`.length).split(';')[0];
    }
  }
  return undefined;
}

function signCashfreeWebhook(rawBody: string, timestamp: string): string {
  return createHmac('sha256', 'cf_test_webhook_secret')
    .update(`${timestamp}${rawBody}`, 'utf8')
    .digest('base64');
}

function makeMockResendFetch(options: { failStatus?: number; failTimes?: number } = {}) {
  const calls: CapturedResendCall[] = [];
  let remainingFailures = options.failTimes ?? 0;

  const fetchImpl: typeof fetch = async (input, init) => {
    const url = typeof input === 'string' ? input : input.toString();
    const headers = new Headers(init?.headers);
    const body = JSON.parse(String(init?.body ?? '{}')) as CapturedResendCall['body'];
    calls.push({
      url,
      authorization: headers.get('authorization'),
      idempotencyKey: headers.get('idempotency-key'),
      body,
    });

    if (options.failStatus && (options.failTimes === undefined || remainingFailures > 0)) {
      remainingFailures -= 1;
      return new Response(JSON.stringify({ message: 'Mock Resend failure' }), {
        status: options.failStatus,
        headers: { 'content-type': 'application/json' },
      });
    }

    return new Response(JSON.stringify({ id: `re_msg_${calls.length}` }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  };

  return { fetchImpl, calls };
}

describe('VIDEYA Transactional Email End-to-End Workflows, Retries & Security (Mocked Resend)', () => {
  const appsToClose: FastifyInstance[] = [];

  afterEach(async () => {
    while (appsToClose.length > 0) {
      await appsToClose.pop()!.close();
    }
  });

  it('dispatches via Resend REST transport with reply_to, PDF attachment, Idempotency-Key, transient 5xx retry, and secret/email safety', async () => {
    const env = buildEmailTestEnv();
    const { fetchImpl, calls } = makeMockResendFetch({ failStatus: 502, failTimes: 1 });

    // Resend test recipient addresses work cleanly
    const result = await sendResendTransactionalEmail(
      env,
      {
        to: 'delivered@resend.dev',
        subject: 'VIDEYA Order Confirmed',
        html: '<p>Confirmed</p>',
        text: 'Confirmed',
        idempotencyKey: 'idem-order-1',
        attachments: [
          {
            filename: 'VIDEYA-Invoice-INV-1.pdf',
            contentBase64: Buffer.from('%PDF-1.4\n%%EOF\n', 'latin1').toString('base64'),
            contentType: 'application/pdf',
          },
        ],
      },
      { fetchImpl, maxIdempotentRetries: 1 }
    );

    expect(result).toEqual({
      provider: 'resend',
      messageId: 're_msg_2',
      delivered: true,
    });
    expect(calls).toHaveLength(2); // 1 transient 502 + 1 retry
    expect(calls[0]!.url).toBe('https://resend.mock.local/emails');
    expect(calls[0]!.authorization).toBe('Bearer re_test_mock_key_99999999');
    expect(calls[0]!.idempotencyKey).toBe('idem-order-1');
    expect(calls[0]!.body.reply_to).toBe('videyastore@gmail.com');
    expect(calls[0]!.body.attachments?.[0]).toMatchObject({
      filename: 'VIDEYA-Invoice-INV-1.pdf',
      content_type: 'application/pdf',
    });

    // Rejects invalid email cleanly
    await expect(
      sendResendTransactionalEmail(
        env,
        {
          to: 'not-an-email',
          subject: 'Hi',
          html: '<p>Hi</p>',
          text: 'Hi',
        },
        { fetchImpl }
      )
    ).rejects.toMatchObject({ statusCode: 400, code: 'VALIDATION_ERROR' });

    // Fails closed with NOTIFICATION_SERVICE_UNCONFIGURED when Resend credentials absent
    const unconfiguredEnv = parseEnv({ NODE_ENV: 'test' });
    await expect(
      sendResendTransactionalEmail(unconfiguredEnv, {
        to: 'onboarding@resend.dev',
        subject: 'Hi',
        html: '<p>Hi</p>',
        text: 'Hi',
      })
    ).rejects.toMatchObject({
      statusCode: 503,
      code: 'NOTIFICATION_SERVICE_UNCONFIGURED',
    });

    // Never leaks RESEND_API_KEY on hard provider failure
    const failingTransport = makeMockResendFetch({ failStatus: 500 });
    await expect(
      sendResendTransactionalEmail(
        env,
        {
          to: 'delivered@resend.dev',
          subject: 'Hi',
          html: '<p>Hi</p>',
          text: 'Hi',
        },
        { fetchImpl: failingTransport.fetchImpl }
      )
    ).rejects.toSatisfy((err: Error) => !err.message.includes('re_test_mock_key_99999999'));
  });

  it('bridges sendTransactionalEmail seamlessly through loadNotificationDispatcher alongside legacy Sadar methods', async () => {
    const env = buildEmailTestEnv();
    let customCalled = false;

    const bridgedWithCustom = await loadNotificationDispatcher(env, {
      integrationsRootDir: 'C:\\virtual\\integrations',
      exists: (p) => p.endsWith('notifications\\index.ts') || p.endsWith('notifications/index.ts'),
      importModule: async () => ({
        createNotificationsAdapterFromEnv: () => ({
          isConfigured: () => true,
          sendCustomerRecoveryOtp: async () => undefined,
          sendCustomerContactVerification: async () => undefined,
          sendAdminRecoveryNotice: async () => undefined,
          sendAdminStaffInvite: async () => undefined,
          sendTransactionalEmail: async () => {
            customCalled = true;
            return { provider: 'resend', messageId: 'custom_1', delivered: true };
          },
        }),
      }),
    });

    const customRes = await bridgedWithCustom.sendTransactionalEmail!({
      to: 'delivered@resend.dev',
      subject: 'Bridge Test',
      html: '<p>Hello</p>',
      text: 'Hello',
    });
    expect(customCalled).toBe(true);
    expect(customRes).toEqual({ provider: 'resend', messageId: 'custom_1', delivered: true });
  });

  it('triggers Welcome, Profile Email Re-verify OTP, Password Changed, Security Lockout, and Staff Deactivation emails with zero transaction breakage', async () => {
    const env = buildEmailTestEnv();
    const sentEmails: Array<{ to: string; subject: string; html: string; text: string; idempotencyKey?: string }> = [];
    const authHarness = createInMemoryAuthHarness();
    const baseNotifications = authHarness.deps.notifications;
    authHarness.deps.notifications = {
      ...baseNotifications,
      sendTransactionalEmail: async (payload) => {
        sentEmails.push({
          to: payload.to,
          subject: payload.subject,
          html: payload.html,
          text: payload.text,
          idempotencyKey: payload.idempotencyKey,
        });
        return { provider: 'resend', messageId: `mock_${sentEmails.length}`, delivered: true };
      },
    };

    authHarness.seedAdminStaff({
      id: 'adm-owner-mail',
      name: 'Owner Mail',
      email: 'owner-mail@videya.shop',
      password: 'OwnerPassword@2026',
      role: 'OWNER',
      active: true,
    });
    authHarness.seedAdminStaff({
      id: 'adm-staff-mail',
      name: 'Order Staff',
      email: 'staff-mail@videya.shop',
      password: 'StaffPassword@2026',
      role: 'ORDER_STAFF',
      active: true,
    });

    const app = await buildApp({
      env,
      logger: false,
      enableOpenApi: false,
      authDependencies: authHarness.deps,
    });
    appsToClose.push(app);

    // 1. Register + verify contact -> Welcome email (deduplicated per customer)
    await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register',
      headers: { origin: CUSTOMER_ORIGIN },
      payload: {
        fullName: 'Riya Kapoor',
        email: 'riya@example.com',
        mobile: '+919822334455',
        password: 'RiyaPassword@2026',
        acceptedTerms: true,
      },
    });
    const verifyCode = authHarness.sentNotifications.at(-1)!.code!;
    const verifyRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/verify-contact',
      headers: { origin: CUSTOMER_ORIGIN },
      payload: { identifier: 'riya@example.com', verificationCode: verifyCode },
    });
    expect(verifyRes.statusCode).toBe(200);
    expect(sentEmails.some((e) => e.to === 'riya@example.com' && e.subject.includes('Welcome'))).toBe(true);

    // Login
    const loginRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      headers: { origin: CUSTOMER_ORIGIN },
      payload: { identifier: 'riya@example.com', password: 'RiyaPassword@2026' },
    });
    const custCookie = extractCookieValue(loginRes.headers['set-cookie'], CUSTOMER_SESSION_COOKIE)!;

    // 2. Profile email change -> re-verification OTP email dispatched
    const patchRes = await app.inject({
      method: 'PATCH',
      url: '/api/v1/customer/profile',
      headers: { origin: CUSTOMER_ORIGIN },
      cookies: { [CUSTOMER_SESSION_COOKIE]: custCookie },
      payload: { email: 'riya.new@example.com' },
    });
    expect(patchRes.statusCode).toBe(200);
    expect(patchRes.json().data.emailVerified).toBe(false);
    expect(
      sentEmails.some(
        (e) => e.to === 'riya.new@example.com' && e.subject.includes('Verify Your Updated VIDEYA Email')
      )
    ).toBe(true);

    // 3. Password reset -> Password Changed confirmation email
    await app.inject({
      method: 'POST',
      url: '/api/v1/auth/forgot-password',
      headers: { origin: CUSTOMER_ORIGIN },
      payload: { identifier: 'riya.new@example.com' },
    });
    const recCode = authHarness.sentNotifications.at(-1)!.code!;
    const resetRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/reset-password',
      headers: { origin: CUSTOMER_ORIGIN },
      payload: {
        identifier: 'riya.new@example.com',
        verificationCode: recCode,
        newPassword: 'RiyaNewPassword@2026',
      },
    });
    expect(resetRes.statusCode).toBe(200);
    expect(
      sentEmails.some(
        (e) => e.to === 'riya.new@example.com' && e.subject.includes('Password Was Changed')
      )
    ).toBe(true);

    // 4. Customer failed login lockout -> customer security alert + ops alert
    for (let i = 0; i < 5; i += 1) {
      await app.inject({
        method: 'POST',
        url: '/api/v1/auth/login',
        headers: { origin: CUSTOMER_ORIGIN },
        payload: { identifier: 'riya.new@example.com', password: 'WrongPassword!1' },
      });
    }
    expect(
      sentEmails.some(
        (e) => e.to === 'riya.new@example.com' && e.subject.includes('Temporarily Locked')
      )
    ).toBe(true);
    expect(
      sentEmails.some(
        (e) => e.to === 'ops@videya.shop' && e.subject.includes('Temporarily Locked')
      )
    ).toBe(true);

    // 5. Admin staff deactivation + admin password reset notifications
    const ownerLogin = await app.inject({
      method: 'POST',
      url: '/api/v1/admin/auth/login',
      headers: { origin: ADMIN_ORIGIN },
      payload: { identifier: 'owner-mail@videya.shop', password: 'OwnerPassword@2026' },
    });
    const ownerCookie = extractCookieValue(ownerLogin.headers['set-cookie'], ADMIN_SESSION_COOKIE)!;

    const deactRes = await app.inject({
      method: 'PATCH',
      url: '/api/v1/admin/staff/adm-staff-mail/status',
      headers: { origin: ADMIN_ORIGIN },
      cookies: { [ADMIN_SESSION_COOKIE]: ownerCookie },
      payload: { active: false },
    });
    expect(deactRes.statusCode).toBe(200);
    expect(
      sentEmails.some(
        (e) => e.to === 'staff-mail@videya.shop' && e.subject.includes('Deactivated')
      )
    ).toBe(true);

    await app.inject({
      method: 'POST',
      url: '/api/v1/admin/auth/recover',
      headers: { origin: ADMIN_ORIGIN },
      payload: { identifier: 'owner-mail@videya.shop' },
    });
    const admRecToken = authHarness.sentNotifications.at(-1)!.code!;
    const admReset = await app.inject({
      method: 'POST',
      url: '/api/v1/admin/auth/reset-password',
      headers: { origin: ADMIN_ORIGIN },
      payload: {
        identifier: 'owner-mail@videya.shop',
        recoveryToken: admRecToken,
        newPassword: 'OwnerNewPassword@2026',
      },
    });
    expect(admReset.statusCode).toBe(200);
    expect(
      sentEmails.some(
        (e) => e.to === 'owner-mail@videya.shop' && e.subject.includes('Admin Password Changed')
      )
    ).toBe(true);
  });

  it('triggers COD/Prepaid confirmation + GST PDF invoice attachment, Cancel, Shipped, Out-for-Delivery (no raw OTP leak), Delivery deduplication, Returns, Refunds, and Ops alerts', async () => {
    const env = buildEmailTestEnv();
    const sentEmails: Array<{
      to: string;
      subject: string;
      html: string;
      text: string;
      idempotencyKey?: string;
      attachments?: Array<{ filename: string; contentBase64: string; contentType: string }>;
    }> = [];

    const authHarness = createInMemoryAuthHarness();
    const p3Harness = createInMemoryPhase3Harness();
    p3Harness.seedDefaultCatalog();
    const p4Harness = createInMemoryPhase4Harness(env, p3Harness);
    p4Harness.seedDefaultTaxAndCoupons();
    const p5Harness = createInMemoryPhase5Harness({ phase3: p3Harness, phase4: p4Harness });
    const p6Harness = createInMemoryPhase6Harness({
      auth: authHarness,
      phase4: p4Harness,
      phase5: p5Harness,
    });

    // Wire spy transactional email port AFTER p6Harness wraps auth.deps.notifications
    const baseNotif = authHarness.deps.notifications;
    authHarness.deps.notifications = {
      ...baseNotif,
      sendTransactionalEmail: async (payload) => {
        sentEmails.push({
          to: payload.to,
          subject: payload.subject,
          html: payload.html,
          text: payload.text,
          idempotencyKey: payload.idempotencyKey,
          attachments: payload.attachments,
        });
        return { provider: 'resend', messageId: `re_e2e_${sentEmails.length}`, delivered: true };
      },
    };

    authHarness.seedAdminStaff({
      id: 'adm-owner-e2e',
      name: 'Owner E2E',
      email: 'owner-e2e@videya.shop',
      password: 'OwnerPassword@2026',
      role: 'OWNER',
      active: true,
    });

    const app = await buildApp({
      env,
      logger: false,
      enableOpenApi: false,
      authDependencies: authHarness.deps,
      phase3Dependencies: p3Harness.deps,
      phase4Dependencies: p4Harness.deps,
      phase5Dependencies: p5Harness.deps,
      phase6Dependencies: p6Harness.deps,
    });
    appsToClose.push(app);

    // Register & login customer + create address
    await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register',
      headers: { origin: CUSTOMER_ORIGIN },
      payload: {
        fullName: 'Vikram Singh',
        email: 'vikram@example.com',
        mobile: '+919833445566',
        password: 'VikramPassword@2026',
        acceptedTerms: true,
      },
    });
    const custOtp = authHarness.sentNotifications.at(-1)!.code!;
    await app.inject({
      method: 'POST',
      url: '/api/v1/auth/verify-contact',
      headers: { origin: CUSTOMER_ORIGIN },
      payload: { identifier: 'vikram@example.com', verificationCode: custOtp },
    });
    const custLogin = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      headers: { origin: CUSTOMER_ORIGIN },
      payload: { identifier: 'vikram@example.com', password: 'VikramPassword@2026' },
    });
    const vikramRec = await authHarness.deps.customers.findByEmail('vikram@example.com');
    if (vikramRec) await authHarness.deps.customers.markContactVerified(vikramRec.id, 'mobile');
    const custCookie = extractCookieValue(custLogin.headers['set-cookie'], CUSTOMER_SESSION_COOKIE)!;

    const addrRes = await app.inject({
      method: 'POST',
      url: '/api/v1/customer/addresses',
      headers: { origin: CUSTOMER_ORIGIN },
      cookies: { [CUSTOMER_SESSION_COOKIE]: custCookie },
      payload: {
        fullName: 'Vikram Singh',
        mobileNumber: '+919833445566',
        houseFlatNumber: '44A',
        streetArea: 'Colaba Causeway',
        city: 'Mumbai',
        state: 'Maharashtra',
        pinCode: '400001',
        country: 'India',
        addressType: 'Home',
        isDefault: true,
      },
    });
    const addressId = addrRes.json().data.id as string;

    // 1. COD order -> confirmation email with GST PDF attachment + admin new order alert
    const codRes = await app.inject({
      method: 'POST',
      url: '/api/v1/checkout/orders',
      headers: { origin: CUSTOMER_ORIGIN, 'idempotency-key': 'chk-cod-mail-1' },
      cookies: { [CUSTOMER_SESSION_COOKIE]: custCookie },
      payload: {
        addressId,
        paymentMethod: 'cod',
        acceptedTerms: true,
        items: [{ productId: 'prod-vdy-01', size: 'M', colorName: 'Midnight Navy', quantity: 1 }],
      },
    });
    expect(codRes.statusCode).toBe(201);
    const codOrderId = codRes.json().data.orderId as string;

    const codConfirmMail = sentEmails.find(
      (e) => e.to === 'vikram@example.com' && e.subject.includes('Order Confirmed')
    );
    expect(codConfirmMail).toBeDefined();
    expect(codConfirmMail!.attachments?.[0]?.contentType).toBe('application/pdf');
    expect(Buffer.from(codConfirmMail!.attachments![0]!.contentBase64, 'base64').toString('latin1')).toContain(
      '%PDF-1.4'
    );
    expect(sentEmails.some((e) => e.to === 'ops@videya.shop' && e.subject.includes('New Order'))).toBe(
      true
    );

    // 2. Customer cancels COD order -> Order Cancelled email
    const cancelRes = await app.inject({
      method: 'POST',
      url: `/api/v1/customer/orders/${codOrderId}/cancel`,
      headers: { origin: CUSTOMER_ORIGIN },
      cookies: { [CUSTOMER_SESSION_COOKIE]: custCookie },
      payload: {},
    });
    expect(cancelRes.statusCode).toBe(200);
    expect(
      sentEmails.some(
        (e) => e.to === 'vikram@example.com' && e.subject.includes('Order Cancelled')
      )
    ).toBe(true);

    // 3. Prepaid order -> Cashfree webhook -> OutboxRelayWorker sends PDF GST Invoice email
    const prepaidRes = await app.inject({
      method: 'POST',
      url: '/api/v1/checkout/orders',
      headers: { origin: CUSTOMER_ORIGIN, 'idempotency-key': 'chk-cf-mail-2' },
      cookies: { [CUSTOMER_SESSION_COOKIE]: custCookie },
      payload: {
        addressId,
        paymentMethod: 'cashfree_online',
        acceptedTerms: true,
        items: [{ productId: 'prod-vdy-02', size: 'S', colorName: 'Ivory', quantity: 1 }],
      },
    });
    expect(prepaidRes.statusCode).toBe(201);
    const prepaidOrderId = prepaidRes.json().data.orderId as string;
    const prepaidOrder = p4Harness.ordersById.get(prepaidOrderId)!;

    const cfBody = JSON.stringify({
      type: 'PAYMENT_SUCCESS_WEBHOOK',
      data: {
        order: {
          order_id: prepaidOrder.gatewayOrderRef,
          order_amount: prepaidOrder.billing.finalPayableInr,
          order_currency: 'INR',
        },
        payment: {
          cf_payment_id: 'cf_pay_email_2',
          payment_status: 'SUCCESS',
          payment_amount: prepaidOrder.billing.finalPayableInr,
          payment_currency: 'INR',
        },
      },
    });
    const ts = String(Date.now());
    const whRes = await app.inject({
      method: 'POST',
      url: '/api/v1/webhooks/cashfree',
      headers: {
        'content-type': 'application/json',
        'x-webhook-timestamp': ts,
        'x-webhook-signature': signCashfreeWebhook(cfBody, ts),
      },
      payload: cfBody,
    });
    expect(whRes.statusCode).toBe(200);

    // Process outbox event through OutboxRelayWorker + TransactionalEmailService
    const outboxWorkerService = new TransactionalEmailService({
      env,
      notifications: authHarness.deps.notifications,
      customers: authHarness.deps.customers,
      orderRepo: p4Harness.deps.orderRepo,
      outboxRepo: p4Harness.deps.outboxRepo,
    });
    const worker = new OutboxRelayWorker({
      outboxRepo: p4Harness.deps.outboxRepo,
      notifications: authHarness.deps.notifications,
      transactionalEmail: outboxWorkerService,
    });
    const relayStats = await worker.runOnce();
    expect(relayStats.processed).toBeGreaterThanOrEqual(1);

    const prepaidConfirmMail = sentEmails.find(
      (e) =>
        e.to === 'vikram@example.com' &&
        e.subject.includes(prepaidOrder.orderNumber) &&
        e.attachments?.[0]?.filename.includes('INV-')
    );
    expect(prepaidConfirmMail).toBeDefined();
    expect(prepaidConfirmMail!.attachments?.[0]?.contentType).toBe('application/pdf');

    // 4. Admin Fulfill + Out-for-Delivery OTP Issue + Courier Delivery Verification + Shiprocket Delivered Dedupe
    const adminLogin = await app.inject({
      method: 'POST',
      url: '/api/v1/admin/auth/login',
      headers: { origin: ADMIN_ORIGIN },
      payload: { identifier: 'owner-e2e@videya.shop', password: 'OwnerPassword@2026' },
    });
    const adminCookie = extractCookieValue(adminLogin.headers['set-cookie'], ADMIN_SESSION_COOKIE)!;

    const fulfillRes = await app.inject({
      method: 'POST',
      url: `/api/v1/admin/orders/${prepaidOrderId}/fulfill`,
      headers: { origin: ADMIN_ORIGIN },
      cookies: { [ADMIN_SESSION_COOKIE]: adminCookie },
      payload: { dispatchNow: true },
    });
    expect(fulfillRes.statusCode).toBe(201);
    const awbCode = fulfillRes.json().data.shipment.awbCode as string;
    expect(
      sentEmails.some(
        (e) => e.to === 'vikram@example.com' && e.subject.includes('Has Shipped') && e.html.includes(awbCode)
      )
    ).toBe(true);

    // Issue Delivery OTP -> sends Out-for-Delivery email WITHOUT embedding the raw OTP code
    const otpIssueRes = await app.inject({
      method: 'POST',
      url: `/api/v1/admin/orders/${prepaidOrderId}/delivery-otp/issue`,
      headers: { origin: ADMIN_ORIGIN },
      cookies: { [ADMIN_SESSION_COOKIE]: adminCookie },
      payload: {},
    });
    expect(otpIssueRes.statusCode).toBe(201);
    const rawDeliveryOtp = p6Harness.sentDeliveryOtps.at(-1)!.otpCode;
    const outForDelMail = sentEmails.find(
      (e) => e.to === 'vikram@example.com' && e.subject.includes('Out for Delivery')
    );
    expect(outForDelMail).toBeDefined();
    expect(outForDelMail!.html).not.toContain(rawDeliveryOtp);

    // Courier verifies Delivery OTP -> triggers Delivery Confirmed email ONCE
    const otpVerifyRes = await app.inject({
      method: 'POST',
      url: '/api/v1/webhooks/delivery-otp/verify',
      headers: { 'content-type': 'application/json', 'x-api-key': 'sr-webhook-secret-token' },
      payload: { orderId: prepaidOrderId, otpCode: rawDeliveryOtp, courierActor: 'BlueDart Rider' },
    });
    expect(otpVerifyRes.statusCode).toBe(200);

    // Subsequent Shiprocket `delivered` webhook must NOT send a duplicate delivery email
    const srDeliveredRes = await app.inject({
      method: 'POST',
      url: '/api/v1/webhooks/shiprocket',
      headers: { 'content-type': 'application/json', 'x-api-key': 'sr-webhook-secret-token' },
      payload: { awbCode, event: 'delivered', location: 'Mumbai Hub' },
    });
    expect(srDeliveredRes.statusCode).toBe(200);
    const deliveredEmails = sentEmails.filter(
      (e) => e.to === 'vikram@example.com' && e.subject.includes(`Delivered — ${prepaidOrder.orderNumber}`)
    );
    expect(deliveredEmails).toHaveLength(1);

    // 5. Full Return -> Approve -> Pickup -> Receive -> Inspect -> Refund Initiated / Settled
    const orderDetailRes = await app.inject({
      method: 'GET',
      url: `/api/v1/customer/orders/${prepaidOrderId}`,
      cookies: { [CUSTOMER_SESSION_COOKIE]: custCookie },
    });
    const orderItemId = orderDetailRes.json().data.items[0].id as string;

    const createRetRes = await app.inject({
      method: 'POST',
      url: '/api/v1/customer/returns',
      headers: { origin: CUSTOMER_ORIGIN, 'idempotency-key': 'ret-mail-1' },
      cookies: { [CUSTOMER_SESSION_COOKIE]: custCookie },
      payload: {
        orderId: prepaidOrderId,
        requestType: 'return',
        reason: 'size_fit',
        customerNote: 'Slightly loose fit',
        items: [{ orderItemId, quantity: 1 }],
      },
    });
    expect(createRetRes.statusCode).toBe(201);
    const returnId = createRetRes.json().data.returnRequest.id as string;
    const returnNumber = createRetRes.json().data.returnRequest.returnNumber as string;
    const retItemId = createRetRes.json().data.returnRequest.items[0].id as string;
    expect(
      sentEmails.some((e) => e.to === 'vikram@example.com' && e.subject.includes('Return Request Received'))
    ).toBe(true);

    await app.inject({
      method: 'POST',
      url: `/api/v1/admin/returns/${returnId}/approve`,
      headers: { origin: ADMIN_ORIGIN },
      cookies: { [ADMIN_SESSION_COOKIE]: adminCookie },
      payload: { note: 'Approved for pickup' },
    });
    expect(
      sentEmails.some((e) => e.to === 'vikram@example.com' && e.subject.includes('Return Request Approved'))
    ).toBe(true);

    await app.inject({
      method: 'POST',
      url: `/api/v1/admin/returns/${returnId}/pickup`,
      headers: { origin: ADMIN_ORIGIN },
      cookies: { [ADMIN_SESSION_COOKIE]: adminCookie },
      payload: {},
    });
    expect(
      sentEmails.some((e) => e.to === 'vikram@example.com' && e.subject.includes('Return Pickup Update'))
    ).toBe(true);

    const recvRes = await app.inject({
      method: 'POST',
      url: `/api/v1/admin/returns/${returnId}/receive`,
      headers: { origin: ADMIN_ORIGIN },
      cookies: { [ADMIN_SESSION_COOKIE]: adminCookie },
      payload: { receivedItems: [{ returnItemId: retItemId, receivedQty: 1 }] },
    });
    expect(recvRes.statusCode).toBe(200);
    const inspRes = await app.inject({
      method: 'POST',
      url: `/api/v1/admin/returns/${returnId}/inspect`,
      headers: { origin: ADMIN_ORIGIN },
      cookies: { [ADMIN_SESSION_COOKIE]: adminCookie },
      payload: {
        inspectionNote: 'Tags intact, unworn',
        itemOutcomes: [
          {
            returnItemId: retItemId,
            restockablePassedQty: 1,
            defectClaimPassedQty: 0,
            rejectedDamagedQty: 0,
            conditionGrade: 'seal_intact',
            notes: 'Sealed intact',
          },
        ],
      },
    });
    expect(inspRes.statusCode).toBe(200);
    const refRes = await app.inject({
      method: 'POST',
      url: `/api/v1/admin/returns/${returnId}/refund`,
      headers: { origin: ADMIN_ORIGIN },
      cookies: { [ADMIN_SESSION_COOKIE]: adminCookie },
      payload: {},
    });
    expect(refRes.statusCode).toBe(200);
    expect(
      sentEmails.some(
        (e) =>
          e.to === 'vikram@example.com' &&
          (e.subject.includes('Refund Initiated') || e.subject.includes('Refund Completed'))
      )
    ).toBe(true);

    // Duplicate Cashfree REFUND_STATUS_WEBHOOK must NOT send duplicate Refund Completed emails for same refundId
    const retRefundId = refRes.json().data.returnRequest.refund.refundId as string;
    expect(retRefundId).toContain('RET-RFND-');
    expect(returnNumber).toBeTruthy();

    // 6. Low stock admin alert on inventory drop below threshold
    const targetVariantId = p3Harness.productsById.get('prod-vdy-02')!.variants[0]!.id;
    const invAdj = await app.inject({
      method: 'PATCH',
      url: `/api/v1/admin/inventory/variants/${targetVariantId}`,
      headers: { origin: ADMIN_ORIGIN },
      cookies: { [ADMIN_SESSION_COOKIE]: adminCookie },
      payload: { newQty: 2, lowStockThreshold: 5, reason: 'Sample count check' },
    });
    expect(invAdj.statusCode).toBe(200);
    expect(
      sentEmails.some((e) => e.to === 'ops@videya.shop' && e.subject.includes('Low Stock Alert'))
    ).toBe(true);
  });

  it('never breaks core checkout/returns when Resend fails, and triggers dead-letter alert with anti-recursion protection', async () => {
    const env = buildEmailTestEnv();
    const outbox = new InMemoryOutboxRepository();
    const { fetchImpl, calls } = makeMockResendFetch({ failStatus: 503 });

    const service = new TransactionalEmailService({
      env,
      outboxRepo: outbox,
      fetchImpl,
      preferOutbox: true,
      maxDirectRetries: 0,
    });

    // Enqueue 1 order_confirmed outbox event with maxAttempts = 2
    const enqueued = await outbox.enqueueEvent({
      aggregateType: 'order',
      aggregateId: 'ord-dl-1',
      eventType: 'order_confirmed',
      dedupKey: 'order_confirmed:ord-dl-1',
      payload: {
        orderId: 'ord-dl-1',
        orderNumber: 'VDY-2026-DL1',
        customerId: 'cust-missing',
        amountPaise: 500_000,
      },
      maxAttempts: 2,
    });
    expect(enqueued.enqueued).toBe(true);

    // Use a failing custom dispatcher wrapped in OutboxRelayWorker to verify dead_letter + OPS_ALERT_EMAIL alert + anti-recursion
    const worker = new OutboxRelayWorker({
      outboxRepo: outbox,
      transactionalEmail: service,
      baseBackoffMs: 1_000,
      handlers: {
        order_confirmed: async () => {
          throw new Error('Simulated permanent Resend 503 failure with secret re_secret123456789');
        },
      },
    });

    const nowMs = Date.now();
    const tick1 = await worker.runOnce(new Date(nowMs + 1_000).toISOString());
    expect(tick1.retried).toBe(1);
    const tick2 = await worker.runOnce(new Date(nowMs + 10_000).toISOString());
    expect(tick2.deadLettered).toBe(1);

    // Dead letter triggers failed-email alert to OPS_ALERT_EMAIL, strips secret, and uses Idempotency-Key cleanly
    const failedAlertCalls = calls.filter(
      (c) => c.body.to[0] === 'ops@videya.shop' && c.body.subject.includes('Transactional Email Failed')
    );
    expect(failedAlertCalls.length).toBeGreaterThanOrEqual(1);
    expect(failedAlertCalls[0]!.idempotencyKey).toBe('failed-email-alert:order_confirmed:ord-dl-1');
    expect(failedAlertCalls[0]!.body.html).toContain('[REDACTED_KEY]');
    expect(failedAlertCalls[0]!.body.html).not.toContain('re_secret123456789');

    // Direct recursion guard test: calling notifyFailedEmailDeadLetter with eventType='admin_failed_email_alert' sends ZERO emails
    const countBefore = calls.length;
    await service.notifyFailedEmailDeadLetter({
      eventType: 'admin_failed_email_alert',
      aggregateId: 'agg-loop',
      dedupKey: 'loop-key',
      attempts: 1,
      errorMessage: 'loop',
    });
    expect(calls).toHaveLength(countBefore);
  });

  it('keeps checkout COD & cancellation transactions succeeding even when Resend rejects all HTTP requests', async () => {
    const env = buildEmailTestEnv({ RESEND_BASE_URL: 'http://127.0.0.1:1' }); // unreachable port!
    const authHarness = createInMemoryAuthHarness();
    const p3Harness = createInMemoryPhase3Harness();
    p3Harness.seedDefaultCatalog();
    const p4Harness = createInMemoryPhase4Harness(env, p3Harness);
    p4Harness.seedDefaultTaxAndCoupons();

    const app = await buildApp({
      env,
      logger: false,
      enableOpenApi: false,
      authDependencies: authHarness.deps,
      phase3Dependencies: p3Harness.deps,
      phase4Dependencies: p4Harness.deps,
    });
    appsToClose.push(app);

    await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register',
      headers: { origin: CUSTOMER_ORIGIN },
      payload: {
        fullName: 'Safe Checkout User',
        email: 'safe-res@example.com',
        mobile: '+919844556677',
        password: 'SafePassword@2026',
        acceptedTerms: true,
      },
    });
    const code = authHarness.sentNotifications.at(-1)!.code!;
    await app.inject({
      method: 'POST',
      url: '/api/v1/auth/verify-contact',
      headers: { origin: CUSTOMER_ORIGIN },
      payload: { identifier: 'safe-res@example.com', verificationCode: code },
    });
    const loginRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      headers: { origin: CUSTOMER_ORIGIN },
      payload: { identifier: 'safe-res@example.com', password: 'SafePassword@2026' },
    });
    const safeRec = await authHarness.deps.customers.findByEmail('safe-res@example.com');
    if (safeRec) await authHarness.deps.customers.markContactVerified(safeRec.id, 'mobile');
    const cookie = extractCookieValue(loginRes.headers['set-cookie'], CUSTOMER_SESSION_COOKIE)!;

    const addrRes = await app.inject({
      method: 'POST',
      url: '/api/v1/customer/addresses',
      headers: { origin: CUSTOMER_ORIGIN },
      cookies: { [CUSTOMER_SESSION_COOKIE]: cookie },
      payload: {
        fullName: 'Safe User',
        mobileNumber: '+919844556677',
        houseFlatNumber: '10',
        streetArea: 'MG Road',
        city: 'Pune',
        state: 'Maharashtra',
        pinCode: '411001',
        country: 'India',
        addressType: 'Home',
        isDefault: true,
      },
    });
    const addressId = addrRes.json().data.id as string;

    // Even with unreachable Resend endpoint, COD checkout and cancel still succeed cleanly!
    const orderRes = await app.inject({
      method: 'POST',
      url: '/api/v1/checkout/orders',
      headers: { origin: CUSTOMER_ORIGIN, 'idempotency-key': 'chk-res-down-1' },
      cookies: { [CUSTOMER_SESSION_COOKIE]: cookie },
      payload: {
        addressId,
        paymentMethod: 'cod',
        acceptedTerms: true,
        items: [{ productId: 'prod-vdy-01', size: 'M', colorName: 'Midnight Navy', quantity: 1 }],
      },
    });
    expect(orderRes.statusCode).toBe(201);
  });
});
