import { describe, expect, it, vi } from 'vitest';
import { computeProRataCreditNoteReversal } from '../src/modules/credit-notes/service.js';
import { AdminFinanceService } from '../src/modules/admin-finance/service.js';
import { CustomerAuthService } from '../src/modules/customer-auth/service.js';
import type { OrderRecord } from '../src/modules/orders/types.js';
import type { AdminAuditLogRepositoryPort } from '../src/modules/auth/ports.js';
import type { AdminFinanceRepositoryPort } from '../src/modules/admin-finance/ports.js';

function makeOrder(overrides: Partial<OrderRecord> = {}): OrderRecord {
  return {
    id: 'ord-1',
    orderNumber: 'VDY-2026-TEST0001',
    customerId: 'cust-1',
    customerName: 'Test Customer',
    customerEmail: 'test@videya.test',
    customerMobile: '+919999999999',
    paymentMethod: 'cashfree_online',
    paymentStatus: 'paid',
    orderStatus: 'delivered',
    deliveryOtpStatus: 'delivery_completed',
    deliveryOtpVerifiedAt: null,
    deliveryOtpLastSentAt: null,
    reservationStatus: 'committed',
    shippingAddressSnapshot: {
      fullName: 'Test Customer',
      mobile: '+919999999999',
      addressLine1: 'Line 1',
      addressLine2: null,
      landmark: null,
      city: 'Bengaluru',
      state: 'Karnataka',
      pinCode: '560001',
      addressType: 'home',
    },
    items: [],
    billing: {
      currency: 'INR',
      mrpSubtotalPaise: 599900,
      productDiscountPaise: 0,
      sellingPriceSubtotalPaise: 599900,
      couponCode: null,
      couponDiscountPaise: 0,
      taxableAmountPaise: 508390,
      cgstPaise: 45805,
      sgstPaise: 45805,
      igstPaise: 0,
      deliveryFeePaise: 0,
      packagingFeePaise: 0,
      otherFeePaise: 0,
      finalPayablePaise: 599900,
      shippingTaxPolicy: 'exempt',
      gstMode: 'intra_state',
      gstRatePercent: 18,
      roundingAdjustmentPaise: 0,
    },
    invoiceNumber: 'INV-2026-0001',
    invoiceAvailable: true,
    courierName: 'Local Simulator',
    awbCode: 'SIMAWB001',
    trackingUrl: null,
    trackingTimeline: [],
    notes: null,
    cancelledAt: null,
    cancelReason: null,
    expiresAt: null,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    ...overrides,
  } as OrderRecord;
}

describe('Final Comprehensive Functional Correction Regressions', () => {
  it('QA-116/122: computeProRataCreditNoteReversal maintains exact integer-paise sum with symmetric CGST/SGST', () => {
    const order = makeOrder();
    for (const refundPaise of [1, 33333, 199900, 299950, 599900]) {
      const r = computeProRataCreditNoteReversal(order, refundPaise);
      expect(r.taxableReversalPaise + r.cgstReversalPaise + r.sgstReversalPaise + r.igstReversalPaise).toBe(
        refundPaise
      );
      expect(Math.abs(r.cgstReversalPaise - r.sgstReversalPaise)).toBeLessThanOrEqual(1);
      expect(r.igstReversalPaise).toBe(0);
    }
  });

  it('QA-118/128: AdminFinanceService.getOverview excludes unpaid COD and failed orders from collected revenue', async () => {
    const financeRepo: AdminFinanceRepositoryPort = {
      loadDatasetForRange: vi.fn(async () => ({
        orders: [
          {
            orderId: 'o-paid',
            orderNumber: 'VDY-1',
            createdAt: new Date().toISOString(),
            createdDateIst: '2026-12-23',
            orderStatus: 'confirmed',
            paymentStatus: 'paid',
            paymentMethod: 'cashfree_online',
            productSubtotalPaise: 500000,
            productDiscountPaise: 0,
            couponDiscountPaise: 0,
            deliveryFeePaise: 0,
            packagingFeePaise: 0,
            otherFeePaise: 0,
            finalPayablePaise: 500000,
            refundedPaise: 0,
            taxableAmountPaise: 423729,
            cgstPaise: 38136,
            sgstPaise: 38135,
            igstPaise: 0,
            gstSnapshotVerified: true,
            items: [],
          },
          {
            orderId: 'o-cod-unpaid',
            orderNumber: 'VDY-2',
            createdAt: new Date().toISOString(),
            createdDateIst: '2026-12-23',
            orderStatus: 'payment_pending',
            paymentStatus: 'pending',
            paymentMethod: 'cod',
            productSubtotalPaise: 900000,
            productDiscountPaise: 0,
            couponDiscountPaise: 0,
            deliveryFeePaise: 15000,
            packagingFeePaise: 0,
            otherFeePaise: 0,
            finalPayablePaise: 915000,
            refundedPaise: 0,
            taxableAmountPaise: null,
            cgstPaise: null,
            sgstPaise: null,
            igstPaise: null,
            gstSnapshotVerified: false,
            items: [],
          },
        ],
        creditNotes: [],
        expenses: [],
        previousPeriodSummary: null,
      })),
    } as unknown as AdminFinanceRepositoryPort;

    const auditRepo = { record: vi.fn() } as unknown as AdminAuditLogRepositoryPort;
    const svc = new AdminFinanceService(financeRepo, auditRepo);
    const overview = await svc.getOverview(['finance:read', 'analytics:financial_details'], {
      preset: 'today',
    });

    // Unpaid COD is excluded from captured/collected revenue and tracked separately.
    expect(overview.grossProductSalesInr).toBe(5000);
    expect(overview.deliveryFeesCollectedInr).toBe(0);
    expect(overview.netRevenueInr).toBe(5000);
    expect(overview.recordedCapturedPaymentsInr).toBe(5000);
    expect(overview.completedRefundsInr).toBe(0);
    expect(overview.netCapturedPaymentsInr).toBe(5000);
    expect(overview.outstandingRefundObligationsInr).toBe(0);
    expect(overview.netAfterRefundObligationsInr).toBe(5000);
    expect(overview.unpaidCodOrderValueInr).toBe(9150);
    expect(overview.scopeNote).toMatch(/NOT bank cash, statutory revenue, or profit/i);

    // Sales trends (daily/weekly/monthly/yearly) MUST agree with overview and exclude unpaid COD.
    const trends = await svc.getSalesTrends(['finance:read', 'analytics:financial_details'], {
      preset: 'today',
    });
    for (const granularity of ['daily', 'weekly', 'monthly', 'yearly'] as const) {
      const totalGross = trends[granularity].reduce((s, p) => s + p.grossSalesInr, 0);
      const totalDelivery = trends[granularity].reduce((s, p) => s + p.deliveryCollectedInr, 0);
      const totalNet = trends[granularity].reduce((s, p) => s + p.netRevenueInr, 0);
      expect(totalGross).toBe(5000);
      expect(totalDelivery).toBe(0);
      expect(totalNet).toBe(5000);
    }
  });

  it('QA-118/127: separates captured cancelled late-payment obligations and completed refunds cleanly', async () => {
    const financeRepo: AdminFinanceRepositoryPort = {
      loadDatasetForRange: vi.fn(async () => ({
        orders: [
          {
            orderId: 'o-paid-active',
            orderNumber: 'VDY-10',
            createdAt: new Date().toISOString(),
            createdDateIst: '2026-12-23',
            orderStatus: 'delivered',
            paymentStatus: 'paid',
            paymentMethod: 'cashfree_online',
            productSubtotalPaise: 1000000,
            productDiscountPaise: 0,
            couponDiscountPaise: 0,
            deliveryFeePaise: 0,
            packagingFeePaise: 0,
            otherFeePaise: 0,
            finalPayablePaise: 1000000,
            refundedPaise: 200000,
            taxableAmountPaise: 847458,
            cgstPaise: 76271,
            sgstPaise: 76271,
            igstPaise: 0,
            gstSnapshotVerified: true,
            items: [],
          },
          {
            orderId: 'o-cancelled-late-capture',
            orderNumber: 'VDY-11',
            createdAt: new Date().toISOString(),
            createdDateIst: '2026-12-23',
            orderStatus: 'cancelled',
            paymentStatus: 'refund_required',
            paymentMethod: 'cashfree_online',
            productSubtotalPaise: 500000,
            productDiscountPaise: 0,
            couponDiscountPaise: 0,
            deliveryFeePaise: 0,
            packagingFeePaise: 0,
            otherFeePaise: 0,
            finalPayablePaise: 500000,
            refundedPaise: 0,
            taxableAmountPaise: 423729,
            cgstPaise: 38136,
            sgstPaise: 38135,
            igstPaise: 0,
            gstSnapshotVerified: true,
            items: [],
          },
          {
            orderId: 'o-failed',
            orderNumber: 'VDY-12',
            createdAt: new Date().toISOString(),
            createdDateIst: '2026-12-23',
            orderStatus: 'failed',
            paymentStatus: 'failed',
            paymentMethod: 'cashfree_online',
            productSubtotalPaise: 700000,
            productDiscountPaise: 0,
            couponDiscountPaise: 0,
            deliveryFeePaise: 0,
            packagingFeePaise: 0,
            otherFeePaise: 0,
            finalPayablePaise: 700000,
            refundedPaise: 0,
            taxableAmountPaise: null,
            cgstPaise: null,
            sgstPaise: null,
            igstPaise: null,
            gstSnapshotVerified: false,
            items: [],
          },
        ],
        creditNotes: [],
        expenses: [],
        previousPeriodSummary: null,
      })),
    } as unknown as AdminFinanceRepositoryPort;

    const svc = new AdminFinanceService(
      financeRepo,
      { record: vi.fn() } as unknown as AdminAuditLogRepositoryPort
    );
    const overview = await svc.getOverview(['finance:read', 'analytics:financial_details'], {
      preset: 'today',
    });

    expect(overview.recordedCapturedPaymentsInr).toBe(15000);
    expect(overview.completedRefundsInr).toBe(2000);
    expect(overview.netCapturedPaymentsInr).toBe(13000);
    expect(overview.outstandingRefundObligationsInr).toBe(5000);
    expect(overview.netAfterRefundObligationsInr).toBe(8000);
    expect(overview.unpaidCodOrderValueInr).toBe(0);
  });

  it('Package A: trusts verified payment_transactions capturedPaise over mismatched order.paymentStatus', async () => {
    const financeRepo: AdminFinanceRepositoryPort = {
      loadDatasetForRange: vi.fn(async () => ({
        orders: [
          {
            orderId: 'o-mismatch-no-tx',
            orderNumber: 'VDY-M1',
            createdAt: new Date().toISOString(),
            createdDateIst: '2026-12-23',
            orderStatus: 'confirmed',
            paymentStatus: 'paid', // stale/mismatched status
            paymentMethod: 'cashfree_online',
            productSubtotalPaise: 500000,
            productDiscountPaise: 0,
            couponDiscountPaise: 0,
            deliveryFeePaise: 0,
            packagingFeePaise: 0,
            otherFeePaise: 0,
            finalPayablePaise: 500000,
            capturedPaise: 0, // NO verified payment_transactions capture
            refundedPaise: 0,
            taxableAmountPaise: 423729,
            cgstPaise: 38136,
            sgstPaise: 38135,
            igstPaise: 0,
            gstSnapshotVerified: true,
            items: [],
          },
          {
            orderId: 'o-mismatch-real-tx',
            orderNumber: 'VDY-M2',
            createdAt: new Date().toISOString(),
            createdDateIst: '2026-12-23',
            orderStatus: 'cancelled',
            paymentStatus: 'pending', // stale status, but real capture exists!
            paymentMethod: 'cashfree_online',
            productSubtotalPaise: 359800,
            productDiscountPaise: 0,
            couponDiscountPaise: 0,
            deliveryFeePaise: 0,
            packagingFeePaise: 0,
            otherFeePaise: 0,
            finalPayablePaise: 359800,
            capturedPaise: 359800, // Verified capture in payment_transactions
            refundedPaise: 0,
            taxableAmountPaise: 342667,
            cgstPaise: 8566,
            sgstPaise: 8567,
            igstPaise: 0,
            gstSnapshotVerified: true,
            items: [],
          },
          {
            orderId: 'o-full-refund-tx',
            orderNumber: 'VDY-M3',
            createdAt: new Date().toISOString(),
            createdDateIst: '2026-12-23',
            orderStatus: 'refunded',
            paymentStatus: 'refunded',
            paymentMethod: 'cashfree_online',
            productSubtotalPaise: 359800,
            productDiscountPaise: 0,
            couponDiscountPaise: 0,
            deliveryFeePaise: 0,
            packagingFeePaise: 0,
            otherFeePaise: 0,
            finalPayablePaise: 359800,
            capturedPaise: 359800,
            refundedPaise: 359800,
            taxableAmountPaise: 342667,
            cgstPaise: 8566,
            sgstPaise: 8567,
            igstPaise: 0,
            gstSnapshotVerified: true,
            items: [],
          },
        ],
        creditNotes: [],
        expenses: [],
        previousPeriodSummary: null,
      })),
    } as unknown as AdminFinanceRepositoryPort;

    const svc = new AdminFinanceService(
      financeRepo,
      { record: vi.fn() } as unknown as AdminAuditLogRepositoryPort
    );
    const overview = await svc.getOverview(['finance:read', 'analytics:financial_details'], {
      preset: '30d',
    });

    // Only VDY-M2 (3598) + VDY-M3 (3598) = 7196 actually captured; VDY-M1 (0 captured) excluded!
    expect(overview.recordedCapturedPaymentsInr).toBe(7196);
    expect(overview.completedRefundsInr).toBe(3598);
    expect(overview.netCapturedPaymentsInr).toBe(3598);
    // Only VDY-M2 (cancelled + captured 3598 + 0 refunded) is an open obligation.
    expect(overview.outstandingRefundObligationsInr).toBe(3598);
    expect(overview.netAfterRefundObligationsInr).toBe(0);
  });

  it('QA-129: suspended customer cannot obtain a new session via loginCustomer', async () => {
    const signInMock = vi.fn(async () => ({ authenticated: true, authUserId: 'auth-1' }));
    const createSessionMock = vi.fn();

    const env = {
      auth: {
        secretsConfigured: true,
        cookieSecret: 'test-cookie-secret-12345678901234567890',
        otpHashSecret: 'test-otp-secret-12345678901234567890',
        maxFailedAttempts: 5,
        lockoutSeconds: 900,
        customerSessionTtlSeconds: 3600,
      },
    } as never;

    const deps = {
      customers: {
        findByEmail: vi.fn(async () => ({
          id: 'cust-susp-1',
          authUserId: 'auth-1',
          fullName: 'Suspended User',
          email: 'susp@videya.test',
          mobile: '+919999999991',
          emailVerified: true,
          mobileVerified: true,
          status: 'suspended',
          lockedUntil: null,
        })),
        findById: vi.fn(async () => null),
        recordFailedLogin: vi.fn(),
        resetFailedLogin: vi.fn(),
      },
      identityProvider: {
        isConfigured: () => true,
        signInWithPassword: signInMock,
      },
      sessions: {
        createSession: createSessionMock,
      },
      notifications: { isConfigured: () => false },
    } as never;

    const svc = new CustomerAuthService(env, deps);
    await expect(
      svc.loginCustomer({ identifier: 'susp@videya.test', password: 'Password123!' })
    ).rejects.toMatchObject({
      statusCode: 403,
      code: 'ACCOUNT_SUSPENDED',
    });

    expect(signInMock).not.toHaveBeenCalled();
    expect(createSessionMock).not.toHaveBeenCalled();
  });
});
