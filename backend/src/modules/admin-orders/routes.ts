import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { ValidationError } from '../../utils/errors.js';
import { sendSuccess } from '../../utils/response.js';
import { resolveIstDateRange } from '../../utils/ist.js';
import type { AuthGuards } from '../../middleware/auth.js';
import type { OrderService } from '../orders/service.js';
import type { AdminOrdersService } from './service.js';

const InternalOrderStatusEnum = z.enum([
  'payment_pending',
  'confirmed',
  'processing',
  'packed',
  'shipped',
  'out_for_delivery',
  'delivered',
  'cancelled',
  'failed',
  'returned',
  'refunded',
]);

export async function adminOrdersRoutes(
  app: FastifyInstance,
  deps: {
    service: AdminOrdersService;
    orderService?: OrderService;
    guards: AuthGuards;
  }
): Promise<void> {
  const { service, orderService, guards } = deps;

  app.get(
    '/admin/orders',
    { preHandler: [guards.requireAdminAuth, guards.requireAdminPermission('orders:read')] },
    async (request, reply) => {
      const query = z
        .object({
          status: InternalOrderStatusEnum.optional(),
          paymentStatus: z
            .enum(['pending', 'paid', 'failed', 'refunded', 'refund_required'])
            .optional(),
          search: z.string().optional(),
          start: z.string().optional(),
          end: z.string().optional(),
          page: z.coerce.number().int().min(1).default(1),
          limit: z.coerce.number().int().min(1).max(100).default(25),
        })
        .parse(request.query);

      const dateRange =
        query.start && query.end
          ? resolveIstDateRange({ preset: 'custom', start: query.start, end: query.end })
          : undefined;

      const result = await service.listOrders({
        status: query.status,
        paymentStatus: query.paymentStatus,
        search: query.search,
        dateRange,
        page: query.page,
        limit: query.limit,
      });

      return sendSuccess(reply, { items: result.items }, 200, {
        page: query.page,
        limit: query.limit,
        total: result.total,
        total_pages: Math.ceil(result.total / query.limit),
      });
    }
  );

  app.get(
    '/admin/orders/:id',
    { preHandler: [guards.requireAdminAuth, guards.requireAdminPermission('orders:read')] },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const order = await service.getOrderDetail(id);
      return sendSuccess(reply, { order });
    }
  );

  app.patch(
    '/admin/orders/:id/status',
    { preHandler: [guards.requireAdminAuth, guards.requireAdminPermission('orders:write')] },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const body = z
        .object({
          nextStatus: InternalOrderStatusEnum,
          note: z.string().max(500).optional(),
        })
        .parse(request.body);
      const auth = request.adminAuth!;
      const order = await service.transitionOrderStatus(
        { staff: auth.staff, requestId: request.id },
        id,
        body
      );
      return sendSuccess(reply, { order });
    }
  );

  app.post(
    '/admin/orders/:id/notes',
    { preHandler: [guards.requireAdminAuth, guards.requireAdminPermission('orders:write')] },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const body = z.object({ note: z.string().trim().min(2).max(500) }).parse(request.body);
      const auth = request.adminAuth!;
      const order = await service.addInternalNote(
        { staff: auth.staff, requestId: request.id },
        id,
        body.note
      );
      return sendSuccess(reply, { order });
    }
  );

  app.post(
    '/admin/orders/:id/cancel',
    { preHandler: [guards.requireAdminAuth, guards.requireAdminPermission('orders:write')] },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const body = z.object({ reason: z.string().trim().min(3).max(500) }).parse(request.body);
      const auth = request.adminAuth!;
      const result = await service.cancelOrder(
        { staff: auth.staff, requestId: request.id },
        id,
        body
      );
      return sendSuccess(reply, result);
    }
  );

  app.post(
    '/admin/orders/:id/refund',
    { preHandler: [guards.requireAdminAuth, guards.requireAdminRole('OWNER')] },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const body = z
        .object({
          reason: z.string().trim().min(3).max(500),
          amountPaise: z.number().int().positive().optional(),
          cfPaymentId: z.string().trim().min(1).max(128).optional(),
          outboxDedupKey: z.string().trim().min(1).max(160).optional(),
        })
        .parse(request.body);
      const auth = request.adminAuth!;
      const result = await service.refundOrder(
        { staff: auth.staff, requestId: request.id },
        id,
        body
      );
      return sendSuccess(reply, result);
    }
  );

  app.get(
    '/admin/shipments',
    { preHandler: [guards.requireAdminAuth, guards.requireAdminPermission('shipping:read')] },
    async (request, reply) => {
      const query = z
        .object({
          orderId: z.string().optional(),
          deliveryStatus: z
            .enum(['not_shipped', 'in_transit', 'out_for_delivery', 'delivered', 'rto'])
            .optional(),
          page: z.coerce.number().int().min(1).default(1),
          limit: z.coerce.number().int().min(1).max(100).default(25),
        })
        .parse(request.query);

      const result = await service.listShipments(query);
      return sendSuccess(reply, { items: result.items }, 200, {
        page: query.page,
        limit: query.limit,
        total: result.total,
        total_pages: Math.ceil(result.total / query.limit),
      });
    }
  );

  app.get(
    '/admin/orders/:id/shipment',
    { preHandler: [guards.requireAdminAuth, guards.requireAdminPermission('shipping:read')] },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const shipment = await service.getShipmentForOrder(id);
      return sendSuccess(reply, { shipment });
    }
  );

  app.post(
    '/admin/shipping/manifest',
    { preHandler: [guards.requireAdminAuth, guards.requireAdminPermission('shipping:write')] },
    async (request, reply) => {
      const body = z
        .object({
          orderId: z.string().min(1),
          preferredCourier: z.string().max(80).optional(),
          dispatchNow: z.boolean().optional(),
          idempotencyKey: z.string().max(128).optional(),
        })
        .parse(request.body);
      const auth = request.adminAuth!;
      const result = await service.createOrGetShipment(
        { staff: auth.staff, requestId: request.id },
        body
      );
      return sendSuccess(reply, result, result.created ? 201 : 200);
    }
  );

  app.post(
    '/admin/orders/:id/fulfill',
    { preHandler: [guards.requireAdminAuth, guards.requireAdminPermission('shipping:write')] },
    async (request, reply) => {
      const { id } = request.params as { id: string };
      const body = z
        .object({
          preferredCourier: z.string().max(80).optional(),
          dispatchNow: z.boolean().optional(),
          idempotencyKey: z.string().max(128).optional(),
        })
        .optional()
        .parse(request.body);
      const auth = request.adminAuth!;
      const result = await service.createOrGetShipment(
        { staff: auth.staff, requestId: request.id },
        {
          orderId: id,
          preferredCourier: body?.preferredCourier,
          dispatchNow: body?.dispatchNow,
          idempotencyKey: body?.idempotencyKey,
        }
      );
      return sendSuccess(reply, result, result.created ? 201 : 200);
    }
  );

  if (orderService) {
    app.post(
      '/admin/orders/maintenance/expire-pending',
      { preHandler: [guards.requireAdminAuth, guards.requireAdminPermission('orders:write')] },
      async (_request, reply) => {
        const result = await orderService.expireStalePendingOrders();
        return sendSuccess(reply, result);
      }
    );
  }

  // Encapsulated Shiprocket webhook plugin preserving untouched wire raw body bytes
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

    webhookApp.post('/webhooks/shiprocket', async (request, reply) => {
      const body = z
        .object({
          awbCode: z.string().min(3),
          event: z.enum(['in_transit', 'out_for_delivery', 'delivered', 'rto']),
          location: z.string().max(200).optional(),
          occurredAt: z.string().optional(),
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

      const result = await service.processShiprocketWebhook({
        tokenHeader,
        signatureHeader,
        rawBody: request.rawWebhookBody ?? '',
        payload: body,
      });

      return sendSuccess(reply, {
        processed: result.processed,
        ...(result.reason ? { reason: result.reason } : {}),
        awbCode: result.shipment.awbCode,
        deliveryStatus: result.shipment.deliveryStatus,
        orderStatus: result.order.orderStatus,
      });
    });
  });
}
