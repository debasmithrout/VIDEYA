import { ApiClientError, apiClient } from '@/lib/apiClient';
import type {
  AdminGatewayAuthResponse,
  AdminGatewayLoginPayload,
  AuthSessionResponse,
  CustomerLoginPayload,
  CustomerRegisterPayload,
  PasswordRecoveryRequestPayload,
  PasswordResetVerifyPayload,
  PasswordStrengthLevel,
  PasswordStrengthResult,
} from '@/types/auth';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MOBILE_PATTERN = /^(?:\+?91[\s-]?)?[6-9]\d{9}$|^\+[1-9]\d{7,14}$/;

/**
 * Pure in-memory password policy evaluator for live UI feedback.
 * Backend authentication service performs authoritative validation and hashing.
 */
export function evaluatePasswordStrength(password: string): PasswordStrengthResult {
  const requirements: PasswordStrengthResult['requirements'] = [
    {
      id: 'min_length',
      label: 'Minimum 8 characters',
      met: password.length >= 8,
    },
    {
      id: 'uppercase',
      label: 'At least one uppercase letter (A–Z)',
      met: /[A-Z]/.test(password),
    },
    {
      id: 'lowercase',
      label: 'At least one lowercase letter (a–z)',
      met: /[a-z]/.test(password),
    },
    {
      id: 'number',
      label: 'At least one number (0–9)',
      met: /\d/.test(password),
    },
    {
      id: 'special',
      label: 'At least one special character (!@#$%^&*)',
      met: /[^A-Za-z0-9\s]/.test(password),
    },
  ];

  const metCount = requirements.filter((item) => item.met).length;
  const hasExtendedLength = password.length >= 12;

  let level: PasswordStrengthLevel = 'Weak';
  let score = 1;

  if (password.length === 0 || metCount <= 2) {
    level = 'Weak';
    score = password.length === 0 ? 0 : 1;
  } else if (metCount <= 4) {
    level = 'Fair';
    score = 2;
  } else if (!hasExtendedLength) {
    level = 'Good';
    score = 3;
  } else {
    level = 'Strong';
    score = 4;
  }

  return {
    level,
    score,
    metCount,
    requirements,
    isValidPolicy: metCount === requirements.length,
  };
}

export function isValidEmail(value: string): boolean {
  return EMAIL_PATTERN.test(value.trim());
}

export function isValidMobile(value: string): boolean {
  const compact = value.trim().replace(/[\s()-]/g, '');
  return MOBILE_PATTERN.test(compact);
}

export function isValidEmailOrMobile(value: string): boolean {
  return isValidEmail(value) || isValidMobile(value);
}

export function getAdminPortalLoginUrl(): string {
  const configured = import.meta.env.VITE_ADMIN_APP_URL?.trim();
  if (configured && configured.length > 0) {
    const clean = configured.replace(/\/+$/, '');
    return clean.endsWith('/login') ? clean : `${clean}/login`;
  }
  return import.meta.env.DEV ? 'http://localhost:5174/login' : '/admin/login';
}

export function formatAuthError(error: unknown, endpointLabel: string): string {
  if (error instanceof ApiClientError) {
    if (error.status === 0 || error.code === 'NETWORK_UNREACHABLE' || error.code === 'REQUEST_TIMEOUT') {
      return `Authentication service is currently unreachable (${endpointLabel}). Start or deploy the VIDEYA backend authentication API to verify credentials.`;
    }
    if (error.status === 401) {
      return error.message || 'Invalid credentials. Please verify your email/mobile and password.';
    }
    if (error.status === 403) {
      return error.message || 'Access denied. Backend rejected this account role.';
    }
    if (error.status === 429) {
      return error.message || 'Too many authentication attempts. Please wait before trying again.';
    }
    return error.message;
  }
  return error instanceof Error ? error.message : 'Unable to reach authentication service.';
}

export async function loginCustomer(payload: CustomerLoginPayload): Promise<AuthSessionResponse> {
  const res = await apiClient.post<AuthSessionResponse>(
    '/auth/login',
    {
      identifier: payload.identifier.trim(),
      password: payload.password,
    },
    { credentials: 'include' }
  );
  return res.data;
}

export async function registerCustomer(
  payload: CustomerRegisterPayload
): Promise<AuthSessionResponse & { verificationRequired?: boolean }> {
  const res = await apiClient.post<AuthSessionResponse & { verificationRequired?: boolean }>(
    '/auth/register',
    {
      fullName: payload.fullName.trim(),
      email: payload.email.trim().toLowerCase(),
      mobile: payload.mobile.trim(),
      password: payload.password,
      acceptedTerms: payload.acceptedTerms,
    },
    { credentials: 'include' }
  );
  return res.data;
}

export async function fetchCustomerSession(): Promise<AuthSessionResponse | null> {
  try {
    const res = await apiClient.get<AuthSessionResponse>('/auth/session', {
      credentials: 'include',
      timeoutMs: 2000,
    });
    return res.data;
  } catch {
    return null;
  }
}

export async function logoutCustomer(): Promise<void> {
  await apiClient.post<null>('/auth/logout', {}, { credentials: 'include' });
}

export async function requestPasswordRecovery(
  payload: PasswordRecoveryRequestPayload
): Promise<{ message: string; channelHint?: string }> {
  const res = await apiClient.post<{ message: string; channelHint?: string }>(
    '/auth/forgot-password',
    { identifier: payload.identifier.trim() }
  );
  return res.data;
}

export async function resetPasswordWithOtp(
  payload: PasswordResetVerifyPayload
): Promise<{ message: string }> {
  const res = await apiClient.post<{ message: string }>('/auth/reset-password', {
    identifier: payload.identifier.trim(),
    verificationCode: payload.verificationCode.trim(),
    newPassword: payload.newPassword,
  });
  return res.data;
}

export interface VerifyContactOtpPayload {
  identifier: string;
  verificationCode: string;
}

export interface VerifyContactOtpResponse {
  verified: boolean;
  emailVerified: boolean;
  mobileVerified: boolean;
  message: string;
}

/**
 * Verifies a customer's registered email or mobile OTP against backend POST /api/v1/auth/verify-contact.
 */
export async function verifyContactOtp(
  payload: VerifyContactOtpPayload
): Promise<VerifyContactOtpResponse> {
  const res = await apiClient.post<VerifyContactOtpResponse>('/auth/verify-contact', {
    identifier: payload.identifier.trim(),
    verificationCode: payload.verificationCode.trim(),
  });
  return res.data;
}

/**
 * Calls backend Admin authentication strictly for server-side role verification.
 * Selecting the Admin mode in UI does NOT grant access without verified backend response.
 */
export async function loginAdminFromGateway(
  payload: AdminGatewayLoginPayload
): Promise<AdminGatewayAuthResponse> {
  const res = await apiClient.post<AdminGatewayAuthResponse>(
    '/admin/auth/login',
    {
      identifier: payload.adminIdentifier.trim(),
      password: payload.password,
    },
    { credentials: 'include' }
  );
  return res.data;
}
