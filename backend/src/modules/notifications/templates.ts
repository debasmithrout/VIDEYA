import type { CustomerOrderDto } from '../orders/types.js';
import type { ReturnRequestRecord } from '../returns/types.js';

export interface RenderedEmailContent {
  subject: string;
  html: string;
  text: string;
}

export interface EmailLayoutOptions {
  subject: string;
  eyebrow: string;
  heading: string;
  intro: string;
  sectionsHtml?: string;
  sectionsText?: string[];
  cta?: { label: string; url: string };
  supportEmail: string;
  footerNote?: string;
}

export function escapeHtml(raw: string): string {
  return raw
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function sanitizeActionUrl(rawUrl: string | undefined): string | undefined {
  if (!rawUrl) return undefined;
  const trimmed = rawUrl.trim();
  if (!trimmed) return undefined;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return undefined;
  } catch {
    return undefined;
  }
}

export function formatInrAmount(amountInr: number): string {
  const safe = Number.isFinite(amountInr) ? amountInr : 0;
  return `INR ${safe.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatPaiseAsInr(amountPaise: number): string {
  const safe = Number.isFinite(amountPaise) ? amountPaise : 0;
  return formatInrAmount(safe / 100);
}

function renderKeyValueRowsHtml(rows: Array<{ label: string; value: string; bold?: boolean }>): string {
  const body = rows
    .map(
      (row) => `
      <tr>
        <td style="padding:8px 0;border-bottom:1px solid #EAE5DC;color:#5A554C;font-size:13px;">${escapeHtml(row.label)}</td>
        <td style="padding:8px 0;border-bottom:1px solid #EAE5DC;color:#111318;font-size:13px;text-align:right;${row.bold ? 'font-weight:700;' : 'font-weight:500;'}">${escapeHtml(row.value)}</td>
      </tr>`
    )
    .join('');

  return `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-collapse:collapse;margin:16px 0;">${body}</table>`;
}

function renderOrderItemsTableHtml(items: CustomerOrderDto['items']): string {
  const rows = items
    .map(
      (item) => `
      <tr>
        <td style="padding:10px 8px;border-bottom:1px solid #EAE5DC;color:#111318;font-size:13px;">
          <div style="font-weight:600;">${escapeHtml(item.title)}</div>
          <div style="color:#6A645B;font-size:12px;">Size ${escapeHtml(item.size)} · ${escapeHtml(item.colorName)} · SKU ${escapeHtml(item.sku)}</div>
        </td>
        <td style="padding:10px 8px;border-bottom:1px solid #EAE5DC;color:#111318;font-size:13px;text-align:center;">${item.quantity}</td>
        <td style="padding:10px 8px;border-bottom:1px solid #EAE5DC;color:#111318;font-size:13px;text-align:right;font-weight:600;">${escapeHtml(formatInrAmount(item.lineTotalInr))}</td>
      </tr>`
    )
    .join('');

  return `
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-collapse:collapse;margin:16px 0;border:1px solid #EAE5DC;border-radius:6px;">
    <thead>
      <tr style="background-color:#F6F3ED;">
        <th style="padding:9px 8px;text-align:left;font-size:11px;letter-spacing:0.08em;text-transform:uppercase;color:#5A554C;">Item</th>
        <th style="padding:9px 8px;text-align:center;font-size:11px;letter-spacing:0.08em;text-transform:uppercase;color:#5A554C;">Qty</th>
        <th style="padding:9px 8px;text-align:right;font-size:11px;letter-spacing:0.08em;text-transform:uppercase;color:#5A554C;">Total</th>
      </tr>
    </thead>
    <tbody>${rows}</tbody>
  </table>`;
}

export function renderVideyaLayout(opts: EmailLayoutOptions): RenderedEmailContent {
  const safeUrl = sanitizeActionUrl(opts.cta?.url);
  const safeSupport = escapeHtml(opts.supportEmail);
  const ctaHtml =
    opts.cta && safeUrl
      ? `<div style="margin:24px 0 8px;">
          <a href="${escapeHtml(safeUrl)}" style="display:inline-block;background-color:#0B0F19;color:#FAF8F5;text-decoration:none;padding:12px 24px;font-size:13px;font-weight:600;letter-spacing:0.08em;text-transform:uppercase;border-radius:4px;">
            ${escapeHtml(opts.cta.label)}
          </a>
        </div>`
      : '';

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(opts.subject)}</title>
</head>
<body style="margin:0;padding:0;background-color:#F3EFE8;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#111318;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#F3EFE8;padding:24px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px;background-color:#FFFFFF;border:1px solid #E5DFD3;border-radius:8px;overflow:hidden;">
          <tr>
            <td style="background-color:#0B0F19;padding:24px 28px;">
              <div style="font-size:20px;font-weight:700;letter-spacing:0.24em;color:#FAF8F5;">VIDEYA</div>
              <div style="font-size:11px;letter-spacing:0.14em;color:#B8A98E;margin-top:4px;text-transform:uppercase;">${escapeHtml(opts.eyebrow)}</div>
            </td>
          </tr>
          <tr>
            <td style="padding:28px;">
              <h1 style="margin:0 0 12px;font-size:20px;line-height:1.3;color:#0B0F19;font-weight:600;">${escapeHtml(opts.heading)}</h1>
              <p style="margin:0 0 16px;font-size:14px;line-height:1.6;color:#3A3E46;">${escapeHtml(opts.intro)}</p>
              ${opts.sectionsHtml ?? ''}
              ${ctaHtml}
              ${opts.footerNote ? `<p style="margin:18px 0 0;font-size:12px;line-height:1.5;color:#6A645B;">${escapeHtml(opts.footerNote)}</p>` : ''}
            </td>
          </tr>
          <tr>
            <td style="background-color:#FAF8F5;padding:18px 28px;border-top:1px solid #EAE5DC;font-size:12px;line-height:1.6;color:#5A554C;">
              Need assistance? Reply directly or write to <a href="mailto:${safeSupport}" style="color:#0B0F19;font-weight:600;text-decoration:underline;">${safeSupport}</a>.<br />
              &copy; ${new Date().getUTCFullYear()} VIDEYA Atelier. All rights reserved.
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  const textLines: string[] = [
    'VIDEYA',
    `[${opts.eyebrow}]`,
    '',
    opts.heading,
    opts.intro,
    ...(opts.sectionsText ?? []),
  ];
  if (opts.cta && safeUrl) {
    textLines.push('', `${opts.cta.label}: ${safeUrl}`);
  }
  if (opts.footerNote) {
    textLines.push('', opts.footerNote);
  }
  textLines.push('', `Support: ${opts.supportEmail}`);

  return {
    subject: opts.subject,
    html,
    text: textLines.join('\n'),
  };
}

// ---- Individual VIDEYA V1.0 Email Template Builders ----

export function buildWelcomeEmail(params: {
  fullName: string;
  accountUrl: string;
  supportEmail: string;
}): RenderedEmailContent {
  return renderVideyaLayout({
    subject: 'Welcome to VIDEYA Atelier',
    eyebrow: 'Atelier Membership',
    heading: `Welcome, ${params.fullName}`,
    intro:
      'Your VIDEYA account is verified and ready. Explore seasonal outerwear drops, manage saved addresses, and track every order with complete transparency.',
    cta: { label: 'Explore Your Account', url: params.accountUrl },
    supportEmail: params.supportEmail,
  });
}

export function buildEmailVerificationOtpEmail(params: {
  fullName: string;
  otpCode: string;
  expiresInMinutes: number;
  supportEmail: string;
  isEmailUpdate?: boolean;
}): RenderedEmailContent {
  const safeCode = escapeHtml(params.otpCode.trim());
  const purposeText = params.isEmailUpdate
    ? 'confirm your updated email address on VIDEYA'
    : 'verify your VIDEYA contact details';
  return renderVideyaLayout({
    subject: params.isEmailUpdate
      ? 'Verify Your Updated VIDEYA Email'
      : 'Verify Your VIDEYA Account',
    eyebrow: 'Verification Code',
    heading: `Hello ${params.fullName},`,
    intro: `Use the one-time verification code below to ${purposeText}. It expires in ${params.expiresInMinutes} minutes.`,
    sectionsHtml: `<div style="margin:20px 0;padding:18px;background-color:#FAF8F5;border:1px solid #D9D0C1;border-radius:6px;text-align:center;">
      <div style="font-size:11px;letter-spacing:0.14em;text-transform:uppercase;color:#6A645B;margin-bottom:6px;">One-Time Verification Code</div>
      <div style="font-size:28px;font-weight:700;letter-spacing:0.22em;color:#0B0F19;">${safeCode}</div>
    </div>`,
    sectionsText: [
      `Verification Code: ${params.otpCode.trim()}`,
      `Expires in: ${params.expiresInMinutes} minutes`,
    ],
    footerNote: 'Do not share this code with anyone, including VIDEYA staff.',
    supportEmail: params.supportEmail,
  });
}

export function buildPasswordRecoveryEmail(params: {
  portal: 'customer' | 'admin';
  codeOrToken: string;
  expiresInMinutes: number;
  supportEmail: string;
}): RenderedEmailContent {
  const safeToken = escapeHtml(params.codeOrToken.trim());
  const isAdmin = params.portal === 'admin';
  return renderVideyaLayout({
    subject: isAdmin
      ? 'VIDEYA Admin Password Recovery Request'
      : 'VIDEYA Password Recovery Verification Code',
    eyebrow: isAdmin ? 'Admin Security' : 'Account Recovery',
    heading: isAdmin ? 'Admin Password Recovery' : 'Password Recovery Code',
    intro: isAdmin
      ? `A password recovery request was initiated for your VIDEYA Admin account. Use the one-time token below within ${params.expiresInMinutes} minutes.`
      : `Use the one-time verification code below to reset your VIDEYA password. It expires in ${params.expiresInMinutes} minutes.`,
    sectionsHtml: `<div style="margin:20px 0;padding:16px;background-color:#FAF8F5;border:1px solid #D9D0C1;border-radius:6px;text-align:center;">
      <code style="font-size:22px;font-weight:700;letter-spacing:0.12em;color:#0B0F19;">${safeToken}</code>
    </div>`,
    sectionsText: [
      `Recovery ${isAdmin ? 'Token' : 'Code'}: ${params.codeOrToken.trim()}`,
      `Expires in: ${params.expiresInMinutes} minutes`,
    ],
    footerNote: `If you did not request this reset, contact ${params.supportEmail} immediately.`,
    supportEmail: params.supportEmail,
  });
}

export function buildPasswordChangedEmail(params: {
  portal: 'customer' | 'admin';
  recipientName: string;
  changedAtIso: string;
  loginUrl: string;
  supportEmail: string;
}): RenderedEmailContent {
  const isAdmin = params.portal === 'admin';
  return renderVideyaLayout({
    subject: isAdmin
      ? 'Security Notice: VIDEYA Admin Password Changed'
      : 'Security Notice: Your VIDEYA Password Was Changed',
    eyebrow: 'Security Confirmation',
    heading: 'Password Successfully Updated',
    intro: `Hello ${params.recipientName}, your VIDEYA ${isAdmin ? 'Admin ' : ''}account password was changed and all prior active sessions were signed out for your protection.`,
    sectionsHtml: renderKeyValueRowsHtml([
      { label: 'Account Type', value: isAdmin ? 'Admin Portal' : 'Customer Storefront' },
      { label: 'Changed At', value: params.changedAtIso },
    ]),
    sectionsText: [
      `Account Type: ${isAdmin ? 'Admin Portal' : 'Customer Storefront'}`,
      `Changed At: ${params.changedAtIso}`,
    ],
    cta: { label: 'Sign In to VIDEYA', url: params.loginUrl },
    footerNote: `If you did not perform this change, contact ${params.supportEmail} immediately.`,
    supportEmail: params.supportEmail,
  });
}

export function buildAccountSecurityAlertEmail(params: {
  recipientName: string;
  portal: 'customer' | 'admin';
  alertTitle: string;
  alertDescription: string;
  occurredAtIso: string;
  supportEmail: string;
}): RenderedEmailContent {
  return renderVideyaLayout({
    subject: `VIDEYA Security Alert: ${params.alertTitle}`,
    eyebrow: 'Security Alert',
    heading: params.alertTitle,
    intro: `Hello ${params.recipientName}, ${params.alertDescription}`,
    sectionsHtml: renderKeyValueRowsHtml([
      { label: 'Portal', value: params.portal === 'admin' ? 'Admin Center' : 'Customer Account' },
      { label: 'Detected At', value: params.occurredAtIso },
    ]),
    sectionsText: [
      `Portal: ${params.portal === 'admin' ? 'Admin Center' : 'Customer Account'}`,
      `Detected At: ${params.occurredAtIso}`,
    ],
    footerNote: `If this activity was unexpected, contact ${params.supportEmail} right away.`,
    supportEmail: params.supportEmail,
  });
}

export function buildOrderConfirmedEmail(params: {
  order: CustomerOrderDto;
  customerName: string;
  orderDetailUrl: string;
  supportEmail: string;
  hasPdfAttachment: boolean;
  isPaymentConfirmation?: boolean;
}): RenderedEmailContent {
  const { order } = params;
  const rowsHtml = renderKeyValueRowsHtml([
    { label: 'Order Number', value: order.orderNumber, bold: true },
    { label: 'Payment Method', value: order.paymentMethod },
    { label: 'Payment Status', value: order.paymentStatus.toUpperCase() },
    { label: 'Invoice Ref', value: order.billing.invoiceNumber ?? `PROV-${order.orderNumber}` },
    { label: 'Taxable Value', value: formatInrAmount(order.billing.taxableAmountInr) },
    {
      label: 'GST (CGST+SGST / IGST)',
      value: formatInrAmount(order.billing.cgstInr + order.billing.sgstInr + order.billing.igstInr),
    },
    { label: 'Shipping & Handling', value: formatInrAmount(order.billing.deliveryFeeInr + order.billing.packagingFeeInr) },
    { label: 'Total Amount', value: formatInrAmount(order.billing.finalPayableInr), bold: true },
  ]);

  const sectionsHtml = `${renderOrderItemsTableHtml(order.items)}${rowsHtml}`;
  const itemLines = order.items.map(
    (it) => `- ${it.title} (${it.size}, ${it.colorName}) x${it.quantity}: ${formatInrAmount(it.lineTotalInr)}`
  );

  return renderVideyaLayout({
    subject: params.isPaymentConfirmation
      ? `VIDEYA Payment & Order Confirmed — ${order.orderNumber}`
      : `VIDEYA Order Confirmed — ${order.orderNumber}`,
    eyebrow: 'Order Confirmation',
    heading: `Thank you, ${params.customerName}`,
    intro: `Your VIDEYA order ${order.orderNumber} is confirmed. Estimated delivery: ${order.estimatedDeliveryText}.`,
    sectionsHtml,
    sectionsText: [
      `Order Number: ${order.orderNumber}`,
      `Payment Method: ${order.paymentMethod} (${order.paymentStatus.toUpperCase()})`,
      ...itemLines,
      `Total Amount: ${formatInrAmount(order.billing.finalPayableInr)}`,
    ],
    cta: { label: 'View Order & Tracking', url: params.orderDetailUrl },
    footerNote: params.hasPdfAttachment
      ? 'Your GST invoice PDF is attached to this email.'
      : 'Your GST invoice is available from your order history once issued.',
    supportEmail: params.supportEmail,
  });
}

export function buildPaymentConfirmedEmail(params: {
  orderNumber: string;
  customerName: string;
  paymentRef: string;
  amountPaise: number;
  invoiceNumber: string | null;
  orderDetailUrl: string;
  supportEmail: string;
  hasPdfAttachment: boolean;
}): RenderedEmailContent {
  return renderVideyaLayout({
    subject: `Payment Confirmed — ${params.orderNumber}`,
    eyebrow: 'Payment Receipt',
    heading: 'Payment Successfully Received',
    intro: `Hello ${params.customerName}, we have verified and recorded your payment for order ${params.orderNumber}.`,
    sectionsHtml: renderKeyValueRowsHtml([
      { label: 'Order Number', value: params.orderNumber, bold: true },
      { label: 'Payment Reference', value: params.paymentRef },
      { label: 'Invoice Number', value: params.invoiceNumber ?? 'Issued' },
      { label: 'Amount Paid', value: formatPaiseAsInr(params.amountPaise), bold: true },
    ]),
    sectionsText: [
      `Order Number: ${params.orderNumber}`,
      `Payment Reference: ${params.paymentRef}`,
      `Amount Paid: ${formatPaiseAsInr(params.amountPaise)}`,
    ],
    cta: { label: 'View Order Details', url: params.orderDetailUrl },
    footerNote: params.hasPdfAttachment
      ? 'Your GST Tax Invoice PDF is attached for your records.'
      : undefined,
    supportEmail: params.supportEmail,
  });
}

export function buildOrderCancelledEmail(params: {
  orderNumber: string;
  customerName: string;
  cancelledBy: string;
  reason: string;
  wasPrepaid: boolean;
  totalInr: number;
  orderDetailUrl: string;
  supportEmail: string;
}): RenderedEmailContent {
  return renderVideyaLayout({
    subject: `Order Cancelled — ${params.orderNumber}`,
    eyebrow: 'Order Update',
    heading: `Order ${params.orderNumber} Cancelled`,
    intro: `Hello ${params.customerName}, your order ${params.orderNumber} has been cancelled (${params.cancelledBy}).`,
    sectionsHtml: renderKeyValueRowsHtml([
      { label: 'Order Number', value: params.orderNumber, bold: true },
      { label: 'Order Value', value: formatInrAmount(params.totalInr) },
      { label: 'Reason', value: params.reason },
      {
        label: 'Refund Note',
        value: params.wasPrepaid
          ? 'Prepaid amount will be processed back to your original payment method.'
          : 'No online payment settlement required.',
      },
    ]),
    sectionsText: [
      `Order Number: ${params.orderNumber}`,
      `Reason: ${params.reason}`,
      params.wasPrepaid
        ? 'Prepaid refund will be processed to your original payment method.'
        : 'No online payment charge applies.',
    ],
    cta: { label: 'View Order Status', url: params.orderDetailUrl },
    supportEmail: params.supportEmail,
  });
}

export function buildOrderPackedOrShippedEmail(params: {
  orderNumber: string;
  customerName: string;
  milestone: 'packed' | 'shipped';
  courierName: string | null;
  awbCode: string | null;
  trackingUrl?: string | null;
  orderDetailUrl: string;
  supportEmail: string;
}): RenderedEmailContent {
  const isShipped = params.milestone === 'shipped';
  const safeTrack = sanitizeActionUrl(params.trackingUrl ?? undefined);
  return renderVideyaLayout({
    subject: isShipped
      ? `Your VIDEYA Order ${params.orderNumber} Has Shipped`
      : `Your VIDEYA Order ${params.orderNumber} Is Packed`,
    eyebrow: isShipped ? 'Dispatched' : 'Atelier Packing',
    heading: isShipped ? 'Your Parcel Is On Its Way' : 'Packed & Prepared For Dispatch',
    intro: isShipped
      ? `Hello ${params.customerName}, your VIDEYA order ${params.orderNumber} has been handed over to our courier partner.`
      : `Hello ${params.customerName}, your VIDEYA order ${params.orderNumber} has passed quality check and is packed for pickup.`,
    sectionsHtml: renderKeyValueRowsHtml([
      { label: 'Order Number', value: orderNumberSafe(params.orderNumber), bold: true },
      { label: 'Courier Partner', value: params.courierName ?? 'Shiprocket Partner' },
      { label: 'Tracking / AWB', value: params.awbCode ?? 'Assigned shortly' },
    ]),
    sectionsText: [
      `Order Number: ${params.orderNumber}`,
      `Courier: ${params.courierName ?? 'Shiprocket Partner'}`,
      `AWB: ${params.awbCode ?? 'Assigned shortly'}`,
      ...(safeTrack ? [`Courier Tracking: ${safeTrack}`] : []),
    ],
    cta: { label: safeTrack ? 'Track Shipment' : 'View Order Timeline', url: safeTrack ?? params.orderDetailUrl },
    supportEmail: params.supportEmail,
  });
}

function orderNumberSafe(orderNumber: string): string {
  return orderNumber;
}

export function buildOrderOutForDeliveryEmail(params: {
  orderNumber: string;
  customerName: string;
  courierName: string | null;
  awbCode: string | null;
  location?: string | null;
  orderDetailUrl: string;
  supportEmail: string;
}): RenderedEmailContent {
  return renderVideyaLayout({
    subject: `Out for Delivery Today — ${params.orderNumber}`,
    eyebrow: 'Doorstep Delivery',
    heading: 'Your VIDEYA Parcel Is Out For Delivery',
    intro: `Hello ${params.customerName}, your order ${params.orderNumber} is out for delivery today. Inspect the sealed parcel and share your SMS Delivery OTP exclusively with the courier at handoff.`,
    sectionsHtml: renderKeyValueRowsHtml([
      { label: 'Order Number', value: params.orderNumber, bold: true },
      { label: 'Courier', value: params.courierName ?? 'VIDEYA Courier Partner' },
      { label: 'AWB Number', value: params.awbCode ?? 'N/A' },
      ...(params.location ? [{ label: 'Dispatch Hub', value: params.location }] : []),
    ]),
    sectionsText: [
      `Order Number: ${params.orderNumber}`,
      `Courier: ${params.courierName ?? 'VIDEYA Courier Partner'}`,
      `AWB Number: ${params.awbCode ?? 'N/A'}`,
      'Remember to share your 6-digit SMS Delivery OTP only at parcel handoff.',
    ],
    cta: { label: 'Check Delivery Status', url: params.orderDetailUrl },
    supportEmail: params.supportEmail,
  });
}

export function buildOrderDeliveredEmail(params: {
  orderNumber: string;
  customerName: string;
  verifiedAtIst: string;
  orderDetailUrl: string;
  supportEmail: string;
  hasPdfAttachment?: boolean;
}): RenderedEmailContent {
  return renderVideyaLayout({
    subject: `Delivered — ${params.orderNumber}`,
    eyebrow: 'Delivery Confirmed',
    heading: 'Your VIDEYA Order Has Been Delivered',
    intro: `Hello ${params.customerName}, delivery for order ${params.orderNumber} was confirmed via verified OTP handoff. We hope your piece meets every expectation.`,
    sectionsHtml: renderKeyValueRowsHtml([
      { label: 'Order Number', value: params.orderNumber, bold: true },
      { label: 'Delivered At (IST)', value: params.verifiedAtIst },
    ]),
    sectionsText: [
      `Order Number: ${params.orderNumber}`,
      `Delivered At: ${params.verifiedAtIst}`,
    ],
    cta: { label: 'Leave a Verified Review', url: params.orderDetailUrl },
    footerNote: params.hasPdfAttachment
      ? 'A copy of your GST Tax Invoice is attached.'
      : 'You can view order details or request an eligible return from your account.',
    supportEmail: params.supportEmail,
  });
}

export function buildReturnRequestedEmail(params: {
  returnRequest: ReturnRequestRecord;
  customerName: string;
  returnsUrl: string;
  supportEmail: string;
}): RenderedEmailContent {
  const { returnRequest } = params;
  const itemLines = returnRequest.items.map(
    (it) => `- ${it.title} (${it.size}) x${it.requestedQty}`
  );
  return renderVideyaLayout({
    subject: `Return Request Received — ${returnRequest.returnNumber}`,
    eyebrow: 'Returns Concierge',
    heading: 'We Have Received Your Return Request',
    intro: `Hello ${params.customerName}, your return request for order ${returnRequest.orderNumber} has been logged and is under team review.`,
    sectionsHtml: renderKeyValueRowsHtml([
      { label: 'Return Reference', value: returnRequest.returnNumber, bold: true },
      { label: 'Order Number', value: returnRequest.orderNumber },
      { label: 'Reason', value: returnRequest.reason },
      { label: 'Items Requested', value: `${returnRequest.items.reduce((s, i) => s + i.requestedQty, 0)} unit(s)` },
    ]),
    sectionsText: [
      `Return Reference: ${returnRequest.returnNumber}`,
      `Order Number: ${returnRequest.orderNumber}`,
      `Reason: ${returnRequest.reason}`,
      ...itemLines,
    ],
    cta: { label: 'Track Return Request', url: params.returnsUrl },
    supportEmail: params.supportEmail,
  });
}

export function buildReturnDecisionEmail(params: {
  returnNumber: string;
  orderNumber: string;
  customerName: string;
  decision: 'Approved' | 'Rejected';
  reason?: string;
  returnsUrl: string;
  supportEmail: string;
}): RenderedEmailContent {
  const isApproved = params.decision === 'Approved';
  return renderVideyaLayout({
    subject: `Return Request ${params.decision} — ${params.returnNumber}`,
    eyebrow: 'Return Review Update',
    heading: isApproved ? 'Your Return Request Is Approved' : 'Return Request Update',
    intro: isApproved
      ? `Hello ${params.customerName}, your return request ${params.returnNumber} for order ${params.orderNumber} has been approved. Our team will schedule reverse pickup shortly.`
      : `Hello ${params.customerName}, after reviewing return request ${params.returnNumber} for order ${params.orderNumber}, we could not approve this return.`,
    sectionsHtml: renderKeyValueRowsHtml([
      { label: 'Return Reference', value: params.returnNumber, bold: true },
      { label: 'Order Number', value: params.orderNumber },
      { label: 'Decision', value: params.decision, bold: true },
      ...(params.reason ? [{ label: isApproved ? 'Note' : 'Reason', value: params.reason }] : []),
    ]),
    sectionsText: [
      `Return Reference: ${params.returnNumber}`,
      `Decision: ${params.decision}`,
      ...(params.reason ? [`Details: ${params.reason}`] : []),
    ],
    cta: { label: 'View Return Status', url: params.returnsUrl },
    supportEmail: params.supportEmail,
  });
}

export function buildReturnPickupEmail(params: {
  returnNumber: string;
  orderNumber: string;
  customerName: string;
  courierName: string;
  awbCode: string;
  status: string;
  note?: string;
  returnsUrl: string;
  supportEmail: string;
}): RenderedEmailContent {
  return renderVideyaLayout({
    subject: `Return Pickup Update — ${params.returnNumber}`,
    eyebrow: 'Reverse Logistics',
    heading: 'Return Pickup Update',
    intro: `Hello ${params.customerName}, here is the latest reverse-pickup update for return ${params.returnNumber}. Keep items unworn with original tags and packaging ready.`,
    sectionsHtml: renderKeyValueRowsHtml([
      { label: 'Return Reference', value: params.returnNumber, bold: true },
      { label: 'Order Number', value: params.orderNumber },
      { label: 'Pickup Status', value: params.status },
      { label: 'Courier / AWB', value: `${params.courierName} (${params.awbCode})` },
      ...(params.note ? [{ label: 'Details', value: params.note }] : []),
    ]),
    sectionsText: [
      `Return Reference: ${params.returnNumber}`,
      `Status: ${params.status}`,
      `Courier / AWB: ${params.courierName} (${params.awbCode})`,
    ],
    cta: { label: 'View Return Details', url: params.returnsUrl },
    supportEmail: params.supportEmail,
  });
}

export function buildRefundStatusEmail(params: {
  stage: 'initiated' | 'completed';
  orderNumber: string;
  returnNumber?: string | null;
  customerName: string;
  refundId: string;
  cfRefundId?: string | null;
  amountPaise: number;
  settledAtIst?: string;
  orderDetailUrl: string;
  supportEmail: string;
}): RenderedEmailContent {
  const isCompleted = params.stage === 'completed';
  return renderVideyaLayout({
    subject: isCompleted
      ? `Refund Completed — ${params.orderNumber}`
      : `Refund Initiated — ${params.orderNumber}`,
    eyebrow: 'Refund Notification',
    heading: isCompleted ? 'Your Refund Has Been Settled' : 'Your Refund Has Been Initiated',
    intro: isCompleted
      ? `Hello ${params.customerName}, your refund of ${formatPaiseAsInr(params.amountPaise)} for order ${params.orderNumber} has settled.`
      : `Hello ${params.customerName}, we have initiated a refund of ${formatPaiseAsInr(params.amountPaise)} for order ${params.orderNumber}. Funds typically credit within 5-7 business days depending on your bank.`,
    sectionsHtml: renderKeyValueRowsHtml([
      { label: 'Order Number', value: params.orderNumber, bold: true },
      ...(params.returnNumber ? [{ label: 'Return Reference', value: params.returnNumber }] : []),
      { label: 'Refund Reference', value: params.refundId },
      ...(params.cfRefundId ? [{ label: 'Gateway Refund ID', value: params.cfRefundId }] : []),
      { label: 'Refund Amount', value: formatPaiseAsInr(params.amountPaise), bold: true },
      ...(params.settledAtIst ? [{ label: 'Settled At', value: params.settledAtIst }] : []),
    ]),
    sectionsText: [
      `Order Number: ${params.orderNumber}`,
      `Refund Reference: ${params.refundId}`,
      `Refund Amount: ${formatPaiseAsInr(params.amountPaise)}`,
    ],
    cta: { label: 'View Order & Billing', url: params.orderDetailUrl },
    supportEmail: params.supportEmail,
  });
}

export function buildAdminNewOrderAlertEmail(params: {
  orderNumber: string;
  paymentMethod: string;
  paymentStatus: string;
  totalInr: number;
  itemCount: number;
  adminOrdersUrl: string;
  supportEmail: string;
}): RenderedEmailContent {
  return renderVideyaLayout({
    subject: `[VIDEYA Ops] New Order ${params.orderNumber} (${formatInrAmount(params.totalInr)})`,
    eyebrow: 'Admin Order Alert',
    heading: `New Order Confirmed: ${params.orderNumber}`,
    intro: 'A new customer order has been placed/confirmed and requires fulfillment review in VIDEYA Admin.',
    sectionsHtml: renderKeyValueRowsHtml([
      { label: 'Order Number', value: params.orderNumber, bold: true },
      { label: 'Payment Method', value: params.paymentMethod },
      { label: 'Payment Status', value: params.paymentStatus.toUpperCase() },
      { label: 'Items Count', value: String(params.itemCount) },
      { label: 'Total Value', value: formatInrAmount(params.totalInr), bold: true },
    ]),
    sectionsText: [
      `Order: ${params.orderNumber}`,
      `Payment: ${params.paymentMethod} (${params.paymentStatus})`,
      `Items: ${params.itemCount}`,
      `Total: ${formatInrAmount(params.totalInr)}`,
    ],
    cta: { label: 'Open Admin Orders', url: params.adminOrdersUrl },
    supportEmail: params.supportEmail,
  });
}

export function buildAdminFailedEmailAlertEmail(params: {
  eventId?: string;
  eventType: string;
  aggregateId: string;
  dedupKey: string;
  attempts: number;
  sanitizedError: string;
  adminDashboardUrl: string;
  supportEmail: string;
}): RenderedEmailContent {
  return renderVideyaLayout({
    subject: `[VIDEYA Alert] Transactional Email Failed — ${params.eventType}`,
    eyebrow: 'Email Delivery Alert',
    heading: 'Email Dispatch Exhausted Retries',
    intro:
      'A transactional email event failed delivery across allowed retry attempts and was escalated for operational inspection.',
    sectionsHtml: renderKeyValueRowsHtml([
      ...(params.eventId ? [{ label: 'Outbox Event ID', value: params.eventId }] : []),
      { label: 'Event Type', value: params.eventType, bold: true },
      { label: 'Aggregate Ref', value: params.aggregateId },
      { label: 'Dedup Key', value: params.dedupKey },
      { label: 'Attempts', value: String(params.attempts) },
      { label: 'Last Error (Sanitized)', value: params.sanitizedError },
    ]),
    sectionsText: [
      `Event Type: ${params.eventType}`,
      `Aggregate Ref: ${params.aggregateId}`,
      `Dedup Key: ${params.dedupKey}`,
      `Attempts: ${params.attempts}`,
      `Error: ${params.sanitizedError}`,
    ],
    cta: { label: 'Inspect Admin Center', url: params.adminDashboardUrl },
    supportEmail: params.supportEmail,
  });
}

export function buildAdminOperationalSecurityAlertEmail(params: {
  category:
    | 'low_stock'
    | 'shiprocket_rto'
    | 'account_lockout'
    | 'staff_deactivated'
    | 'refund_required'
    | 'duplicate_payment';
  title: string;
  summary: string;
  details: Array<{ label: string; value: string }>;
  adminUrl: string;
  supportEmail: string;
}): RenderedEmailContent {
  return renderVideyaLayout({
    subject: `[VIDEYA Alert] ${params.title}`,
    eyebrow: `Ops & Security · ${params.category}`,
    heading: params.title,
    intro: params.summary,
    sectionsHtml: renderKeyValueRowsHtml(params.details),
    sectionsText: params.details.map((d) => `${d.label}: ${d.value}`),
    cta: { label: 'Open VIDEYA Admin', url: params.adminUrl },
    supportEmail: params.supportEmail,
  });
}

export function buildAdminStaffInviteEmail(params: {
  name: string;
  role: string;
  inviteToken: string;
  expiresInMinutes: number;
  setupUrl: string;
  supportEmail: string;
}): RenderedEmailContent {
  const safeToken = escapeHtml(params.inviteToken.trim());
  const safeRole = escapeHtml(params.role.trim());
  return renderVideyaLayout({
    subject: `VIDEYA Admin Invitation — ${params.role}`,
    eyebrow: 'Admin Onboarding',
    heading: `Welcome to the VIDEYA Team, ${params.name}`,
    intro: `You have been invited to join the VIDEYA Admin Center as ${safeRole}. Use the single-use setup token below within ${params.expiresInMinutes} minutes to activate your account and choose your own password.`,
    sectionsHtml: `${renderKeyValueRowsHtml([
      { label: 'Assigned Role', value: params.role, bold: true },
      { label: 'Token Validity', value: `${params.expiresInMinutes} minutes (single-use)` },
    ])}<div style="margin:20px 0;padding:16px;background-color:#FAF8F5;border:1px solid #D9D0C1;border-radius:6px;text-align:center;">
      <div style="font-size:11px;letter-spacing:0.14em;text-transform:uppercase;color:#6A645B;margin-bottom:6px;">One-Time Account Setup Token</div>
      <code style="font-size:18px;font-weight:700;letter-spacing:0.08em;color:#0B0F19;word-break:break-all;">${safeToken}</code>
    </div>`,
    sectionsText: [
      `Assigned Role: ${params.role}`,
      `One-Time Setup Token: ${params.inviteToken.trim()}`,
      `Expires in: ${params.expiresInMinutes} minutes (single-use)`,
      'Never share this token. You will set your own password during activation.',
    ],
    cta: { label: 'Activate Admin Account', url: params.setupUrl },
    footerNote: `If you were not expecting this invitation, ignore this email or contact ${params.supportEmail}.`,
    supportEmail: params.supportEmail,
  });
}

export function buildSupportTicketAcknowledgementEmail(params: {
  ticketReference: string;
  customerName: string;
  subject: string;
  category: string;
  orderNumber?: string | null;
  supportEmail: string;
}): RenderedEmailContent {
  return renderVideyaLayout({
    subject: `Support Request Received [${params.ticketReference}] — ${params.subject}`,
    eyebrow: 'VIDEYA Concierge',
    heading: 'We Have Received Your Message',
    intro: `Hello ${params.customerName}, thank you for contacting VIDEYA. Our concierge team has logged your request and will reply directly to this thread.`,
    sectionsHtml: renderKeyValueRowsHtml([
      { label: 'Ticket Reference', value: params.ticketReference, bold: true },
      { label: 'Category', value: params.category },
      { label: 'Subject', value: params.subject },
      ...(params.orderNumber ? [{ label: 'Order Reference', value: params.orderNumber }] : []),
    ]),
    sectionsText: [
      `Ticket Reference: ${params.ticketReference}`,
      `Category: ${params.category}`,
      `Subject: ${params.subject}`,
      ...(params.orderNumber ? [`Order Reference: ${params.orderNumber}`] : []),
    ],
    footerNote: `Reply directly to ${params.supportEmail} with your ticket reference for any follow-up details.`,
    supportEmail: params.supportEmail,
  });
}

export function buildAdminSupportTicketAlertEmail(params: {
  ticketReference: string;
  customerName: string;
  customerEmail: string;
  category: string;
  subject: string;
  message: string;
  orderNumber?: string | null;
  adminSupportUrl: string;
  supportEmail: string;
}): RenderedEmailContent {
  const safeMessage = escapeHtml(params.message).replace(/\r?\n/g, '<br/>');
  return renderVideyaLayout({
    subject: `[VIDEYA Support] ${params.ticketReference} — ${params.category}: ${params.subject}`,
    eyebrow: 'Internal Support Ticket',
    heading: `New Support Ticket: ${params.ticketReference}`,
    intro: 'A customer submitted a new support request. Replying to this email addresses the customer directly.',
    sectionsHtml: `${renderKeyValueRowsHtml([
      { label: 'Ticket Reference', value: params.ticketReference, bold: true },
      { label: 'Customer Name', value: params.customerName },
      { label: 'Customer Email', value: params.customerEmail },
      { label: 'Category', value: params.category },
      { label: 'Subject', value: params.subject },
      ...(params.orderNumber ? [{ label: 'Order Reference', value: params.orderNumber }] : []),
    ])}<div style="margin:16px 0;padding:14px 16px;background-color:#FAF8F5;border:1px solid #D9D0C1;border-radius:6px;font-size:13px;line-height:1.6;color:#1F2937;">${safeMessage}</div>`,
    sectionsText: [
      `Ticket Reference: ${params.ticketReference}`,
      `Customer: ${params.customerName} <${params.customerEmail}>`,
      `Category: ${params.category}`,
      `Subject: ${params.subject}`,
      ...(params.orderNumber ? [`Order Reference: ${params.orderNumber}`] : []),
      '',
      params.message,
    ],
    cta: { label: 'Open Admin Center', url: params.adminSupportUrl },
    supportEmail: params.supportEmail,
  });
}
