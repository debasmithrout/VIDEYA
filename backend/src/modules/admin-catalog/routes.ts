import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { sendSuccess } from '../../utils/response.js';
import type { AuthGuards } from '../../middleware/auth.js';
import type { AdminCatalogService } from './service.js';

const CategoryEnum = z.enum([
  'tailoring',
  'streetwear',
  'outerwear',
  'trousers',
  'knitwear',
  'dresses',
  'accessories',
]);

const SizeEnum = z.enum(['XXS', 'XS', 'S', 'M', 'L', 'XL', 'XXL', 'XXXL']);

const CreateProductSchema = z.object({
  slug: z.string().min(2).max(140).optional(),
  skuPrefix: z.string().min(2).max(40),
  name: z.string().min(2).max(160),
  description: z.string().min(1).max(4000),
  brand: z.string().max(80).optional(),
  category: CategoryEnum,
  collection: z.string().max(80).optional(),
  regularPriceInr: z.number().int().positive(),
  salePriceInr: z.number().int().positive().nullable().optional(),
  costPriceInr: z.number().int().nonnegative().nullable().optional(),
  status: z.enum(['published', 'draft', 'archived']).optional(),
  preOrderEnabled: z.boolean().optional(),
  media: z
    .object({
      frontImage: z.string().max(500).optional(),
      backImage: z.string().max(500).optional(),
      gallery: z.array(z.string().max(500)).optional(),
      videoUrl: z.string().max(500).optional(),
      model3DUrl: z.string().max(500).optional(),
    })
    .optional(),
  specs: z
    .object({
      fabric: z.string().max(200).optional(),
      gsm: z.string().max(80).optional(),
      fit: z.string().max(100).optional(),
      color: z.string().max(100).optional(),
      material: z.string().max(200).optional(),
      careInstructions: z.string().max(500).optional(),
    })
    .optional(),
  variants: z
    .array(
      z.object({
        sku: z.string().min(2).max(60),
        size: SizeEnum,
        colorName: z.string().min(1).max(60),
        colorHex: z.string().regex(/^#[0-9A-Fa-f]{6}$/),
        initialStockQty: z.number().int().nonnegative().optional(),
        lowStockThreshold: z.number().int().nonnegative().optional(),
        priceOverrideInr: z.number().int().positive().nullable().optional(),
        active: z.boolean().optional(),
      })
    )
    .min(1),
});

const UpdateProductSchema = z.object({
  slug: z.string().min(2).max(140).optional(),
  skuPrefix: z.string().min(2).max(40).optional(),
  name: z.string().min(2).max(160).optional(),
  description: z.string().min(1).max(4000).optional(),
  brand: z.string().max(80).optional(),
  category: CategoryEnum.optional(),
  collection: z.string().max(80).optional(),
  regularPriceInr: z.number().int().positive().optional(),
  salePriceInr: z.number().int().positive().nullable().optional(),
  costPriceInr: z.number().int().nonnegative().nullable().optional(),
  preOrderEnabled: z.boolean().optional(),
  media: z
    .object({
      frontImage: z.string().max(500).optional(),
      backImage: z.string().max(500).optional(),
      gallery: z.array(z.string().max(500)).optional(),
      videoUrl: z.string().max(500).optional(),
      model3DUrl: z.string().max(500).optional(),
    })
    .optional(),
  specs: z
    .object({
      fabric: z.string().max(200).optional(),
      gsm: z.string().max(80).optional(),
      fit: z.string().max(100).optional(),
      color: z.string().max(100).optional(),
      material: z.string().max(200).optional(),
      careInstructions: z.string().max(500).optional(),
    })
    .optional(),
});

const CreateCategorySchema = z.object({
  slug: CategoryEnum,
  name: z.string().min(2).max(80),
  description: z.string().max(500).optional(),
  imageUrl: z.string().max(500).nullable().optional(),
  sortOrder: z.number().int().min(0).max(2147483647).optional(),
  active: z.boolean().optional(),
});

const UpdateCategorySchema = z.object({
  name: z.string().min(2).max(80).optional(),
  description: z.string().max(500).optional(),
  imageUrl: z.string().max(500).nullable().optional(),
  sortOrder: z.number().int().min(0).max(2147483647).optional(),
});

const CreateVariantSchema = z.object({
  sku: z.string().min(2).max(60),
  size: SizeEnum,
  colorName: z.string().min(1).max(60),
  colorHex: z.string().regex(/^#[0-9A-Fa-f]{6}$/),
  lowStockThreshold: z.number().int().nonnegative().optional(),
  priceOverrideInr: z.number().int().positive().nullable().optional(),
  active: z.boolean().optional(),
});

// Strict schema: rejects attempts to directly tamper with stockQty outside inventory API.
const UpdateVariantSchema = z
  .object({
    sku: z.string().min(2).max(60).optional(),
    size: SizeEnum.optional(),
    colorName: z.string().min(1).max(60).optional(),
    colorHex: z.string().regex(/^#[0-9A-Fa-f]{6}$/).optional(),
    lowStockThreshold: z.number().int().nonnegative().optional(),
    priceOverrideInr: z.number().int().positive().nullable().optional(),
    active: z.boolean().optional(),
  })
  .strict();

export async function adminCatalogRoutes(
  app: FastifyInstance,
  deps: {
    service: AdminCatalogService;
    guards: AuthGuards;
  }
): Promise<void> {
  const { service, guards } = deps;

  app.get(
    '/admin/categories',
    { preHandler: [guards.requireAdminAuth, guards.requireAdminPermission('products:read')] },
    async (_request, reply) => {
      const items = await service.listCategories();
      return sendSuccess(reply, { items });
    }
  );

  app.post(
    '/admin/categories',
    { preHandler: [guards.requireAdminAuth, guards.requireAdminPermission('products:write')] },
    async (request, reply) => {
      const body = CreateCategorySchema.parse(request.body);
      const auth = request.adminAuth!;
      const created = await service.createCategory(
        { staff: auth.staff, permissions: auth.permissions, requestId: request.id },
        body
      );
      return sendSuccess(reply, { category: created }, 201);
    }
  );

  app.patch(
    '/admin/categories/:id',
    { preHandler: [guards.requireAdminAuth, guards.requireAdminPermission('products:write')] },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const body = UpdateCategorySchema.parse(request.body);
      const auth = request.adminAuth!;
      const updated = await service.updateCategory(
        { staff: auth.staff, permissions: auth.permissions, requestId: request.id },
        id,
        body
      );
      return sendSuccess(reply, { category: updated });
    }
  );

  app.post(
    '/admin/categories/:id/activate',
    { preHandler: [guards.requireAdminAuth, guards.requireAdminPermission('products:write')] },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const auth = request.adminAuth!;
      const updated = await service.setCategoryActive(
        { staff: auth.staff, permissions: auth.permissions, requestId: request.id },
        id,
        true
      );
      return sendSuccess(reply, { category: updated });
    }
  );

  app.post(
    '/admin/categories/:id/deactivate',
    { preHandler: [guards.requireAdminAuth, guards.requireAdminPermission('products:write')] },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const auth = request.adminAuth!;
      const updated = await service.setCategoryActive(
        { staff: auth.staff, permissions: auth.permissions, requestId: request.id },
        id,
        false
      );
      return sendSuccess(reply, { category: updated });
    }
  );

  app.delete(
    '/admin/categories/:id',
    { preHandler: [guards.requireAdminAuth, guards.requireAdminPermission('products:write')] },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const auth = request.adminAuth!;
      await service.deleteCategory(
        { staff: auth.staff, permissions: auth.permissions, requestId: request.id },
        id
      );
      return sendSuccess(reply, { deleted: true });
    }
  );

  app.get(
    '/admin/products',
    { preHandler: [guards.requireAdminAuth, guards.requireAdminPermission('products:read')] },
    async (request, reply) => {
      const query = z
        .object({
          search: z.string().optional(),
          category: CategoryEnum.optional(),
          status: z.enum(['published', 'draft', 'archived']).optional(),
          lowStockOnly: z
            .union([z.boolean(), z.enum(['true', 'false'])])
            .optional()
            .transform((v) => v === true || v === 'true'),
          sort: z.enum(['updated_desc', 'name_asc', 'price_asc', 'price_desc']).optional(),
          page: z.coerce.number().int().min(1).default(1),
          limit: z.coerce.number().int().min(1).max(100).default(24),
        })
        .parse(request.query);

      const auth = request.adminAuth!;
      const result = await service.listProducts(
        { staff: auth.staff, permissions: auth.permissions, requestId: request.id },
        query
      );
      return sendSuccess(reply, { items: result.items }, 200, {
        page: query.page,
        limit: query.limit,
        total: result.total,
        total_pages: Math.ceil(result.total / query.limit),
      });
    }
  );

  app.get(
    '/admin/products/:id',
    { preHandler: [guards.requireAdminAuth, guards.requireAdminPermission('products:read')] },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const auth = request.adminAuth!;
      const product = await service.getProductById(
        { staff: auth.staff, permissions: auth.permissions, requestId: request.id },
        id
      );
      return sendSuccess(reply, { product });
    }
  );

  app.post(
    '/admin/products',
    { preHandler: [guards.requireAdminAuth, guards.requireAdminPermission('products:write')] },
    async (request, reply) => {
      const body = CreateProductSchema.parse(request.body);
      const auth = request.adminAuth!;
      const product = await service.createProduct(
        { staff: auth.staff, permissions: auth.permissions, requestId: request.id },
        body
      );
      return sendSuccess(reply, { product }, 201);
    }
  );

  app.patch(
    '/admin/products/:id',
    { preHandler: [guards.requireAdminAuth, guards.requireAdminPermission('products:write')] },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const body = UpdateProductSchema.parse(request.body);
      const auth = request.adminAuth!;
      const product = await service.updateProduct(
        { staff: auth.staff, permissions: auth.permissions, requestId: request.id },
        id,
        body
      );
      return sendSuccess(reply, { product });
    }
  );

  app.post(
    '/admin/products/:id/publish',
    { preHandler: [guards.requireAdminAuth, guards.requireAdminPermission('products:write')] },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const auth = request.adminAuth!;
      const product = await service.changeProductStatus(
        { staff: auth.staff, permissions: auth.permissions, requestId: request.id },
        id,
        'published'
      );
      return sendSuccess(reply, { product });
    }
  );

  app.post(
    '/admin/products/:id/unpublish',
    { preHandler: [guards.requireAdminAuth, guards.requireAdminPermission('products:write')] },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const auth = request.adminAuth!;
      const product = await service.changeProductStatus(
        { staff: auth.staff, permissions: auth.permissions, requestId: request.id },
        id,
        'draft'
      );
      return sendSuccess(reply, { product });
    }
  );

  app.post(
    '/admin/products/:id/archive',
    { preHandler: [guards.requireAdminAuth, guards.requireAdminPermission('products:write')] },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const auth = request.adminAuth!;
      const product = await service.changeProductStatus(
        { staff: auth.staff, permissions: auth.permissions, requestId: request.id },
        id,
        'archived'
      );
      return sendSuccess(reply, { product });
    }
  );

  app.post(
    '/admin/products/:id/duplicate',
    { preHandler: [guards.requireAdminAuth, guards.requireAdminPermission('products:write')] },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const auth = request.adminAuth!;
      const product = await service.duplicateProduct(
        { staff: auth.staff, permissions: auth.permissions, requestId: request.id },
        id
      );
      return sendSuccess(reply, { product }, 201);
    }
  );

  app.get(
    '/admin/products/:productId/variants',
    { preHandler: [guards.requireAdminAuth, guards.requireAdminPermission('products:read')] },
    async (request, reply) => {
      const { productId } = request.params as { productId: string };
      const items = await service.listVariants(productId);
      return sendSuccess(reply, { items });
    }
  );

  app.post(
    '/admin/products/:productId/variants',
    { preHandler: [guards.requireAdminAuth, guards.requireAdminPermission('products:write')] },
    async (request, reply) => {
      const { productId } = request.params as { productId: string };
      const body = CreateVariantSchema.parse(request.body);
      const auth = request.adminAuth!;
      const variant = await service.createVariant(
        { staff: auth.staff, permissions: auth.permissions, requestId: request.id },
        productId,
        body
      );
      return sendSuccess(reply, { variant }, 201);
    }
  );

  app.patch(
    '/admin/variants/:variantId',
    { preHandler: [guards.requireAdminAuth, guards.requireAdminPermission('products:write')] },
    async (request, reply) => {
      const { variantId } = request.params as { variantId: string };
      const body = UpdateVariantSchema.parse(request.body);
      const auth = request.adminAuth!;
      const variant = await service.updateVariant(
        { staff: auth.staff, permissions: auth.permissions, requestId: request.id },
        variantId,
        body
      );
      return sendSuccess(reply, { variant });
    }
  );

  app.post(
    '/admin/variants/:variantId/activate',
    { preHandler: [guards.requireAdminAuth, guards.requireAdminPermission('products:write')] },
    async (request, reply) => {
      const { variantId } = request.params as { variantId: string };
      const auth = request.adminAuth!;
      const variant = await service.setVariantActive(
        { staff: auth.staff, permissions: auth.permissions, requestId: request.id },
        variantId,
        true
      );
      return sendSuccess(reply, { variant });
    }
  );

  app.post(
    '/admin/variants/:variantId/deactivate',
    { preHandler: [guards.requireAdminAuth, guards.requireAdminPermission('products:write')] },
    async (request, reply) => {
      const { variantId } = request.params as { variantId: string };
      const auth = request.adminAuth!;
      const variant = await service.setVariantActive(
        { staff: auth.staff, permissions: auth.permissions, requestId: request.id },
        variantId,
        false
      );
      return sendSuccess(reply, { variant });
    }
  );

  app.get(
    '/admin/products/:productId/images',
    { preHandler: [guards.requireAdminAuth, guards.requireAdminPermission('products:read')] },
    async (request, reply) => {
      const { productId } = request.params as { productId: string };
      const items = await service.listImages(productId);
      return sendSuccess(reply, { items });
    }
  );

  app.post(
    '/admin/products/:productId/images',
    { preHandler: [guards.requireAdminAuth, guards.requireAdminPermission('products:write')] },
    async (request, reply) => {
      const { productId } = request.params as { productId: string };
      const body = z
        .object({
          publicId: z.string().min(2).max(200),
          url: z.string().min(5).max(500),
          alt: z.string().max(200).optional(),
          isPrimary: z.boolean().optional(),
          sortOrder: z.number().int().min(0).max(2147483647).optional(),
          variantType: z.enum(['front', 'back', 'detail', 'gallery']).optional(),
        })
        .parse(request.body);
      const auth = request.adminAuth!;
      const image = await service.addImage(
        { staff: auth.staff, permissions: auth.permissions, requestId: request.id },
        productId,
        body
      );
      return sendSuccess(reply, { image }, 201);
    }
  );

  app.patch(
    '/admin/products/:productId/images/reorder',
    { preHandler: [guards.requireAdminAuth, guards.requireAdminPermission('products:write')] },
    async (request, reply) => {
      const { productId } = request.params as { productId: string };
      const body = z.object({ orderedImageIds: z.array(z.string().min(1)).min(1) }).parse(request.body);
      const auth = request.adminAuth!;
      const items = await service.reorderImages(
        { staff: auth.staff, permissions: auth.permissions, requestId: request.id },
        productId,
        body.orderedImageIds
      );
      return sendSuccess(reply, { items });
    }
  );

  app.post(
    '/admin/products/:productId/images/:imageId/primary',
    { preHandler: [guards.requireAdminAuth, guards.requireAdminPermission('products:write')] },
    async (request, reply) => {
      const { productId, imageId } = request.params as { productId: string; imageId: string };
      const auth = request.adminAuth!;
      const items = await service.setPrimaryImage(
        { staff: auth.staff, permissions: auth.permissions, requestId: request.id },
        productId,
        imageId
      );
      return sendSuccess(reply, { items });
    }
  );

  app.delete(
    '/admin/products/:productId/images/:imageId',
    { preHandler: [guards.requireAdminAuth, guards.requireAdminPermission('products:write')] },
    async (request, reply) => {
      const { productId, imageId } = request.params as { productId: string; imageId: string };
      const auth = request.adminAuth!;
      await service.removeImage(
        { staff: auth.staff, permissions: auth.permissions, requestId: request.id },
        productId,
        imageId
      );
      return sendSuccess(reply, { removed: true });
    }
  );

  app.post(
    '/admin/media/upload-signature',
    {
      preHandler: [
        guards.requireAdminAuth,
        guards.requireAnyAdminPermission('products:write', 'collections:write', 'homepage:write'),
      ],
    },
    async (request, reply) => {
      const body = z
        .object({
          folder: z.enum(['products', 'collections', 'drops', 'homepage']),
          publicIdPrefix: z.string().min(1).max(60).optional(),
          resourceType: z.enum(['image', 'video', 'raw']).default('image'),
        })
        .parse(request.body);
      const auth = request.adminAuth!;
      const upload = await service.createMediaUploadSignature(
        { staff: auth.staff, permissions: auth.permissions, requestId: request.id },
        body
      );
      return sendSuccess(reply, { upload });
    }
  );
}
