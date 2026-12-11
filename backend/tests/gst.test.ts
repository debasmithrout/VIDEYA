import { describe, expect, it } from 'vitest';
import { GstCalculationService } from '../src/modules/gst/service.js';
import type { SellerTaxConfig } from '../src/modules/gst/types.js';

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
});
