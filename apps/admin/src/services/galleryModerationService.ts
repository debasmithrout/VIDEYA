import {
  AdminApiError,
  adminApiClient,
  isDevFixtureModeEnabled,
} from '@/services/adminApiClient';

export type AdminGalleryModerationStatus = 'pending' | 'approved' | 'rejected' | 'hidden';

export interface AdminStyleGalleryItem {
  id: string;
  imageUrl: string;
  caption: string;
  customerHandle: string;
  customerId: string;
  productId: string;
  productName: string;
  wornSize?: string;
  status: AdminGalleryModerationStatus;
  featured: boolean;
  createdAt: string;
  isDevFixture?: boolean;
}

export interface AdminGalleryQueryResult {
  items: AdminStyleGalleryItem[];
  source: 'backend_api' | 'dev_fixture' | 'backend_offline';
  message?: string;
}

const DEV_GALLERY_ITEMS: AdminStyleGalleryItem[] =
  import.meta.env.DEV || __VIDEYA_PREVIEW_DEMO__
    ? [
        {
          id: 'gal-demo-01',
          imageUrl: '/images/runway/look-01.jpg',
          caption: 'Morning transit layering with the Kuro Merino Knit in Mumbai drizzle.',
          customerHandle: '@arjun.k',
          customerId: 'CUST-401',
          productId: 'prod-vdy-01',
          productName: 'Kuro Architectural Blazer',
          wornSize: 'M',
          status: 'approved',
          featured: true,
          createdAt: '2026-12-08T10:15:00Z',
          isDevFixture: true,
        },
        {
          id: 'gal-demo-04',
          imageUrl: '/images/runway/look-04.jpg',
          caption: 'Awaiting moderation check for clean studio daylight photo.',
          customerHandle: '@dev.n',
          customerId: 'CUST-512',
          productId: 'prod-vdy-03',
          productName: 'Kinetics Double-Pleat Trouser',
          wornSize: '32',
          status: 'pending',
          featured: false,
          createdAt: '2026-12-12T08:40:00Z',
          isDevFixture: true,
        },
      ]
    : [];

/**
 * Strips any accidental PII (email/mobile) from gallery moderation items.
 */
function sanitizeGalleryModerationItem(raw: AdminStyleGalleryItem): AdminStyleGalleryItem {
  return {
    id: raw.id,
    imageUrl: raw.imageUrl,
    caption: raw.caption,
    customerHandle: raw.customerHandle,
    customerId: raw.customerId,
    productId: raw.productId,
    productName: raw.productName,
    wornSize: raw.wornSize,
    status: raw.status,
    featured: Boolean(raw.featured),
    createdAt: raw.createdAt,
    isDevFixture: raw.isDevFixture,
  };
}

export async function getAdminStyleGallery(): Promise<AdminGalleryQueryResult> {
  if (isDevFixtureModeEnabled()) {
    return {
      items: DEV_GALLERY_ITEMS.map(sanitizeGalleryModerationItem),
      source: 'dev_fixture',
      message: 'DEMO / MOCK PREVIEW — Community gallery moderation queue.',
    };
  }

  try {
    const res = await adminApiClient.get<{ items: AdminStyleGalleryItem[] }>('/admin/gallery', {
      timeoutMs: 3000,
    });
    const list = Array.isArray(res.data?.items)
      ? res.data.items.map(sanitizeGalleryModerationItem)
      : [];
    return { items: list, source: 'backend_api' };
  } catch (err) {
    return {
      items: [],
      source: 'backend_offline',
      message:
        err instanceof AdminApiError
          ? err.message
          : 'Gallery moderation endpoint (/api/v1/admin/gallery) unavailable.',
    };
  }
}

export async function updateAdminGalleryStatus(
  lookId: string,
  payload: { status: AdminGalleryModerationStatus; featured?: boolean }
): Promise<{ ok: boolean; item?: AdminStyleGalleryItem; message: string }> {
  if (isDevFixtureModeEnabled()) {
    const target = DEV_GALLERY_ITEMS.find((i) => i.id === lookId);
    if (!target) {
      return { ok: false, message: 'Sample gallery item not found in dev fixture.' };
    }
    target.status = payload.status;
    if (typeof payload.featured === 'boolean') {
      target.featured = payload.featured;
    }
    return {
      ok: true,
      item: sanitizeGalleryModerationItem(target),
      message: `DEMO preview updated look ${lookId} to "${payload.status}".`,
    };
  }

  try {
    const res = await adminApiClient.patch<{ item: AdminStyleGalleryItem }>(
      `/admin/gallery/${encodeURIComponent(lookId)}/status`,
      payload,
      { timeoutMs: 3000 }
    );
    return {
      ok: true,
      item: res.data?.item ? sanitizeGalleryModerationItem(res.data.item) : undefined,
      message: `Look ${lookId} updated to ${payload.status}.`,
    };
  } catch (err) {
    return {
      ok: false,
      message:
        err instanceof AdminApiError
          ? err.message
          : 'Unable to update style gallery look on server.',
    };
  }
}
