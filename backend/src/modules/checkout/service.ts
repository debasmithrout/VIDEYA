import { createHash, randomBytes, randomUUID } from 'node:crypto';
import type { AppEnv } from '../../config/env.js';
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ServiceUnavailableError,
  UnprocessableEntityError,
  ValidationError,
} from '../../utils/errors.js';
import type { CustomerRecord } from '../auth/types.js';
import type { CartRepositoryPort } from '../cart/ports.js';
import type { CatalogRepositoryPort } from '../catalog/ports.js';
import type { CatalogProductRecord, CatalogVariantRecord } from '../catalog/types.js';
import type { CustomerAddressRepositoryPort } from '../customer-addresses/ports.js';
import { toCustomerAddressDto } from '../customer-addresses/service.js';
import type { ProductTaxRepositoryPort } from '../gst/ports.js';
import { GstCalculationService, inrToPaise, paiseToRoundedInr } from '../gst/service.js';
import type { IdempotencyRepositoryPort, OrderRepositoryPort, ReserveOrderItemInput } from '../orders/ports.js';
import type { OrderBillingSnapshot } from '../orders/types.js';
import type { PaymentProviderPort, PaymentRepositoryPort } from '../payments/ports.js';
import type { ShippingProviderPort } from '../shipping/ports.js';
import type { TransactionalEmailService } from '../notifications/transactionalEmailService.js';
import type { CouponRepositoryPort } from './ports.js';
import type {
  CheckoutBillingQuoteDto,
  CheckoutCartAvailability,
  CheckoutOrderSubmissionResponseDto,
  CouponRecord,
  CouponValidationResultDto,
  PaymentMethodConfigDto,
  ValidatedCartLineDto,
} from './types.js';
import type {
  CheckoutLineItemInput,
  CheckoutQuoteInput,
  SubmitCheckoutOrderInput,
} from './validators.js';

const DEFAULT_LINE_WEIGHT_GRAMS = 500;
const PENDING_ORDER_EXPIRY_MS = 15 * 60 * 1000;

interface ResolvedCheckoutItem {
  product: CatalogProductRecord;
  variant: CatalogVariantRecord;
  quantity: number;
  mrpUnitPaise: number;
  sellingUnitPaise: number;
  lineMrpPaise: number;
  lineSellingPaise: number;
  availableQty: number;
  availabilityStatus: CheckoutCartAvailability;
}

export interface CheckoutServiceDeps {
  catalogRepo: CatalogRepositoryPort;
  cartRepo?: CartRepositoryPort;
  addressRepo: CustomerAddressRepositoryPort;
  orderRepo: OrderRepositoryPort;
  idempotencyRepo: IdempotencyRepositoryPort;
  paymentRepo: PaymentRepositoryPort;
  paymentProvider: PaymentProviderPort;
  shippingProvider: ShippingProviderPort;
  taxRepo: ProductTaxRepositoryPort;
  couponRepo: CouponRepositoryPort;
  transactionalEmail?: TransactionalEmailService;
}

function generateOrderNumber(): string {
  const year = new Date().getUTCFullYear();
  const suffix = randomBytes(4).toString('hex').toUpperCase();
  return `VDY-${year}-${suffix}`;
}

function generateGatewayOrderRef(): string {
  return `vdy_cf_${randomBytes(10).toString('hex')}`;
}

/**
 * Computes a canonical SHA-256 fingerprint of the checkout submission payload.
 * Used for idempotency conflict detection without hashing client-supplied prices.
 */
function computeCheckoutRequestHash(customerId: string, input: SubmitCheckoutOrderInput): string {
  const canonicalItems = [...input.items]
    .map((item) => ({
      productId: item.productId.trim(),
      variantId: item.variantId?.trim() ?? null,
      size: item.size,
      colorName: item.colorName.trim().toLowerCase(),
      quantity: item.quantity,
    }))
    .sort((a, b) =>
      `${a.productId}:${a.variantId ?? ''}:${a.size}:${a.colorName}`.localeCompare(
        `${b.productId}:${b.variantId ?? ''}:${b.size}:${b.colorName}`
      )
    );

  const normalized = {
    customerId,
    addressId: input.addressId.trim(),
    couponCode: input.couponCode ? input.couponCode.trim().toUpperCase() : null,
    paymentMethod: input.paymentMethod,
    items: canonicalItems,
  };

  return createHash('sha256').update(JSON.stringify(normalized), 'utf8').digest('hex');
}

/**
 * Proportionally allocates coupon discount paise across line items using deterministic
 * remainder distribution so `sum(allocated) === totalDiscountPaise` exactly.
 */
function allocateCouponDiscountPaise(
  lineAmountsPaise: number[],
  totalDiscountPaise: number
): number[] {
  if (totalDiscountPaise <= 0 || lineAmountsPaise.length === 0) {
    return lineAmountsPaise.map(() => 0);
  }
  const totalBase = lineAmountsPaise.reduce((acc, v) => acc + v, 0);
  if (totalBase <= 0) {
    return lineAmountsPaise.map(() => 0);
  }

  const clampedTotalDiscount = Math.min(totalDiscountPaise, totalBase);
  const allocations = lineAmountsPaise.map((amt) =>
    Math.floor((amt * clampedTotalDiscount) / totalBase)
  );
  let remainder = clampedTotalDiscount - allocations.reduce((acc, v) => acc + v, 0);

  for (let i = 0; i < allocations.length && remainder > 0; i += 1) {
    if (lineAmountsPaise[i]! > allocations[i]!) {
      allocations[i] = allocations[i]! + 1;
      remainder -= 1;
    }
  }

  return allocations;
}

export class CheckoutService {
  private readonly gstService = new GstCalculationService();

  constructor(
    private readonly env: AppEnv,
    private readonly deps: CheckoutServiceDeps
  ) {}

  private async resolveRequestedLines(
    requestedItems: CheckoutLineItemInput[]
  ): Promise<ResolvedCheckoutItem[]> {
    if (!this.deps.catalogRepo.isConfigured()) {
      throw new ServiceUnavailableError(
        'Catalog integration is not configured yet.',
        'DATABASE_SERVICE_UNCONFIGURED'
      );
    }

    const dedupedKeys = new Set<string>();
    const results: ResolvedCheckoutItem[] = [];

    for (const reqItem of requestedItems) {
      const product = await this.deps.catalogRepo.findProductByIdRaw(reqItem.productId);
      if (!product || product.status !== 'published') {
        throw new NotFoundError(
          `Product ${reqItem.productId} was not found or is no longer published.`
        );
      }

      let variant: CatalogVariantRecord | undefined;
      if (reqItem.variantId) {
        variant = product.variants.find(
          (v) => v.id === reqItem.variantId && v.productId === product.id
        );
      } else {
        const colorLower = reqItem.colorName.trim().toLowerCase();
        variant = product.variants.find(
          (v) => v.size === reqItem.size && v.colorName.trim().toLowerCase() === colorLower
        );
        if (!variant && colorLower === 'default') {
          variant = product.variants.find((v) => v.size === reqItem.size);
        }
      }

      if (!variant || !variant.active) {
        throw new UnprocessableEntityError(
          `Selected variant for ${product.title} is unavailable or inactive.`,
          'VARIANT_UNAVAILABLE'
        );
      }

      const uniqueVariantKey = `${product.id}::${variant.id}`;
      if (dedupedKeys.has(uniqueVariantKey)) {
        throw new ValidationError(
          'Duplicate variant lines in checkout payload are not allowed; combine quantities per variant.'
        );
      }
      dedupedKeys.add(uniqueVariantKey);

      const availableQty = Math.max(0, Math.floor(variant.stockQty));
      const sellingUnitInr = variant.priceOverrideInr ?? product.priceInr;
      const mrpUnitInr = Math.max(product.compareAtPriceInr ?? sellingUnitInr, sellingUnitInr);
      const sellingUnitPaise = inrToPaise(sellingUnitInr);
      const mrpUnitPaise = inrToPaise(mrpUnitInr);

      let availabilityStatus: CheckoutCartAvailability = 'in_stock';
      if (availableQty <= 0) {
        availabilityStatus = 'out_of_stock';
      } else if (reqItem.quantity > availableQty) {
        availabilityStatus = 'insufficient_stock';
      } else if (availableQty <= Math.max(1, variant.lowStockThreshold)) {
        availabilityStatus = 'low_stock';
      }

      results.push({
        product,
        variant,
        quantity: reqItem.quantity,
        mrpUnitPaise,
        sellingUnitPaise,
        lineMrpPaise: mrpUnitPaise * reqItem.quantity,
        lineSellingPaise: sellingUnitPaise * reqItem.quantity,
        availableQty,
        availabilityStatus,
      });
    }

    return results;
  }

  public async validateCartLines(
    requestedItems: CheckoutLineItemInput[]
  ): Promise<ValidatedCartLineDto[]> {
    if (requestedItems.length === 0) {
      return [];
    }

    const resolved = await this.resolveRequestedLines(requestedItems);
    let taxRules: Map<string, { hsnCode: string; gstRatePercent: number }> = new Map();
    if (this.deps.taxRepo.isConfigured()) {
      taxRules = await this.deps.taxRepo
        .getTaxRulesForProducts(resolved.map((r) => r.product.id))
        .catch(() => new Map());
    }

    return resolved.map((entry) => {
      const primaryImg =
        entry.product.images.find((img) => img.is_primary) ?? entry.product.images[0];
      const sellingInr = paiseToRoundedInr(entry.sellingUnitPaise);
      const mrpInr = paiseToRoundedInr(entry.mrpUnitPaise);
      const taxRule = taxRules.get(entry.product.id);

      return {
        item: {
          productId: entry.product.id,
          slug: entry.product.slug,
          title: entry.product.title,
          subtitle: entry.product.subtitle,
          size: entry.variant.size,
          colorName: entry.variant.colorName,
          priceInr: sellingInr,
          quantity: entry.quantity,
          publicId: primaryImg?.public_id ?? '',
          ...(primaryImg?.tone ? { tone: primaryImg.tone } : {}),
          ...(primaryImg?.silhouette ? { silhouette: primaryImg.silhouette } : {}),
        },
        mrpUnitInr: mrpInr,
        sellingUnitInr: sellingInr,
        unitDiscountInr: Math.max(0, mrpInr - sellingInr),
        lineTotalInr: paiseToRoundedInr(entry.lineSellingPaise),
        availableQty: entry.availableQty,
        availabilityStatus: entry.availabilityStatus,
        hsnCode: taxRule?.hsnCode ?? null,
      };
    });
  }

  private async evaluateCouponDiscount(
    customerId: string,
    rawCode: string,
    subtotalPaise: number,
    strictThrow: boolean
  ): Promise<{ coupon: CouponRecord | null; discountPaise: number; message: string }> {
    const code = rawCode.trim().toUpperCase();

    if (!this.deps.couponRepo.isConfigured()) {
      if (strictThrow) {
        throw new ServiceUnavailableError(
          'Discount and coupon validation integration is not configured yet.',
          'COUPON_CONFIGURATION_UNAVAILABLE'
        );
      }
      return {
        coupon: null,
        discountPaise: 0,
        message: 'Coupon service is currently unavailable.',
      };
    }

    const coupon = await this.deps.couponRepo.findByCode(code);
    if (!coupon || !coupon.active) {
      if (strictThrow) {
        throw new UnprocessableEntityError('Coupon code is invalid or inactive.', 'INVALID_COUPON');
      }
      return { coupon: null, discountPaise: 0, message: 'Coupon code is invalid or inactive.' };
    }

    const nowMs = Date.now();
    if (coupon.startsAt && Date.parse(coupon.startsAt) > nowMs) {
      if (strictThrow) {
        throw new UnprocessableEntityError('Coupon promotion has not started yet.', 'INVALID_COUPON');
      }
      return { coupon: null, discountPaise: 0, message: 'Coupon promotion has not started yet.' };
    }
    if (coupon.expiresAt && Date.parse(coupon.expiresAt) <= nowMs) {
      if (strictThrow) {
        throw new UnprocessableEntityError('Coupon code has expired.', 'INVALID_COUPON');
      }
      return { coupon: null, discountPaise: 0, message: 'Coupon code has expired.' };
    }

    if (
      coupon.maxGlobalUses !== null &&
      coupon.currentGlobalUses >= coupon.maxGlobalUses
    ) {
      if (strictThrow) {
        throw new UnprocessableEntityError(
          'Coupon usage limit has been exhausted.',
          'COUPON_USAGE_EXHAUSTED'
        );
      }
      return { coupon: null, discountPaise: 0, message: 'Coupon usage limit has been exhausted.' };
    }

    const usedByCustomer = await this.deps.couponRepo.countCustomerRedemptions(
      coupon.id,
      customerId
    );
    if (usedByCustomer >= coupon.maxUsesPerCustomer) {
      if (strictThrow) {
        throw new UnprocessableEntityError(
          'You have already reached the redemption limit for this coupon.',
          'COUPON_USAGE_EXHAUSTED'
        );
      }
      return {
        coupon: null,
        discountPaise: 0,
        message: 'Coupon redemption limit reached for your account.',
      };
    }

    const minOrderPaise = inrToPaise(coupon.minOrderSubtotalInr);
    if (subtotalPaise < minOrderPaise) {
      if (strictThrow) {
        throw new UnprocessableEntityError(
          `Minimum order value of INR ${coupon.minOrderSubtotalInr} is required for this coupon.`,
          'COUPON_MIN_ORDER_NOT_MET'
        );
      }
      return {
        coupon: null,
        discountPaise: 0,
        message: `Minimum order value of INR ${coupon.minOrderSubtotalInr} is required.`,
      };
    }

    let rawDiscountPaise =
      coupon.discountType === 'percent'
        ? Math.floor((subtotalPaise * Math.round(coupon.discountValue * 100)) / 10_000)
        : inrToPaise(coupon.discountValue);

    if (coupon.maxDiscountInr !== null) {
      rawDiscountPaise = Math.min(rawDiscountPaise, inrToPaise(coupon.maxDiscountInr));
    }

    const discountPaise = Math.min(Math.max(0, rawDiscountPaise), subtotalPaise);
    return {
      coupon,
      discountPaise,
      message: `Coupon ${coupon.code} applied cleanly.`,
    };
  }

  public async validateCoupon(
    customerId: string,
    code: string,
    subtotalInr = 0
  ): Promise<CouponValidationResultDto> {
    const evalResult = await this.evaluateCouponDiscount(
      customerId,
      code,
      inrToPaise(subtotalInr),
      true
    );
    return {
      code: evalResult.coupon!.code,
      valid: true,
      discountInr: paiseToRoundedInr(evalResult.discountPaise),
      message: evalResult.message,
    };
  }

  public async generateBillingQuote(
    customerId: string,
    input: CheckoutQuoteInput
  ): Promise<CheckoutBillingQuoteDto> {
    const resolved = await this.resolveRequestedLines(input.items);

    const mrpTotalPaise = resolved.reduce((acc, r) => acc + r.lineMrpPaise, 0);
    const sellingTotalPaise = resolved.reduce((acc, r) => acc + r.lineSellingPaise, 0);
    const productDiscountPaise = Math.max(0, mrpTotalPaise - sellingTotalPaise);

    let couponCode: string | null = null;
    let couponDiscountPaise = 0;
    if (input.couponCode) {
      const couponEval = await this.evaluateCouponDiscount(
        customerId,
        input.couponCode,
        sellingTotalPaise,
        true
      );
      couponCode = couponEval.coupon!.code;
      couponDiscountPaise = couponEval.discountPaise;
    }

    const subtotalAfterDiscountsPaise = Math.max(0, sellingTotalPaise - couponDiscountPaise);

    if (!input.addressId) {
      return {
        quoteId: `qt_${randomUUID().slice(0, 12)}`,
        currency: 'INR',
        taxMode: 'unavailable',
        shippingConfigurationAvailable: false,
        taxConfigurationAvailable: false,
        statusMessage: 'Select a saved delivery address to calculate shipping and GST.',
        productMrpTotalInr: paiseToRoundedInr(mrpTotalPaise),
        productDiscountInr: paiseToRoundedInr(productDiscountPaise),
        couponCode,
        couponDiscountInr: paiseToRoundedInr(couponDiscountPaise),
        subtotalAfterDiscountsInr: paiseToRoundedInr(subtotalAfterDiscountsPaise),
        deliveryFeeInr: null,
        packagingFeeInr: null,
        otherChargesInr: null,
        taxableAmountInr: null,
        cgstInr: null,
        sgstInr: null,
        igstInr: null,
        roundingAdjustmentInr: 0,
        finalPayableInr: null,
        taxInclusive: this.env.gst.taxInclusive ?? true,
        deliveryMethodLabel: 'Select Address',
        estimatedDispatchText: 'Pending delivery address',
      };
    }

    if (!this.deps.addressRepo.isConfigured()) {
      throw new ServiceUnavailableError(
        'Saved address repository is not configured yet.',
        'DATABASE_SERVICE_UNCONFIGURED'
      );
    }

    const address = await this.deps.addressRepo.findByIdForCustomer(input.addressId, customerId);
    if (!address) {
      throw new NotFoundError('Selected delivery address was not found.');
    }

    // Check shipping availability (fail-closed if unconfigured or unserviceable)
    let shippingAvailable = false;
    let deliveryFeePaise = 0;
    let packagingFeePaise = 0;
    let otherChargesPaise = 0;
    let deliveryMethodLabel = 'Shipping Configuration Pending';
    let estimatedDispatchText = 'Awaiting shipping provider configuration';
    let shippingBanner: string | null = null;

    if (this.deps.shippingProvider.isConfigured()) {
      const taxMetaMap = this.deps.taxRepo.isConfigured()
        ? await this.deps.taxRepo
            .getTaxRulesForProducts(resolved.map((r) => r.product.id))
            .catch(() => new Map())
        : new Map();

      const totalWeightGrams = resolved.reduce((acc, r) => {
        const w = taxMetaMap.get(r.product.id)?.weightGrams ?? DEFAULT_LINE_WEIGHT_GRAMS;
        return acc + w * r.quantity;
      }, 0);

      const shippingQuote = await this.deps.shippingProvider.calculateShippingQuote({
        destinationPinCode: address.pinCode,
        destinationState: address.state,
        subtotalPaise: subtotalAfterDiscountsPaise,
        totalWeightGrams,
        itemCount: resolved.reduce((acc, r) => acc + r.quantity, 0),
      });

      if (shippingQuote.serviceable) {
        shippingAvailable = true;
        deliveryFeePaise = shippingQuote.deliveryFeePaise;
        packagingFeePaise = shippingQuote.packagingFeePaise;
        otherChargesPaise = shippingQuote.otherChargesPaise;
        deliveryMethodLabel = shippingQuote.deliveryMethodLabel;
        estimatedDispatchText = shippingQuote.estimatedDispatchText;
      } else {
        shippingBanner =
          shippingQuote.unavailableReason ??
          `PIN code ${address.pinCode} is currently not serviceable.`;
      }
    } else {
      shippingBanner =
        'Authoritative shipping & logistics integration (integrations/shiprocket) is not configured yet.';
    }

    // Check authoritative GST configuration & per-product HSN/tax rate (fail-closed)
    let taxAvailable = false;
    let taxMode: CheckoutBillingQuoteDto['taxMode'] = 'unavailable';
    let taxInclusive = this.env.gst.taxInclusive ?? true;
    let taxableAmountInr: number | null = null;
    let cgstInr: number | null = null;
    let sgstInr: number | null = null;
    let igstInr: number | null = null;
    let totalTaxPaise = 0;
    let roundingAdjustmentInr = 0;
    let taxBanner: string | null = null;

    if (this.deps.taxRepo.isConfigured()) {
      try {
        const sellerConfig = await this.deps.taxRepo.getSellerTaxConfig();
        const taxRules = await this.deps.taxRepo.getTaxRulesForProducts(
          resolved.map((r) => r.product.id)
        );
        const allocatedDiscounts = allocateCouponDiscountPaise(
          resolved.map((r) => r.lineSellingPaise),
          couponDiscountPaise
        );

        const gstResult = this.gstService.calculateOrderGst({
          sellerConfig,
          supplyState: address.state,
          lines: resolved.map((r, idx) => {
            const rule = taxRules.get(r.product.id);
            return {
              lineId: r.variant.id,
              productId: r.product.id,
              hsnCode: rule?.hsnCode,
              gstRatePercent: rule?.gstRatePercent,
              lineNetAmountPaise: r.lineSellingPaise - (allocatedDiscounts[idx] ?? 0),
            };
          }),
        });

        taxAvailable = true;
        taxMode = gstResult.taxMode;
        taxInclusive = gstResult.taxInclusive;
        taxableAmountInr = gstResult.taxableAmountInr;
        cgstInr = gstResult.cgstInr;
        sgstInr = gstResult.sgstInr;
        igstInr = gstResult.igstInr;
        totalTaxPaise = gstResult.totalTaxPaise;
        roundingAdjustmentInr = gstResult.roundingAdjustmentInr;
      } catch (err) {
        taxAvailable = false;
        taxBanner = err instanceof Error ? err.message : 'Authoritative GST calculation unavailable.';
      }
    } else {
      taxBanner = 'Authoritative GST / HSN tax configuration is not configured yet.';
    }

    const totalFeesPaise = deliveryFeePaise + packagingFeePaise + otherChargesPaise;
    const finalPayablePaise =
      shippingAvailable && taxAvailable
        ? taxInclusive
          ? subtotalAfterDiscountsPaise + totalFeesPaise
          : subtotalAfterDiscountsPaise + totalTaxPaise + totalFeesPaise
        : null;

    return {
      quoteId: `qt_${randomUUID().slice(0, 12)}`,
      currency: 'INR',
      taxMode,
      shippingConfigurationAvailable: shippingAvailable,
      taxConfigurationAvailable: taxAvailable,
      statusMessage: shippingBanner ?? taxBanner ?? null,
      productMrpTotalInr: paiseToRoundedInr(mrpTotalPaise),
      productDiscountInr: paiseToRoundedInr(productDiscountPaise),
      couponCode,
      couponDiscountInr: paiseToRoundedInr(couponDiscountPaise),
      subtotalAfterDiscountsInr: paiseToRoundedInr(subtotalAfterDiscountsPaise),
      deliveryFeeInr: shippingAvailable ? paiseToRoundedInr(deliveryFeePaise) : null,
      packagingFeeInr: shippingAvailable ? paiseToRoundedInr(packagingFeePaise) : null,
      otherChargesInr: shippingAvailable ? paiseToRoundedInr(otherChargesPaise) : null,
      taxableAmountInr,
      cgstInr,
      sgstInr,
      igstInr,
      roundingAdjustmentInr,
      finalPayableInr: finalPayablePaise !== null ? paiseToRoundedInr(finalPayablePaise) : null,
      taxInclusive,
      deliveryMethodLabel,
      estimatedDispatchText,
    };
  }

  public getPaymentMethods(): PaymentMethodConfigDto[] {
    const cashfreeEnabled =
      this.deps.paymentProvider.isConfigured() && this.deps.paymentRepo.isConfigured();
    const codEnabled = this.deps.shippingProvider.isConfigured();

    return [
      {
        id: 'cashfree_online',
        label: 'Online Payment (Cashfree)',
        description: 'UPI, Cards, NetBanking processed via server-verified Cashfree session.',
        enabled: cashfreeEnabled,
        ...(cashfreeEnabled
          ? {}
          : { unavailableReason: 'Cashfree payment gateway credentials are not configured.' }),
      },
      {
        id: 'cod',
        label: 'Cash on Delivery (COD)',
        description: 'Subject to courier PIN code serviceability and order value cap.',
        enabled: codEnabled,
        ...(codEnabled
          ? {}
          : { unavailableReason: 'Shiprocket COD serviceability check is unavailable.' }),
      },
    ];
  }

  /**
   * Orchestrates idempotent checkout submission:
   * 1. Acquires persistent idempotency lock (or replays stored response for matching hash).
   * 2. Recomputes authoritative prices, coupon, shipping, and GST on the server.
   * 3. Executes atomic DB order creation + inventory reservation (committing BEFORE calling Cashfree).
   * 4. Calls Cashfree Create Order outside the DB transaction; releases reserved stock safely on failure.
   */
  public async submitOrder(params: {
    customer: CustomerRecord;
    headerIdempotencyKey: string | undefined;
    input: SubmitCheckoutOrderInput;
  }): Promise<{ statusCode: 200 | 201; data: CheckoutOrderSubmissionResponseDto }> {
    if (
      !this.deps.orderRepo.isConfigured() ||
      !this.deps.idempotencyRepo.isConfigured() ||
      !this.deps.addressRepo.isConfigured() ||
      !this.deps.catalogRepo.isConfigured()
    ) {
      throw new ServiceUnavailableError(
        'Checkout order persistence and inventory reservation are not configured yet.',
        'DATABASE_SERVICE_UNCONFIGURED'
      );
    }

    const headerKey = params.headerIdempotencyKey?.trim();
    const bodyKey = params.input.idempotencyKey?.trim();
    if (!headerKey && !bodyKey) {
      throw new ValidationError('Idempotency-Key header is required for order submission.');
    }
    if (headerKey && bodyKey && headerKey !== bodyKey) {
      throw new ValidationError('Idempotency-Key header does not match body idempotencyKey.');
    }
    const idempotencyKey = (headerKey ?? bodyKey)!;
    if (idempotencyKey.length < 8 || idempotencyKey.length > 120) {
      throw new ValidationError('Idempotency-Key must be between 8 and 120 characters.');
    }

    if (params.input.paymentMethod === 'cashfree_online') {
      if (!this.deps.paymentProvider.isConfigured() || !this.deps.paymentRepo.isConfigured()) {
        throw new ServiceUnavailableError(
          'Cashfree payment gateway integration is not configured yet.',
          'PAYMENT_SERVICE_UNCONFIGURED'
        );
      }
    }

    // QA-119: Mandatory authoritative mobile verification gate (prepaid AND COD).
    // Must reject before acquiring idempotency lock, creating orders, reserving stock, or initiating payments.
    if (!params.customer.mobileVerified) {
      throw new ForbiddenError(
        'Please verify your mobile number before placing an order.',
        'MOBILE_VERIFICATION_REQUIRED',
        { mobileVerified: false }
      );
    }

    if (!this.deps.shippingProvider.isConfigured()) {
      throw new ServiceUnavailableError(
        'Authoritative shipping integration is not configured yet.',
        'SHIPPING_CONFIGURATION_UNAVAILABLE'
      );
    }

    if (!this.deps.taxRepo.isConfigured()) {
      throw new ServiceUnavailableError(
        'Authoritative GST / HSN tax configuration is not configured yet.',
        'TAX_CONFIGURATION_UNAVAILABLE'
      );
    }

    const requestHash = computeCheckoutRequestHash(params.customer.id, params.input);
    const idempotencyResult = await this.deps.idempotencyRepo.acquireOrReuseKey(
      params.customer.id,
      idempotencyKey,
      requestHash
    );

    if (idempotencyResult.state === 'conflict') {
      throw new ConflictError(
        'Idempotency-Key was already used with a different checkout payload.',
        'IDEMPOTENCY_KEY_CONFLICT'
      );
    }
    if (idempotencyResult.state === 'in_progress') {
      throw new ConflictError(
        'A checkout submission with this Idempotency-Key is already in progress.',
        'IDEMPOTENCY_IN_PROGRESS'
      );
    }
    if (idempotencyResult.state === 'replay' && idempotencyResult.record.responsePayload) {
      return {
        statusCode: 200,
        data: idempotencyResult.record.responsePayload as unknown as CheckoutOrderSubmissionResponseDto,
      };
    }

    try {
      const address = await this.deps.addressRepo.findByIdForCustomer(
        params.input.addressId,
        params.customer.id
      );
      if (!address) {
        throw new NotFoundError('Selected delivery address was not found.');
      }

      const resolved = await this.resolveRequestedLines(params.input.items);

      for (const line of resolved) {
        if (line.availableQty <= 0 || line.quantity > line.availableQty) {
          throw new ConflictError(
            `Insufficient stock for ${line.product.title} (${line.variant.size}).`,
            'INSUFFICIENT_STOCK',
            {
              productId: line.product.id,
              variantId: line.variant.id,
              availableQty: line.availableQty,
              requestedQty: line.quantity,
            }
          );
        }
      }

      const mrpTotalPaise = resolved.reduce((acc, r) => acc + r.lineMrpPaise, 0);
      const sellingTotalPaise = resolved.reduce((acc, r) => acc + r.lineSellingPaise, 0);
      const productDiscountPaise = Math.max(0, mrpTotalPaise - sellingTotalPaise);

      let couponId: string | null = null;
      let couponCode: string | null = null;
      let couponDiscountPaise = 0;

      if (params.input.couponCode) {
        const couponEval = await this.evaluateCouponDiscount(
          params.customer.id,
          params.input.couponCode,
          sellingTotalPaise,
          true
        );
        couponId = couponEval.coupon!.id;
        couponCode = couponEval.coupon!.code;
        couponDiscountPaise = couponEval.discountPaise;
      }

      const allocatedDiscounts = allocateCouponDiscountPaise(
        resolved.map((r) => r.lineSellingPaise),
        couponDiscountPaise
      );

      const sellerConfig = await this.deps.taxRepo.getSellerTaxConfig();
      const taxRules = await this.deps.taxRepo.getTaxRulesForProducts(
        resolved.map((r) => r.product.id)
      );

      const gstSummary = this.gstService.calculateOrderGst({
        sellerConfig,
        supplyState: address.state,
        lines: resolved.map((r, idx) => {
          const rule = taxRules.get(r.product.id);
          return {
            lineId: r.variant.id,
            productId: r.product.id,
            hsnCode: rule?.hsnCode,
            gstRatePercent: rule?.gstRatePercent,
            lineNetAmountPaise: r.lineSellingPaise - (allocatedDiscounts[idx] ?? 0),
          };
        }),
      });

      const totalWeightGrams = resolved.reduce((acc, r) => {
        const w = taxRules.get(r.product.id)?.weightGrams ?? DEFAULT_LINE_WEIGHT_GRAMS;
        return acc + w * r.quantity;
      }, 0);

      const shippingQuote = await this.deps.shippingProvider.calculateShippingQuote({
        destinationPinCode: address.pinCode,
        destinationState: address.state,
        subtotalPaise: sellingTotalPaise - couponDiscountPaise,
        totalWeightGrams,
        itemCount: resolved.reduce((acc, r) => acc + r.quantity, 0),
      });

      if (!shippingQuote.serviceable) {
        throw new UnprocessableEntityError(
          shippingQuote.unavailableReason ??
            `Delivery to PIN code ${address.pinCode} is currently unserviceable.`,
          'ADDRESS_NOT_SERVICEABLE'
        );
      }

      const shippingFeesPaise =
        shippingQuote.deliveryFeePaise +
        shippingQuote.packagingFeePaise +
        shippingQuote.otherChargesPaise;

      const finalPayablePaise = gstSummary.totalWithTaxPaise + shippingFeesPaise;
      const finalPayableInr = paiseToRoundedInr(finalPayablePaise);

      if (params.input.paymentMethod === 'cod') {
        const codCheck = await this.deps.shippingProvider.checkCodServiceability(
          address.pinCode,
          finalPayablePaise
        );
        if (!codCheck.eligible) {
          throw new UnprocessableEntityError(
            codCheck.reason ?? 'Cash on Delivery is not eligible for this order or PIN code.',
            'COD_NOT_SERVICEABLE'
          );
        }
      }

      const billingSnapshot: OrderBillingSnapshot = {
        currency: 'INR',
        productSubtotalPaise: mrpTotalPaise,
        productDiscountPaise,
        couponCode,
        couponDiscountPaise,
        deliveryFeePaise: shippingQuote.deliveryFeePaise,
        packagingFeePaise: shippingQuote.packagingFeePaise,
        otherFeePaise: shippingQuote.otherChargesPaise,
        taxableAmountPaise: gstSummary.taxableAmountPaise,
        cgstPaise: gstSummary.cgstPaise,
        sgstPaise: gstSummary.sgstPaise,
        igstPaise: gstSummary.igstPaise,
        roundingAdjustmentInr: gstSummary.roundingAdjustmentInr,
        taxInclusive: gstSummary.taxInclusive,
        taxMode: gstSummary.taxMode,
        sellerState: gstSummary.sellerState,
        sellerGstin: gstSummary.sellerGstin,
        supplyState: gstSummary.supplyState,
        finalPayablePaise,
        finalPayableInr,
      };

      const orderItemsInput: ReserveOrderItemInput[] = resolved.map((r, idx) => {
        const gstLine = gstSummary.lines[idx]!;
        const allocatedCoupon = allocatedDiscounts[idx] ?? 0;
        const primaryImg = r.product.images.find((img) => img.is_primary) ?? r.product.images[0];

        return {
          productId: r.product.id,
          variantId: r.variant.id,
          quantity: r.quantity,
          snapshot: {
            productId: r.product.id,
            variantId: r.variant.id,
            slug: r.product.slug,
            title: r.product.title,
            subtitle: r.product.subtitle,
            sku: r.variant.sku,
            hsnCode: gstLine.hsnCode,
            size: r.variant.size,
            colorName: r.variant.colorName,
            quantity: r.quantity,
            unitMrpPaise: r.mrpUnitPaise,
            unitSellingPaise: r.sellingUnitPaise,
            unitDiscountPaise: Math.max(0, r.mrpUnitPaise - r.sellingUnitPaise),
            couponDiscountAllocatedPaise: allocatedCoupon,
            netLineAmountPaise: r.lineSellingPaise - allocatedCoupon,
            gstRatePercent: gstLine.gstRatePercent,
            taxableAmountPaise: gstLine.taxableAmountPaise,
            cgstPaise: gstLine.cgstPaise,
            sgstPaise: gstLine.sgstPaise,
            igstPaise: gstLine.igstPaise,
            totalTaxPaise: gstLine.totalTaxPaise,
            lineTotalWithTaxPaise: gstLine.lineTotalWithTaxPaise,
            publicId: primaryImg?.public_id ?? '',
            ...(primaryImg?.tone ? { tone: primaryImg.tone } : {}),
            ...(primaryImg?.silhouette ? { silhouette: primaryImg.silhouette } : {}),
          },
        };
      });

      const nowIso = new Date().toISOString();
      const orderNumber = generateOrderNumber();
      const gatewayOrderRef = generateGatewayOrderRef();
      const expiresAt = new Date(Date.now() + PENDING_ORDER_EXPIRY_MS).toISOString();

      // Step A: Atomic DB order creation + stock reservation (commits BEFORE external gateway calls!)
      const createdOrder = await this.deps.orderRepo.createOrderWithAtomicReservation({
        orderNumber,
        gatewayOrderRef,
        customerId: params.customer.id,
        orderStatus: 'payment_pending',
        paymentStatus: 'pending',
        paymentMethod: params.input.paymentMethod,
        estimatedDeliveryText: shippingQuote.estimatedDispatchText,
        expiresAt,
        shippingAddress: toCustomerAddressDto(address),
        billing: billingSnapshot,
        items: orderItemsInput,
        couponId,
        initialTimeline: [
          {
            key: 'order_placed',
            label: 'Order Placed',
            status: 'completed',
            timestamp: nowIso,
            description:
              params.input.paymentMethod === 'cashfree_online'
                ? 'Order reserved and awaiting Cashfree payment confirmation.'
                : 'Cash on Delivery order placed and awaiting confirmation.',
            locationOrHub: shippingQuote.deliveryMethodLabel,
          },
        ],
      });

      if (params.input.paymentMethod === 'cod') {
        const paymentTx = await this.deps.paymentRepo.createTransaction({
          orderId: createdOrder.id,
          customerId: params.customer.id,
          gatewayOrderRef,
          provider: 'cod',
          amountPaise: finalPayablePaise,
          currency: 'INR',
          status: 'pending',
        });

        const responsePayload: CheckoutOrderSubmissionResponseDto = {
          orderId: createdOrder.id,
          orderNumber: createdOrder.orderNumber,
          submissionState: 'order_created_pending_confirm',
          paymentSessionId: paymentTx.paymentSessionId,
          paymentGatewayUrl: null,
          message: 'Cash on Delivery order created cleanly and stock reserved.',
          invoiceNumber: null,
        };

        await this.deps.idempotencyRepo.markCompleted(
          params.customer.id,
          idempotencyKey,
          createdOrder.id,
          responsePayload as unknown as Record<string, unknown>
        );

        // QA-113: Clear server cart idempotently after COD order creation succeeds
        if (this.deps.cartRepo?.isConfigured()) {
          await this.deps.cartRepo.clearCartForCustomer(params.customer.id).catch(() => undefined);
        }

        await this.deps.transactionalEmail
          ?.notifyOrderConfirmedWithInvoice({
            order: createdOrder,
            customer: params.customer,
          })
          .catch(() => undefined);

        return { statusCode: 201, data: responsePayload };
      }

      // Step B (outside DB transaction!): Initiate Cashfree payment session
      const paymentTx = await this.deps.paymentRepo.createTransaction({
        orderId: createdOrder.id,
        customerId: params.customer.id,
        gatewayOrderRef,
        provider: 'cashfree',
        amountPaise: finalPayablePaise,
        currency: 'INR',
        status: 'pending',
      });

      let cfResult;
      try {
        cfResult = await this.deps.paymentProvider.createGatewayOrder({
          gatewayOrderRef,
          amountPaise: finalPayablePaise,
          currency: 'INR',
          customer: {
            id: params.customer.id,
            name: params.customer.fullName,
            email: params.customer.email,
            phone: params.customer.mobile,
          },
          idempotencyKey,
        });
      } catch (providerErr) {
        // Compensate atomically: mark transaction failed, release reserved stock exactly once, fail order
        const safeReason =
          providerErr instanceof Error
            ? providerErr.message
            : 'Cashfree payment initiation failed.';

        await this.deps.paymentRepo
          .updateTransaction(paymentTx.id, {
            status: 'initiation_failed',
            failureReason: safeReason,
          })
          .catch(() => undefined);

        await this.deps.orderRepo
          .updateOrderStateAndReservation({
            orderId: createdOrder.id,
            nextOrderStatus: 'failed',
            nextPaymentStatus: 'failed',
            nextReservationStatus: 'released',
            releaseReservedStock: true,
          })
          .catch(() => undefined);

        throw providerErr;
      }

      await this.deps.paymentRepo.updateTransaction(paymentTx.id, {
        cfOrderId: cfResult.cfOrderId,
        paymentSessionId: cfResult.paymentSessionId,
        paymentGatewayUrl: cfResult.paymentGatewayUrl,
      });

      const responsePayload: CheckoutOrderSubmissionResponseDto = {
        orderId: createdOrder.id,
        orderNumber: createdOrder.orderNumber,
        submissionState: 'payment_pending',
        paymentSessionId: cfResult.paymentSessionId,
        paymentGatewayUrl: cfResult.paymentGatewayUrl,
        message: 'Order created and Cashfree payment session initialized.',
        invoiceNumber: null,
      };

      await this.deps.idempotencyRepo.markCompleted(
        params.customer.id,
        idempotencyKey,
        createdOrder.id,
        responsePayload as unknown as Record<string, unknown>
      );

      return { statusCode: 201, data: responsePayload };
    } catch (error) {
      await this.deps.idempotencyRepo
        .markFailed(params.customer.id, idempotencyKey)
        .catch(() => undefined);
      throw error;
    }
  }
}
