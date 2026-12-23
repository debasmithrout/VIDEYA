import type { LookbookOutfit } from '@/components/lookbook/types';
import { LOOKBOOK_OUTFITS } from '@/components/lookbook/lookbookFixtures';
import { PRODUCT_FIXTURES } from '@/data/catalogFixtures';
import { ApiClientError, apiClient } from '@/lib/apiClient';
import { isCustomerQaFixtureModeEnabled } from '@/lib/qaFixtureMode';
import type { Product, ServiceResult } from '@/types/catalog';

interface LookbookApiRecord {
  id: string;
  lookNumber?: string;
  lookCode?: string;
  title: string;
  subtitle?: string;
  editorialDescription?: string;
  modelCutoutImage?: string;
  modelImage?: string;
  productIds?: string[];
  products?: Product[];
  displayOrder?: number;
  published?: boolean;
  campaignLabel?: string;
}

/**
 * Validates that a look is published, has model photography, and resolves cleanly to real products
 * with non-empty sizes and positive pricing. Never publishes incomplete or unmapped looks.
 */
export function isValidCompleteLook(outfit: LookbookOutfit): boolean {
  if (!outfit.published) return false;
  if (!outfit.modelCutoutImage && !outfit.modelImage) return false;
  if (!Array.isArray(outfit.products) || outfit.products.length === 0) return false;
  return outfit.products.every(
    (p) =>
      Boolean(p?.id) &&
      typeof p.price_inr === 'number' &&
      p.price_inr > 0 &&
      Array.isArray(p.available_sizes) &&
      p.available_sizes.length > 0
  );
}

export function resolveLookbookOutfitsFromCatalog(
  records: LookbookApiRecord[],
  catalogProducts: Product[]
): LookbookOutfit[] {
  const byId = new Map(catalogProducts.map((p) => [p.id, p]));
  const baseById = new Map(LOOKBOOK_OUTFITS.map((o) => [o.id, o]));

  return records
    .map((rec, idx): LookbookOutfit => {
      const fallbackBase = baseById.get(rec.id);
      const resolvedProducts =
        rec.products && rec.products.length > 0
          ? rec.products
          : (rec.productIds ?? [])
              .map((pid) => byId.get(pid))
              .filter((p): p is Product => Boolean(p));

      const num = rec.lookNumber ?? String(rec.displayOrder ?? idx + 1).padStart(2, '0');
      return {
        id: rec.id,
        lookNumber: num,
        lookCode: rec.lookCode ?? `LOOK ${num}`,
        title: rec.title,
        subtitle: rec.subtitle ?? fallbackBase?.subtitle ?? '',
        editorialDescription:
          rec.editorialDescription ?? fallbackBase?.editorialDescription ?? '',
        modelCutoutImage: rec.modelCutoutImage ?? fallbackBase?.modelCutoutImage ?? '',
        modelImage: rec.modelImage ?? fallbackBase?.modelImage ?? '',
        altModelImage: fallbackBase?.altModelImage,
        model3dUrl: fallbackBase?.model3dUrl ?? null,
        hotspots: fallbackBase?.hotspots ?? [],
        products: resolvedProducts,
        badge: fallbackBase?.badge ?? `LOOK ${num}`,
        seasonTag: fallbackBase?.seasonTag ?? 'VIDEYA ARCHIVE',
        campaignLabel: rec.campaignLabel ?? fallbackBase?.campaignLabel,
        displayOrder: rec.displayOrder ?? idx + 1,
        published: rec.published ?? true,
      };
    })
    .filter(isValidCompleteLook)
    .sort((a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0));
}

export async function fetchLookbookOutfits(): Promise<ServiceResult<LookbookOutfit[]>> {
  try {
    const response = await apiClient.get<LookbookApiRecord[]>('/lookbook', {
      timeoutMs: 2500,
    });
    const list = Array.isArray(response.data) ? response.data : [];
    const catalogPool = isCustomerQaFixtureModeEnabled() ? PRODUCT_FIXTURES : [];
    const resolved = resolveLookbookOutfitsFromCatalog(list, catalogPool);
    return { data: resolved, usingFallback: false, errorMessage: null };
  } catch (err) {
    if (isCustomerQaFixtureModeEnabled()) {
      const validFixtures = LOOKBOOK_OUTFITS.filter(isValidCompleteLook).sort(
        (a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0)
      );
      return { data: validFixtures, usingFallback: true, errorMessage: null };
    }
    return {
      data: [],
      usingFallback: false,
      errorMessage:
        err instanceof ApiClientError && err.status !== 0
          ? err.message
          : 'Live lookbook pricing and bag actions are currently unavailable.',
    };
  }
}
