import { z } from 'zod';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const INDIAN_OR_E164_MOBILE_RE = /^(?:\+?91)?[6-9]\d{9}$|^\+[1-9]\d{7,14}$/;
const INVITABLE_STAFF_ROLES = [
  'MANAGER',
  'INVENTORY_STAFF',
  'ORDER_STAFF',
  'CONTENT_STAFF',
  'CUSTOMER_SUPPORT',
] as const;

export function normalizeEmail(value: string): string {
  return value.trim().toLowerCase();
}

export function isEmailInput(value: string): boolean {
  return EMAIL_RE.test(normalizeEmail(value));
}

/**
 * Normalizes mobile phone numbers to canonical E.164 format (+91XXXXXXXXXX for Indian 10-digit numbers).
 * Returns null if the input does not satisfy supported mobile patterns.
 */
export function normalizeMobile(value: string): string | null {
  const compact = value.trim().replace(/[\s()-]/g, '');
  if (!INDIAN_OR_E164_MOBILE_RE.test(compact)) {
    return null;
  }

  if (/^[6-9]\d{9}$/.test(compact)) {
    return `+91${compact}`;
  }
  if (/^91[6-9]\d{9}$/.test(compact)) {
    return `+${compact}`;
  }
  return compact.startsWith('+') ? compact : `+${compact}`;
}

export function normalizeCustomerIdentifier(
  rawIdentifier: string
): { kind: 'email'; normalized: string } | { kind: 'mobile'; normalized: string } | null {
  const trimmed = rawIdentifier.trim();
  if (isEmailInput(trimmed)) {
    return { kind: 'email', normalized: normalizeEmail(trimmed) };
  }
  const mobile = normalizeMobile(trimmed);
  if (mobile) {
    return { kind: 'mobile', normalized: mobile };
  }
  return null;
}

/**
 * Evaluates password complexity without mutating or logging secret input.
 */
export function meetsPasswordComplexity(password: string, minLength: number): boolean {
  if (password.length < minLength) return false;
  if (!/[A-Z]/.test(password)) return false;
  if (!/[a-z]/.test(password)) return false;
  if (!/\d/.test(password)) return false;
  if (!/[^A-Za-z0-9\s]/.test(password)) return false;
  return true;
}

export const CustomerRegisterBodySchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(2, 'Full name must be at least 2 characters.')
    .max(100, 'Full name cannot exceed 100 characters.'),
  email: z
    .string()
    .trim()
    .email('Please provide a valid email address.')
    .transform((val) => normalizeEmail(val)),
  mobile: z
    .string()
    .trim()
    .refine((val) => normalizeMobile(val) !== null, {
      message: 'Please provide a valid mobile number.',
    })
    .transform((val) => normalizeMobile(val) as string),
  password: z
    .string()
    .max(128, 'Password cannot exceed 128 characters.')
    .refine((val) => meetsPasswordComplexity(val, 8), {
      message:
        'Password must be at least 8 characters and include uppercase, lowercase, number, and special character.',
    }),
  acceptedTerms: z.literal(true, {
    errorMap: () => ({ message: 'You must accept Terms of Service and Privacy Policy.' }),
  }),
});

export const CustomerLoginBodySchema = z.object({
  identifier: z
    .string()
    .trim()
    .min(3, 'Email or mobile identifier is required.')
    .max(160)
    .refine((val) => normalizeCustomerIdentifier(val) !== null, {
      message: 'Identifier must be a valid email address or mobile number.',
    }),
  password: z.string().min(1, 'Password is required.').max(128),
});

export const CustomerRecoveryRequestBodySchema = z.object({
  identifier: z
    .string()
    .trim()
    .min(3, 'Email or mobile identifier is required.')
    .max(160)
    .refine((val) => normalizeCustomerIdentifier(val) !== null, {
      message: 'Identifier must be a valid email address or mobile number.',
    }),
});

export const CustomerPasswordResetBodySchema = z.object({
  identifier: z
    .string()
    .trim()
    .min(3, 'Email or mobile identifier is required.')
    .max(160)
    .refine((val) => normalizeCustomerIdentifier(val) !== null, {
      message: 'Identifier must be a valid email address or mobile number.',
    }),
  verificationCode: z.string().trim().min(4, 'Verification code is required.').max(32),
  newPassword: z
    .string()
    .max(128)
    .refine((val) => meetsPasswordComplexity(val, 8), {
      message:
        'New password must be at least 8 characters and include uppercase, lowercase, number, and special character.',
    }),
});

export const CustomerVerifyContactBodySchema = z.object({
  identifier: z
    .string()
    .trim()
    .min(3)
    .max(160)
    .refine((val) => normalizeCustomerIdentifier(val) !== null, {
      message: 'Identifier must be a valid email address or mobile number.',
    }),
  verificationCode: z.string().trim().min(4).max(32),
});

export const AdminLoginBodySchema = z.object({
  identifier: z.string().trim().min(2, 'Admin ID or email is required.').max(160),
  password: z.string().min(1, 'Password is required.').max(128),
});

export const AdminRecoveryRequestBodySchema = z.object({
  identifier: z.string().trim().min(2, 'Admin ID or email is required.').max(160),
});

export const AdminPasswordResetBodySchema = z.object({
  identifier: z.string().trim().min(2, 'Admin ID or email is required.').max(160),
  recoveryToken: z.string().trim().min(4, 'Recovery token is required.').max(64),
  newPassword: z
    .string()
    .max(128)
    .refine((val) => meetsPasswordComplexity(val, 10), {
      message:
        'Admin password must be at least 10 characters and include uppercase, lowercase, number, and special character.',
    }),
});

export const AdminStaffInviteBodySchema = z.object({
  name: z.string().trim().min(2, 'Staff name must be at least 2 characters.').max(100),
  email: z
    .string()
    .trim()
    .email('Please provide a valid staff email address.')
    .transform((val) => normalizeEmail(val)),
  role: z.enum(INVITABLE_STAFF_ROLES, {
    errorMap: () => ({
      message:
        'Invited role must be MANAGER, INVENTORY_STAFF, ORDER_STAFF, or CONTENT_STAFF.',
    }),
  }),
});

export const AdminStaffStatusUpdateBodySchema = z.object({
  active: z.boolean(),
});

export const AdminStaffStatusParamsSchema = z.object({
  staffId: z.string().trim().min(2).max(120),
});

export const AdminStaffAcceptInviteBodySchema = z.object({
  email: z
    .string()
    .trim()
    .email('Please provide a valid staff email address.')
    .transform((val) => normalizeEmail(val)),
  inviteToken: z.string().trim().min(8, 'Invitation token is required.').max(128),
  newPassword: z
    .string()
    .max(128)
    .refine((val) => meetsPasswordComplexity(val, 10), {
      message:
        'Admin password must be at least 10 characters and include uppercase, lowercase, number, and special character.',
    }),
});

export const ALL_ADMIN_ROLES = [
  'OWNER',
  'MANAGER',
  'INVENTORY_STAFF',
  'ORDER_STAFF',
  'CONTENT_STAFF',
  'CUSTOMER_SUPPORT',
] as const;

export const AdminStaffRoleUpdateBodySchema = z.object({
  role: z.enum(ALL_ADMIN_ROLES, {
    errorMap: () => ({
      message:
        'Role must be OWNER, MANAGER, INVENTORY_STAFF, ORDER_STAFF, or CONTENT_STAFF.',
    }),
  }),
});
