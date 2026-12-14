/**
 * Type contracts matching `NotificationDispatcherPort` in `backend/src/modules/auth/ports.ts`.
 */

export interface CustomerContactInfo {
  email?: string | null;
  mobile?: string | null;
  fullName?: string | null;
}

export type CustomerContactResolver = (
  customerId: string
) => Promise<CustomerContactInfo | null>;

export interface NotificationDispatcherPort {
  isConfigured(): boolean;
  sendCustomerRecoveryOtp(params: {
    email: string | null;
    mobile: string | null;
    channel: 'email' | 'mobile';
    otpCode: string;
    expiresInMinutes: number;
  }): Promise<void>;
  sendCustomerContactVerification(params: {
    email: string | null;
    mobile: string | null;
    otpCode: string;
    expiresInMinutes: number;
  }): Promise<void>;
  sendAdminRecoveryNotice(params: {
    adminId: string;
    email: string;
    recoveryToken: string;
    expiresInMinutes: number;
  }): Promise<void>;
  sendAdminStaffInvite(params: {
    staffId: string;
    name: string;
    email: string;
    role: string;
    inviteToken: string;
    expiresInMinutes: number;
  }): Promise<void>;
  sendDeliveryOtp?(params: {
    orderId: string;
    orderNumber: string;
    customerName: string;
    mobile: string;
    otpCode: string;
    expiresInMinutes: number;
  }): Promise<void>;
  sendDeliveryConfirmedNotice?(params: {
    orderId: string;
    orderNumber: string;
    customerName: string;
    mobile: string;
    verifiedAtIst: string;
  }): Promise<void>;
  sendOrderConfirmedNotice?(params: {
    orderId: string;
    orderNumber: string;
    customerId: string;
    invoiceNumber?: string | null;
    amountPaise: number;
    idempotencyKey?: string;
  }): Promise<{ providerRef?: string | null } | void>;
  sendOrderRefundRequiredNotice?(params: {
    orderId: string;
    orderNumber: string;
    customerId: string;
    gatewayOrderRef: string;
    cfPaymentId?: string | null;
    reason: string;
    duplicatePayment?: boolean;
    idempotencyKey?: string;
  }): Promise<{ providerRef?: string | null } | void>;
}

export interface NotificationLogger {
  info?(meta: Record<string, unknown>, message: string): void;
  warn?(meta: Record<string, unknown>, message: string): void;
  error?(meta: Record<string, unknown>, message: string): void;
}

export interface NotificationConfig {
  resendApiKey?: string;
  resendFromEmail?: string;
  resendBaseUrl?: string;
  msg91AuthKey?: string;
  msg91SenderId?: string;
  msg91BaseUrl?: string;
  msg91RecoveryOtpTemplateId?: string;
  msg91ContactVerifyTemplateId?: string;
  msg91DeliveryOtpTemplateId?: string;
  msg91DeliveryConfirmedTemplateId?: string;
  msg91OrderConfirmedTemplateId?: string;
  opsAlertEmail?: string;
  timeoutMs?: number;
  maxIdempotentRetries?: number;
}

export interface NotificationAdapterOptions {
  fetchImpl?: typeof fetch;
  logger?: NotificationLogger;
  resolveCustomerContact?: CustomerContactResolver;
  now?: () => number;
}
