import { describe, expect, it } from 'vitest';
import {
  buildAccountSecurityAlertEmail,
  buildAdminFailedEmailAlertEmail,
  buildAdminNewOrderAlertEmail,
  buildAdminOperationalSecurityAlertEmail,
  buildEmailVerificationOtpEmail,
  buildOrderCancelledEmail,
  buildOrderConfirmedEmail,
  buildOrderDeliveredEmail,
  buildOrderOutForDeliveryEmail,
  buildOrderPackedOrShippedEmail,
  buildPasswordChangedEmail,
  buildPasswordRecoveryEmail,
  buildPaymentConfirmedEmail,
  buildRefundStatusEmail,
  buildReturnDecisionEmail,
  buildReturnPickupEmail,
  buildReturnRequestedEmail,
  buildWelcomeEmail,
  sanitizeActionUrl,
} from '../src/modules/notifications/templates.js';
import type { CustomerOrderDto } from '../src/modules/orders/types.js';
import type { ReturnRequestRecord } from '../src/modules/returns/types.js';

const SUPPORT = 'videyastore@gmail.com';

function sampleOrderDto(): CustomerOrderDto {
  return {
    id: 'ord-tpl-1',
    orderNumber: 'VDY-2026-TPL1',
    orderDate: '2026-12-16T10:00:00.000Z',
    orderStatus: 'payment_confirmed',
    paymentStatus: 'paid',
    paymentMethod: 'Online Payment (Cashfree)',
    estimatedDeliveryText: '2-4 business days',
    trackingNumber: 'AWB123456',
    courierName: 'BlueDart',
    deliveryOtpStatus: 'verification_pending',
    deliveryOtpVerifiedAt: null,
    shippingAddress: {
      id: 'addr-1',
      fullName: 'Meera Nair',
      mobileNumber: '+919820112233',
      houseFlatNumber: '12B',
      streetArea: 'Bandra West',
      city: 'Mumbai',
      state: 'Maharashtra',
      pinCode: '400050',
      country: 'India',
      addressType: 'Home',
      isDefault: true,
    },
    billing: {
      productSubtotalInr: 8999,
      productDiscountInr: 0,
      couponCode: null,
      couponDiscountInr: 0,
      deliveryFeeInr: 0,
      packagingFeeInr: 0,
      otherFeeInr: 0,
      taxableAmountInr: 8035,
      cgstInr: 482,
      sgstInr: 482,
      igstInr: 0,
      taxInclusive: true,
      finalPayableInr: 8999,
      invoiceNumber: 'INV-2026-TPL1',
      invoiceAvailable: true,
    },
    items: [
      {
        id: 'oi-1',
        productId: 'prod-1',
        slug: 'storm-parka',
        title: 'Storm Parka <script>alert(1)</script>',
        subtitle: 'Winterwear',
        sku: 'VDY-PRK-L',
        hsnCode: '6201',
        size: 'L',
        colorName: 'Midnight Navy',
        quantity: 1,
        unitPriceInr: 8999,
        discountInr: 0,
        lineTotalInr: 8999,
        publicId: 'parka-1',
        eligibleForReview: false,
      },
    ],
    timeline: [],
  };
}

function sampleReturnRecord(): ReturnRequestRecord {
  return {
    id: 'ret-tpl-1',
    returnNumber: 'RET-VDY-2026-TPL1-ABCD',
    orderId: 'ord-tpl-1',
    orderNumber: 'VDY-2026-TPL1',
    customerId: 'cust-1',
    customerName: 'Meera Nair',
    requestType: 'return',
    reason: 'size_fit',
    customerNote: 'Need smaller fit <img src=x onerror=alert(1)>',
    evidenceUrls: [],
    status: 'Requested',
    rejectionReason: null,
    items: [
      {
        id: 'ri-1',
        returnId: 'ret-tpl-1',
        orderItemId: 'oi-1',
        productId: 'prod-1',
        variantId: 'var-1',
        sku: 'VDY-PRK-L',
        title: 'Storm Parka',
        size: 'L',
        colorName: 'Midnight Navy',
        category: 'outerwear',
        purchasedQty: 1,
        requestedQty: 1,
        approvedQty: 0,
        restockablePassedQty: 0,
        defectClaimPassedQty: 0,
        rejectedDamagedQty: 0,
        conditionGrade: null,
        inspectionNotes: null,
        restocked: false,
        lineTotalWithTaxPaise: 899_900,
        taxableAmountPaise: 803_482,
        cgstPaise: 48_209,
        sgstPaise: 48_209,
        igstPaise: 0,
        totalTaxPaise: 96_418,
        requestedExchangeSize: null,
      },
    ],
    pickup: null,
    refund: null,
    timeline: [],
    createdAtIst: '2026-12-16T16:00:00+05:30',
    updatedAtIst: '2026-12-16T16:00:00+05:30',
  };
}

describe('VIDEYA Responsive Transactional Email Templates & XSS Security', () => {
  it('renders branded HTML, plain-text fallback, and videyastore@gmail.com support footer across all 19 templates', () => {
    const rendered = [
      buildWelcomeEmail({
        fullName: 'Meera',
        accountUrl: 'https://videya.shop/account',
        supportEmail: SUPPORT,
      }),
      buildEmailVerificationOtpEmail({
        fullName: 'Meera',
        otpCode: '482910',
        expiresInMinutes: 15,
        supportEmail: SUPPORT,
        isEmailUpdate: true,
      }),
      buildPasswordRecoveryEmail({
        portal: 'customer',
        codeOrToken: '918273',
        expiresInMinutes: 15,
        supportEmail: SUPPORT,
      }),
      buildPasswordChangedEmail({
        portal: 'customer',
        recipientName: 'Meera',
        changedAtIso: '2026-12-16T16:00:00+05:30',
        loginUrl: 'https://videya.shop/auth',
        supportEmail: SUPPORT,
      }),
      buildAccountSecurityAlertEmail({
        recipientName: 'Meera',
        portal: 'customer',
        alertTitle: 'Account Locked',
        alertDescription: 'Repeated failed logins detected.',
        occurredAtIso: '2026-12-16T16:00:00+05:30',
        supportEmail: SUPPORT,
      }),
      buildOrderConfirmedEmail({
        order: sampleOrderDto(),
        customerName: 'Meera Nair',
        orderDetailUrl: 'https://videya.shop/account/orders/ord-tpl-1',
        supportEmail: SUPPORT,
        hasPdfAttachment: true,
      }),
      buildPaymentConfirmedEmail({
        orderNumber: 'VDY-2026-TPL1',
        customerName: 'Meera Nair',
        paymentRef: 'cf_pay_999',
        amountPaise: 899_900,
        invoiceNumber: 'INV-2026-TPL1',
        orderDetailUrl: 'https://videya.shop/account/orders/ord-tpl-1',
        supportEmail: SUPPORT,
        hasPdfAttachment: true,
      }),
      buildOrderCancelledEmail({
        orderNumber: 'VDY-2026-TPL1',
        customerName: 'Meera Nair',
        cancelledBy: 'customer',
        reason: 'Changed mind',
        wasPrepaid: true,
        totalInr: 8999,
        orderDetailUrl: 'https://videya.shop/account/orders/ord-tpl-1',
        supportEmail: SUPPORT,
      }),
      buildOrderPackedOrShippedEmail({
        orderNumber: 'VDY-2026-TPL1',
        customerName: 'Meera Nair',
        milestone: 'shipped',
        courierName: 'BlueDart',
        awbCode: 'AWB123456',
        trackingUrl: 'https://shiprocket.co/tracking/AWB123456',
        orderDetailUrl: 'https://videya.shop/account/orders/ord-tpl-1',
        supportEmail: SUPPORT,
      }),
      buildOrderOutForDeliveryEmail({
        orderNumber: 'VDY-2026-TPL1',
        customerName: 'Meera Nair',
        courierName: 'BlueDart',
        awbCode: 'AWB123456',
        location: 'Mumbai Bandra Hub',
        orderDetailUrl: 'https://videya.shop/account/orders/ord-tpl-1',
        supportEmail: SUPPORT,
      }),
      buildOrderDeliveredEmail({
        orderNumber: 'VDY-2026-TPL1',
        customerName: 'Meera Nair',
        verifiedAtIst: '2026-12-16T17:00:00+05:30',
        orderDetailUrl: 'https://videya.shop/account/orders/ord-tpl-1',
        supportEmail: SUPPORT,
      }),
      buildReturnRequestedEmail({
        returnRequest: sampleReturnRecord(),
        customerName: 'Meera Nair',
        returnsUrl: 'https://videya.shop/account/orders/ord-tpl-1',
        supportEmail: SUPPORT,
      }),
      buildReturnDecisionEmail({
        returnNumber: 'RET-VDY-2026-TPL1-ABCD',
        orderNumber: 'VDY-2026-TPL1',
        customerName: 'Meera Nair',
        decision: 'Rejected',
        reason: 'Worn tags missing <script>bad()</script>',
        returnsUrl: 'https://videya.shop/account/orders/ord-tpl-1',
        supportEmail: SUPPORT,
      }),
      buildReturnPickupEmail({
        returnNumber: 'RET-VDY-2026-TPL1-ABCD',
        orderNumber: 'VDY-2026-TPL1',
        customerName: 'Meera Nair',
        courierName: 'Delhivery',
        awbCode: 'REV-AWB-99',
        status: 'scheduled',
        returnsUrl: 'https://videya.shop/account/orders/ord-tpl-1',
        supportEmail: SUPPORT,
      }),
      buildRefundStatusEmail({
        stage: 'initiated',
        orderNumber: 'VDY-2026-TPL1',
        returnNumber: 'RET-VDY-2026-TPL1-ABCD',
        customerName: 'Meera Nair',
        refundId: 'RET-RFND-01',
        amountPaise: 899_900,
        orderDetailUrl: 'https://videya.shop/account/orders/ord-tpl-1',
        supportEmail: SUPPORT,
      }),
      buildRefundStatusEmail({
        stage: 'completed',
        orderNumber: 'VDY-2026-TPL1',
        customerName: 'Meera Nair',
        refundId: 'RFND-01',
        cfRefundId: 'cf_ref_111',
        amountPaise: 899_900,
        settledAtIst: '2026-12-16T18:00:00+05:30',
        orderDetailUrl: 'https://videya.shop/account/orders/ord-tpl-1',
        supportEmail: SUPPORT,
      }),
      buildAdminNewOrderAlertEmail({
        orderNumber: 'VDY-2026-TPL1',
        paymentMethod: 'COD',
        paymentStatus: 'pending',
        totalInr: 8999,
        itemCount: 1,
        adminOrdersUrl: 'https://admin.videya.shop/orders',
        supportEmail: SUPPORT,
      }),
      buildAdminFailedEmailAlertEmail({
        eventId: 'evt-1',
        eventType: 'order_confirmed',
        aggregateId: 'ord-1',
        dedupKey: 'order_confirmed:ord-1',
        attempts: 5,
        sanitizedError: 'Resend HTTP 502',
        adminDashboardUrl: 'https://admin.videya.shop/',
        supportEmail: SUPPORT,
      }),
      buildAdminOperationalSecurityAlertEmail({
        category: 'low_stock',
        title: 'Low Stock — VDY-PRK-L',
        summary: 'Stock dropped to 2.',
        details: [{ label: 'SKU', value: 'VDY-PRK-L' }],
        adminUrl: 'https://admin.videya.shop/inventory',
        supportEmail: SUPPORT,
      }),
    ];

    expect(rendered).toHaveLength(19);
    for (const mail of rendered) {
      expect(mail.subject.length).toBeGreaterThan(5);
      expect(mail.html).toContain('VIDEYA');
      expect(mail.html).toContain('max-width:600px');
      expect(mail.html).toContain(SUPPORT);
      expect(mail.text).toContain(SUPPORT);
      expect(mail.html).not.toContain('<script>');
    }
  });

  it('escapes untrusted HTML payloads and blocks javascript:/data: CTA links', () => {
    expect(sanitizeActionUrl('javascript:alert(1)')).toBeUndefined();
    expect(sanitizeActionUrl('data:text/html,<script>alert(1)</script>')).toBeUndefined();
    expect(sanitizeActionUrl('https://videya.shop/orders/1')).toBe('https://videya.shop/orders/1');

    const badOrder = buildOrderConfirmedEmail({
      order: sampleOrderDto(),
      customerName: '<b>Hacker</b>',
      orderDetailUrl: 'javascript:alert(document.cookie)',
      supportEmail: SUPPORT,
      hasPdfAttachment: false,
    });
    expect(badOrder.html).toContain('&lt;b&gt;Hacker&lt;/b&gt;');
    expect(badOrder.html).toContain('Storm Parka &lt;script&gt;alert(1)&lt;/script&gt;');
    expect(badOrder.html).not.toContain('javascript:');
  });
});
