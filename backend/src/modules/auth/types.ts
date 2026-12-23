export type PrincipalType = 'customer' | 'admin';

export interface CustomerUser {
  id: string;
  fullName: string;
  email: string;
  mobile: string;
  emailVerified: boolean;
  mobileVerified: boolean;
  role: 'customer';
}

export interface CustomerRecord extends CustomerUser {
  authUserId: string;
  avatarUrl: string | null;
  status?: 'active' | 'suspended';
  acceptedTermsAt: string;
  failedLoginAttempts: number;
  lockedUntil: string | null;
  createdAt: string;
  updatedAt: string;
}

export type AdminRole =
  | 'OWNER'
  | 'MANAGER'
  | 'INVENTORY_STAFF'
  | 'ORDER_STAFF'
  | 'CONTENT_STAFF'
  | 'CUSTOMER_SUPPORT';

export type AdminPermission =
  | 'dashboard:view'
  | 'orders:read'
  | 'orders:write'
  | 'products:read'
  | 'products:write'
  | 'products:cost_read'
  | 'inventory:read'
  | 'inventory:write'
  | 'preorders:read'
  | 'preorders:write'
  | 'collections:read'
  | 'collections:write'
  | 'homepage:read'
  | 'homepage:write'
  | 'customers:read'
  | 'discounts:read'
  | 'discounts:write'
  | 'shipping:read'
  | 'shipping:write'
  | 'returns:read'
  | 'returns:write'
  | 'reviews:read'
  | 'reviews:moderate'
  | 'reviews:respond'
  | 'reviews:customer_pii'
  | 'reviews:analytics'
  | 'reviews:permissions_manage'
  | 'analytics:read'
  | 'analytics:financial_details'
  | 'finance:read'
  | 'finance:export'
  | 'staff:read'
  | 'staff:write'
  | 'logs:read'
  | 'settings:read'
  | 'settings:write'
  | 'support:read'
  | 'support:write';

export interface AdminStaffRecord {
  id: string;
  authUserId: string;
  name: string;
  email: string;
  role: AdminRole;
  active: boolean;
  mfaEnabled: boolean;
  failedLoginAttempts: number;
  lockedUntil: string | null;
  lastActiveAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AdminSessionPayload {
  adminId: string;
  name: string;
  email: string;
  role: AdminRole;
  redirectPath?: string;
  expiresAt: string;
}

export interface SessionRecord {
  id: string;
  principalType: PrincipalType;
  principalId: string;
  authUserId: string;
  tokenHash: string;
  ipHash: string | null;
  userAgentHash: string | null;
  expiresAt: string;
  revokedAt: string | null;
  createdAt: string;
}

export type OtpPurpose =
  | 'customer_recovery'
  | 'contact_verify'
  | 'admin_recovery'
  | 'staff_invite';

export interface OtpChallengeRecord {
  id: string;
  purpose: OtpPurpose;
  identifierHash: string;
  principalId: string;
  codeHash: string;
  attempts: number;
  maxAttempts: number;
  expiresAt: string;
  consumedAt: string | null;
  createdAt: string;
}

export interface AdminAuditLogEntry {
  id: string;
  adminId: string;
  adminName: string;
  adminRole: AdminRole;
  action: string;
  resourceType: string;
  resourceLabel: string;
  beforeValue?: unknown;
  afterValue?: unknown;
  metadataJson?: Record<string, unknown>;
  createdAt: string;
}
