import { AdminApiError, adminApiClient, isDevFixtureModeEnabled } from '@/services/adminApiClient';
import type { HeroCampaignRecord, HomepageContentSchema } from '@/types/admin';

export function validateCampaignWindow(campaign: HeroCampaignRecord): string | null {
  if (!campaign.name.trim()) return 'Campaign name is required.';
  if (!campaign.headline.trim()) return 'Hero headline is required.';
  if (!campaign.desktopBannerUrl.trim()) return 'Desktop banner URL is required.';
  if (!campaign.ctaLabel.trim() || !campaign.ctaDestination.trim()) {
    return 'CTA label and destination route are required.';
  }
  if (campaign.startDateIst && campaign.endDateIst && campaign.endDateIst < campaign.startDateIst) {
    return 'End date cannot precede campaign start date.';
  }
  return null;
}

/**
 * Syncs homepage draft or publish schema to backend when API routes exist.
 * Falls back cleanly in Dev/Preview Demo mode while reporting honest pending state in production.
 */
export async function syncHomepageSchemaToBackend(
  mode: 'draft' | 'publish',
  schema: HomepageContentSchema
): Promise<{ ok: boolean; persistedRemotely: boolean; message: string }> {
  if (isDevFixtureModeEnabled()) {
    return {
      ok: true,
      persistedRemotely: false,
      message: `DEMO / MOCK PREVIEW — Homepage ${mode} saved to active preview session.`,
    };
  }

  try {
    await adminApiClient.post(`/admin/homepage/${mode}`, schema, { timeoutMs: 3500 });
    return {
      ok: true,
      persistedRemotely: true,
      message: `Homepage ${mode} persisted to backend (/api/v1/admin/homepage/${mode}).`,
    };
  } catch (err) {
    const detail =
      err instanceof AdminApiError
        ? err.message
        : `Endpoint /api/v1/admin/homepage/${mode} unavailable.`;
    return {
      ok: false,
      persistedRemotely: false,
      message: `Backend sync pending (${detail}). Changes kept in active session draft.`,
    };
  }
}
