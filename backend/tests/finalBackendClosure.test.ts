import { describe, expect, it, vi } from 'vitest';
import { PaymentService } from '../src/modules/payments/service.js';
import type { OrderRecord } from '../src/modules/orders/types.js';
import type { CartItemRecord } from '../src/modules/cart/types.js';

function makeCartItem(overrides: Partial<CartItemRecord> = {}): CartItemRecord {
  return {
    id: 'cart-1',
    customerId: 'cust-1',
    productId: 'prod-a',
    variantId: 'var-a-m',
    quantity: 2,
    createdAt: '2026-12-23T00:00:00.000Z',
    updatedAt: '2026-12-23T00:00:00.000Z',
    ...overrides,
  };
}

function makeOrder(paymentStatus: 'paid' | 'pending' | 'failed', qty = 1): OrderRecord {
  return {
    id: 'ord-1',
    orderNumber: 'VDY-2026-RETRY01',
    gatewayOrderRef: 'vdy_cf_retry01',
    customerId: 'cust-1',
    orderStatus: paymentStatus === 'paid' ? 'confirmed' : 'payment_pending',
    paymentStatus,
    paymentMethod: 'cashfree_online',
    reservationStatus: paymentStatus === 'paid' ? 'committed' : 'reserved',
    invoiceNumber: paymentStatus === 'paid' ? 'INV-2026-RETRY01' : null,
    invoiceIssuedAt: paymentStatus === 'paid' ? '2026-12-23T10:00:00.000Z' : null,
    invoiceAvailable: paymentStatus === 'paid',
    estimatedDeliveryText: '3-5 business days',
    trackingNumber: null,
    courierName: null,
    deliveryOtpStatus: 'unavailable',
    deliveryOtpVerifiedAt: null,
    expiresAt: null,
    shippingAddress: {
      id: 'addr-1',
      fullName: 'Buyer',
      mobileNumber: '+919876543210',
      houseFlatNumber: '1A',
      streetArea: 'Road',
      city: 'Delhi',
      state: 'Delhi',
      pinCode: '110001',
      country: 'India',
      addressType: 'Home',
      isDefault: true,
    },
    billing: {
      currency: 'INR',
      productSubtotalPaise: 200_000,
      productDiscountPaise: 0,
      couponCode: null,
      couponDiscountPaise: 0,
      deliveryFeePaise: 9_900,
      packagingFeePaise: 0,
      otherFeePaise: 0,
      taxableAmountPaise: 190_381,
      cgstPaise: 4_759,
      sgstPaise: 4_760,
      igstPaise: 0,
      roundingAdjustmentInr: -1,
      taxInclusive: true,
      taxMode: 'intra_state_cgst_sgst',
      sellerState: 'Delhi',
      sellerGstin: '07AABCU9603R1ZM',
      supplyState: 'Delhi',
      finalPayablePaise: 209_800,
      finalPayableInr: 2098,
    },
    items: [
      {
        id: 'item-1',
        orderId: 'ord-1',
        productId: 'prod-a',
        variantId: 'var-a-m',
        slug: 'tee',
        title: 'Tee',
        subtitle: '',
        sku: 'TEE-M',
        hsnCode: '6109',
        size: 'M',
        colorName: 'Black',
        quantity: qty,
        unitMrpPaise: 200_000,
        unitSellingPaise: 200_000,
        unitDiscountPaise: 0,
        couponDiscountAllocatedPaise: 0,
        netLineAmountPaise: 200_000,
        gstRatePercent: 5,
        taxableAmountPaise: 190_381,
        cgstPaise: 4_759,
        sgstPaise: 4_760,
        igstPaise: 0,
        totalTaxPaise: 9_519,
        lineTotalWithTaxPaise: 200_000,
        publicId: '',
      },
    ],
    timeline: [],
    createdAt: '2026-12-23T10:00:00.000Z',
    updatedAt: '2026-12-23T10:00:00.000Z',
  };
}

describe('QA-123: Surgical payment retry cart settlement', () => {
  it('decrements only purchased quantity on confirmed retry settlement and preserves unrelated items', async () => {
    const deleteItemForCustomer = vi.fn(async () => true);
    const updateItemQuantity = vi.fn(async () => null);
    const cartRepo = {
      isConfigured: () => true,
      findItemByCustomerProductVariant: vi.fn(async (_cid: string, pid: string, vid: string) =>
        pid === 'prod-a' && vid === 'var-a-m' ? makeCartItem({ quantity: 3 }) : null
      ),
      deleteItemForCustomer,
      updateItemQuantity,
    };

    const orderRepo = {
      isConfigured: () => true,
      findByIdForCustomer: vi.fn(async () => makeOrder('pending', 1)),
    };
    const paymentRepo = {
      isConfigured: () => true,
      reconcileCashfreePaymentAtomic: vi.fn(async () => ({
        outcome: 'confirmed' as const,
        order: makeOrder('paid', 1),
        paymentTransaction: null,
        outboxEventQueued: true,
      })),
    };
    const paymentProvider = {
      isConfigured: () => true,
      fetchOrderPaymentStatus: vi.fn(async () => ({
        gatewayOrderRef: 'vdy_cf_retry01',
        cfOrderId: 'SIM-CF-1',
        cfPaymentId: 'SIM-PAY-1',
        orderAmountPaise: 209_800,
        orderCurrency: 'INR',
        paymentStatus: 'PAID' as const,
      })),
    };

    const service = new PaymentService(
      orderRepo as never,
      paymentRepo as never,
      paymentProvider as never,
      undefined,
      undefined,
      cartRepo as never
    );

    const res = await service.verifyPaymentForCustomer('cust-1', 'ord-1');
    expect(res.verified).toBe(true);
    expect(updateItemQuantity).toHaveBeenCalledWith('cart-1', 'cust-1', 2);
    expect(deleteItemForCustomer).not.toHaveBeenCalled();
  });

  it('deletes purchased line completely when cart quantity equals ordered quantity', async () => {
    const deleteItemForCustomer = vi.fn(async () => true);
    const updateItemQuantity = vi.fn(async () => null);
    const cartRepo = {
      isConfigured: () => true,
      findItemByCustomerProductVariant: vi.fn(async () => makeCartItem({ quantity: 1 })),
      deleteItemForCustomer,
      updateItemQuantity,
    };

    const service = new PaymentService(
      { isConfigured: () => true, findByIdForCustomer: vi.fn(async () => makeOrder('pending', 1)) } as never,
      {
        isConfigured: () => true,
        reconcileCashfreePaymentAtomic: vi.fn(async () => ({
          outcome: 'confirmed' as const,
          order: makeOrder('paid', 1),
          paymentTransaction: null,
          outboxEventQueued: true,
        })),
      } as never,
      {
        isConfigured: () => true,
        fetchOrderPaymentStatus: vi.fn(async () => ({
          gatewayOrderRef: 'vdy_cf_retry01',
          cfOrderId: 'SIM-CF-1',
          cfPaymentId: 'SIM-PAY-1',
          orderAmountPaise: 209_800,
          orderCurrency: 'INR',
          paymentStatus: 'PAID' as const,
        })),
      } as never,
      undefined,
      undefined,
      cartRepo as never
    );

    await service.verifyPaymentForCustomer('cust-1', 'ord-1');
    expect(deleteItemForCustomer).toHaveBeenCalledWith('cart-1', 'cust-1');
    expect(updateItemQuantity).not.toHaveBeenCalled();
  });

  it('never touches cart on failed or pending verification', async () => {
    const findItem = vi.fn();
    const cartRepo = {
      isConfigured: () => true,
      findItemByCustomerProductVariant: findItem,
      deleteItemForCustomer: vi.fn(),
      updateItemQuantity: vi.fn(),
    };

    const service = new PaymentService(
      { isConfigured: () => true, findByIdForCustomer: vi.fn(async () => makeOrder('pending', 1)) } as never,
      {
        isConfigured: () => true,
        reconcileCashfreePaymentAtomic: vi.fn(async () => ({
          outcome: 'failed' as const,
          order: makeOrder('failed', 1),
          paymentTransaction: null,
          outboxEventQueued: false,
        })),
      } as never,
      {
        isConfigured: () => true,
        fetchOrderPaymentStatus: vi.fn(async () => ({
          gatewayOrderRef: 'vdy_cf_retry01',
          cfOrderId: 'SIM-CF-1',
          cfPaymentId: 'SIM-PAY-2',
          orderAmountPaise: 209_800,
          orderCurrency: 'INR',
          paymentStatus: 'FAILED' as const,
        })),
      } as never,
      undefined,
      undefined,
      cartRepo as never
    );

    const res = await service.verifyPaymentForCustomer('cust-1', 'ord-1');
    expect(res.verified).toBe(false);
    expect(findItem).not.toHaveBeenCalled();
  });
});
