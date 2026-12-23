import type { SupabaseClient } from '@supabase/supabase-js';
import type { SupabaseClients } from '../../config/supabase.js';
import {
  ConflictError,
  InternalServerError,
  ServiceUnavailableError,
  UnprocessableEntityError,
} from '../../utils/errors.js';
import type {
  AdminAuditLogRepositoryPort,
  AdminStaffRepositoryPort,
  AppendAdminAuditLogInput,
  CreateCustomerInput,
  CreateInvitedStaffInput,
  CreateOtpChallengeInput,
  CreateSessionInput,
  CustomerRepositoryPort,
  IdentityCreateUserInput,
  IdentityProviderPort,
  IdentitySignInResult,
  OtpChallengeRepositoryPort,
  SessionRepositoryPort,
  UpdateCustomerProfilePatch,
} from './ports.js';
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

interface DbCustomerRow {
  id: string;
  auth_user_id: string;
  full_name: string;
  email: string;
  mobile: string;
  avatar_url?: string | null;
  status?: 'active' | 'suspended' | null;
  email_verified: boolean;
  mobile_verified: boolean;
  accepted_terms_at: string;
  failed_login_attempts: number;
  locked_until: string | null;
  created_at: string;
  updated_at: string;
}

interface DbAdminStaffRow {
  id: string;
  auth_user_id: string;
  name: string;
  email: string;
  role: AdminRole;
  active: boolean;
  mfa_enabled: boolean;
  failed_login_attempts: number;
  locked_until: string | null;
  last_active_at: string | null;
  created_at: string;
  updated_at: string;
}

interface DbSessionRow {
  id: string;
  principal_type: PrincipalType;
  principal_id: string;
  auth_user_id: string;
  token_hash: string;
  ip_hash: string | null;
  user_agent_hash: string | null;
  expires_at: string;
  revoked_at: string | null;
  created_at: string;
}

interface DbOtpChallengeRow {
  id: string;
  purpose: OtpPurpose;
  identifier_hash: string;
  principal_id: string;
  code_hash: string;
  attempts: number;
  max_attempts: number;
  expires_at: string;
  consumed_at: string | null;
  created_at: string;
}

interface DbAdminAuditLogRow {
  id: string;
  admin_id: string;
  admin_name: string;
  admin_role: AdminRole;
  action: string;
  resource_type: string;
  resource_label: string;
  before_value: unknown;
  after_value: unknown;
  metadata_json: Record<string, unknown> | null;
  created_at: string;
}

function mapCustomerRow(row: DbCustomerRow): CustomerRecord {
  return {
    id: row.id,
    authUserId: row.auth_user_id,
    fullName: row.full_name,
    email: row.email,
    mobile: row.mobile,
    avatarUrl: row.avatar_url ?? null,
    status: row.status === 'suspended' ? 'suspended' : 'active',
    emailVerified: row.email_verified,
    mobileVerified: row.mobile_verified,
    role: 'customer',
    acceptedTermsAt: row.accepted_terms_at,
    failedLoginAttempts: row.failed_login_attempts ?? 0,
    lockedUntil: row.locked_until ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapAdminStaffRow(row: DbAdminStaffRow): AdminStaffRecord {
  return {
    id: row.id,
    authUserId: row.auth_user_id,
    name: row.name,
    email: row.email,
    role: row.role,
    active: row.active,
    mfaEnabled: row.mfa_enabled ?? false,
    failedLoginAttempts: row.failed_login_attempts ?? 0,
    lockedUntil: row.locked_until ?? null,
    lastActiveAt: row.last_active_at ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapSessionRow(row: DbSessionRow): SessionRecord {
  return {
    id: row.id,
    principalType: row.principal_type,
    principalId: row.principal_id,
    authUserId: row.auth_user_id,
    tokenHash: row.token_hash,
    ipHash: row.ip_hash,
    userAgentHash: row.user_agent_hash,
    expiresAt: row.expires_at,
    revokedAt: row.revoked_at,
    createdAt: row.created_at,
  };
}

function mapOtpRow(row: DbOtpChallengeRow): OtpChallengeRecord {
  return {
    id: row.id,
    purpose: row.purpose,
    identifierHash: row.identifier_hash,
    principalId: row.principal_id,
    codeHash: row.code_hash,
    attempts: row.attempts,
    maxAttempts: row.max_attempts,
    expiresAt: row.expires_at,
    consumedAt: row.consumed_at,
    createdAt: row.created_at,
  };
}

function mapAuditLogRow(row: DbAdminAuditLogRow): AdminAuditLogEntry {
  return {
    id: row.id,
    adminId: row.admin_id,
    adminName: row.admin_name,
    adminRole: row.admin_role,
    action: row.action,
    resourceType: row.resource_type,
    resourceLabel: row.resource_label,
    beforeValue: row.before_value ?? undefined,
    afterValue: row.after_value ?? undefined,
    metadataJson: row.metadata_json ?? undefined,
    createdAt: row.created_at,
  };
}

function isDuplicateError(message: string | undefined): boolean {
  if (!message) return false;
  return /already been registered|already exists|duplicate key/i.test(message);
}

/**
 * Supabase Auth identity adapter. Keeps all password hashing and credential storage inside Supabase Auth.
 */
export class SupabaseIdentityProvider implements IdentityProviderPort {
  constructor(private readonly clients: SupabaseClients) {}

  public isConfigured(): boolean {
    return true;
  }

  public async signInWithPassword(email: string, password: string): Promise<IdentitySignInResult> {
    const { data, error } = await this.clients.authClient.auth.signInWithPassword({
      email,
      password,
    });

    if (error || !data.user) {
      return { authenticated: false };
    }

    return {
      authenticated: true,
      authUserId: data.user.id,
    };
  }

  public async createUser(input: IdentityCreateUserInput): Promise<{ authUserId: string }> {
    const { data, error } = await this.clients.adminClient.auth.admin.createUser({
      email: input.email,
      password: input.password,
      email_confirm: true,
      app_metadata: {
        app_role: input.appRole,
      },
      user_metadata: {
        full_name: input.fullName,
      },
    });

    if (error) {
      if (isDuplicateError(error.message)) {
        throw new ConflictError(
          'An account with this email or mobile already exists.',
          'ACCOUNT_EXISTS'
        );
      }
      throw new InternalServerError('Unable to provision authentication identity.');
    }

    if (!data.user) {
      throw new InternalServerError('Supabase Auth returned an empty user record.');
    }

    return { authUserId: data.user.id };
  }

  public async updatePassword(authUserId: string, newPassword: string): Promise<void> {
    const { error } = await this.clients.adminClient.auth.admin.updateUserById(authUserId, {
      password: newPassword,
    });
    if (error) {
      throw new InternalServerError('Unable to update identity password.');
    }
  }

  public async updateEmail(authUserId: string, newEmail: string): Promise<void> {
    const { error } = await this.clients.adminClient.auth.admin.updateUserById(authUserId, {
      email: newEmail,
    });
    if (error) {
      if (isDuplicateError(error.message)) {
        throw new ConflictError('An account with this email already exists.', 'EMAIL_EXISTS');
      }
      throw new InternalServerError('Unable to update identity email.');
    }
  }

  public async deleteUser(authUserId: string): Promise<void> {
    const { error } = await this.clients.adminClient.auth.admin.deleteUser(authUserId);
    if (error) {
      throw new InternalServerError('Unable to clean up orphaned identity record.');
    }
  }
}

export class SupabaseCustomerRepository implements CustomerRepositoryPort {
  constructor(private readonly client: SupabaseClient) {}

  public async findById(id: string): Promise<CustomerRecord | null> {
    const { data, error } = await this.client
      .from('customers')
      .select('*')
      .eq('id', id)
      .maybeSingle<DbCustomerRow>();

    if (error) throw new InternalServerError('Failed to load customer record.');
    return data ? mapCustomerRow(data) : null;
  }

  public async findByEmail(email: string): Promise<CustomerRecord | null> {
    const normalized = email.trim().toLowerCase();
    const { data, error } = await this.client
      .from('customers')
      .select('*')
      .eq('email', normalized)
      .maybeSingle<DbCustomerRow>();

    if (error) throw new InternalServerError('Failed to look up customer by email.');
    return data ? mapCustomerRow(data) : null;
  }

  public async findByMobile(mobile: string): Promise<CustomerRecord | null> {
    const { data, error } = await this.client
      .from('customers')
      .select('*')
      .eq('mobile', mobile)
      .maybeSingle<DbCustomerRow>();

    if (error) throw new InternalServerError('Failed to look up customer by mobile.');
    return data ? mapCustomerRow(data) : null;
  }

  public async createCustomer(input: CreateCustomerInput): Promise<CustomerRecord> {
    const { data, error } = await this.client
      .from('customers')
      .insert({
        auth_user_id: input.authUserId,
        full_name: input.fullName,
        email: input.email,
        mobile: input.mobile,
        email_verified: false,
        mobile_verified: false,
        accepted_terms_at: input.acceptedTermsAt,
        failed_login_attempts: 0,
        locked_until: null,
      })
      .select('*')
      .single<DbCustomerRow>();

    if (error) {
      if (isDuplicateError(error.message) || error.code === '23505') {
        throw new ConflictError(
          'An account with this email or mobile already exists.',
          'ACCOUNT_EXISTS'
        );
      }
      throw new InternalServerError('Failed to create customer profile.');
    }

    return mapCustomerRow(data);
  }

  public async updateProfile(id: string, patch: UpdateCustomerProfilePatch): Promise<CustomerRecord> {
    const dbPatch: Record<string, unknown> = {
      updated_at: new Date().toISOString(),
    };
    if (patch.fullName !== undefined) dbPatch.full_name = patch.fullName;
    if (patch.mobile !== undefined) dbPatch.mobile = patch.mobile;
    if (patch.mobileVerified !== undefined) dbPatch.mobile_verified = patch.mobileVerified;
    if (patch.email !== undefined) dbPatch.email = patch.email;
    if (patch.emailVerified !== undefined) dbPatch.email_verified = patch.emailVerified;
    if (patch.avatarUrl !== undefined) dbPatch.avatar_url = patch.avatarUrl;

    const { data, error } = await this.client
      .from('customers')
      .update(dbPatch)
      .eq('id', id)
      .select('*')
      .single<DbCustomerRow>();

    if (error) {
      if (isDuplicateError(error.message) || error.code === '23505') {
        throw new ConflictError(
          'An account with this email or mobile already exists.',
          'ACCOUNT_EXISTS'
        );
      }
      throw new InternalServerError('Failed to update customer profile.');
    }

    return mapCustomerRow(data);
  }

  public async recordFailedLogin(
    id: string,
    maxAttempts: number,
    lockDurationSeconds: number
  ): Promise<{ failedLoginAttempts: number; lockedUntil: string | null }> {
    const current = await this.findById(id);
    const previousLockExpired =
      Boolean(current?.lockedUntil) && Date.parse(current!.lockedUntil!) <= Date.now();
    const baselineAttempts = previousLockExpired ? 0 : (current?.failedLoginAttempts ?? 0);
    const nextAttempts = baselineAttempts + 1;
    const lockedUntil =
      nextAttempts >= maxAttempts
        ? new Date(Date.now() + lockDurationSeconds * 1000).toISOString()
        : null;

    const { error } = await this.client
      .from('customers')
      .update({
        failed_login_attempts: nextAttempts,
        locked_until: lockedUntil,
        updated_at: new Date().toISOString(),
      })
      .eq('id', id);

    if (error) throw new InternalServerError('Failed to record failed login attempt.');
    return { failedLoginAttempts: nextAttempts, lockedUntil };
  }

  public async resetFailedLogin(id: string): Promise<void> {
    const { error } = await this.client
      .from('customers')
      .update({
        failed_login_attempts: 0,
        locked_until: null,
        updated_at: new Date().toISOString(),
      })
      .eq('id', id);

    if (error) throw new InternalServerError('Failed to reset failed login counter.');
  }

  public async markContactVerified(
    id: string,
    channel: 'email' | 'mobile'
  ): Promise<{ emailVerified: boolean; mobileVerified: boolean }> {
    const patch =
      channel === 'email'
        ? { email_verified: true, updated_at: new Date().toISOString() }
        : { mobile_verified: true, updated_at: new Date().toISOString() };

    const { data, error } = await this.client
      .from('customers')
      .update(patch)
      .eq('id', id)
      .select('email_verified, mobile_verified')
      .single<{ email_verified: boolean; mobile_verified: boolean }>();

    if (error) throw new InternalServerError('Failed to update contact verification status.');
    return {
      emailVerified: data.email_verified,
      mobileVerified: data.mobile_verified,
    };
  }
}

export class SupabaseAdminStaffRepository implements AdminStaffRepositoryPort {
  constructor(private readonly client: SupabaseClient) {}

  public async findById(adminId: string): Promise<AdminStaffRecord | null> {
    const { data, error } = await this.client
      .from('admin_staff')
      .select('*')
      .eq('id', adminId)
      .maybeSingle<DbAdminStaffRow>();

    if (error) throw new InternalServerError('Failed to load admin staff record.');
    return data ? mapAdminStaffRow(data) : null;
  }

  public async findByEmail(email: string): Promise<AdminStaffRecord | null> {
    const normalized = email.trim().toLowerCase();
    const { data, error } = await this.client
      .from('admin_staff')
      .select('*')
      .eq('email', normalized)
      .maybeSingle<DbAdminStaffRow>();

    if (error) throw new InternalServerError('Failed to look up admin staff by email.');
    return data ? mapAdminStaffRow(data) : null;
  }

  public async findByIdentifier(identifier: string): Promise<AdminStaffRecord | null> {
    const normalized = identifier.trim().toLowerCase();
    if (normalized.includes('@')) {
      return this.findByEmail(normalized);
    }
    return this.findById(identifier.trim());
  }

  public async listAllStaff(): Promise<AdminStaffRecord[]> {
    const { data, error } = await this.client
      .from('admin_staff')
      .select('*')
      .order('created_at', { ascending: false })
      .returns<DbAdminStaffRow[]>();

    if (error) throw new InternalServerError('Failed to list admin staff.');
    return (data ?? []).map(mapAdminStaffRow);
  }

  public async createStaff(input: CreateInvitedStaffInput): Promise<AdminStaffRecord> {
    const { data, error } = await this.client
      .from('admin_staff')
      .insert({
        id: input.id,
        auth_user_id: input.authUserId,
        name: input.name,
        email: input.email,
        role: input.role,
        active: input.active,
        mfa_enabled: false,
        failed_login_attempts: 0,
        locked_until: null,
      })
      .select('*')
      .single<DbAdminStaffRow>();

    if (error) {
      if (isDuplicateError(error.message) || error.code === '23505') {
        throw new ConflictError('An admin staff member with this email already exists.', 'STAFF_EXISTS');
      }
      throw new InternalServerError('Failed to create admin staff record.');
    }

    return mapAdminStaffRow(data);
  }

  public async setStaffActive(adminId: string, active: boolean): Promise<AdminStaffRecord | null> {
    const rpcRes = await this.client
      .rpc('set_admin_staff_active_atomic', {
        p_staff_id: adminId,
        p_active: active,
      })
      .maybeSingle<DbAdminStaffRow>();

    if (!rpcRes.error) {
      return rpcRes.data ? mapAdminStaffRow(rpcRes.data) : null;
    }

    const rpcCode = (rpcRes.error as { code?: string }).code ?? '';
    const rpcMsg = rpcRes.error.message ?? '';
    if (/LAST_OWNER_PROTECTED/i.test(rpcMsg)) {
      throw new ConflictError(
        'Cannot remove, demote, or deactivate the final active OWNER account.',
        'LAST_OWNER_PROTECTED'
      );
    }
    if (rpcCode === 'PGRST202' || rpcCode === '42883') {
      throw new ServiceUnavailableError(
        'Atomic final-OWNER protection RPC (set_admin_staff_active_atomic) is required and unavailable.',
        'DATABASE_PROTECTION_UNAVAILABLE'
      );
    }
    throw new InternalServerError('Failed to update admin staff status.');
  }

  public async setStaffRole(adminId: string, role: AdminRole): Promise<AdminStaffRecord | null> {
    const rpcRes = await this.client
      .rpc('set_admin_staff_role_atomic', {
        p_staff_id: adminId,
        p_role: role,
      })
      .maybeSingle<DbAdminStaffRow>();

    if (!rpcRes.error) {
      return rpcRes.data ? mapAdminStaffRow(rpcRes.data) : null;
    }

    const rpcCode = (rpcRes.error as { code?: string }).code ?? '';
    const rpcMsg = rpcRes.error.message ?? '';
    if (/LAST_OWNER_PROTECTED/i.test(rpcMsg)) {
      throw new ConflictError(
        'Cannot remove, demote, or deactivate the final active OWNER account.',
        'LAST_OWNER_PROTECTED'
      );
    }
    if (rpcCode === 'PGRST202' || rpcCode === '42883') {
      throw new ServiceUnavailableError(
        'Atomic final-OWNER protection RPC (set_admin_staff_role_atomic) is required and unavailable.',
        'DATABASE_PROTECTION_UNAVAILABLE'
      );
    }
    throw new InternalServerError('Failed to update admin staff role.');
  }

  public async recordFailedLogin(
    adminId: string,
    maxAttempts: number,
    lockDurationSeconds: number
  ): Promise<{ failedLoginAttempts: number; lockedUntil: string | null }> {
    const current = await this.findById(adminId);
    const previousLockExpired =
      Boolean(current?.lockedUntil) && Date.parse(current!.lockedUntil!) <= Date.now();
    const baselineAttempts = previousLockExpired ? 0 : (current?.failedLoginAttempts ?? 0);
    const nextAttempts = baselineAttempts + 1;
    const lockedUntil =
      nextAttempts >= maxAttempts
        ? new Date(Date.now() + lockDurationSeconds * 1000).toISOString()
        : null;

    const { error } = await this.client
      .from('admin_staff')
      .update({
        failed_login_attempts: nextAttempts,
        locked_until: lockedUntil,
        updated_at: new Date().toISOString(),
      })
      .eq('id', adminId);

    if (error) throw new InternalServerError('Failed to update admin failed login state.');
    return { failedLoginAttempts: nextAttempts, lockedUntil };
  }

  public async resetFailedLogin(adminId: string): Promise<void> {
    const { error } = await this.client
      .from('admin_staff')
      .update({
        failed_login_attempts: 0,
        locked_until: null,
        updated_at: new Date().toISOString(),
      })
      .eq('id', adminId);

    if (error) throw new InternalServerError('Failed to reset admin failed login counter.');
  }

  public async touchLastActive(adminId: string): Promise<void> {
    const now = new Date().toISOString();
    const { error } = await this.client
      .from('admin_staff')
      .update({
        last_active_at: now,
        updated_at: now,
      })
      .eq('id', adminId);

    if (error) throw new InternalServerError('Failed to update admin last active timestamp.');
  }
}

export class SupabaseSessionRepository implements SessionRepositoryPort {
  constructor(private readonly client: SupabaseClient) {}

  public async createSession(input: CreateSessionInput): Promise<SessionRecord> {
    const { data, error } = await this.client
      .from('user_sessions')
      .insert({
        principal_type: input.principalType,
        principal_id: input.principalId,
        auth_user_id: input.authUserId,
        token_hash: input.tokenHash,
        ip_hash: input.ipHash,
        user_agent_hash: input.userAgentHash,
        expires_at: input.expiresAt,
        revoked_at: null,
      })
      .select('*')
      .single<DbSessionRow>();

    if (error) throw new InternalServerError('Failed to persist user session.');
    return mapSessionRow(data);
  }

  public async findActiveSessionByTokenHash(
    tokenHash: string,
    principalType: PrincipalType
  ): Promise<SessionRecord | null> {
    const nowIso = new Date().toISOString();
    const { data, error } = await this.client
      .from('user_sessions')
      .select('*')
      .eq('token_hash', tokenHash)
      .eq('principal_type', principalType)
      .is('revoked_at', null)
      .gt('expires_at', nowIso)
      .maybeSingle<DbSessionRow>();

    if (error) throw new InternalServerError('Failed to validate session record.');
    return data ? mapSessionRow(data) : null;
  }

  public async revokeSessionById(sessionId: string): Promise<void> {
    const { error } = await this.client
      .from('user_sessions')
      .update({ revoked_at: new Date().toISOString() })
      .eq('id', sessionId)
      .is('revoked_at', null);

    if (error) throw new InternalServerError('Failed to revoke session.');
  }

  public async revokeAllForPrincipal(
    principalType: PrincipalType,
    principalId: string
  ): Promise<number> {
    const { data, error } = await this.client
      .from('user_sessions')
      .update({ revoked_at: new Date().toISOString() })
      .eq('principal_type', principalType)
      .eq('principal_id', principalId)
      .is('revoked_at', null)
      .select('id');

    if (error) throw new InternalServerError('Failed to revoke principal sessions.');
    return Array.isArray(data) ? data.length : 0;
  }
}

export class SupabaseOtpChallengeRepository implements OtpChallengeRepositoryPort {
  constructor(private readonly client: SupabaseClient) {}

  public async createChallenge(input: CreateOtpChallengeInput): Promise<OtpChallengeRecord> {
    const { data, error } = await this.client
      .from('otp_challenges')
      .insert({
        purpose: input.purpose,
        identifier_hash: input.identifierHash,
        principal_id: input.principalId,
        code_hash: input.codeHash,
        attempts: 0,
        max_attempts: input.maxAttempts,
        expires_at: input.expiresAt,
        consumed_at: null,
      })
      .select('*')
      .single<DbOtpChallengeRow>();

    if (error) throw new InternalServerError('Failed to persist OTP challenge.');
    return mapOtpRow(data);
  }

  public async findLatestActiveChallenge(
    purpose: OtpPurpose,
    identifierHash: string
  ): Promise<OtpChallengeRecord | null> {
    const nowIso = new Date().toISOString();
    const { data, error } = await this.client
      .from('otp_challenges')
      .select('*')
      .eq('purpose', purpose)
      .eq('identifier_hash', identifierHash)
      .is('consumed_at', null)
      .gt('expires_at', nowIso)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle<DbOtpChallengeRow>();

    if (error) throw new InternalServerError('Failed to query active OTP challenge.');
    return data ? mapOtpRow(data) : null;
  }

  public async incrementAttempts(challengeId: string): Promise<number> {
    const { data: current, error: loadError } = await this.client
      .from('otp_challenges')
      .select('attempts')
      .eq('id', challengeId)
      .single<{ attempts: number }>();

    if (loadError) throw new InternalServerError('Failed to read OTP attempt count.');
    const nextAttempts = current.attempts + 1;

    const { error } = await this.client
      .from('otp_challenges')
      .update({ attempts: nextAttempts })
      .eq('id', challengeId);

    if (error) throw new InternalServerError('Failed to increment OTP attempt count.');
    return nextAttempts;
  }

  public async consumeChallenge(challengeId: string): Promise<void> {
    const nowIso = new Date().toISOString();
    const { data, error } = await this.client
      .from('otp_challenges')
      .update({ consumed_at: nowIso })
      .eq('id', challengeId)
      .is('consumed_at', null)
      .gt('expires_at', nowIso)
      .select('id')
      .maybeSingle<{ id: string }>();

    if (error) throw new InternalServerError('Failed to consume OTP challenge.');
    if (!data) {
      throw new UnprocessableEntityError(
        'Verification code is invalid or has expired.',
        'INVALID_OR_EXPIRED_OTP'
      );
    }
  }

  public async invalidateActiveChallenges(
    purpose: OtpPurpose,
    identifierHash: string
  ): Promise<void> {
    const { error } = await this.client
      .from('otp_challenges')
      .update({ consumed_at: new Date().toISOString() })
      .eq('purpose', purpose)
      .eq('identifier_hash', identifierHash)
      .is('consumed_at', null);

    if (error) throw new InternalServerError('Failed to invalidate prior OTP challenges.');
  }
}

export class SupabaseAdminAuditLogRepository implements AdminAuditLogRepositoryPort {
  constructor(private readonly client: SupabaseClient) {}

  public async appendLog(input: AppendAdminAuditLogInput): Promise<AdminAuditLogEntry> {
    const { data, error } = await this.client
      .from('admin_activity_logs')
      .insert({
        admin_id: input.adminId,
        admin_name: input.adminName,
        admin_role: input.adminRole,
        action: input.action,
        resource_type: input.resourceType,
        resource_label: input.resourceLabel,
        before_value: input.beforeValue ?? null,
        after_value: input.afterValue ?? null,
        metadata_json: input.metadataJson ?? null,
      })
      .select('*')
      .single<DbAdminAuditLogRow>();

    if (error) throw new InternalServerError('Failed to record admin audit log entry.');
    return mapAuditLogRow(data);
  }

  public async listRecentLogs(limit = 50): Promise<AdminAuditLogEntry[]> {
    const bounded = Math.min(Math.max(limit, 1), 200);
    const { data, error } = await this.client
      .from('admin_activity_logs')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(bounded)
      .returns<DbAdminAuditLogRow[]>();

    if (error) throw new InternalServerError('Failed to list admin activity logs.');
    return (data ?? []).map(mapAuditLogRow);
  }
}
