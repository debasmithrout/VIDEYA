import { z } from 'zod';
import { normalizeEmail, normalizeMobile } from '../auth/validators.js';

function isSafeHttpsUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export const UpdateCustomerProfileBodySchema = z
  .object({
    fullName: z
      .string()
      .trim()
      .min(2, 'Full name must be at least 2 characters.')
      .max(100, 'Full name cannot exceed 100 characters.')
      .optional(),
    mobile: z
      .string()
      .trim()
      .refine((val) => normalizeMobile(val) !== null, {
        message: 'Please provide a valid mobile number.',
      })
      .transform((val) => normalizeMobile(val) as string)
      .optional(),
    email: z
      .string()
      .trim()
      .email('Please provide a valid email address.')
      .transform((val) => normalizeEmail(val))
      .optional(),
    avatarUrl: z
      .union([
        z.null(),
        z
          .string()
          .trim()
          .max(512, 'Avatar URL is too long.')
          .refine(isSafeHttpsUrl, {
            message: 'Avatar URL must use https:// protocol.',
          }),
      ])
      .optional(),
  })
  .strict()
  .refine(
    (data) =>
      data.fullName !== undefined ||
      data.mobile !== undefined ||
      data.email !== undefined ||
      data.avatarUrl !== undefined,
    { message: 'At least one permitted profile field must be provided for update.' }
  );

export type UpdateCustomerProfileInput = z.infer<typeof UpdateCustomerProfileBodySchema>;
