import {
  ConflictError,
  NotFoundError,
  ServiceUnavailableError,
  UnprocessableEntityError,
  ValidationError,
} from '../../utils/errors.js';
import type { CatalogRepositoryPort } from '../catalog/ports.js';
import type { CatalogProductRecord, CatalogVariantRecord } from '../catalog/types.js';
import { CART_IDEMPOTENCY_TTL_SECONDS, computeCartAddFingerprint } from './idempotency.js';
import type { CartRepositoryPort } from './ports.js';
import {
  type CartItemAvailability,
  type CartItemRecord,
  type CartLineItemDto,
  type CartSummaryDto,
  MAX_CART_LINE_QUANTITY,
} from './types.js';
import type { AddCartItemInput } from './validators.js';

function inrToPaise(inr: number): number {
  return Math.round(inr * 100);
}

function paiseToInr(paise: number): number {
  return Math.round(paise / 100);
}

function resolvePrimaryImage(product: CatalogProductRecord) {
  return product.images.find((img) => img.is_primary) ?? product.images[0];
}

export class CartService {
  constructor(
    private readonly cartRepo: CartRepositoryPort,
    private readonly catalogRepo: CatalogRepositoryPort
  ) {}

  private assertConfigured(): void {
    if (!this.cartRepo.isConfigured() || !this.catalogRepo.isConfigured()) {
      throw new ServiceUnavailableError(
        'Supabase shopping cart or catalog integration is not configured yet.',
        'DATABASE_SERVICE_UNCONFIGURED'
      );
    }
  }

  private resolveTargetVariant(
    product: CatalogProductRecord,
    input: AddCartItemInput
  ): CatalogVariantRecord {
    if (input.variantId) {
      const byId = product.variants.find(
        (v) => v.id === input.variantId && v.productId === product.id
      );
      if (!byId) {
        throw new NotFoundError('Requested variant was not found for this product.');
      }
      return byId;
    }

    const sizeMatches = product.variants.filter((v) => v.size === input.size);
    if (sizeMatches.length === 0) {
      throw new NotFoundError('Requested product size variant was not found.');
    }

    if (input.colorName) {
      const targetColor = input.colorName.trim().toLowerCase();
      const matched = sizeMatches.find((v) => v.colorName.trim().toLowerCase() === targetColor);
      if (!matched) {
        throw new NotFoundError('Requested size and color combination was not found.');
      }
      return matched;
    }

    if (sizeMatches.length > 1) {
      const activeMatches = sizeMatches.filter((v) => v.active);
      if (activeMatches.length === 1) {
        return activeMatches[0]!;
      }
      throw new ValidationError(
        'Multiple colors exist for this size; please specify variantId or colorName.'
      );
    }

    return sizeMatches[0]!;
  }

  private async evaluateCartLines(records: CartItemRecord[]): Promise<CartSummaryDto> {
    if (records.length === 0) {
      return {
        currency: 'INR',
        items: [],
        itemCount: 0,
        lineCount: 0,
        purchasableItemCount: 0,
        unavailableLineCount: 0,
        hasAvailabilityIssues: false,
        mrpTotalInr: 0,
        discountTotalInr: 0,
        subtotalInr: 0,
        mrpTotalPaise: 0,
        discountTotalPaise: 0,
        subtotalPaise: 0,
      };
    }

    const productCache = new Map<string, CatalogProductRecord | null>();
    const uniqueProductIds = Array.from(new Set(records.map((r) => r.productId)));

    await Promise.all(
      uniqueProductIds.map(async (pid) => {
        const product = await this.catalogRepo.findProductByIdRaw(pid);
        productCache.set(pid, product);
      })
    );

    const evaluatedLines: CartLineItemDto[] = [];
    let itemCount = 0;
    let purchasableItemCount = 0;
    let unavailableLineCount = 0;
    let mrpTotalPaise = 0;
    let subtotalPaise = 0;

    for (const record of records) {
      const product = productCache.get(record.productId) ?? null;
      const variant = product?.variants.find((v) => v.id === record.variantId) ?? null;

      if (!product || product.status !== 'published') {
        unavailableLineCount += 1;
        itemCount += record.quantity;
        evaluatedLines.push({
          id: record.id,
          productId: record.productId,
          variantId: record.variantId,
          slug: product?.slug ?? '',
          title: product?.title ?? 'Unavailable Product',
          subtitle: product?.subtitle ?? '',
          sku: variant?.sku ?? '',
          size: variant?.size ?? 'M',
          colorName: variant?.colorName ?? '',
          colorHex: variant?.colorHex ?? '#000000',
          publicId: product ? resolvePrimaryImage(product)?.public_id ?? '' : '',
          quantity: record.quantity,
          availableQty: 0,
          purchasable: false,
          availabilityStatus: 'out_of_stock',
          unavailableReason: 'This product is currently unavailable.',
          mrpUnitInr: 0,
          sellingUnitInr: 0,
          unitDiscountInr: 0,
          lineTotalInr: 0,
          mrpUnitPaise: 0,
          sellingUnitPaise: 0,
          lineTotalPaise: 0,
        });
        continue;
      }

      const primaryImg = resolvePrimaryImage(product);

      if (!variant || !variant.active) {
        unavailableLineCount += 1;
        itemCount += record.quantity;
        evaluatedLines.push({
          id: record.id,
          productId: product.id,
          variantId: record.variantId,
          slug: product.slug,
          title: product.title,
          subtitle: product.subtitle,
          sku: variant?.sku ?? '',
          size: variant?.size ?? 'M',
          colorName: variant?.colorName ?? '',
          colorHex: variant?.colorHex ?? '#000000',
          publicId: primaryImg?.public_id ?? '',
          ...(primaryImg?.tone ? { tone: primaryImg.tone } : {}),
          ...(primaryImg?.silhouette ? { silhouette: primaryImg.silhouette } : {}),
          quantity: record.quantity,
          availableQty: 0,
          purchasable: false,
          availabilityStatus: 'out_of_stock',
          unavailableReason: 'Selected variant is no longer active or available.',
          mrpUnitInr: 0,
          sellingUnitInr: 0,
          unitDiscountInr: 0,
          lineTotalInr: 0,
          mrpUnitPaise: 0,
          sellingUnitPaise: 0,
          lineTotalPaise: 0,
        });
        continue;
      }

      const availableQty = Math.max(0, Math.floor(variant.stockQty));
      const sellingUnitInr = variant.priceOverrideInr ?? product.priceInr;
      const mrpUnitInr = Math.max(product.compareAtPriceInr ?? sellingUnitInr, sellingUnitInr);
      const sellingUnitPaise = inrToPaise(sellingUnitInr);
      const mrpUnitPaise = inrToPaise(mrpUnitInr);
      const unitDiscountInr = paiseToInr(Math.max(0, mrpUnitPaise - sellingUnitPaise));

      let availabilityStatus: CartItemAvailability = 'in_stock';
      let purchasable = true;
      let unavailableReason: string | null = null;

      if (availableQty <= 0) {
        availabilityStatus = 'out_of_stock';
        purchasable = false;
        unavailableReason = 'Currently out of stock.';
      } else if (record.quantity > availableQty) {
        availabilityStatus = 'insufficient_stock';
        purchasable = false;
        unavailableReason = `Only ${availableQty} unit(s) available in stock.`;
      } else if (availableQty <= Math.max(1, variant.lowStockThreshold)) {
        availabilityStatus = 'low_stock';
      }

      const lineTotalPaise = purchasable ? sellingUnitPaise * record.quantity : 0;
      const lineMrpPaise = purchasable ? mrpUnitPaise * record.quantity : 0;

      itemCount += record.quantity;
      if (purchasable) {
        purchasableItemCount += record.quantity;
        mrpTotalPaise += lineMrpPaise;
        subtotalPaise += lineTotalPaise;
      } else {
        unavailableLineCount += 1;
      }

      evaluatedLines.push({
        id: record.id,
        productId: product.id,
        variantId: variant.id,
        slug: product.slug,
        title: product.title,
        subtitle: product.subtitle,
        sku: variant.sku,
        size: variant.size,
        colorName: variant.colorName,
        colorHex: variant.colorHex,
        publicId: primaryImg?.public_id ?? '',
        ...(primaryImg?.tone ? { tone: primaryImg.tone } : {}),
        ...(primaryImg?.silhouette ? { silhouette: primaryImg.silhouette } : {}),
        quantity: record.quantity,
        availableQty,
        purchasable,
        availabilityStatus,
        unavailableReason,
        mrpUnitInr,
        sellingUnitInr,
        unitDiscountInr,
        lineTotalInr: paiseToInr(lineTotalPaise),
        mrpUnitPaise,
        sellingUnitPaise,
        lineTotalPaise,
      });
    }

    const discountTotalPaise = Math.max(0, mrpTotalPaise - subtotalPaise);

    return {
      currency: 'INR',
      items: evaluatedLines,
      itemCount,
      lineCount: evaluatedLines.length,
      purchasableItemCount,
      unavailableLineCount,
      hasAvailabilityIssues: unavailableLineCount > 0,
      mrpTotalInr: paiseToInr(mrpTotalPaise),
      discountTotalInr: paiseToInr(discountTotalPaise),
      subtotalInr: paiseToInr(subtotalPaise),
      mrpTotalPaise,
      discountTotalPaise,
      subtotalPaise,
    };
  }

  public async getCart(customerId: string): Promise<CartSummaryDto> {
    this.assertConfigured();
    const items = await this.cartRepo.listItemsByCustomerId(customerId);
    return this.evaluateCartLines(items);
  }

  public async addItem(customerId: string, input: AddCartItemInput): Promise<CartSummaryDto> {
    const result = await this.addItemWithMeta(customerId, input);
    return result.cart;
  }

  public async addItemWithMeta(
    customerId: string,
    input: AddCartItemInput,
    idempotencyKey?: string
  ): Promise<{ cart: CartSummaryDto; replayed: boolean }> {
    this.assertConfigured();

    const product = await this.catalogRepo.findProductByIdRaw(input.productId);
    if (!product || product.status !== 'published') {
      throw new NotFoundError('Requested product was not found or is not published.');
    }

    const variant = this.resolveTargetVariant(product, input);
    if (!variant.active) {
      throw new UnprocessableEntityError(
        'Selected product variant is currently inactive.',
        'VARIANT_UNAVAILABLE'
      );
    }

    if (idempotencyKey) {
      if (!this.cartRepo.addItemIdempotent) {
        throw new ServiceUnavailableError(
          'Durable cart mutation idempotency store is not yet integrated.',
          'CART_IDEMPOTENCY_UNAVAILABLE'
        );
      }

      const requestHash = computeCartAddFingerprint(customerId, input, product.id, variant.id);
      const outcome = await this.cartRepo.addItemIdempotent({
        customerId,
        productId: product.id,
        variantId: variant.id,
        quantity: input.quantity,
        maxQuantity: Math.min(MAX_CART_LINE_QUANTITY, Math.max(0, variant.stockQty)),
        idempotencyKey,
        requestHash,
        ttlSeconds: CART_IDEMPOTENCY_TTL_SECONDS,
      });

      if (outcome.status === 'conflict') {
        throw new ConflictError(
          'Idempotency-Key was already used with a different cart mutation payload.',
          'IDEMPOTENCY_KEY_REUSE_CONFLICT'
        );
      }
      if (outcome.status === 'in_progress') {
        throw new ConflictError(
          'A cart mutation with this Idempotency-Key is currently in progress.',
          'IDEMPOTENCY_REQUEST_IN_PROGRESS'
        );
      }

      const cart = await this.getCart(customerId);
      return { cart, replayed: outcome.replayed };
    }

    const existing = await this.cartRepo.findItemByCustomerProductVariant(
      customerId,
      product.id,
      variant.id
    );
    const targetQty = (existing?.quantity ?? 0) + input.quantity;

    if (targetQty > MAX_CART_LINE_QUANTITY) {
      throw new UnprocessableEntityError(
        `Maximum of ${MAX_CART_LINE_QUANTITY} units allowed per variant in cart.`,
        'CART_QUANTITY_LIMIT_EXCEEDED'
      );
    }

    if (variant.stockQty <= 0 || targetQty > variant.stockQty) {
      throw new ConflictError(
        'Insufficient stock available for the requested variant quantity.',
        'INSUFFICIENT_STOCK',
        { availableQty: Math.max(0, variant.stockQty), requestedQty: targetQty }
      );
    }

    if (existing) {
      await this.cartRepo.updateItemQuantity(existing.id, customerId, targetQty);
    } else {
      await this.cartRepo.insertItem(customerId, product.id, variant.id, targetQty);
    }

    return { cart: await this.getCart(customerId), replayed: false };
  }

  public async updateItemQuantity(
    customerId: string,
    itemId: string,
    quantity: number
  ): Promise<CartSummaryDto> {
    this.assertConfigured();

    const existing = await this.cartRepo.findItemByIdForCustomer(itemId, customerId);
    if (!existing) {
      throw new NotFoundError('Cart item was not found.');
    }

    const product = await this.catalogRepo.findProductByIdRaw(existing.productId);
    if (!product || product.status !== 'published') {
      throw new UnprocessableEntityError(
        'Product is no longer published or available.',
        'PRODUCT_UNAVAILABLE'
      );
    }

    const variant = product.variants.find((v) => v.id === existing.variantId);
    if (!variant || !variant.active) {
      throw new UnprocessableEntityError(
        'Selected product variant is currently inactive.',
        'VARIANT_UNAVAILABLE'
      );
    }

    if (quantity > MAX_CART_LINE_QUANTITY) {
      throw new UnprocessableEntityError(
        `Maximum of ${MAX_CART_LINE_QUANTITY} units allowed per variant in cart.`,
        'CART_QUANTITY_LIMIT_EXCEEDED'
      );
    }

    if (variant.stockQty <= 0 || quantity > variant.stockQty) {
      throw new ConflictError(
        'Insufficient stock available for the requested variant quantity.',
        'INSUFFICIENT_STOCK',
        { availableQty: Math.max(0, variant.stockQty), requestedQty: quantity }
      );
    }

    await this.cartRepo.updateItemQuantity(existing.id, customerId, quantity);
    return this.getCart(customerId);
  }

  public async removeItem(customerId: string, itemId: string): Promise<CartSummaryDto> {
    this.assertConfigured();

    const existing = await this.cartRepo.findItemByIdForCustomer(itemId, customerId);
    if (!existing) {
      throw new NotFoundError('Cart item was not found.');
    }

    await this.cartRepo.deleteItemForCustomer(itemId, customerId);
    return this.getCart(customerId);
  }

  public async clearCart(customerId: string): Promise<CartSummaryDto> {
    this.assertConfigured();
    await this.cartRepo.clearCartForCustomer(customerId);
    return this.evaluateCartLines([]);
  }
}
