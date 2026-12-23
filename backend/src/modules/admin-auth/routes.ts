import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import type { AppEnv } from '../../config/env.js';
import type { AuthGuards } from '../../middleware/auth.js';
import { buildSuccessEnvelope, createSuccessEnvelopeSchema, ErrorEnvelopeSchema } from '../../utils/response.js';
import {
  ADMIN_SESSION_COOKIE,
  clearAdminSessionCookie,
  setAdminSessionCookie,
} from '../auth/cookies.js';
import type { AuthModuleDependencies } from '../auth/ports.js';
import { redactAuditSnapshot } from '../../utils/adminAudit.js';
import {
  AdminLoginBodySchema,
  AdminPasswordResetBodySchema,
  AdminRecoveryRequestBodySchema,
  AdminStaffAcceptInviteBodySchema,
  AdminStaffInviteBodySchema,
  AdminStaffRoleUpdateBodySchema,
  AdminStaffStatusParamsSchema,
  AdminStaffStatusUpdateBodySchema,
} from '../auth/validators.js';
import { AdminAuthService, toAdminSessionPayload } from './service.js';
import type { TransactionalEmailService } from '../notifications/transactionalEmailService.js';

const AdminRoleSchema = z.enum([
  'OWNER',
  'MANAGER',
  'INVENTORY_STAFF',
  'ORDER_STAFF',
  'CONTENT_STAFF',
  'CUSTOMER_SUPPORT',
]);

const AdminSessionDataSchema = z.object({
  adminId: z.string(),
  name: z.string(),
  email: z.string(),
  role: AdminRoleSchema,
  redirectPath: z.string().optional(),
  expiresAt: z.string().optional(),
});

const AdminStaffSummarySchema = z.object({
  id: z.string(),
  name: z.string(),
  email: z.string(),
  role: AdminRoleSchema,
  active: z.boolean(),
  mfaEnabled: z.boolean(),
  lastActiveAt: z.string().nullable(),
  createdAt: z.string(),
});

const AdminInviteDataSchema = z.object({
  staffId: z.string(),
  email: z.string(),
  role: AdminRoleSchema,
  inviteSent: z.literal(true),
});

const AdminAuditLogSchema = z.object({
  id: z.string(),
  adminId: z.string(),
  adminName: z.string(),
  adminRole: AdminRoleSchema,
  action: z.string(),
  resourceType: z.string(),
  resourceLabel: z.string(),
  beforeValue: z.unknown().optional(),
  afterValue: z.unknown().optional(),
  metadataJson: z.record(z.unknown()).optional(),
  createdAt: z.string(),
});

const MessageDataSchema = z.object({
  message: z.string(),
});

const NullDataResponseSchema = z.object({
  success: z.literal(true),
  data: z.null(),
  error: z.null(),
});

export interface AdminAuthRoutesOptions {
  env: AppEnv;
  deps: AuthModuleDependencies;
  guards: AuthGuards;
  transactionalEmail?: TransactionalEmailService;
}

/**
 * Registers Admin authentication, isolated session endpoints, OWNER-only staff invites,
 * staff deactivation, and RBAC-guarded audit logs under `/api/v1/admin/*`.
 */
export async function adminAuthRoutes(
  app: FastifyInstance,
  options: AdminAuthRoutesOptions
): Promise<void> {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();
  const service = new AdminAuthService(options.env, options.deps, options.transactionalEmail);

  typedApp.post(
    '/admin/auth/login',
    {
      config: {
        rateLimit: {
          max: Math.min(options.env.rateLimitMax, 10),
          timeWindow: options.env.rateLimitWindowMs,
        },
      },
      schema: {
        tags: ['Admin Auth & RBAC'],
        summary: 'Authenticate Admin staff and issue isolated HttpOnly admin cookie',
        body: AdminLoginBodySchema,
        response: {
          200: createSuccessEnvelopeSchema(AdminSessionDataSchema),
          400: ErrorEnvelopeSchema,
          401: ErrorEnvelopeSchema,
          403: ErrorEnvelopeSchema,
          423: ErrorEnvelopeSchema,
          429: ErrorEnvelopeSchema,
          503: ErrorEnvelopeSchema,
        },
      },
    },
    async (request, reply) => {
      const result = await service.loginAdmin({
        identifier: request.body.identifier,
        password: request.body.password,
        ipAddress: request.ip,
        userAgent: request.headers['user-agent'],
      });

      setAdminSessionCookie(reply, options.env, result.rawSessionToken);
      return reply.code(200).send(buildSuccessEnvelope(result.payload));
    }
  );

  typedApp.get(
    '/admin/auth/session',
    {
      preHandler: [options.guards.requireAdminAuth],
      schema: {
        tags: ['Admin Auth & RBAC'],
        summary: 'Validate active admin HttpOnly session cookie',
        response: {
          200: createSuccessEnvelopeSchema(AdminSessionDataSchema),
          401: ErrorEnvelopeSchema,
          403: ErrorEnvelopeSchema,
          423: ErrorEnvelopeSchema,
          503: ErrorEnvelopeSchema,
        },
      },
    },
    async (request, reply) => {
      const auth = request.adminAuth!;
      return reply
        .code(200)
        .send(buildSuccessEnvelope(toAdminSessionPayload(auth.staff, auth.session.expiresAt, '/')));
    }
  );

  typedApp.post(
    '/admin/auth/logout',
    {
      schema: {
        tags: ['Admin Auth & RBAC'],
        summary: 'Revoke active admin session and clear admin cookie',
        body: z.object({}).optional(),
        response: {
          200: NullDataResponseSchema,
          403: ErrorEnvelopeSchema,
        },
      },
    },
    async (request, reply) => {
      await service.logoutAdmin(request.cookies?.[ADMIN_SESSION_COOKIE]);
      clearAdminSessionCookie(reply, options.env);
      return reply.code(200).send({
        success: true,
        data: null,
        error: null,
      });
    }
  );

  typedApp.post(
    '/admin/auth/recover',
    {
      config: {
        rateLimit: {
          max: Math.min(options.env.rateLimitMax, 8),
          timeWindow: options.env.rateLimitWindowMs,
        },
      },
      schema: {
        tags: ['Admin Auth & RBAC'],
        summary: 'Request admin credential recovery challenge',
        body: AdminRecoveryRequestBodySchema,
        response: {
          200: createSuccessEnvelopeSchema(MessageDataSchema),
          400: ErrorEnvelopeSchema,
          403: ErrorEnvelopeSchema,
          429: ErrorEnvelopeSchema,
          503: ErrorEnvelopeSchema,
        },
      },
    },
    async (request, reply) => {
      const data = await service.requestAdminRecovery(request.body.identifier);
      return reply.code(200).send(buildSuccessEnvelope(data));
    }
  );

  typedApp.post(
    '/admin/auth/reset-password',
    {
      config: {
        rateLimit: {
          max: Math.min(options.env.rateLimitMax, 8),
          timeWindow: options.env.rateLimitWindowMs,
        },
      },
      schema: {
        tags: ['Admin Auth & RBAC'],
        summary: 'Reset admin password with recovery token and revoke all admin sessions',
        body: AdminPasswordResetBodySchema,
        response: {
          200: createSuccessEnvelopeSchema(MessageDataSchema),
          400: ErrorEnvelopeSchema,
          403: ErrorEnvelopeSchema,
          422: ErrorEnvelopeSchema,
          429: ErrorEnvelopeSchema,
          503: ErrorEnvelopeSchema,
        },
      },
    },
    async (request, reply) => {
      const data = await service.resetAdminPassword(request.body);
      clearAdminSessionCookie(reply, options.env);
      return reply.code(200).send(buildSuccessEnvelope(data));
    }
  );

  typedApp.post(
    '/admin/staff/invite',
    {
      preHandler: [
        options.guards.requireAdminAuth,
        options.guards.requireAdminRole('OWNER'),
        options.guards.requireAdminPermission('staff:write'),
      ],
      schema: {
        tags: ['Admin Auth & RBAC'],
        summary: 'Invite a new Admin staff member (OWNER only)',
        body: AdminStaffInviteBodySchema,
        response: {
          201: createSuccessEnvelopeSchema(AdminInviteDataSchema),
          400: ErrorEnvelopeSchema,
          401: ErrorEnvelopeSchema,
          403: ErrorEnvelopeSchema,
          409: ErrorEnvelopeSchema,
          503: ErrorEnvelopeSchema,
        },
      },
    },
    async (request, reply) => {
      const result = await service.inviteStaff({
        actor: request.adminAuth!.staff,
        name: request.body.name,
        email: request.body.email,
        role: request.body.role,
      });
      return reply.code(201).send(buildSuccessEnvelope(result));
    }
  );

  typedApp.get(
    '/admin/staff',
    {
      preHandler: [
        options.guards.requireAdminAuth,
        options.guards.requireAdminPermission('staff:read'),
      ],
      schema: {
        tags: ['Admin Auth & RBAC'],
        summary: 'List admin staff roster (staff:read permission required)',
        response: {
          200: createSuccessEnvelopeSchema(z.array(AdminStaffSummarySchema)),
          401: ErrorEnvelopeSchema,
          403: ErrorEnvelopeSchema,
          503: ErrorEnvelopeSchema,
        },
      },
    },
    async (_request, reply) => {
      const list = await service.listStaff();
      return reply.code(200).send(
        buildSuccessEnvelope(
          list.map((s) => ({
            id: s.id,
            name: s.name,
            email: s.email,
            role: s.role,
            active: s.active,
            mfaEnabled: s.mfaEnabled,
            lastActiveAt: s.lastActiveAt,
            createdAt: s.createdAt,
          }))
        )
      );
    }
  );

  typedApp.patch(
    '/admin/staff/:staffId/status',
    {
      preHandler: [
        options.guards.requireAdminAuth,
        options.guards.requireAdminRole('OWNER'),
        options.guards.requireAdminPermission('staff:write'),
      ],
      schema: {
        tags: ['Admin Auth & RBAC'],
        summary: 'Activate or deactivate an admin staff account (OWNER only)',
        params: AdminStaffStatusParamsSchema,
        body: AdminStaffStatusUpdateBodySchema,
        response: {
          200: createSuccessEnvelopeSchema(AdminStaffSummarySchema),
          400: ErrorEnvelopeSchema,
          401: ErrorEnvelopeSchema,
          403: ErrorEnvelopeSchema,
          404: ErrorEnvelopeSchema,
          503: ErrorEnvelopeSchema,
        },
      },
    },
    async (request, reply) => {
      const updated = await service.updateStaffStatus({
        actor: request.adminAuth!.staff,
        staffId: request.params.staffId,
        active: request.body.active,
      });

      return reply.code(200).send(
        buildSuccessEnvelope({
          id: updated.id,
          name: updated.name,
          email: updated.email,
          role: updated.role,
          active: updated.active,
          mfaEnabled: updated.mfaEnabled,
          lastActiveAt: updated.lastActiveAt,
          createdAt: updated.createdAt,
        })
      );
    }
  );

  typedApp.post(
    '/admin/auth/accept-invite',
    {
      config: {
        rateLimit: {
          max: Math.min(options.env.rateLimitMax, 8),
          timeWindow: options.env.rateLimitWindowMs,
        },
      },
      schema: {
        tags: ['Admin Auth & RBAC'],
        summary: 'Accept an OWNER-issued single-use staff invitation and set initial password',
        body: AdminStaffAcceptInviteBodySchema,
        response: {
          200: createSuccessEnvelopeSchema(
            z.object({
              message: z.string(),
              staffId: z.string(),
              role: z.string(),
            })
          ),
          400: ErrorEnvelopeSchema,
          403: ErrorEnvelopeSchema,
          404: ErrorEnvelopeSchema,
          409: ErrorEnvelopeSchema,
          422: ErrorEnvelopeSchema,
          429: ErrorEnvelopeSchema,
          503: ErrorEnvelopeSchema,
        },
      },
    },
    async (request, reply) => {
      const data = await service.acceptStaffInvite(request.body);
      return reply.code(200).send(buildSuccessEnvelope(data));
    }
  );

  typedApp.post(
    '/admin/staff/:staffId/invite/resend',
    {
      preHandler: [
        options.guards.requireAdminAuth,
        options.guards.requireAdminRole('OWNER'),
        options.guards.requireAdminPermission('staff:write'),
      ],
      schema: {
        tags: ['Admin Auth & RBAC'],
        summary: 'Resend a pending staff invitation with a fresh single-use token (OWNER only)',
        params: AdminStaffStatusParamsSchema,
        response: {
          200: createSuccessEnvelopeSchema(AdminInviteDataSchema),
          400: ErrorEnvelopeSchema,
          401: ErrorEnvelopeSchema,
          403: ErrorEnvelopeSchema,
          404: ErrorEnvelopeSchema,
          409: ErrorEnvelopeSchema,
          503: ErrorEnvelopeSchema,
        },
      },
    },
    async (request, reply) => {
      const data = await service.resendStaffInvite({
        actor: request.adminAuth!.staff,
        staffId: request.params.staffId,
      });
      return reply.code(200).send(buildSuccessEnvelope(data));
    }
  );

  typedApp.post(
    '/admin/staff/:staffId/invite/revoke',
    {
      preHandler: [
        options.guards.requireAdminAuth,
        options.guards.requireAdminRole('OWNER'),
        options.guards.requireAdminPermission('staff:write'),
      ],
      schema: {
        tags: ['Admin Auth & RBAC'],
        summary: 'Revoke any active invitation token for a pending staff account (OWNER only)',
        params: AdminStaffStatusParamsSchema,
        response: {
          200: createSuccessEnvelopeSchema(
            z.object({ staffId: z.string(), inviteRevoked: z.boolean() })
          ),
          401: ErrorEnvelopeSchema,
          403: ErrorEnvelopeSchema,
          404: ErrorEnvelopeSchema,
          409: ErrorEnvelopeSchema,
          503: ErrorEnvelopeSchema,
        },
      },
    },
    async (request, reply) => {
      const data = await service.revokeStaffInvite({
        actor: request.adminAuth!.staff,
        staffId: request.params.staffId,
      });
      return reply.code(200).send(buildSuccessEnvelope(data));
    }
  );

  typedApp.post(
    '/admin/staff/:staffId/reset-password',
    {
      preHandler: [
        options.guards.requireAdminAuth,
        options.guards.requireAdminRole('OWNER'),
        options.guards.requireAdminPermission('staff:write'),
      ],
      schema: {
        tags: ['Admin Auth & RBAC'],
        summary: 'Initiate staff password recovery email and revoke active sessions (OWNER only)',
        params: AdminStaffStatusParamsSchema,
        response: {
          200: createSuccessEnvelopeSchema(
            z.object({
              staffId: z.string(),
              resetInitiated: z.boolean(),
              sessionsRevoked: z.number().int(),
            })
          ),
          400: ErrorEnvelopeSchema,
          401: ErrorEnvelopeSchema,
          403: ErrorEnvelopeSchema,
          404: ErrorEnvelopeSchema,
          503: ErrorEnvelopeSchema,
        },
      },
    },
    async (request, reply) => {
      const data = await service.initiateStaffPasswordReset({
        actor: request.adminAuth!.staff,
        staffId: request.params.staffId,
      });
      return reply.code(200).send(buildSuccessEnvelope(data));
    }
  );

  typedApp.patch(
    '/admin/staff/:staffId/role',
    {
      preHandler: [
        options.guards.requireAdminAuth,
        options.guards.requireAdminRole('OWNER'),
        options.guards.requireAdminPermission('staff:write'),
      ],
      schema: {
        tags: ['Admin Auth & RBAC'],
        summary: 'Reassign an admin staff role and revoke sessions immediately (OWNER only)',
        params: AdminStaffStatusParamsSchema,
        body: AdminStaffRoleUpdateBodySchema,
        response: {
          200: createSuccessEnvelopeSchema(
            z.object({
              staff: AdminStaffSummarySchema,
              sessionsRevoked: z.number().int(),
            })
          ),
          400: ErrorEnvelopeSchema,
          401: ErrorEnvelopeSchema,
          403: ErrorEnvelopeSchema,
          404: ErrorEnvelopeSchema,
          409: ErrorEnvelopeSchema,
          503: ErrorEnvelopeSchema,
        },
      },
    },
    async (request, reply) => {
      const result = await service.updateStaffRole({
        actor: request.adminAuth!.staff,
        staffId: request.params.staffId,
        role: request.body.role,
      });
      return reply.code(200).send(
        buildSuccessEnvelope({
          staff: {
            id: result.staff.id,
            name: result.staff.name,
            email: result.staff.email,
            role: result.staff.role,
            active: result.staff.active,
            mfaEnabled: result.staff.mfaEnabled,
            lastActiveAt: result.staff.lastActiveAt,
            createdAt: result.staff.createdAt,
          },
          sessionsRevoked: result.sessionsRevoked,
        })
      );
    }
  );

  typedApp.post(
    '/admin/staff/:staffId/sessions/revoke',
    {
      preHandler: [
        options.guards.requireAdminAuth,
        options.guards.requireAdminRole('OWNER'),
        options.guards.requireAdminPermission('staff:write'),
      ],
      schema: {
        tags: ['Admin Auth & RBAC'],
        summary: 'Revoke all active sessions for a specific admin staff member (OWNER only)',
        params: AdminStaffStatusParamsSchema,
        response: {
          200: createSuccessEnvelopeSchema(
            z.object({
              staffId: z.string(),
              sessionsRevoked: z.number().int(),
            })
          ),
          401: ErrorEnvelopeSchema,
          403: ErrorEnvelopeSchema,
          404: ErrorEnvelopeSchema,
          503: ErrorEnvelopeSchema,
        },
      },
    },
    async (request, reply) => {
      const data = await service.revokeStaffSessions({
        actor: request.adminAuth!.staff,
        staffId: request.params.staffId,
      });
      return reply.code(200).send(buildSuccessEnvelope(data));
    }
  );

  typedApp.get(
    '/admin/logs',
    {
      preHandler: [
        options.guards.requireAdminAuth,
        options.guards.requireAdminPermission('logs:read'),
      ],
      schema: {
        tags: ['Admin Auth & RBAC'],
        summary: 'Read recent admin audit logs (logs:read permission required)',
        querystring: z.object({
          action: z.string().optional(),
          resourceType: z.string().optional(),
          adminId: z.string().optional(),
          limit: z.coerce.number().int().min(1).max(200).optional(),
        }),
        response: {
          200: createSuccessEnvelopeSchema(z.array(AdminAuditLogSchema)),
          401: ErrorEnvelopeSchema,
          403: ErrorEnvelopeSchema,
          503: ErrorEnvelopeSchema,
        },
      },
    },
    async (request, reply) => {
      const logs = await service.listRecentAuditLogs(200);
      let filtered = logs.map((entry) => ({
        id: entry.id,
        adminId: entry.adminId,
        adminName: entry.adminName,
        adminRole: entry.adminRole,
        action: entry.action,
        resourceType: entry.resourceType,
        resourceLabel: entry.resourceLabel,
        beforeValue: redactAuditSnapshot(entry.beforeValue),
        afterValue: redactAuditSnapshot(entry.afterValue),
        metadataJson: redactAuditSnapshot(entry.metadataJson) as Record<string, unknown> | undefined,
        createdAt: entry.createdAt,
      }));
      if (request.query.action) {
        filtered = filtered.filter((e) => e.action.includes(request.query.action!));
      }
      if (request.query.resourceType) {
        filtered = filtered.filter((e) => e.resourceType === request.query.resourceType);
      }
      if (request.query.adminId) {
        filtered = filtered.filter((e) => e.adminId === request.query.adminId);
      }
      const limit = request.query.limit ?? 50;
      return reply.code(200).send(buildSuccessEnvelope(filtered.slice(0, limit)));
    }
  );
}
