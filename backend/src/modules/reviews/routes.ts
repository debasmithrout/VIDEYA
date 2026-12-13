import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { sendSuccess } from '../../utils/response.js';
import type { AuthGuards } from '../../middleware/auth.js';
import type { ReviewsService } from './service.js';

const FittingEnum = z.enum(['Runs Small', 'True to Fit', 'Runs Large']);

export async function reviewsRoutes(
  app: FastifyInstance,
  deps: {
    service: ReviewsService;
    guards: AuthGuards;
  }
): Promise<void> {
  const { service, guards } = deps;

  // ---- Public Approved Product Reviews ----
  app.get('/products/:productId/reviews', async (request, reply) => {
    const { productId } = request.params as { productId: string };
    const query = z
      .object({
        rating: z.coerce.number().int().min(1).max(5).optional(),
        withPhotos: z
          .union([z.boolean(), z.enum(['true', 'false'])])
          .optional()
          .transform((v) => v === true || v === 'true'),
        verifiedOnly: z
          .union([z.boolean(), z.enum(['true', 'false'])])
          .optional()
          .transform((v) => v === true || v === 'true'),
        sort: z
          .enum(['most_recent', 'highest_rated', 'lowest_rated', 'most_helpful'])
          .default('most_recent'),
        page: z.coerce.number().int().min(1).default(1),
        limit: z.coerce.number().int().min(1).max(20).default(4),
      })
      .parse(request.query);

    const res = await service.getPublicProductReviews(productId, query);
    return sendSuccess(reply, res);
  });

  app.get('/products/:productId/reviews/summary', async (request, reply) => {
    const { productId } = request.params as { productId: string };
    const summary = await service.getPublicRatingSummary(productId);
    return sendSuccess(reply, summary);
  });

  // ---- Authenticated Customer Review Flows ----
  app.get(
    '/customer/reviews/eligible-items',
    { preHandler: [guards.requireCustomerAuth] },
    async (request, reply) => {
      const items = await service.getEligibleOrderItems(request.customerAuth!.customer.id);
      return sendSuccess(reply, { items });
    }
  );

  app.get(
    '/customer/reviews',
    { preHandler: [guards.requireCustomerAuth] },
    async (request, reply) => {
      const reviews = await service.getCustomerReviews(request.customerAuth!.customer.id);
      return sendSuccess(reply, { reviews });
    }
  );

  app.get(
    '/customer/reviews/order-item/:orderItemId',
    { preHandler: [guards.requireCustomerAuth] },
    async (request, reply) => {
      const { orderItemId } = request.params as { orderItemId: string };
      const review = await service.getCustomerReviewByOrderItem(
        request.customerAuth!.customer.id,
        orderItemId
      );
      return sendSuccess(reply, { review });
    }
  );

  app.post(
    '/customer/reviews',
    { preHandler: [guards.requireCustomerAuth] },
    async (request, reply) => {
      const body = z
        .object({
          productId: z.string().min(1).max(120),
          orderId: z.string().max(120).optional(),
          orderItemId: z.string().max(120).optional(),
          rating: z.number().int().min(1).max(5),
          fabricRating: z.number().int().min(1).max(5).optional(),
          qualityRating: z.number().int().min(1).max(5).optional(),
          fitting: FittingEnum.optional(),
          title: z.string().max(100).optional(),
          comment: z.string().min(1).max(1000),
          imageCount: z.number().int().min(0).max(4).optional(),
        })
        .parse(request.body);

      const review = await service.submitCustomerReview(
        request.customerAuth!.customer,
        body,
        request.id
      );

      return sendSuccess(
        reply,
        {
          review,
          message:
            'Your review was submitted and is queued for moderation before publication.',
        },
        201
      );
    }
  );

  app.patch(
    '/customer/reviews/:reviewId',
    { preHandler: [guards.requireCustomerAuth] },
    async (request, reply) => {
      const { reviewId } = request.params as { reviewId: string };
      const body = z
        .object({
          rating: z.number().int().min(1).max(5).optional(),
          fabricRating: z.number().int().min(1).max(5).optional(),
          qualityRating: z.number().int().min(1).max(5).optional(),
          fitting: FittingEnum.optional(),
          title: z.string().max(100).optional(),
          comment: z.string().min(1).max(1000).optional(),
        })
        .parse(request.body);

      const review = await service.updateCustomerReview(
        request.customerAuth!.customer,
        reviewId,
        body,
        request.id
      );
      return sendSuccess(reply, { review });
    }
  );

  app.delete(
    '/customer/reviews/:reviewId',
    { preHandler: [guards.requireCustomerAuth] },
    async (request, reply) => {
      const { reviewId } = request.params as { reviewId: string };
      await service.withdrawCustomerReview(
        request.customerAuth!.customer,
        reviewId,
        request.id
      );
      return sendSuccess(reply, { withdrawn: true });
    }
  );

  app.post(
    '/customer/reviews/:reviewId/images/upload-intent',
    { preHandler: [guards.requireCustomerAuth] },
    async (request, reply) => {
      const { reviewId } = request.params as { reviewId: string };
      const body = z
        .object({
          files: z
            .array(
              z.object({
                filename: z.string().min(1).max(200),
                mimeType: z.string().min(3).max(100),
                sizeBytes: z.number().int().positive(),
              })
            )
            .min(1)
            .max(4),
        })
        .parse(request.body);

      const uploads = await service.createReviewImageUploadIntent(
        request.customerAuth!.customer.id,
        reviewId,
        body.files
      );
      return sendSuccess(reply, { uploads });
    }
  );

  app.post(
    '/customer/reviews/media/sign',
    { preHandler: [guards.requireCustomerAuth] },
    async (request, reply) => {
      const body = z
        .object({
          reviewId: z.string().min(1),
          filename: z.string().min(1).max(200).optional(),
          mimeType: z.string().min(3).max(100),
          sizeBytes: z.number().int().positive(),
        })
        .parse(request.body);

      const signature = await service.signReviewMedia(request.customerAuth!.customer.id, body);
      return sendSuccess(reply, { upload: signature });
    }
  );

  app.post(
    '/customer/reviews/media/confirm',
    { preHandler: [guards.requireCustomerAuth] },
    async (request, reply) => {
      const body = z
        .object({
          reviewId: z.string().min(1),
          publicId: z.string().min(1).max(300),
          secureUrl: z.string().min(1).max(1000),
          mimeType: z.string().min(3).max(100),
          sizeBytes: z.number().int().positive(),
          alt: z.string().max(240).optional(),
        })
        .parse(request.body);

      const confirmed = await service.confirmReviewMedia(request.customerAuth!.customer.id, body);
      return sendSuccess(reply, confirmed, 201);
    }
  );

  // ---- Admin Review Moderation & Insights ----
  app.get(
    '/admin/reviews/summary',
    { preHandler: [guards.requireAdminAuth, guards.requireAdminPermission('reviews:read')] },
    async (request, reply) => {
      const query = z
        .object({
          dateRange: z.enum(['all', 'today', 'last_7_days', 'last_30_days']).optional(),
          productId: z.string().optional(),
          customerId: z.string().optional(),
          category: z.string().optional(),
        })
        .parse(request.query);
      const summary = await service.getAdminSummary(query);
      return sendSuccess(reply, summary);
    }
  );

  app.get(
    '/admin/reviews',
    { preHandler: [guards.requireAdminAuth, guards.requireAdminPermission('reviews:read')] },
    async (request, reply) => {
      const query = z
        .object({
          search: z.string().optional(),
          dateRange: z.enum(['all', 'today', 'last_7_days', 'last_30_days']).optional(),
          productId: z.string().optional(),
          customerId: z.string().optional(),
          category: z.string().optional(),
          rating: z.string().optional(),
          status: z.string().optional(),
          reportedOnly: z
            .union([z.boolean(), z.enum(['true', 'false'])])
            .optional()
            .transform((v) => v === true || v === 'true'),
          withPhotosOnly: z
            .union([z.boolean(), z.enum(['true', 'false'])])
            .optional()
            .transform((v) => v === true || v === 'true'),
          verifiedOnly: z
            .union([z.boolean(), z.enum(['true', 'false'])])
            .optional()
            .transform((v) => v === true || v === 'true'),
          sort: z.enum(['newest', 'oldest']).optional(),
          page: z.coerce.number().int().min(1).default(1),
          limit: z.coerce.number().int().min(1).max(100).default(20),
        })
        .parse(request.query);

      const auth = request.adminAuth!;
      const res = await service.getAdminReviewsQueue(auth.permissions, query);
      return sendSuccess(reply, res);
    }
  );

  app.get(
    '/admin/reviews/:reviewId',
    { preHandler: [guards.requireAdminAuth, guards.requireAdminPermission('reviews:read')] },
    async (request, reply) => {
      const { reviewId } = request.params as { reviewId: string };
      const auth = request.adminAuth!;
      const review = await service.getAdminReviewDetail(auth.permissions, reviewId);
      return sendSuccess(reply, { review });
    }
  );

  app.get(
    '/admin/reviews/:reviewId/history',
    { preHandler: [guards.requireAdminAuth, guards.requireAdminPermission('reviews:moderate')] },
    async (request, reply) => {
      const { reviewId } = request.params as { reviewId: string };
      const history = await service.getAdminReviewHistory(reviewId);
      return sendSuccess(reply, { history });
    }
  );

  app.post(
    '/admin/reviews/:reviewId/approve',
    { preHandler: [guards.requireAdminAuth, guards.requireAdminPermission('reviews:moderate')] },
    async (request, reply) => {
      const { reviewId } = request.params as { reviewId: string };
      const auth = request.adminAuth!;
      const res = await service.approveReview(
        { staff: auth.staff, permissions: auth.permissions, requestId: request.id },
        reviewId
      );
      return sendSuccess(reply, res);
    }
  );

  app.post(
    '/admin/reviews/:reviewId/reject',
    { preHandler: [guards.requireAdminAuth, guards.requireAdminPermission('reviews:moderate')] },
    async (request, reply) => {
      const { reviewId } = request.params as { reviewId: string };
      const body = z
        .object({
          reason: z.string().trim().min(1).max(200),
          internalNote: z.string().max(500).optional(),
        })
        .parse(request.body);
      const auth = request.adminAuth!;
      const res = await service.rejectReview(
        { staff: auth.staff, permissions: auth.permissions, requestId: request.id },
        reviewId,
        body
      );
      return sendSuccess(reply, res);
    }
  );

  app.post(
    '/admin/reviews/:reviewId/hide',
    { preHandler: [guards.requireAdminAuth, guards.requireAdminPermission('reviews:moderate')] },
    async (request, reply) => {
      const { reviewId } = request.params as { reviewId: string };
      const body = z.object({ reason: z.string().trim().min(5).max(500) }).parse(request.body);
      const auth = request.adminAuth!;
      const res = await service.hideReview(
        { staff: auth.staff, permissions: auth.permissions, requestId: request.id },
        reviewId,
        body.reason
      );
      return sendSuccess(reply, res);
    }
  );

  app.post(
    '/admin/reviews/:reviewId/restore',
    { preHandler: [guards.requireAdminAuth, guards.requireAdminPermission('reviews:moderate')] },
    async (request, reply) => {
      const { reviewId } = request.params as { reviewId: string };
      const auth = request.adminAuth!;
      const res = await service.restoreReview(
        { staff: auth.staff, permissions: auth.permissions, requestId: request.id },
        reviewId
      );
      return sendSuccess(reply, res);
    }
  );

  app.get(
    '/admin/review-reports',
    { preHandler: [guards.requireAdminAuth, guards.requireAdminPermission('reviews:read')] },
    async (_request, reply) => {
      const reports = await service.listReports();
      return sendSuccess(reply, { reports });
    }
  );

  app.post(
    '/admin/review-reports/:reportId/dismiss',
    { preHandler: [guards.requireAdminAuth, guards.requireAdminPermission('reviews:moderate')] },
    async (request, reply) => {
      const { reportId } = request.params as { reportId: string };
      const body = z.object({ reason: z.string().trim().min(1).max(500) }).parse(request.body);
      const auth = request.adminAuth!;
      const res = await service.dismissReport(
        { staff: auth.staff, permissions: auth.permissions, requestId: request.id },
        reportId,
        body.reason
      );
      return sendSuccess(reply, res);
    }
  );

  app.post(
    '/admin/reviews/:reviewId/response',
    { preHandler: [guards.requireAdminAuth, guards.requireAdminPermission('reviews:respond')] },
    async (request, reply) => {
      const { reviewId } = request.params as { reviewId: string };
      const body = z.object({ message: z.string().trim().min(10).max(500) }).parse(request.body);
      const auth = request.adminAuth!;
      const res = await service.upsertOfficialResponse(
        { staff: auth.staff, permissions: auth.permissions, requestId: request.id },
        reviewId,
        body.message,
        false
      );
      return sendSuccess(reply, res, 201);
    }
  );

  app.patch(
    '/admin/reviews/:reviewId/response',
    { preHandler: [guards.requireAdminAuth, guards.requireAdminPermission('reviews:respond')] },
    async (request, reply) => {
      const { reviewId } = request.params as { reviewId: string };
      const body = z
        .object({
          responseId: z.string().optional(),
          message: z.string().trim().min(10).max(500),
        })
        .parse(request.body);
      const auth = request.adminAuth!;
      const res = await service.upsertOfficialResponse(
        { staff: auth.staff, permissions: auth.permissions, requestId: request.id },
        reviewId,
        body.message,
        true
      );
      return sendSuccess(reply, res);
    }
  );

  app.delete(
    '/admin/reviews/:reviewId/response',
    { preHandler: [guards.requireAdminAuth, guards.requireAdminPermission('reviews:respond')] },
    async (request, reply) => {
      const { reviewId } = request.params as { reviewId: string };
      const query = z.object({ responseId: z.string().min(1) }).parse(request.query);
      const auth = request.adminAuth!;
      const res = await service.deleteOfficialResponse(
        { staff: auth.staff, permissions: auth.permissions, requestId: request.id },
        reviewId,
        query.responseId
      );
      return sendSuccess(reply, res);
    }
  );

  app.get(
    '/admin/review-insights',
    { preHandler: [guards.requireAdminAuth, guards.requireAdminPermission('reviews:analytics')] },
    async (request, reply) => {
      const query = z
        .object({
          category: z.string().optional(),
          productId: z.string().optional(),
          dateRange: z.enum(['all', 'today', 'last_7_days', 'last_30_days']).optional(),
        })
        .parse(request.query);
      const insights = await service.getAdminReviewInsights(query);
      return sendSuccess(reply, { insights });
    }
  );
}
