import type { AdminRole } from '@/types/admin';

export type AdminAuthStatus =
  | 'authenticated'
  | 'dev_fixture_preview'
  | 'unauthenticated'
  | 'rate_limited'
  | 'unavailable';

export type AdminLoginViewMode = 'login' | 'recovery';

export interface AdminLoginPayload {
  identifier: string;
  password: string;
}

export interface AdminSessionPayload {
  adminId: string;
  name: string;
  email: string;
  role: AdminRole;
  expiresAt?: string;
}

export interface AdminRecoveryRequestPayload {
  identifier: string;
}

export interface AdminRecoveryResetPayload {
  identifier: string;
  recoveryToken: string;
  newPassword: string;
}
