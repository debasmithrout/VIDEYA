import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { describe, it } from 'node:test';
import {
  ShiprocketConfigurationError,
  ShiprocketHttpAdapter,
  ShiprocketProviderError,
  ShiprocketTimeoutError,
  ShiprocketValidationError,
  createShiprocketAdapterFromEnv,
} from './index.ts';

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

describe('integrations/shiprocket (mocked HTTP)', () => {
  it('treats placeholder credentials as unconfigured and fails closed', async () => {
    const adapter = createShiprocketAdapterFromEnv({
      SHIPROCKET_EMAIL: 'your-shiprocket-email@example.com',
      SHIPROCKET_PASSWORD: 'your-shiprocket-password',
      SHIPROCKET_WEBHOOK_TOKEN: 'your-shiprocket-webhook-token',
    });

    assert.equal(adapter.isConfigured(), false);
    assert.equal(
      adapter.verifyWebhookSignature({
        tokenHeader: 'your-shiprocket-webhook-token',
        rawBody: '{}',
      }),
      false
    );

    await assert.rejects(
      () =>
        adapter.calculateShippingQuote({
          destinationPinCode: '400001',
          destinationState: 'Maharashtra',
          subtotalPaise: 500000,
          totalWeightGrams: 500,
          itemCount: 1,
        }),
      (err: unknown) =>
        err instanceof ShiprocketConfigurationError &&
        err.statusCode === 503 &&
        err.code === 'SHIPPING_CONFIGURATION_UNAVAILABLE'
    );

    const cod = await adapter.checkCodServiceability('400001', 500000);
    assert.equal(cod.eligible, false);
  });

  it('caches login token across concurrent calls, handles 401 refresh, and redacts logs', async () => {
    let loginCalls = 0;
    let serviceabilityCalls = 0;
    const logs: Array<{ meta: Record<string, unknown>; msg: string }> = [];
    let currentTime = 1_700_000_000_000;

    const adapter = new ShiprocketHttpAdapter(
      {
        email: 'logistics@videya.shop',
        password: 'super-secret-shiprocket-password',
        pickupPostcode: '400001',
        webhookToken: 'wh-tok-secret',
        webhookSecret: 'wh-hmac-secret',
      },
      {
        now: () => currentTime,
        logger: {
          info: (meta, msg) => logs.push({ meta, msg }),
          warn: (meta, msg) => logs.push({ meta, msg }),
          error: (meta, msg) => logs.push({ meta, msg }),
        },
        fetchImpl: async (input, init) => {
          const url = String(input);
          if (url.endsWith('/auth/login')) {
            loginCalls += 1;
            const token = loginCalls === 1 ? 'sr-jwt-token-1' : 'sr-jwt-token-2';
            return jsonResponse(200, { token });
          }

          serviceabilityCalls += 1;
          const authHeader = new Headers(init?.headers).get('Authorization');
          // Simulate expired/revoked token on the third serviceability request
          if (serviceabilityCalls === 3 && authHeader === 'Bearer sr-jwt-token-1') {
            return jsonResponse(401, { message: 'Token expired' });
          }

          return jsonResponse(200, {
            data: {
              recommended_courier_company_id: 24,
              available_courier_companies: [
                {
                  courier_company_id: 10,
                  courier_name: 'Budget Courier',
                  rate: 79,
                  cod: 1,
                  etd: '5 days',
                  blocked: 0,
                },
                {
                  courier_company_id: 24,
                  courier_name: 'BlueDart Express',
                  rate: 120.5,
                  cod: 1,
                  etd: 'Dec 20, 2026',
                  blocked: 0,
                },
              ],
            },
          });
        },
      }
    );

    // Parallel calls share single login request
    const [q1, q2] = await Promise.all([
      adapter.calculateShippingQuote({
        destinationPinCode: '560001',
        destinationState: 'Karnataka',
        subtotalPaise: 450000,
        totalWeightGrams: 700,
        itemCount: 2,
      }),
      adapter.calculateShippingQuote({
        destinationPinCode: '110001',
        destinationState: 'Delhi',
        subtotalPaise: 250000,
        totalWeightGrams: 500,
        itemCount: 1,
      }),
    ]);

    assert.equal(loginCalls, 1);
    assert.equal(q1.serviceable, true);
    assert.equal(q1.deliveryFeePaise, 12050);
    assert.equal(q1.courierName, 'BlueDart Express');
    assert.equal(q2.serviceable, true);

    // Trigger 401 on call #3 -> automatically refreshes login (#2) and succeeds on retry
    const q3 = await adapter.calculateShippingQuote({
      destinationPinCode: '400050',
      destinationState: 'Maharashtra',
      subtotalPaise: 300000,
      totalWeightGrams: 500,
      itemCount: 1,
    });
    assert.equal(loginCalls, 2);
    assert.equal(q3.deliveryFeePaise, 12050);

    // Assert zero secret leakage in structured logs
    const serializedLogs = JSON.stringify(logs);
    assert.equal(serializedLogs.includes('super-secret-shiprocket-password'), false);
    assert.equal(serializedLogs.includes('sr-jwt-token-1'), false);
    assert.equal(serializedLogs.includes('sr-jwt-token-2'), false);
    assert.equal(serializedLogs.includes('wh-tok-secret'), false);
    assert.equal(serializedLogs.includes('wh-hmac-secret'), false);
  });

  it('discovers pickup postcode from Shiprocket company settings and checks COD serviceability', async () => {
    const adapter = new ShiprocketHttpAdapter(
      {
        email: 'ops@videya.shop',
        password: 'pw',
        maxCodPayablePaise: 1_500_000,
      },
      {
        fetchImpl: async (input) => {
          const url = String(input);
          if (url.endsWith('/auth/login')) {
            return jsonResponse(200, { token: 'sr-tok' });
          }
          if (url.endsWith('/settings/company/pickup')) {
            return jsonResponse(200, {
              data: {
                shipping_address: [
                  {
                    pickup_location: 'Primary',
                    pin_code: '400013',
                    status: 1,
                    is_primary_location: 1,
                    address: 'Lower Parel Atelier',
                    city: 'Mumbai',
                    state: 'Maharashtra',
                    phone: '9876543210',
                  },
                ],
              },
            });
          }
          if (url.includes('/courier/serviceability/')) {
            assert.equal(url.includes('pickup_postcode=400013'), true);
            const isDelhi = url.includes('delivery_postcode=110001');
            return jsonResponse(200, {
              data: {
                available_courier_companies: isDelhi
                  ? [{ courier_company_id: 1, courier_name: 'Delhivery', rate: 95, cod: 1 }]
                  : [{ courier_company_id: 2, courier_name: 'Surface', rate: 95, cod: 0 }],
              },
            });
          }
          throw new Error(`Unexpected URL ${url}`);
        },
      }
    );

    const okCod = await adapter.checkCodServiceability('110001', 500000);
    assert.equal(okCod.eligible, true);
    assert.equal(okCod.maxCodPayablePaise, 1_500_000);

    const noCod = await adapter.checkCodServiceability('700001', 500000);
    assert.equal(noCod.eligible, false);

    const overCap = await adapter.checkCodServiceability('110001', 2_000_000);
    assert.equal(overCap.eligible, false);

    await assert.rejects(
      () =>
        adapter.calculateShippingQuote({
          destinationPinCode: '12AB',
          destinationState: 'Delhi',
          subtotalPaise: 1000,
          totalWeightGrams: 500,
          itemCount: 1,
        }),
      (err: unknown) => err instanceof ShiprocketValidationError && err.statusCode === 400
    );
  });

  it('creates forward shipment (with idempotent transient retry + AWB assignment) and reverse pickup', async () => {
    let createAdhocAttempts = 0;

    const adapter = new ShiprocketHttpAdapter(
      {
        email: 'ops@videya.shop',
        password: 'pw',
        pickupPostcode: '400013',
        pickupLocation: 'Primary',
        returnWarehouseAddress: {
          name: 'VIDEYA Atelier',
          address: 'Lower Parel Unit 4',
          city: 'Mumbai',
          state: 'Maharashtra',
          pinCode: '400013',
          phone: '9876543210',
        },
      },
      {
        now: () => 1_700_000_000_000,
        fetchImpl: async (input, init) => {
          const url = String(input);
          const body = init?.body ? JSON.parse(String(init.body)) : undefined;

          if (url.endsWith('/auth/login')) return jsonResponse(200, { token: 'sr-tok' });

          if (url.endsWith('/orders/create/adhoc')) {
            createAdhocAttempts += 1;
            if (createAdhocAttempts === 1) {
              return jsonResponse(503, { message: 'Temporary Shiprocket outage' });
            }
            assert.equal(body.payment_method, 'COD');
            assert.equal(body.sub_total, 2999.5);
            assert.equal(new Headers(init?.headers).get('X-Idempotency-Key'), 'ship-key-1');
            return jsonResponse(200, { order_id: 901, shipment_id: 55001 });
          }

          if (url.endsWith('/orders/create/return')) {
            assert.equal(body.pickup_pincode, '560001');
            assert.equal(body.shipping_pincode, '400013');
            return jsonResponse(200, { order_id: 902, shipment_id: 66001 });
          }

          if (url.endsWith('/courier/assign/awb')) {
            if (body.is_return === 1) {
              return jsonResponse(200, {
                awb_assign_status: 1,
                response: {
                  data: {
                    awb_code: 'AWB-RET-66001',
                    courier_name: 'Delhivery Reverse',
                  },
                },
              });
            }
            return jsonResponse(200, {
              awb_assign_status: 1,
              response: {
                data: {
                  awb_code: 'AWB-FWD-55001',
                  courier_name: 'BlueDart Air',
                },
              },
            });
          }

          throw new Error(`Unexpected URL ${url}`);
        },
      }
    );

    const forward = await adapter.createShipment({
      orderId: 'ord-1',
      orderNumber: 'ORD-2026-1001',
      customerName: 'Aarav Mehta',
      customerPhone: '+91 98222 11111',
      shippingAddressLine: '14 Bandra West',
      destinationCity: 'Mumbai',
      destinationState: 'Maharashtra',
      destinationPinCode: '400050',
      paymentMethod: 'cod',
      collectibleAmountPaise: 299950,
      items: [{ sku: 'VDY-01-M', name: 'Silk Coat', quantity: 1, unitSellingPaise: 299950 }],
      idempotencyKey: 'ship-key-1',
    });

    assert.equal(createAdhocAttempts, 2);
    assert.equal(forward.provider, 'shiprocket');
    assert.equal(forward.providerShipmentId, '55001');
    assert.equal(forward.awbCode, 'AWB-FWD-55001');
    assert.equal(forward.courierName, 'BlueDart Air');
    assert.equal(forward.trackingUrl, 'https://shiprocket.co/tracking/AWB-FWD-55001');

    const rev = await adapter.createReversePickup({
      returnId: 'ret-11223344',
      orderId: 'ord-1',
      orderNumber: 'ORD-2026-1001',
      customerName: 'Aarav Mehta',
      customerPhone: '9822211111',
      pickupAddressLine: '12 Indiranagar',
      pickupCity: 'Bengaluru',
      pickupState: 'Karnataka',
      pickupPinCode: '560001',
      items: [{ sku: 'VDY-01-M', name: 'Silk Coat', quantity: 1 }],
      idempotencyKey: 'ret-key-1',
    });

    assert.equal(rev.provider, 'shiprocket');
    assert.equal(rev.providerPickupId, '66001');
    assert.equal(rev.awbCode, 'AWB-RET-66001');
    assert.equal(rev.courierName, 'Delhivery Reverse');
  });

  it('verifies Shiprocket webhook token and optional HMAC signature fail-closed', () => {
    const tokenOnly = new ShiprocketHttpAdapter({
      email: 'ops@videya.shop',
      password: 'pw',
      webhookToken: 'sr-tok-123',
    });

    assert.equal(tokenOnly.verifyWebhookSignature({ tokenHeader: 'sr-tok-123', rawBody: '{"a":1}' }), true);
    assert.equal(tokenOnly.verifyWebhookSignature({ tokenHeader: 'wrong', rawBody: '{"a":1}' }), false);
    assert.equal(tokenOnly.verifyWebhookSignature({ rawBody: '{"a":1}' }), false);

    const tokenAndHmac = new ShiprocketHttpAdapter({
      email: 'ops@videya.shop',
      password: 'pw',
      webhookToken: 'sr-tok-123',
      webhookSecret: 'sr-hmac-secret',
    });

    const rawBody = '{"awb":"AWB123","current_status":"Delivered"}';
    const sigHex = createHmac('sha256', 'sr-hmac-secret').update(rawBody, 'utf8').digest('hex');

    assert.equal(
      tokenAndHmac.verifyWebhookSignature({ tokenHeader: 'sr-tok-123', signatureHeader: sigHex, rawBody }),
      true
    );
    assert.equal(
      tokenAndHmac.verifyWebhookSignature({ tokenHeader: 'sr-tok-123', rawBody }),
      false
    );
    assert.equal(
      tokenAndHmac.verifyWebhookSignature({
        tokenHeader: 'sr-tok-123',
        signatureHeader: 'bad-sig',
        rawBody,
      }),
      false
    );
  });

  it('maps timeouts to 504 and persistent upstream errors to 502', async () => {
    const timeoutAdapter = new ShiprocketHttpAdapter(
      { email: 'ops@videya.shop', password: 'pw', pickupPostcode: '400001' },
      {
        fetchImpl: async () => {
          const err = new Error('The operation timed out.');
          err.name = 'TimeoutError';
          throw err;
        },
      }
    );

    await assert.rejects(
      () =>
        timeoutAdapter.calculateShippingQuote({
          destinationPinCode: '400001',
          destinationState: 'Maharashtra',
          subtotalPaise: 1000,
          totalWeightGrams: 500,
          itemCount: 1,
        }),
      (err: unknown) => err instanceof ShiprocketTimeoutError && err.statusCode === 504
    );

    const badGwAdapter = new ShiprocketHttpAdapter(
      { email: 'ops@videya.shop', password: 'pw', pickupPostcode: '400001', maxTransientRetries: 0 },
      {
        fetchImpl: async (input) => {
          if (String(input).endsWith('/auth/login')) return jsonResponse(200, { token: 't' });
          return jsonResponse(500, { message: 'Internal failure' });
        },
      }
    );

    await assert.rejects(
      () =>
        badGwAdapter.calculateShippingQuote({
          destinationPinCode: '400001',
          destinationState: 'Maharashtra',
          subtotalPaise: 1000,
          totalWeightGrams: 500,
          itemCount: 1,
        }),
      (err: unknown) => err instanceof ShiprocketProviderError && err.statusCode === 502
    );
  });
});
