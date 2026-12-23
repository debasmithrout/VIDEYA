import type { FastifyRequest, preHandlerHookHandler } from 'fastify';
import type { AppEnv } from '../config/env.js';
import { ADMIN_SESSION_COOKIE, CUSTOMER_SESSION_COOKIE } from '../modules/auth/cookies.js';
import { hashWithSecret } from '../modules/auth/crypto.js';
import type { AuthModuleDependencies } from '../modules/auth/ports.js';
import { assertAccountNotLocked, requireAuthSecrets } from '../modules/auth/sessionService.js';
import type {
  AdminPermission,
  AdminRole,
  AdminStaffRecord,
  CustomerRecord,
  SessionRecord,
} from '../modules/auth/types.js';
import {
  getPermissionsForRole,
  hasAllPermissions,
  hasAnyPermission,
  isValidAdminRole,
} from '../modules/rbac/permissions.js';
import { ForbiddenError, UnauthorizedError } from '../utils/errors.js';

export interface CustomerAuthContext {
  customer: CustomerRecord;
  session: SessionRecord;
}

export interface AdminAuthContext {
  staff: AdminStaffRecord;
  permissions: AdminPermission[];
  session: SessionRecord;
}

declare module 'fastify' {
  interface FastifyRequest {
    customerAuth?: CustomerAuthContext;
    adminAuth?: AdminAuthContext;
  }
}

export interface AuthGuards {
  requireCustomerAuth: preHandlerHookHandler;
  requireAdminAuth: preHandlerHookHandler;
  requireAdminRole: (...allowedRoles: AdminRole[]) => preHandlerHookHandler;
  requireAdminPermission: (...requiredPermissions: AdminPermission[]) => preHandlerHookHandler;
  requireAnyAdminPermission: (...requiredPermissions: AdminPermission[]) => preHandlerHookHandler;
}

/**
 * Builds isolated Customer & Admin authentication guards plus authoritative RBAC middleware.
 * Cross-portal cookie confusion is strictly impossible: customer endpoints read ONLY
 * `videya_cust_session` and admin endpoints read ONLY `videya_admin_session`, while session lookup
 * verifies `principal_type` in persistent `user_sessions`.
 */
export function createAuthGuards(env: AppEnv, deps: AuthModuleDependencies): AuthGuards {
  const requireCustomerAuth: preHandlerHookHandler = async (request: FastifyRequest) => {
    const { cookieSecret } = requireAuthSecrets(env);
    const rawCookie = request.cookies?.[CUSTOMER_SESSION_COOKIE];

    if (!rawCookie || typeof rawCookie !== 'string' || rawCookie.length > 512) {
      throw new UnauthorizedError('Customer authentication is required.');
    }

    const tokenHash = hashWithSecret(rawCookie, cookieSecret);
    const session = await deps.sessions.findActiveSessionByTokenHash(tokenHash, 'customer');
    if (!session) {
      throw new UnauthorizedError('Session is invalid or has expired.', null, 'SESSION_EXPIRED');
    }

    const customer = await deps.customers.findById(session.principalId);
    if (!customer) {
      await deps.sessions.revokeSessionById(session.id);
      throw new UnauthorizedError('Customer session is no longer valid.', null, 'UNAUTHORIZED');
    }

    if (customer.status === 'suspended') {
      await deps.sessions.revokeAllForPrincipal('customer', customer.id);
      throw new ForbiddenError(
        'Your account has been suspended. Please contact VIDEYA support.',
        'ACCOUNT_SUSPENDED'
      );
    }

    assertAccountNotLocked(customer.lockedUntil);

    request.customerAuth = { customer, session };
  };

  const requireAdminAuth: preHandlerHookHandler = async (request: FastifyRequest) => {
    const { cookieSecret } = requireAuthSecrets(env);
    const rawCookie = request.cookies?.[ADMIN_SESSION_COOKIE];

    if (!rawCookie || typeof rawCookie !== 'string' || rawCookie.length > 512) {
      throw new UnauthorizedError('Admin authentication is required.');
    }

    const tokenHash = hashWithSecret(rawCookie, cookieSecret);
    const session = await deps.sessions.findActiveSessionByTokenHash(tokenHash, 'admin');
    if (!session) {
      throw new UnauthorizedError(
        'Admin session is invalid or has expired.',
        null,
        'SESSION_EXPIRED'
      );
    }

    const staff = await deps.adminStaff.findById(session.principalId);
    if (!staff || !isValidAdminRole(staff.role)) {
      await deps.sessions.revokeSessionById(session.id);
      throw new UnauthorizedError('Admin session is no longer valid.', null, 'UNAUTHORIZED');
    }

    if (!staff.active) {
      await deps.sessions.revokeAllForPrincipal('admin', staff.id);
      throw new ForbiddenError(
        'Forbidden: this admin account is deactivated.',
        'FORBIDDEN_ROLE'
      );
    }

    assertAccountNotLocked(staff.lockedUntil);

    request.adminAuth = {
      staff,
      permissions: getPermissionsForRole(staff.role),
      session,
    };
  };

  const requireAdminRole = (...allowedRoles: AdminRole[]): preHandlerHookHandler => {
    const allowedSet = new Set(allowedRoles);
    return async (request: FastifyRequest) => {
      if (!request.adminAuth) {
        throw new UnauthorizedError('Admin authentication is required.');
      }
      if (!allowedSet.has(request.adminAuth.staff.role)) {
        throw new ForbiddenError(
          'Forbidden: your role is not permitted to perform this action.',
          'FORBIDDEN_ROLE'
        );
      }
    };
  };

  const requireAdminPermission = (
    ...requiredPermissions: AdminPermission[]
  ): preHandlerHookHandler => {
    return async (request: FastifyRequest) => {
      if (!request.adminAuth) {
        throw new UnauthorizedError('Admin authentication is required.');
      }
      if (!hasAllPermissions(request.adminAuth.staff.role, requiredPermissions)) {
        throw new ForbiddenError(
          'Forbidden: insufficient permissions for this Admin operation.',
          'FORBIDDEN_ROLE',
          { requiredPermissions }
        );
      }
    };
  };

  const requireAnyAdminPermission = (
    ...requiredPermissions: AdminPermission[]
  ): preHandlerHookHandler => {
    return async (request: FastifyRequest) => {
      if (!request.adminAuth) {
        throw new UnauthorizedError('Admin authentication is required.');
      }
      if (!hasAnyPermission(request.adminAuth.staff.role, requiredPermissions)) {
        throw new ForbiddenError(
          'Forbidden: insufficient permissions for this Admin operation.',
          'FORBIDDEN_ROLE',
          { requiredPermissions }
        );
      }
    };
  };

  return {
    requireCustomerAuth,
    requireAdminAuth,
    requireAdminRole,
    requireAdminPermission,
    requireAnyAdminPermission,
  };
}
