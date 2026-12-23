import { describe, expect, it } from 'vitest';
import { computeProRataCreditNoteReversal } from '../src/modules/credit-notes/service.js';
import type { OrderRecord } from '../src/modules/orders/types.js';

function makeOrder(): OrderRecord {
  return {
    id: 'ord-cn-1',
    orderNumber: 'VDY-2026-CNTEST01',
    gatewayOrderRef: 'vdy_cf_cn01',
    customerId: 'cust-1',
    orderStatus: 'delivered',
    paymentStatus: 'paid',
    paymentMethod: 'cashfree_online',
    reservationStatus: 'committed',
    invoiceNumber: 'INV-2026-CN01',
    invoiceIssuedAt: '2026-12-23T00:00:00.000Z',
    invoiceAvailable: true,
    estimatedDeliveryText: 'Delivered',
    trackingNumber: 'SIM-AWB-1',
    courierName: 'VIDEYA-LOCAL-SIM',
    deliveryOtpStatus: 'delivery_completed',
    deliveryOtpVerifiedAt: '2026-12-23T00:00:00.000Z',
    expiresAt: null,
    shippingAddress: {
      id: 'addr-1',
      fullName: 'Buyer',
      mobileNumber: '+919876543210',
      houseFlatNumber: '1',
      streetArea: 'St',
      city: 'Delhi',
      state: 'Delhi',
      pinCode: '110001',
      country: 'India',
      addressType: 'Home',
      isDefault: true,
    },
    billing: {
      currency: 'INR',
      productSubtotalPaise: 699_800,
      productDiscountPaise: 0,
      couponCode: null,
      couponDiscountPaise: 0,
      deliveryFeePaise: 0,
      packagingFeePaise: 0,
      otherFeePaise: 0,
      taxableAmountPaise: 593_051,
      cgstPaise: 53_374,
      sgstPaise: 53_375,
      igstPaise: 0,
      roundingAdjustmentInr: -1,
      taxInclusive: true,
      taxMode: 'intra_state_cgst_sgst',
      sellerState: 'Delhi',
      sellerGstin: '07AABCU9603R1ZM',
      supplyState: 'Delhi',
      finalPayablePaise: 699_800,
      finalPayableInr: 6998,
    },
    items: [],
    timeline: [],
    createdAt: '2026-12-23T00:00:00.000Z',
    updatedAt: '2026-12-23T00:00:00.000Z',
  };
}

describe('Work Package 1: Pro-rata Credit Note GST Reversal', () => {
  it('reconciles full refund reversal to the exact single paisa', () => {
    const rev = computeProRataCreditNoteReversal(makeOrder(), 699_800);
    expect(rev.cgstReversalPaise).toBe(53_374);
    expect(rev.sgstReversalPaise).toBe(53_375);
    expect(rev.igstReversalPaise).toBe(0);
    expect(rev.taxableReversalPaise).toBe(593_051);
    expect(
      rev.taxableReversalPaise + rev.cgstReversalPaise + rev.sgstReversalPaise + rev.igstReversalPaise
    ).toBe(699_800);
  });

  it('reconciles partial refund (50%) reversal to the exact single paisa', () => {
    const rev = computeProRataCreditNoteReversal(makeOrder(), 349_900);
    expect(
      rev.taxableReversalPaise + rev.cgstReversalPaise + rev.sgstReversalPaise + rev.igstReversalPaise
    ).toBe(349_900);
    expect(rev.igstReversalPaise).toBe(0);
  });

  it('returns zeroes for zero refund amount', () => {
    const rev = computeProRataCreditNoteReversal(makeOrder(), 0);
    expect(rev).toEqual({
      taxableReversalPaise: 0,
      cgstReversalPaise: 0,
      sgstReversalPaise: 0,
      igstReversalPaise: 0,
    });
  });
});
