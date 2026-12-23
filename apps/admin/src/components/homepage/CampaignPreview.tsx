import { useState } from 'react';
import { Monitor, Smartphone, Tablet, Tv } from 'lucide-react';
import { SectionCard, StatusBadge } from '@/components/common/AdminPrimitives';
import type { HeroCampaignRecord, HomepageContentSchema } from '@/types/admin';

export type PreviewDeviceProfile = 'phone' | 'tablet' | 'desktop' | 'large';

const PROFILE_META: Record<
  PreviewDeviceProfile,
  { label: string; widthLabel: string; containerClass: string; aspectClass: string }
> = {
  phone: {
    label: 'Phone',
    widthLabel: '390px Frame',
    containerClass: 'mx-auto max-w-[340px]',
    aspectClass: 'aspect-[4/5]',
  },
  tablet: {
    label: 'Tablet',
    widthLabel: '768px Frame',
    containerClass: 'mx-auto max-w-[480px]',
    aspectClass: 'aspect-[4/3]',
  },
  desktop: {
    label: 'Desktop',
    widthLabel: '1440px Ratio',
    containerClass: 'w-full',
    aspectClass: 'aspect-[16/9]',
  },
  large: {
    label: 'Large Screen',
    widthLabel: '2560px+ Ratio',
    containerClass: 'w-full',
    aspectClass: 'aspect-[21/9]',
  },
};

export function CampaignPreview({
  schema,
  activeCampaign,
  isQaOnlyPreview,
}: {
  schema: HomepageContentSchema;
  activeCampaign: HeroCampaignRecord | null;
  isQaOnlyPreview: boolean;
}) {
  const [profile, setProfile] = useState<PreviewDeviceProfile>('desktop');
  const [mediaBroken, setMediaBroken] = useState(false);

  const meta = PROFILE_META[profile];
  const isMobileProfile = profile === 'phone';
  const rawImg = activeCampaign
    ? isMobileProfile
      ? activeCampaign.mobileBannerUrl || activeCampaign.desktopBannerUrl
      : activeCampaign.desktopBannerUrl
    : schema.hero.backgroundImageUrl;

  const heading = activeCampaign ? activeCampaign.headline : schema.hero.heading;
  const bodyCopy = activeCampaign ? activeCampaign.supportingText : schema.hero.description;
  const ctaLabel = activeCampaign ? activeCampaign.ctaLabel : schema.hero.primaryCtaLabel;
  const statusLabel = isQaOnlyPreview
    ? 'QA Preview (Mock Schema)'
    : schema.status === 'published'
      ? 'Published Contract'
      : 'Session Draft';

  return (
    <SectionCard
      title="Simplified Admin Content Preview"
      eyebrow={`${meta.widthLabel} · Simplified renderer (verify live storefront separately)`}
      action={<StatusBadge label={statusLabel} tone={isQaOnlyPreview ? 'warning' : 'accent'} />}
    >
      <div className="space-y-4">
        <div
          role="group"
          aria-label="Preview viewport profile"
          className="flex flex-wrap items-center gap-1.5"
        >
          {(
            [
              { id: 'phone', icon: Smartphone },
              { id: 'tablet', icon: Tablet },
              { id: 'desktop', icon: Monitor },
              { id: 'large', icon: Tv },
            ] as const
          ).map(({ id, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => {
                setProfile(id);
                setMediaBroken(false);
              }}
              aria-pressed={profile === id}
              className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium cursor-pointer ${
                profile === id
                  ? 'bg-[#101820] text-white'
                  : 'border border-[#E2E8F0] bg-white text-[#475569] hover:text-[#111827]'
              }`}
            >
              <Icon className="h-3.5 w-3.5" aria-hidden="true" />
              {PROFILE_META[id].label}
            </button>
          ))}
        </div>

        <div className={`${meta.containerClass} overflow-hidden rounded-xl border border-[#CBD5E1] bg-[#08090C] text-white`}>
          {schema.saleBanner.enabled && (
            <div className="flex flex-wrap items-center justify-between gap-2 bg-[#101820] px-3 py-1.5 font-mono text-[10px] text-[#E2E8F0]">
              <span>
                <strong>{schema.saleBanner.badgeText}:</strong> {schema.saleBanner.message}
              </span>
              <span className="text-[#0A84FF]">{schema.saleBanner.ctaLabel}</span>
            </div>
          )}

          <div className={`relative ${meta.aspectClass} w-full overflow-hidden bg-[#101820]`}>
            {rawImg && !mediaBroken ? (
              <img
                src={rawImg}
                alt={heading || 'Campaign hero media preview'}
                onError={() => setMediaBroken(true)}
                className="h-full w-full object-cover opacity-70"
              />
            ) : (
              <div className="flex h-full w-full flex-col items-center justify-center gap-1 bg-[#1E293B] p-4 text-center text-xs text-[#94A3B8]">
                <span className="font-mono uppercase tracking-wider">
                  {mediaBroken ? 'Media Load Fallback (Check URL)' : 'No Campaign Media Configured'}
                </span>
                <span className="text-[11px]">Neutral dark canvas placeholder</span>
              </div>
            )}

            <div className="absolute inset-0 flex flex-col justify-end bg-gradient-to-t from-black/85 via-black/35 to-transparent p-4 sm:p-5">
              {schema.hero.offerBadgeText && (
                <span className="mb-1.5 inline-block w-fit rounded-full bg-white/15 px-2.5 py-0.5 font-mono text-[10px] uppercase tracking-wider text-white">
                  {schema.hero.offerBadgeText}
                </span>
              )}
              <h3 className="text-base font-bold leading-tight text-white sm:text-lg">
                {heading || 'Untitled Campaign Headline'}
              </h3>
              <p className="mt-1 line-clamp-2 text-[11px] leading-relaxed text-[#CBD5E1]">
                {bodyCopy}
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <span className="rounded-lg bg-white px-3 py-1.5 font-mono text-[10px] font-bold uppercase tracking-wider text-[#101820]">
                  {ctaLabel || 'CTA LABEL'}
                </span>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-1.5 border-t border-white/10 bg-[#0F172A] p-3 font-mono text-[10px] text-[#94A3B8]">
            <span>1. HeroBannerBand</span>
            <span>2. LookbookStudio</span>
            <span>3. DealsPedestalStrip</span>
            <span>4. FlipWindowDeck</span>
          </div>
        </div>
      </div>
    </SectionCard>
  );
}
