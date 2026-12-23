import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  isLocalCommerceSimulationActive,
  isLocalMailpitActive,
  parseEnv,
} from '../src/config/env.js';
import {
  LOCAL_SIM_PAYMENT_WEBHOOK_SECRET,
  LocalPaymentSimulatorAdapter,
} from '../src/modules/payments/localSimulatorAdapter.js';
import { LocalShippingSimulatorAdapter } from '../src/modules/shipping/localSimulatorAdapter.js';

describe('Local commerce simulation safety & determinism', () => {
  it('defaults LOCAL_COMMERCE_SIMULATION_ENABLED to false', () => {
    const env = parseEnv({
      NODE_ENV: 'development',
      SUPABASE_URL: 'http://127.0.0.1:54321',
    });
    expect(env.localCommerceSimulation.enabled).toBe(false);
    expect(isLocalCommerceSimulationActive(env)).toBe(false);
  });

  it('hard-rejects simulation in production mode', () => {
    expect(() =>
      parseEnv({
        NODE_ENV: 'production',
        CORS_ORIGINS: 'https://videya.in',
        SUPABASE_URL: 'http://127.0.0.1:54321',
        LOCAL_COMMERCE_SIMULATION_ENABLED: 'true',
      })
    ).toThrow(/NODE_ENV=production/);
  });

  it('hard-rejects simulation when SUPABASE_URL is non-loopback', () => {
    expect(() =>
      parseEnv({
        NODE_ENV: 'development',
        SUPABASE_URL: 'https://abcdefghijkl.supabase.co',
        LOCAL_COMMERCE_SIMULATION_ENABLED: 'true',
      })
    ).toThrow(/loopback host/);
  });

  it('fails closed if real Cashfree credentials conflict with simulation mode', () => {
    expect(() =>
      parseEnv({
        NODE_ENV: 'development',
        SUPABASE_URL: 'http://127.0.0.1:54321',
        LOCAL_COMMERCE_SIMULATION_ENABLED: 'true',
        CASHFREE_APP_ID: 'real_app_id_12345',
        CASHFREE_SECRET_KEY: 'real_secret_key_12345',
      })
    ).toThrow(/Cashfree credentials/);
  });

  it('fails closed if real Shiprocket credentials conflict with simulation mode', () => {
    expect(() =>
      parseEnv({
        NODE_ENV: 'development',
        SUPABASE_URL: 'http://127.0.0.1:54321',
        LOCAL_COMMERCE_SIMULATION_ENABLED: 'true',
        SHIPROCKET_EMAIL: 'ops@videya.in',
        SHIPROCKET_PASSWORD: 'secret-password-123',
      })
    ).toThrow(/Shiprocket credentials/);
  });

  it('keeps local Mailpit SMTP strictly isolated, loopback-only, and disabled in production', () => {
    const devEnv = parseEnv({
      NODE_ENV: 'development',
      SUPABASE_URL: 'http://127.0.0.1:54321',
      EMAIL_PROVIDER: 'mailpit',
      LOCAL_MAILPIT_SMTP_ENABLED: 'true',
      LOCAL_MAILPIT_SMTP_HOST: '127.0.0.1',
      LOCAL_MAILPIT_SMTP_PORT: '54325',
      EMAIL_LIVE_SEND_ENABLED: 'false',
    });
    expect(isLocalMailpitActive(devEnv)).toBe(true);
    expect(devEnv.notifications.emailProvider).toBe('mailpit');
    expect(devEnv.notifications.emailLiveSendEnabled).toBe(false);
    expect(devEnv.notifications.configured).toBe(true);

    expect(() =>
      parseEnv({
        NODE_ENV: 'production',
        CORS_ORIGINS: 'https://videya.in',
        EMAIL_PROVIDER: 'mailpit',
        LOCAL_MAILPIT_SMTP_ENABLED: 'true',
      })
    ).toThrow(/production/i);

    expect(() =>
      parseEnv({
        NODE_ENV: 'development',
        EMAIL_PROVIDER: 'mailpit',
        LOCAL_MAILPIT_SMTP_ENABLED: 'true',
        LOCAL_MAILPIT_SMTP_HOST: 'smtp.gmail.com',
      })
    ).toThrow(/loopback host/i);
  });

  it('allows simulation in development against loopback Supabase URL', () => {
    const env = parseEnv({
      NODE_ENV: 'development',
      SUPABASE_URL: 'http://127.0.0.1:54321',
      LOCAL_COMMERCE_SIMULATION_ENABLED: 'true',
    });
    expect(env.localCommerceSimulation.enabled).toBe(true);
    expect(isLocalCommerceSimulationActive(env)).toBe(true);
  });

  it('computes deterministic shipping quotes, COD caps, and synthetic shipments', async () => {
    const sim = new LocalShippingSimulatorAdapter();
    expect(sim.isConfigured()).toBe(true);

    const lowSubtotal = await sim.calculateShippingQuote({
      destinationPinCode: '110001',
      destinationState: 'Delhi',
      subtotalPaise: 200_000,
      totalWeightGrams: 500,
      itemCount: 1,
    });
    expect(lowSubtotal.serviceable).toBe(true);
    expect(lowSubtotal.deliveryFeePaise).toBe(9_900);

    const highSubtotal = await sim.calculateShippingQuote({
      destinationPinCode: '110001',
      destinationState: 'Delhi',
      subtotalPaise: 500_000,
      totalWeightGrams: 500,
      itemCount: 1,
    });
    expect(highSubtotal.serviceable).toBe(true);
    expect(highSubtotal.deliveryFeePaise).toBe(0);

    const badPin = await sim.calculateShippingQuote({
      destinationPinCode: '000',
      destinationState: 'Delhi',
      subtotalPaise: 200_000,
      totalWeightGrams: 500,
      itemCount: 1,
    });
    expect(badPin.serviceable).toBe(false);

    const codOk = await sim.checkCodServiceability('110001', 1_000_000);
    expect(codOk.eligible).toBe(true);
    const codHigh = await sim.checkCodServiceability('110001', 3_000_000);
    expect(codHigh.eligible).toBe(false);

    const shp = await sim.createShipment({
      orderId: 'ord-123456',
      orderNumber: 'VDY-2026-ABCD',
      customerName: 'Test Buyer',
      customerPhone: '9876543210',
      shippingAddressLine: '123 Test St',
      destinationCity: 'New Delhi',
      destinationState: 'Delhi',
      destinationPinCode: '110001',
      paymentMethod: 'cod',
      collectibleAmountPaise: 209_900,
      items: [{ sku: 'SKU1', name: 'Coat', quantity: 1, unitSellingPaise: 200_000 }],
    });
    expect(shp.awbCode.startsWith('SIM-AWB-')).toBe(true);
  });

  it('supports simulated payment lifecycle, webhook HMAC, and refunds', async () => {
    const sim = new LocalPaymentSimulatorAdapter();
    expect(sim.isConfigured()).toBe(true);

    const created = await sim.createGatewayOrder({
      gatewayOrderRef: 'vdy_cf_test001',
      amountPaise: 250_000,
      currency: 'INR',
      customer: { id: 'c1', name: 'Test', email: 'test@videya.test', phone: '9876543210' },
    });
    expect(created.paymentSessionId.startsWith('sim_session_')).toBe(true);

    const initial = await sim.fetchOrderPaymentStatus('vdy_cf_test001');
    expect(initial.paymentStatus).toBe('PENDING');

    sim.setSimulatedOutcome({ gatewayOrderRef: 'vdy_cf_test001', outcome: 'FAILED' });
    const failed = await sim.fetchOrderPaymentStatus('vdy_cf_test001');
    expect(failed.paymentStatus).toBe('FAILED');
    expect(failed.cfPaymentId?.startsWith('SIM-PAY-')).toBe(true);

    sim.setSimulatedOutcome({ gatewayOrderRef: 'vdy_cf_test001', outcome: 'PAID' });
    const paid = await sim.fetchOrderPaymentStatus('vdy_cf_test001');
    expect(paid.paymentStatus).toBe('PAID');
    expect(paid.orderAmountPaise).toBe(250_000);

    const ts = '1700000000';
    const rawBody = '{"type":"PAYMENT_SUCCESS_WEBHOOK"}';
    const sig = createHmac('sha256', LOCAL_SIM_PAYMENT_WEBHOOK_SECRET)
      .update(`${ts}${rawBody}`, 'utf8')
      .digest('base64');
    expect(sim.verifyWebhookSignature({ signatureHeader: sig, timestampHeader: ts, rawBody })).toBe(true);
    expect(sim.verifyWebhookSignature({ signatureHeader: 'bad', timestampHeader: ts, rawBody })).toBe(false);

    const refund = await sim.initiateRefund({
      gatewayOrderRef: 'vdy_cf_test001',
      refundId: 'rfd_01',
      refundAmountPaise: 250_000,
      refundNote: 'Local QA test refund',
    });
    expect(refund.cfRefundId.startsWith('SIM-RFD-')).toBe(true);
    expect(refund.refundStatus).toBe('SUCCESS');
  });
});
