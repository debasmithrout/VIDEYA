import { createSupabaseClients } from '../../config/supabase.js';
import type { AppEnv } from '../../config/env.js';
import { ServiceUnavailableError } from '../../utils/errors.js';
import {
  SupabaseAdminAuditLogRepository,
  SupabaseAdminStaffRepository,
  SupabaseCustomerRepository,
  SupabaseIdentityProvider,
  SupabaseOtpChallengeRepository,
  SupabaseSessionRepository,
} from './supabaseRepositories.js';
import type {
  AdminAuditLogEntry,
  AdminRole,
  AdminStaffRecord,
  CustomerRecord,
  OtpChallengeRecord,
  OtpPurpose,
  PrincipalType,
  SessionRecord,
} from './types.js';

export interface IdentitySignInResult {
  authenticated: boolean;
  authUserId?: string;
}

export interface IdentityCreateUserInput {
  email: string;
  password: string;
  appRole: 'customer' | AdminRole;
  fullName: string;
}

/**
 * Auth identity provider port (Supabase Auth implementation by default).
 * Password verification and credential storage belong exclusively to the identity provider.
 */
export interface IdentityProviderPort {
  isConfigured(): boolean;
  signInWithPassword(email: string, password: string): Promise<IdentitySignInResult>;
  createUser(input: IdentityCreateUserInput): Promise<{ authUserId: string }>;
  updatePassword(authUserId: string, newPassword: string): Promise<void>;
  updateEmail?(authUserId: string, newEmail: string): Promise<void>;
  deleteUser(authUserId: string): Promise<void>;
}

export interface CreateCustomerInput {
  authUserId: string;
  fullName: string;
  email: string;
  mobile: string;
  acceptedTermsAt: string;
}

export interface UpdateCustomerProfilePatch {
  fullName?: string;
  mobile?: string;
  mobileVerified?: boolean;
  email?: string;
  emailVerified?: boolean;
  avatarUrl?: string | null;
}

export interface CustomerRepositoryPort {
  findById(id: string): Promise<CustomerRecord | null>;
  findByEmail(email: string): Promise<CustomerRecord | null>;
  findByMobile(mobile: string): Promise<CustomerRecord | null>;
  createCustomer(input: CreateCustomerInput): Promise<CustomerRecord>;
  updateProfile(id: string, patch: UpdateCustomerProfilePatch): Promise<CustomerRecord>;
  recordFailedLogin(
    id: string,
    maxAttempts: number,
    lockDurationSeconds: number
  ): Promise<{ failedLoginAttempts: number; lockedUntil: string | null }>;
  resetFailedLogin(id: string): Promise<void>;
  markContactVerified(
    id: string,
    channel: 'email' | 'mobile'
  ): Promise<{ emailVerified: boolean; mobileVerified: boolean }>;
}

export interface CreateInvitedStaffInput {
  id: string;
  authUserId: string;
  name: string;
  email: string;
  role: Exclude<AdminRole, 'OWNER'>;
  active: boolean;
}

export interface AdminStaffRepositoryPort {
  findById(adminId: string): Promise<AdminStaffRecord | null>;
  findByEmail(email: string): Promise<AdminStaffRecord | null>;
  findByIdentifier(identifier: string): Promise<AdminStaffRecord | null>;
  listAllStaff(): Promise<AdminStaffRecord[]>;
  createStaff(input: CreateInvitedStaffInput): Promise<AdminStaffRecord>;
  setStaffActive(adminId: string, active: boolean): Promise<AdminStaffRecord | null>;
  setStaffRole(adminId: string, role: AdminRole): Promise<AdminStaffRecord | null>;
  recordFailedLogin(
    adminId: string,
    maxAttempts: number,
    lockDurationSeconds: number
  ): Promise<{ failedLoginAttempts: number; lockedUntil: string | null }>;
  resetFailedLogin(adminId: string): Promise<void>;
  touchLastActive(adminId: string): Promise<void>;
}

export interface CreateSessionInput {
  principalType: PrincipalType;
  principalId: string;
  authUserId: string;
  tokenHash: string;
  ipHash: string | null;
  userAgentHash: string | null;
  expiresAt: string;
}

export interface SessionRepositoryPort {
  createSession(input: CreateSessionInput): Promise<SessionRecord>;
  findActiveSessionByTokenHash(
    tokenHash: string,
    principalType: PrincipalType
  ): Promise<SessionRecord | null>;
  revokeSessionById(sessionId: string): Promise<void>;
  revokeAllForPrincipal(principalType: PrincipalType, principalId: string): Promise<number>;
}

export interface CreateOtpChallengeInput {
  purpose: OtpPurpose;
  identifierHash: string;
  principalId: string;
  codeHash: string;
  maxAttempts: number;
  expiresAt: string;
}

export interface OtpChallengeRepositoryPort {
  createChallenge(input: CreateOtpChallengeInput): Promise<OtpChallengeRecord>;
  findLatestActiveChallenge(
    purpose: OtpPurpose,
    identifierHash: string
  ): Promise<OtpChallengeRecord | null>;
  incrementAttempts(challengeId: string): Promise<number>;
  consumeChallenge(challengeId: string): Promise<void>;
  invalidateActiveChallenges(purpose: OtpPurpose, identifierHash: string): Promise<void>;
}

export interface AppendAdminAuditLogInput {
  adminId: string;
  adminName: string;
  adminRole: AdminRole;
  action: string;
  resourceType: string;
  resourceLabel: string;
  beforeValue?: unknown;
  afterValue?: unknown;
  metadataJson?: Record<string, unknown>;
}

export interface AdminAuditLogRepositoryPort {
  appendLog(input: AppendAdminAuditLogInput): Promise<AdminAuditLogEntry>;
  listRecentLogs(limit?: number): Promise<AdminAuditLogEntry[]>;
}

export interface EmailAttachment {
  filename: string;
  contentBase64: string;
  contentType: string;
}

export interface TransactionalEmailPayload {
  to: string;
  subject: string;
  html: string;
  text: string;
  replyTo?: string;
  idempotencyKey?: string;
  attachments?: EmailAttachment[];
  tags?: Array<{ name: string; value: string }>;
}

export interface TransactionalEmailResult {
  provider: 'resend' | 'smtp' | 'mailpit' | 'mock';
  messageId: string | null;
  delivered: boolean;
  deduplicated?: boolean;
}

/**
 * Integration boundary for Sadar's `integrations/notifications` email/SMS delivery adapters.
 * Never logs plaintext OTP codes or temporary tokens.
 */
export interface NotificationDispatcherPort {
  isConfigured(): boolean;
  sendCustomerRecoveryOtp(params: {
    email: string;
    mobile: string;
    channel: 'email' | 'mobile';
    otpCode: string;
    expiresInMinutes: number;
  }): Promise<void>;
  sendCustomerContactVerification(params: {
    email: string;
    mobile: string;
    otpCode: string;
    expiresInMinutes: number;
  }): Promise<void>;
  sendAdminRecoveryNotice(params: {
    adminId: string;
    email: string;
    recoveryToken: string;
    expiresInMinutes: number;
  }): Promise<void>;
  sendAdminStaffInvite(params: {
    staffId: string;
    name: string;
    email: string;
    role: Exclude<AdminRole, 'OWNER'>;
    inviteToken: string;
    expiresInMinutes: number;
  }): Promise<void>;
  sendDeliveryOtp?(params: {
    orderId: string;
    orderNumber: string;
    customerName: string;
    mobile: string;
    otpCode: string;
    expiresInMinutes: number;
  }): Promise<void>;
  sendDeliveryConfirmedNotice?(params: {
    orderId: string;
    orderNumber: string;
    customerName: string;
    mobile: string;
    verifiedAtIst: string;
  }): Promise<void>;
  sendOrderConfirmedNotice?(params: {
    orderId: string;
    orderNumber: string;
    customerId: string;
    invoiceNumber: string | null;
    amountPaise: number;
    idempotencyKey?: string;
  }): Promise<{ providerRef?: string | null } | void>;
  sendOrderRefundRequiredNotice?(params: {
    orderId: string;
    orderNumber: string;
    customerId: string;
    gatewayOrderRef: string;
    cfPaymentId: string | null;
    reason: string;
    duplicatePayment?: boolean;
    idempotencyKey?: string;
  }): Promise<{ providerRef?: string | null } | void>;
  sendTransactionalEmail?(payload: TransactionalEmailPayload): Promise<TransactionalEmailResult>;
}

export interface AuthModuleDependencies {
  identityProvider: IdentityProviderPort;
  customers: CustomerRepositoryPort;
  adminStaff: AdminStaffRepositoryPort;
  sessions: SessionRepositoryPort;
  otpChallenges: OtpChallengeRepositoryPort;
  adminAuditLogs: AdminAuditLogRepositoryPort;
  notifications: NotificationDispatcherPort;
}

function unconfiguredAuthError(): ServiceUnavailableError {
  return new ServiceUnavailableError(
    'Supabase database and authentication integration are not configured yet.',
    'AUTH_SERVICE_UNCONFIGURED'
  );
}

function unconfiguredNotificationsError(): ServiceUnavailableError {
  return new ServiceUnavailableError(
    'Notification provider integration (integrations/notifications) is not configured yet.',
    'NOTIFICATIONS_NOT_CONFIGURED'
  );
}

export function createUnconfiguredNotificationDispatcher(): NotificationDispatcherPort {
  return {
    isConfigured: () => false,
    sendCustomerRecoveryOtp: async () => {
      throw unconfiguredNotificationsError();
    },
    sendCustomerContactVerification: async () => {
      throw unconfiguredNotificationsError();
    },
    sendAdminRecoveryNotice: async () => {
      throw unconfiguredNotificationsError();
    },
    sendAdminStaffInvite: async () => {
      throw unconfiguredNotificationsError();
    },
    sendDeliveryOtp: async () => {
      throw unconfiguredNotificationsError();
    },
    sendDeliveryConfirmedNotice: async () => {
      throw unconfiguredNotificationsError();
    },
    sendTransactionalEmail: async () => {
      throw new ServiceUnavailableError(
        'Resend transactional email provider is not configured yet.',
        'NOTIFICATION_SERVICE_UNCONFIGURED'
      );
    },
  };
}

/**
 * Creates fail-closed auth dependency ports when Supabase credentials/migrations are absent.
 * Never returns mock data or fake authentication in runtime code.
 */
export function createUnconfiguredAuthDependencies(): AuthModuleDependencies {
  return {
    identityProvider: {
      isConfigured: () => false,
      signInWithPassword: async () => {
        throw unconfiguredAuthError();
      },
      createUser: async () => {
        throw unconfiguredAuthError();
      },
      updatePassword: async () => {
        throw unconfiguredAuthError();
      },
      deleteUser: async () => {
        throw unconfiguredAuthError();
      },
    },
    customers: {
      findById: async () => {
        throw unconfiguredAuthError();
      },
      findByEmail: async () => {
        throw unconfiguredAuthError();
      },
      findByMobile: async () => {
        throw unconfiguredAuthError();
      },
      createCustomer: async () => {
        throw unconfiguredAuthError();
      },
      updateProfile: async () => {
        throw unconfiguredAuthError();
      },
      recordFailedLogin: async () => {
        throw unconfiguredAuthError();
      },
      resetFailedLogin: async () => {
        throw unconfiguredAuthError();
      },
      markContactVerified: async () => {
        throw unconfiguredAuthError();
      },
    },
    adminStaff: {
      findById: async () => {
        throw unconfiguredAuthError();
      },
      findByEmail: async () => {
        throw unconfiguredAuthError();
      },
      findByIdentifier: async () => {
        throw unconfiguredAuthError();
      },
      listAllStaff: async () => {
        throw unconfiguredAuthError();
      },
      createStaff: async () => {
        throw unconfiguredAuthError();
      },
      setStaffActive: async () => {
        throw unconfiguredAuthError();
      },
      setStaffRole: async () => {
        throw unconfiguredAuthError();
      },
      recordFailedLogin: async () => {
        throw unconfiguredAuthError();
      },
      resetFailedLogin: async () => {
        throw unconfiguredAuthError();
      },
      touchLastActive: async () => {
        throw unconfiguredAuthError();
      },
    },
    sessions: {
      createSession: async () => {
        throw unconfiguredAuthError();
      },
      findActiveSessionByTokenHash: async () => {
        throw unconfiguredAuthError();
      },
      revokeSessionById: async () => {
        throw unconfiguredAuthError();
      },
      revokeAllForPrincipal: async () => {
        throw unconfiguredAuthError();
      },
    },
    otpChallenges: {
      createChallenge: async () => {
        throw unconfiguredAuthError();
      },
      findLatestActiveChallenge: async () => {
        throw unconfiguredAuthError();
      },
      incrementAttempts: async () => {
        throw unconfiguredAuthError();
      },
      consumeChallenge: async () => {
        throw unconfiguredAuthError();
      },
      invalidateActiveChallenges: async () => {
        throw unconfiguredAuthError();
      },
    },
    adminAuditLogs: {
      appendLog: async () => {
        throw unconfiguredAuthError();
      },
      listRecentLogs: async () => {
        throw unconfiguredAuthError();
      },
    },
    notifications: createUnconfiguredNotificationDispatcher(),
  };
}

/**
 * Resolves live Supabase repositories when configured or explicit test/integration overrides.
 * If runtime secrets are missing (e.g. production without AUTH_COOKIE_SECRET / OTP_HASH_SECRET),
 * fails closed with unconfigured adapters.
 */
export function resolveAuthDependencies(
  env: AppEnv,
  overrides: Partial<AuthModuleDependencies> = {}
): AuthModuleDependencies {
  const clients = env.auth.secretsConfigured ? createSupabaseClients(env) : null;

  const baseDeps: AuthModuleDependencies = clients
    ? {
        identityProvider: new SupabaseIdentityProvider(clients),
        customers: new SupabaseCustomerRepository(clients.adminClient),
        adminStaff: new SupabaseAdminStaffRepository(clients.adminClient),
        sessions: new SupabaseSessionRepository(clients.adminClient),
        otpChallenges: new SupabaseOtpChallengeRepository(clients.adminClient),
        adminAuditLogs: new SupabaseAdminAuditLogRepository(clients.adminClient),
        notifications: createUnconfiguredNotificationDispatcher(),
      }
    : createUnconfiguredAuthDependencies();

  return {
    identityProvider: overrides.identityProvider ?? baseDeps.identityProvider,
    customers: overrides.customers ?? baseDeps.customers,
    adminStaff: overrides.adminStaff ?? baseDeps.adminStaff,
    sessions: overrides.sessions ?? baseDeps.sessions,
    otpChallenges: overrides.otpChallenges ?? baseDeps.otpChallenges,
    adminAuditLogs: overrides.adminAuditLogs ?? baseDeps.adminAuditLogs,
    notifications: overrides.notifications ?? baseDeps.notifications,
  };
}
