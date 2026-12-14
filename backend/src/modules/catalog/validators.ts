import { z } from 'zod';
import type { GarmentCategory, GarmentSize } from './types.js';

export const ALLOWED_CATEGORIES = [
  'tailoring',
  'streetwear',
  'outerwear',
  'trousers',
  'knitwear',
  'dresses',
  'accessories',
] as const satisfies readonly GarmentCategory[];

export const ALLOWED_SIZES = [
  'XXS',
  'XS',
  'S',
  'M',
  'L',
  'XL',
  'XXL',
  'XXXL',
] as const satisfies readonly GarmentSize[];

export const ALLOWED_PRICE_RANGES = ['under-10000', '10000-20000', 'above-20000'] as const;
export const ALLOWED_SORTS = ['featured', 'newest', 'price_asc', 'price_desc'] as const;

function splitCommaParam(raw: string | undefined): string[] {
  if (!raw) return [];
  return raw
    .split(',')
    .map((item) => item.trim())
    .filter((item) => item.length > 0);
}

const CategorySet = new Set<string>(ALLOWED_CATEGORIES);
const SizeSet = new Set<string>(ALLOWED_SIZES);

export const CatalogListQuerySchema = z
  .object({
    collection: z.string().trim().max(80).optional(),
    category: z
      .string()
      .trim()
      .max(200)
      .optional()
      .refine((val) => splitCommaParam(val).every((c) => CategorySet.has(c)), {
        message: 'One or more requested categories are invalid.',
      }),
    size: z
      .string()
      .trim()
      .max(120)
      .optional()
      .refine((val) => splitCommaParam(val).every((s) => SizeSet.has(s)), {
        message: 'One or more requested sizes are invalid.',
      }),
    color: z.string().trim().max(160).optional(),
    price_range: z.enum(ALLOWED_PRICE_RANGES).optional(),
    min_price: z.coerce.number().int().min(0).max(1_000_000).optional(),
    max_price: z.coerce.number().int().min(0).max(1_000_000).optional(),
    q: z.string().trim().max(100).optional(),
    sort: z.enum(ALLOWED_SORTS).default('featured'),
    page: z.coerce.number().int().min(1).max(1000).default(1),
    limit: z.coerce.number().int().min(1).max(48).default(12),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (
      data.min_price !== undefined &&
      data.max_price !== undefined &&
      data.min_price > data.max_price
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['min_price'],
        message: 'min_price cannot be greater than max_price.',
      });
    }
  })
  .transform((data) => ({
    collection: data.collection || undefined,
    categories: splitCommaParam(data.category) as GarmentCategory[],
    sizes: splitCommaParam(data.size) as GarmentSize[],
    colors: splitCommaParam(data.color),
    priceRange: data.price_range,
    minPrice: data.min_price,
    maxPrice: data.max_price,
    search: data.q || undefined,
    sort: data.sort,
    page: data.page,
    limit: data.limit,
  }));

export type CatalogListQuery = z.infer<typeof CatalogListQuerySchema>;

export const ProductIdOrSlugParamsSchema = z.object({
  idOrSlug: z.string().trim().min(1).max(160),
});

export const ProductVariantParamsSchema = z.object({
  idOrSlug: z.string().trim().min(1).max(160),
  variantId: z.string().trim().min(1).max(120),
});
