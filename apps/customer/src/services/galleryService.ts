import { PRODUCT_FIXTURES } from '@/data/catalogFixtures';
import { ApiClientError, apiClient } from '@/lib/apiClient';
import { isCustomerQaFixtureModeEnabled } from '@/lib/qaFixtureMode';
import type { GarmentSize } from '@/types/catalog';

export type StyleGalleryModerationStatus = 'pending' | 'approved' | 'rejected' | 'hidden';

export interface StyleGalleryItem {
  id: string;
  imageUrl: string;
  caption: string;
  customerHandle: string;
  productId: string;
  productSlug: string;
  productTitle: string;
  wornSize?: GarmentSize;
  status: StyleGalleryModerationStatus;
  featured: boolean;
  createdAt: string;
  isDevFixture?: boolean;
}

export interface StyleGalleryFetchResult {
  items: StyleGalleryItem[];
  source: 'backend_api' | 'dev_preview' | 'backend_offline';
  message?: string;
}

export interface SubmitStyleLookPayload {
  productId: string;
  caption: string;
  wornSize?: GarmentSize;
  consentGranted: boolean;
  imageFile: File | null;
}

export interface SubmitStyleLookResult {
  submitted: boolean;
  pendingBackendConnection?: boolean;
  message: string;
}

const ACCEPTED_GALLERY_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_GALLERY_IMAGE_BYTES = 5 * 1024 * 1024;

const DEV_PREVIEW_GALLERY_ITEMS: StyleGalleryItem[] =
  import.meta.env.DEV || __VIDEYA_PREVIEW_DEMO__
    ? [
        {
          id: 'gal-demo-01',
          imageUrl: '/images/runway/look-01.jpg',
          caption: 'Morning transit layering with the Kuro Merino Knit in Mumbai drizzle.',
          customerHandle: '@arjun.k',
          productId: PRODUCT_FIXTURES[0].id,
          productSlug: PRODUCT_FIXTURES[0].slug,
          productTitle: PRODUCT_FIXTURES[0].title,
          wornSize: 'M',
          status: 'approved',
          featured: true,
          createdAt: '2026-12-08T10:15:00Z',
          isDevFixture: true,
        },
        {
          id: 'gal-demo-02',
          imageUrl: '/images/runway/look-02.jpg',
          caption: 'Clean sharp drape for studio client reviews.',
          customerHandle: '@rohan.m',
          productId: PRODUCT_FIXTURES[2]?.id ?? PRODUCT_FIXTURES[0].id,
          productSlug: PRODUCT_FIXTURES[2]?.slug ?? PRODUCT_FIXTURES[0].slug,
          productTitle: PRODUCT_FIXTURES[2]?.title ?? PRODUCT_FIXTURES[0].title,
          wornSize: '32',
          status: 'approved',
          featured: true,
          createdAt: '2026-12-09T14:20:00Z',
          isDevFixture: true,
        },
        {
          id: 'gal-demo-03',
          imageUrl: '/images/runway/look-03.jpg',
          caption: '520GSM structure holds collar cleanly after full travel day.',
          customerHandle: '@kabir.s',
          productId: PRODUCT_FIXTURES[3]?.id ?? PRODUCT_FIXTURES[0].id,
          productSlug: PRODUCT_FIXTURES[3]?.slug ?? PRODUCT_FIXTURES[0].slug,
          productTitle: PRODUCT_FIXTURES[3]?.title ?? PRODUCT_FIXTURES[0].title,
          wornSize: 'L',
          status: 'approved',
          featured: false,
          createdAt: '2026-12-10T11:00:00Z',
          isDevFixture: true,
        },
      ]
    : [];

/**
 * Fetches publicly visible approved Customer Style Gallery looks.
 * Never displays pending, rejected, or hidden submissions on public storefronts.
 * Contract: GET /api/v1/gallery
 */
export async function fetchApprovedStyleGallery(ctx: {
  isDevPreview?: boolean;
} = {}): Promise<StyleGalleryFetchResult> {
  if (isCustomerQaFixtureModeEnabled() && ctx.isDevPreview) {
    return {
      items: DEV_PREVIEW_GALLERY_ITEMS.filter((i) => i.status === 'approved'),
      source: 'dev_preview',
      message: 'DEMO / MOCK PREVIEW — Community gallery moderation fixtures.',
    };
  }

  try {
    const res = await apiClient.get<{ items: StyleGalleryItem[] }>('/gallery', {
      credentials: 'omit',
      timeoutMs: 2500,
    });
    const raw = Array.isArray(res.data?.items) ? res.data.items : [];
    const approvedOnly = raw.filter((item) => item.status === 'approved');
    return { items: approvedOnly, source: 'backend_api' };
  } catch (err) {
    const msg =
      err instanceof ApiClientError && err.status !== 0
        ? err.message
        : 'Customer Style Gallery (/api/v1/gallery) is awaiting backend connection.';
    return {
      items: [],
      source: 'backend_offline',
      message: msg,
    };
  }
}

export function validateStyleGallerySubmission(payload: SubmitStyleLookPayload): string | null {
  if (!payload.consentGranted) {
    return 'Explicit permission to publish your photo in the public VIDEYA Style Gallery is required.';
  }
  if (!payload.productId) {
    return 'Select the VIDEYA garment featured in your look.';
  }
  if (!payload.imageFile) {
    return 'Select a JPG, PNG, or WebP photograph (max 5 MB).';
  }
  if (!ACCEPTED_GALLERY_MIME_TYPES.has(payload.imageFile.type)) {
    return 'Only JPG, PNG, and WebP photographs are supported.';
  }
  if (payload.imageFile.size > MAX_GALLERY_IMAGE_BYTES) {
    return 'Image exceeds the 5 MB upload limit.';
  }
  if (payload.caption.trim().length < 6) {
    return 'Add a short note (at least 6 characters) describing fit or styling.';
  }
  return null;
}

/**
 * Submits a customer style look into moderation queue (status: pending).
 * Never pretends an offline submission succeeded or bypassed moderation.
 * Contract: POST /api/v1/customer/gallery
 */
export async function submitStyleGalleryLook(
  payload: SubmitStyleLookPayload
): Promise<SubmitStyleLookResult> {
  const validationError = validateStyleGallerySubmission(payload);
  if (validationError) {
    return { submitted: false, message: validationError };
  }

  try {
    const file = payload.imageFile!;
    const res = await apiClient.post<{ id: string; status: string; message?: string }>(
      '/customer/gallery',
      {
        productId: payload.productId,
        caption: payload.caption.trim(),
        wornSize: payload.wornSize || undefined,
        consentGranted: true,
        file: {
          filename: file.name,
          mimeType: file.type,
          sizeBytes: file.size,
        },
      },
      { credentials: 'include', timeoutMs: 4000 }
    );

    return {
      submitted: true,
      message:
        res.data?.message ||
        'Look submitted for Admin moderation review. Approved photos appear once verified.',
    };
  } catch (err) {
    const reason =
      err instanceof ApiClientError
        ? err.message
        : 'Unable to reach /api/v1/customer/gallery.';
    return {
      submitted: false,
      pendingBackendConnection: true,
      message: `Style submission could not be saved: ${reason}`,
    };
  }
}
