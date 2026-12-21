import { z } from 'zod';

export const SUPPORT_CATEGORIES = [
  'order_issue',
  'shipping_delivery',
  'returns_refunds',
  'payment_billing',
  'sizing_product',
  'account_access',
  'general',
] as const;

export type SupportCategory = (typeof SUPPORT_CATEGORIES)[number];

const CRLF_RE = /[\r\n]/;

function singleLineString(min: number, max: number, label: string) {
  return z
    .string()
    .trim()
    .min(min, `${label} must be at least ${min} characters.`)
    .max(max, `${label} must be at most ${max} characters.`)
    .refine((v) => !CRLF_RE.test(v), `${label} must not contain line breaks.`);
}

export const CreateSupportTicketBodySchema = z.object({
  name: singleLineString(2, 100, 'Name'),
  email: z
    .string()
    .trim()
    .toLowerCase()
    .email('Please provide a valid email address.')
    .max(160)
    .refine((v) => !CRLF_RE.test(v), 'Email must not contain line breaks.'),
  category: z.enum(SUPPORT_CATEGORIES).default('general'),
  subject: singleLineString(4, 140, 'Subject'),
  message: z
    .string()
    .trim()
    .min(10, 'Message must be at least 10 characters.')
    .max(2500, 'Message must be at most 2500 characters.'),
  orderNumber: singleLineString(4, 48, 'Order number').optional().nullable(),
});

export type CreateSupportTicketInput = z.infer<typeof CreateSupportTicketBodySchema>;

export const SupportTicketResponseDataSchema = z.object({
  ticketReference: z.string(),
  category: z.enum(SUPPORT_CATEGORIES),
  acknowledgementSent: z.boolean(),
  internalAlertSent: z.boolean(),
  persisted: z.boolean(),
  message: z.string(),
});
