import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import {
  buildSuccessEnvelope,
  createSuccessEnvelopeSchema,
  ErrorEnvelopeSchema,
} from '../../utils/response.js';
import type { CatalogRepositoryPort } from './ports.js';
import { CatalogService } from './service.js';
import {
  ALLOWED_CATEGORIES,
  ALLOWED_SIZES,
  CatalogListQuerySchema,
  ProductIdOrSlugParamsSchema,
  ProductVariantParamsSchema,
} from './validators.js';

const CategoryEnumSchema = z.enum(ALLOWED_CATEGORIES);
const SizeEnumSchema = z.enum(ALLOWED_SIZES);

const ProductColorOptionSchema = z.object({
  name: z.string(),
  hex: z.string(),
});

const ProductImageDtoSchema = z.object({
  id: z.string(),
  public_id: z.string(),
  url: z.string().url().optional(),
  alt: z.string(),
  is_primary: z.boolean(),
  tone: z.enum(['navy', 'obsidian', 'ivory', 'slate']).optional(),
  silhouette: z.enum(['coat', 'hoodie', 'jacket', 'trousers', 'knit', 'bag']).optional(),
  variant: z.enum(['front', 'detail']).optional(),
});

const ProductVariantDtoSchema = z.object({
  id: z.string(),
  sku: z.string(),
  size: SizeEnumSchema,
  color_name: z.string(),
  color_hex: z.string(),
  stock_qty: z.number().int().nonnegative(),
  price_override_inr: z.number().int().nullable(),
  active: z.boolean(),
  purchasable: z.boolean(),
  effective_price_inr: z.number().int().nonnegative(),
});

const Product3DAssetSpecSchema = z
  .object({
    model3DUrl: z.string().nullable().optional(),
    modelFormat: z.enum(['glb', 'gltf', 'procedural-prototype']).optional(),
    productFrontImage: z.string().optional(),
    productBackImage: z.string().optional(),
    productGallery: z.array(z.string()).optional(),
    productVideo: z.string().optional(),
    fabricType: z.string().optional(),
    materialPreset: z
      .enum(['cotton', 'denim', 'fleece', 'wool', 'leather-like', 'nylon'])
      .optional(),
  })
  .optional();

const ProductDtoSchema = z.object({
  id: z.string(),
  slug: z.string(),
  sku_prefix: z.string(),
  title: z.string(),
  subtitle: z.string(),
  fabric_spec: z.string(),
  category: CategoryEnumSchema,
  collection_tags: z.array(z.string()),
  price_inr: z.number().int().nonnegative(),
  compare_at_price_inr: z.number().int().nullable(),
  badge: z.string().optional(),
  is_new_drop: z.boolean(),
  is_featured_deal: z.boolean(),
  created_at: z.string(),
  images: z.array(ProductImageDtoSchema),
  variants: z.array(ProductVariantDtoSchema),
  available_sizes: z.array(SizeEnumSchema),
  available_colors: z.array(ProductColorOptionSchema),
  assets3d: Product3DAssetSpecSchema,
});

const CategorySummaryDtoSchema = z.object({
  value: CategoryEnumSchema,
  label: z.string(),
  count: z.number().int().nonnegative(),
});

const CatalogFacetsDtoSchema = z.object({
  categories: z.array(CategorySummaryDtoSchema),
  sizes: z.array(
    z.object({
      value: SizeEnumSchema,
      count: z.number().int().nonnegative(),
    })
  ),
  colors: z.array(
    z.object({
      name: z.string(),
      hex: z.string(),
      count: z.number().int().nonnegative(),
    })
  ),
  price_ranges: z.array(
    z.object({
      id: z.string(),
      label: z.string(),
      min: z.number().int().optional(),
      max: z.number().int().optional(),
    })
  ),
});

const CatalogListDataSchema = z.object({
  items: z.array(ProductDtoSchema),
  facets: CatalogFacetsDtoSchema,
});

export interface CatalogRoutesOptions {
  catalogRepo: CatalogRepositoryPort;
}

/**
 * Registers public storefront catalog, category, and product variant routes under `/api/v1`.
 * Strictly exposes published products and customer-safe fields only.
 */
export async function catalogRoutes(
  app: FastifyInstance,
  options: CatalogRoutesOptions
): Promise<void> {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();
  const service = new CatalogService(options.catalogRepo);

  typedApp.get(
    '/products',
    {
      schema: {
        tags: ['Catalog'],
        summary: 'List published products with validated filters, facets, sorting, and pagination',
        querystring: CatalogListQuerySchema,
        response: {
          200: createSuccessEnvelopeSchema(CatalogListDataSchema),
          400: ErrorEnvelopeSchema,
          503: ErrorEnvelopeSchema,
        },
      },
    },
    async (request, reply) => {
      const result = await service.listProducts(request.query);
      return reply
        .code(200)
        .send(buildSuccessEnvelope({ items: result.items, facets: result.facets }, result.meta));
    }
  );

  typedApp.get(
    '/deals',
    {
      schema: {
        tags: ['Catalog'],
        summary: 'List published featured-deal products with filters, facets, and pagination',
        querystring: CatalogListQuerySchema,
        response: {
          200: createSuccessEnvelopeSchema(CatalogListDataSchema),
          400: ErrorEnvelopeSchema,
          503: ErrorEnvelopeSchema,
        },
      },
    },
    async (request, reply) => {
      const result = await service.listProducts({
        ...request.query,
        collection: 'deals',
      });
      return reply
        .code(200)
        .send(buildSuccessEnvelope({ items: result.items, facets: result.facets }, result.meta));
    }
  );

  const registerCategoryHandler = (path: string) => {
    typedApp.get(
      path,
      {
        schema: {
          tags: ['Catalog'],
          summary: 'Retrieve product categories and published item counts',
          response: {
            200: createSuccessEnvelopeSchema(z.array(CategorySummaryDtoSchema)),
            503: ErrorEnvelopeSchema,
          },
        },
      },
      async (_request, reply) => {
        const categories = await service.listCategories();
        return reply.code(200).send(buildSuccessEnvelope(categories));
      }
    );
  };

  registerCategoryHandler('/categories');
  registerCategoryHandler('/products/categories');

  typedApp.get(
    '/products/:idOrSlug',
    {
      schema: {
        tags: ['Catalog'],
        summary: 'Retrieve published product details by ID or slug',
        params: ProductIdOrSlugParamsSchema,
        response: {
          200: createSuccessEnvelopeSchema(ProductDtoSchema),
          400: ErrorEnvelopeSchema,
          404: ErrorEnvelopeSchema,
          503: ErrorEnvelopeSchema,
        },
      },
    },
    async (request, reply) => {
      const product = await service.getProductDetail(request.params.idOrSlug);
      return reply.code(200).send(buildSuccessEnvelope(product));
    }
  );

  typedApp.get(
    '/products/:idOrSlug/variants',
    {
      schema: {
        tags: ['Catalog'],
        summary: 'Retrieve active variants for a published product',
        params: ProductIdOrSlugParamsSchema,
        response: {
          200: createSuccessEnvelopeSchema(z.array(ProductVariantDtoSchema)),
          400: ErrorEnvelopeSchema,
          404: ErrorEnvelopeSchema,
          503: ErrorEnvelopeSchema,
        },
      },
    },
    async (request, reply) => {
      const variants = await service.listProductVariants(request.params.idOrSlug);
      return reply.code(200).send(buildSuccessEnvelope(variants));
    }
  );

  typedApp.get(
    '/products/:idOrSlug/variants/:variantId',
    {
      schema: {
        tags: ['Catalog'],
        summary: 'Validate and retrieve a specific active variant belonging to a published product',
        params: ProductVariantParamsSchema,
        response: {
          200: createSuccessEnvelopeSchema(ProductVariantDtoSchema),
          400: ErrorEnvelopeSchema,
          404: ErrorEnvelopeSchema,
          503: ErrorEnvelopeSchema,
        },
      },
    },
    async (request, reply) => {
      const variant = await service.getProductVariant(
        request.params.idOrSlug,
        request.params.variantId
      );
      return reply.code(200).send(buildSuccessEnvelope(variant));
    }
  );
}
