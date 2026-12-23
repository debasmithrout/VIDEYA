import { Lock } from 'lucide-react';
import { SectionCard } from '@/components/common/AdminPrimitives';
import { MediaThumb } from '@/components/common/CommercePrimitives';
import { CampaignMediaEditor } from '@/components/homepage/CampaignMediaEditor';
import type { HomepageEditorSectionId } from '@/components/homepage/HomepageSectionNavigation';
import type { AdminProduct, HomepageContentSchema } from '@/types/admin';

export function HomepageContentEditor({
  activeSection,
  draft,
  products,
  canWrite,
  selectedCampaignId,
  onSelectCampaign,
  onChangeDraft,
}: {
  activeSection: HomepageEditorSectionId;
  draft: HomepageContentSchema;
  products: AdminProduct[];
  canWrite: boolean;
  selectedCampaignId: string | null;
  onSelectCampaign: (id: string | null) => void;
  onChangeDraft: (next: HomepageContentSchema) => void;
}) {
  if (activeSection === 'campaigns') {
    return (
      <SectionCard
        title="Hero Campaign Slides & Media"
        eyebrow="Scheduled campaign creatives & responsive banners"
      >
        <CampaignMediaEditor
          campaigns={draft.campaigns ?? []}
          selectedId={selectedCampaignId}
          canWrite={canWrite}
          onSelectCampaign={onSelectCampaign}
          onChangeCampaigns={(next) => onChangeDraft({ ...draft, campaigns: next })}
        />
      </SectionCard>
    );
  }

  if (activeSection === 'banner') {
    return (
      <SectionCard
        title="Promotional Strip Configuration"
        eyebrow="Editorial banner parameters in schema"
      >
        <div className="space-y-3 text-xs">
          <label className="flex min-h-[40px] items-center gap-2 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3">
            <input
              type="checkbox"
              disabled={!canWrite}
              checked={draft.saleBanner.enabled}
              onChange={(e) =>
                onChangeDraft({
                  ...draft,
                  saleBanner: { ...draft.saleBanner, enabled: e.target.checked },
                })
              }
              className="h-4 w-4 rounded border-[#CBD5E1] text-[#0A84FF]"
            />
            <span className="font-semibold text-[#111827]">Display Promotional Strip in Schema</span>
          </label>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="space-y-1">
              <span className="font-medium text-[#475569]">Badge Text</span>
              <input
                disabled={!canWrite}
                value={draft.saleBanner.badgeText}
                onChange={(e) =>
                  onChangeDraft({
                    ...draft,
                    saleBanner: { ...draft.saleBanner, badgeText: e.target.value },
                  })
                }
                className="min-h-[38px] w-full rounded-lg border border-[#E2E8F0] px-3 font-mono"
              />
            </label>
            <label className="space-y-1">
              <span className="font-medium text-[#475569]">Message Copy</span>
              <input
                disabled={!canWrite}
                value={draft.saleBanner.message}
                onChange={(e) =>
                  onChangeDraft({
                    ...draft,
                    saleBanner: { ...draft.saleBanner, message: e.target.value },
                  })
                }
                className="min-h-[38px] w-full rounded-lg border border-[#E2E8F0] px-3"
              />
            </label>
            <label className="space-y-1">
              <span className="font-medium text-[#475569]">CTA Label</span>
              <input
                disabled={!canWrite}
                value={draft.saleBanner.ctaLabel}
                onChange={(e) =>
                  onChangeDraft({
                    ...draft,
                    saleBanner: { ...draft.saleBanner, ctaLabel: e.target.value },
                  })
                }
                className="min-h-[38px] w-full rounded-lg border border-[#E2E8F0] px-3 font-mono"
              />
            </label>
            <label className="space-y-1">
              <span className="font-medium text-[#475569]">CTA Route</span>
              <input
                disabled={!canWrite}
                value={draft.saleBanner.ctaDestination}
                onChange={(e) =>
                  onChangeDraft({
                    ...draft,
                    saleBanner: { ...draft.saleBanner, ctaDestination: e.target.value },
                  })
                }
                className="min-h-[38px] w-full rounded-lg border border-[#E2E8F0] px-3 font-mono"
              />
            </label>
          </div>
        </div>
      </SectionCard>
    );
  }

  if (activeSection === 'sections') {
    return (
      <SectionCard
        title="Mandatory Section Lock & Featured SKUs"
        eyebrow="Customer homepage order stays locked to approved composition"
      >
        <div className="space-y-4 text-xs">
          <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-amber-950">
            <Lock className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
            <span>
              Mandatory storefront sections (<code>1. HeroBannerBand</code> →{' '}
              <code>2. LookbookStudio</code> → <code>3. DealsPedestalStrip</code> →{' '}
              <code>4. FlipWindowDeck</code>) are locked cleanly so Admin edits cannot scramble
              brand storytelling.
            </span>
          </div>

          <div>
            <p className="mb-2 font-semibold text-[#111827]">
              Featured Product References ({draft.featuredProductIds.length})
            </p>
            <div className="flex flex-wrap gap-1.5">
              {products.map((p) => {
                const selected = draft.featuredProductIds.includes(p.id);
                return (
                  <button
                    key={p.id}
                    type="button"
                    disabled={!canWrite}
                    onClick={() => {
                      const next = selected
                        ? draft.featuredProductIds.filter((id) => id !== p.id)
                        : [...draft.featuredProductIds, p.id];
                      onChangeDraft({ ...draft, featuredProductIds: next });
                    }}
                    className={`min-h-[32px] rounded-lg border px-2.5 font-mono text-[11px] font-medium cursor-pointer ${
                      selected
                        ? 'border-[#0A84FF] bg-[#0A84FF] text-white'
                        : 'border-[#E2E8F0] bg-white text-[#334155] hover:border-[#0A84FF]'
                    }`}
                  >
                    {p.skuPrefix}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </SectionCard>
    );
  }

  return (
    <SectionCard
      title="HeroBannerBand Configuration"
      eyebrow="Headline, subcopy, media asset & primary CTAs"
    >
      <div className="space-y-3 text-xs">
        <div className="flex items-center gap-3">
          <MediaThumb src={draft.hero.backgroundImageUrl} alt={draft.hero.heading} sizeClass="h-12 w-12" />
          <label className="flex-1 space-y-1">
            <span className="font-medium text-[#475569]">Background Image URL</span>
            <input
              disabled={!canWrite}
              value={draft.hero.backgroundImageUrl}
              onChange={(e) =>
                onChangeDraft({
                  ...draft,
                  hero: { ...draft.hero, backgroundImageUrl: e.target.value },
                })
              }
              className="min-h-[38px] w-full rounded-lg border border-[#E2E8F0] px-3 font-mono"
            />
          </label>
        </div>

        <label className="block space-y-1">
          <span className="font-medium text-[#475569]">Hero Heading</span>
          <input
            disabled={!canWrite}
            value={draft.hero.heading}
            onChange={(e) =>
              onChangeDraft({ ...draft, hero: { ...draft.hero, heading: e.target.value } })
            }
            className="min-h-[38px] w-full rounded-lg border border-[#E2E8F0] px-3 font-bold text-[#111827]"
          />
        </label>

        <label className="block space-y-1">
          <span className="font-medium text-[#475569]">Supporting Description</span>
          <textarea
            rows={3}
            disabled={!canWrite}
            value={draft.hero.description}
            onChange={(e) =>
              onChangeDraft({ ...draft, hero: { ...draft.hero, description: e.target.value } })
            }
            className="w-full rounded-lg border border-[#E2E8F0] p-3 text-xs text-[#111827]"
          />
        </label>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className="space-y-1">
            <span className="font-medium text-[#475569]">Primary CTA Label</span>
            <input
              disabled={!canWrite}
              value={draft.hero.primaryCtaLabel}
              onChange={(e) =>
                onChangeDraft({
                  ...draft,
                  hero: { ...draft.hero, primaryCtaLabel: e.target.value },
                })
              }
              className="min-h-[38px] w-full rounded-lg border border-[#E2E8F0] px-3 font-mono"
            />
          </label>
          <label className="space-y-1">
            <span className="font-medium text-[#475569]">Primary CTA Route</span>
            <input
              disabled={!canWrite}
              value={draft.hero.primaryCtaHref}
              onChange={(e) =>
                onChangeDraft({
                  ...draft,
                  hero: { ...draft.hero, primaryCtaHref: e.target.value },
                })
              }
              className="min-h-[38px] w-full rounded-lg border border-[#E2E8F0] px-3 font-mono"
            />
          </label>
        </div>
      </div>
    </SectionCard>
  );
}
