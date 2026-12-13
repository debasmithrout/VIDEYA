import { randomUUID } from 'node:crypto';
import type {
  CreateDeliveryOtpChallengeInput,
  DeliveryOtpRepositoryPort,
} from '../../src/modules/delivery-otp/ports.js';
import type {
  DeliveryOtpChallengeRecord,
  DeliveryVerificationEventRecord,
} from '../../src/modules/delivery-otp/types.js';
import type {
  CreateReturnAtomicInput,
  ReturnPolicyPort,
  ReturnRepositoryPort,
} from '../../src/modules/returns/ports.js';
import { ACTIVE_NON_TERMINAL_RETURN_STATUSES } from '../../src/modules/returns/stateMachine.js';
import type {
  ReturnPolicyConfig,
  ReturnRequestRecord,
} from '../../src/modules/returns/types.js';
import type { CreateReviewInput, ReviewsRepositoryPort } from '../../src/modules/reviews/ports.js';
import type {
  ReviewReportRecord,
  StoredReviewRecord,
} from '../../src/modules/reviews/types.js';
import type { Phase6Dependencies } from '../../src/routes/index.js';
import { ConflictError, NotFoundError } from '../../src/utils/errors.js';
import { isTimestampInIstRange, toIstIsoTimestamp } from '../../src/utils/ist.js';
import type { InMemoryTestHarness } from './inMemoryAuthDeps.js';
import type { InMemoryPhase4Harness } from './inMemoryPhase4Deps.js';
import type { InMemoryPhase5Harness } from './inMemoryPhase5Deps.js';

export interface InMemoryPhase6Harness {
  deps: Phase6Dependencies;
  returnsById: Map<string, ReturnRequestRecord>;
  otpChallenges: DeliveryOtpChallengeRecord[];
  otpEvents: DeliveryVerificationEventRecord[];
  reviewsById: Map<string, StoredReviewRecord>;
  reportsById: Map<string, ReviewReportRecord>;
  sentDeliveryOtps: Array<{ orderId: string; mobile: string; otpCode: string }>;
  sentDeliveryConfirmations: Array<{ orderId: string; mobile: string; verifiedAtIst: string }>;
  setPolicyConfigured(configured: boolean, overridePolicy?: Partial<ReturnPolicyConfig>): void;
  setReversePickupConfigured(configured: boolean): void;
  setDeliveryNotificationsConfigured(configured: boolean): void;
  getReversePickupCalls(): number;
}

export function createInMemoryPhase6Harness(options: {
  auth: InMemoryTestHarness;
  phase4: InMemoryPhase4Harness;
  phase5: InMemoryPhase5Harness;
}): InMemoryPhase6Harness {
  const { auth, phase4, phase5 } = options;

  const returnsById = new Map<string, ReturnRequestRecord>();
  const otpChallenges: DeliveryOtpChallengeRecord[] = [];
  const otpEvents: DeliveryVerificationEventRecord[] = [];
  const reviewsById = new Map<string, StoredReviewRecord>();
  const reportsById = new Map<string, ReviewReportRecord>();
  const sentDeliveryOtps: InMemoryPhase6Harness['sentDeliveryOtps'] = [];
  const sentDeliveryConfirmations: InMemoryPhase6Harness['sentDeliveryConfirmations'] = [];

  let policyConfigured = true;
  let currentPolicy: ReturnPolicyConfig = {
    returnWindowDays: 30,
    nonReturnableCategories: ['accessories'],
    allowExchange: true,
    requireEvidenceForReasons: ['defective_damaged', 'wrong_item_delivered'],
    refundShippingFeeOnDefectOnly: true,
    restockEligibleGrades: ['seal_intact', 'like_new'],
    refundTimelineText: '5-7 business days after QC approval',
  };
  let reversePickupConfigured = true;
  let notificationsConfigured = true;
  let reversePickupCalls = 0;

  // Wire delivery OTP notification handlers cleanly into auth.deps.notifications
  const baseNotifications = auth.deps.notifications;
  auth.deps.notifications = {
    ...baseNotifications,
    isConfigured: () => notificationsConfigured,
    sendDeliveryOtp: async (params) => {
      sentDeliveryOtps.push({
        orderId: params.orderId,
        mobile: params.mobile,
        otpCode: params.otpCode,
      });
    },
    sendDeliveryConfirmedNotice: async (params) => {
      sentDeliveryConfirmations.push({
        orderId: params.orderId,
        mobile: params.mobile,
        verifiedAtIst: params.verifiedAtIst,
      });
    },
  };

  // Wire reverse pickup handler into shippingProvider
  const baseShipping = phase4.deps.shippingProvider;
  phase4.deps.shippingProvider = {
    ...baseShipping,
    isConfigured: () => reversePickupConfigured && baseShipping.isConfigured(),
    createReversePickup: async (input) => {
      reversePickupCalls += 1;
      const code = `AWB-RET-${String(reversePickupCalls).padStart(4, '0')}`;
      return {
        provider: 'shiprocket',
        providerPickupId: `SR-RET-${reversePickupCalls}`,
        awbCode: code,
        trackingUrl: `https://shiprocket.co/tracking/${code}`,
        courierName: input.preferredCourier ?? 'Delhivery Reverse',
        scheduledAt: toIstIsoTimestamp(),
      };
    },
  };

  // Suppress unused variable TS warning if phase5 isn't directly mutated here
  void phase5;

  const returnPolicyPort: ReturnPolicyPort = {
    isConfigured: () => policyConfigured,
    getPolicy: async () => currentPolicy,
  };

  const returnRepo: ReturnRepositoryPort = {
    isConfigured: () => true,
    createReturnWithQuantityLockAtomic: async (input: CreateReturnAtomicInput) => {
      if (input.idempotencyKey) {
        for (const r of returnsById.values()) {
          if (r.customerId === input.customerId && r.idempotencyKey === input.idempotencyKey) {
            return { record: r, replayed: true };
          }
        }
      }

      // Enforce transactional quantity check across active & Closed accepted returns on order
      for (const reqItem of input.items) {
        let alreadyCommitted = 0;
        for (const r of returnsById.values()) {
          if (r.orderId !== input.orderId) continue;
          if (r.status === 'Closed') {
            const match = r.items.find((i) => i.orderItemId === reqItem.orderItemId);
            const accepted = match ? match.restockablePassedQty + match.defectClaimPassedQty : 0;
            if (r.refund?.status === 'completed' || accepted > 0) {
              alreadyCommitted += accepted;
            }
            continue;
          }
          if (!ACTIVE_NON_TERMINAL_RETURN_STATUSES.has(r.status)) {
            continue;
          }
          const match = r.items.find((i) => i.orderItemId === reqItem.orderItemId);
          if (match) {
            alreadyCommitted +=
              r.status === 'Requested' ? match.requestedQty : match.approvedQty;
          }
        }
        if (alreadyCommitted + reqItem.requestedQty > reqItem.purchasedQty) {
          throw new ConflictError('Return quantity exceeds purchased limit.', 'RETURN_QUANTITY_EXCEEDED');
        }
      }

      const id = `ret-${randomUUID().slice(0, 8)}`;
      const now = toIstIsoTimestamp();
      const rec: ReturnRequestRecord = {
        id,
        returnNumber: input.returnNumber,
        orderId: input.orderId,
        orderNumber: input.orderNumber,
        customerId: input.customerId,
        customerName: input.customerName,
        requestType: input.requestType,
        reason: input.reason,
        customerNote: input.customerNote,
        evidenceUrls: input.evidenceUrls,
        status: 'Requested',
        rejectionReason: null,
        inspectionNote: null,
        inspectedByAdminId: null,
        restockedAtIst: null,
        idempotencyKey: input.idempotencyKey ?? null,
        items: input.items.map((it) => ({
          id: `reti-${randomUUID().slice(0, 8)}`,
          returnId: id,
          orderItemId: it.orderItemId,
          productId: it.productId,
          variantId: it.variantId,
          sku: it.sku,
          title: it.title,
          size: it.size,
          colorName: it.colorName,
          category: it.category,
          purchasedQty: it.purchasedQty,
          requestedQty: it.requestedQty,
          approvedQty: 0,
          receivedQty: 0,
          restockablePassedQty: 0,
          defectClaimPassedQty: 0,
          rejectedDamagedQty: 0,
          conditionGrade: null,
          lineTotalWithTaxPaise: it.lineTotalWithTaxPaise,
          taxableAmountPaise: it.taxableAmountPaise,
          cgstPaise: it.cgstPaise,
          sgstPaise: it.sgstPaise,
          igstPaise: it.igstPaise,
          totalTaxPaise: it.totalTaxPaise,
          requestedExchangeSize: it.requestedExchangeSize,
        })),
        timeline: [input.initialEvent],
        pickup: null,
        refund: null,
        createdAt: now,
        updatedAt: now,
      };
      returnsById.set(id, rec);
      return { record: rec, replayed: false };
    },
    findById: async (returnId) => returnsById.get(returnId) ?? null,
    findByIdForCustomer: async (returnId, customerId) => {
      const r = returnsById.get(returnId);
      return r && r.customerId === customerId ? r : null;
    },
    listByCustomerId: async (customerId) =>
      Array.from(returnsById.values()).filter((r) => r.customerId === customerId),
    listByOrderId: async (orderId) =>
      Array.from(returnsById.values()).filter((r) => r.orderId === orderId),
    findByPickupAwb: async (awbCode) =>
      Array.from(returnsById.values()).find((r) => r.pickup?.awbCode === awbCode) ?? null,
    findByRefundId: async (refundId) =>
      Array.from(returnsById.values()).find((r) => r.refund?.refundId === refundId) ?? null,
    listAdminReturns: async (filter) => {
      let items = Array.from(returnsById.values());
      if (filter.status) items = items.filter((r) => r.status === filter.status);
      if (filter.dateRange) {
        items = items.filter((r) => isTimestampInIstRange(r.createdAt, filter.dateRange!));
      }
      if (filter.search) {
        const q = filter.search.toLowerCase();
        items = items.filter(
          (r) =>
            r.returnNumber.toLowerCase().includes(q) ||
            r.orderNumber.toLowerCase().includes(q) ||
            r.customerName.toLowerCase().includes(q)
        );
      }
      const start = (filter.page - 1) * filter.limit;
      return { items: items.slice(start, start + filter.limit), total: items.length };
    },
    updateStatusAndAppendEvent: async (params) => {
      const r = returnsById.get(params.returnId);
      if (!r) throw new NotFoundError('Return not found');
      if (r.status !== params.expectedFromStatus) {
        throw new ConflictError('Return status changed concurrently.', 'CONFLICT');
      }
      r.status = params.nextStatus;
      if (params.rejectionReason !== undefined) r.rejectionReason = params.rejectionReason;
      if (params.approvedQuantitiesByItemId) {
        for (const it of r.items) {
          if (params.approvedQuantitiesByItemId[it.id] !== undefined) {
            it.approvedQty = params.approvedQuantitiesByItemId[it.id]!;
          }
        }
      }
      if (params.receivedQuantitiesByItemId) {
        for (const it of r.items) {
          if (params.receivedQuantitiesByItemId[it.id] !== undefined) {
            it.receivedQty = params.receivedQuantitiesByItemId[it.id]!;
          }
        }
      }
      r.timeline.push(params.event);
      r.updatedAt = toIstIsoTimestamp();
      return r;
    },
    recordPickupScheduled: async (params) => {
      const r = returnsById.get(params.returnId);
      if (!r) throw new NotFoundError('Return not found');
      r.pickup = {
        id: `pkp-${randomUUID().slice(0, 8)}`,
        returnId: r.id,
        ...params.pickup,
      };
      r.status = 'Pickup Scheduled';
      r.timeline.push(params.event);
      r.updatedAt = toIstIsoTimestamp();
      return r;
    },
    updatePickupStatus: async (params) => {
      const r = returnsById.get(params.returnId);
      if (!r || !r.pickup) throw new NotFoundError('Return pickup not found');
      r.pickup.status = params.pickupStatus;
      r.pickup.updatedAtIst = toIstIsoTimestamp();
      if (params.nextReturnStatus) r.status = params.nextReturnStatus;
      if (params.event) r.timeline.push(params.event);
      r.updatedAt = toIstIsoTimestamp();
      return r;
    },
    recordInspectionAtomic: async (params) => {
      const r = returnsById.get(params.returnId);
      if (!r) throw new NotFoundError('Return not found');
      r.status = params.nextStatus;
      r.inspectedByAdminId = params.inspectedByAdminId;
      r.inspectionNote = params.inspectionNote;
      for (const out of params.itemOutcomes) {
        const it = r.items.find((x) => x.id === out.returnItemId);
        if (it) {
          it.restockablePassedQty = out.restockablePassedQty;
          it.defectClaimPassedQty = out.defectClaimPassedQty;
          it.rejectedDamagedQty = out.rejectedDamagedQty;
          it.conditionGrade = out.conditionGrade;
        }
      }
      r.timeline.push(params.event);
      r.updatedAt = toIstIsoTimestamp();
      return r;
    },
    markRestockedOnceAtomic: async (params) => {
      const r = returnsById.get(params.returnId);
      if (!r) throw new NotFoundError('Return not found');
      if (r.restockedAtIst !== null) {
        return { alreadyRestocked: true, record: r };
      }
      r.restockedAtIst = params.restockedAtIst;
      r.timeline.push(params.event);
      r.updatedAt = toIstIsoTimestamp();
      return { alreadyRestocked: false, record: r };
    },
    recordRefundAtomic: async (params) => {
      const r = returnsById.get(params.returnId);
      if (!r) throw new NotFoundError('Return not found');
      r.status = params.nextReturnStatus;
      r.refund = {
        id: `rrf-${randomUUID().slice(0, 8)}`,
        returnId: r.id,
        ...params.refund,
      };
      r.timeline.push(params.event);
      r.updatedAt = toIstIsoTimestamp();
      return r;
    },
  };

  const deliveryOtpRepo: DeliveryOtpRepositoryPort = {
    isConfigured: () => true,
    createChallengeAndInvalidatePreviousAtomic: async (input: CreateDeliveryOtpChallengeInput) => {
      for (const c of otpChallenges) {
        if (c.orderId === input.orderId && (c.status === 'generated' || c.status === 'sent')) {
          c.status = 'invalidated';
        }
      }
      const challenge: DeliveryOtpChallengeRecord = {
        id: `dotp-${randomUUID().slice(0, 8)}`,
        orderId: input.orderId,
        orderNumber: input.orderNumber,
        customerId: input.customerId,
        recipientMobile: input.recipientMobile,
        codeHash: input.codeHash,
        attempts: 0,
        maxAttempts: input.maxAttempts,
        status: 'generated',
        expiresAt: input.expiresAt,
        sentAt: null,
        consumedAt: null,
        verifiedByActor: null,
        createdAt: new Date().toISOString(),
      };
      otpChallenges.push(challenge);
      return challenge;
    },
    markChallengeSent: async (challengeId, sentAt) => {
      const c = otpChallenges.find((x) => x.id === challengeId);
      if (!c) throw new NotFoundError('Delivery OTP challenge not found');
      c.status = 'sent';
      c.sentAt = sentAt;
      return c;
    },
    findLatestByOrderId: async (orderId) => {
      const matching = otpChallenges.filter((x) => x.orderId === orderId);
      return matching.length > 0 ? matching[matching.length - 1]! : null;
    },
    findActiveByOrderId: async (orderId) => {
      const matching = otpChallenges.filter(
        (x) => x.orderId === orderId && (x.status === 'generated' || x.status === 'sent')
      );
      return matching.length > 0 ? matching[matching.length - 1]! : null;
    },
    recordFailedAttemptAtomic: async (params) => {
      const c = otpChallenges.find((x) => x.id === params.challengeId);
      if (!c) throw new NotFoundError('Delivery OTP challenge not found');
      c.attempts += 1;
      if (params.nextStatus) c.status = params.nextStatus;
      otpEvents.push({ id: `dotpe-${randomUUID().slice(0, 8)}`, ...params.event });
      return { attempts: c.attempts, exhausted: c.attempts >= c.maxAttempts };
    },
    consumeChallengeAtomic: async (params) => {
      const c = otpChallenges.find((x) => x.id === params.challengeId);
      if (!c) throw new NotFoundError('Delivery OTP challenge not found');
      const order = phase4.ordersById.get(c.orderId);
      if (!order) throw new NotFoundError('Order not found');
      if (order.orderStatus !== 'shipped' && order.orderStatus !== 'out_for_delivery') {
        throw new ConflictError(
          'Order is not eligible for delivery OTP consumption.',
          'ORDER_NOT_ELIGIBLE_FOR_DELIVERY_OTP'
        );
      }
      if (c.status === 'consumed') {
        return { consumed: false, challenge: c, order: structuredClone(order) };
      }

      c.status = 'consumed';
      c.consumedAt = params.consumedAt;
      c.verifiedByActor = params.verifiedByActor;
      otpEvents.push({ id: `dotpe-${randomUUID().slice(0, 8)}`, ...params.event });

      order.orderStatus = 'delivered';
      order.deliveryOtpStatus = 'delivery_completed';
      order.deliveryOtpVerifiedAt = params.consumedAt;
      if (order.paymentMethod === 'cod' && order.paymentStatus === 'pending') {
        order.paymentStatus = 'paid';
      }
      if (params.trackingEvent) {
        order.timeline = [
          ...(order.timeline ?? []).filter((ev) => ev.key !== params.trackingEvent!.key),
          params.trackingEvent,
        ];
      }
      order.updatedAt = params.consumedAt;

      for (let i = 0; i < phase5.allShipments.length; i += 1) {
        const s = phase5.allShipments[i];
        if (s && s.orderId === order.id && s.dispatchStatus !== 'cancelled') {
          const updatedShipment = {
            ...s,
            deliveryStatus: 'delivered' as const,
            verifiedDeliveryAt: params.consumedAt,
            updatedAt: params.consumedAt,
          };
          phase5.allShipments[i] = updatedShipment;
          phase5.shipmentsByOrderId.set(order.id, updatedShipment);
        }
      }

      return { consumed: true, challenge: c, order: structuredClone(order) };
    },
  };

  const reviewsRepo: ReviewsRepositoryPort = {
    isConfigured: () => true,
    createReviewAtomic: async (input: CreateReviewInput) => {
      for (const existing of reviewsById.values()) {
        if (existing.orderItemId === input.orderItemId && !existing.withdrawnAt) {
          throw new ConflictError('Duplicate review for order item.', 'DUPLICATE_REVIEW');
        }
      }
      const id = `rev-${randomUUID().slice(0, 8)}`;
      const now = new Date().toISOString();
      const rec: StoredReviewRecord = {
        id,
        ...input,
        images: [],
        moderationStatus: 'Submitted',
        adminStatus: 'pending',
        helpfulCount: 0,
        withdrawnAt: null,
        reports: [],
        officialResponse: null,
        moderationHistory: [],
        createdAt: now,
        updatedAt: now,
      };
      reviewsById.set(id, rec);
      return rec;
    },
    findById: async (reviewId) => reviewsById.get(reviewId) ?? null,
    findByOrderItemId: async (orderItemId) =>
      Array.from(reviewsById.values()).find(
        (r) => r.orderItemId === orderItemId && !r.withdrawnAt
      ) ?? null,
    findReviewIdsByOrderItemIds: async (customerId, orderItemIds) => {
      const idSet = new Set(orderItemIds);
      const map: Record<string, string> = {};
      for (const r of reviewsById.values()) {
        if (r.customerId === customerId && !r.withdrawnAt && idSet.has(r.orderItemId)) {
          map[r.orderItemId] = r.id;
        }
      }
      return map;
    },
    listPublicPublishedByProduct: async (productId) =>
      Array.from(reviewsById.values()).filter(
        (r) => r.productId === productId && r.moderationStatus === 'Published' && !r.withdrawnAt
      ),
    listByCustomerId: async (customerId) =>
      Array.from(reviewsById.values()).filter((r) => r.customerId === customerId),
    updateCustomerReview: async (reviewId, customerId, patch) => {
      const r = reviewsById.get(reviewId);
      if (!r || r.customerId !== customerId) return null;
      Object.assign(r, patch, { updatedAt: new Date().toISOString() });
      return r;
    },
    listAllForAdmin: async () => Array.from(reviewsById.values()),
    listReports: async () => Array.from(reportsById.values()),
    findReportById: async (reportId) => reportsById.get(reportId) ?? null,
    updateAdminModeration: async (params) => {
      const r = reviewsById.get(params.reviewId);
      if (!r) throw new NotFoundError('Review not found');
      r.moderationStatus = params.moderationStatus;
      r.adminStatus = params.adminStatus;
      if (params.rejectionReason !== undefined) r.rejectionReason = params.rejectionReason ?? undefined;
      if (params.hideReason !== undefined) r.hideReason = params.hideReason ?? undefined;
      if (params.internalNote !== undefined) r.internalNote = params.internalNote ?? undefined;
      r.moderationHistory.push({ id: `rmh-${randomUUID().slice(0, 8)}`, ...params.historyEntry });
      r.updatedAt = new Date().toISOString();
      return r;
    },
    dismissReportAtomic: async (params) => {
      const rep = reportsById.get(params.reportId);
      if (!rep) throw new NotFoundError('Report not found');
      rep.status = 'dismissed';
      rep.dismissReason = params.dismissReason;
      const rev = reviewsById.get(rep.reviewId);
      if (!rev) throw new NotFoundError('Review not found');
      const hasRemainingOpen = rev.reports.some((x) => x.id !== rep.id && x.status === 'open');
      if (!hasRemainingOpen) {
        rev.adminStatus = 'published';
        rev.moderationStatus = 'Published';
      }
      rev.moderationHistory.push({ id: `rmh-${randomUUID().slice(0, 8)}`, ...params.historyEntry });
      return { report: rep, review: rev };
    },
    upsertOfficialResponse: async (params) => {
      const rev = reviewsById.get(params.reviewId);
      if (!rev) throw new NotFoundError('Review not found');
      rev.officialResponse = {
        id: rev.officialResponse?.id ?? `resp-${randomUUID().slice(0, 8)}`,
        ...params.response,
      };
      rev.moderationHistory.push({ id: `rmh-${randomUUID().slice(0, 8)}`, ...params.historyEntry });
      rev.updatedAt = new Date().toISOString();
      return rev;
    },
    softDeleteOfficialResponse: async (params) => {
      const rev = reviewsById.get(params.reviewId);
      if (!rev || !rev.officialResponse) throw new NotFoundError('Official response not found');
      rev.officialResponse.deletedAt = params.deletedAt;
      rev.moderationHistory.push({ id: `rmh-${randomUUID().slice(0, 8)}`, ...params.historyEntry });
      rev.updatedAt = new Date().toISOString();
      return rev;
    },
    addReviewMedia: async (input) => {
      const rev = reviewsById.get(input.reviewId);
      if (!rev) throw new NotFoundError('Review not found');
      const media = {
        id: `rm-${randomUUID().slice(0, 8)}`,
        publicId: input.publicId,
        url: input.url,
        alt: input.alt,
        mimeType: input.mimeType,
        sizeBytes: input.sizeBytes,
        uploadedAt: input.uploadedAt,
      };
      rev.images.push(media);
      rev.updatedAt = input.uploadedAt;
      return media;
    },
  };

  return {
    deps: {
      returnRepo,
      returnPolicyPort,
      deliveryOtpRepo,
      reviewsRepo,
    },
    returnsById,
    otpChallenges,
    otpEvents,
    reviewsById,
    reportsById,
    sentDeliveryOtps,
    sentDeliveryConfirmations,
    setPolicyConfigured: (configured, overridePolicy) => {
      policyConfigured = configured;
      if (overridePolicy) {
        currentPolicy = { ...currentPolicy, ...overridePolicy };
      }
    },
    setReversePickupConfigured: (configured) => {
      reversePickupConfigured = configured;
    },
    setDeliveryNotificationsConfigured: (configured) => {
      notificationsConfigured = configured;
    },
    getReversePickupCalls: () => reversePickupCalls,
  };
}
