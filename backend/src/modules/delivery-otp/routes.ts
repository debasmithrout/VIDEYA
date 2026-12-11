import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { ValidationError } from '../../utils/errors.js';
import { sendSuccess } from '../../utils/response.js';
import type { AuthGuards } from '../../middleware/auth.js';
import type { DeliveryOtpService } from './service.js';

export async function deliveryOtpRoutes(
  app: FastifyInstance,
  deps: {
    service: DeliveryOtpService;
    guards: AuthGuards;
  }
): Promise<void> {
  const { service, guards } = deps;

  // Customer read/resend endpoints ONLY (customer cannot self-confirm delivery!)
  app.get(
    '/customer/orders/:orderId/delivery-otp/status',
    { preHandler: [guards.requireCustomerAuth] },
    async (request, reply) => {
      const { orderId } = request.params as { orderId: string };
      const status = await service.getCustomerDeliveryOtpStatus(
        request.customerAuth!.customer.id,
        orderId
      );
      return sendSuccess(reply, status);
    }
  );

  app.post(
    '/customer/orders/:orderId/delivery-otp/resend',
    { preHandler: [guards.requireCustomerAuth] },
    async (request, reply) => {
      const { orderId } = request.params as { orderId: string };
      const result = await service.resendCustomerDeliveryOtp(
        request.customerAuth!.customer.id,
        orderId,
        request.id
      );
      return sendSuccess(reply, result);
    }
  );

  // Admin dispatch OTP issuance when order is shipped/out for delivery
  app.post(
    '/admin/orders/:orderId/delivery-otp/issue',
    {
      preHandler: [
        guards.requireAdminAuth,
        guards.requireAnyAdminPermission('shipping:write', 'orders:write'),
      ],
    },
    async (request, reply) => {
      const { orderId } = request.params as { orderId: string };
      const auth = request.adminAuth!;
      const result = await service.issueOrResendDeliveryOtp({
        orderId,
        actorLabel: auth.staff.name,
        actorStaff: auth.staff,
        requestId: request.id,
      });
      return sendSuccess(reply, result, 201);
    }
  );

  // Courier/Provider authenticated OTP verification (encapsulated raw body + ShippingProviderPort signature check)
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

    webhookApp.post('/webhooks/delivery-otp/verify', async (request, reply) => {
      const body = z
        .object({
          orderId: z.string().min(1).optional(),
          awbCode: z.string().min(3).optional(),
          otpCode: z.string().trim().min(6).max(6),
          courierActor: z.string().max(120).optional(),
          location: z.string().max(200).optional(),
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

      const res = await service.verifyDeliveryOtpByCourier({
        tokenHeader,
        signatureHeader,
        rawBody: request.rawWebhookBody ?? '',
        payload: body,
        requestId: request.id,
      });

      return sendSuccess(reply, res);
    });
  });
}
