import { paiseToRoundedInr, projectPaiseGstToInr } from '../gst/service.js';
import type { OrderInvoiceSummaryDto, OrderRecord } from './types.js';

export interface GstInvoicePdfOptions {
  supportEmail?: string;
  paymentMethodLabel?: string;
  paymentStatusLabel?: string;
  provisional?: boolean;
}

const PAGE_WIDTH = 595.28;
const PAGE_HEIGHT = 841.89;
const MARGIN_X = 40;
const BOTTOM_MARGIN = 52;

function toSafeAscii(input: string): string {
  return input
    .replaceAll('\u20B9', 'INR ')
    .replaceAll('\u2013', '-')
    .replaceAll('\u2014', '-')
    .replaceAll('\u2018', "'")
    .replaceAll('\u2019', "'")
    .replaceAll('\u201C', '"')
    .replaceAll('\u201D', '"')
    .replace(/[^\x20-\x7E]/g, ' ');
}

function escapePdfString(input: string): string {
  return toSafeAscii(input)
    .replaceAll('\\', '\\\\')
    .replaceAll('(', '\\(')
    .replaceAll(')', '\\)');
}

function formatInr(amountInr: number): string {
  const safe = Number.isFinite(amountInr) ? amountInr : 0;
  return `INR ${safe.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function wrapText(text: string, maxChars: number): string[] {
  const cleaned = toSafeAscii(text).trim().replace(/\s+/g, ' ');
  if (!cleaned) return [''];
  const words = cleaned.split(' ');
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    if (word.length > maxChars) {
      if (current) {
        lines.push(current);
        current = '';
      }
      for (let i = 0; i < word.length; i += maxChars) {
        lines.push(word.slice(i, i + maxChars));
      }
      continue;
    }

    const next = current ? `${current} ${word}` : word;
    if (next.length > maxChars) {
      lines.push(current);
      current = word;
    } else {
      current = next;
    }
  }
  if (current) lines.push(current);
  return lines;
}

class PdfPageCanvas {
  private readonly pages: string[][] = [[]];
  private cursorY = PAGE_HEIGHT - 48;

  private currentOps(): string[] {
    return this.pages[this.pages.length - 1]!;
  }

  public getY(): number {
    return this.cursorY;
  }

  public setY(nextY: number): void {
    this.cursorY = nextY;
  }

  public ensureSpace(neededHeight: number): boolean {
    if (this.cursorY - neededHeight >= BOTTOM_MARGIN) {
      return false;
    }
    this.pages.push([]);
    this.cursorY = PAGE_HEIGHT - 48;
    return true;
  }

  public drawText(
    x: number,
    y: number,
    text: string,
    options: { bold?: boolean; size?: number; gray?: number } = {}
  ): void {
    const fontRef = options.bold ? '/F2' : '/F1';
    const fontSize = options.size ?? 9.5;
    const gray = options.gray ?? 0.08;
    const escaped = escapePdfString(text);
    this.currentOps().push(
      `BT ${fontRef} ${fontSize.toFixed(2)} Tf ${gray.toFixed(2)} g 1 0 0 1 ${x.toFixed(2)} ${y.toFixed(2)} Tm (${escaped}) Tj ET`
    );
  }

  public drawLine(x1: number, y1: number, x2: number, y2: number, width = 0.6, gray = 0.78): void {
    this.currentOps().push(
      `q ${width.toFixed(2)} w ${gray.toFixed(2)} G ${x1.toFixed(2)} ${y1.toFixed(2)} m ${x2.toFixed(2)} ${y2.toFixed(2)} l S Q`
    );
  }

  public drawRectFill(x: number, y: number, w: number, h: number, gray = 0.95): void {
    this.currentOps().push(
      `q ${gray.toFixed(2)} g ${x.toFixed(2)} ${y.toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re f Q`
    );
  }

  public drawLineAndAdvance(
    x: number,
    text: string,
    options: { bold?: boolean; size?: number; lineHeight?: number; gray?: number } = {}
  ): void {
    const lineHeight = options.lineHeight ?? 13;
    this.ensureSpace(lineHeight + 4);
    this.drawText(x, this.cursorY, text, options);
    this.cursorY -= lineHeight;
  }

  public getPageStreams(): string[] {
    return this.pages.map((ops) => ops.join('\n'));
  }
}

/**
 * Builds an OrderInvoiceSummaryDto from an OrderRecord for both finalized prepaid invoices
 * and provisional COD tax summaries prior to cash collection.
 */
export function buildOrderInvoiceDtoForDocument(
  record: OrderRecord
): { invoice: OrderInvoiceSummaryDto; provisional: boolean } {
  const provisional = !record.invoiceAvailable || !record.invoiceNumber;
  const invoiceNumber = record.invoiceNumber ?? `PROV-${record.orderNumber}`;
  const issuedAt = record.invoiceIssuedAt ?? record.createdAt;

  const totalBillingTaxPaise =
    record.billing.cgstPaise + record.billing.sgstPaise + record.billing.igstPaise;
  const projectedBillingGst = projectPaiseGstToInr({
    taxMode: record.billing.taxMode,
    taxInclusive: record.billing.taxInclusive,
    taxableAmountPaise: record.billing.taxableAmountPaise,
    cgstPaise: record.billing.cgstPaise,
    sgstPaise: record.billing.sgstPaise,
    igstPaise: record.billing.igstPaise,
    totalTaxPaise: totalBillingTaxPaise,
    totalWithTaxPaise: record.billing.taxableAmountPaise + totalBillingTaxPaise,
  });

  return {
    provisional,
    invoice: {
      invoiceNumber,
      orderId: record.id,
      orderNumber: record.orderNumber,
      issuedAt,
      sellerState: record.billing.sellerState,
      sellerGstin: record.billing.sellerGstin,
      supplyState: record.billing.supplyState,
      taxMode: record.billing.taxMode,
      customerId: record.customerId,
      shippingAddress: record.shippingAddress,
      billing: {
        productSubtotalInr: paiseToRoundedInr(record.billing.productSubtotalPaise),
        productDiscountInr: paiseToRoundedInr(record.billing.productDiscountPaise),
        couponCode: record.billing.couponCode,
        couponDiscountInr: paiseToRoundedInr(record.billing.couponDiscountPaise),
        deliveryFeeInr: paiseToRoundedInr(record.billing.deliveryFeePaise),
        packagingFeeInr: paiseToRoundedInr(record.billing.packagingFeePaise),
        otherFeeInr: paiseToRoundedInr(record.billing.otherFeePaise),
        taxableAmountInr: projectedBillingGst.taxableAmountInr,
        cgstInr: projectedBillingGst.cgstInr,
        sgstInr: projectedBillingGst.sgstInr,
        igstInr: projectedBillingGst.igstInr,
        taxInclusive: record.billing.taxInclusive,
        finalPayableInr: record.billing.finalPayableInr,
        invoiceNumber,
        invoiceAvailable: record.invoiceAvailable,
      },
      lines: record.items.map((item) => {
        const projectedItemGst = projectPaiseGstToInr({
          taxMode: record.billing.taxMode,
          taxInclusive: record.billing.taxInclusive,
          taxableAmountPaise: item.taxableAmountPaise,
          cgstPaise: item.cgstPaise,
          sgstPaise: item.sgstPaise,
          igstPaise: item.igstPaise,
          totalTaxPaise: item.totalTaxPaise,
          totalWithTaxPaise: item.lineTotalWithTaxPaise,
        });
        return {
          title: item.title,
          sku: item.sku,
          hsnCode: item.hsnCode,
          size: item.size,
          quantity: item.quantity,
          unitSellingInr: paiseToRoundedInr(item.unitSellingPaise),
          gstRatePercent: item.gstRatePercent,
          taxableAmountInr: projectedItemGst.taxableAmountInr,
          cgstInr: projectedItemGst.cgstInr,
          sgstInr: projectedItemGst.sgstInr,
          igstInr: projectedItemGst.igstInr,
          lineTotalInr: projectedItemGst.totalWithTaxInr,
        };
      }),
    },
  };
}

function drawTableHeader(canvas: PdfPageCanvas, isInterState: boolean): void {
  canvas.ensureSpace(26);
  const y = canvas.getY();
  canvas.drawRectFill(MARGIN_X, y - 15, PAGE_WIDTH - MARGIN_X * 2, 18, 0.93);
  canvas.drawText(MARGIN_X + 4, y - 9, 'ITEM / VARIANT', { bold: true, size: 7.5 });
  canvas.drawText(218, y - 9, 'HSN', { bold: true, size: 7.5 });
  canvas.drawText(264, y - 9, 'QTY', { bold: true, size: 7.5 });
  canvas.drawText(294, y - 9, 'RATE', { bold: true, size: 7.5 });
  canvas.drawText(355, y - 9, 'TAXABLE', { bold: true, size: 7.5 });
  canvas.drawText(418, y - 9, 'GST%', { bold: true, size: 7.5 });
  canvas.drawText(450, y - 9, isInterState ? 'IGST' : 'CGST+SGST', { bold: true, size: 7.5 });
  canvas.drawText(512, y - 9, 'TOTAL', { bold: true, size: 7.5 });
  canvas.drawLine(MARGIN_X, y - 16, PAGE_WIDTH - MARGIN_X, y - 16, 0.8, 0.45);
  canvas.setY(y - 28);
}

/**
 * Generates a valid, zero-dependency PDF 1.4 GST Tax Invoice document Buffer
 * from an immutable `OrderInvoiceSummaryDto`.
 */
export function generateGstInvoicePdfBuffer(
  invoice: OrderInvoiceSummaryDto,
  options: GstInvoicePdfOptions = {}
): Buffer {
  const supportEmail = options.supportEmail ?? 'videyastore@gmail.com';
  const isInterState = invoice.taxMode === 'inter_state_igst';
  const canvas = new PdfPageCanvas();

  // Header band
  const topY = canvas.getY();
  canvas.drawRectFill(MARGIN_X, topY - 40, PAGE_WIDTH - MARGIN_X * 2, 46, 0.06);
  canvas.drawText(MARGIN_X + 12, topY - 16, 'VIDEYA', { bold: true, size: 16, gray: 0.98 });
  canvas.drawText(
    MARGIN_X + 12,
    topY - 30,
    options.provisional ? 'PROVISIONAL ORDER TAX SUMMARY' : 'TAX INVOICE (GST COMPLIANT)',
    { bold: true, size: 8.5, gray: 0.85 }
  );
  canvas.drawText(360, topY - 16, `Invoice: ${invoice.invoiceNumber}`, {
    bold: true,
    size: 9,
    gray: 0.98,
  });
  canvas.drawText(360, topY - 30, `Order: ${invoice.orderNumber}`, {
    bold: false,
    size: 8.5,
    gray: 0.85,
  });

  canvas.setY(topY - 58);

  // Seller & Invoice Meta Columns
  const metaTopY = canvas.getY();
  canvas.drawText(MARGIN_X, metaTopY, 'SELLER & TAX REGISTRATION', { bold: true, size: 8, gray: 0.35 });
  canvas.drawText(MARGIN_X, metaTopY - 13, 'VIDEYA Atelier (Apparel & Outerwear)', {
    bold: true,
    size: 9.5,
  });
  canvas.drawText(MARGIN_X, metaTopY - 25, `GSTIN: ${invoice.sellerGstin}`, { size: 8.5 });
  canvas.drawText(MARGIN_X, metaTopY - 37, `Registered State: ${invoice.sellerState}`, { size: 8.5 });
  canvas.drawText(
    MARGIN_X,
    metaTopY - 49,
    `Tax Regime: ${isInterState ? 'Inter-State Supply (IGST)' : 'Intra-State Supply (CGST + SGST)'}`,
    { size: 8.5 }
  );

  const rightX = 325;
  canvas.drawText(rightX, metaTopY, 'INVOICE & PAYMENT DETAILS', { bold: true, size: 8, gray: 0.35 });
  canvas.drawText(rightX, metaTopY - 13, `Issued: ${invoice.issuedAt}`, { size: 8.5 });
  canvas.drawText(rightX, metaTopY - 25, `Place of Supply: ${invoice.supplyState}`, { size: 8.5 });
  if (options.paymentMethodLabel) {
    canvas.drawText(rightX, metaTopY - 37, `Payment Method: ${options.paymentMethodLabel}`, { size: 8.5 });
  }
  if (options.paymentStatusLabel) {
    canvas.drawText(rightX, metaTopY - 49, `Payment Status: ${options.paymentStatusLabel}`, { size: 8.5 });
  }

  canvas.drawLine(MARGIN_X, metaTopY - 62, PAGE_WIDTH - MARGIN_X, metaTopY - 62, 0.6, 0.78);
  canvas.setY(metaTopY - 76);

  // Customer Billing & Shipping Snapshot
  const addr = invoice.shippingAddress;
  canvas.drawLineAndAdvance(MARGIN_X, 'BILLED TO / DELIVERED TO', { bold: true, size: 8, gray: 0.35, lineHeight: 12 });
  canvas.drawLineAndAdvance(MARGIN_X, addr.fullName, { bold: true, size: 9.5, lineHeight: 12 });
  const addressLines = wrapText(
    `${addr.houseFlatNumber}, ${addr.streetArea}${addr.landmark ? `, ${addr.landmark}` : ''}`,
    84
  );
  for (const line of addressLines) {
    canvas.drawLineAndAdvance(MARGIN_X, line, { size: 8.5, lineHeight: 11.5 });
  }
  canvas.drawLineAndAdvance(
    MARGIN_X,
    `${addr.city}, ${addr.state} - ${addr.pinCode}, ${addr.country}`,
    { size: 8.5, lineHeight: 12 }
  );
  canvas.drawLineAndAdvance(MARGIN_X, `Contact Mobile: ${addr.mobileNumber}`, { size: 8.5, lineHeight: 15 });

  canvas.drawLine(MARGIN_X, canvas.getY() + 4, PAGE_WIDTH - MARGIN_X, canvas.getY() + 4, 0.6, 0.78);
  canvas.setY(canvas.getY() - 8);

  // Line items table
  drawTableHeader(canvas, isInterState);

  for (const item of invoice.lines) {
    const titleLines = wrapText(`${item.title} (${item.size})`, 32);
    const needed = Math.max(24, titleLines.length * 10.5 + 12);
    if (canvas.ensureSpace(needed)) {
      drawTableHeader(canvas, isInterState);
    }

    const rowTopY = canvas.getY();
    for (let i = 0; i < titleLines.length; i += 1) {
      canvas.drawText(MARGIN_X + 4, rowTopY - i * 10.5, titleLines[i]!, {
        bold: i === 0,
        size: 8.5,
      });
    }
    const skuY = rowTopY - titleLines.length * 10.5;
    canvas.drawText(MARGIN_X + 4, skuY, `SKU: ${item.sku}`, { size: 7.5, gray: 0.4 });

    const taxDisplay = isInterState
      ? formatInr(item.igstInr).replace('INR ', '')
      : formatInr(item.cgstInr + item.sgstInr).replace('INR ', '');

    canvas.drawText(218, rowTopY, item.hsnCode, { size: 8 });
    canvas.drawText(268, rowTopY, String(item.quantity), { size: 8.5 });
    canvas.drawText(294, rowTopY, formatInr(item.unitSellingInr).replace('INR ', ''), { size: 8 });
    canvas.drawText(355, rowTopY, formatInr(item.taxableAmountInr).replace('INR ', ''), { size: 8 });
    canvas.drawText(418, rowTopY, `${item.gstRatePercent}%`, { size: 8 });
    canvas.drawText(450, rowTopY, taxDisplay, { size: 8 });
    canvas.drawText(512, rowTopY, formatInr(item.lineTotalInr).replace('INR ', ''), {
      bold: true,
      size: 8.5,
    });

    const bottomY = skuY - 6;
    canvas.drawLine(MARGIN_X, bottomY, PAGE_WIDTH - MARGIN_X, bottomY, 0.4, 0.86);
    canvas.setY(bottomY - 12);
  }

  // Totals block
  canvas.ensureSpace(150);
  canvas.setY(canvas.getY() - 6);

  const summaryPairs: Array<[string, string, boolean?]> = [
    ['Product Subtotal (MRP)', formatInr(invoice.billing.productSubtotalInr)],
  ];
  if (invoice.billing.productDiscountInr > 0) {
    summaryPairs.push(['Catalog Discount', `-${formatInr(invoice.billing.productDiscountInr)}`]);
  }
  if (invoice.billing.couponDiscountInr > 0) {
    const label = invoice.billing.couponCode
      ? `Coupon Discount (${invoice.billing.couponCode})`
      : 'Coupon Discount';
    summaryPairs.push([label, `-${formatInr(invoice.billing.couponDiscountInr)}`]);
  }
  const shippingAndFeesInr =
    invoice.billing.deliveryFeeInr +
    invoice.billing.packagingFeeInr +
    invoice.billing.otherFeeInr;
  summaryPairs.push(['Shipping & Handling Fees', formatInr(shippingAndFeesInr)]);
  summaryPairs.push([
    `Taxable Value (${invoice.billing.taxInclusive ? 'Tax Inclusive' : 'Tax Exclusive'})`,
    formatInr(invoice.billing.taxableAmountInr),
  ]);
  if (isInterState) {
    summaryPairs.push(['IGST Total', formatInr(invoice.billing.igstInr)]);
  } else {
    summaryPairs.push(['CGST Total', formatInr(invoice.billing.cgstInr)]);
    summaryPairs.push(['SGST Total', formatInr(invoice.billing.sgstInr)]);
  }
  summaryPairs.push(['GRAND TOTAL (INR)', formatInr(invoice.billing.finalPayableInr), true]);

  for (const [label, value, isTotal] of summaryPairs) {
    const y = canvas.getY();
    if (isTotal) {
      canvas.drawRectFill(320, y - 6, PAGE_WIDTH - MARGIN_X - 320, 20, 0.93);
      canvas.drawLine(320, y + 14, PAGE_WIDTH - MARGIN_X, y + 14, 0.8, 0.25);
    }
    canvas.drawText(328, y, label, { bold: Boolean(isTotal), size: isTotal ? 9.5 : 8.5 });
    canvas.drawText(470, y, value, { bold: Boolean(isTotal), size: isTotal ? 9.5 : 8.5 });
    canvas.setY(y - (isTotal ? 24 : 13));
  }

  // Footer
  canvas.ensureSpace(40);
  const footY = Math.max(BOTTOM_MARGIN - 6, canvas.getY() - 8);
  canvas.drawLine(MARGIN_X, footY + 14, PAGE_WIDTH - MARGIN_X, footY + 14, 0.5, 0.8);
  canvas.drawText(
    MARGIN_X,
    footY,
    `System-generated VIDEYA GST invoice document. Support & queries: ${supportEmail}`,
    { size: 8, gray: 0.4 }
  );

  // Serialize PDF 1.4 objects cleanly
  const pageStreams = canvas.getPageStreams();
  const objects: string[] = [];
  const catalogObjId = 1;
  const pagesObjId = 2;
  const fontRegularId = 3;
  const fontBoldId = 4;

  const pageObjIds: number[] = [];
  const contentObjIds: number[] = [];
  let nextObjId = 5;

  for (let i = 0; i < pageStreams.length; i += 1) {
    pageObjIds.push(nextObjId++);
    contentObjIds.push(nextObjId++);
  }

  objects[catalogObjId] = `1 0 obj\n<< /Type /Catalog /Pages ${pagesObjId} 0 R >>\nendobj\n`;
  objects[pagesObjId] = `2 0 obj\n<< /Type /Pages /Kids [${pageObjIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageObjIds.length} >>\nendobj\n`;
  objects[fontRegularId] = `3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n`;
  objects[fontBoldId] = `4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>\nendobj\n`;

  for (let i = 0; i < pageStreams.length; i += 1) {
    const pageId = pageObjIds[i]!;
    const contentId = contentObjIds[i]!;
    const streamData = pageStreams[i]!;
    const streamLen = Buffer.byteLength(streamData, 'latin1');

    objects[pageId] = `${pageId} 0 obj\n<< /Type /Page /Parent ${pagesObjId} 0 R /MediaBox [0 0 ${PAGE_WIDTH.toFixed(2)} ${PAGE_HEIGHT.toFixed(2)}] /Resources << /Font << /F1 ${fontRegularId} 0 R /F2 ${fontBoldId} 0 R >> >> /Contents ${contentId} 0 R >>\nendobj\n`;
    objects[contentId] = `${contentId} 0 obj\n<< /Length ${streamLen} >>\nstream\n${streamData}\nendstream\nendobj\n`;
  }

  const header = '%PDF-1.4\n';
  const chunks: string[] = [header];
  const offsets: number[] = [0];
  let byteOffset = Buffer.byteLength(header, 'latin1');

  for (let id = 1; id < objects.length; id += 1) {
    offsets[id] = byteOffset;
    const objStr = objects[id]!;
    chunks.push(objStr);
    byteOffset += Buffer.byteLength(objStr, 'latin1');
  }

  const xrefOffset = byteOffset;
  let xref = `xref\n0 ${objects.length}\n0000000000 65535 f \n`;
  for (let id = 1; id < objects.length; id += 1) {
    xref += `${String(offsets[id]!).padStart(10, '0')} 00000 n \n`;
  }
  const trailer = `trailer\n<< /Size ${objects.length} /Root ${catalogObjId} 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  chunks.push(xref, trailer);

  return Buffer.from(chunks.join(''), 'latin1');
}
