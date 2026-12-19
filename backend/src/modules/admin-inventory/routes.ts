import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { sendSuccess } from '../../utils/response.js';
import type { AuthGuards } from '../../middleware/auth.js';
import type { AdminInventoryService } from './service.js';

const AdjustVariantStockSchema = z.object({
  newQty: z.number().int().min(0).optional(),
  deltaQty: z.number().int().optional(),
  lowStockThreshold: z.number().int().min(0).optional(),
  reason: z.string().trim().min(3).max(500),
  movementType: z
    .enum(['ADMIN_ADJUSTMENT', 'RESTOCK', 'DAMAGE_WRITEOFF'])
    .optional(),
  idempotencyKey: z.string().trim().min(4).max(128).optional(),
});

export async function adminInventoryRoutes(
  app: FastifyInstance,
  deps: {
    service: AdminInventoryService;
    guards: AuthGuards;
  }
): Promise<void> {
  const { service, guards } = deps;

  app.get(
    '/admin/inventory',
    { preHandler: [guards.requireAdminAuth, guards.requireAdminPermission('inventory:read')] },
    async (request, reply) => {
      const query = z
        .object({
          search: z.string().optional(),
          productId: z.string().optional(),
          lowStockOnly: z
            .union([z.boolean(), z.enum(['true', 'false'])])
            .optional()
            .transform((v) => v === true || v === 'true'),
          outOfStockOnly: z
            .union([z.boolean(), z.enum(['true', 'false'])])
            .optional()
            .transform((v) => v === true || v === 'true'),
          page: z.coerce.number().int().min(1).default(1),
          limit: z.coerce.number().int().min(1).max(100).default(50),
        })
        .parse(request.query);

      const result = await service.listInventory(query);
      const items = result.items.map((item) => ({
        ...item,
        id: item.id ?? item.variantId,
      }));
      return sendSuccess(reply, { items }, 200, {
        page: query.page,
        limit: query.limit,
        total: result.total,
        total_pages: Math.ceil(result.total / query.limit),
      });
    }
  );

  app.patch(
    '/admin/inventory/variants/:variantId',
    { preHandler: [guards.requireAdminAuth, guards.requireAdminPermission('inventory:write')] },
    async (request, reply) => {
      const { variantId } = request.params as { variantId: string };
      const body = AdjustVariantStockSchema.parse(request.body);
      const headerKey = request.headers['idempotency-key'];
      const idempotencyKey =
        body.idempotencyKey ?? (typeof headerKey === 'string' ? headerKey : undefined);
      const auth = request.adminAuth!;

      const result = await service.adjustVariantStock(
        { staff: auth.staff, requestId: request.id },
        variantId,
        {
          ...body,
          idempotencyKey,
        }
      );

      return sendSuccess(reply, {
        ...result,
        variant: {
          ...result.variant,
          id: result.variant.id ?? result.variant.variantId,
        },
      });
    }
  );

  app.get(
    '/admin/inventory/movements',
    { preHandler: [guards.requireAdminAuth, guards.requireAdminPermission('inventory:read')] },
    async (request, reply) => {
      const query = z
        .object({
          productId: z.string().optional(),
          variantId: z.string().optional(),
          sku: z.string().optional(),
          page: z.coerce.number().int().min(1).default(1),
          limit: z.coerce.number().int().min(1).max(100).default(50),
        })
        .parse(request.query);

      const result = await service.listStockMovements(query);
      return sendSuccess(reply, { items: result.items }, 200, {
        page: query.page,
        limit: query.limit,
        total: result.total,
        total_pages: Math.ceil(result.total / query.limit),
      });
    }
  );
}
