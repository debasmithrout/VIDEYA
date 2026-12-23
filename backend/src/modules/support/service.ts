import { randomBytes } from 'node:crypto';
import type { FastifyBaseLogger } from 'fastify';
import type { AppEnv } from '../../config/env.js';
import type { NotificationDispatcherPort } from '../auth/ports.js';
import {
  isEmailTransportConfigured,
  sendTransactionalEmailViaConfiguredProvider,
} from '../notifications/emailTransportRouter.js';
import {
  buildAdminSupportTicketAlertEmail,
  buildSupportTicketAcknowledgementEmail,
} from '../notifications/templates.js';
import type { SupportTicketRepositoryPort } from './ports.js';
import type { CreateSupportTicketInput } from './validators.js';

export interface SupportTicketResult {
  ticketReference: string;
  category: CreateSupportTicketInput['category'];
  acknowledgementSent: boolean;
  internalAlertSent: boolean;
  persisted: boolean;
  message: string;
}

export function generateSupportTicketReference(date = new Date()): string {
  const year = date.getUTCFullYear();
  const suffix = randomBytes(4).toString('hex').toUpperCase();
  return `VDY-SUP-${year}-${suffix}`;
}

export class SupportService {
  constructor(
    private readonly env: AppEnv,
    private readonly notifications?: NotificationDispatcherPort,
    private readonly logger?: FastifyBaseLogger,
    private readonly supportRepo?: SupportTicketRepositoryPort
  ) {}

  private async dispatchEmail(payload: {
    to: string;
    subject: string;
    html: string;
    text: string;
    replyTo: string;
    idempotencyKey: string;
    tags: Array<{ name: string; value: string }>;
  }): Promise<boolean> {
    if (this.notifications?.isConfigured() && this.notifications.sendTransactionalEmail) {
      const res = await this.notifications.sendTransactionalEmail(payload);
      return Boolean(res.delivered);
    }
    if (isEmailTransportConfigured(this.env)) {
      const res = await sendTransactionalEmailViaConfiguredProvider(this.env, payload, {
        logger: this.logger,
      });
      return Boolean(res.delivered);
    }
    return false;
  }

  public async submitTicket(
    input: CreateSupportTicketInput,
    options?: { customerId?: string | null }
  ): Promise<SupportTicketResult> {
    const ticketReference = generateSupportTicketReference();
    const supportEmail = this.env.notifications.supportEmail;
    const opsAlertEmail = this.env.notifications.opsAlertEmail || supportEmail;
    const adminBaseUrl = this.env.notifications.adminAppUrl;
    const orderNumber = input.orderNumber?.trim() || null;

    const ackEmail = buildSupportTicketAcknowledgementEmail({
      ticketReference,
      customerName: input.name,
      subject: input.subject,
      category: input.category,
      orderNumber,
      supportEmail,
    });

    const alertEmail = buildAdminSupportTicketAlertEmail({
      ticketReference,
      customerName: input.name,
      customerEmail: input.email,
      category: input.category,
      subject: input.subject,
      message: input.message,
      orderNumber,
      adminSupportUrl: `${adminBaseUrl}/support`,
      supportEmail,
    });

    let acknowledgementSent = false;
    let internalAlertSent = false;

    try {
      acknowledgementSent = await this.dispatchEmail({
        to: input.email,
        subject: ackEmail.subject,
        html: ackEmail.html,
        text: ackEmail.text,
        replyTo: supportEmail,
        idempotencyKey: `support-ack:${ticketReference}`,
        tags: [
          { name: 'event_type', value: 'support_ticket_ack' },
          { name: 'ticket_ref', value: ticketReference },
        ],
      });
    } catch (err) {
      this.logger?.warn(
        { ticketReference, err },
        'Customer support acknowledgement email failed to dispatch'
      );
    }

    try {
      internalAlertSent = await this.dispatchEmail({
        to: opsAlertEmail,
        subject: alertEmail.subject,
        html: alertEmail.html,
        text: alertEmail.text,
        replyTo: input.email,
        idempotencyKey: `support-alert:${ticketReference}`,
        tags: [
          { name: 'event_type', value: 'support_ticket_internal_alert' },
          { name: 'ticket_ref', value: ticketReference },
        ],
      });
    } catch (err) {
      this.logger?.warn(
        { ticketReference, err },
        'Internal support ticket alert email failed to dispatch'
      );
    }

    let persisted = false;
    if (this.supportRepo?.isConfigured()) {
      try {
        const stored = await this.supportRepo.createTicket({
          ticketReference,
          customerId: options?.customerId ?? null,
          name: input.name,
          email: input.email,
          category: input.category,
          subject: input.subject,
          message: input.message,
          orderNumber,
          ackSentAt: acknowledgementSent ? new Date().toISOString() : null,
          alertSentAt: internalAlertSent ? new Date().toISOString() : null,
        });
        persisted = stored.persisted;
      } catch (err) {
        this.logger?.warn(
          { ticketReference, err },
          'Customer support ticket persistence failed; reporting persisted=false'
        );
      }
    }

    return {
      ticketReference,
      category: input.category,
      acknowledgementSent,
      internalAlertSent,
      persisted,
      message: `Support request ${ticketReference} received. Our concierge team will respond shortly.`,
    };
  }
}
