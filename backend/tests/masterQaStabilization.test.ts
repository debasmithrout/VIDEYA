import { describe, expect, it, vi } from 'vitest';
import { parseEnv } from '../src/config/env.js';
import { toAdminOrderSummary } from '../src/modules/admin-orders/service.js';
import { CheckoutService } from '../src/modules/checkout/service.js';
import { OrderService } from '../src/modules/orders/service.js';
import type { OrderRecord } from '../src/modules/orders/types.js';
import type { CustomerRecord } from '../src/modules/auth/types.js';
import { ForbiddenError, ConflictError, NotFoundError } from '../src/utils/errors.js';

function makeCustomer(overrides: Partial<CustomerRecord> = {}): CustomerRecord {
  return {
    id: 'cust-test-01',
    authUserId: 'auth-test-01',
    fullName: 'QA Buyer',
    email: 'qa.buyer@videya.test',
    mobile: '+919876543210',
    emailVerified: true,
    mobileVerified: false,
    status: 'active',
    failedLoginAttempts: 0,
    lockedUntil: null,
    acceptedTermsAt: '2026-12-23T00:00:00.000Z',
    createdAt: '2026-12-23T00:00:00.000Z',
    updatedAt: '2026-12-23T00:00:00.000Z',
    ...overrides,
  };
}

function makeOrder(overrides: Partial<OrderRecord> = {}): OrderRecord {
  return {
    id: '009d1aa0-eef4-41ff-b652-ad983cd500c5',
    orderNumber: 'VDY-2026-TEST0001',
    gatewayOrderRef: 'vdy_cf_test0001',
    customerId: 'cust-test-01',
    orderStatus: 'confirmed',
    paymentStatus: 'paid',
    paymentMethod: 'cashfree_online',
    reservationStatus: 'committed',
    invoiceNumber: 'INV-2026-TEST0001',
    invoiceIssuedAt: '2026-12-23T10:00:00.000Z',
    invoiceAvailable: true,
    estimatedDeliveryText: '3-5 business days',
    trackingNumber: null,
    courierName: null,
    deliveryOtpStatus: 'unavailable',
    deliveryOtpVerifiedAt: null,
    expiresAt: null,
    shippingAddress: {
      id: 'addr-1',
      fullName: 'QA Buyer',
      mobileNumber: '+919876543210',
      houseFlatNumber: '12A',
      streetArea: 'MG Road',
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
        orderId: '009d1aa0-eef4-41ff-b652-ad983cd500c5',
        productId: 'prod-1',
        variantId: 'var-1',
        slug: 'test-tee',
        title: 'Test Tee',
        subtitle: 'Heavyweight cotton',
        sku: 'TEE-M-BLK',
        hsnCode: '6109',
        size: 'M',
        colorName: 'Black',
        quantity: 1,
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
    ...overrides,
  };
}

describe('Master QA Stabilization Regressions (QA-101, 109, 113, 115, 119)', () => {
  it('QA-119: rejects checkout for unverified mobile on BOTH prepaid and COD before DB mutation', async () => {
    const env = parseEnv({
      NODE_ENV: 'development',
      SUPABASE_URL: 'http://127.0.0.1:54321',
    });
    const acquireOrReuseKey = vi.fn();
    const createOrderWithAtomicReservation = vi.fn();

    const service = new CheckoutService(env, {
      catalogRepo: { isConfigured: () => true } as never,
      addressRepo: { isConfigured: () => true } as never,
      orderRepo: { isConfigured: () => true, createOrderWithAtomicReservation } as never,
      idempotencyRepo: { isConfigured: () => true, acquireOrReuseKey } as never,
      paymentRepo: { isConfigured: () => true } as never,
      paymentProvider: { isConfigured: () => true } as never,
      shippingProvider: { isConfigured: () => true } as never,
      taxRepo: { isConfigured: () => true } as never,
      couponRepo: { isConfigured: () => true } as never,
    });

    const unverified = makeCustomer({ mobileVerified: false });

    for (const paymentMethod of ['cashfree_online', 'cod'] as const) {
      await expect(
        service.submitOrder({
          customer: unverified,
          headerIdempotencyKey: 'chk_1234567890',
          input: {
            addressId: 'addr-1',
            paymentMethod,
            acceptedTerms: true,
            items: [{ productId: 'prod-1', size: 'M', colorName: 'Black', quantity: 1 }],
          },
        })
      ).rejects.toThrow(ForbiddenError);
    }

    expect(acquireOrReuseKey).not.toHaveBeenCalled();
    expect(createOrderWithAtomicReservation).not.toHaveBeenCalled();
  });

  it('QA-101, QA-113, QA-115: AdminOrderSummaryDto exposes accurate paymentProvider and refundEligible', () => {
    const paidOnline = toAdminOrderSummary(makeOrder({ paymentMethod: 'cashfree_online', paymentStatus: 'paid' }));
    expect(paidOnline.paymentProvider).toBe('Cashfree');
    expect(paidOnline.refundEligible).toBe(true);
    expect(paidOnline.orderNumber).toBe('VDY-2026-TEST0001');
    expect(paidOnline.itemCount).toBe(1);

    const refundRequired = toAdminOrderSummary(
      makeOrder({ orderStatus: 'cancelled', paymentMethod: 'cashfree_online', paymentStatus: 'refund_required' })
    );
    expect(refundRequired.refundEligible).toBe(true);

    const refunded = toAdminOrderSummary(
      makeOrder({ orderStatus: 'refunded', paymentMethod: 'cashfree_online', paymentStatus: 'refunded' })
    );
    expect(refunded.refundEligible).toBe(false);

    const codPending = toAdminOrderSummary(
      makeOrder({ orderStatus: 'confirmed', paymentMethod: 'cod', paymentStatus: 'pending' })
    );
    expect(codPending.paymentProvider).toBe('COD');
    expect(codPending.refundEligible).toBe(false);
  });

  it('QA-109: customer invoice PDF enforces ownership and payment eligibility', async () => {
    const paidOrder = makeOrder();
    const unpaidOrder = makeOrder({ invoiceAvailable: false, invoiceNumber: null, paymentStatus: 'pending' });

    const orderRepo = {
      isConfigured: () => true,
      findByIdForCustomer: vi.fn(async (orderId: string, customerId: string) => {
        if (customerId !== 'cust-test-01') return null;
        if (orderId === 'paid') return paidOrder;
        if (orderId === 'unpaid') return unpaidOrder;
        return null;
      }),
    };

    const service = new OrderService(orderRepo as never);

    const pdf = await service.getCustomerOrderInvoicePdf('cust-test-01', 'paid');
    expect(pdf.filename).toBe('VIDEYA-Invoice-VDY-2026-TEST0001.pdf');
    expect(pdf.pdfBuffer.subarray(0, 5).toString('ascii')).toBe('%PDF-');

    await expect(service.getCustomerOrderInvoicePdf('cust-test-01', 'unpaid')).rejects.toThrow(ConflictError);
    await expect(service.getCustomerOrderInvoicePdf('cust-other-99', 'paid')).rejects.toThrow(NotFoundError);
  });
});
