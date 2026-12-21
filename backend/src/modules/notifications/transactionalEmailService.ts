import type { FastifyBaseLogger } from 'fastify';
import type { AppEnv } from '../../config/env.js';
import { ServiceUnavailableError } from '../../utils/errors.js';
import { toIstIsoTimestamp } from '../../utils/ist.js';
import type {
  CustomerRepositoryPort,
  NotificationDispatcherPort,
  TransactionalEmailPayload,
  TransactionalEmailResult,
} from '../auth/ports.js';
import type { CustomerRecord } from '../auth/types.js';
import { buildOrderInvoiceDtoForDocument, generateGstInvoicePdfBuffer } from '../orders/invoicePdf.js';
import type { OrderRepositoryPort } from '../orders/ports.js';
import { toCustomerOrderDto } from '../orders/service.js';
import type { OrderRecord } from '../orders/types.js';
import type { OutboxRepositoryPort } from '../outbox/ports.js';
import type {
  OutboxAggregateType,
  OutboxEventRecord,
  OutboxEventType,
} from '../outbox/types.js';
import type { ReturnRequestRecord } from '../returns/types.js';
import {
  isEmailTransportConfigured,
  sendTransactionalEmailViaConfiguredProvider,
} from './emailTransportRouter.js';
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
  buildPaymentConfirmedEmail,
  buildRefundStatusEmail,
  buildReturnDecisionEmail,
  buildReturnPickupEmail,
  buildReturnRequestedEmail,
  buildWelcomeEmail,
  type RenderedEmailContent,
} from './templates.js';

const DIRECT_CONSUMER_NAME = 'videya_direct_transactional_email';
const MAX_LOCAL_DEDUP_KEYS = 10_000;

export interface TransactionalEmailServiceOptions {
  env: AppEnv;
  notifications?: NotificationDispatcherPort;
  customers?: CustomerRepositoryPort;
  orderRepo?: OrderRepositoryPort;
  outboxRepo?: OutboxRepositoryPort;
  fetchImpl?: typeof fetch;
  logger?: FastifyBaseLogger;
  preferOutbox?: boolean;
  maxDirectRetries?: number;
  retryDelayMs?: number;
}

function sanitizeErrorForAlert(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err ?? 'Unknown delivery failure');
  return raw
    .replace(/re_[A-Za-z0-9_-]{8,}/g, '[REDACTED_KEY]')
    .replace(/Bearer\s+\S+/gi, 'Bearer [REDACTED]')
    .slice(0, 300);
}

/**
 * Orchestrates all VIDEYA V1.0 transactional customer and admin operational emails across Resend:
 * - Supports durable transactional outbox queueing (when migration 0011 RPC is present) with
 *   clean direct-dispatch fallback & bounded retries + `Idempotency-Key` deduplication.
 * - Generates and attaches zero-dependency PDF GST tax invoices on order/payment confirmations.
 * - Isolates all non-OTP notifications so external email errors never abort core DB commits.
 */
export class TransactionalEmailService {
  private readonly env: AppEnv;
  private readonly notifications?: NotificationDispatcherPort;
  private readonly customers?: CustomerRepositoryPort;
  private readonly orderRepo?: OrderRepositoryPort;
  private readonly outboxRepo?: OutboxRepositoryPort;
  private readonly fetchImpl?: typeof fetch;
  private readonly logger?: FastifyBaseLogger;
  private readonly preferOutbox: boolean;
  private readonly maxDirectRetries: number;
  private readonly retryDelayMs: number;
  private readonly sentDedupKeys = new Set<string>();
  private readonly deadLetterAlertsAttempted = new Set<string>();

  constructor(options: TransactionalEmailServiceOptions) {
    this.env = options.env;
    this.notifications = options.notifications;
    this.customers = options.customers;
    this.orderRepo = options.orderRepo;
    this.outboxRepo = options.outboxRepo;
    this.fetchImpl = options.fetchImpl;
    this.logger = options.logger;
    this.preferOutbox = options.preferOutbox ?? options.env.nodeEnv !== 'test';
    this.maxDirectRetries = options.maxDirectRetries ?? 2;
    this.retryDelayMs = options.retryDelayMs ?? (options.env.nodeEnv === 'test' ? 0 : 250);
  }

  public isDeliveryConfigured(): boolean {
    const portConfigured = Boolean(
      this.notifications?.isConfigured() && this.notifications?.sendTransactionalEmail
    );
    return portConfigured || isEmailTransportConfigured(this.env);
  }

  private rememberDedupKey(key: string): void {
    if (this.sentDedupKeys.size >= MAX_LOCAL_DEDUP_KEYS) {
      const oldest = this.sentDedupKeys.values().next().value;
      if (oldest) this.sentDedupKeys.delete(oldest);
    }
    this.sentDedupKeys.add(key);
  }

  private async resolveCustomerById(customerId: string): Promise<CustomerRecord | null> {
    if (!this.customers) return null;
    try {
      return await this.customers.findById(customerId);
    } catch {
      return null;
    }
  }

  private buildInvoiceAttachmentSafely(order: OrderRecord): {
    attachment?: { filename: string; contentBase64: string; contentType: string };
  } {
    try {
      const { invoice, provisional } = buildOrderInvoiceDtoForDocument(order);
      const pdfBuffer = generateGstInvoicePdfBuffer(invoice, {
        supportEmail: this.env.notifications.supportEmail,
        paymentMethodLabel:
          order.paymentMethod === 'cashfree_online'
            ? 'Online Payment (Cashfree)'
            : 'Cash on Delivery (COD)',
        paymentStatusLabel: order.paymentStatus.toUpperCase(),
        provisional,
      });
      return {
        attachment: {
          filename: `VIDEYA-Invoice-${invoice.invoiceNumber}.pdf`,
          contentBase64: pdfBuffer.toString('base64'),
          contentType: 'application/pdf',
        },
      };
    } catch (err) {
      this.logger?.warn(
        { orderId: order.id, err: sanitizeErrorForAlert(err) },
        'Failed to generate GST invoice PDF attachment; proceeding with email body only'
      );
      return {};
    }
  }

  private async dispatchViaPortOrResend(
    payload: TransactionalEmailPayload
  ): Promise<TransactionalEmailResult> {
    const enriched: TransactionalEmailPayload = {
      ...payload,
      replyTo: payload.replyTo ?? this.env.notifications.supportEmail,
    };

    if (this.notifications?.isConfigured() && this.notifications?.sendTransactionalEmail) {
      return this.notifications.sendTransactionalEmail(enriched);
    }

    if (isEmailTransportConfigured(this.env)) {
      return sendTransactionalEmailViaConfiguredProvider(this.env, enriched, {
        fetchImpl: this.fetchImpl,
        logger: this.logger,
      });
    }

    throw new ServiceUnavailableError(
      'Transactional email provider is not configured.',
      'NOTIFICATION_SERVICE_UNCONFIGURED'
    );
  }

  private async hasDurableReceipt(dedupKey: string): Promise<boolean> {
    if (!this.outboxRepo?.isConfigured()) return false;
    try {
      return await this.outboxRepo.hasConsumerReceipt(DIRECT_CONSUMER_NAME, dedupKey);
    } catch {
      return false;
    }
  }

  private async recordDurableReceipt(dedupKey: string, providerRef: string | null): Promise<void> {
    if (!this.outboxRepo?.isConfigured()) return;
    await this.outboxRepo
      .recordConsumerReceipt({
        consumerName: DIRECT_CONSUMER_NAME,
        dedupKey,
        providerRef,
      })
      .catch(() => undefined);
  }

  private async sleepIfNeeded(): Promise<void> {
    if (this.retryDelayMs <= 0) return;
    await new Promise((resolve) => setTimeout(resolve, this.retryDelayMs));
  }

  /**
   * Sends a transactional email directly with idempotency suppression and bounded retries.
   * Never throws; logs sanitized failures and alerts OPS_ALERT_EMAIL when retries exhaust.
   */
  public async sendDirectSafely(params: {
    eventType: OutboxEventType | 'email_verification_otp' | 'admin_failed_email_alert';
    aggregateId: string;
    dedupKey: string;
    to: string | null | undefined;
    rendered: RenderedEmailContent;
    attachments?: TransactionalEmailPayload['attachments'];
    tags?: TransactionalEmailPayload['tags'];
    skipOpsAlertOnFailure?: boolean;
  }): Promise<TransactionalEmailResult> {
    const recipient = params.to?.trim();
    if (!recipient) {
      return { provider: 'resend', messageId: null, delivered: false };
    }

    if (this.sentDedupKeys.has(params.dedupKey) || (await this.hasDurableReceipt(params.dedupKey))) {
      this.rememberDedupKey(params.dedupKey);
      return { provider: 'resend', messageId: null, delivered: false, deduplicated: true };
    }

    const totalAttempts = 1 + Math.max(0, this.maxDirectRetries);
    let lastError: unknown;

    for (let attempt = 1; attempt <= totalAttempts; attempt += 1) {
      try {
        const res = await this.dispatchViaPortOrResend({
          to: recipient,
          subject: params.rendered.subject,
          html: params.rendered.html,
          text: params.rendered.text,
          replyTo: this.env.notifications.supportEmail,
          idempotencyKey: params.dedupKey,
          attachments: params.attachments,
          tags: params.tags ?? [
            { name: 'event', value: params.eventType },
            { name: 'env', value: this.env.nodeEnv },
          ],
        });

        this.rememberDedupKey(params.dedupKey);
        await this.recordDurableReceipt(params.dedupKey, res.messageId);
        return res;
      } catch (err) {
        lastError = err;
        const errCode =
          typeof err === 'object' && err !== null && 'code' in err ? String(err.code) : '';
        if (errCode === 'NOTIFICATION_SERVICE_UNCONFIGURED' || errCode === 'VALIDATION_ERROR') {
          break;
        }
        if (attempt < totalAttempts) {
          await this.sleepIfNeeded();
        }
      }
    }

    const sanitizedError = sanitizeErrorForAlert(lastError);
    this.logger?.error(
      {
        eventType: params.eventType,
        aggregateId: params.aggregateId,
        dedupKey: params.dedupKey,
        error: sanitizedError,
      },
      'Transactional email delivery failed safely without aborting caller workflow'
    );

    const isUnconfigured =
      lastError instanceof ServiceUnavailableError &&
      lastError.code === 'NOTIFICATION_SERVICE_UNCONFIGURED';

    if (
      !isUnconfigured &&
      !params.skipOpsAlertOnFailure &&
      params.eventType !== 'admin_failed_email_alert'
    ) {
      await this.notifyFailedEmailDeadLetter({
        eventType: params.eventType,
        aggregateId: params.aggregateId,
        dedupKey: params.dedupKey,
        attempts: totalAttempts,
        errorMessage: sanitizedError,
      });
    }

    return { provider: 'resend', messageId: null, delivered: false };
  }

  /**
   * Attempts durable PostgreSQL outbox enqueueing when configured & enabled; otherwise falls
   * back seamlessly to direct idempotent Resend delivery without failing the caller.
   */
  private async enqueueOrSendDirectly(params: {
    aggregateType: OutboxAggregateType;
    aggregateId: string;
    eventType: OutboxEventType;
    dedupKey: string;
    payload: Record<string, unknown>;
    directSend: () => Promise<TransactionalEmailResult>;
  }): Promise<void> {
    if (this.sentDedupKeys.has(params.dedupKey)) {
      return;
    }

    if (this.preferOutbox && this.outboxRepo?.isConfigured() && this.outboxRepo.enqueueEvent) {
      try {
        const queued = await this.outboxRepo.enqueueEvent({
          aggregateType: params.aggregateType,
          aggregateId: params.aggregateId,
          eventType: params.eventType,
          dedupKey: params.dedupKey,
          payload: params.payload,
        });
        if (queued.enqueued || queued.deduplicated) {
          this.rememberDedupKey(params.dedupKey);
          return;
        }
      } catch (err) {
        this.logger?.warn(
          {
            eventType: params.eventType,
            dedupKey: params.dedupKey,
            err: sanitizeErrorForAlert(err),
          },
          'Outbox enqueue failed; falling back cleanly to direct Resend dispatch'
        );
      }
    }

    await params.directSend();
  }

  // ---- Customer & Admin Auth / Security Workflows ----

  public async notifyCustomerWelcome(customer: CustomerRecord): Promise<void> {
    const dedupKey = `welcome:${customer.id}`;
    const rendered = buildWelcomeEmail({
      fullName: customer.fullName,
      accountUrl: `${this.env.notifications.customerAppUrl}/account`,
      supportEmail: this.env.notifications.supportEmail,
    });

    await this.enqueueOrSendDirectly({
      aggregateType: 'customer',
      aggregateId: customer.id,
      eventType: 'customer_welcome',
      dedupKey,
      payload: { customerId: customer.id, email: customer.email, fullName: customer.fullName },
      directSend: () =>
        this.sendDirectSafely({
          eventType: 'customer_welcome',
          aggregateId: customer.id,
          dedupKey,
          to: customer.email,
          rendered,
        }),
    });
  }

  public async notifyEmailChangeVerificationOtp(params: {
    customer: CustomerRecord;
    newEmail: string;
    otpCode: string;
    expiresInMinutes: number;
  }): Promise<void> {
    const dedupKey = `email-verify:${params.customer.id}:${params.newEmail.toLowerCase()}:${Date.now()}`;
    const rendered = buildEmailVerificationOtpEmail({
      fullName: params.customer.fullName,
      otpCode: params.otpCode,
      expiresInMinutes: params.expiresInMinutes,
      supportEmail: this.env.notifications.supportEmail,
      isEmailUpdate: true,
    });

    await this.sendDirectSafely({
      eventType: 'email_verification_otp',
      aggregateId: params.customer.id,
      dedupKey,
      to: params.newEmail,
      rendered,
    });
  }

  public async notifyPasswordChanged(params: {
    portal: 'customer' | 'admin';
    actorId: string;
    email: string;
    recipientName: string;
    occurredAtIso?: string;
  }): Promise<void> {
    const occurredAtIso = params.occurredAtIso ?? toIstIsoTimestamp();
    const dedupKey = `pwd-changed:${params.portal}:${params.actorId}:${occurredAtIso}`;
    const loginUrl =
      params.portal === 'admin'
        ? `${this.env.notifications.adminAppUrl}/login`
        : `${this.env.notifications.customerAppUrl}/auth`;
    const rendered = buildPasswordChangedEmail({
      portal: params.portal,
      recipientName: params.recipientName,
      changedAtIso: occurredAtIso,
      loginUrl,
      supportEmail: this.env.notifications.supportEmail,
    });
    const eventType: OutboxEventType =
      params.portal === 'admin' ? 'admin_password_changed' : 'customer_password_changed';

    await this.enqueueOrSendDirectly({
      aggregateType: 'customer',
      aggregateId: params.actorId,
      eventType,
      dedupKey,
      payload: {
        portal: params.portal,
        actorId: params.actorId,
        email: params.email,
        recipientName: params.recipientName,
        occurredAtIso,
      },
      directSend: () =>
        this.sendDirectSafely({
          eventType,
          aggregateId: params.actorId,
          dedupKey,
          to: params.email,
          rendered,
        }),
    });
  }

  public async notifySecurityAlert(params: {
    portal: 'customer' | 'admin';
    actorId: string;
    recipientEmail: string;
    recipientName: string;
    alertTitle: string;
    alertDescription: string;
    category: 'account_lockout' | 'staff_deactivated';
    dedupKey: string;
  }): Promise<void> {
    const occurredAtIso = toIstIsoTimestamp();
    const userRendered = buildAccountSecurityAlertEmail({
      recipientName: params.recipientName,
      portal: params.portal,
      alertTitle: params.alertTitle,
      alertDescription: params.alertDescription,
      occurredAtIso,
      supportEmail: this.env.notifications.supportEmail,
    });

    await this.enqueueOrSendDirectly({
      aggregateType: 'customer',
      aggregateId: params.actorId,
      eventType: 'account_security_alert',
      dedupKey: params.dedupKey,
      payload: {
        portal: params.portal,
        actorId: params.actorId,
        recipientEmail: params.recipientEmail,
        recipientName: params.recipientName,
        alertTitle: params.alertTitle,
        alertDescription: params.alertDescription,
        occurredAtIso,
      },
      directSend: () =>
        this.sendDirectSafely({
          eventType: 'account_security_alert',
          aggregateId: params.actorId,
          dedupKey: params.dedupKey,
          to: params.recipientEmail,
          rendered: userRendered,
        }),
    });

    if (this.env.notifications.opsAlertEmail) {
      const opsDedup = `ops-sec:${params.dedupKey}`;
      const opsRendered = buildAdminOperationalSecurityAlertEmail({
        category: params.category,
        title: `${params.alertTitle} (${params.portal})`,
        summary: params.alertDescription,
        details: [
          { label: 'Portal', value: params.portal },
          { label: 'Account ID', value: params.actorId },
          { label: 'Occurred At (IST)', value: occurredAtIso },
        ],
        adminUrl: `${this.env.notifications.adminAppUrl}/staff`,
        supportEmail: this.env.notifications.supportEmail,
      });

      await this.sendDirectSafely({
        eventType: 'admin_operational_security_alert',
        aggregateId: params.actorId,
        dedupKey: opsDedup,
        to: this.env.notifications.opsAlertEmail,
        rendered: opsRendered,
      });
    }
  }

  // ---- Orders, Invoices, Shipping & Delivery Workflows ----

  public async notifyOrderConfirmedWithInvoice(params: {
    order: OrderRecord;
    customer?: CustomerRecord | null;
    isPaymentConfirmation?: boolean;
    dedupKeyOverride?: string;
  }): Promise<{ providerRef: string | null }> {
    const { order } = params;
    const customer = params.customer ?? (await this.resolveCustomerById(order.customerId));
    const dedupKey = params.dedupKeyOverride ?? `order_confirmed:${order.id}`;

    let providerRef: string | null = null;
    if (customer?.email) {
      const dto = toCustomerOrderDto(order);
      const { attachment } = this.buildInvoiceAttachmentSafely(order);
      const rendered = buildOrderConfirmedEmail({
        order: dto,
        customerName: customer.fullName || order.shippingAddress.fullName,
        orderDetailUrl: `${this.env.notifications.customerAppUrl}/account/orders/${order.id}`,
        supportEmail: this.env.notifications.supportEmail,
        hasPdfAttachment: Boolean(attachment),
        isPaymentConfirmation: params.isPaymentConfirmation,
      });

      const res = await this.sendDirectSafely({
        eventType: 'order_confirmed',
        aggregateId: order.id,
        dedupKey,
        to: customer.email,
        rendered,
        attachments: attachment ? [attachment] : undefined,
      });
      providerRef = res.messageId;
    }

    await this.notifyAdminNewOrder(order);
    return { providerRef };
  }

  public async notifyPaymentConfirmed(params: {
    order: OrderRecord;
    paymentRef: string;
    amountPaise: number;
  }): Promise<void> {
    const customer = await this.resolveCustomerById(params.order.customerId);
    if (!customer?.email) return;

    const dedupKey = `payment-confirmed:${params.order.id}:${params.paymentRef}`;
    const { attachment } = this.buildInvoiceAttachmentSafely(params.order);
    const rendered = buildPaymentConfirmedEmail({
      orderNumber: params.order.orderNumber,
      customerName: customer.fullName || params.order.shippingAddress.fullName,
      paymentRef: params.paymentRef,
      amountPaise: params.amountPaise,
      invoiceNumber: params.order.invoiceNumber,
      orderDetailUrl: `${this.env.notifications.customerAppUrl}/account/orders/${params.order.id}`,
      supportEmail: this.env.notifications.supportEmail,
      hasPdfAttachment: Boolean(attachment),
    });

    await this.sendDirectSafely({
      eventType: 'payment_confirmed',
      aggregateId: params.order.id,
      dedupKey,
      to: customer.email,
      rendered,
      attachments: attachment ? [attachment] : undefined,
    });
  }

  public async notifyOrderCancelled(params: {
    order: OrderRecord;
    cancelledBy: string;
    reason: string;
    customer?: CustomerRecord | null;
  }): Promise<void> {
    const customer = params.customer ?? (await this.resolveCustomerById(params.order.customerId));
    if (!customer?.email) return;

    const dedupKey = `order-cancelled:${params.order.id}`;
    const rendered = buildOrderCancelledEmail({
      orderNumber: params.order.orderNumber,
      customerName: customer.fullName || params.order.shippingAddress.fullName,
      cancelledBy: params.cancelledBy,
      reason: params.reason,
      wasPrepaid:
        params.order.paymentMethod === 'cashfree_online' &&
        (params.order.paymentStatus === 'paid' || params.order.paymentStatus === 'refund_required'),
      totalInr: params.order.billing.finalPayableInr,
      orderDetailUrl: `${this.env.notifications.customerAppUrl}/account/orders/${params.order.id}`,
      supportEmail: this.env.notifications.supportEmail,
    });

    await this.enqueueOrSendDirectly({
      aggregateType: 'order',
      aggregateId: params.order.id,
      eventType: 'order_cancelled',
      dedupKey,
      payload: {
        orderId: params.order.id,
        orderNumber: params.order.orderNumber,
        email: customer.email,
        customerName: customer.fullName || params.order.shippingAddress.fullName,
        cancelledBy: params.cancelledBy,
        reason: params.reason,
        wasPrepaid:
          params.order.paymentMethod === 'cashfree_online' &&
          (params.order.paymentStatus === 'paid' ||
            params.order.paymentStatus === 'refund_required'),
        totalInr: params.order.billing.finalPayableInr,
      },
      directSend: () =>
        this.sendDirectSafely({
          eventType: 'order_cancelled',
          aggregateId: params.order.id,
          dedupKey,
          to: customer.email,
          rendered,
        }),
    });
  }

  public async notifyOrderShipmentMilestone(params: {
    order: OrderRecord;
    milestone: 'packed' | 'shipped' | 'out_for_delivery';
    courierName?: string | null;
    awbCode?: string | null;
    trackingUrl?: string | null;
    location?: string | null;
  }): Promise<void> {
    const customer = await this.resolveCustomerById(params.order.customerId);
    if (!customer?.email) return;

    const awb = params.awbCode ?? params.order.trackingNumber ?? null;
    const courier = params.courierName ?? params.order.courierName ?? null;
    const dedupKey = `shipment-status:${params.order.id}:${params.milestone}:${awb ?? 'none'}`;
    const orderDetailUrl = `${this.env.notifications.customerAppUrl}/account/orders/${params.order.id}`;

    const rendered =
      params.milestone === 'out_for_delivery'
        ? buildOrderOutForDeliveryEmail({
            orderNumber: params.order.orderNumber,
            customerName: customer.fullName || params.order.shippingAddress.fullName,
            courierName: courier,
            awbCode: awb,
            location: params.location,
            orderDetailUrl,
            supportEmail: this.env.notifications.supportEmail,
          })
        : buildOrderPackedOrShippedEmail({
            orderNumber: params.order.orderNumber,
            customerName: customer.fullName || params.order.shippingAddress.fullName,
            milestone: params.milestone,
            courierName: courier,
            awbCode: awb,
            trackingUrl: params.trackingUrl,
            orderDetailUrl,
            supportEmail: this.env.notifications.supportEmail,
          });

    const eventType: OutboxEventType =
      params.milestone === 'out_for_delivery' ? 'order_out_for_delivery' : 'order_packed_shipped';

    await this.enqueueOrSendDirectly({
      aggregateType: 'shipment',
      aggregateId: params.order.id,
      eventType,
      dedupKey,
      payload: {
        orderId: params.order.id,
        orderNumber: params.order.orderNumber,
        email: customer.email,
        customerName: customer.fullName || params.order.shippingAddress.fullName,
        milestone: params.milestone,
        courierName: courier,
        awbCode: awb,
        trackingUrl: params.trackingUrl ?? null,
        location: params.location ?? null,
      },
      directSend: () =>
        this.sendDirectSafely({
          eventType,
          aggregateId: params.order.id,
          dedupKey,
          to: customer.email,
          rendered,
        }),
    });
  }

  public async notifyOrderDelivered(params: {
    order: OrderRecord;
    verifiedAtIst: string;
  }): Promise<void> {
    const customer = await this.resolveCustomerById(params.order.customerId);
    if (!customer?.email) return;

    const dedupKey = `order-delivered:${params.order.id}`;
    const rendered = buildOrderDeliveredEmail({
      orderNumber: params.order.orderNumber,
      customerName: customer.fullName || params.order.shippingAddress.fullName,
      verifiedAtIst: params.verifiedAtIst,
      orderDetailUrl: `${this.env.notifications.customerAppUrl}/account/orders/${params.order.id}`,
      supportEmail: this.env.notifications.supportEmail,
    });

    await this.enqueueOrSendDirectly({
      aggregateType: 'order',
      aggregateId: params.order.id,
      eventType: 'order_delivered',
      dedupKey,
      payload: {
        orderId: params.order.id,
        orderNumber: params.order.orderNumber,
        email: customer.email,
        customerName: customer.fullName || params.order.shippingAddress.fullName,
        verifiedAtIst: params.verifiedAtIst,
      },
      directSend: () =>
        this.sendDirectSafely({
          eventType: 'order_delivered',
          aggregateId: params.order.id,
          dedupKey,
          to: customer.email,
          rendered,
        }),
    });
  }

  // ---- Returns & Refunds Workflows ----

  public async notifyReturnRequested(params: {
    returnRequest: ReturnRequestRecord;
    customer: CustomerRecord;
  }): Promise<void> {
    if (!params.customer.email) return;
    const dedupKey = `return-requested:${params.returnRequest.id}`;
    const rendered = buildReturnRequestedEmail({
      returnRequest: params.returnRequest,
      customerName: params.customer.fullName,
      returnsUrl: `${this.env.notifications.customerAppUrl}/account/orders/${params.returnRequest.orderId}`,
      supportEmail: this.env.notifications.supportEmail,
    });

    await this.enqueueOrSendDirectly({
      aggregateType: 'return',
      aggregateId: params.returnRequest.id,
      eventType: 'return_requested',
      dedupKey,
      payload: {
        returnId: params.returnRequest.id,
        returnNumber: params.returnRequest.returnNumber,
        orderId: params.returnRequest.orderId,
        orderNumber: params.returnRequest.orderNumber,
        email: params.customer.email,
        customerName: params.customer.fullName,
        reason: params.returnRequest.reason,
        returnRequest: params.returnRequest,
      },
      directSend: () =>
        this.sendDirectSafely({
          eventType: 'return_requested',
          aggregateId: params.returnRequest.id,
          dedupKey,
          to: params.customer.email,
          rendered,
        }),
    });
  }

  public async notifyReturnDecision(params: {
    returnRequest: ReturnRequestRecord;
    decision: 'Approved' | 'Rejected';
    reason?: string;
  }): Promise<void> {
    const customer = await this.resolveCustomerById(params.returnRequest.customerId);
    if (!customer?.email) return;

    const dedupKey = `return-decision:${params.returnRequest.id}:${params.decision}`;
    const rendered = buildReturnDecisionEmail({
      returnNumber: params.returnRequest.returnNumber,
      orderNumber: params.returnRequest.orderNumber,
      customerName: customer.fullName || params.returnRequest.customerName,
      decision: params.decision,
      reason: params.reason,
      returnsUrl: `${this.env.notifications.customerAppUrl}/account/orders/${params.returnRequest.orderId}`,
      supportEmail: this.env.notifications.supportEmail,
    });

    await this.enqueueOrSendDirectly({
      aggregateType: 'return',
      aggregateId: params.returnRequest.id,
      eventType: 'return_decision',
      dedupKey,
      payload: {
        returnId: params.returnRequest.id,
        returnNumber: params.returnRequest.returnNumber,
        orderId: params.returnRequest.orderId,
        orderNumber: params.returnRequest.orderNumber,
        email: customer.email,
        customerName: customer.fullName || params.returnRequest.customerName,
        decision: params.decision,
        reason: params.reason ?? null,
      },
      directSend: () =>
        this.sendDirectSafely({
          eventType: 'return_decision',
          aggregateId: params.returnRequest.id,
          dedupKey,
          to: customer.email,
          rendered,
        }),
    });
  }

  public async notifyReturnPickup(params: {
    returnRequest: ReturnRequestRecord;
    courierName: string;
    awbCode: string;
    status: string;
    note?: string;
  }): Promise<void> {
    const customer = await this.resolveCustomerById(params.returnRequest.customerId);
    if (!customer?.email) return;

    const dedupKey = `return-pickup:${params.returnRequest.id}:${params.status}:${params.awbCode}`;
    const rendered = buildReturnPickupEmail({
      returnNumber: params.returnRequest.returnNumber,
      orderNumber: params.returnRequest.orderNumber,
      customerName: customer.fullName || params.returnRequest.customerName,
      courierName: params.courierName,
      awbCode: params.awbCode,
      status: params.status,
      note: params.note,
      returnsUrl: `${this.env.notifications.customerAppUrl}/account/orders/${params.returnRequest.orderId}`,
      supportEmail: this.env.notifications.supportEmail,
    });

    await this.enqueueOrSendDirectly({
      aggregateType: 'return',
      aggregateId: params.returnRequest.id,
      eventType: 'return_pickup_update',
      dedupKey,
      payload: {
        returnId: params.returnRequest.id,
        returnNumber: params.returnRequest.returnNumber,
        orderId: params.returnRequest.orderId,
        orderNumber: params.returnRequest.orderNumber,
        email: customer.email,
        customerName: customer.fullName || params.returnRequest.customerName,
        courierName: params.courierName,
        awbCode: params.awbCode,
        status: params.status,
        note: params.note ?? null,
      },
      directSend: () =>
        this.sendDirectSafely({
          eventType: 'return_pickup_update',
          aggregateId: params.returnRequest.id,
          dedupKey,
          to: customer.email,
          rendered,
        }),
    });
  }

  public async notifyRefundStatus(params: {
    stage: 'initiated' | 'completed';
    order: OrderRecord;
    returnNumber?: string | null;
    refundId: string;
    cfRefundId?: string | null;
    amountPaise: number;
    settledAtIst?: string;
  }): Promise<void> {
    const customer = await this.resolveCustomerById(params.order.customerId);
    if (!customer?.email) return;

    const dedupKey = `refund-${params.stage}:${params.refundId}`;
    const rendered = buildRefundStatusEmail({
      stage: params.stage,
      orderNumber: params.order.orderNumber,
      returnNumber: params.returnNumber,
      customerName: customer.fullName || params.order.shippingAddress.fullName,
      refundId: params.refundId,
      cfRefundId: params.cfRefundId,
      amountPaise: params.amountPaise,
      settledAtIst: params.settledAtIst,
      orderDetailUrl: `${this.env.notifications.customerAppUrl}/account/orders/${params.order.id}`,
      supportEmail: this.env.notifications.supportEmail,
    });
    const eventType: OutboxEventType =
      params.stage === 'completed' ? 'refund_completed' : 'refund_initiated';

    await this.enqueueOrSendDirectly({
      aggregateType: 'payment',
      aggregateId: params.order.id,
      eventType,
      dedupKey,
      payload: {
        stage: params.stage,
        orderId: params.order.id,
        orderNumber: params.order.orderNumber,
        returnNumber: params.returnNumber ?? null,
        email: customer.email,
        customerName: customer.fullName || params.order.shippingAddress.fullName,
        refundId: params.refundId,
        cfRefundId: params.cfRefundId ?? null,
        amountPaise: params.amountPaise,
        settledAtIst: params.settledAtIst ?? null,
      },
      directSend: () =>
        this.sendDirectSafely({
          eventType,
          aggregateId: params.order.id,
          dedupKey,
          to: customer.email,
          rendered,
        }),
    });
  }

  // ---- Admin Operational & Dead-Letter Alerts ----

  public async notifyAdminNewOrder(order: OrderRecord): Promise<void> {
    const opsEmail = this.env.notifications.opsAlertEmail;
    if (!opsEmail) return;

    const dedupKey = `admin-new-order:${order.id}`;
    const itemCount = order.items.reduce((sum, it) => sum + it.quantity, 0);
    const rendered = buildAdminNewOrderAlertEmail({
      orderNumber: order.orderNumber,
      paymentMethod:
        order.paymentMethod === 'cashfree_online'
          ? 'Cashfree Online'
          : 'Cash on Delivery (COD)',
      paymentStatus: order.paymentStatus,
      totalInr: order.billing.finalPayableInr,
      itemCount,
      adminOrdersUrl: `${this.env.notifications.adminAppUrl}/orders`,
      supportEmail: this.env.notifications.supportEmail,
    });

    await this.sendDirectSafely({
      eventType: 'admin_new_order_alert',
      aggregateId: order.id,
      dedupKey,
      to: opsEmail,
      rendered,
    });
  }

  public async notifyAdminLowStock(params: {
    variantId: string;
    sku: string;
    stockQty: number;
    lowStockThreshold: number;
  }): Promise<void> {
    const opsEmail = this.env.notifications.opsAlertEmail;
    if (!opsEmail || params.stockQty > params.lowStockThreshold) return;

    const dedupKey = `ops-low-stock:${params.variantId}:${params.stockQty}`;
    const rendered = buildAdminOperationalSecurityAlertEmail({
      category: 'low_stock',
      title: `Low Stock Alert — ${params.sku}`,
      summary: `SKU ${params.sku} dropped to ${params.stockQty} unit(s), at or below threshold (${params.lowStockThreshold}).`,
      details: [
        { label: 'Variant ID', value: params.variantId },
        { label: 'SKU', value: params.sku },
        { label: 'Current Stock', value: String(params.stockQty) },
        { label: 'Low Stock Threshold', value: String(params.lowStockThreshold) },
      ],
      adminUrl: `${this.env.notifications.adminAppUrl}/inventory`,
      supportEmail: this.env.notifications.supportEmail,
    });

    await this.sendDirectSafely({
      eventType: 'admin_operational_security_alert',
      aggregateId: params.variantId,
      dedupKey,
      to: opsEmail,
      rendered,
    });
  }

  public async notifyAdminRtoAlert(params: {
    order: OrderRecord;
    awbCode: string;
    location?: string | null;
  }): Promise<void> {
    const opsEmail = this.env.notifications.opsAlertEmail;
    if (!opsEmail) return;

    const dedupKey = `ops-rto:${params.order.id}:${params.awbCode}`;
    const rendered = buildAdminOperationalSecurityAlertEmail({
      category: 'shiprocket_rto',
      title: `Shiprocket RTO Alert — ${params.order.orderNumber}`,
      summary: `Shipment AWB ${params.awbCode} reported Return-to-Origin (RTO) for order ${params.order.orderNumber}.`,
      details: [
        { label: 'Order Number', value: params.order.orderNumber },
        { label: 'AWB Code', value: params.awbCode },
        { label: 'Payment Method', value: params.order.paymentMethod },
        ...(params.location ? [{ label: 'Hub / Location', value: params.location }] : []),
      ],
      adminUrl: `${this.env.notifications.adminAppUrl}/orders`,
      supportEmail: this.env.notifications.supportEmail,
    });

    await this.sendDirectSafely({
      eventType: 'admin_operational_security_alert',
      aggregateId: params.order.id,
      dedupKey,
      to: opsEmail,
      rendered,
    });
  }

  public async notifyFailedEmailDeadLetter(params: {
    eventId?: string;
    eventType: string;
    aggregateId: string;
    dedupKey: string;
    attempts: number;
    errorMessage: string;
  }): Promise<void> {
    // Anti-recursion guard: never fire alert for failed alert itself
    if (params.eventType === 'admin_failed_email_alert') {
      this.logger?.error(
        { eventType: params.eventType, dedupKey: params.dedupKey },
        'Suppressing recursive failed-email alert notification'
      );
      return;
    }

    const opsEmail = this.env.notifications.opsAlertEmail;
    if (!opsEmail) return;

    const alertDedup = `failed-email-alert:${params.dedupKey}`;
    if (this.deadLetterAlertsAttempted.has(alertDedup)) {
      return;
    }
    this.deadLetterAlertsAttempted.add(alertDedup);

    const rendered = buildAdminFailedEmailAlertEmail({
      eventId: params.eventId,
      eventType: params.eventType,
      aggregateId: params.aggregateId,
      dedupKey: params.dedupKey,
      attempts: params.attempts,
      sanitizedError: sanitizeErrorForAlert(params.errorMessage),
      adminDashboardUrl: `${this.env.notifications.adminAppUrl}/`,
      supportEmail: this.env.notifications.supportEmail,
    });

    await this.sendDirectSafely({
      eventType: 'admin_failed_email_alert',
      aggregateId: params.aggregateId,
      dedupKey: alertDedup,
      to: opsEmail,
      rendered,
      skipOpsAlertOnFailure: true,
    });
  }

  /**
   * Executes a queued `OutboxEventRecord` cleanly from `OutboxRelayWorker`, throwing operational
   * delivery errors (`ServiceUnavailableError` / HTTP failure) so the outbox lease retries/defers.
   */
  public async handleOutboxEvent(event: OutboxEventRecord): Promise<{ providerRef?: string | null }> {
    const p = event.payload;

    if (event.eventType === 'order_confirmed') {
      const orderId = String(p.orderId ?? event.aggregateId);
      const order = this.orderRepo?.isConfigured()
        ? await this.orderRepo.findByIdInternal(orderId).catch(() => null)
        : null;

      if (order) {
        const customer = await this.resolveCustomerById(order.customerId);
        if (!customer?.email) {
          throw new ServiceUnavailableError(
            'Customer email unavailable for order confirmation.',
            'NOTIFICATION_SERVICE_UNCONFIGURED'
          );
        }
        const dto = toCustomerOrderDto(order);
        const { attachment } = this.buildInvoiceAttachmentSafely(order);
        const rendered = buildOrderConfirmedEmail({
          order: dto,
          customerName: customer.fullName || order.shippingAddress.fullName,
          orderDetailUrl: `${this.env.notifications.customerAppUrl}/account/orders/${order.id}`,
          supportEmail: this.env.notifications.supportEmail,
          hasPdfAttachment: Boolean(attachment),
          isPaymentConfirmation: order.paymentMethod === 'cashfree_online',
        });

        const res = await this.dispatchViaPortOrResend({
          to: customer.email,
          subject: rendered.subject,
          html: rendered.html,
          text: rendered.text,
          replyTo: this.env.notifications.supportEmail,
          idempotencyKey: event.dedupKey,
          attachments: attachment ? [attachment] : undefined,
          tags: [{ name: 'event', value: 'order_confirmed' }],
        });

        await this.notifyAdminNewOrder(order).catch(() => undefined);
        return { providerRef: res.messageId };
      }

      if (this.notifications?.sendOrderConfirmedNotice && this.notifications.isConfigured()) {
        const res = await this.notifications.sendOrderConfirmedNotice({
          orderId,
          orderNumber: String(p.orderNumber ?? ''),
          customerId: String(p.customerId ?? ''),
          invoiceNumber: p.invoiceNumber ? String(p.invoiceNumber) : null,
          amountPaise: Number(p.amountPaise ?? 0),
          idempotencyKey: event.dedupKey,
        });
        return { providerRef: res && 'providerRef' in res ? (res.providerRef ?? null) : null };
      }

      throw new ServiceUnavailableError(
        'Order or Resend configuration unavailable for outbox order confirmation.',
        'NOTIFICATION_SERVICE_UNCONFIGURED'
      );
    }

    if (
      event.eventType === 'order_refund_required' ||
      event.eventType === 'duplicate_payment_refund_required'
    ) {
      if (this.notifications?.sendOrderRefundRequiredNotice && this.notifications.isConfigured()) {
        const res = await this.notifications.sendOrderRefundRequiredNotice({
          orderId: String(p.orderId ?? event.aggregateId),
          orderNumber: String(p.orderNumber ?? ''),
          customerId: String(p.customerId ?? ''),
          gatewayOrderRef: String(p.gatewayOrderRef ?? ''),
          cfPaymentId: p.cfPaymentId ? String(p.cfPaymentId) : null,
          reason: String(p.reason ?? event.eventType),
          duplicatePayment: event.eventType === 'duplicate_payment_refund_required',
          idempotencyKey: event.dedupKey,
        });
        return { providerRef: res && 'providerRef' in res ? (res.providerRef ?? null) : null };
      }

      if (!this.env.notifications.opsAlertEmail) {
        throw new ServiceUnavailableError(
          'OPS_ALERT_EMAIL is not configured for refund-required notifications.',
          'NOTIFICATION_SERVICE_UNCONFIGURED'
        );
      }

      const rendered = buildAdminOperationalSecurityAlertEmail({
        category:
          event.eventType === 'duplicate_payment_refund_required'
            ? 'duplicate_payment'
            : 'refund_required',
        title:
          event.eventType === 'duplicate_payment_refund_required'
            ? `Duplicate Payment Refund Required — ${String(p.orderNumber ?? '')}`
            : `Order Refund Required — ${String(p.orderNumber ?? '')}`,
        summary: `Automatic reconciliation flagged order ${String(p.orderNumber ?? '')} for refund review (${String(p.reason ?? '')}).`,
        details: [
          { label: 'Order Number', value: String(p.orderNumber ?? '') },
          { label: 'Gateway Ref', value: String(p.gatewayOrderRef ?? '') },
          { label: 'CF Payment ID', value: String(p.cfPaymentId ?? 'N/A') },
          { label: 'Reason', value: String(p.reason ?? event.eventType) },
        ],
        adminUrl: `${this.env.notifications.adminAppUrl}/orders`,
        supportEmail: this.env.notifications.supportEmail,
      });

      const res = await this.dispatchViaPortOrResend({
        to: this.env.notifications.opsAlertEmail,
        subject: rendered.subject,
        html: rendered.html,
        text: rendered.text,
        replyTo: this.env.notifications.supportEmail,
        idempotencyKey: event.dedupKey,
      });
      return { providerRef: res.messageId };
    }

    // Payload-based dispatch for queued Phase 2-6 outbox event types
    const recipientEmail = typeof p.email === 'string'
      ? p.email
      : typeof p.recipientEmail === 'string'
        ? p.recipientEmail
        : undefined;
    if (!recipientEmail) {
      return { providerRef: null };
    }

    let rendered: RenderedEmailContent | null = null;
    if (event.eventType === 'customer_welcome') {
      rendered = buildWelcomeEmail({
        fullName: String(p.fullName ?? 'Valued Client'),
        accountUrl: `${this.env.notifications.customerAppUrl}/account`,
        supportEmail: this.env.notifications.supportEmail,
      });
    } else if (
      event.eventType === 'customer_password_changed' ||
      event.eventType === 'admin_password_changed'
    ) {
      const portal = p.portal === 'admin' ? 'admin' : 'customer';
      rendered = buildPasswordChangedEmail({
        portal,
        recipientName: String(p.recipientName ?? 'Account Holder'),
        changedAtIso: String(p.occurredAtIso ?? event.createdAt),
        loginUrl:
          portal === 'admin'
            ? `${this.env.notifications.adminAppUrl}/login`
            : `${this.env.notifications.customerAppUrl}/auth`,
        supportEmail: this.env.notifications.supportEmail,
      });
    } else if (event.eventType === 'account_security_alert') {
      rendered = buildAccountSecurityAlertEmail({
        recipientName: String(p.recipientName ?? 'Account Holder'),
        portal: p.portal === 'admin' ? 'admin' : 'customer',
        alertTitle: String(p.alertTitle ?? 'Account Security Alert'),
        alertDescription: String(p.alertDescription ?? ''),
        occurredAtIso: String(p.occurredAtIso ?? event.createdAt),
        supportEmail: this.env.notifications.supportEmail,
      });
    } else if (event.eventType === 'order_cancelled') {
      rendered = buildOrderCancelledEmail({
        orderNumber: String(p.orderNumber ?? ''),
        customerName: String(p.customerName ?? 'Valued Client'),
        cancelledBy: String(p.cancelledBy ?? 'System'),
        reason: String(p.reason ?? 'Order cancelled'),
        wasPrepaid: Boolean(p.wasPrepaid),
        totalInr: Number(p.totalInr ?? 0),
        orderDetailUrl: `${this.env.notifications.customerAppUrl}/account/orders/${String(p.orderId ?? event.aggregateId)}`,
        supportEmail: this.env.notifications.supportEmail,
      });
    } else if (event.eventType === 'order_packed_shipped') {
      rendered = buildOrderPackedOrShippedEmail({
        orderNumber: String(p.orderNumber ?? ''),
        customerName: String(p.customerName ?? 'Valued Client'),
        milestone: p.milestone === 'packed' ? 'packed' : 'shipped',
        courierName: typeof p.courierName === 'string' ? p.courierName : null,
        awbCode: typeof p.awbCode === 'string' ? p.awbCode : null,
        trackingUrl: typeof p.trackingUrl === 'string' ? p.trackingUrl : null,
        orderDetailUrl: `${this.env.notifications.customerAppUrl}/account/orders/${String(p.orderId ?? event.aggregateId)}`,
        supportEmail: this.env.notifications.supportEmail,
      });
    } else if (event.eventType === 'order_out_for_delivery') {
      rendered = buildOrderOutForDeliveryEmail({
        orderNumber: String(p.orderNumber ?? ''),
        customerName: String(p.customerName ?? 'Valued Client'),
        courierName: typeof p.courierName === 'string' ? p.courierName : null,
        awbCode: typeof p.awbCode === 'string' ? p.awbCode : null,
        location: typeof p.location === 'string' ? p.location : null,
        orderDetailUrl: `${this.env.notifications.customerAppUrl}/account/orders/${String(p.orderId ?? event.aggregateId)}`,
        supportEmail: this.env.notifications.supportEmail,
      });
    } else if (event.eventType === 'order_delivered') {
      rendered = buildOrderDeliveredEmail({
        orderNumber: String(p.orderNumber ?? ''),
        customerName: String(p.customerName ?? 'Valued Client'),
        verifiedAtIst: String(p.verifiedAtIst ?? event.createdAt),
        orderDetailUrl: `${this.env.notifications.customerAppUrl}/account/orders/${String(p.orderId ?? event.aggregateId)}`,
        supportEmail: this.env.notifications.supportEmail,
      });
    } else if (event.eventType === 'payment_confirmed') {
      rendered = buildPaymentConfirmedEmail({
        orderNumber: String(p.orderNumber ?? ''),
        customerName: String(p.customerName ?? 'Valued Client'),
        paymentRef: String(p.paymentRef ?? ''),
        amountPaise: Number(p.amountPaise ?? 0),
        invoiceNumber: typeof p.invoiceNumber === 'string' ? p.invoiceNumber : null,
        orderDetailUrl: `${this.env.notifications.customerAppUrl}/account/orders/${String(p.orderId ?? event.aggregateId)}`,
        supportEmail: this.env.notifications.supportEmail,
        hasPdfAttachment: false,
      });
    } else if (event.eventType === 'return_requested') {
      const returnRecord = p.returnRequest as ReturnRequestRecord | undefined;
      if (returnRecord) {
        rendered = buildReturnRequestedEmail({
          returnRequest: returnRecord,
          customerName: String(p.customerName ?? 'Valued Client'),
          returnsUrl: `${this.env.notifications.customerAppUrl}/account/orders/${String(p.orderId ?? '')}`,
          supportEmail: this.env.notifications.supportEmail,
        });
      }
    } else if (event.eventType === 'return_decision') {
      rendered = buildReturnDecisionEmail({
        returnNumber: String(p.returnNumber ?? ''),
        orderNumber: String(p.orderNumber ?? ''),
        customerName: String(p.customerName ?? 'Valued Client'),
        decision: p.decision === 'Rejected' ? 'Rejected' : 'Approved',
        reason: typeof p.reason === 'string' ? p.reason : undefined,
        returnsUrl: `${this.env.notifications.customerAppUrl}/account/orders/${String(p.orderId ?? '')}`,
        supportEmail: this.env.notifications.supportEmail,
      });
    } else if (event.eventType === 'return_pickup_update') {
      rendered = buildReturnPickupEmail({
        returnNumber: String(p.returnNumber ?? ''),
        orderNumber: String(p.orderNumber ?? ''),
        customerName: String(p.customerName ?? 'Valued Client'),
        courierName: String(p.courierName ?? 'Shiprocket'),
        awbCode: String(p.awbCode ?? 'Pending'),
        status: String(p.status ?? 'scheduled'),
        note: typeof p.note === 'string' ? p.note : undefined,
        returnsUrl: `${this.env.notifications.customerAppUrl}/account/orders/${String(p.orderId ?? '')}`,
        supportEmail: this.env.notifications.supportEmail,
      });
    } else if (event.eventType === 'refund_initiated' || event.eventType === 'refund_completed') {
      rendered = buildRefundStatusEmail({
        stage: event.eventType === 'refund_completed' ? 'completed' : 'initiated',
        orderNumber: String(p.orderNumber ?? ''),
        returnNumber: typeof p.returnNumber === 'string' ? p.returnNumber : null,
        customerName: String(p.customerName ?? 'Valued Client'),
        refundId: String(p.refundId ?? ''),
        cfRefundId: typeof p.cfRefundId === 'string' ? p.cfRefundId : null,
        amountPaise: Number(p.amountPaise ?? 0),
        settledAtIst: typeof p.settledAtIst === 'string' ? p.settledAtIst : undefined,
        orderDetailUrl: `${this.env.notifications.customerAppUrl}/account/orders/${String(p.orderId ?? event.aggregateId)}`,
        supportEmail: this.env.notifications.supportEmail,
      });
    }

    if (!rendered) {
      return { providerRef: null };
    }

    const res = await this.dispatchViaPortOrResend({
      to: recipientEmail,
      subject: rendered.subject,
      html: rendered.html,
      text: rendered.text,
      replyTo: this.env.notifications.supportEmail,
      idempotencyKey: event.dedupKey,
      tags: [{ name: 'event', value: event.eventType }],
    });
    return { providerRef: res.messageId };
  }
}
