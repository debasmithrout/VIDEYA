export type AuthGatewayMode =
  | 'customer-login'
  | 'customer-register'
  | 'customer-forgot'
  | 'admin-gateway';

export type PasswordStrengthLevel = 'Weak' | 'Fair' | 'Good' | 'Strong';

export interface PasswordRequirementItem {
  id: 'min_length' | 'uppercase' | 'lowercase' | 'number' | 'special';
  label: string;
  met: boolean;
}

export interface PasswordStrengthResult {
  level: PasswordStrengthLevel;
  score: number;
  metCount: number;
  requirements: PasswordRequirementItem[];
  isValidPolicy: boolean;
}

export interface CustomerUser {
  id: string;
  fullName: string;
  email: string;
  mobile: string;
  emailVerified: boolean;
  mobileVerified: boolean;
  role: 'customer';
}

export interface CustomerLoginPayload {
  identifier: string;
  password: string;
}

export interface CustomerRegisterPayload {
  fullName: string;
  email: string;
  mobile: string;
  password: string;
  acceptedTerms: boolean;
}

export interface PasswordRecoveryRequestPayload {
  identifier: string;
}

export interface PasswordResetVerifyPayload {
  identifier: string;
  verificationCode: string;
  newPassword: string;
}

export interface AuthSessionResponse {
  user: CustomerUser;
  expiresAt?: string;
}

export interface AdminGatewayLoginPayload {
  adminIdentifier: string;
  password: string;
}

export interface AdminGatewayAuthResponse {
  adminId: string;
  name: string;
  email: string;
  role: 'OWNER' | 'MANAGER' | 'INVENTORY_STAFF' | 'ORDER_STAFF' | 'CONTENT_STAFF';
  redirectPath?: string;
}
