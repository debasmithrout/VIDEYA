import { Plus, Trash2 } from 'lucide-react';
import { MediaThumb } from '@/components/common/CommercePrimitives';
import { validateCampaignWindow } from '@/services/campaignAdminService';
import type { HeroCampaignRecord, HeroCampaignStatus } from '@/types/admin';

export function CampaignMediaEditor({
  campaigns,
  selectedId,
  canWrite,
  onSelectCampaign,
  onChangeCampaigns,
}: {
  campaigns: HeroCampaignRecord[];
  selectedId: string | null;
  canWrite: boolean;
  onSelectCampaign: (id: string | null) => void;
  onChangeCampaigns: (next: HeroCampaignRecord[]) => void;
}) {
  const handleAdd = () => {
    const next: HeroCampaignRecord = {
      id: `cmp-${Date.now()}`,
      name: `Campaign Slide ${campaigns.length + 1}`,
      internalDescription: '',
      desktopBannerUrl: '',
      mobileBannerUrl: '',
      headline: 'New Seasonal Drop',
      supportingText: 'Editorial outerwear & structured menswear.',
      ctaLabel: 'EXPLORE COLLECTION',
      ctaDestination: '/collections/all',
      startDateIst: '2026-12-22T00:00',
      endDateIst: '2027-01-15T23:59',
      priority: 10,
      status: 'draft',
    };
    onChangeCampaigns([...campaigns, next]);
    onSelectCampaign(next.id);
  };

  return (
    <div className="space-y-4 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-bold text-[#111827]">Scheduled Campaign Slides</h3>
          <p className="text-[11px] text-[#64748B]">
            Supports desktop/mobile responsive crops cleanly without loading all video assets at
            once.
          </p>
        </div>
        {canWrite && (
          <button
            type="button"
            onClick={handleAdd}
            className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-[#0A84FF] px-3 text-xs font-semibold text-white hover:bg-[#006FE0] cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            Add Slide
          </button>
        )}
      </div>

      {campaigns.length === 0 ? (
        <div className="rounded-xl border border-dashed border-[#CBD5E1] bg-[#F8FAFC] p-5 text-center text-[#64748B]">
          No custom campaign slides queued. Add a slide or edit static HeroBannerBand defaults.
        </div>
      ) : (
        <div className="space-y-3">
          {campaigns.map((cmp) => {
            const selected = cmp.id === selectedId;
            const validationErr = validateCampaignWindow(cmp);
            const update = (patch: Partial<HeroCampaignRecord>) =>
              onChangeCampaigns(campaigns.map((c) => (c.id === cmp.id ? { ...c, ...patch } : c)));

            return (
              <div
                key={cmp.id}
                onClick={() => onSelectCampaign(cmp.id)}
                className={`space-y-3 rounded-xl border p-4 transition-colors ${
                  selected ? 'border-[#0A84FF] bg-[#EFF6FF]/40' : 'border-[#E2E8F0] bg-white'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <MediaThumb src={cmp.desktopBannerUrl} alt={cmp.name} sizeClass="h-10 w-10" />
                    <div>
                      <p className="font-semibold text-[#111827]">{cmp.name || 'Untitled Slide'}</p>
                      <p className="font-mono text-[10px] text-[#64748B]">Priority {cmp.priority}</p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <select
                      disabled={!canWrite}
                      aria-label={`Status for campaign ${cmp.name}`}
                      value={cmp.status}
                      onChange={(e) => update({ status: e.target.value as HeroCampaignStatus })}
                      className="min-h-[32px] rounded-lg border border-[#E2E8F0] bg-white px-2 text-[11px] font-semibold text-[#111827]"
                    >
                      <option value="draft">Draft</option>
                      <option value="scheduled">Scheduled</option>
                      <option value="published">Published</option>
                      <option value="paused">Paused</option>
                      <option value="expired">Expired</option>
                    </select>
                    {canWrite && (
                      <button
                        type="button"
                        aria-label={`Delete campaign ${cmp.name}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          onChangeCampaigns(campaigns.filter((x) => x.id !== cmp.id));
                          if (selected) onSelectCampaign(null);
                        }}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-red-200 bg-red-50 text-red-600 hover:bg-red-100 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </div>

                {validationErr && (
                  <p className="rounded-lg bg-amber-50 px-2.5 py-1.5 text-[11px] font-medium text-amber-800">
                    {validationErr}
                  </p>
                )}

                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <label className="space-y-1">
                    <span className="text-[11px] font-medium text-[#64748B]">Slide Name</span>
                    <input
                      disabled={!canWrite}
                      value={cmp.name}
                      onChange={(e) => update({ name: e.target.value })}
                      className="min-h-[36px] w-full rounded-lg border border-[#E2E8F0] bg-white px-2.5"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[11px] font-medium text-[#64748B]">Headline</span>
                    <input
                      disabled={!canWrite}
                      value={cmp.headline}
                      onChange={(e) => update({ headline: e.target.value })}
                      className="min-h-[36px] w-full rounded-lg border border-[#E2E8F0] bg-white px-2.5"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[11px] font-medium text-[#64748B]">
                      Desktop Media URL (16:9 / wide)
                    </span>
                    <div className="flex gap-1.5">
                      <input
                        disabled={!canWrite}
                        value={cmp.desktopBannerUrl}
                        onChange={(e) => update({ desktopBannerUrl: e.target.value })}
                        placeholder="/images/... or Cloudinary URL"
                        className="min-h-[36px] flex-1 rounded-lg border border-[#E2E8F0] bg-white px-2.5 font-mono text-[11px]"
                      />
                      {canWrite && cmp.desktopBannerUrl && (
                        <button
                          type="button"
                          onClick={() => update({ desktopBannerUrl: '' })}
                          className="rounded-lg border border-[#E2E8F0] px-2 text-[10px] text-[#64748B] hover:text-red-600"
                        >
                          Clear
                        </button>
                      )}
                    </div>
                  </label>
                  <label className="space-y-1">
                    <span className="text-[11px] font-medium text-[#64748B]">
                      Mobile Media URL (4:5 portrait)
                    </span>
                    <div className="flex gap-1.5">
                      <input
                        disabled={!canWrite}
                        value={cmp.mobileBannerUrl}
                        onChange={(e) => update({ mobileBannerUrl: e.target.value })}
                        placeholder="/images/... or Cloudinary URL"
                        className="min-h-[36px] flex-1 rounded-lg border border-[#E2E8F0] bg-white px-2.5 font-mono text-[11px]"
                      />
                      {canWrite && cmp.mobileBannerUrl && (
                        <button
                          type="button"
                          onClick={() => update({ mobileBannerUrl: '' })}
                          className="rounded-lg border border-[#E2E8F0] px-2 text-[10px] text-[#64748B] hover:text-red-600"
                        >
                          Clear
                        </button>
                      )}
                    </div>
                  </label>
                  <label className="space-y-1">
                    <span className="text-[11px] font-medium text-[#64748B]">CTA Label</span>
                    <input
                      disabled={!canWrite}
                      value={cmp.ctaLabel}
                      onChange={(e) => update({ ctaLabel: e.target.value })}
                      className="min-h-[36px] w-full rounded-lg border border-[#E2E8F0] bg-white px-2.5 font-mono text-[11px]"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[11px] font-medium text-[#64748B]">CTA Route</span>
                    <input
                      disabled={!canWrite}
                      value={cmp.ctaDestination}
                      onChange={(e) => update({ ctaDestination: e.target.value })}
                      className="min-h-[36px] w-full rounded-lg border border-[#E2E8F0] bg-white px-2.5 font-mono text-[11px]"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[11px] font-medium text-[#64748B]">Start (IST)</span>
                    <input
                      type="datetime-local"
                      disabled={!canWrite}
                      value={cmp.startDateIst}
                      onChange={(e) => update({ startDateIst: e.target.value })}
                      className="min-h-[36px] w-full rounded-lg border border-[#E2E8F0] bg-white px-2.5 font-mono text-[11px]"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[11px] font-medium text-[#64748B]">End (IST)</span>
                    <input
                      type="datetime-local"
                      disabled={!canWrite}
                      value={cmp.endDateIst}
                      onChange={(e) => update({ endDateIst: e.target.value })}
                      className="min-h-[36px] w-full rounded-lg border border-[#E2E8F0] bg-white px-2.5 font-mono text-[11px]"
                    />
                  </label>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
