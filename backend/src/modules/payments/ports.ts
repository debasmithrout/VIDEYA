import { ServiceUnavailableError } from '../../utils/errors.js';
import type { OrderRecord } from '../orders/types.js';
import type {
  CashfreeCreateOrderInput,
  CashfreeCreateOrderResult,
  CashfreePaymentStatusResult,
  CashfreeRefundInput,
  CashfreeRefundResult,
  PaymentTransactionRecord,
  PaymentTransactionStatus,
  ReconcileCashfreePaymentInput,
  ReconcileCashfreePaymentResult,
  ReconcileOrderRefundSettlementInput,
  ReconcileOrderRefundSettlementResult,
  WebhookEventDedupeInput,
} from './types.js';

export interface PaymentProviderPort {
  isConfigured(): boolean;
  createGatewayOrder(input: CashfreeCreateOrderInput): Promise<CashfreeCreateOrderResult>;
  fetchOrderPaymentStatus(gatewayOrderRef: string): Promise<CashfreePaymentStatusResult>;
  verifyWebhookSignature(params: {
    signatureHeader?: string;
    timestampHeader?: string;
    rawBody: string;
  }): boolean;
  initiateRefund?(input: CashfreeRefundInput): Promise<CashfreeRefundResult>;
  fetchRefundStatus?(gatewayOrderRef: string, refundId: string): Promise<CashfreeRefundResult>;
}

export interface CreatePaymentTransactionInput {
  orderId: string;
  customerId: string;
  gatewayOrderRef: string;
  provider: 'cashfree' | 'cod';
  cfOrderId?: string | null;
  paymentSessionId?: string | null;
  paymentGatewayUrl?: string | null;
  amountPaise: number;
  currency: 'INR';
  status: PaymentTransactionStatus;
}

export interface UpdatePaymentTransactionPatch {
  cfOrderId?: string | null;
  cfPaymentId?: string | null;
  paymentSessionId?: string | null;
  paymentGatewayUrl?: string | null;
  status?: PaymentTransactionStatus;
  failureReason?: string | null;
  signatureVerified?: boolean;
}

export interface PaymentRepositoryPort {
  isConfigured(): boolean;
  createTransaction(input: CreatePaymentTransactionInput): Promise<PaymentTransactionRecord>;
  findLatestByOrderId(orderId: string): Promise<PaymentTransactionRecord | null>;
  findByGatewayOrderRef(gatewayOrderRef: string): Promise<PaymentTransactionRecord | null>;
  updateTransaction(
    id: string,
    patch: UpdatePaymentTransactionPatch
  ): Promise<PaymentTransactionRecord | null>;
  recordWebhookEventIfNew(input: WebhookEventDedupeInput): Promise<{ inserted: boolean }>;
  reconcileCashfreePaymentAtomic(
    input: ReconcileCashfreePaymentInput
  ): Promise<ReconcileCashfreePaymentResult<OrderRecord>>;
  reconcileOrderRefundSettlementAtomic(
    input: ReconcileOrderRefundSettlementInput
  ): Promise<ReconcileOrderRefundSettlementResult<OrderRecord>>;
}

function unconfiguredPaymentProviderError(): ServiceUnavailableError {
  return new ServiceUnavailableError(
    'Cashfree payment gateway credentials are not configured yet.',
    'PAYMENT_SERVICE_UNCONFIGURED'
  );
}

function unconfiguredPaymentRepoError(): ServiceUnavailableError {
  return new ServiceUnavailableError(
    'Supabase payment transaction integration is not configured yet.',
    'DATABASE_SERVICE_UNCONFIGURED'
  );
}

export function createUnconfiguredPaymentProvider(): PaymentProviderPort {
  return {
    isConfigured: () => false,
    createGatewayOrder: async () => {
      throw unconfiguredPaymentProviderError();
    },
    fetchOrderPaymentStatus: async () => {
      throw unconfiguredPaymentProviderError();
    },
    verifyWebhookSignature: () => false,
    initiateRefund: async () => {
      throw unconfiguredPaymentProviderError();
    },
  };
}

export function createUnconfiguredPaymentRepository(): PaymentRepositoryPort {
  return {
    isConfigured: () => false,
    createTransaction: async () => {
      throw unconfiguredPaymentRepoError();
    },
    findLatestByOrderId: async () => {
      throw unconfiguredPaymentRepoError();
    },
    findByGatewayOrderRef: async () => {
      throw unconfiguredPaymentRepoError();
    },
    updateTransaction: async () => {
      throw unconfiguredPaymentRepoError();
    },
    recordWebhookEventIfNew: async () => {
      throw unconfiguredPaymentRepoError();
    },
    reconcileCashfreePaymentAtomic: async () => {
      throw unconfiguredPaymentRepoError();
    },
    reconcileOrderRefundSettlementAtomic: async () => {
      throw unconfiguredPaymentRepoError();
    },
  };
}
