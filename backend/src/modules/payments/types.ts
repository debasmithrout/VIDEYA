export type PaymentProviderId = 'cashfree' | 'cod';

export type PaymentTransactionStatus =
  | 'pending'
  | 'paid'
  | 'failed'
  | 'initiation_failed'
  | 'refunded';

export type CashfreeVerifiedPaymentState =
  | 'PAID'
  | 'PENDING'
  | 'FAILED'
  | 'USER_DROPPED'
  | 'NOT_ATTEMPTED';

export interface PaymentTransactionRecord {
  id: string;
  orderId: string;
  customerId: string;
  gatewayOrderRef: string;
  provider: PaymentProviderId;
  cfOrderId: string | null;
  cfPaymentId: string | null;
  paymentSessionId: string | null;
  paymentGatewayUrl: string | null;
  amountPaise: number;
  currency: 'INR';
  status: PaymentTransactionStatus;
  failureReason: string | null;
  signatureVerified: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CashfreeCreateOrderInput {
  gatewayOrderRef: string;
  amountPaise: number;
  currency: 'INR';
  customer: {
    id: string;
    name: string;
    email: string;
    phone: string;
  };
  returnUrl?: string;
  idempotencyKey?: string;
}

export interface CashfreeCreateOrderResult {
  cfOrderId: string;
  gatewayOrderRef: string;
  paymentSessionId: string;
  paymentGatewayUrl: string | null;
  orderStatus: string;
}

export interface CashfreePaymentStatusResult {
  gatewayOrderRef: string;
  cfOrderId: string | null;
  cfPaymentId: string | null;
  orderAmountPaise: number;
  orderCurrency: string;
  paymentStatus: CashfreeVerifiedPaymentState;
  paymentMessage?: string;
}

export interface WebhookEventDedupeInput {
  provider: 'cashfree';
  eventKey: string;
  eventType: string;
  gatewayOrderRef: string;
  payloadHash: string;
}

export interface CashfreeRefundInput {
  gatewayOrderRef: string;
  refundId: string;
  refundAmountPaise: number;
  refundNote: string;
}

export interface CashfreeRefundResult {
  cfRefundId: string;
  refundId: string;
  refundStatus: 'SUCCESS' | 'PENDING' | 'CANCELLED' | 'ONHOLD';
  refundAmountPaise: number;
}
