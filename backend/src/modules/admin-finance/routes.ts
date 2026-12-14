import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { sendSuccess } from '../../utils/response.js';
import type { AuthGuards } from '../../middleware/auth.js';
import type { AdminFinanceService } from './service.js';

const FinanceRangeQuerySchema = z.object({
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
  tz: z.literal('Asia/Kolkata').optional(),
});

export async function adminFinanceRoutes(
  app: FastifyInstance,
  deps: {
    financeService: AdminFinanceService;
    guards: AuthGuards;
  }
): Promise<void> {
  const { financeService, guards } = deps;

  app.get(
    '/admin/finance/overview',
    { preHandler: [guards.requireAdminAuth, guards.requireAdminPermission('finance:read')] },
    async (request, reply) => {
      const query = FinanceRangeQuerySchema.parse(request.query);
      const auth = request.adminAuth!;
      const overview = await financeService.getOverview(auth.permissions, query);
      return sendSuccess(reply, overview);
    }
  );

  app.get(
    '/admin/finance/sales-trends',
    { preHandler: [guards.requireAdminAuth, guards.requireAdminPermission('finance:read')] },
    async (request, reply) => {
      const query = FinanceRangeQuerySchema.parse(request.query);
      const auth = request.adminAuth!;
      const trends = await financeService.getSalesTrends(auth.permissions, query);
      return sendSuccess(reply, trends);
    }
  );

  app.get(
    '/admin/finance/gst-summary',
    { preHandler: [guards.requireAdminAuth, guards.requireAdminPermission('finance:read')] },
    async (request, reply) => {
      const query = FinanceRangeQuerySchema.parse(request.query);
      const gstSummary = await financeService.getGstSummary(query);
      return sendSuccess(reply, gstSummary);
    }
  );

  app.get(
    '/admin/finance/expenses',
    {
      preHandler: [
        guards.requireAdminAuth,
        guards.requireAdminPermission('analytics:financial_details'),
      ],
    },
    async (request, reply) => {
      const query = FinanceRangeQuerySchema.parse(request.query);
      const expenses = await financeService.listExpenses(query);
      return sendSuccess(reply, expenses);
    }
  );

  app.post(
    '/admin/finance/expenses',
    {
      preHandler: [
        guards.requireAdminAuth,
        guards.requireAdminPermission('analytics:financial_details'),
      ],
    },
    async (request, reply) => {
      const body = z
        .object({
          expenseDateIst: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
          category: z.enum([
            'courier_shiprocket',
            'packaging_material',
            'cashfree_mdr',
            'marketing',
            'return_pickup',
            'refund_handling',
            'operating',
            'other',
          ]),
          amountInr: z.number().nonnegative(),
          source: z.string().min(2).max(120),
          recordingStatus: z.enum(['Recorded', 'Partial', 'Pending Reconciliation']).optional(),
          referenceId: z.string().max(120).nullable().optional(),
          explanation: z.string().min(3).max(500),
        })
        .parse(request.body);
      const auth = request.adminAuth!;
      const expense = await financeService.createExpense(
        { staff: auth.staff, requestId: request.id },
        body
      );
      return sendSuccess(reply, { expense }, 201);
    }
  );

  app.get(
    '/admin/finance/products',
    {
      preHandler: [
        guards.requireAdminAuth,
        guards.requireAdminPermission('finance:read', 'products:read'),
      ],
    },
    async (request, reply) => {
      const query = FinanceRangeQuerySchema.extend({
        search: z.string().optional(),
        category: z.string().optional(),
      }).parse(request.query);
      const auth = request.adminAuth!;
      const rows = await financeService.getProductFinanceRows(auth.permissions, query);
      return sendSuccess(reply, rows);
    }
  );

  app.get(
    '/admin/finance/orders',
    {
      preHandler: [
        guards.requireAdminAuth,
        guards.requireAdminPermission('finance:read', 'orders:read'),
      ],
    },
    async (request, reply) => {
      const query = FinanceRangeQuerySchema.extend({
        search: z.string().optional(),
      }).parse(request.query);
      const auth = request.adminAuth!;
      const rows = await financeService.getOrderFinanceRows(auth.permissions, query);
      return sendSuccess(reply, rows);
    }
  );

  app.get(
    '/admin/finance/profit',
    {
      preHandler: [
        guards.requireAdminAuth,
        guards.requireAdminPermission('analytics:financial_details'),
      ],
    },
    async (request, reply) => {
      const query = FinanceRangeQuerySchema.parse(request.query);
      const profitWaterfall = await financeService.getProfitWaterfall(query);
      return sendSuccess(reply, profitWaterfall);
    }
  );

  app.get(
    '/admin/finance/reports/export',
    { preHandler: [guards.requireAdminAuth, guards.requireAdminPermission('finance:export')] },
    async (request, reply) => {
      const query = FinanceRangeQuerySchema.extend({
        reportType: z.enum(['gst', 'products', 'orders', 'overview']).default('overview'),
      }).parse(request.query);
      const auth = request.adminAuth!;
      const exported = await financeService.exportReportCsv(
        { staff: auth.staff, permissions: auth.permissions, requestId: request.id },
        query
      );
      reply.header('Content-Type', 'text/csv; charset=utf-8');
      reply.header('Content-Disposition', `attachment; filename="${exported.filename}"`);
      return reply.status(200).send(exported.csv);
    }
  );
}
