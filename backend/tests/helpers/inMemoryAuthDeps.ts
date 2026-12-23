import { randomUUID } from 'node:crypto';
import { UnprocessableEntityError } from '../../src/utils/errors.js';
import type {
  AdminAuditLogRepositoryPort,
  AdminStaffRepositoryPort,
  AuthModuleDependencies,
  CustomerRepositoryPort,
  IdentityProviderPort,
  NotificationDispatcherPort,
  OtpChallengeRepositoryPort,
  SessionRepositoryPort,
} from '../../src/modules/auth/ports.js';
import type {
  AdminAuditLogEntry,
  AdminStaffRecord,
  CustomerRecord,
  OtpChallengeRecord,
  SessionRecord,
} from '../../src/modules/auth/types.js';
import { ConflictError } from '../../src/utils/errors.js';

export interface InMemoryTestHarness {
  deps: AuthModuleDependencies;
  identityUsersByEmail: Map<string, { authUserId: string; password: string }>;
  customersById: Map<string, CustomerRecord>;
  staffById: Map<string, AdminStaffRecord>;
  sessionsById: Map<string, SessionRecord>;
  otpChallenges: OtpChallengeRecord[];
  auditLogs: AdminAuditLogEntry[];
  sentNotifications: Array<{
    kind: 'customer_recovery' | 'contact_verify' | 'admin_recovery' | 'staff_invite';
    email: string;
    mobile?: string;
    channel?: 'email' | 'mobile';
    code: string;
    staffId?: string;
  }>;
  seedAdminStaff(input: {
    id: string;
    name: string;
    email: string;
    password: string;
    role: AdminStaffRecord['role'];
    active?: boolean;
  }): AdminStaffRecord;
}

/**
 * Test-only in-memory AuthModuleDependencies double. Kept strictly inside `tests/helpers/`
 * so runtime `src/` code NEVER includes fake authentication or mock repositories.
 */
export function createInMemoryAuthHarness(
  options: { notificationsConfigured?: boolean; defaultMobileVerified?: boolean } = {}
): InMemoryTestHarness {
  const identityUsersByEmail = new Map<string, { authUserId: string; password: string }>();
  const identityUsersById = new Map<string, { email: string; password: string }>();
  const customersById = new Map<string, CustomerRecord>();
  const staffById = new Map<string, AdminStaffRecord>();
  const sessionsById = new Map<string, SessionRecord>();
  const otpChallengeRows: OtpChallengeRecord[] = [];
  const auditLogs: AdminAuditLogEntry[] = [];
  const sentNotifications: InMemoryTestHarness['sentNotifications'] = [];

  const identityProvider: IdentityProviderPort = {
    isConfigured: () => true,
    signInWithPassword: async (email, password) => {
      const record = identityUsersByEmail.get(email.toLowerCase());
      if (!record || record.password !== password) {
        return { authenticated: false };
      }
      return { authenticated: true, authUserId: record.authUserId };
    },
    createUser: async (input) => {
      const normalized = input.email.toLowerCase();
      if (identityUsersByEmail.has(normalized)) {
        throw new ConflictError('An account with this email or mobile already exists.', 'ACCOUNT_EXISTS');
      }
      const authUserId = randomUUID();
      identityUsersByEmail.set(normalized, { authUserId, password: input.password });
      identityUsersById.set(authUserId, { email: normalized, password: input.password });
      return { authUserId };
    },
    updatePassword: async (authUserId, newPassword) => {
      const user = identityUsersById.get(authUserId);
      if (!user) return;
      user.password = newPassword;
      const byEmail = identityUsersByEmail.get(user.email);
      if (byEmail) {
        byEmail.password = newPassword;
      }
    },
    updateEmail: async (authUserId, newEmail) => {
      const normalized = newEmail.trim().toLowerCase();
      const existing = identityUsersByEmail.get(normalized);
      if (existing && existing.authUserId !== authUserId) {
        throw new ConflictError('An account with this email already exists.', 'ACCOUNT_EXISTS');
      }
      const user = identityUsersById.get(authUserId);
      if (!user) return;
      const oldEmail = user.email;
      const cred = identityUsersByEmail.get(oldEmail);
      identityUsersByEmail.delete(oldEmail);
      user.email = normalized;
      if (cred) {
        identityUsersByEmail.set(normalized, cred);
      }
    },
    deleteUser: async (authUserId) => {
      const user = identityUsersById.get(authUserId);
      if (user) {
        identityUsersByEmail.delete(user.email);
        identityUsersById.delete(authUserId);
      }
    },
  };

  const customers: CustomerRepositoryPort = {
    findById: async (id) => customersById.get(id) ?? null,
    findByEmail: async (email) =>
      Array.from(customersById.values()).find((c) => c.email === email) ?? null,
    findByMobile: async (mobile) =>
      Array.from(customersById.values()).find((c) => c.mobile === mobile) ?? null,
    createCustomer: async (input) => {
      for (const existing of customersById.values()) {
        if (existing.email === input.email || existing.mobile === input.mobile) {
          throw new ConflictError('An account with this email or mobile already exists.', 'ACCOUNT_EXISTS');
        }
      }
      const now = new Date().toISOString();
      const record: CustomerRecord = {
        id: randomUUID(),
        authUserId: input.authUserId,
        fullName: input.fullName,
        email: input.email,
        mobile: input.mobile,
        avatarUrl: null,
        emailVerified: false,
        mobileVerified: options.defaultMobileVerified ?? false,
        role: 'customer',
        acceptedTermsAt: input.acceptedTermsAt,
        failedLoginAttempts: 0,
        lockedUntil: null,
        createdAt: now,
        updatedAt: now,
      };
      customersById.set(record.id, record);
      return record;
    },
    updateProfile: async (id, patch) => {
      const rec = customersById.get(id);
      if (!rec) {
        throw new Error('Customer not found');
      }
      for (const existing of customersById.values()) {
        if (existing.id === id) continue;
        if (
          (patch.email !== undefined && existing.email === patch.email) ||
          (patch.mobile !== undefined && existing.mobile === patch.mobile)
        ) {
          throw new ConflictError(
            'An account with this email or mobile already exists.',
            'ACCOUNT_EXISTS'
          );
        }
      }
      if (patch.fullName !== undefined) rec.fullName = patch.fullName;
      if (patch.mobile !== undefined) rec.mobile = patch.mobile;
      if (patch.mobileVerified !== undefined) rec.mobileVerified = patch.mobileVerified;
      if (patch.email !== undefined) rec.email = patch.email;
      if (patch.emailVerified !== undefined) rec.emailVerified = patch.emailVerified;
      if (patch.avatarUrl !== undefined) rec.avatarUrl = patch.avatarUrl;
      rec.updatedAt = new Date().toISOString();
      return rec;
    },
    recordFailedLogin: async (id, maxAttempts, lockDurationSeconds) => {
      const rec = customersById.get(id);
      if (!rec) return { failedLoginAttempts: 0, lockedUntil: null };
      const previousLockExpired =
        Boolean(rec.lockedUntil) && Date.parse(rec.lockedUntil!) <= Date.now();
      const baseline = previousLockExpired ? 0 : rec.failedLoginAttempts;
      rec.failedLoginAttempts = baseline + 1;
      rec.lockedUntil =
        rec.failedLoginAttempts >= maxAttempts
          ? new Date(Date.now() + lockDurationSeconds * 1000).toISOString()
          : null;
      rec.updatedAt = new Date().toISOString();
      return { failedLoginAttempts: rec.failedLoginAttempts, lockedUntil: rec.lockedUntil };
    },
    resetFailedLogin: async (id) => {
      const rec = customersById.get(id);
      if (!rec) return;
      rec.failedLoginAttempts = 0;
      rec.lockedUntil = null;
      rec.updatedAt = new Date().toISOString();
    },
    markContactVerified: async (id, channel) => {
      const rec = customersById.get(id)!;
      if (channel === 'email') rec.emailVerified = true;
      if (channel === 'mobile') rec.mobileVerified = true;
      rec.updatedAt = new Date().toISOString();
      return { emailVerified: rec.emailVerified, mobileVerified: rec.mobileVerified };
    },
  };

  const adminStaff: AdminStaffRepositoryPort = {
    findById: async (adminId) => staffById.get(adminId) ?? null,
    findByEmail: async (email) =>
      Array.from(staffById.values()).find((s) => s.email === email.toLowerCase()) ?? null,
    findByIdentifier: async (identifier) => {
      const trimmed = identifier.trim();
      if (trimmed.includes('@')) {
        return Array.from(staffById.values()).find((s) => s.email === trimmed.toLowerCase()) ?? null;
      }
      return staffById.get(trimmed) ?? null;
    },
    listAllStaff: async () => Array.from(staffById.values()),
    createStaff: async (input) => {
      for (const existing of staffById.values()) {
        if (existing.email === input.email) {
          throw new ConflictError('An admin staff member with this email already exists.', 'STAFF_EXISTS');
        }
      }
      const now = new Date().toISOString();
      const record: AdminStaffRecord = {
        id: input.id,
        authUserId: input.authUserId,
        name: input.name,
        email: input.email,
        role: input.role,
        active: input.active,
        mfaEnabled: false,
        failedLoginAttempts: 0,
        lockedUntil: null,
        lastActiveAt: null,
        createdAt: now,
        updatedAt: now,
      };
      staffById.set(record.id, record);
      return record;
    },
    setStaffActive: async (adminId, active) => {
      const rec = staffById.get(adminId);
      if (!rec) return null;
      rec.active = active;
      rec.updatedAt = new Date().toISOString();
      return rec;
    },
    setStaffRole: async (adminId, role) => {
      const rec = staffById.get(adminId);
      if (!rec) return null;
      rec.role = role;
      rec.updatedAt = new Date().toISOString();
      return rec;
    },
    recordFailedLogin: async (adminId, maxAttempts, lockDurationSeconds) => {
      const rec = staffById.get(adminId);
      if (!rec) return { failedLoginAttempts: 0, lockedUntil: null };
      const previousLockExpired =
        Boolean(rec.lockedUntil) && Date.parse(rec.lockedUntil!) <= Date.now();
      const baseline = previousLockExpired ? 0 : rec.failedLoginAttempts;
      rec.failedLoginAttempts = baseline + 1;
      rec.lockedUntil =
        rec.failedLoginAttempts >= maxAttempts
          ? new Date(Date.now() + lockDurationSeconds * 1000).toISOString()
          : null;
      rec.updatedAt = new Date().toISOString();
      return { failedLoginAttempts: rec.failedLoginAttempts, lockedUntil: rec.lockedUntil };
    },
    resetFailedLogin: async (adminId) => {
      const rec = staffById.get(adminId);
      if (!rec) return;
      rec.failedLoginAttempts = 0;
      rec.lockedUntil = null;
      rec.updatedAt = new Date().toISOString();
    },
    touchLastActive: async (adminId) => {
      const rec = staffById.get(adminId);
      if (!rec) return;
      rec.lastActiveAt = new Date().toISOString();
    },
  };

  const sessions: SessionRepositoryPort = {
    createSession: async (input) => {
      const record: SessionRecord = {
        id: randomUUID(),
        principalType: input.principalType,
        principalId: input.principalId,
        authUserId: input.authUserId,
        tokenHash: input.tokenHash,
        ipHash: input.ipHash,
        userAgentHash: input.userAgentHash,
        expiresAt: input.expiresAt,
        revokedAt: null,
        createdAt: new Date().toISOString(),
      };
      sessionsById.set(record.id, record);
      return record;
    },
    findActiveSessionByTokenHash: async (tokenHash, principalType) => {
      const now = Date.now();
      for (const session of sessionsById.values()) {
        if (
          session.tokenHash === tokenHash &&
          session.principalType === principalType &&
          session.revokedAt === null &&
          Date.parse(session.expiresAt) > now
        ) {
          return session;
        }
      }
      return null;
    },
    revokeSessionById: async (sessionId) => {
      const rec = sessionsById.get(sessionId);
      if (rec && rec.revokedAt === null) {
        rec.revokedAt = new Date().toISOString();
      }
    },
    revokeAllForPrincipal: async (principalType, principalId) => {
      let count = 0;
      const now = new Date().toISOString();
      for (const session of sessionsById.values()) {
        if (
          session.principalType === principalType &&
          session.principalId === principalId &&
          session.revokedAt === null
        ) {
          session.revokedAt = now;
          count += 1;
        }
      }
      return count;
    },
  };

  const otpChallenges: OtpChallengeRepositoryPort = {
    createChallenge: async (input) => {
      const record: OtpChallengeRecord = {
        id: randomUUID(),
        purpose: input.purpose,
        identifierHash: input.identifierHash,
        principalId: input.principalId,
        codeHash: input.codeHash,
        attempts: 0,
        maxAttempts: input.maxAttempts,
        expiresAt: input.expiresAt,
        consumedAt: null,
        createdAt: new Date().toISOString(),
      };
      otpChallengeRows.push(record);
      return record;
    },
    findLatestActiveChallenge: async (purpose, identifierHash) => {
      const now = Date.now();
      for (let i = otpChallengeRows.length - 1; i >= 0; i -= 1) {
        const c = otpChallengeRows[i]!;
        if (
          c.purpose === purpose &&
          c.identifierHash === identifierHash &&
          c.consumedAt === null &&
          Date.parse(c.expiresAt) > now
        ) {
          return c;
        }
      }
      return null;
    },
    incrementAttempts: async (challengeId) => {
      const found = otpChallengeRows.find((c) => c.id === challengeId);
      if (!found) return 0;
      found.attempts += 1;
      return found.attempts;
    },
    consumeChallenge: async (challengeId) => {
      const found = otpChallengeRows.find((c) => c.id === challengeId);
      const nowMs = Date.now();
      if (!found || found.consumedAt !== null || Date.parse(found.expiresAt) <= nowMs) {
        throw new UnprocessableEntityError(
          'Verification code or token is invalid or has expired.',
          'INVALID_OR_EXPIRED_OTP'
        );
      }
      found.consumedAt = new Date(nowMs).toISOString();
    },
    invalidateActiveChallenges: async (purpose, identifierHash) => {
      const now = new Date().toISOString();
      for (const c of otpChallengeRows) {
        if (c.purpose === purpose && c.identifierHash === identifierHash && c.consumedAt === null) {
          c.consumedAt = now;
        }
      }
    },
  };

  const adminAuditLogs: AdminAuditLogRepositoryPort = {
    appendLog: async (input) => {
      const entry: AdminAuditLogEntry = {
        id: randomUUID(),
        adminId: input.adminId,
        adminName: input.adminName,
        adminRole: input.adminRole,
        action: input.action,
        resourceType: input.resourceType,
        resourceLabel: input.resourceLabel,
        beforeValue: input.beforeValue,
        afterValue: input.afterValue,
        metadataJson: input.metadataJson,
        createdAt: new Date().toISOString(),
      };
      auditLogs.unshift(entry);
      return entry;
    },
    listRecentLogs: async (limit = 50) => auditLogs.slice(0, limit),
  };

  const notificationsEnabled = options.notificationsConfigured ?? true;
  const notifications: NotificationDispatcherPort = {
    isConfigured: () => notificationsEnabled,
    sendCustomerRecoveryOtp: async (params) => {
      sentNotifications.push({
        kind: 'customer_recovery',
        email: params.email,
        mobile: params.mobile,
        channel: params.channel,
        code: params.otpCode,
      });
    },
    sendCustomerContactVerification: async (params) => {
      sentNotifications.push({
        kind: 'contact_verify',
        email: params.email,
        mobile: params.mobile,
        code: params.otpCode,
      });
    },
    sendAdminRecoveryNotice: async (params) => {
      sentNotifications.push({
        kind: 'admin_recovery',
        email: params.email,
        staffId: params.adminId,
        code: params.recoveryToken,
      });
    },
    sendAdminStaffInvite: async (params) => {
      sentNotifications.push({
        kind: 'staff_invite',
        email: params.email,
        staffId: params.staffId,
        code: params.inviteToken,
      });
    },
  };

  return {
    deps: {
      identityProvider,
      customers,
      adminStaff,
      sessions,
      otpChallenges,
      adminAuditLogs,
      notifications,
    },
    identityUsersByEmail,
    customersById,
    staffById,
    sessionsById,
    otpChallenges: otpChallengeRows,
    auditLogs,
    sentNotifications,
    seedAdminStaff: (input) => {
      const authUserId = randomUUID();
      const normalizedEmail = input.email.toLowerCase();
      identityUsersByEmail.set(normalizedEmail, { authUserId, password: input.password });
      identityUsersById.set(authUserId, { email: normalizedEmail, password: input.password });
      const now = new Date().toISOString();
      const record: AdminStaffRecord = {
        id: input.id,
        authUserId,
        name: input.name,
        email: normalizedEmail,
        role: input.role,
        active: input.active ?? true,
        mfaEnabled: false,
        failedLoginAttempts: 0,
        lockedUntil: null,
        lastActiveAt: null,
        createdAt: now,
        updatedAt: now,
      };
      staffById.set(record.id, record);
      return record;
    },
  };
}
