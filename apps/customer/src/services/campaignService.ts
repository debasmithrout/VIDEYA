import { apiClient } from '@/lib/apiClient';

export type PublicCampaignStatus = 'draft' | 'scheduled' | 'published' | 'paused' | 'expired';

export interface HomepageCampaignSlide {
  id: string;
  name: string;
  desktopBannerUrl: string;
  mobileBannerUrl: string;
  headline: string;
  supportingText: string;
  ctaLabel: string;
  ctaDestination: string;
  startDateIst: string;
  endDateIst: string;
  priority: number;
  linkedCollectionSlug?: string;
  linkedDiscountCode?: string;
  status: PublicCampaignStatus;
}

export const MAX_HERO_CAMPAIGN_SLIDES = 3;

/**
 * Strict merchandising visibility guard:
 * - Excludes drafts, scheduled, paused, or expired campaigns from the public storefront.
 * - Verifies schedule timestamps cleanly.
 * - Sorts by descending priority and caps cleanly at MAX_HERO_CAMPAIGN_SLIDES (3).
 */
export function selectActivePublicHeroSlides(
  campaigns: HomepageCampaignSlide[],
  nowMs: number = Date.now()
): HomepageCampaignSlide[] {
  return campaigns
    .filter((c) => {
      if (c.status !== 'published') return false;
      if (c.startDateIst) {
        const start = Date.parse(c.startDateIst);
        if (Number.isFinite(start) && nowMs < start) return false;
      }
      if (c.endDateIst) {
        const end = Date.parse(c.endDateIst);
        if (Number.isFinite(end) && nowMs > end) return false;
      }
      return Boolean(c.desktopBannerUrl && c.headline);
    })
    .sort((a, b) => (b.priority ?? 0) - (a.priority ?? 0))
    .slice(0, MAX_HERO_CAMPAIGN_SLIDES);
}

/**
 * Queries homepage schema from backend API.
 * Contract: GET /api/v1/homepage
 * Returns empty array cleanly when backend is offline so static verified hero slides render without blocking.
 */
export async function fetchActiveHomepageCampaigns(): Promise<HomepageCampaignSlide[]> {
  try {
    const res = await apiClient.get<{ campaigns?: HomepageCampaignSlide[] }>('/homepage', {
      credentials: 'omit',
      timeoutMs: 2000,
    });
    const list = Array.isArray(res.data?.campaigns) ? res.data.campaigns : [];
    return selectActivePublicHeroSlides(list);
  } catch {
    return [];
  }
}
