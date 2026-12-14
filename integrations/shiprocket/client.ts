import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import {
  ShiprocketConfigurationError,
  ShiprocketProviderError,
  ShiprocketTimeoutError,
  ShiprocketValidationError,
} from './errors.ts';
import type {
  CodServiceabilityResult,
  CreateReversePickupInput,
  CreateReversePickupResult,
  CreateShipmentInput,
  CreateShipmentResult,
  ShippingProviderPort,
  ShippingQuoteInput,
  ShippingQuoteResult,
  ShiprocketAdapterOptions,
  ShiprocketConfig,
  ShiprocketLogger,
} from './types.ts';

const PLACEHOLDER_RE = /^(your-|placeholder|example|changeme)/i;
const PIN_CODE_RE = /^[1-9][0-9]{5}$/;
const DEFAULT_BASE_URL = 'https://apiv2.shiprocket.in/v1/external';
const DEFAULT_PICKUP_LOCATION = 'Primary';
const DEFAULT_TIMEOUT_MS = 8000;
const DEFAULT_TOKEN_TTL_MS = 9 * 24 * 60 * 60 * 1000;
const DEFAULT_REFRESH_MARGIN_MS = 15 * 60 * 1000;
const DEFAULT_MAX_COD_PAYABLE_PAISE = 5_000_000; // INR 50,000 default threshold

interface ShiprocketAuthResponse {
  token?: string;
  email?: string;
  id?: number | string;
}

interface ShiprocketPickupAddressesResponse {
  data?: {
    shipping_address?: Array<{
      id?: number;
      pickup_location?: string;
      pin_code?: string | number;
      status?: number;
      is_primary_location?: number;
      address?: string;
      city?: string;
      state?: string;
      phone?: string;
      name?: string;
      email?: string;
    }>;
  };
}

interface ShiprocketCourierCompany {
  courier_company_id?: number;
  courier_name?: string;
  rate?: number | string;
  freight_charge?: number | string;
  cod?: number;
  cod_charges?: number | string;
  etd?: string;
  estimated_delivery_days?: string | number;
  blocked?: number;
}

interface ShiprocketServiceabilityResponse {
  status?: number;
  message?: string;
  data?: {
    recommended_courier_company_id?: number | null;
    available_courier_companies?: ShiprocketCourierCompany[];
  };
}

interface ShiprocketCreateOrderResponse {
  order_id?: number | string;
  shipment_id?: number | string;
  status?: string;
  awb_code?: string;
  courier_name?: string;
}

interface ShiprocketAssignAwbResponse {
  awb_assign_status?: number;
  response?: {
    data?: {
      awb_code?: string;
      courier_company_id?: number;
      courier_name?: string;
      shipment_id?: number | string;
    };
  };
}

interface PickupMetadata {
  pinCode: string;
  pickupLocation: string;
  warehouseName?: string;
  warehouseAddress?: string;
  warehouseCity?: string;
  warehouseState?: string;
  warehousePhone?: string;
  warehouseEmail?: string;
}

function cleanEnvValue(value: string | undefined): string | undefined {
  if (!value) return undefined;
  const trimmed = value.trim();
  if (!trimmed || PLACEHOLDER_RE.test(trimmed)) return undefined;
  return trimmed;
}

function sha256Digest(value: string): Buffer {
  return createHash('sha256').update(value, 'utf8').digest();
}

function timingSafeStringMatch(expected: string, actual: string): boolean {
  return timingSafeEqual(sha256Digest(expected), sha256Digest(actual));
}

function normalizeTenDigitPhone(raw: string, fieldName: string): string {
  const digits = raw.replace(/\D/g, '');
  const ten = digits.length >= 10 ? digits.slice(-10) : digits;
  if (!/^[6-9][0-9]{9}$/.test(ten)) {
    throw new ShiprocketValidationError(
      `Invalid Indian mobile number for ${fieldName}.`,
      { field: fieldName }
    );
  }
  return ten;
}

function assertValidPinCode(pinCode: string, fieldName: string): string {
  const trimmed = pinCode.trim();
  if (!PIN_CODE_RE.test(trimmed)) {
    throw new ShiprocketValidationError(`Invalid 6-digit destination PIN code for ${fieldName}.`, {
      field: fieldName,
    });
  }
  return trimmed;
}

function extractJwtExpiryMs(token: string, nowMs: number): number | null {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  try {
    const decoded = JSON.parse(Buffer.from(parts[1]!, 'base64url').toString('utf8')) as {
      exp?: unknown;
    };
    if (typeof decoded.exp === 'number' && Number.isFinite(decoded.exp) && decoded.exp > 0) {
      const expMs = decoded.exp * 1000;
      if (expMs > nowMs) return expMs;
    }
  } catch {
    return null;
  }
  return null;
}

function formatShiprocketOrderDate(nowMs: number): string {
  const ist = new Date(nowMs + 5.5 * 60 * 60 * 1000);
  const yyyy = ist.getUTCFullYear();
  const mm = String(ist.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(ist.getUTCDate()).padStart(2, '0');
  const hh = String(ist.getUTCHours()).padStart(2, '0');
  const min = String(ist.getUTCMinutes()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd} ${hh}:${min}`;
}

function parseApiErrorDetail(bodyText: string): { message?: string } {
  try {
    const parsed = JSON.parse(bodyText) as { message?: unknown; errors?: unknown };
    if (typeof parsed.message === 'string' && parsed.message.trim().length > 0) {
      return { message: parsed.message.trim().slice(0, 240) };
    }
  } catch {
    // Non-JSON upstream error body; omit raw body from logs/messages
  }
  return {};
}

function paiseToRupees(paise: number): number {
  return Number((paise / 100).toFixed(2));
}

function selectPreferredCourier(
  couriers: ShiprocketCourierCompany[],
  recommendedId?: number | null,
  preferredName?: string
): ShiprocketCourierCompany | undefined {
  const eligible = couriers.filter((c) => Number(c.blocked ?? 0) !== 1 && Number(c.rate ?? 0) >= 0);
  if (eligible.length === 0) return undefined;

  if (preferredName) {
    const needle = preferredName.trim().toLowerCase();
    const byName = eligible.find((c) => (c.courier_name ?? '').toLowerCase().includes(needle));
    if (byName) return byName;
  }

  if (recommendedId) {
    const recommended = eligible.find((c) => c.courier_company_id === recommendedId);
    if (recommended) return recommended;
  }

  return [...eligible].sort((a, b) => Number(a.rate ?? Infinity) - Number(b.rate ?? Infinity))[0];
}

/**
 * Shiprocket HTTP logistics adapter implementing `ShippingProviderPort`.
 * Caches auth tokens in memory with single-flight refresh, transparent 401 token recovery,
 * bounded timeouts, webhook verification, and redacted structured logging.
 */
export class ShiprocketHttpAdapter implements ShippingProviderPort {
  private readonly email?: string;
  private readonly password?: string;
  private readonly webhookToken?: string;
  private readonly webhookSecret?: string;
  private readonly baseUrl: string;
  private readonly configuredPickupPostcode?: string;
  private readonly configuredPickupLocation: string;
  private readonly channelId?: string | number;
  private readonly timeoutMs: number;
  private readonly tokenTtlMs: number;
  private readonly refreshMarginMs: number;
  private readonly maxTransientRetries: number;
  private readonly maxCodPayablePaise: number;
  private readonly returnWarehouseAddress?: ShiprocketConfig['returnWarehouseAddress'];
  private readonly fetchImpl: typeof fetch;
  private readonly logger?: ShiprocketLogger;
  private readonly now: () => number;

  private cachedToken: { token: string; expiresAtMs: number } | null = null;
  private inFlightLogin: Promise<string> | null = null;
  private cachedPickupMeta: PickupMetadata | null = null;
  private inFlightPickupLookup: Promise<PickupMetadata> | null = null;

  constructor(config: ShiprocketConfig, options: ShiprocketAdapterOptions = {}) {
    this.email = cleanEnvValue(config.email);
    this.password = cleanEnvValue(config.password);
    this.webhookToken = cleanEnvValue(config.webhookToken);
    this.webhookSecret = cleanEnvValue(config.webhookSecret);
    this.baseUrl = (config.baseUrl?.trim() || DEFAULT_BASE_URL).replace(/\/+$/, '');
    this.configuredPickupPostcode = cleanEnvValue(config.pickupPostcode);
    this.configuredPickupLocation = config.pickupLocation?.trim() || DEFAULT_PICKUP_LOCATION;
    this.channelId = config.channelId;
    this.timeoutMs = config.timeoutMs && config.timeoutMs > 0 ? config.timeoutMs : DEFAULT_TIMEOUT_MS;
    this.tokenTtlMs = config.tokenTtlMs && config.tokenTtlMs > 0 ? config.tokenTtlMs : DEFAULT_TOKEN_TTL_MS;
    this.refreshMarginMs =
      config.refreshMarginMs !== undefined && config.refreshMarginMs >= 0
        ? config.refreshMarginMs
        : DEFAULT_REFRESH_MARGIN_MS;
    this.maxTransientRetries =
      config.maxTransientRetries !== undefined && config.maxTransientRetries >= 0
        ? config.maxTransientRetries
        : 1;
    this.maxCodPayablePaise =
      config.maxCodPayablePaise && config.maxCodPayablePaise > 0
        ? config.maxCodPayablePaise
        : DEFAULT_MAX_COD_PAYABLE_PAISE;
    this.returnWarehouseAddress = config.returnWarehouseAddress;
    this.fetchImpl = options.fetchImpl ?? fetch;
    this.logger = options.logger;
    this.now = options.now ?? Date.now;
  }

  public isConfigured(): boolean {
    return Boolean(this.email && this.password);
  }

  public invalidateToken(): void {
    this.cachedToken = null;
  }

  private requireCredentials(): { email: string; password: string } {
    if (!this.email || !this.password) {
      throw new ShiprocketConfigurationError();
    }
    return { email: this.email, password: this.password };
  }

  private async authenticate(forceRefresh: boolean): Promise<string> {
    const nowMs = this.now();
    if (
      !forceRefresh &&
      this.cachedToken &&
      nowMs + this.refreshMarginMs < this.cachedToken.expiresAtMs
    ) {
      return this.cachedToken.token;
    }

    if (this.inFlightLogin) {
      return this.inFlightLogin;
    }

    const creds = this.requireCredentials();
    this.inFlightLogin = (async () => {
      const startedAt = this.now();
      let response: Response;
      try {
        response = await this.fetchImpl(`${this.baseUrl}/auth/login`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: JSON.stringify({
            email: creds.email,
            password: creds.password,
          }),
          signal: AbortSignal.timeout(this.timeoutMs),
        });
      } catch (error) {
        this.logger?.error?.({ path: '/auth/login', durationMs: this.now() - startedAt }, 'Shiprocket login request failed');
        if (error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError')) {
          throw new ShiprocketTimeoutError('Shiprocket authentication request timed out.');
        }
        throw new ShiprocketProviderError(
          'Unable to reach Shiprocket authentication endpoint.',
          'SHIPPING_PROVIDER_UNAVAILABLE'
        );
      }

      if (!response.ok) {
        this.logger?.error?.(
          { path: '/auth/login', statusCode: response.status, durationMs: this.now() - startedAt },
          'Shiprocket authentication rejected'
        );
        throw new ShiprocketProviderError(
          `Shiprocket authentication failed with HTTP ${response.status}.`,
          'SHIPPING_PROVIDER_ERROR',
          { statusCode: response.status }
        );
      }

      const data = (await response.json()) as ShiprocketAuthResponse;
      if (!data.token || typeof data.token !== 'string') {
        throw new ShiprocketProviderError(
          'Shiprocket authentication response missed token.',
          'SHIPPING_PROVIDER_ERROR'
        );
      }

      const loginDoneMs = this.now();
      const jwtExpiryMs = extractJwtExpiryMs(data.token, loginDoneMs);
      const boundedExpiryMs = loginDoneMs + this.tokenTtlMs;
      const expiresAtMs = jwtExpiryMs ? Math.min(jwtExpiryMs, boundedExpiryMs) : boundedExpiryMs;

      this.cachedToken = { token: data.token, expiresAtMs };
      this.logger?.info?.(
        { path: '/auth/login', statusCode: response.status, durationMs: loginDoneMs - startedAt },
        'Shiprocket session token acquired'
      );
      return data.token;
    })();

    try {
      return await this.inFlightLogin;
    } finally {
      this.inFlightLogin = null;
    }
  }

  private async requestJson<T>(
    path: string,
    init: {
      method: 'GET' | 'POST';
      body?: unknown;
      idempotencyKey?: string;
      retryOnTransient?: boolean;
    }
  ): Promise<T> {
    this.requireCredentials();
    const url = `${this.baseUrl}${path}`;
    const maxAttempts = 1 + (init.retryOnTransient ? this.maxTransientRetries : 0);
    let authRetried = false;

    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      const token = await this.authenticate(false);
      const startedAt = this.now();
      let response: Response;

      try {
        response = await this.fetchImpl(url, {
          method: init.method,
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
            Authorization: `Bearer ${token}`,
            ...(init.idempotencyKey ? { 'X-Idempotency-Key': init.idempotencyKey } : {}),
          },
          ...(init.body !== undefined ? { body: JSON.stringify(init.body) } : {}),
          signal: AbortSignal.timeout(this.timeoutMs),
        });
      } catch (error) {
        const isTimeout =
          error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError');
        this.logger?.warn?.(
          { path, method: init.method, attempt, isTimeout, durationMs: this.now() - startedAt },
          'Shiprocket API transport error'
        );
        if (init.retryOnTransient && attempt < maxAttempts) {
          continue;
        }
        if (isTimeout) {
          throw new ShiprocketTimeoutError();
        }
        throw new ShiprocketProviderError(
          'Unable to reach Shiprocket shipping API.',
          'SHIPPING_PROVIDER_UNAVAILABLE'
        );
      }

      if (response.status === 401 && !authRetried) {
        authRetried = true;
        this.invalidateToken();
        await this.authenticate(true);
        attempt -= 1; // Do not spend transient retry budget on single 401 token refresh
        continue;
      }

      if (response.status >= 500 && init.retryOnTransient && attempt < maxAttempts) {
        this.logger?.warn?.(
          { path, method: init.method, statusCode: response.status, attempt },
          'Shiprocket API transient 5xx response; retrying'
        );
        continue;
      }

      if (!response.ok) {
        const rawText = await response.text().catch(() => '');
        const detail = parseApiErrorDetail(rawText);
        this.logger?.error?.(
          { path, method: init.method, statusCode: response.status, durationMs: this.now() - startedAt },
          'Shiprocket API returned error status'
        );
        throw new ShiprocketProviderError(
          detail.message
            ? `Shiprocket API error (${response.status}): ${detail.message}`
            : `Shiprocket API returned HTTP ${response.status}.`,
          'SHIPPING_PROVIDER_ERROR',
          { statusCode: response.status }
        );
      }

      this.logger?.info?.(
        { path, method: init.method, statusCode: response.status, durationMs: this.now() - startedAt },
        'Shiprocket API request completed'
      );
      return (await response.json()) as T;
    }

    throw new ShiprocketProviderError('Shiprocket API request exhausted retries.', 'SHIPPING_PROVIDER_ERROR');
  }

  private async resolvePickupMetadata(): Promise<PickupMetadata> {
    if (this.configuredPickupPostcode) {
      return {
        pinCode: assertValidPinCode(this.configuredPickupPostcode, 'SHIPROCKET_PICKUP_POSTCODE'),
        pickupLocation: this.configuredPickupLocation,
        warehouseName: this.returnWarehouseAddress?.name,
        warehouseAddress: this.returnWarehouseAddress?.address,
        warehouseCity: this.returnWarehouseAddress?.city,
        warehouseState: this.returnWarehouseAddress?.state,
        warehousePhone: this.returnWarehouseAddress?.phone,
        warehouseEmail: this.returnWarehouseAddress?.email,
      };
    }

    if (this.cachedPickupMeta) return this.cachedPickupMeta;
    if (this.inFlightPickupLookup) return this.inFlightPickupLookup;

    this.inFlightPickupLookup = (async () => {
      const data = await this.requestJson<ShiprocketPickupAddressesResponse>(
        '/settings/company/pickup',
        { method: 'GET', retryOnTransient: true }
      );
      const list = data.data?.shipping_address ?? [];
      const selected =
        list.find((item) => item.pickup_location === this.configuredPickupLocation && item.pin_code) ??
        list.find((item) => item.is_primary_location === 1 && item.pin_code) ??
        list.find((item) => item.status === 1 && item.pin_code) ??
        list.find((item) => Boolean(item.pin_code));

      if (!selected?.pin_code) {
        throw new ShiprocketConfigurationError(
          'Shiprocket pickup postcode is not configured and no company pickup address was returned.',
          'SHIPPING_CONFIGURATION_UNAVAILABLE'
        );
      }

      const resolved: PickupMetadata = {
        pinCode: assertValidPinCode(String(selected.pin_code), 'pickup_postcode'),
        pickupLocation: selected.pickup_location?.trim() || this.configuredPickupLocation,
        warehouseName: this.returnWarehouseAddress?.name ?? selected.name,
        warehouseAddress: this.returnWarehouseAddress?.address ?? selected.address,
        warehouseCity: this.returnWarehouseAddress?.city ?? selected.city,
        warehouseState: this.returnWarehouseAddress?.state ?? selected.state,
        warehousePhone: this.returnWarehouseAddress?.phone ?? selected.phone,
        warehouseEmail: this.returnWarehouseAddress?.email ?? selected.email,
      };
      this.cachedPickupMeta = resolved;
      return resolved;
    })();

    try {
      return await this.inFlightPickupLookup;
    } finally {
      this.inFlightPickupLookup = null;
    }
  }

  private async fetchServiceability(
    destinationPinCode: string,
    weightKg: number,
    codFlag: 0 | 1
  ): Promise<ShiprocketServiceabilityResponse> {
    const pickup = await this.resolvePickupMetadata();
    const qs = new URLSearchParams({
      pickup_postcode: pickup.pinCode,
      delivery_postcode: destinationPinCode,
      weight: weightKg.toFixed(2),
      cod: String(codFlag),
    });
    return this.requestJson<ShiprocketServiceabilityResponse>(
      `/courier/serviceability/?${qs.toString()}`,
      { method: 'GET', retryOnTransient: true }
    );
  }

  public async calculateShippingQuote(input: ShippingQuoteInput): Promise<ShippingQuoteResult> {
    this.requireCredentials();
    const destinationPin = assertValidPinCode(input.destinationPinCode, 'destinationPinCode');
    if (!Number.isInteger(input.itemCount) || input.itemCount <= 0) {
      throw new ShiprocketValidationError('itemCount must be a positive integer.', {
        field: 'itemCount',
      });
    }
    if (!Number.isInteger(input.subtotalPaise) || input.subtotalPaise < 0) {
      throw new ShiprocketValidationError('subtotalPaise must be a non-negative integer.', {
        field: 'subtotalPaise',
      });
    }
    if (!Number.isFinite(input.totalWeightGrams) || input.totalWeightGrams < 0) {
      throw new ShiprocketValidationError('totalWeightGrams must be a non-negative number.', {
        field: 'totalWeightGrams',
      });
    }

    const weightKg = Math.max(0.5, input.totalWeightGrams > 0 ? input.totalWeightGrams / 1000 : input.itemCount * 0.45);
    const serviceability = await this.fetchServiceability(destinationPin, weightKg, 0);
    const couriers = serviceability.data?.available_courier_companies ?? [];
    const chosen = selectPreferredCourier(
      couriers,
      serviceability.data?.recommended_courier_company_id
    );

    if (!chosen) {
      return {
        serviceable: false,
        deliveryFeePaise: 0,
        packagingFeePaise: 0,
        otherChargesPaise: 0,
        deliveryMethodLabel: 'Unavailable',
        estimatedDispatchText: 'Not serviceable',
        unavailableReason:
          serviceability.message || `No courier service available for PIN code ${destinationPin}.`,
      };
    }

    const numericRate = Number(chosen.rate ?? chosen.freight_charge ?? 0);
    const deliveryFeePaise = Number.isFinite(numericRate) && numericRate >= 0
      ? Math.round(numericRate * 100)
      : 0;
    const courierName = chosen.courier_name?.trim() || 'Shiprocket Surface';
    const estimatedDispatchText = chosen.etd
      ? `Estimated delivery by ${chosen.etd}`
      : chosen.estimated_delivery_days
        ? `Estimated delivery in ${chosen.estimated_delivery_days} days`
        : 'Dispatches within 24-48 hours';

    return {
      serviceable: true,
      deliveryFeePaise,
      packagingFeePaise: 0,
      otherChargesPaise: 0,
      deliveryMethodLabel: `${courierName} Standard`,
      estimatedDispatchText,
      courierName,
    };
  }

  public async checkCodServiceability(
    destinationPinCode: string,
    payablePaise: number
  ): Promise<CodServiceabilityResult> {
    if (!this.isConfigured()) {
      return {
        eligible: false,
        reason: 'Shipping & COD serviceability provider (integrations/shiprocket) is not configured.',
      };
    }

    if (!PIN_CODE_RE.test(destinationPinCode.trim())) {
      return {
        eligible: false,
        reason: 'Destination PIN code is invalid for Cash on Delivery.',
      };
    }

    if (!Number.isInteger(payablePaise) || payablePaise <= 0) {
      return {
        eligible: false,
        reason: 'Cash on Delivery payable amount must be positive.',
      };
    }

    if (payablePaise > this.maxCodPayablePaise) {
      return {
        eligible: false,
        maxCodPayablePaise: this.maxCodPayablePaise,
        reason: `Cash on Delivery is unavailable above INR ${Math.floor(this.maxCodPayablePaise / 100)}.`,
      };
    }

    const serviceability = await this.fetchServiceability(destinationPinCode.trim(), 0.5, 1);
    const couriers = serviceability.data?.available_courier_companies ?? [];
    const codCouriers = couriers.filter((c) => Number(c.blocked ?? 0) !== 1 && Number(c.cod ?? 0) === 1);

    if (codCouriers.length === 0) {
      return {
        eligible: false,
        maxCodPayablePaise: this.maxCodPayablePaise,
        reason: `Cash on Delivery is not serviceable at PIN code ${destinationPinCode.trim()}.`,
      };
    }

    return {
      eligible: true,
      maxCodPayablePaise: this.maxCodPayablePaise,
    };
  }

  public async createShipment(input: CreateShipmentInput): Promise<CreateShipmentResult> {
    this.requireCredentials();
    if (!input.orderId.trim() || !input.orderNumber.trim()) {
      throw new ShiprocketValidationError('orderId and orderNumber are required for createShipment.');
    }
    if (!Array.isArray(input.items) || input.items.length === 0) {
      throw new ShiprocketValidationError('At least one line item is required for createShipment.');
    }

    const pinCode = assertValidPinCode(input.destinationPinCode, 'destinationPinCode');
    const phone = normalizeTenDigitPhone(input.customerPhone, 'customerPhone');
    const pickup = await this.resolvePickupMetadata();

    const [firstName, ...restName] = input.customerName.trim().split(/\s+/);
    const orderSubtotalPaise = input.paymentMethod === 'cod'
      ? input.collectibleAmountPaise
      : input.items.reduce((sum, item) => sum + item.unitSellingPaise * item.quantity, 0);

    const payload = {
      order_id: input.orderNumber.trim(),
      order_date: formatShiprocketOrderDate(this.now()),
      pickup_location: pickup.pickupLocation,
      ...(this.channelId !== undefined ? { channel_id: this.channelId } : {}),
      billing_customer_name: firstName || 'VIDEYA',
      billing_last_name: restName.join(' ') || 'Client',
      billing_address: input.shippingAddressLine.trim(),
      billing_city: input.destinationCity.trim(),
      billing_pincode: pinCode,
      billing_state: input.destinationState.trim(),
      billing_country: 'India',
      billing_phone: phone,
      shipping_is_billing: true,
      order_items: input.items.map((item) => ({
        name: item.name,
        sku: item.sku,
        units: item.quantity,
        selling_price: paiseToRupees(item.unitSellingPaise),
      })),
      payment_method: input.paymentMethod === 'cod' ? 'COD' : 'Prepaid',
      sub_total: paiseToRupees(orderSubtotalPaise),
      length: 35,
      breadth: 28,
      height: 8,
      weight: Math.max(0.5, input.items.reduce((qty, item) => qty + item.quantity, 0) * 0.45),
    };

    const created = await this.requestJson<ShiprocketCreateOrderResponse>('/orders/create/adhoc', {
      method: 'POST',
      body: payload,
      idempotencyKey: input.idempotencyKey,
      retryOnTransient: Boolean(input.idempotencyKey),
    });

    const shipmentId = created.shipment_id ? String(created.shipment_id) : '';
    if (!shipmentId) {
      throw new ShiprocketProviderError(
        'Shiprocket createShipment response missed shipment_id.',
        'SHIPPING_PROVIDER_ERROR'
      );
    }

    let awbCode = created.awb_code?.trim() || '';
    let courierName = created.courier_name?.trim() || input.preferredCourier?.trim() || '';

    if (!awbCode) {
      const awbRes = await this.requestJson<ShiprocketAssignAwbResponse>('/courier/assign/awb', {
        method: 'POST',
        body: {
          shipment_id: Number.isNaN(Number(shipmentId)) ? shipmentId : Number(shipmentId),
        },
        idempotencyKey: input.idempotencyKey ? `${input.idempotencyKey}:awb` : undefined,
        retryOnTransient: Boolean(input.idempotencyKey),
      });

      const awbData = awbRes.response?.data;
      if (awbRes.awb_assign_status !== 1 || !awbData?.awb_code) {
        throw new ShiprocketProviderError(
          'Shiprocket failed to assign an AWB for shipment.',
          'SHIPPING_PROVIDER_ERROR',
          { shipmentId }
        );
      }
      awbCode = awbData.awb_code.trim();
      courierName = awbData.courier_name?.trim() || courierName || 'Shiprocket';
    }

    return {
      provider: 'shiprocket',
      providerShipmentId: shipmentId,
      awbCode,
      trackingNumber: awbCode,
      trackingUrl: `https://shiprocket.co/tracking/${encodeURIComponent(awbCode)}`,
      courierName: courierName || 'Shiprocket',
      manifestGeneratedAt: new Date(this.now()).toISOString(),
    };
  }

  public async createReversePickup(
    input: CreateReversePickupInput
  ): Promise<CreateReversePickupResult> {
    this.requireCredentials();
    if (!input.returnId.trim() || !input.orderId.trim() || !input.orderNumber.trim()) {
      throw new ShiprocketValidationError('returnId, orderId, and orderNumber are required.');
    }
    if (!input.idempotencyKey.trim()) {
      throw new ShiprocketValidationError('idempotencyKey is required for createReversePickup.');
    }
    if (!Array.isArray(input.items) || input.items.length === 0) {
      throw new ShiprocketValidationError('At least one return item is required.');
    }

    const pickupPin = assertValidPinCode(input.pickupPinCode, 'pickupPinCode');
    const pickupPhone = normalizeTenDigitPhone(input.customerPhone, 'customerPhone');
    const warehouse = await this.resolvePickupMetadata();

    const payload = {
      order_id: `RET-${input.orderNumber.trim()}-${input.returnId.slice(0, 8)}`,
      order_date: formatShiprocketOrderDate(this.now()),
      ...(this.channelId !== undefined ? { channel_id: this.channelId } : {}),
      pickup_customer_name: input.customerName.trim(),
      pickup_address: input.pickupAddressLine.trim(),
      pickup_city: input.pickupCity.trim(),
      pickup_state: input.pickupState.trim(),
      pickup_country: 'India',
      pickup_pincode: pickupPin,
      pickup_phone: pickupPhone,
      shipping_customer_name: warehouse.warehouseName || 'VIDEYA Returns Desk',
      shipping_address: warehouse.warehouseAddress || warehouse.pickupLocation,
      shipping_city: warehouse.warehouseCity || 'Mumbai',
      shipping_state: warehouse.warehouseState || 'Maharashtra',
      shipping_country: 'India',
      shipping_pincode: warehouse.pinCode,
      shipping_phone: warehouse.warehousePhone || pickupPhone,
      shipping_email: warehouse.warehouseEmail || this.email,
      order_items: input.items.map((item) => ({
        name: item.name,
        sku: item.sku,
        units: item.quantity,
        selling_price: 0,
      })),
      payment_method: 'Prepaid',
      sub_total: 0,
      length: 35,
      breadth: 28,
      height: 8,
      weight: Math.max(0.5, input.items.reduce((qty, item) => qty + item.quantity, 0) * 0.45),
    };

    const created = await this.requestJson<ShiprocketCreateOrderResponse>('/orders/create/return', {
      method: 'POST',
      body: payload,
      idempotencyKey: input.idempotencyKey,
      retryOnTransient: true,
    });

    const pickupShipmentId = created.shipment_id ? String(created.shipment_id) : '';
    if (!pickupShipmentId) {
      throw new ShiprocketProviderError(
        'Shiprocket createReversePickup response missed shipment_id.',
        'SHIPPING_PROVIDER_ERROR'
      );
    }

    let awbCode = created.awb_code?.trim() || '';
    let courierName = created.courier_name?.trim() || input.preferredCourier?.trim() || '';

    if (!awbCode) {
      const awbRes = await this.requestJson<ShiprocketAssignAwbResponse>('/courier/assign/awb', {
        method: 'POST',
        body: {
          shipment_id: Number.isNaN(Number(pickupShipmentId))
            ? pickupShipmentId
            : Number(pickupShipmentId),
          is_return: 1,
        },
        idempotencyKey: `${input.idempotencyKey}:awb`,
        retryOnTransient: true,
      });

      const awbData = awbRes.response?.data;
      if (awbRes.awb_assign_status !== 1 || !awbData?.awb_code) {
        throw new ShiprocketProviderError(
          'Shiprocket failed to assign reverse pickup AWB.',
          'SHIPPING_PROVIDER_ERROR',
          { pickupShipmentId }
        );
      }
      awbCode = awbData.awb_code.trim();
      courierName = awbData.courier_name?.trim() || courierName || 'Shiprocket';
    }

    return {
      provider: 'shiprocket',
      providerPickupId: pickupShipmentId,
      awbCode,
      trackingUrl: `https://shiprocket.co/tracking/${encodeURIComponent(awbCode)}`,
      courierName: courierName || 'Shiprocket',
      scheduledAt: new Date(this.now()).toISOString(),
    };
  }

  public verifyWebhookSignature(params: {
    tokenHeader?: string;
    signatureHeader?: string;
    rawBody: string;
  }): boolean {
    if (!this.webhookToken && !this.webhookSecret) {
      return false;
    }

    if (this.webhookToken) {
      const providedToken = params.tokenHeader?.trim();
      if (!providedToken || !timingSafeStringMatch(this.webhookToken, providedToken)) {
        return false;
      }
    }

    if (this.webhookSecret) {
      const sig = params.signatureHeader?.trim();
      if (!sig || !params.rawBody) {
        return false;
      }
      const expectedHex = createHmac('sha256', this.webhookSecret)
        .update(params.rawBody, 'utf8')
        .digest('hex');
      const expectedBase64 = createHmac('sha256', this.webhookSecret)
        .update(params.rawBody, 'utf8')
        .digest('base64');
      if (
        !timingSafeStringMatch(expectedHex, sig) &&
        !timingSafeStringMatch(expectedBase64, sig)
      ) {
        return false;
      }
    }

    return true;
  }
}

export function createShiprocketAdapterFromEnv(
  env: Record<string, string | undefined>,
  options: ShiprocketAdapterOptions = {}
): ShiprocketHttpAdapter {
  return new ShiprocketHttpAdapter(
    {
      email: env.SHIPROCKET_EMAIL,
      password: env.SHIPROCKET_PASSWORD,
      webhookToken: env.SHIPROCKET_WEBHOOK_TOKEN,
      webhookSecret: env.SHIPROCKET_WEBHOOK_SECRET,
      baseUrl: env.SHIPROCKET_BASE_URL,
      pickupPostcode: env.SHIPROCKET_PICKUP_POSTCODE,
      pickupLocation: env.SHIPROCKET_PICKUP_LOCATION,
      channelId: env.SHIPROCKET_CHANNEL_ID,
      timeoutMs: env.SHIPROCKET_TIMEOUT_MS ? Number(env.SHIPROCKET_TIMEOUT_MS) : undefined,
      tokenTtlMs: env.SHIPROCKET_TOKEN_TTL_MS ? Number(env.SHIPROCKET_TOKEN_TTL_MS) : undefined,
    },
    options
  );
}
