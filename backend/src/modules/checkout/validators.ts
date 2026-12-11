import { z } from 'zod';
import { MAX_CART_LINE_QUANTITY } from '../cart/types.js';
import { ALLOWED_SIZES } from '../catalog/validators.js';

export const CheckoutLineItemInputSchema = z
  .object({
    productId: z.string().trim().min(1).max(120),
    variantId: z.string().trim().min(1).max(120).optional(),
    size: z.enum(ALLOWED_SIZES),
    colorName: z.string().trim().min(1).max(80),
    quantity: z.number().int().min(1).max(MAX_CART_LINE_QUANTITY),
  })
  .strict();

export const ValidateCheckoutCartBodySchema = z
  .object({
    items: z.array(CheckoutLineItemInputSchema).max(50),
  })
  .strict();

export const ValidateCouponBodySchema = z
  .object({
    code: z.string().trim().min(2, 'Coupon code is required.').max(40),
    subtotalInr: z.number().int().nonnegative().optional(),
  })
  .strict();

export const CheckoutQuoteBodySchema = z
  .object({
    addressId: z.union([z.string().trim().min(1).max(120), z.null()]).optional(),
    couponCode: z.union([z.string().trim().min(1).max(40), z.null()]).optional(),
    items: z.array(CheckoutLineItemInputSchema).min(1).max(50),
  })
  .strict();

export const SubmitCheckoutOrderBodySchema = z
  .object({
    idempotencyKey: z.string().trim().min(8).max(120).optional(),
    quoteId: z.string().trim().max(120).optional(),
    addressId: z.string().trim().min(1, 'Shipping address is required.').max(120),
    couponCode: z.union([z.string().trim().min(1).max(40), z.null()]).optional(),
    paymentMethod: z.enum(['cashfree_online', 'cod']),
    acceptedTerms: z.literal(true, {
      errorMap: () => ({ message: 'Order acceptance terms must be agreed to before placing an order.' }),
    }),
    items: z.array(CheckoutLineItemInputSchema).min(1, 'At least one item is required.').max(50),
  })
  .strict();

export type CheckoutLineItemInput = z.infer<typeof CheckoutLineItemInputSchema>;
export type ValidateCouponInput = z.infer<typeof ValidateCouponBodySchema>;
export type CheckoutQuoteInput = z.infer<typeof CheckoutQuoteBodySchema>;
export type SubmitCheckoutOrderInput = z.infer<typeof SubmitCheckoutOrderBodySchema>;
