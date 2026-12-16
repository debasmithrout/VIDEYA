import { randomUUID } from 'node:crypto';
import type { AppEnv } from '../../config/env.js';
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ServiceUnavailableError,
  UnauthorizedError,
  UnprocessableEntityError,
  ValidationError,
} from '../../utils/errors.js';
import { generateOpaqueToken, hashWithSecret } from '../auth/crypto.js';
import type { AuthModuleDependencies } from '../auth/ports.js';
import {
  assertAccountNotLocked,
  createOtpChallenge,
  issueSessionForPrincipal,
  requireAuthSecrets,
  verifyAndConsumeOtpChallenge,
} from '../auth/sessionService.js';
import type { AdminAuditLogEntry, AdminRole, AdminSessionPayload, AdminStaffRecord } from '../auth/types.js';
import type { TransactionalEmailService } from '../notifications/transactionalEmailService.js';
import { isValidAdminRole } from '../rbac/permissions.js';

export function toAdminSessionPayload(
  staff: AdminStaffRecord,
  expiresAt: string,
  redirectPath = '/'
): AdminSessionPayload {
  return {
    adminId: staff.id,
    name: staff.name,
    email: staff.email,
    role: staff.role,
    redirectPath,
    expiresAt,
  };
}

export class AdminAuthService {
  constructor(
    private readonly env: AppEnv,
    private readonly deps: AuthModuleDependencies,
    private readonly transactionalEmail?: TransactionalEmailService
  ) {}

  private assertIdentityConfigured(): void {
    requireAuthSecrets(this.env);
    if (!this.deps.identityProvider.isConfigured()) {
      throw new ServiceUnavailableError(
        'Supabase authentication integration is not configured yet.',
        'AUTH_SERVICE_UNCONFIGURED'
      );
    }
  }

  public async loginAdmin(params: {
    identifier: string;
    password: string;
    ipAddress?: string;
    userAgent?: string;
  }): Promise<{
    payload: AdminSessionPayload;
    rawSessionToken: string;
  }> {
    this.assertIdentityConfigured();

    const staff = await this.deps.adminStaff.findByIdentifier(params.identifier);
    if (!staff) {
      throw new UnauthorizedError(
        'Invalid Admin ID/email or password.',
        null,
        'INVALID_CREDENTIALS'
      );
    }

    assertAccountNotLocked(staff.lockedUntil);

    const signInResult = await this.deps.identityProvider.signInWithPassword(
      staff.email,
      params.password
    );

    if (!signInResult.authenticated) {
      const failure = await this.deps.adminStaff.recordFailedLogin(
        staff.id,
        this.env.auth.maxFailedAttempts,
        this.env.auth.lockoutSeconds
      );

      await this.deps.adminAuditLogs.appendLog({
        adminId: staff.id,
        adminName: staff.name,
        adminRole: staff.role,
        action: failure.lockedUntil ? 'ACCOUNT_LOCKED' : 'LOGIN_FAILED',
        resourceType: 'admin_session',
        resourceLabel: staff.id,
        metadataJson: {
          failedLoginAttempts: failure.failedLoginAttempts,
        },
      });

      if (failure.lockedUntil) {
        await this.transactionalEmail
          ?.notifySecurityAlert({
            portal: 'admin',
            actorId: staff.id,
            recipientEmail: staff.email,
            recipientName: staff.name,
            alertTitle: 'Admin Account Temporarily Locked',
            alertDescription:
              'Repeated unsuccessful Admin sign-in attempts locked this account temporarily.',
            category: 'account_lockout',
            dedupKey: `adm-lockout:${staff.id}:${failure.lockedUntil}`,
          })
          .catch(() => undefined);
        assertAccountNotLocked(failure.lockedUntil);
      }

      throw new UnauthorizedError(
        'Invalid Admin ID/email or password.',
        null,
        'INVALID_CREDENTIALS'
      );
    }

    if (!staff.active || !isValidAdminRole(staff.role)) {
      await this.deps.adminAuditLogs.appendLog({
        adminId: staff.id,
        adminName: staff.name,
        adminRole: staff.role,
        action: 'LOGIN_BLOCKED_INACTIVE',
        resourceType: 'admin_session',
        resourceLabel: staff.id,
      });

      throw new ForbiddenError(
        'Forbidden: this account is not active or authorized for VIDEYA Admin operations.',
        'FORBIDDEN_ROLE'
      );
    }

    await Promise.all([
      this.deps.adminStaff.resetFailedLogin(staff.id),
      this.deps.adminStaff.touchLastActive(staff.id),
    ]);

    const issued = await issueSessionForPrincipal(this.env, this.deps, {
      principalType: 'admin',
      principalId: staff.id,
      authUserId: staff.authUserId,
      ipAddress: params.ipAddress,
      userAgent: params.userAgent,
    });

    await this.deps.adminAuditLogs.appendLog({
      adminId: staff.id,
      adminName: staff.name,
      adminRole: staff.role,
      action: 'LOGIN_SUCCESS',
      resourceType: 'admin_session',
      resourceLabel: staff.id,
    });

    return {
      payload: toAdminSessionPayload(staff, issued.expiresAt, '/'),
      rawSessionToken: issued.rawToken,
    };
  }

  public async logoutAdmin(rawCookieToken: string | undefined): Promise<void> {
    if (
      !rawCookieToken ||
      !this.env.auth.secretsConfigured ||
      !this.env.auth.cookieSecret ||
      !this.deps.identityProvider.isConfigured()
    ) {
      return;
    }

    const tokenHash = hashWithSecret(rawCookieToken, this.env.auth.cookieSecret);
    const activeSession = await this.deps.sessions.findActiveSessionByTokenHash(tokenHash, 'admin');
    if (!activeSession) {
      return;
    }

    await this.deps.sessions.revokeSessionById(activeSession.id);
    const staff = await this.deps.adminStaff.findById(activeSession.principalId);
    if (staff) {
      await this.deps.adminAuditLogs.appendLog({
        adminId: staff.id,
        adminName: staff.name,
        adminRole: staff.role,
        action: 'LOGOUT',
        resourceType: 'admin_session',
        resourceLabel: staff.id,
      });
    }
  }

  public async requestAdminRecovery(identifier: string): Promise<{ message: string }> {
    this.assertIdentityConfigured();
    if (!this.deps.notifications.isConfigured()) {
      throw new ServiceUnavailableError(
        'Notification provider integration (integrations/notifications) is not configured yet.',
        'NOTIFICATIONS_NOT_CONFIGURED'
      );
    }

    const staff = await this.deps.adminStaff.findByIdentifier(identifier);
    if (staff && staff.active) {
      const challenge = await createOtpChallenge(this.env, this.deps, {
        purpose: 'admin_recovery',
        normalizedIdentifier: staff.id,
        principalId: staff.id,
        tokenFormat: 'token',
      });

      await this.deps.notifications.sendAdminRecoveryNotice({
        adminId: staff.id,
        email: staff.email,
        recoveryToken: challenge.rawCode,
        expiresInMinutes: challenge.expiresInMinutes,
      });

      await this.deps.adminAuditLogs.appendLog({
        adminId: staff.id,
        adminName: staff.name,
        adminRole: staff.role,
        action: 'ADMIN_RECOVERY_REQUESTED',
        resourceType: 'admin_account',
        resourceLabel: staff.id,
      });
    }

    return {
      message:
        'If an active Admin account matches this identifier, recovery instructions have been dispatched.',
    };
  }

  public async resetAdminPassword(params: {
    identifier: string;
    recoveryToken: string;
    newPassword: string;
  }): Promise<{ message: string }> {
    this.assertIdentityConfigured();

    const staff = await this.deps.adminStaff.findByIdentifier(params.identifier);
    if (!staff) {
      throw new UnprocessableEntityError(
        'Recovery token is invalid or has expired.',
        'INVALID_OR_EXPIRED_OTP'
      );
    }

    await verifyAndConsumeOtpChallenge(this.env, this.deps, {
      purpose: 'admin_recovery',
      normalizedIdentifier: staff.id,
      submittedCode: params.recoveryToken,
    });

    await this.deps.identityProvider.updatePassword(staff.authUserId, params.newPassword);
    await this.deps.adminStaff.resetFailedLogin(staff.id);
    await this.deps.sessions.revokeAllForPrincipal('admin', staff.id);

    await this.deps.adminAuditLogs.appendLog({
      adminId: staff.id,
      adminName: staff.name,
      adminRole: staff.role,
      action: 'PASSWORD_RESET',
      resourceType: 'admin_account',
      resourceLabel: staff.id,
    });

    await this.transactionalEmail
      ?.notifyPasswordChanged({
        portal: 'admin',
        actorId: staff.id,
        email: staff.email,
        recipientName: staff.name,
      })
      .catch(() => undefined);

    return {
      message: 'Admin password updated cleanly. Please sign in with your new credentials.',
    };
  }

  public async inviteStaff(params: {
    actor: AdminStaffRecord;
    name: string;
    email: string;
    role: Exclude<AdminRole, 'OWNER'>;
  }): Promise<{
    staffId: string;
    email: string;
    role: Exclude<AdminRole, 'OWNER'>;
    inviteSent: true;
  }> {
    this.assertIdentityConfigured();
    if (!this.deps.notifications.isConfigured()) {
      throw new ServiceUnavailableError(
        'Notification provider integration (integrations/notifications) is not configured yet.',
        'NOTIFICATIONS_NOT_CONFIGURED'
      );
    }

    const existing = await this.deps.adminStaff.findByEmail(params.email);
    if (existing) {
      throw new ConflictError(
        'An admin staff member with this email already exists.',
        'STAFF_EXISTS'
      );
    }

    const staffId = `adm-${params.role.toLowerCase().slice(0, 3)}-${randomUUID().slice(0, 8)}`;
    const bootstrapSecret = `${generateOpaqueToken(24)}Aa1!`;

    const { authUserId } = await this.deps.identityProvider.createUser({
      email: params.email,
      password: bootstrapSecret,
      appRole: params.role,
      fullName: params.name,
    });

    let createdStaff: AdminStaffRecord;
    try {
      createdStaff = await this.deps.adminStaff.createStaff({
        id: staffId,
        authUserId,
        name: params.name,
        email: params.email,
        role: params.role,
        active: false,
      });
    } catch (error) {
      await this.deps.identityProvider.deleteUser(authUserId).catch(() => undefined);
      throw error;
    }

    const challenge = await createOtpChallenge(this.env, this.deps, {
      purpose: 'staff_invite',
      normalizedIdentifier: createdStaff.email,
      principalId: createdStaff.id,
      tokenFormat: 'token',
    });

    await this.deps.notifications.sendAdminStaffInvite({
      staffId: createdStaff.id,
      name: createdStaff.name,
      email: createdStaff.email,
      role: params.role,
      inviteToken: challenge.rawCode,
      expiresInMinutes: challenge.expiresInMinutes,
    });

    await this.deps.adminAuditLogs.appendLog({
      adminId: params.actor.id,
      adminName: params.actor.name,
      adminRole: params.actor.role,
      action: 'STAFF_INVITED',
      resourceType: 'admin_staff',
      resourceLabel: createdStaff.id,
      afterValue: {
        email: createdStaff.email,
        role: createdStaff.role,
        active: createdStaff.active,
      },
    });

    return {
      staffId: createdStaff.id,
      email: createdStaff.email,
      role: params.role,
      inviteSent: true,
    };
  }

  public async listStaff(): Promise<AdminStaffRecord[]> {
    this.assertIdentityConfigured();
    return this.deps.adminStaff.listAllStaff();
  }

  public async updateStaffStatus(params: {
    actor: AdminStaffRecord;
    staffId: string;
    active: boolean;
  }): Promise<AdminStaffRecord> {
    this.assertIdentityConfigured();

    if (params.actor.id === params.staffId && !params.active) {
      throw new ValidationError('Store Owner cannot deactivate their own active account.');
    }

    const existing = await this.deps.adminStaff.findById(params.staffId);
    if (!existing) {
      throw new NotFoundError('Admin staff member was not found.');
    }

    const updated = await this.deps.adminStaff.setStaffActive(params.staffId, params.active);
    if (!updated) {
      throw new NotFoundError('Admin staff member was not found.');
    }

    if (!params.active) {
      await this.deps.sessions.revokeAllForPrincipal('admin', params.staffId);
      await this.transactionalEmail
        ?.notifySecurityAlert({
          portal: 'admin',
          actorId: updated.id,
          recipientEmail: updated.email,
          recipientName: updated.name,
          alertTitle: 'Admin Staff Account Deactivated',
          alertDescription: `Admin account ${updated.id} was deactivated by ${params.actor.name} (${params.actor.role}) and all active sessions were revoked.`,
          category: 'staff_deactivated',
          dedupKey: `adm-deactivated:${updated.id}:${updated.updatedAt}`,
        })
        .catch(() => undefined);
    }

    await this.deps.adminAuditLogs.appendLog({
      adminId: params.actor.id,
      adminName: params.actor.name,
      adminRole: params.actor.role,
      action: 'STAFF_STATUS_UPDATED',
      resourceType: 'admin_staff',
      resourceLabel: updated.id,
      beforeValue: { active: existing.active },
      afterValue: { active: updated.active },
    });

    return updated;
  }

  public async listRecentAuditLogs(limit = 50): Promise<AdminAuditLogEntry[]> {
    this.assertIdentityConfigured();
    return this.deps.adminAuditLogs.listRecentLogs(limit);
  }
}
