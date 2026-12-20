import { describe, expect, it } from 'vitest';
import { GstCalculationService } from '../src/modules/gst/service.js';
import type { SellerTaxConfig } from '../src/modules/gst/types.js';
import { buildOrderInvoiceDtoForDocument } from '../src/modules/orders/invoicePdf.js';
import { toCustomerOrderDto } from '../src/modules/orders/service.js';
import type { OrderRecord } from '../src/modules/orders/types.js';

const SELLER_MAHARASHTRA_INCLUSIVE: SellerTaxConfig = {
  sellerState: 'Maharashtra',
  sellerGstin: '27AAACV1234F1Z5',
  taxInclusive: true,
};

const SELLER_MAHARASHTRA_EXCLUSIVE: SellerTaxConfig = {
  sellerState: 'Maharashtra',
  sellerGstin: '27AAACV1234F1Z5',
  taxInclusive: false,
};

describe('GST Calculation Engine (GstCalculationService)', () => {
  const gstService = new GstCalculationService();

  it('calculates intra-state CGST + SGST accurately for tax-inclusive apparel pricing with paise conservation', () => {
    const result = gstService.calculateOrderGst({
      sellerConfig: SELLER_MAHARASHTRA_INCLUSIVE,
      supplyState: '  maharashtra  ',
      lines: [
        {
          lineId: 'line-1',
          productId: 'prod-1',
          hsnCode: '620111',
          gstRatePercent: 12,
          lineNetAmountPaise: 1_899_000, // INR 18,990.00 inclusive of 12% GST
        },
      ],
    });

    expect(result.taxMode).toBe('intra_state_cgst_sgst');
    expect(result.igstPaise).toBe(0);
    expect(result.igstInr).toBe(0);
    // 1899000 * 10000 / 11200 = 1695535.71 -> 1695536 paise taxable; tax = 203464 paise
    expect(result.taxableAmountPaise).toBe(1_695_536);
    expect(result.totalTaxPaise).toBe(203_464);
    expect(result.cgstPaise + result.sgstPaise).toBe(result.totalTaxPaise);
    expect(result.taxableAmountPaise + result.totalTaxPaise).toBe(1_899_000);
    expect(result.totalWithTaxPaise).toBe(1_899_000);
  });

  it('calculates inter-state IGST exclusively when customer state differs from seller state', () => {
    const result = gstService.calculateOrderGst({
      sellerConfig: SELLER_MAHARASHTRA_INCLUSIVE,
      supplyState: 'Karnataka',
      lines: [
        {
          lineId: 'line-1',
          productId: 'prod-1',
          hsnCode: '611020',
          gstRatePercent: 5,
          lineNetAmountPaise: 899_000, // INR 8,990.00 inclusive of 5% GST
        },
      ],
    });

    expect(result.taxMode).toBe('inter_state_igst');
    expect(result.cgstPaise).toBe(0);
    expect(result.sgstPaise).toBe(0);
    expect(result.igstPaise).toBe(result.totalTaxPaise);
    expect(result.taxableAmountPaise + result.igstPaise).toBe(899_000);
  });

  it('supports mixed product tax rates across multiple lines and odd-paise CGST/SGST splitting', () => {
    const result = gstService.calculateOrderGst({
      sellerConfig: SELLER_MAHARASHTRA_INCLUSIVE,
      supplyState: 'Maharashtra',
      lines: [
        {
          lineId: 'coat-12',
          productId: 'prod-coat',
          hsnCode: '620111',
          gstRatePercent: 12,
          lineNetAmountPaise: 1_000_000,
        },
        {
          lineId: 'acc-18',
          productId: 'prod-belt',
          hsnCode: '420330',
          gstRatePercent: 18,
          lineNetAmountPaise: 500_005, // triggers odd paise rounding test
        },
        {
          lineId: 'knit-5',
          productId: 'prod-knit',
          hsnCode: '611011',
          gstRatePercent: 5,
          lineNetAmountPaise: 250_000,
        },
      ],
    });

    expect(result.lines).toHaveLength(3);
    expect(result.totalWithTaxPaise).toBe(1_750_005);
    expect(result.taxableAmountPaise + result.totalTaxPaise).toBe(1_750_005);
    expect(result.cgstPaise + result.sgstPaise).toBe(result.totalTaxPaise);
    expect(result.igstPaise).toBe(0);
  });

  it('calculates tax-exclusive GST when configured taxInclusive=false', () => {
    const result = gstService.calculateOrderGst({
      sellerConfig: SELLER_MAHARASHTRA_EXCLUSIVE,
      supplyState: 'Delhi',
      lines: [
        {
          lineId: 'line-excl',
          productId: 'prod-1',
          hsnCode: '620342',
          gstRatePercent: 12,
          lineNetAmountPaise: 1_000_000, // INR 10,000 + 12% GST
        },
      ],
    });

    expect(result.taxInclusive).toBe(false);
    expect(result.taxMode).toBe('inter_state_igst');
    expect(result.taxableAmountPaise).toBe(1_000_000);
    expect(result.igstPaise).toBe(120_000);
    expect(result.totalWithTaxPaise).toBe(1_120_000);
  });

  it('fails closed when seller tax config, supply state, HSN code, or GST rate is missing or invalid', () => {
    expect(() =>
      gstService.calculateOrderGst({
        sellerConfig: null,
        supplyState: 'Karnataka',
        lines: [
          {
            lineId: '1',
            productId: 'p1',
            hsnCode: '620111',
            gstRatePercent: 12,
            lineNetAmountPaise: 100_000,
          },
        ],
      })
    ).toThrow(/GST registration/i);

    expect(() =>
      gstService.calculateOrderGst({
        sellerConfig: { sellerState: 'Maharashtra', sellerGstin: 'BAD_GSTIN', taxInclusive: true },
        supplyState: 'Karnataka',
        lines: [
          {
            lineId: '1',
            productId: 'p1',
            hsnCode: '620111',
            gstRatePercent: 12,
            lineNetAmountPaise: 100_000,
          },
        ],
      })
    ).toThrow(/GSTIN/i);

    expect(() =>
      gstService.calculateOrderGst({
        sellerConfig: SELLER_MAHARASHTRA_INCLUSIVE,
        supplyState: '   ',
        lines: [
          {
            lineId: '1',
            productId: 'p1',
            hsnCode: '620111',
            gstRatePercent: 12,
            lineNetAmountPaise: 100_000,
          },
        ],
      })
    ).toThrow(/shipping state/i);

    expect(() =>
      gstService.calculateOrderGst({
        sellerConfig: SELLER_MAHARASHTRA_INCLUSIVE,
        supplyState: 'Maharashtra',
        lines: [
          {
            lineId: '1',
            productId: 'p1',
            hsnCode: null,
            gstRatePercent: 12,
            lineNetAmountPaise: 100_000,
          },
        ],
      })
    ).toThrow(/HSN code/i);

    expect(() =>
      gstService.calculateOrderGst({
        sellerConfig: SELLER_MAHARASHTRA_INCLUSIVE,
        supplyState: 'Maharashtra',
        lines: [
          {
            lineId: '1',
            productId: 'p1',
            hsnCode: '620111',
            gstRatePercent: null,
            lineNetAmountPaise: 100_000,
          },
        ],
      })
    ).toThrow(/GST rate/i);
  });

  it('eliminates the Delhi 1-rupee tax-inclusive discrepancy (1999 @ 5% -> 1903 + 48 + 48 = 1999, roundingAdjustmentInr = 0)', () => {
    const delhiSeller: SellerTaxConfig = {
      sellerState: 'Delhi',
      sellerGstin: '07AABCU9603R1ZM',
      taxInclusive: true,
    };

    const intraDelhi = gstService.calculateOrderGst({
      sellerConfig: delhiSeller,
      supplyState: 'Delhi',
      lines: [
        {
          lineId: 'var-tee',
          productId: 'prod-local-test-tee',
          hsnCode: '610910',
          gstRatePercent: 5,
          lineNetAmountPaise: 199_900,
        },
      ],
    });

    expect(intraDelhi.taxMode).toBe('intra_state_cgst_sgst');
    // Paise level stays exact: 190381 + 4759 + 4760 = 199900
    expect(intraDelhi.taxableAmountPaise).toBe(190_381);
    expect(intraDelhi.cgstPaise + intraDelhi.sgstPaise).toBe(9_519);
    expect(intraDelhi.taxableAmountPaise + intraDelhi.totalTaxPaise).toBe(199_900);
    // Projected INR invariant: CGST === SGST, CGST+SGST === totalTaxInr, taxable+tax === 1999, roundingAdjustmentInr === 0
    expect(intraDelhi.cgstInr).toBe(48);
    expect(intraDelhi.sgstInr).toBe(48);
    expect(intraDelhi.totalTaxInr).toBe(96);
    expect(intraDelhi.taxableAmountInr).toBe(1903);
    expect(
      intraDelhi.taxableAmountInr + intraDelhi.cgstInr + intraDelhi.sgstInr + intraDelhi.igstInr
    ).toBe(1999);
    expect(intraDelhi.roundingAdjustmentInr).toBe(0);

    const interMaha = gstService.calculateOrderGst({
      sellerConfig: delhiSeller,
      supplyState: 'Maharashtra',
      lines: [
        {
          lineId: 'var-tee',
          productId: 'prod-local-test-tee',
          hsnCode: '610910',
          gstRatePercent: 5,
          lineNetAmountPaise: 199_900,
        },
      ],
    });

    expect(interMaha.taxMode).toBe('inter_state_igst');
    expect(interMaha.taxableAmountInr).toBe(1904);
    expect(interMaha.igstInr).toBe(95);
    expect(interMaha.totalTaxInr).toBe(95);
    expect(interMaha.taxableAmountInr + interMaha.igstInr).toBe(1999);
    expect(interMaha.roundingAdjustmentInr).toBe(0);
  });

  it('upholds taxable + cgst + sgst + igst === gross and CGST === SGST across 1..10000 INR, multi-qty, and mixed rates', () => {
    const delhiSeller: SellerTaxConfig = {
      sellerState: 'Delhi',
      sellerGstin: '07AABCU9603R1ZM',
      taxInclusive: true,
    };

    for (const rate of [5, 12, 18]) {
      for (let inr = 1; inr <= 10_000; inr += 1) {
        const grossPaise = inr * 100;
        const intra = gstService.calculateOrderGst({
          sellerConfig: delhiSeller,
          supplyState: 'Delhi',
          lines: [{ lineId: 'l', productId: 'p', hsnCode: '620111', gstRatePercent: rate, lineNetAmountPaise: grossPaise }],
        });
        expect(intra.cgstInr).toBe(intra.sgstInr);
        expect(intra.cgstInr + intra.sgstInr).toBe(intra.totalTaxInr);
        expect(intra.taxableAmountInr + intra.totalTaxInr).toBe(inr);
        expect(intra.roundingAdjustmentInr).toBe(0);
        expect(intra.taxableAmountPaise + intra.cgstPaise + intra.sgstPaise).toBe(grossPaise);

        const inter = gstService.calculateOrderGst({
          sellerConfig: delhiSeller,
          supplyState: 'Maharashtra',
          lines: [{ lineId: 'l', productId: 'p', hsnCode: '620111', gstRatePercent: rate, lineNetAmountPaise: grossPaise }],
        });
        expect(inter.taxableAmountInr + inter.igstInr).toBe(inr);
        expect(inter.roundingAdjustmentInr).toBe(0);
        expect(inter.taxableAmountPaise + inter.igstPaise).toBe(grossPaise);
      }
    }

    // Multi-qty + mixed rate + odd rupee totals (including discounted odd paise)
    for (const priceInr of [1001, 1999, 2499, 3499]) {
      for (const qty of [1, 2, 3, 5, 10]) {
        const grossInr = priceInr * qty;
        const multi = gstService.calculateOrderGst({
          sellerConfig: delhiSeller,
          supplyState: 'Delhi',
          lines: [
            { lineId: 'a', productId: 'pa', hsnCode: '610910', gstRatePercent: 5, lineNetAmountPaise: grossInr * 100 },
          ],
        });
        expect(multi.taxableAmountInr + multi.cgstInr + multi.sgstInr).toBe(grossInr);
        expect(multi.roundingAdjustmentInr).toBe(0);
      }
    }

    const mixedWithOddPaise = gstService.calculateOrderGst({
      sellerConfig: delhiSeller,
      supplyState: 'Delhi',
      lines: [
        { lineId: 'l5', productId: 'p5', hsnCode: '610910', gstRatePercent: 5, lineNetAmountPaise: 179_910 },
        { lineId: 'l12', productId: 'p12', hsnCode: '620111', gstRatePercent: 12, lineNetAmountPaise: 224_910 },
        { lineId: 'l18', productId: 'p18', hsnCode: '420330', gstRatePercent: 18, lineNetAmountPaise: 314_980 },
      ],
    });
    expect(mixedWithOddPaise.cgstInr).toBe(mixedWithOddPaise.sgstInr);
    expect(mixedWithOddPaise.taxableAmountInr + mixedWithOddPaise.totalTaxInr).toBe(7198);
    expect(mixedWithOddPaise.roundingAdjustmentInr).toBe(0);
  }, 15_000);

  it('projects stored order and PDF invoice INR GST figures consistently without rounding drift', () => {
    const order: OrderRecord = {
      id: 'ord-gst-delhi',
      orderNumber: 'VDY-2026-DL001',
      gatewayOrderRef: 'vdy_cf_dl001',
      customerId: 'cust-1',
      orderStatus: 'confirmed',
      paymentStatus: 'paid',
      paymentMethod: 'cashfree_online',
      estimatedDeliveryText: '3 days',
      trackingNumber: null,
      courierName: null,
      deliveryOtpStatus: 'unavailable',
      deliveryOtpVerifiedAt: null,
      invoiceNumber: 'INV-2026-DL001',
      invoiceIssuedAt: '2026-12-19T08:00:00.000Z',
      invoiceAvailable: true,
      expiresAt: '2026-12-19T08:15:00.000Z',
      shippingAddress: {
        id: 'addr-1',
        fullName: 'Delhi Buyer',
        mobileNumber: '+919811111111',
        houseFlatNumber: '12 Connaught Place',
        streetArea: 'Central Delhi',
        landmark: null,
        city: 'New Delhi',
        state: 'Delhi',
        pinCode: '110001',
        country: 'India',
        addressType: 'Home',
        isDefault: true,
      },
      billing: {
        currency: 'INR',
        productSubtotalPaise: 199_900,
        productDiscountPaise: 0,
        couponCode: null,
        couponDiscountPaise: 0,
        deliveryFeePaise: 0,
        packagingFeePaise: 0,
        otherFeePaise: 0,
        taxableAmountPaise: 190_381,
        cgstPaise: 4_759,
        sgstPaise: 4_760,
        igstPaise: 0,
        roundingAdjustmentInr: 0,
        taxInclusive: true,
        taxMode: 'intra_state_cgst_sgst',
        sellerState: 'Delhi',
        sellerGstin: '07AABCU9603R1ZM',
        supplyState: 'Delhi',
        finalPayablePaise: 199_900,
        finalPayableInr: 1999,
      },
      items: [
        {
          id: 'oi-dl-1',
          orderId: 'ord-gst-delhi',
          productId: 'prod-local-test-tee',
          variantId: 'var-local-test-tee-m',
          slug: 'local-test-tee',
          title: 'Local Test T-Shirt',
          subtitle: 'Crew Neck',
          sku: 'LOCAL-TEST-TEE-OB-M',
          hsnCode: '610910',
          size: 'M',
          colorName: 'Obsidian',
          quantity: 1,
          unitMrpPaise: 199_900,
          unitSellingPaise: 199_900,
          unitDiscountPaise: 0,
          couponDiscountAllocatedPaise: 0,
          netLineAmountPaise: 199_900,
          gstRatePercent: 5,
          taxableAmountPaise: 190_381,
          cgstPaise: 4_759,
          sgstPaise: 4_760,
          igstPaise: 0,
          totalTaxPaise: 9_519,
          lineTotalWithTaxPaise: 199_900,
          publicId: 'tee-1',
        },
      ],
      timeline: [],
      reservationStatus: 'committed',
      createdAt: '2026-12-19T08:00:00.000Z',
      updatedAt: '2026-12-19T08:00:00.000Z',
    };

    const customerDto = toCustomerOrderDto(order);
    expect(customerDto.billing.taxableAmountInr).toBe(1903);
    expect(customerDto.billing.cgstInr).toBe(48);
    expect(customerDto.billing.sgstInr).toBe(48);
    expect(
      customerDto.billing.taxableAmountInr +
        customerDto.billing.cgstInr +
        customerDto.billing.sgstInr +
        customerDto.billing.igstInr
    ).toBe(1999);

    const invoiceDoc = buildOrderInvoiceDtoForDocument(order);
    expect(invoiceDoc.invoice.billing.taxableAmountInr).toBe(1903);
    expect(invoiceDoc.invoice.billing.cgstInr).toBe(48);
    expect(invoiceDoc.invoice.billing.sgstInr).toBe(48);
    expect(invoiceDoc.invoice.lines[0]?.taxableAmountInr).toBe(1903);
    expect(invoiceDoc.invoice.lines[0]?.cgstInr).toBe(48);
    expect(invoiceDoc.invoice.lines[0]?.sgstInr).toBe(48);
  });
});
