import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { sendSuccess } from '../../utils/response.js';
import type { AuthGuards } from '../../middleware/auth.js';
import type { AdminDashboardService } from './service.js';

const DashboardQuerySchema = z.object({
  preset: z
    .enum([
      'today',
      'yesterday',
      '7d',
      '30d',
      'month',
      'this_month',
      'last_month',
      'this_year',
      'custom',
    ])
    .optional(),
  start: z.string().optional(),
  end: z.string().optional(),
});

export async function adminDashboardRoutes(
  app: FastifyInstance,
  deps: {
    service: AdminDashboardService;
    guards: AuthGuards;
  }
): Promise<void> {
  const { service, guards } = deps;

  app.get(
    '/admin/dashboard/summary',
    { preHandler: [guards.requireAdminAuth, guards.requireAdminPermission('dashboard:view')] },
    async (request, reply) => {
      const query = DashboardQuerySchema.parse(request.query);
      const auth = request.adminAuth!;
      const summary = await service.getSummary(auth.permissions, query);
      return sendSuccess(reply, summary);
    }
  );
}
