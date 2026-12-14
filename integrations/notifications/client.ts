import {
  NotificationConfigurationError,
  NotificationProviderError,
  NotificationTimeoutError,
  NotificationValidationError,
} from './errors.ts';
import type {
  CustomerContactResolver,
  NotificationAdapterOptions,
  NotificationConfig,
  NotificationDispatcherPort,
  NotificationLogger,
} from './types.ts';

const PLACEHOLDER_RE = /^(your-|placeholder|example|changeme)/i;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DEFAULT_RESEND_BASE_URL = 'https://api.resend.com';
const DEFAULT_MSG91_BASE_URL = 'https://control.msg91.com/api/v5';
const DEFAULT_TIMEOUT_MS = 8000;

interface ResendSendResponse {
  id?: string;
}

interface Msg91FlowResponse {
  type?: string;
  message?: string;
  request_id?: string;
}

function cleanValue(value: string | undefined): string | undefined {
  if (!value) return undefined;
  const trimmed = value.trim();
  if (!trimmed || PLACEHOLDER_RE.test(trimmed)) return undefined;
  return trimmed;
}

function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function normalizeMsg91Mobile(raw: string, fieldName = 'mobile'): string {
  const digits = raw.replace(/\D/g, '');
  if (/^[6-9][0-9]{9}$/.test(digits)) {
    return `91${digits}`;
  }
  if (/^91[6-9][0-9]{9}$/.test(digits)) {
    return digits;
  }
  throw new NotificationValidationError(`Invalid Indian mobile number for ${fieldName}.`, {
    field: fieldName,
  });
}

function formatInrFromPaise(amountPaise: number): string {
  const rupees = Number.isFinite(amountPaise) ? amountPaise / 100 : 0;
  return `INR ${rupees.toFixed(2)}`;
}

/**
 * Resend (Email) + MSG91 (SMS/OTP) notification adapter implementing `NotificationDispatcherPort`.
 * Fails closed when required provider credentials or DLT templates are absent, enforces bounded
 * timeouts, preserves caller idempotency keys, and redacts OTPs, tokens, and PII from logs.
 */
export class ResendMsg91NotificationAdapter implements NotificationDispatcherPort {
  private readonly resendApiKey?: string;
  private readonly resendFromEmail?: string;
  private readonly resendBaseUrl: string;
  private readonly msg91AuthKey?: string;
  private readonly msg91SenderId?: string;
  private readonly msg91BaseUrl: string;
  private readonly msg91RecoveryOtpTemplateId?: string;
  private readonly msg91ContactVerifyTemplateId?: string;
  private readonly msg91DeliveryOtpTemplateId?: string;
  private readonly msg91DeliveryConfirmedTemplateId?: string;
  private readonly msg91OrderConfirmedTemplateId?: string;
  private readonly opsAlertEmail?: string;
  private readonly timeoutMs: number;
  private readonly maxIdempotentRetries: number;
  private readonly fetchImpl: typeof fetch;
  private readonly logger?: NotificationLogger;
  private readonly resolveCustomerContact?: CustomerContactResolver;
  private readonly now: () => number;

  constructor(config: NotificationConfig, options: NotificationAdapterOptions = {}) {
    this.resendApiKey = cleanValue(config.resendApiKey);
    this.resendFromEmail = cleanValue(config.resendFromEmail);
    this.resendBaseUrl = (config.resendBaseUrl?.trim() || DEFAULT_RESEND_BASE_URL).replace(/\/+$/, '');
    this.msg91AuthKey = cleanValue(config.msg91AuthKey);
    this.msg91SenderId = cleanValue(config.msg91SenderId);
    this.msg91BaseUrl = (config.msg91BaseUrl?.trim() || DEFAULT_MSG91_BASE_URL).replace(/\/+$/, '');
    this.msg91RecoveryOtpTemplateId = cleanValue(config.msg91RecoveryOtpTemplateId);
    this.msg91ContactVerifyTemplateId = cleanValue(config.msg91ContactVerifyTemplateId);
    this.msg91DeliveryOtpTemplateId = cleanValue(config.msg91DeliveryOtpTemplateId);
    this.msg91DeliveryConfirmedTemplateId = cleanValue(config.msg91DeliveryConfirmedTemplateId);
    this.msg91OrderConfirmedTemplateId = cleanValue(config.msg91OrderConfirmedTemplateId);
    this.opsAlertEmail = cleanValue(config.opsAlertEmail);
    this.timeoutMs = config.timeoutMs && config.timeoutMs > 0 ? config.timeoutMs : DEFAULT_TIMEOUT_MS;
    this.maxIdempotentRetries =
      config.maxIdempotentRetries !== undefined && config.maxIdempotentRetries >= 0
        ? config.maxIdempotentRetries
        : 1;
    this.fetchImpl = options.fetchImpl ?? fetch;
    this.logger = options.logger;
    this.resolveCustomerContact = options.resolveCustomerContact;
    this.now = options.now ?? Date.now;
  }

  private hasResend(): boolean {
    return Boolean(this.resendApiKey && this.resendFromEmail);
  }

  private hasMsg91Base(): boolean {
    return Boolean(this.msg91AuthKey && this.msg91SenderId);
  }

  public isConfigured(): boolean {
    return this.hasResend() || this.hasMsg91Base();
  }

  private requireResend(): { apiKey: string; fromEmail: string } {
    if (!this.resendApiKey || !this.resendFromEmail) {
      throw new NotificationConfigurationError(
        'Resend email credentials (RESEND_API_KEY, RESEND_FROM_EMAIL) are not configured.'
      );
    }
    return { apiKey: this.resendApiKey, fromEmail: this.resendFromEmail };
  }

  private requireMsg91(templateId: string | undefined, purpose: string): {
    authKey: string;
    senderId: string;
    templateId: string;
  } {
    if (!this.msg91AuthKey || !this.msg91SenderId || !templateId) {
      throw new NotificationConfigurationError(
        `MSG91 SMS configuration for ${purpose} is incomplete.`
      );
    }
    return {
      authKey: this.msg91AuthKey,
      senderId: this.msg91SenderId,
      templateId,
    };
  }

  private async sendResendEmail(params: {
    to: string;
    subject: string;
    html: string;
    text: string;
    idempotencyKey?: string;
    eventLabel: string;
  }): Promise<string | null> {
    const creds = this.requireResend();
    const to = params.to.trim();
    if (!EMAIL_RE.test(to)) {
      throw new NotificationValidationError('Recipient email address is invalid.');
    }

    // Retry only when an explicit caller idempotencyKey is supplied so Resend deduplicates safely.
    const maxAttempts = 1 + (params.idempotencyKey ? this.maxIdempotentRetries : 0);

    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      const startedAt = this.now();
      let response: Response;
      try {
        response = await this.fetchImpl(`${this.resendBaseUrl}/emails`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
            Authorization: `Bearer ${creds.apiKey}`,
            ...(params.idempotencyKey ? { 'Idempotency-Key': params.idempotencyKey } : {}),
          },
          body: JSON.stringify({
            from: creds.fromEmail,
            to: [to],
            subject: params.subject,
            html: params.html,
            text: params.text,
          }),
          signal: AbortSignal.timeout(this.timeoutMs),
        });
      } catch (error) {
        const isTimeout =
          error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError');
        this.logger?.warn?.(
          {
            provider: 'resend',
            eventLabel: params.eventLabel,
            attempt,
            isTimeout,
            hasIdempotencyKey: Boolean(params.idempotencyKey),
            durationMs: this.now() - startedAt,
          },
          'Resend delivery attempt failed'
        );
        if (attempt < maxAttempts) continue;
        if (isTimeout) {
          throw new NotificationTimeoutError('Resend email provider request timed out.');
        }
        throw new NotificationProviderError(
          'Unable to reach Resend email provider.',
          'NOTIFICATION_PROVIDER_UNAVAILABLE'
        );
      }

      if (response.status >= 500 && attempt < maxAttempts) {
        this.logger?.warn?.(
          { provider: 'resend', eventLabel: params.eventLabel, statusCode: response.status, attempt },
          'Resend transient 5xx response; retrying idempotent email'
        );
        continue;
      }

      if (!response.ok) {
        this.logger?.error?.(
          {
            provider: 'resend',
            eventLabel: params.eventLabel,
            statusCode: response.status,
            durationMs: this.now() - startedAt,
          },
          'Resend email request rejected'
        );
        throw new NotificationProviderError(
          `Resend email delivery failed with HTTP ${response.status}.`,
          'NOTIFICATION_PROVIDER_ERROR',
          { provider: 'resend', statusCode: response.status }
        );
      }

      const data = (await response.json().catch(() => ({}))) as ResendSendResponse;
      this.logger?.info?.(
        {
          provider: 'resend',
          eventLabel: params.eventLabel,
          statusCode: response.status,
          providerRef: data.id ?? null,
          durationMs: this.now() - startedAt,
        },
        'Resend email accepted'
      );
      return data.id ?? null;
    }

    throw new NotificationProviderError('Resend delivery failed unexpectedly.');
  }

  private async sendMsg91Flow(params: {
    mobile: string;
    templateId: string | undefined;
    purpose: string;
    variables: Record<string, string>;
    idempotencyKey?: string;
    retryOnTransient?: boolean;
  }): Promise<string | null> {
    const creds = this.requireMsg91(params.templateId, params.purpose);
    const normalizedMobile = normalizeMsg91Mobile(params.mobile, 'mobile');
    const maxAttempts = 1 + (params.retryOnTransient ? this.maxIdempotentRetries : 0);

    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      const startedAt = this.now();
      let response: Response;
      try {
        response = await this.fetchImpl(`${this.msg91BaseUrl}/flow/`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
            authkey: creds.authKey,
            ...(params.idempotencyKey ? { 'X-Idempotency-Key': params.idempotencyKey } : {}),
          },
          body: JSON.stringify({
            template_id: creds.templateId,
            sender: creds.senderId,
            short_url: '0',
            recipients: [
              {
                mobiles: normalizedMobile,
                ...params.variables,
              },
            ],
          }),
          signal: AbortSignal.timeout(this.timeoutMs),
        });
      } catch (error) {
        const isTimeout =
          error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError');
        this.logger?.warn?.(
          {
            provider: 'msg91',
            purpose: params.purpose,
            attempt,
            isTimeout,
            durationMs: this.now() - startedAt,
          },
          'MSG91 SMS attempt failed'
        );
        if (attempt < maxAttempts) continue;
        if (isTimeout) {
          throw new NotificationTimeoutError('MSG91 SMS provider request timed out.');
        }
        throw new NotificationProviderError(
          'Unable to reach MSG91 SMS provider.',
          'NOTIFICATION_PROVIDER_UNAVAILABLE'
        );
      }

      if (response.status >= 500 && attempt < maxAttempts) {
        this.logger?.warn?.(
          { provider: 'msg91', purpose: params.purpose, statusCode: response.status, attempt },
          'MSG91 transient 5xx response; retrying'
        );
        continue;
      }

      const data = (await response.json().catch(() => ({}))) as Msg91FlowResponse;
      if (!response.ok || (data.type && data.type.toLowerCase() === 'error')) {
        this.logger?.error?.(
          {
            provider: 'msg91',
            purpose: params.purpose,
            statusCode: response.status,
            durationMs: this.now() - startedAt,
          },
          'MSG91 SMS request rejected'
        );
        throw new NotificationProviderError(
          `MSG91 SMS delivery failed for ${params.purpose}.`,
          'NOTIFICATION_PROVIDER_ERROR',
          { provider: 'msg91', statusCode: response.status }
        );
      }

      const providerRef = data.request_id ?? data.message ?? null;
      this.logger?.info?.(
        {
          provider: 'msg91',
          purpose: params.purpose,
          statusCode: response.status,
          providerRef,
          durationMs: this.now() - startedAt,
        },
        'MSG91 SMS accepted'
      );
      return providerRef;
    }

    throw new NotificationProviderError(`MSG91 delivery failed for ${params.purpose}.`);
  }

  public async sendCustomerRecoveryOtp(params: {
    email: string | null;
    mobile: string | null;
    channel: 'email' | 'mobile';
    otpCode: string;
    expiresInMinutes: number;
  }): Promise<void> {
    if (!params.otpCode.trim()) {
      throw new NotificationValidationError('otpCode is required.');
    }

    if (params.channel === 'email') {
      if (!params.email) {
        throw new NotificationValidationError('Customer email is required for email recovery OTP.');
      }
      const code = escapeHtml(params.otpCode.trim());
      await this.sendResendEmail({
        to: params.email,
        subject: 'VIDEYA Password Recovery Verification Code',
        text: `Your VIDEYA verification code is ${params.otpCode.trim()}. It expires in ${params.expiresInMinutes} minutes. Do not share this code.`,
        html: `<p>Your VIDEYA verification code is <strong>${code}</strong>.</p><p>It expires in ${params.expiresInMinutes} minutes. Do not share this code with anyone.</p>`,
        eventLabel: 'customer_recovery_otp',
      });
      return;
    }

    if (!params.mobile) {
      throw new NotificationValidationError('Customer mobile is required for mobile recovery OTP.');
    }
    await this.sendMsg91Flow({
      mobile: params.mobile,
      templateId: this.msg91RecoveryOtpTemplateId,
      purpose: 'customer recovery OTP',
      variables: {
        otp: params.otpCode.trim(),
        expires_minutes: String(params.expiresInMinutes),
      },
    });
  }

  public async sendCustomerContactVerification(params: {
    email: string | null;
    mobile: string | null;
    otpCode: string;
    expiresInMinutes: number;
  }): Promise<void> {
    if (!params.otpCode.trim()) {
      throw new NotificationValidationError('otpCode is required.');
    }
    if (!params.email && !params.mobile) {
      throw new NotificationValidationError('At least one of email or mobile is required.');
    }

    // Fail closed before dispatching anything if a requested channel lacks credentials/template.
    if (params.email) {
      this.requireResend();
    }
    if (params.mobile) {
      this.requireMsg91(this.msg91ContactVerifyTemplateId, 'customer contact verification OTP');
    }

    if (params.email) {
      const code = escapeHtml(params.otpCode.trim());
      await this.sendResendEmail({
        to: params.email,
        subject: 'Verify Your VIDEYA Contact Details',
        text: `Your VIDEYA contact verification code is ${params.otpCode.trim()}. It expires in ${params.expiresInMinutes} minutes.`,
        html: `<p>Your VIDEYA contact verification code is <strong>${code}</strong>.</p><p>It expires in ${params.expiresInMinutes} minutes.</p>`,
        eventLabel: 'customer_contact_verification',
      });
    }

    if (params.mobile) {
      await this.sendMsg91Flow({
        mobile: params.mobile,
        templateId: this.msg91ContactVerifyTemplateId,
        purpose: 'customer contact verification OTP',
        variables: {
          otp: params.otpCode.trim(),
          expires_minutes: String(params.expiresInMinutes),
        },
      });
    }
  }

  public async sendAdminRecoveryNotice(params: {
    adminId: string;
    email: string;
    recoveryToken: string;
    expiresInMinutes: number;
  }): Promise<void> {
    if (!params.adminId.trim() || !params.recoveryToken.trim()) {
      throw new NotificationValidationError('adminId and recoveryToken are required.');
    }
    const safeToken = escapeHtml(params.recoveryToken.trim());
    await this.sendResendEmail({
      to: params.email,
      subject: 'VIDEYA Admin Password Recovery Request',
      text: `Use this one-time recovery token within ${params.expiresInMinutes} minutes: ${params.recoveryToken.trim()}`,
      html: `<p>A password recovery request was initiated for your VIDEYA admin account.</p><p>One-time recovery token (valid for ${params.expiresInMinutes} minutes): <code>${safeToken}</code></p>`,
      eventLabel: 'admin_recovery_notice',
    });
  }

  public async sendAdminStaffInvite(params: {
    staffId: string;
    name: string;
    email: string;
    role: string;
    inviteToken: string;
    expiresInMinutes: number;
  }): Promise<void> {
    if (!params.staffId.trim() || !params.inviteToken.trim()) {
      throw new NotificationValidationError('staffId and inviteToken are required.');
    }
    const safeName = escapeHtml(params.name.trim() || 'Team Member');
    const safeRole = escapeHtml(params.role.trim());
    const safeToken = escapeHtml(params.inviteToken.trim());
    await this.sendResendEmail({
      to: params.email,
      subject: `VIDEYA Admin Staff Invitation (${params.role})`,
      text: `Hello ${params.name}, you have been invited as ${params.role} to VIDEYA Admin. Activation token (valid ${params.expiresInMinutes} minutes): ${params.inviteToken.trim()}`,
      html: `<p>Hello ${safeName},</p><p>You have been invited to VIDEYA Admin with role <strong>${safeRole}</strong>.</p><p>Activation token (valid for ${params.expiresInMinutes} minutes): <code>${safeToken}</code></p>`,
      eventLabel: 'admin_staff_invite',
    });
  }

  public async sendDeliveryOtp(params: {
    orderId: string;
    orderNumber: string;
    customerName: string;
    mobile: string;
    otpCode: string;
    expiresInMinutes: number;
  }): Promise<void> {
    if (!params.orderNumber.trim() || !params.otpCode.trim()) {
      throw new NotificationValidationError('orderNumber and otpCode are required.');
    }
    await this.sendMsg91Flow({
      mobile: params.mobile,
      templateId: this.msg91DeliveryOtpTemplateId,
      purpose: 'delivery verification OTP',
      variables: {
        order_number: params.orderNumber.trim(),
        customer_name: params.customerName.trim() || 'Client',
        otp: params.otpCode.trim(),
        expires_minutes: String(params.expiresInMinutes),
      },
    });
  }

  public async sendDeliveryConfirmedNotice(params: {
    orderId: string;
    orderNumber: string;
    customerName: string;
    mobile: string;
    verifiedAtIst: string;
  }): Promise<void> {
    if (!params.orderNumber.trim()) {
      throw new NotificationValidationError('orderNumber is required.');
    }

    if (this.hasMsg91Base() && this.msg91DeliveryConfirmedTemplateId) {
      await this.sendMsg91Flow({
        mobile: params.mobile,
        templateId: this.msg91DeliveryConfirmedTemplateId,
        purpose: 'delivery confirmation notice',
        variables: {
          order_number: params.orderNumber.trim(),
          customer_name: params.customerName.trim() || 'Client',
          verified_at: params.verifiedAtIst,
        },
      });
      return;
    }

    throw new NotificationConfigurationError(
      'Delivery confirmation template (MSG91_DELIVERY_CONFIRMED_TEMPLATE_ID) is not configured.'
    );
  }

  public async sendOrderConfirmedNotice(params: {
    orderId: string;
    orderNumber: string;
    customerId: string;
    invoiceNumber?: string | null;
    amountPaise: number;
    idempotencyKey?: string;
  }): Promise<{ providerRef?: string | null }> {
    if (!this.isConfigured()) {
      throw new NotificationConfigurationError(
        'Notification dispatcher provider is not configured for order confirmation.'
      );
    }

    if (!this.resolveCustomerContact) {
      throw new NotificationConfigurationError(
        'Customer contact resolver is not configured for order confirmation dispatch.'
      );
    }

    const contact = await this.resolveCustomerContact(params.customerId);
    const email = contact?.email?.trim() || null;
    const mobile = contact?.mobile?.trim() || null;

    if (this.hasResend() && email) {
      const safeOrder = escapeHtml(params.orderNumber);
      const amountDisplay = escapeHtml(formatInrFromPaise(params.amountPaise));
      const invoiceText = params.invoiceNumber ? ` Invoice: ${params.invoiceNumber}.` : '';
      const invoiceHtml = params.invoiceNumber
        ? `<p>Invoice Number: <strong>${escapeHtml(params.invoiceNumber)}</strong></p>`
        : '';

      const providerRef = await this.sendResendEmail({
        to: email,
        subject: `VIDEYA Order Confirmed — ${params.orderNumber}`,
        text: `Your VIDEYA order ${params.orderNumber} (${formatInrFromPaise(params.amountPaise)}) is confirmed.${invoiceText}`,
        html: `<p>Your VIDEYA order <strong>${safeOrder}</strong> for <strong>${amountDisplay}</strong> is confirmed.</p>${invoiceHtml}`,
        idempotencyKey: params.idempotencyKey,
        eventLabel: 'order_confirmed',
      });
      return { providerRef };
    }

    if (this.hasMsg91Base() && this.msg91OrderConfirmedTemplateId && mobile) {
      const providerRef = await this.sendMsg91Flow({
        mobile,
        templateId: this.msg91OrderConfirmedTemplateId,
        purpose: 'order confirmation notice',
        variables: {
          order_number: params.orderNumber,
          amount: formatInrFromPaise(params.amountPaise),
          invoice_number: params.invoiceNumber ?? '',
        },
        idempotencyKey: params.idempotencyKey,
        retryOnTransient: Boolean(params.idempotencyKey),
      });
      return { providerRef };
    }

    if (!this.hasResend()) {
      throw new NotificationConfigurationError(
        'Email notification credentials (RESEND_API_KEY, RESEND_FROM_EMAIL) are not configured for order confirmation.'
      );
    }

    throw new NotificationProviderError(
      'Unable to dispatch order confirmation notice: customer has no reachable contact email.',
      'NOTIFICATION_PROVIDER_ERROR',
      { orderId: params.orderId }
    );
  }

  public async sendOrderRefundRequiredNotice(params: {
    orderId: string;
    orderNumber: string;
    customerId: string;
    gatewayOrderRef: string;
    cfPaymentId?: string | null;
    reason: string;
    duplicatePayment?: boolean;
    idempotencyKey?: string;
  }): Promise<{ providerRef?: string | null }> {
    if (!this.hasResend()) {
      throw new NotificationConfigurationError(
        'Resend email credentials are not configured for refund-required notifications.'
      );
    }

    let recipientEmail = this.opsAlertEmail;
    if (!recipientEmail && this.resolveCustomerContact) {
      const contact = await this.resolveCustomerContact(params.customerId);
      recipientEmail = contact?.email?.trim() || undefined;
    }

    if (!recipientEmail) {
      throw new NotificationConfigurationError(
        'No ops alert email or customer contact resolver is configured for refund-required alerts.'
      );
    }

    const kind = params.duplicatePayment ? 'Duplicate Payment Refund Required' : 'Order Refund Required';
    const providerRef = await this.sendResendEmail({
      to: recipientEmail,
      subject: `[VIDEYA Action] ${kind} — ${params.orderNumber}`,
      text: `${kind} for order ${params.orderNumber} (Gateway ref: ${params.gatewayOrderRef}, CF payment: ${params.cfPaymentId ?? 'N/A'}). Reason: ${params.reason}`,
      html: `<p><strong>${escapeHtml(kind)}</strong></p><ul><li>Order: ${escapeHtml(params.orderNumber)}</li><li>Gateway Ref: ${escapeHtml(params.gatewayOrderRef)}</li><li>CF Payment ID: ${escapeHtml(params.cfPaymentId ?? 'N/A')}</li><li>Reason: ${escapeHtml(params.reason)}</li></ul>`,
      idempotencyKey: params.idempotencyKey,
      eventLabel: 'order_refund_required',
    });
    return { providerRef };
  }
}

export function createNotificationsAdapterFromEnv(
  env: Record<string, string | undefined>,
  options: NotificationAdapterOptions = {}
): ResendMsg91NotificationAdapter {
  return new ResendMsg91NotificationAdapter(
    {
      resendApiKey: env.RESEND_API_KEY,
      resendFromEmail: env.RESEND_FROM_EMAIL,
      resendBaseUrl: env.RESEND_BASE_URL,
      msg91AuthKey: env.MSG91_AUTH_KEY,
      msg91SenderId: env.MSG91_SENDER_ID,
      msg91BaseUrl: env.MSG91_BASE_URL,
      msg91RecoveryOtpTemplateId: env.MSG91_RECOVERY_OTP_TEMPLATE_ID,
      msg91ContactVerifyTemplateId: env.MSG91_CONTACT_VERIFY_TEMPLATE_ID,
      msg91DeliveryOtpTemplateId: env.MSG91_DELIVERY_OTP_TEMPLATE_ID,
      msg91DeliveryConfirmedTemplateId: env.MSG91_DELIVERY_CONFIRMED_TEMPLATE_ID,
      msg91OrderConfirmedTemplateId: env.MSG91_ORDER_CONFIRMED_TEMPLATE_ID,
      opsAlertEmail: env.OPS_ALERT_EMAIL,
      timeoutMs: env.NOTIFICATION_TIMEOUT_MS ? Number(env.NOTIFICATION_TIMEOUT_MS) : undefined,
    },
    options
  );
}
