import { describe, expect, it } from 'vitest';
import { GstCalculationService, paiseToRoundedInr } from '../src/modules/gst/service.js';
import {
  buildOrderInvoiceDtoForDocument,
  generateGstInvoicePdfBuffer,
} from '../src/modules/orders/invoicePdf.js';
import type { OrderInvoiceSummaryDto, OrderRecord } from '../src/modules/orders/types.js';

function makeSampleInvoice(overrides: Partial<OrderInvoiceSummaryDto> = {}): OrderInvoiceSummaryDto {
  return {
    invoiceNumber: 'INV-2026-AB12CD34',
    orderId: 'ord-pdf-1',
    orderNumber: 'VDY-2026-PDF001',
    issuedAt: '2026-12-16T10:30:00.000Z',
    sellerState: 'Maharashtra',
    sellerGstin: '27AABCU9603R1ZM',
    supplyState: 'Maharashtra',
    taxMode: 'intra_state_cgst_sgst',
    customerId: 'cust-pdf-1',
    shippingAddress: {
      id: 'addr-1',
      fullName: 'Aarav (Test) Sharma',
      mobileNumber: '+919820001122',
      houseFlatNumber: 'Suite 402\\B',
      streetArea: 'Worli Sea Face',
      landmark: 'Near Atelier',
      city: 'Mumbai',
      state: 'Maharashtra',
      pinCode: '400018',
      country: 'India',
      addressType: 'Home',
      isDefault: true,
    },
    billing: {
      productSubtotalInr: 14000,
      productDiscountInr: 1000,
      couponCode: 'WINTER10',
      couponDiscountInr: 500,
      deliveryFeeInr: 0,
      packagingFeeInr: 0,
      otherFeeInr: 0,
      taxableAmountInr: 11161,
      cgstInr: 670,
      sgstInr: 669,
      igstInr: 0,
      taxInclusive: true,
      finalPayableInr: 12500,
      invoiceNumber: 'INV-2026-AB12CD34',
      invoiceAvailable: true,
    },
    lines: [
      {
        title: 'Obsidian Wool Trench (Double-Breasted)',
        sku: 'VDY-TRN-BLK-M',
        hsnCode: '6201',
        size: 'M',
        quantity: 1,
        unitSellingInr: 12500,
        gstRatePercent: 12,
        taxableAmountInr: 11161,
        cgstInr: 670,
        sgstInr: 669,
        igstInr: 0,
        lineTotalInr: 12500,
      },
    ],
    ...overrides,
  };
}

describe('Zero-Dependency PDF GST Invoice Generator', () => {
  it('generates a valid PDF 1.4 buffer with xref byte offsets, Seller GSTIN, HSN, and intra-state CGST+SGST', () => {
    const invoice = makeSampleInvoice();
    const pdf = generateGstInvoicePdfBuffer(invoice, {
      supportEmail: 'videyastore@gmail.com',
      paymentMethodLabel: 'Online Payment (Cashfree)',
      paymentStatusLabel: 'PAID',
    });

    const ascii = pdf.toString('latin1');
    expect(ascii.startsWith('%PDF-1.4\n')).toBe(true);
    expect(ascii.trimEnd().endsWith('%%EOF')).toBe(true);
    expect(ascii).toContain('xref\n');
    expect(ascii).toContain('startxref\n');
    expect(ascii).toContain('/Type /Catalog');
    expect(ascii).toContain('/BaseFont /Helvetica');
    expect(ascii).toContain('INV-2026-AB12CD34');
    expect(ascii).toContain('VDY-2026-PDF001');
    expect(ascii).toContain('27AABCU9603R1ZM');
    expect(ascii).toContain('6201');
    expect(ascii).toContain('CGST Total');
    expect(ascii).toContain('SGST Total');
    expect(ascii).toContain('videyastore@gmail.com');
    // Verify PDF parenthesis & backslash escaping for customer address/title
    expect(ascii).toContain('Aarav \\(Test\\) Sharma');
    expect(ascii).toContain('Suite 402\\\\B');

    // Verify startxref points directly to the xref table byte offset
    const match = /startxref\n(\d+)\n%%EOF/.exec(ascii);
    expect(match).not.toBeNull();
    const startXref = Number(match![1]);
    expect(ascii.slice(startXref, startXref + 4)).toBe('xref');
  });

  it('supports inter-state IGST tax invoices and multi-page pagination for large orders', () => {
    const manyLines = Array.from({ length: 18 }, (_, idx) => ({
      title: `Architectural Merino Knitwear Edition ${idx + 1}`,
      sku: `VDY-KNT-${idx + 1}`,
      hsnCode: '6110',
      size: 'L' as const,
      quantity: 1,
      unitSellingInr: 4500,
      gstRatePercent: 12,
      taxableAmountInr: 4018,
      cgstInr: 0,
      sgstInr: 0,
      igstInr: 482,
      lineTotalInr: 4500,
    }));

    const igstInvoice = makeSampleInvoice({
      supplyState: 'Delhi',
      taxMode: 'inter_state_igst',
      billing: {
        ...makeSampleInvoice().billing,
        cgstInr: 0,
        sgstInr: 0,
        igstInr: 8676,
        taxableAmountInr: 72324,
        finalPayableInr: 81000,
      },
      lines: manyLines,
    });

    const pdf = generateGstInvoicePdfBuffer(igstInvoice);
    const ascii = pdf.toString('latin1');
    expect(ascii).toContain('Inter-State Supply \\(IGST\\)');
    expect(ascii).toContain('IGST Total');
    expect(ascii).toContain('/Count 2');
  });

  it('builds provisional COD invoice metadata cleanly without mutating finalized invoice rules', () => {
    const codOrder: OrderRecord = {
      id: 'ord-cod-pdf',
      orderNumber: 'VDY-2026-CODPDF',
      gatewayOrderRef: 'vdy_cf_codpdf',
      customerId: 'cust-1',
      orderStatus: 'payment_pending',
      paymentStatus: 'pending',
      paymentMethod: 'cod',
      estimatedDeliveryText: '3-5 business days',
      trackingNumber: null,
      courierName: null,
      deliveryOtpStatus: 'verification_pending',
      deliveryOtpVerifiedAt: null,
      invoiceNumber: null,
      invoiceIssuedAt: null,
      invoiceAvailable: false,
      expiresAt: '2026-12-16T12:00:00.000Z',
      shippingAddress: makeSampleInvoice().shippingAddress,
      billing: {
        currency: 'INR',
        productSubtotalPaise: 500_000,
        productDiscountPaise: 0,
        couponCode: null,
        couponDiscountPaise: 0,
        deliveryFeePaise: 0,
        packagingFeePaise: 0,
        otherFeePaise: 0,
        taxableAmountPaise: 446_429,
        cgstPaise: 26_786,
        sgstPaise: 26_785,
        igstPaise: 0,
        roundingAdjustmentInr: 0,
        taxInclusive: true,
        taxMode: 'intra_state_cgst_sgst',
        sellerState: 'Maharashtra',
        sellerGstin: '27AABCU9603R1ZM',
        supplyState: 'Maharashtra',
        finalPayablePaise: 500_000,
        finalPayableInr: 5000,
      },
      items: [
        {
          id: 'oi-1',
          orderId: 'ord-cod-pdf',
          productId: 'prod-1',
          variantId: 'var-1',
          slug: 'wool-coat',
          title: 'Cashmere Blend Coat',
          subtitle: 'Outerwear',
          sku: 'VDY-COAT-M',
          hsnCode: '6201',
          size: 'M',
          colorName: 'Obsidian',
          quantity: 1,
          unitMrpPaise: 500_000,
          unitSellingPaise: 500_000,
          unitDiscountPaise: 0,
          couponDiscountAllocatedPaise: 0,
          netLineAmountPaise: 500_000,
          gstRatePercent: 12,
          taxableAmountPaise: 446_429,
          cgstPaise: 26_786,
          sgstPaise: 26_785,
          igstPaise: 0,
          totalTaxPaise: 53_571,
          lineTotalWithTaxPaise: 500_000,
          publicId: 'coat-1',
        },
      ],
      timeline: [],
      reservationStatus: 'committed',
      createdAt: '2026-12-16T10:00:00.000Z',
      updatedAt: '2026-12-16T10:00:00.000Z',
    };

    const doc = buildOrderInvoiceDtoForDocument(codOrder);
    expect(doc.provisional).toBe(true);
    expect(doc.invoice.invoiceNumber).toBe('PROV-VDY-2026-CODPDF');

    const buf = generateGstInvoicePdfBuffer(doc.invoice, { provisional: doc.provisional });
    expect(buf.toString('latin1')).toContain('PROVISIONAL ORDER TAX SUMMARY');
  });

  it('prevents SGST/Total GST overlap with Grand Total box, uses Excluding GST label, removes GST COMPLIANT claim, and supports TEST INVOICE banner', () => {
    const invoice = makeSampleInvoice();
    const pdf = generateGstInvoicePdfBuffer(invoice, {
      isTestInvoice: true,
      paymentMethodLabel: 'Online Payment (Synthetic Test)',
      paymentStatusLabel: 'PAID',
      sellerAddressLines: ['Plot 12, Atelier Lane', 'Worli, Mumbai 400018'],
    });
    const ascii = pdf.toString('latin1');

    expect(ascii).toContain('TEST INVOICE - NOT FOR TAX PURPOSES');
    expect(ascii).not.toContain('GST COMPLIANT');
    expect(ascii).toContain('Taxable Value \\(Excluding GST\\)');
    expect(ascii).not.toContain('Taxable Value \\(Tax Inclusive\\)');
    expect(ascii).toContain('Maharashtra \\(State Code: 27\\)');
    expect(ascii).toContain('Plot 12, Atelier Lane');
    expect(ascii).toContain('Total GST');
    expect(ascii).toContain('GRAND TOTAL \\(GST Inclusive\\)');
    expect(ascii).toContain('CGST Total \\(6%\\)');
    expect(ascii).toContain('SGST Total \\(6%\\)');
    expect(ascii).toContain('Page 1 of 1');

    // Programmatically verify SGST Total baseline and Total GST baseline sit strictly ABOVE Grand Total box top edge
    const sgstMatch = /1 0 0 1 [\d.]+ ([\d.]+) Tm \(SGST Total/.exec(ascii);
    const totalGstMatch = /1 0 0 1 [\d.]+ ([\d.]+) Tm \(Total GST\)/.exec(ascii);
    const grandTotalRectMatch = /q 0\.93 g 282\.00 ([\d.]+) [\d.]+ 24\.00 re f Q/.exec(ascii);
    expect(sgstMatch).not.toBeNull();
    expect(totalGstMatch).not.toBeNull();
    expect(grandTotalRectMatch).not.toBeNull();

    const sgstY = Number(sgstMatch![1]);
    const totalGstY = Number(totalGstMatch![1]);
    const grandTotalBoxTopY = Number(grandTotalRectMatch![1]) + 24;
    expect(sgstY).toBeGreaterThan(totalGstY + 12);
    expect(totalGstY).toBeGreaterThan(grandTotalBoxTopY + 4);
  });

  it('reconciles synthetic multi-rate, shipping, discount, long-description and multi-page invoices cleanly', () => {
    const longLines = Array.from({ length: 16 }, (_, idx) => ({
      title: `Limited Edition Architectural Cashmere Double-Breasted Overcoat Series ${idx + 1}`,
      sku: `VDY-COAT-LONG-${idx + 1}`,
      hsnCode: idx % 2 === 0 ? '6201' : '6110',
      size: 'XL' as const,
      quantity: 1,
      unitSellingInr: 1000,
      gstRatePercent: idx % 2 === 0 ? 12 : 5,
      taxableAmountInr: idx % 2 === 0 ? 893 : 952,
      cgstInr: 0,
      sgstInr: 0,
      igstInr: idx % 2 === 0 ? 107 : 48,
      lineTotalInr: 1000,
    }));

    const multiInvoice = makeSampleInvoice({
      supplyState: 'Delhi',
      taxMode: 'inter_state_igst',
      billing: {
        productSubtotalInr: 17000,
        productDiscountInr: 500,
        couponCode: 'ATELIER500',
        couponDiscountInr: 500,
        deliveryFeeInr: 150,
        packagingFeeInr: 50,
        otherFeeInr: 0,
        taxableAmountInr: 14760,
        cgstInr: 0,
        sgstInr: 0,
        igstInr: 1240,
        taxInclusive: true,
        finalPayableInr: 16200,
        invoiceNumber: 'INV-TEST-MULTI-001',
        invoiceAvailable: true,
      },
      lines: longLines,
    });

    const pdf = generateGstInvoicePdfBuffer(multiInvoice, { isTestInvoice: true });
    const ascii = pdf.toString('latin1');
    expect(ascii).toContain('Delhi \\(State Code: 07\\)');
    expect(ascii).toContain('INR 200.00'); // shipping + packaging = 150 + 50
    expect(ascii).toContain('ATELIER500');
    expect(ascii).toContain('Page 1 of 2');
    expect(ascii).toContain('Page 2 of 2');
    // Multi-rate orders should NOT append a single misleading percentage next to IGST Total
    expect(ascii).toContain('(IGST Total) Tj');
  });

  it('reconciles inter-state shipping + packaging fees consistently from GstCalculationService (12500 + 200 = 12700)', () => {
    const gst = new GstCalculationService();
    const deliveryFeePaise = 15_000;
    const packagingFeePaise = 5_000;
    const shippingFeesPaise = deliveryFeePaise + packagingFeePaise;

    const gstSummary = gst.calculateOrderGst({
      sellerConfig: {
        sellerState: 'Maharashtra',
        sellerGstin: '27AABCU9603R1ZM',
        taxInclusive: true,
      },
      supplyState: 'Delhi',
      lines: [
        {
          productId: 'prod-ship-1',
          hsnCode: '6201',
          gstRatePercent: 12,
          lineNetAmountPaise: 1_250_000,
        },
      ],
    });

    const finalPayablePaise = gstSummary.totalWithTaxPaise + shippingFeesPaise;
    expect(finalPayablePaise).toBe(1_270_000);

    const line = gstSummary.lines[0]!;
    const invoice = makeSampleInvoice({
      invoiceNumber: 'INV-TEST-SHIP-RECON',
      orderNumber: 'VDY-TEST-SHIP-RECON',
      supplyState: 'Delhi',
      taxMode: 'inter_state_igst',
      billing: {
        productSubtotalInr: 14000,
        productDiscountInr: 1000,
        couponCode: 'TEST10',
        couponDiscountInr: 500,
        deliveryFeeInr: paiseToRoundedInr(deliveryFeePaise),
        packagingFeeInr: paiseToRoundedInr(packagingFeePaise),
        otherFeeInr: 0,
        taxableAmountInr: paiseToRoundedInr(gstSummary.taxableAmountPaise),
        cgstInr: 0,
        sgstInr: 0,
        igstInr: paiseToRoundedInr(gstSummary.igstPaise),
        taxInclusive: true,
        finalPayableInr: paiseToRoundedInr(finalPayablePaise),
        invoiceNumber: 'INV-TEST-SHIP-RECON',
        invoiceAvailable: true,
      },
      lines: [
        {
          title: 'Obsidian Wool Trench (Synthetic Test)',
          sku: 'VDY-TEST-TRN-M',
          hsnCode: '6201',
          size: 'M',
          quantity: 1,
          unitSellingInr: 12500,
          gstRatePercent: 12,
          taxableAmountInr: paiseToRoundedInr(line.taxableAmountPaise),
          cgstInr: 0,
          sgstInr: 0,
          igstInr: paiseToRoundedInr(line.igstPaise),
          lineTotalInr: paiseToRoundedInr(line.lineWithTaxPaise),
        },
      ],
    });

    const pdf = generateGstInvoicePdfBuffer(invoice, { isTestInvoice: true });
    const ascii = pdf.toString('latin1');
    expect(ascii).toContain('Shipping & Handling Fees');
    expect(ascii).toContain('INR 200.00');
    expect(ascii).toContain('INR 12,700.00');
    expect(ascii).toContain('IGST Total \\(12%\\)');
  });
});
