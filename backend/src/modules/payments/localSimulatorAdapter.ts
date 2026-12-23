import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { NotFoundError } from '../../utils/errors.js';
import type { PaymentProviderPort } from './ports.js';
import type {
  CashfreeCreateOrderInput,
  CashfreeCreateOrderResult,
  CashfreePaymentStatusResult,
  CashfreeRefundInput,
  CashfreeRefundResult,
  CashfreeVerifiedPaymentState,
} from './types.js';

export const LOCAL_SIM_PAYMENT_WEBHOOK_SECRET = 'local-sim-payment-webhook-secret';
export const LOCAL_SIM_SESSION_PREFIX = 'sim_session_';

interface SimulatedGatewayOrder {
  gatewayOrderRef: string;
  cfOrderId: string;
  cfPaymentId: string | null;
  paymentSessionId: string;
  orderAmountPaise: number;
  orderCurrency: string;
  paymentStatus: CashfreeVerifiedPaymentState;
  paymentMessage?: string;
}

/**
 * Deterministic in-process PaymentProviderPort simulator for LOCAL manual QA only.
 * Never makes any network calls to Cashfree or any external payment gateway.
 * Real backend verification, amount/currency matching, atomic DB reconciliation,
 * invoice issuance, and order state transitions continue to run identically.
 */
export class LocalPaymentSimulatorAdapter implements PaymentProviderPort {
  public readonly isLocalSimulator = true;
  private readonly orders = new Map<string, SimulatedGatewayOrder>();
  private readonly refunds = new Map<string, CashfreeRefundResult>();

  public isConfigured(): boolean {
    return true;
  }

  public async createGatewayOrder(
    input: CashfreeCreateOrderInput
  ): Promise<CashfreeCreateOrderResult> {
    const existing = this.orders.get(input.gatewayOrderRef);
    if (existing) {
      return {
        cfOrderId: existing.cfOrderId,
        gatewayOrderRef: existing.gatewayOrderRef,
        paymentSessionId: existing.paymentSessionId,
        paymentGatewayUrl: null,
        orderStatus: existing.paymentStatus === 'PAID' ? 'PAID' : 'ACTIVE',
      };
    }

    const cfOrderId = `SIM-CF-${randomBytes(4).toString('hex').toUpperCase()}`;
    const paymentSessionId = `${LOCAL_SIM_SESSION_PREFIX}${input.gatewayOrderRef}`;

    this.orders.set(input.gatewayOrderRef, {
      gatewayOrderRef: input.gatewayOrderRef,
      cfOrderId,
      cfPaymentId: null,
      paymentSessionId,
      orderAmountPaise: input.amountPaise,
      orderCurrency: input.currency.toUpperCase(),
      paymentStatus: 'PENDING',
      paymentMessage: 'Awaiting simulated local payment action.',
    });

    return {
      cfOrderId,
      gatewayOrderRef: input.gatewayOrderRef,
      paymentSessionId,
      paymentGatewayUrl: null,
      orderStatus: 'ACTIVE',
    };
  }

  /**
   * Sets the simulated gateway outcome for an existing gatewayOrderRef so that
   * calling the real `POST /checkout/payments/verify` reconciles it authoritatively.
   */
  public setSimulatedOutcome(params: {
    gatewayOrderRef: string;
    outcome: CashfreeVerifiedPaymentState;
    amountPaise?: number;
    currency?: string;
    message?: string;
  }): SimulatedGatewayOrder {
    let record = this.orders.get(params.gatewayOrderRef);
    if (!record) {
      if (params.amountPaise === undefined) {
        throw new NotFoundError('Simulated payment order not found in local simulator.');
      }
      record = {
        gatewayOrderRef: params.gatewayOrderRef,
        cfOrderId: `SIM-CF-${randomBytes(4).toString('hex').toUpperCase()}`,
        cfPaymentId: null,
        paymentSessionId: `${LOCAL_SIM_SESSION_PREFIX}${params.gatewayOrderRef}`,
        orderAmountPaise: params.amountPaise,
        orderCurrency: (params.currency ?? 'INR').toUpperCase(),
        paymentStatus: 'PENDING',
      };
      this.orders.set(params.gatewayOrderRef, record);
    }

    record.paymentStatus = params.outcome;
    record.cfPaymentId =
      params.outcome === 'PAID' || params.outcome === 'FAILED'
        ? `SIM-PAY-${randomBytes(4).toString('hex').toUpperCase()}`
        : null;
    record.paymentMessage =
      params.message ??
      (params.outcome === 'PAID'
        ? 'Simulated local payment completed successfully.'
        : params.outcome === 'FAILED'
          ? 'Simulated local payment failed.'
          : params.outcome === 'USER_DROPPED'
            ? 'Simulated local payment cancelled by user.'
            : 'Simulated local payment is pending.');

    return { ...record };
  }

  public async fetchOrderPaymentStatus(
    gatewayOrderRef: string
  ): Promise<CashfreePaymentStatusResult> {
    const record = this.orders.get(gatewayOrderRef);
    if (!record) {
      throw new NotFoundError(
        `Local simulated payment order "${gatewayOrderRef}" was not found (process may have restarted).`
      );
    }

    return {
      gatewayOrderRef: record.gatewayOrderRef,
      cfOrderId: record.cfOrderId,
      cfPaymentId: record.cfPaymentId,
      orderAmountPaise: record.orderAmountPaise,
      orderCurrency: record.orderCurrency,
      paymentStatus: record.paymentStatus,
      paymentMessage: record.paymentMessage,
    };
  }

  public verifyWebhookSignature(params: {
    signatureHeader?: string;
    timestampHeader?: string;
    rawBody: string;
  }): boolean {
    if (!params.signatureHeader || !params.timestampHeader) {
      return false;
    }
    const signedPayload = `${params.timestampHeader}${params.rawBody}`;
    const expected = createHmac('sha256', LOCAL_SIM_PAYMENT_WEBHOOK_SECRET)
      .update(signedPayload, 'utf8')
      .digest('base64');
    const a = Buffer.from(expected, 'utf8');
    const b = Buffer.from(params.signatureHeader, 'utf8');
    return a.length === b.length && timingSafeEqual(a, b);
  }

  public async initiateRefund(input: CashfreeRefundInput): Promise<CashfreeRefundResult> {
    const key = `${input.gatewayOrderRef}:${input.refundId}`;
    const existing = this.refunds.get(key);
    if (existing) {
      return existing;
    }

    const result: CashfreeRefundResult = {
      cfRefundId: `SIM-RFD-${randomBytes(4).toString('hex').toUpperCase()}`,
      refundId: input.refundId,
      refundStatus: 'SUCCESS',
      refundAmountPaise: input.refundAmountPaise,
    };
    this.refunds.set(key, result);
    return result;
  }

  public async fetchRefundStatus(
    gatewayOrderRef: string,
    refundId: string
  ): Promise<CashfreeRefundResult> {
    const key = `${gatewayOrderRef}:${refundId}`;
    const existing = this.refunds.get(key);
    if (!existing) {
      throw new NotFoundError(`Simulated refund "${refundId}" was not found.`);
    }
    return existing;
  }
}
