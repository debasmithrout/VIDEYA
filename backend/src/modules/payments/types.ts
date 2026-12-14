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

export type CashfreeReconciliationOutcome =
  | 'confirmed'
  | 'already_reconciled'
  | 'refund_required'
  | 'failed'
  | 'pending_no_op';

export interface ReconcileCashfreePaymentInput {
  orderId: string;
  gatewayOrderRef: string;
  verifiedState: CashfreeVerifiedPaymentState;
  cfOrderId: string | null;
  cfPaymentId: string | null;
  amountPaise: number;
  currency: 'INR';
  invoiceNumber: string;
  reconciledAtIso: string;
  failureReason?: string | null;
  fromWebhook: boolean;
  trackingEvent: {
    key: 'payment_confirmed' | 'order_placed';
    label: string;
    status: 'completed' | 'current' | 'upcoming';
    timestamp: string;
    description: string;
    locationOrHub?: string | null;
  } | null;
}

export interface ReconcileCashfreePaymentResult<TOrder = unknown> {
  outcome: CashfreeReconciliationOutcome;
  order: TOrder;
  paymentTransaction: PaymentTransactionRecord | null;
  outboxEventQueued: boolean;
}

export interface ReconcileOrderRefundSettlementInput {
  refundId: string;
  gatewayOrderRef: string;
  cfRefundId: string | null;
  cfPaymentId: string | null;
  refundStatus: 'SUCCESS' | 'FAILED' | 'CANCELLED';
  amountPaise: number;
  settledAtIst: string;
  trackingEvent: {
    key:
      | 'order_placed'
      | 'payment_confirmed'
      | 'processing'
      | 'packed'
      | 'shipped'
      | 'out_for_delivery'
      | 'delivered';
    label: string;
    status: 'completed' | 'current' | 'upcoming';
    timestamp: string;
    description: string;
    locationOrHub?: string | null;
  } | null;
}

export interface ReconcileOrderRefundSettlementResult<TOrder = unknown> {
  settled: boolean;
  replayed: boolean;
  refundStatus: 'pending' | 'completed' | 'failed';
  order: TOrder;
}
