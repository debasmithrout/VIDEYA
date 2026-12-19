import { describe, expect, it, vi } from 'vitest';
import { parseEnv } from '../src/config/env.js';
import { loadShiprocketShippingProvider } from '../src/integrations/providerLoader.js';
import type { ShippingProviderPort } from '../src/modules/shipping/ports.js';
import { CheckoutService } from '../src/modules/checkout/service.js';
import { createUnconfiguredPaymentProvider, createUnconfiguredPaymentRepository } from '../src/modules/payments/ports.js';
import { createInMemoryPhase3Harness } from './helpers/inMemoryPhase3Deps.js';

function createMockShiprocketAdapter() {
  const calls = {
    calculateShippingQuote: vi.fn(async () => ({
      serviceable: true,
      deliveryFeePaise: 9900,
      packagingFeePaise: 0,
      otherChargesPaise: 0,
      estimatedDays: 4,
      courierName: 'MockExpress',
    })),
    checkCodServiceability: vi.fn(async () => ({
      eligible: true,
      reason: undefined,
    })),
    createShipment: vi.fn(async () => ({
      provider: 'shiprocket',
      shipmentId: 'ship-1',
      awbCode: 'AWB-1',
      courierName: 'MockExpress',
      trackingUrl: null,
      status: 'created',
      rawStatus: 'NEW',
    })),
    createReversePickup: vi.fn(async () => ({
      provider: 'shiprocket',
      pickupId: 'ret-1',
      awbCode: 'RAWB-1',
      courierName: 'MockExpress',
      status: 'scheduled',
    })),
  };

  const adapter: ShippingProviderPort = {
    isConfigured: () => true,
    calculateShippingQuote: calls.calculateShippingQuote,
    checkCodServiceability: calls.checkCodServiceability,
    createShipment: calls.createShipment,
    createReversePickup: calls.createReversePickup,
    verifyWebhookSignature: () => true,
  };

  return { adapter, calls };
}

describe('Shiprocket independent capability controls', () => {
  it('defaults all capabilities to false even when Shiprocket credentials are present', () => {
    const env = parseEnv({
      NODE_ENV: 'test',
      SHIPROCKET_EMAIL: 'ops@example.com',
      SHIPROCKET_PASSWORD: 'fake-test-password',
    });

    expect(env.shiprocket.configured).toBe(true);
    expect(env.shiprocket.quotesEnabled).toBe(false);
    expect(env.shiprocket.shipmentsEnabled).toBe(false);
    expect(env.shiprocket.codEnabled).toBe(false);
  });

  it('requires credentials even when capability flags are set to true', () => {
    const env = parseEnv({
      NODE_ENV: 'test',
      SHIPROCKET_QUOTES_ENABLED: 'true',
      SHIPROCKET_SHIPMENTS_ENABLED: 'true',
      COD_ENABLED: 'true',
    });

    expect(env.shiprocket.configured).toBe(false);
    expect(env.shiprocket.quotesEnabled).toBe(false);
    expect(env.shiprocket.shipmentsEnabled).toBe(false);
    expect(env.shiprocket.codEnabled).toBe(false);
  });

  it('allows quotes ONLY when SHIPROCKET_QUOTES_ENABLED=true and blocks COD, shipments, and reverse pickups with 0 outbound calls', async () => {
    const { adapter, calls } = createMockShiprocketAdapter();
    const env = parseEnv({
      NODE_ENV: 'test',
      SHIPROCKET_EMAIL: 'ops@example.com',
      SHIPROCKET_PASSWORD: 'fake-test-password',
      SHIPROCKET_QUOTES_ENABLED: 'true',
      SHIPROCKET_SHIPMENTS_ENABLED: 'false',
      COD_ENABLED: 'false',
    });

    const provider = await loadShiprocketShippingProvider(env, {
      exists: () => true,
      importModule: async () => ({
        createShiprocketAdapterFromEnv: () => adapter,
      }),
    });

    expect(provider.isConfigured()).toBe(true);
    expect(provider.isQuotesEnabled?.()).toBe(true);
    expect(provider.isShipmentsEnabled?.()).toBe(false);
    expect(provider.isCodEnabled?.()).toBe(false);

    // Allowed: shipping quote
    const quote = await provider.calculateShippingQuote({
      destinationPinCode: '110001',
      destinationState: 'Delhi',
      subtotalPaise: 199900,
      totalWeightGrams: 400,
      itemCount: 1,
    });
    expect(quote.serviceable).toBe(true);
    expect(calls.calculateShippingQuote).toHaveBeenCalledTimes(1);

    // Blocked: COD serviceability (0 outbound calls)
    const cod = await provider.checkCodServiceability('110001', 199900);
    expect(cod.eligible).toBe(false);
    expect(cod.reason).toContain('COD_ENABLED=false');
    expect(calls.checkCodServiceability).toHaveBeenCalledTimes(0);

    // Blocked: shipment booking / AWB generation (0 outbound calls)
    await expect(
      provider.createShipment!({
        orderId: 'ord-1',
        orderNumber: 'VDY-1',
        customerName: 'Test',
        customerPhone: '+919999999999',
        shippingAddressLine: '12 St',
        destinationCity: 'New Delhi',
        destinationState: 'Delhi',
        destinationPinCode: '110001',
        items: [{ sku: 'SKU-1', name: 'Tee', quantity: 1, unitPricePaise: 199900 }],
        totalWeightGrams: 400,
        paymentMethod: 'prepaid',
        collectibleAmountPaise: 0,
      })
    ).rejects.toMatchObject({
      statusCode: 503,
      code: 'SHIPPING_SHIPMENTS_DISABLED',
    });
    expect(calls.createShipment).toHaveBeenCalledTimes(0);

    // Blocked: reverse pickup scheduling (0 outbound calls)
    await expect(
      provider.createReversePickup!({
        returnId: 'ret-1',
        orderId: 'ord-1',
        orderNumber: 'VDY-1',
        customerName: 'Test',
        customerPhone: '+919999999999',
        pickupAddressLine: '12 St',
        pickupCity: 'New Delhi',
        pickupState: 'Delhi',
        pickupPinCode: '110001',
        items: [{ sku: 'SKU-1', name: 'Tee', quantity: 1, unitPricePaise: 199900 }],
      })
    ).rejects.toMatchObject({
      statusCode: 503,
      code: 'SHIPPING_SHIPMENTS_DISABLED',
    });
    expect(calls.createReversePickup).toHaveBeenCalledTimes(0);

    // Checkout payment methods MUST still report COD disabled!
    const p3 = createInMemoryPhase3Harness();
    const unconf = { isConfigured: () => false };
    const checkout = new CheckoutService(env, {
      catalogRepo: p3.deps.catalogRepo,
      addressRepo: p3.deps.addressRepo,
      orderRepo: unconf as never,
      couponRepo: unconf as never,
      taxRepo: unconf as never,
      idempotencyRepo: unconf as never,
      paymentRepo: createUnconfiguredPaymentRepository(),
      paymentProvider: createUnconfiguredPaymentProvider(),
      shippingProvider: provider,
    });
    const methods = checkout.getPaymentMethods();
    const codMethod = methods.find((m) => m.id === 'cod');
    const cashfreeMethod = methods.find((m) => m.id === 'cashfree_online');
    expect(codMethod?.enabled).toBe(false);
    expect(cashfreeMethod?.enabled).toBe(false);
  });

  it('blocks quotes when only COD_ENABLED=true (independent flags)', async () => {
    const { adapter, calls } = createMockShiprocketAdapter();
    const env = parseEnv({
      NODE_ENV: 'test',
      SHIPROCKET_EMAIL: 'ops@example.com',
      SHIPROCKET_PASSWORD: 'fake-test-password',
      SHIPROCKET_QUOTES_ENABLED: 'false',
      SHIPROCKET_SHIPMENTS_ENABLED: 'false',
      COD_ENABLED: 'true',
    });

    const provider = await loadShiprocketShippingProvider(env, {
      exists: () => true,
      importModule: async () => ({
        createShiprocketAdapterFromEnv: () => adapter,
      }),
    });

    expect(provider.isQuotesEnabled?.()).toBe(false);
    expect(provider.isShipmentsEnabled?.()).toBe(false);
    expect(provider.isCodEnabled?.()).toBe(true);

    await expect(
      provider.calculateShippingQuote({
        destinationPinCode: '110001',
        destinationState: 'Delhi',
        subtotalPaise: 199900,
        totalWeightGrams: 400,
        itemCount: 1,
      })
    ).rejects.toMatchObject({
      statusCode: 503,
      code: 'SHIPPING_QUOTES_DISABLED',
    });
    expect(calls.calculateShippingQuote).toHaveBeenCalledTimes(0);
  });
});
