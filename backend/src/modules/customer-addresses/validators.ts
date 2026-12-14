import { z } from 'zod';
import { normalizeMobile } from '../auth/validators.js';

const INDIAN_PIN_CODE_RE = /^[1-9]\d{5}$/;

export const AddressTypeSchema = z.enum(['Home', 'Work', 'Other']);

const MapCoordinatesSchema = z
  .object({
    lat: z.number().finite().min(-90).max(90),
    lng: z.number().finite().min(-180).max(180),
  })
  .strict();

export const CreateAddressBodySchema = z
  .object({
    fullName: z
      .string()
      .trim()
      .min(2, 'Recipient full name must be at least 2 characters.')
      .max(100),
    mobileNumber: z
      .string()
      .trim()
      .refine((val) => normalizeMobile(val) !== null, {
        message: 'Enter a valid mobile number for courier contact.',
      })
      .transform((val) => normalizeMobile(val) as string),
    houseFlatNumber: z
      .string()
      .trim()
      .min(1, 'House / Flat / Building number is required.')
      .max(120),
    streetArea: z
      .string()
      .trim()
      .min(2, 'Street / Area / Locality is required.')
      .max(180),
    landmark: z.string().trim().max(150).optional(),
    city: z.string().trim().min(2, 'City is required.').max(80),
    state: z.string().trim().min(2, 'State is required.').max(80),
    pinCode: z
      .string()
      .trim()
      .regex(INDIAN_PIN_CODE_RE, 'Enter a valid 6-digit Indian PIN code (e.g. 400001).'),
    country: z.string().trim().min(2).max(60).default('India'),
    addressType: AddressTypeSchema.default('Home'),
    isDefault: z.boolean().default(false),
    mapCoordinates: z.union([MapCoordinatesSchema, z.null()]).optional(),
    selectedLocationLabel: z.union([z.string().trim().max(200), z.null()]).optional(),
  })
  .strict();

export const UpdateAddressBodySchema = z
  .object({
    fullName: z.string().trim().min(2).max(100).optional(),
    mobileNumber: z
      .string()
      .trim()
      .refine((val) => normalizeMobile(val) !== null, {
        message: 'Enter a valid mobile number for courier contact.',
      })
      .transform((val) => normalizeMobile(val) as string)
      .optional(),
    houseFlatNumber: z.string().trim().min(1).max(120).optional(),
    streetArea: z.string().trim().min(2).max(180).optional(),
    landmark: z.string().trim().max(150).optional(),
    city: z.string().trim().min(2).max(80).optional(),
    state: z.string().trim().min(2).max(80).optional(),
    pinCode: z
      .string()
      .trim()
      .regex(INDIAN_PIN_CODE_RE, 'Enter a valid 6-digit Indian PIN code (e.g. 400001).')
      .optional(),
    country: z.string().trim().min(2).max(60).optional(),
    addressType: AddressTypeSchema.optional(),
    isDefault: z.boolean().optional(),
    mapCoordinates: z.union([MapCoordinatesSchema, z.null()]).optional(),
    selectedLocationLabel: z.union([z.string().trim().max(200), z.null()]).optional(),
  })
  .strict()
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one address field must be provided for update.',
  });

export const AddressIdParamsSchema = z.object({
  addressId: z.string().trim().min(1).max(120),
});

export type CreateAddressInput = z.infer<typeof CreateAddressBodySchema>;
export type UpdateAddressInput = z.infer<typeof UpdateAddressBodySchema>;
