import { useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Monitor,
  Save,
  Smartphone,
} from 'lucide-react';
import { PageHeader, PermissionRequired, StatusBadge } from '@/components/common/AdminPrimitives';
import { useAdminAuth } from '@/context/AdminAuthContext';
import { useAdminStore } from '@/context/AdminStoreContext';
import type { HomepageContentSchema } from '@/types/admin';

export function HomepageEditorPage() {
  return (
    <PermissionRequired permission="homepage:read">
      <HomepageEditorContent />
    </PermissionRequired>
  );
}

function HomepageEditorContent() {
  const { hasPermission } = useAdminAuth();
  const {
    homepageSchema,
    products,
    saveHomepageDraft,
    publishHomepageSchema,
  } = useAdminStore();

  const canWrite = hasPermission('homepage:write');
  const [draft, setDraft] = useState<HomepageContentSchema>(() =>
    JSON.parse(JSON.stringify(homepageSchema))
  );
  const [previewViewport, setPreviewViewport] = useState<'desktop' | 'mobile'>('desktop');
  const [showSchemaJson, setShowSchemaJson] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const moveSection = (index: number, dir: -1 | 1) => {
    if (!canWrite) return;
    const ordered = [...draft.sections].sort((a, b) => a.order - b.order);
    const target = index + dir;
    if (target < 0 || target >= ordered.length) return;
    const temp = ordered[index];
    ordered[index] = ordered[target];
    ordered[target] = temp;
    const normalized = ordered.map((s, idx) => ({ ...s, order: idx + 1 }));
    setDraft({ ...draft, sections: normalized });
  };

  const toggleSection = (id: string) => {
    if (!canWrite) return;
    setDraft({
      ...draft,
      sections: draft.sections.map((s) => (s.id === id ? { ...s, enabled: !s.enabled } : s)),
    });
  };

  const sortedSections = [...draft.sections].sort((a, b) => a.order - b.order);

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="CONTROLLED STOREFRONT SCHEMA"
        title="Homepage Visual Editor"
        description="Edit customer homepage campaign copy, promotional banner, featured SKUs, lookbook header, and section visibility via structured JSON schema without altering storefront source files."
        actions={
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setShowSchemaJson((s) => !s)}
              className="px-3 py-2 border border-[var(--border-strong)] bg-white font-mono text-[11px] uppercase rounded-sharp cursor-pointer"
            >
              {showSchemaJson ? 'Hide Schema JSON' : 'Inspect Schema'}
            </button>
            {canWrite && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    saveHomepageDraft(draft);
                    setFeedback('Homepage configuration saved as Draft.');
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#134371] hover:bg-[#134371]/90 text-white font-mono text-xs uppercase rounded-sharp cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" /> Save Draft
                </button>
                <button
                  type="button"
                  onClick={() => {
                    publishHomepageSchema(draft);
                    setFeedback('Published homepage schema contract recorded.');
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#DB0D75] hover:bg-[#134371] text-white font-mono text-xs font-semibold uppercase rounded-sharp cursor-pointer"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" /> Publish Changes
                </button>
              </>
            )}
          </div>
        }
      />

      {feedback && (
        <div className="bg-white border-l-4 border-[#DB0D75] px-4 py-3 text-xs font-medium flex justify-between">
          <span>{feedback}</span>
          <button type="button" onClick={() => setFeedback(null)} className="font-mono text-[10px] text-[#DB0D75]">
            DISMISS
          </button>
        </div>
      )}

      {showSchemaJson && (
        <pre className="bg-[#134371] text-[#D8E2EB] p-4 rounded-arch text-[11px] font-mono overflow-x-auto max-h-64">
          {JSON.stringify(draft, null, 2)}
        </pre>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left Structured Form Controls */}
        <div className="xl:col-span-6 space-y-5">
          {/* Sale Banner */}
          <div className="bg-white border border-[var(--border-subtle)] rounded-arch p-5 space-y-3 card-elevation text-xs">
            <div className="flex items-center justify-between">
              <h2 className="font-mono text-xs font-bold uppercase text-[#134371]">
                1. Top Sale Promotional Strip
              </h2>
              <label className="inline-flex items-center gap-1.5 font-mono text-[10px]">
                <input
                  type="checkbox"
                  disabled={!canWrite}
                  checked={draft.saleBanner.enabled}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      saleBanner: { ...draft.saleBanner, enabled: e.target.checked },
                    })
                  }
                />
                ENABLED
              </label>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                disabled={!canWrite}
                value={draft.saleBanner.badgeText}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    saleBanner: { ...draft.saleBanner, badgeText: e.target.value },
                  })
                }
                placeholder="Badge text"
                className="px-3 py-2 border border-[var(--border-strong)] rounded-sharp font-mono"
              />
              <input
                disabled={!canWrite}
                value={draft.saleBanner.message}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    saleBanner: { ...draft.saleBanner, message: e.target.value },
                  })
                }
                placeholder="Promotional copy"
                className="px-3 py-2 border border-[var(--border-strong)] rounded-sharp"
              />
              <input
                disabled={!canWrite}
                value={draft.saleBanner.ctaLabel}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    saleBanner: { ...draft.saleBanner, ctaLabel: e.target.value },
                  })
                }
                placeholder="CTA label"
                className="px-3 py-2 border border-[var(--border-strong)] rounded-sharp font-mono"
              />
              <input
                disabled={!canWrite}
                value={draft.saleBanner.ctaDestination}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    saleBanner: { ...draft.saleBanner, ctaDestination: e.target.value },
                  })
                }
                placeholder="Destination route"
                className="px-3 py-2 border border-[var(--border-strong)] rounded-sharp font-mono"
              />
            </div>
          </div>

          {/* Hero Campaign */}
          <div className="bg-white border border-[var(--border-subtle)] rounded-arch p-5 space-y-3 card-elevation text-xs">
            <h2 className="font-mono text-xs font-bold uppercase text-[#134371]">
              2. Hero Campaign & Offer Configuration
            </h2>
            <div className="space-y-3">
              <input
                disabled={!canWrite}
                value={draft.hero.backgroundImageUrl}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    hero: { ...draft.hero, backgroundImageUrl: e.target.value },
                  })
                }
                placeholder="Hero background image URL"
                className="w-full px-3 py-2 border border-[var(--border-strong)] rounded-sharp font-mono"
              />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  disabled={!canWrite}
                  value={draft.hero.offerBadgeText}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      hero: { ...draft.hero, offerBadgeText: e.target.value },
                    })
                  }
                  placeholder="Offer badge"
                  className="px-3 py-2 border border-[var(--border-strong)] rounded-sharp font-mono"
                />
                <input
                  disabled={!canWrite}
                  value={draft.hero.offerHeadline}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      hero: { ...draft.hero, offerHeadline: e.target.value },
                    })
                  }
                  placeholder="Offer line"
                  className="px-3 py-2 border border-[var(--border-strong)] rounded-sharp"
                />
              </div>
              <input
                disabled={!canWrite}
                value={draft.hero.heading}
                onChange={(e) =>
                  setDraft({ ...draft, hero: { ...draft.hero, heading: e.target.value } })
                }
                placeholder="Hero heading"
                className="w-full px-3 py-2 border border-[var(--border-strong)] rounded-sharp font-bold"
              />
              <textarea
                rows={2}
                disabled={!canWrite}
                value={draft.hero.description}
                onChange={(e) =>
                  setDraft({ ...draft, hero: { ...draft.hero, description: e.target.value } })
                }
                className="w-full px-3 py-2 border border-[var(--border-strong)] rounded-sharp"
              />
              <div className="grid grid-cols-2 gap-3">
                <input
                  disabled={!canWrite}
                  value={draft.hero.primaryCtaLabel}
                  onChange={(e) =>
                    setDraft({ ...draft, hero: { ...draft.hero, primaryCtaLabel: e.target.value } })
                  }
                  className="px-3 py-2 border border-[var(--border-strong)] rounded-sharp font-mono"
                />
                <input
                  disabled={!canWrite}
                  value={draft.hero.primaryCtaHref}
                  onChange={(e) =>
                    setDraft({ ...draft, hero: { ...draft.hero, primaryCtaHref: e.target.value } })
                  }
                  className="px-3 py-2 border border-[var(--border-strong)] rounded-sharp font-mono"
                />
              </div>
            </div>
          </div>

          {/* Section Order & Toggles + Featured Products */}
          <div className="bg-white border border-[var(--border-subtle)] rounded-arch p-5 space-y-3 card-elevation text-xs">
            <h2 className="font-mono text-xs font-bold uppercase text-[#134371]">
              3. Sections Order & Featured Products ({draft.featuredProductIds.length})
            </h2>
            <div className="divide-y divide-[var(--border-subtle)] border border-[var(--border-subtle)] rounded-sharp">
              {sortedSections.map((sec, idx) => (
                <div key={sec.id} className="px-3 py-2 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      disabled={!canWrite}
                      checked={sec.enabled}
                      onChange={() => toggleSection(sec.id)}
                    />
                    <span className="font-mono text-[11px] font-semibold">
                      0{sec.order}. {sec.label}
                    </span>
                  </div>
                  {canWrite && (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => moveSection(idx, -1)}
                        aria-label={`Move ${sec.label} up`}
                        className="p-1 border border-[var(--border-subtle)] rounded-sharp"
                      >
                        <ArrowUp className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => moveSection(idx, 1)}
                        aria-label={`Move ${sec.label} down`}
                        className="p-1 border border-[var(--border-subtle)] rounded-sharp"
                      >
                        <ArrowDown className="w-3 h-3" />
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>

            <div className="pt-2">
              <span className="font-mono text-[10px] uppercase block mb-1.5">
                Featured Product IDs
              </span>
              <div className="flex flex-wrap gap-1.5">
                {products.map((p) => {
                  const active = draft.featuredProductIds.includes(p.id);
                  return (
                    <button
                      key={p.id}
                      type="button"
                      disabled={!canWrite}
                      onClick={() => {
                        const next = active
                          ? draft.featuredProductIds.filter((id) => id !== p.id)
                          : [...draft.featuredProductIds, p.id];
                        setDraft({ ...draft, featuredProductIds: next });
                      }}
                      className={`px-2 py-1 font-mono text-[10px] border rounded-sharp ${
                        active
                          ? 'bg-[#DB0D75] border-[#DB0D75] text-white'
                          : 'bg-white border-[var(--border-subtle)] text-[#134371]'
                      }`}
                    >
                      {p.skuPrefix}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>

        {/* Right Live Responsive Preview Canvas */}
        <div className="xl:col-span-6 bg-white border border-[var(--border-subtle)] rounded-arch p-5 space-y-4 card-elevation sticky top-20">
          <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-3">
            <div className="flex items-center gap-2">
              <span className="eyebrow-label font-bold text-[#134371]">CONTROLLED PREVIEW</span>
              <StatusBadge
                label={homepageSchema.status.toUpperCase()}
                tone={homepageSchema.status === 'published' ? 'navy' : 'fuchsia'}
              />
            </div>
            <div className="flex gap-1.5">
              <button
                type="button"
                onClick={() => setPreviewViewport('desktop')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 font-mono text-[10px] uppercase border rounded-sharp cursor-pointer ${
                  previewViewport === 'desktop'
                    ? 'bg-[#134371] text-white border-[#134371]'
                    : 'bg-white text-[#134371] border-[var(--border-subtle)]'
                }`}
              >
                <Monitor className="w-3 h-3" /> Desktop
              </button>
              <button
                type="button"
                onClick={() => setPreviewViewport('mobile')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 font-mono text-[10px] uppercase border rounded-sharp cursor-pointer ${
                  previewViewport === 'mobile'
                    ? 'bg-[#DB0D75] text-white border-[#DB0D75]'
                    : 'bg-white text-[#134371] border-[var(--border-subtle)]'
                }`}
              >
                <Smartphone className="w-3 h-3" /> Mobile
              </button>
            </div>
          </div>

          <div
            className={`mx-auto border border-[#134371]/25 bg-[#D8E2EB] overflow-hidden transition-all ${
              previewViewport === 'mobile' ? 'max-w-[360px]' : 'w-full'
            }`}
          >
            {draft.saleBanner.enabled && (
              <div className="bg-gradient-to-r from-[#134371] via-[#1B5EA0] to-[#134371] text-white px-3 py-1.5 border-b-2 border-[#DB0D75] flex flex-wrap items-center justify-between gap-1 text-[9px] font-mono uppercase">
                <div className="flex items-center gap-1.5">
                  <span className="px-1.5 py-0.5 bg-[#DB0D75] font-bold">
                    {draft.saleBanner.badgeText}
                  </span>
                  <span>{draft.saleBanner.message}</span>
                </div>
                <span className="px-1.5 py-0.5 bg-[#DB0D75] font-bold">
                  {draft.saleBanner.ctaLabel}
                </span>
              </div>
            )}

            <div className="p-6 bg-[#134371] text-white space-y-3">
              <div className="inline-flex items-center gap-1.5 px-2 py-1 bg-[#134371] border border-[#D8E2EB]/40 text-[9px] font-mono uppercase">
                <span className="px-1.5 py-0.5 bg-[#DB0D75] font-bold">
                  {draft.hero.offerBadgeText}
                </span>
                <span className="text-[#D8E2EB]">{draft.hero.offerHeadline}</span>
              </div>
              <h3 className="font-editorial text-2xl sm:text-3xl font-bold uppercase leading-none">
                {draft.hero.heading}
              </h3>
              <p className="text-[11px] text-[#D8E2EB] leading-relaxed">{draft.hero.description}</p>
              <div className="flex flex-wrap gap-2 pt-1">
                <span className="px-3 py-2 bg-[#DB0D75] text-white font-mono text-[10px] font-semibold uppercase">
                  {draft.hero.primaryCtaLabel} →
                </span>
                <span className="px-3 py-2 border border-[#D8E2EB] text-white font-mono text-[10px] font-semibold uppercase">
                  {draft.hero.secondaryCtaLabel}
                </span>
              </div>
            </div>

            <div className="p-3 bg-white space-y-1.5">
              <p className="font-mono text-[9px] uppercase text-[var(--ink-muted)]">
                ACTIVE SECTION ORDER ({sortedSections.filter((s) => s.enabled).length} ENABLED):
              </p>
              <div className="flex flex-wrap gap-1">
                {sortedSections
                  .filter((s) => s.enabled)
                  .map((s) => (
                    <StatusBadge key={s.id} label={s.label} tone="ice" />
                  ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
