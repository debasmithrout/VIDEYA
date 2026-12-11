import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { sendSuccess } from '../../utils/response.js';
import type { AuthGuards } from '../../middleware/auth.js';
import type { AdminPreOrdersService } from './service.js';

const PreOrderStatusEnum = z.enum([
  'Draft',
  'Scheduled',
  'Open',
  'Sold Out',
  'Closed',
  'Fulfillment',
  'Completed',
  'Cancelled',
]);

const SizeEnum = z.enum(['XXS', 'XS', 'S', 'M', 'L', 'XL', 'XXL', 'XXXL']);

export async function adminPreOrdersRoutes(
  app: FastifyInstance,
  deps: {
    service: AdminPreOrdersService;
    guards: AuthGuards;
  }
): Promise<void> {
  const { service, guards } = deps;

  app.get(
    '/admin/pre-orders',
    { preHandler: [guards.requireAdminAuth, guards.requireAdminPermission('preorders:read')] },
    async (_request, reply) => {
      const items = await service.listCampaigns();
      return sendSuccess(reply, { items });
    }
  );

  app.get(
    '/admin/pre-orders/:id',
    { preHandler: [guards.requireAdminAuth, guards.requireAdminPermission('preorders:read')] },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const campaign = await service.getCampaignById(id);
      return sendSuccess(reply, { campaign });
    }
  );

  app.get(
    '/admin/pre-orders/:id/customers',
    { preHandler: [guards.requireAdminAuth, guards.requireAdminPermission('preorders:read')] },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const items = await service.listCustomers(id);
      return sendSuccess(reply, { items });
    }
  );

  app.post(
    '/admin/pre-orders',
    { preHandler: [guards.requireAdminAuth, guards.requireAdminPermission('preorders:write')] },
    async (request, reply) => {
      const body = z
        .object({
          productId: z.string().nullable().default(null),
          productName: z.string().min(2).max(160),
          skuPrefix: z.string().min(2).max(40),
          isNewDraft: z.boolean().optional(),
          imageUrl: z.string().max(500).optional(),
          preOrderPriceInr: z.number().int().positive(),
          openDateIst: z.string().min(8),
          closeDateIst: z.string().min(8),
          estimatedDispatchDateIst: z.string().min(8),
          maxQuantityLimit: z.number().int().positive(),
          enabled: z.boolean().optional(),
          status: PreOrderStatusEnum.optional(),
          notes: z.string().max(1000).optional(),
        })
        .parse(request.body);
      const auth = request.adminAuth!;
      const campaign = await service.createCampaign(
        { staff: auth.staff, requestId: request.id },
        body
      );
      return sendSuccess(reply, { campaign }, 201);
    }
  );

  app.patch(
    '/admin/pre-orders/:id',
    { preHandler: [guards.requireAdminAuth, guards.requireAdminPermission('preorders:write')] },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const body = z
        .object({
          productName: z.string().min(2).max(160).optional(),
          preOrderPriceInr: z.number().int().positive().optional(),
          openDateIst: z.string().min(8).optional(),
          closeDateIst: z.string().min(8).optional(),
          estimatedDispatchDateIst: z.string().min(8).optional(),
          maxQuantityLimit: z.number().int().positive().optional(),
          status: PreOrderStatusEnum.optional(),
          notes: z.string().max(1000).optional(),
        })
        .parse(request.body);
      const auth = request.adminAuth!;
      const campaign = await service.updateCampaign(
        { staff: auth.staff, requestId: request.id },
        id,
        body
      );
      return sendSuccess(reply, { campaign });
    }
  );

  app.post(
    '/admin/pre-orders/:id/activate',
    { preHandler: [guards.requireAdminAuth, guards.requireAdminPermission('preorders:write')] },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const auth = request.adminAuth!;
      const campaign = await service.setPreOrderActive(
        { staff: auth.staff, requestId: request.id },
        id,
        true
      );
      return sendSuccess(reply, { campaign });
    }
  );

  app.post(
    '/admin/pre-orders/:id/deactivate',
    { preHandler: [guards.requireAdminAuth, guards.requireAdminPermission('preorders:write')] },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const auth = request.adminAuth!;
      const campaign = await service.setPreOrderActive(
        { staff: auth.staff, requestId: request.id },
        id,
        false
      );
      return sendSuccess(reply, { campaign });
    }
  );

  app.post(
    '/admin/pre-orders/:id/reserve',
    { preHandler: [guards.requireAdminAuth, guards.requireAdminPermission('preorders:write')] },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const body = z
        .object({
          orderNumber: z.string().min(3),
          customerName: z.string().min(2),
          customerEmail: z.string().email(),
          size: SizeEnum,
          quantity: z.number().int().positive(),
        })
        .parse(request.body);
      const result = await service.reserveAllocation({
        preOrderId: id,
        ...body,
      });
      return sendSuccess(reply, result, 201);
    }
  );
}
