import { createHmac, timingSafeEqual } from 'node:crypto';
import type { AppEnv } from '../../config/env.js';
import {
  BadGatewayError,
  GatewayTimeoutError,
  ServiceUnavailableError,
} from '../../utils/errors.js';
import type { PaymentProviderPort } from './ports.js';
import type {
  CashfreeCreateOrderInput,
  CashfreeCreateOrderResult,
  CashfreePaymentStatusResult,
  CashfreeRefundInput,
  CashfreeRefundResult,
  CashfreeVerifiedPaymentState,
} from './types.js';

interface CashfreeApiOrderResponse {
  cf_order_id?: string | number;
  order_id?: string;
  payment_session_id?: string;
  order_status?: string;
  order_amount?: number;
  order_currency?: string;
}

interface CashfreeApiPaymentRow {
  cf_payment_id?: string | number;
  payment_status?: string;
  payment_amount?: number;
  payment_currency?: string;
  payment_message?: string;
}

interface CashfreeApiRefundResponse {
  cf_refund_id?: string | number;
  refund_id?: string;
  refund_status?: string;
  refund_amount?: number;
}

function normalizeCashfreeRefundStatus(
  rawStatus: string | undefined
): CashfreeRefundResult['refundStatus'] {
  switch ((rawStatus ?? '').toUpperCase()) {
    case 'SUCCESS':
      return 'SUCCESS';
    case 'CANCELLED':
      return 'CANCELLED';
    case 'ONHOLD':
      return 'ONHOLD';
    default:
      return 'PENDING';
  }
}

function normalizeCashfreePaymentState(rawStatus: string | undefined): CashfreeVerifiedPaymentState {
  switch ((rawStatus ?? '').toUpperCase()) {
    case 'SUCCESS':
    case 'PAID':
      return 'PAID';
    case 'PENDING':
      return 'PENDING';
    case 'FAILED':
      return 'FAILED';
    case 'USER_DROPPED':
    case 'CANCELLED':
      return 'USER_DROPPED';
    default:
      return 'NOT_ATTEMPTED';
  }
}

/**
 * Cashfree Payment Gateway HTTP adapter (`2025-01-01` / `2023-08-01`).
 * Never exposes `x-client-id`, `x-client-secret`, or webhook secrets outside backend memory.
 */
export class CashfreeHttpAdapter implements PaymentProviderPort {
  private readonly baseUrl: string;

  constructor(private readonly env: AppEnv) {
    this.baseUrl =
      env.cashfree.env === 'PRODUCTION'
        ? 'https://api.cashfree.com/pg'
        : 'https://sandbox.cashfree.com/pg';
  }

  public isConfigured(): boolean {
    return this.env.cashfree.configured;
  }

  private requireCredentials(): {
    appId: string;
    secretKey: string;
    webhookSecret: string;
    apiVersion: string;
  } {
    if (
      !this.env.cashfree.configured ||
      !this.env.cashfree.appId ||
      !this.env.cashfree.secretKey ||
      !this.env.cashfree.webhookSecret
    ) {
      throw new ServiceUnavailableError(
        'Cashfree payment gateway credentials are not configured.',
        'PAYMENT_SERVICE_UNCONFIGURED'
      );
    }

    return {
      appId: this.env.cashfree.appId,
      secretKey: this.env.cashfree.secretKey,
      webhookSecret: this.env.cashfree.webhookSecret,
      apiVersion: this.env.cashfree.apiVersion,
    };
  }

  private async requestJson<T>(
    path: string,
    init: { method: 'GET' | 'POST'; body?: unknown; extraHeaders?: Record<string, string> }
  ): Promise<T> {
    const creds = this.requireCredentials();
    const url = `${this.baseUrl}${path}`;

    let response: Response;
    try {
      response = await fetch(url, {
        method: init.method,
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          'x-client-id': creds.appId,
          'x-client-secret': creds.secretKey,
          'x-api-version': creds.apiVersion,
          ...(init.extraHeaders ?? {}),
        },
        ...(init.body !== undefined ? { body: JSON.stringify(init.body) } : {}),
        signal: AbortSignal.timeout(this.env.cashfree.timeoutMs),
      });
    } catch (error) {
      if (
        error instanceof Error &&
        (error.name === 'TimeoutError' || error.name === 'AbortError')
      ) {
        throw new GatewayTimeoutError(
          'Cashfree payment gateway request timed out.',
          'PAYMENT_PROVIDER_TIMEOUT'
        );
      }
      throw new BadGatewayError(
        'Unable to reach Cashfree payment gateway.',
        'PAYMENT_PROVIDER_UNAVAILABLE'
      );
    }

    if (!response.ok) {
      throw new BadGatewayError(
        `Cashfree payment gateway returned HTTP ${response.status}.`,
        'PAYMENT_PROVIDER_ERROR',
        { statusCode: response.status }
      );
    }

    return (await response.json()) as T;
  }

  public async createGatewayOrder(
    input: CashfreeCreateOrderInput
  ): Promise<CashfreeCreateOrderResult> {
    const orderAmountRupees = Number((input.amountPaise / 100).toFixed(2));
    const returnUrl = input.returnUrl ?? this.env.cashfree.returnUrl;

    const payload = {
      order_id: input.gatewayOrderRef,
      order_amount: orderAmountRupees,
      order_currency: input.currency,
      customer_details: {
        customer_id: input.customer.id,
        customer_name: input.customer.name,
        customer_email: input.customer.email,
        customer_phone: input.customer.phone,
      },
      ...(returnUrl ? { order_meta: { return_url: returnUrl } } : {}),
    };

    const data = await this.requestJson<CashfreeApiOrderResponse>('/orders', {
      method: 'POST',
      body: payload,
      extraHeaders: input.idempotencyKey
        ? { 'x-idempotency-key': input.idempotencyKey }
        : undefined,
    });

    if (!data.payment_session_id || !data.order_id) {
      throw new BadGatewayError(
        'Cashfree Create Order response missed required payment_session_id.',
        'PAYMENT_PROVIDER_ERROR'
      );
    }

    return {
      cfOrderId: String(data.cf_order_id ?? ''),
      gatewayOrderRef: data.order_id,
      paymentSessionId: data.payment_session_id,
      paymentGatewayUrl: null,
      orderStatus: data.order_status ?? 'ACTIVE',
    };
  }

  public async fetchOrderPaymentStatus(
    gatewayOrderRef: string
  ): Promise<CashfreePaymentStatusResult> {
    const encodedOrderId = encodeURIComponent(gatewayOrderRef);

    const [orderData, paymentsData] = await Promise.all([
      this.requestJson<CashfreeApiOrderResponse>(`/orders/${encodedOrderId}`, {
        method: 'GET',
      }),
      this.requestJson<CashfreeApiPaymentRow[]>(`/orders/${encodedOrderId}/payments`, {
        method: 'GET',
      }),
    ]);

    const orderAmountPaise = Math.round(Number(orderData.order_amount ?? 0) * 100);
    const orderCurrency = String(orderData.order_currency ?? 'INR').toUpperCase();
    const payments = Array.isArray(paymentsData) ? paymentsData : [];

    // Prefer confirmed PAID attempt, otherwise inspect latest attempt or fall back to Cashfree order_status
    const paidAttempt = payments.find(
      (p) => normalizeCashfreePaymentState(p.payment_status) === 'PAID'
    );
    const chosen = paidAttempt ?? payments[0];

    let paymentStatus: CashfreeVerifiedPaymentState = chosen
      ? normalizeCashfreePaymentState(chosen.payment_status)
      : 'NOT_ATTEMPTED';

    if ((orderData.order_status ?? '').toUpperCase() === 'PAID') {
      paymentStatus = 'PAID';
    }

    const chosenAmountPaise =
      chosen?.payment_amount !== undefined
        ? Math.round(Number(chosen.payment_amount) * 100)
        : orderAmountPaise;
    const chosenCurrency = chosen?.payment_currency
      ? String(chosen.payment_currency).toUpperCase()
      : orderCurrency;

    return {
      gatewayOrderRef: orderData.order_id ?? gatewayOrderRef,
      cfOrderId: orderData.cf_order_id ? String(orderData.cf_order_id) : null,
      cfPaymentId: chosen?.cf_payment_id ? String(chosen.cf_payment_id) : null,
      orderAmountPaise: chosenAmountPaise,
      orderCurrency: chosenCurrency,
      paymentStatus,
      paymentMessage: chosen?.payment_message,
    };
  }

  /**
   * Verifies Cashfree webhook HMAC-SHA256 signature over `${timestamp}${rawBody}` and enforces
   * the configured anti-replay timestamp tolerance window.
   */
  public verifyWebhookSignature(params: {
    signatureHeader?: string;
    timestampHeader?: string;
    rawBody: string;
  }): boolean {
    if (!this.env.cashfree.configured || !this.env.cashfree.webhookSecret) {
      return false;
    }

    const signature = params.signatureHeader?.trim();
    const timestamp = params.timestampHeader?.trim();
    if (!signature || !timestamp || !params.rawBody) {
      return false;
    }

    const numericTs = Number(timestamp);
    if (!Number.isFinite(numericTs) || numericTs <= 0) {
      return false;
    }

    // Cashfree transmits `x-webhook-timestamp` in epoch milliseconds (normalize seconds defensively)
    const timestampMs = numericTs < 1_000_000_000_000 ? numericTs * 1000 : numericTs;
    const maxSkewMs = this.env.cashfree.webhookToleranceSeconds * 1000;
    if (Math.abs(Date.now() - timestampMs) > maxSkewMs) {
      return false;
    }

    const signedPayload = `${timestamp}${params.rawBody}`;
    const expectedBase64 = createHmac('sha256', this.env.cashfree.webhookSecret)
      .update(signedPayload, 'utf8')
      .digest('base64');

    const actualBuf = Buffer.from(signature, 'utf8');
    const expectedBuf = Buffer.from(expectedBase64, 'utf8');
    if (actualBuf.length !== expectedBuf.length) {
      return false;
    }

    return timingSafeEqual(actualBuf, expectedBuf);
  }

  /**
   * Initiates a refund against Cashfree PG `/orders/{order_id}/refunds`.
   * Preserves exact provider `refund_status` (`SUCCESS | PENDING | ONHOLD | CANCELLED`)
   * so calling services do not prematurely mark unconfirmed refunds as completed.
   */
  public async initiateRefund(input: CashfreeRefundInput): Promise<CashfreeRefundResult> {
    const encodedOrderId = encodeURIComponent(input.gatewayOrderRef);
    const refundAmountRupees = Number((input.refundAmountPaise / 100).toFixed(2));

    const data = await this.requestJson<CashfreeApiRefundResponse>(
      `/orders/${encodedOrderId}/refunds`,
      {
        method: 'POST',
        body: {
          refund_id: input.refundId,
          refund_amount: refundAmountRupees,
          refund_note: input.refundNote,
        },
        extraHeaders: {
          'x-idempotency-key': input.refundId,
        },
      }
    );

    if (!data.refund_id) {
      throw new BadGatewayError(
        'Cashfree Create Refund response missed required refund_id.',
        'PAYMENT_PROVIDER_ERROR'
      );
    }

    return {
      cfRefundId: String(data.cf_refund_id ?? ''),
      refundId: data.refund_id,
      refundStatus: normalizeCashfreeRefundStatus(data.refund_status),
      refundAmountPaise:
        data.refund_amount !== undefined
          ? Math.round(Number(data.refund_amount) * 100)
          : input.refundAmountPaise,
    };
  }

  /**
   * Fetches authoritative refund status from Cashfree PG `GET /orders/{order_id}/refunds/{refund_id}`.
   */
  public async fetchRefundStatus(
    gatewayOrderRef: string,
    refundId: string
  ): Promise<CashfreeRefundResult> {
    const encodedOrderId = encodeURIComponent(gatewayOrderRef);
    const encodedRefundId = encodeURIComponent(refundId);

    const data = await this.requestJson<CashfreeApiRefundResponse>(
      `/orders/${encodedOrderId}/refunds/${encodedRefundId}`,
      { method: 'GET' }
    );

    return {
      cfRefundId: String(data.cf_refund_id ?? ''),
      refundId: data.refund_id ?? refundId,
      refundStatus: normalizeCashfreeRefundStatus(data.refund_status),
      refundAmountPaise:
        data.refund_amount !== undefined ? Math.round(Number(data.refund_amount) * 100) : 0,
    };
  }
}
