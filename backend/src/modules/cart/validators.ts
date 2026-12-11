import { z } from 'zod';
import { ALLOWED_SIZES } from '../catalog/validators.js';
import { MAX_CART_LINE_QUANTITY } from './types.js';

export const AddCartItemBodySchema = z
  .object({
    productId: z.string().trim().min(1, 'productId is required.').max(120),
    variantId: z.string().trim().min(1).max(120).optional(),
    size: z.enum(ALLOWED_SIZES).optional(),
    colorName: z.string().trim().min(1).max(80).optional(),
    quantity: z
      .number()
      .int('Quantity must be a whole integer.')
      .min(1, 'Quantity must be at least 1.')
      .max(
        MAX_CART_LINE_QUANTITY,
        `Quantity cannot exceed ${MAX_CART_LINE_QUANTITY} units per line item.`
      )
      .default(1),
  })
  .strict()
  .refine((data) => data.variantId !== undefined || data.size !== undefined, {
    message: 'Either variantId or size must be specified to select a variant.',
  });

export const UpdateCartItemQuantityBodySchema = z
  .object({
    quantity: z
      .number()
      .int('Quantity must be a whole integer.')
      .min(1, 'Quantity must be at least 1.')
      .max(
        MAX_CART_LINE_QUANTITY,
        `Quantity cannot exceed ${MAX_CART_LINE_QUANTITY} units per line item.`
      ),
  })
  .strict();

export const CartItemIdParamsSchema = z.object({
  itemId: z.string().trim().min(1).max(120),
});

export type AddCartItemInput = z.infer<typeof AddCartItemBodySchema>;
export type UpdateCartItemQuantityInput = z.infer<typeof UpdateCartItemQuantityBodySchema>;
