import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { sendSuccess } from '../../utils/response.js';
import type { AuthGuards } from '../../middleware/auth.js';
import type { AdminCollectionsService } from './service.js';

export async function adminCollectionsRoutes(
  app: FastifyInstance,
  deps: {
    service: AdminCollectionsService;
    guards: AuthGuards;
  }
): Promise<void> {
  const { service, guards } = deps;

  app.get(
    '/admin/collections',
    { preHandler: [guards.requireAdminAuth, guards.requireAdminPermission('collections:read')] },
    async (_request, reply) => {
      const items = await service.listCollections(true);
      return sendSuccess(reply, { items });
    }
  );

  app.get(
    '/admin/collections/:id',
    { preHandler: [guards.requireAdminAuth, guards.requireAdminPermission('collections:read')] },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const collection = await service.getCollectionById(id);
      return sendSuccess(reply, { collection });
    }
  );

  app.post(
    '/admin/collections',
    { preHandler: [guards.requireAdminAuth, guards.requireAdminPermission('collections:write')] },
    async (request, reply) => {
      const body = z
        .object({
          slug: z.string().min(2).max(100),
          title: z.string().min(2).max(160),
          description: z.string().max(2000).optional(),
          coverImageUrl: z.string().max(500).optional(),
          productIds: z.array(z.string().min(1)).optional(),
          sortOrder: z.number().int().nonnegative().optional(),
          published: z.boolean().optional(),
          launchDateIst: z.string().min(8),
          closingDateIst: z.string().nullable().optional(),
        })
        .parse(request.body);
      const auth = request.adminAuth!;
      const collection = await service.createCollection(
        { staff: auth.staff, requestId: request.id },
        body
      );
      return sendSuccess(reply, { collection }, 201);
    }
  );

  app.patch(
    '/admin/collections/:id',
    { preHandler: [guards.requireAdminAuth, guards.requireAdminPermission('collections:write')] },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const body = z
        .object({
          title: z.string().min(2).max(160).optional(),
          description: z.string().max(2000).optional(),
          coverImageUrl: z.string().max(500).optional(),
          productIds: z.array(z.string().min(1)).optional(),
          sortOrder: z.number().int().nonnegative().optional(),
          launchDateIst: z.string().min(8).optional(),
          closingDateIst: z.string().nullable().optional(),
        })
        .parse(request.body);
      const auth = request.adminAuth!;
      const collection = await service.updateCollection(
        { staff: auth.staff, requestId: request.id },
        id,
        body
      );
      return sendSuccess(reply, { collection });
    }
  );

  app.put(
    '/admin/collections/:id/products',
    { preHandler: [guards.requireAdminAuth, guards.requireAdminPermission('collections:write')] },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const body = z.object({ productIds: z.array(z.string().min(1)) }).parse(request.body);
      const auth = request.adminAuth!;
      const collection = await service.updateCollection(
        { staff: auth.staff, requestId: request.id },
        id,
        { productIds: body.productIds }
      );
      return sendSuccess(reply, { collection });
    }
  );

  app.post(
    '/admin/collections/:id/activate',
    { preHandler: [guards.requireAdminAuth, guards.requireAdminPermission('collections:write')] },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const auth = request.adminAuth!;
      const collection = await service.setCollectionPublishState(
        { staff: auth.staff, requestId: request.id },
        id,
        { published: true, archived: false }
      );
      return sendSuccess(reply, { collection });
    }
  );

  app.post(
    '/admin/collections/:id/archive',
    { preHandler: [guards.requireAdminAuth, guards.requireAdminPermission('collections:write')] },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const auth = request.adminAuth!;
      const collection = await service.setCollectionPublishState(
        { staff: auth.staff, requestId: request.id },
        id,
        { published: false, archived: true }
      );
      return sendSuccess(reply, { collection });
    }
  );

  app.get(
    '/admin/drops',
    { preHandler: [guards.requireAdminAuth, guards.requireAdminPermission('collections:read')] },
    async (_request, reply) => {
      const items = await service.listDrops(true);
      return sendSuccess(reply, { items });
    }
  );

  app.get(
    '/admin/drops/:id',
    { preHandler: [guards.requireAdminAuth, guards.requireAdminPermission('collections:read')] },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const drop = await service.getDropById(id);
      return sendSuccess(reply, { drop });
    }
  );

  app.post(
    '/admin/drops',
    { preHandler: [guards.requireAdminAuth, guards.requireAdminPermission('collections:write')] },
    async (request, reply) => {
      const body = z
        .object({
          code: z.string().min(2).max(60),
          title: z.string().min(2).max(160),
          launchDateIst: z.string().min(8),
          endDateIst: z.string().min(8),
          campaignBannerUrl: z.string().max(500).optional(),
          productIds: z.array(z.string().min(1)).optional(),
          preOrderEnabled: z.boolean().optional(),
        })
        .parse(request.body);
      const auth = request.adminAuth!;
      const drop = await service.createDrop({ staff: auth.staff, requestId: request.id }, body);
      return sendSuccess(reply, { drop }, 201);
    }
  );

  app.patch(
    '/admin/drops/:id',
    { preHandler: [guards.requireAdminAuth, guards.requireAdminPermission('collections:write')] },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const body = z
        .object({
          title: z.string().min(2).max(160).optional(),
          launchDateIst: z.string().min(8).optional(),
          endDateIst: z.string().min(8).optional(),
          campaignBannerUrl: z.string().max(500).optional(),
          productIds: z.array(z.string().min(1)).optional(),
          preOrderEnabled: z.boolean().optional(),
        })
        .parse(request.body);
      const auth = request.adminAuth!;
      const drop = await service.updateDrop({ staff: auth.staff, requestId: request.id }, id, body);
      return sendSuccess(reply, { drop });
    }
  );

  app.post(
    '/admin/drops/:id/evaluate-schedule',
    { preHandler: [guards.requireAdminAuth, guards.requireAdminPermission('collections:write')] },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const body = z.object({ atTimeIso: z.string().optional() }).optional().parse(request.body);
      const auth = request.adminAuth!;
      const nowMs = body?.atTimeIso ? Date.parse(body.atTimeIso) : Date.now();
      const drop = await service.evaluateDropSchedule(
        { staff: auth.staff, requestId: request.id },
        id,
        nowMs
      );
      return sendSuccess(reply, { drop });
    }
  );

  app.get('/catalog/collections', async (_request, reply) => {
    const items = await service.listCollections(false);
    return sendSuccess(reply, { items });
  });

  app.get('/catalog/drops', async (_request, reply) => {
    const items = await service.listDrops(false);
    return sendSuccess(reply, { items });
  });

  app.get('/drops/upcoming', async (_request, reply) => {
    const items = await service.listUpcomingDrops();
    return sendSuccess(reply, { items });
  });
}
