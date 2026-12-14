import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { ValidationError } from '../../utils/errors.js';
import { resolveIstDateRange } from '../../utils/ist.js';
import { sendSuccess } from '../../utils/response.js';
import type { AuthGuards } from '../../middleware/auth.js';
import type { ReturnsService } from './service.js';

const ReturnReasonEnum = z.enum([
  'size_fit',
  'defective_damaged',
  'wrong_item_delivered',
  'quality_expectation',
  'changed_mind',
  'other',
]);

const ReturnStatusEnum = z.enum([
  'Requested',
  'Approved',
  'Rejected',
  'Pickup Scheduled',
  'In Transit',
  'Received',
  'Inspection Pending',
  'Inspection Passed',
  'Inspection Failed',
  'Refund Pending',
  'Refunded',
  'Closed',
  'Cancelled',
]);

const SizeEnum = z.enum(['XXS', 'XS', 'S', 'M', 'L', 'XL', 'XXL', 'XXXL']);

export async function returnsRoutes(
  app: FastifyInstance,
  deps: {
    service: ReturnsService;
    guards: AuthGuards;
  }
): Promise<void> {
  const { service, guards } = deps;

  // ---- Customer Return APIs ----
  app.get(
    '/customer/orders/:orderId/return-eligibility',
    { preHandler: [guards.requireCustomerAuth] },
    async (request, reply) => {
      const { orderId } = request.params as { orderId: string };
      const eligibility = await service.checkOrderReturnEligibility(
        request.customerAuth!.customer.id,
        orderId
      );
      return sendSuccess(reply, eligibility);
    }
  );

  app.get(
    '/customer/returns',
    { preHandler: [guards.requireCustomerAuth] },
    async (request, reply) => {
      const items = await service.listCustomerReturns(request.customerAuth!.customer.id);
      return sendSuccess(reply, { items });
    }
  );

  app.get(
    '/customer/returns/:returnId',
    { preHandler: [guards.requireCustomerAuth] },
    async (request, reply) => {
      const { returnId } = request.params as { returnId: string };
      const returnRequest = await service.getCustomerReturn(
        request.customerAuth!.customer.id,
        returnId
      );
      return sendSuccess(reply, { returnRequest });
    }
  );

  app.post(
    '/customer/returns',
    { preHandler: [guards.requireCustomerAuth] },
    async (request, reply) => {
      const body = z
        .object({
          orderId: z.string().min(1).max(120),
          requestType: z.enum(['return', 'exchange']).default('return'),
          reason: ReturnReasonEnum,
          customerNote: z.string().trim().min(3).max(1000),
          evidenceUrls: z.array(z.string().max(500)).max(6).optional(),
          items: z
            .array(
              z.object({
                orderItemId: z.string().min(1),
                quantity: z.number().int().positive(),
                requestedExchangeSize: SizeEnum.optional(),
              })
            )
            .min(1),
          idempotencyKey: z.string().trim().min(4).max(128).optional(),
        })
        .parse(request.body);

      const headerKey = request.headers['idempotency-key'];
      const idempotencyKey =
        body.idempotencyKey ?? (typeof headerKey === 'string' ? headerKey : undefined);

      const result = await service.createReturnRequest(request.customerAuth!.customer, {
        ...body,
        idempotencyKey,
        requestId: request.id,
      });

      return sendSuccess(reply, result, result.replayed ? 200 : 201);
    }
  );

  app.post(
    '/customer/returns/:returnId/cancel',
    { preHandler: [guards.requireCustomerAuth] },
    async (request, reply) => {
      const { returnId } = request.params as { returnId: string };
      const body = z.object({ note: z.string().max(500).optional() }).optional().parse(request.body);
      const returnRequest = await service.cancelCustomerReturn(
        request.customerAuth!.customer,
        returnId,
        body?.note
      );
      return sendSuccess(reply, { returnRequest });
    }
  );

  // ---- Admin Return Management APIs ----
  app.get(
    '/admin/returns',
    { preHandler: [guards.requireAdminAuth, guards.requireAdminPermission('returns:read')] },
    async (request, reply) => {
      const query = z
        .object({
          status: ReturnStatusEnum.optional(),
          search: z.string().optional(),
          start: z.string().optional(),
          end: z.string().optional(),
          page: z.coerce.number().int().min(1).default(1),
          limit: z.coerce.number().int().min(1).max(100).default(25),
        })
        .parse(request.query);

      if ((query.start && !query.end) || (!query.start && query.end)) {
        throw new ValidationError('Both "start" and "end" query parameters are required when filtering by date range.');
      }
      const dateRange =
        query.start && query.end
          ? resolveIstDateRange({ preset: 'custom', start: query.start, end: query.end })
          : undefined;

      const res = await service.listAdminReturns({
        status: query.status,
        search: query.search,
        dateRange,
        page: query.page,
        limit: query.limit,
      });

      return sendSuccess(reply, { items: res.items }, 200, {
        page: query.page,
        limit: query.limit,
        total: res.total,
        total_pages: Math.ceil(res.total / query.limit),
      });
    }
  );

  app.get(
    '/admin/returns/:returnId',
    { preHandler: [guards.requireAdminAuth, guards.requireAdminPermission('returns:read')] },
    async (request, reply) => {
      const { returnId } = request.params as { returnId: string };
      const returnRequest = await service.getAdminReturnDetail(returnId);
      return sendSuccess(reply, { returnRequest });
    }
  );

  app.post(
    '/admin/returns/:returnId/approve',
    { preHandler: [guards.requireAdminAuth, guards.requireAdminPermission('returns:write')] },
    async (request, reply) => {
      const { returnId } = request.params as { returnId: string };
      const body = z
        .object({
          approvedItems: z
            .array(
              z.object({
                returnItemId: z.string().min(1),
                approvedQty: z.number().int().positive(),
              })
            )
            .optional(),
          note: z.string().max(500).optional(),
        })
        .optional()
        .parse(request.body);
      const auth = request.adminAuth!;
      const returnRequest = await service.approveReturn(
        { staff: auth.staff, requestId: request.id },
        returnId,
        body
      );
      return sendSuccess(reply, { returnRequest });
    }
  );

  app.post(
    '/admin/returns/:returnId/reject',
    { preHandler: [guards.requireAdminAuth, guards.requireAdminPermission('returns:write')] },
    async (request, reply) => {
      const { returnId } = request.params as { returnId: string };
      const body = z.object({ reason: z.string().trim().min(3).max(500) }).parse(request.body);
      const auth = request.adminAuth!;
      const returnRequest = await service.rejectReturn(
        { staff: auth.staff, requestId: request.id },
        returnId,
        body.reason
      );
      return sendSuccess(reply, { returnRequest });
    }
  );

  app.post(
    '/admin/returns/:returnId/pickup',
    {
      preHandler: [
        guards.requireAdminAuth,
        guards.requireAdminPermission('returns:write', 'shipping:write'),
      ],
    },
    async (request, reply) => {
      const { returnId } = request.params as { returnId: string };
      const body = z
        .object({
          preferredCourier: z.string().max(80).optional(),
          idempotencyKey: z.string().max(128).optional(),
        })
        .optional()
        .parse(request.body);
      const auth = request.adminAuth!;
      const res = await service.initiateReturnPickup(
        { staff: auth.staff, requestId: request.id },
        returnId,
        body
      );
      return sendSuccess(reply, res, res.created ? 201 : 200);
    }
  );

  app.post(
    '/admin/returns/:returnId/receive',
    { preHandler: [guards.requireAdminAuth, guards.requireAdminPermission('returns:write')] },
    async (request, reply) => {
      const { returnId } = request.params as { returnId: string };
      const body = z
        .object({
          receivedItems: z.array(
            z.object({
              returnItemId: z.string().min(1),
              receivedQty: z.number().int().min(0),
            })
          ),
          note: z.string().max(500).optional(),
        })
        .parse(request.body);
      const auth = request.adminAuth!;
      const returnRequest = await service.confirmReturnReceived(
        { staff: auth.staff, requestId: request.id },
        returnId,
        body
      );
      return sendSuccess(reply, { returnRequest });
    }
  );

  app.post(
    '/admin/returns/:returnId/inspect',
    { preHandler: [guards.requireAdminAuth, guards.requireAdminPermission('returns:write')] },
    async (request, reply) => {
      const { returnId } = request.params as { returnId: string };
      const body = z
        .object({
          inspectionNote: z.string().trim().min(3).max(500),
          itemOutcomes: z
            .array(
              z.object({
                returnItemId: z.string().min(1),
                restockablePassedQty: z.number().int().min(0),
                defectClaimPassedQty: z.number().int().min(0),
                rejectedDamagedQty: z.number().int().min(0),
                conditionGrade: z.enum([
                  'seal_intact',
                  'like_new',
                  'factory_defective',
                  'customer_damaged',
                  'missing_tags',
                ]),
              })
            )
            .min(1),
        })
        .parse(request.body);
      const auth = request.adminAuth!;
      const returnRequest = await service.inspectReturnedItems(
        { staff: auth.staff, requestId: request.id },
        returnId,
        body
      );
      return sendSuccess(reply, { returnRequest });
    }
  );

  app.post(
    '/admin/returns/:returnId/restock',
    { preHandler: [guards.requireAdminAuth, guards.requireAdminPermission('inventory:write')] },
    async (request, reply) => {
      const { returnId } = request.params as { returnId: string };
      const auth = request.adminAuth!;
      const result = await service.restockPassedReturnItems(
        { staff: auth.staff, requestId: request.id },
        returnId
      );
      return sendSuccess(reply, result);
    }
  );

  app.post(
    '/admin/returns/:returnId/refund',
    { preHandler: [guards.requireAdminAuth, guards.requireAdminRole('OWNER')] },
    async (request, reply) => {
      const { returnId } = request.params as { returnId: string };
      const auth = request.adminAuth!;
      const returnRequest = await service.processReturnRefund(
        { staff: auth.staff, requestId: request.id },
        returnId
      );
      return sendSuccess(reply, { returnRequest });
    }
  );

  app.post(
    '/admin/returns/:returnId/refund/reconcile',
    { preHandler: [guards.requireAdminAuth, guards.requireAdminRole('OWNER')] },
    async (request, reply) => {
      const { returnId } = request.params as { returnId: string };
      const auth = request.adminAuth!;
      const returnRequest = await service.reconcilePendingReturnRefund(
        { staff: auth.staff, requestId: request.id },
        returnId
      );
      return sendSuccess(reply, { returnRequest });
    }
  );

  // Encapsulated Shiprocket Reverse Pickup Webhook
  await app.register(async (webhookApp) => {
    webhookApp.addContentTypeParser(
      'application/json',
      { parseAs: 'buffer' },
      (request: FastifyRequest, body: Buffer, done) => {
        const rawText = body.toString('utf8');
        request.rawWebhookBody = rawText;
        try {
          const parsed = rawText.length > 0 ? (JSON.parse(rawText) as unknown) : {};
          done(null, parsed);
        } catch {
          done(new ValidationError('Malformed JSON webhook body.'));
        }
      }
    );

    webhookApp.post('/webhooks/shiprocket/returns', async (request, reply) => {
      const body = z
        .object({
          awbCode: z.string().min(3),
          event: z.enum(['in_transit', 'delivered_to_warehouse', 'failed']),
          note: z.string().max(300).optional(),
        })
        .parse(request.body);

      const tokenHeader =
        typeof request.headers['x-api-key'] === 'string'
          ? request.headers['x-api-key']
          : undefined;
      const signatureHeader =
        typeof request.headers['x-shiprocket-signature'] === 'string'
          ? request.headers['x-shiprocket-signature']
          : undefined;

      const res = await service.processReturnPickupWebhook({
        tokenHeader,
        signatureHeader,
        rawBody: request.rawWebhookBody ?? '',
        payload: body,
      });

      return sendSuccess(reply, {
        processed: res.processed,
        returnStatus: res.returnRequest.status,
      });
    });
  });
}
