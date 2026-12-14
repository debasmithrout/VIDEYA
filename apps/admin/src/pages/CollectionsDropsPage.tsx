import { FormEvent, useState } from 'react';
import { ArrowDown, ArrowUp, Calendar, Eye, Plus, ShieldAlert, Sparkles, X } from 'lucide-react';
import { PageHeader, PermissionRequired, StatusBadge } from '@/components/common/AdminPrimitives';
import { V1_ADMIN_SCOPE } from '@/config/v1Scope';
import { useAdminAuth } from '@/context/AdminAuthContext';
import { useAdminStore } from '@/context/AdminStoreContext';
import type {
  AdminCollection,
  AdminLookbookOutfit,
  DropPhase,
  DropScheduleItem,
} from '@/types/admin';

const RUNWAY_MODEL_PRESETS = [
  { label: 'Runway Look 01', cutout: '/images/runway/look-01-cutout.png', portrait: '/images/runway/look-01.jpg' },
  { label: 'Runway Look 02', cutout: '/images/runway/look-02-cutout.png', portrait: '/images/runway/look-02.jpg' },
  { label: 'Runway Look 03', cutout: '/images/runway/look-03-cutout.png', portrait: '/images/runway/look-03.jpg' },
  { label: 'Runway Look 04', cutout: '/images/runway/look-04-cutout.png', portrait: '/images/runway/look-04.jpg' },
  { label: 'Runway Look 05', cutout: '/images/runway/look-05-cutout.png', portrait: '/images/runway/look-05.jpg' },
  { label: 'Runway Look 06', cutout: '/images/runway/look-06-cutout.png', portrait: '/images/runway/look-06.jpg' },
];

function resolveCustomerAssetUrl(path: string): string {
  if (!path) return '';
  if (path.startsWith('http://') || path.startsWith('https://')) return path;
  const customerOrigin = (import.meta.env.VITE_CUSTOMER_APP_URL as string | undefined)?.replace(/\/$/, '');
  if (customerOrigin && path.startsWith('/')) {
    return `${customerOrigin}${path}`;
  }
  return path;
}

export function CollectionsDropsPage() {
  return (
    <PermissionRequired permission="collections:read">
      <CollectionsDropsContent />
    </PermissionRequired>
  );
}

export function CollectionsDropsContent() {
  const { hasPermission } = useAdminAuth();
  const {
    usingDevFixtures,
    collections,
    drops,
    lookbookOutfits,
    products,
    saveCollection,
    toggleCollectionPublished,
    saveDrop,
    saveLookbookOutfit,
    toggleLookbookPublished,
  } = useAdminStore();

  const canWrite = hasPermission('collections:write');
  const [tab, setTab] = useState<'collections' | 'drops' | 'lookbook'>('collections');
  const [editingCol, setEditingCol] = useState<{ col: AdminCollection; isNew: boolean } | null>(null);
  const [editingDrop, setEditingDrop] = useState<{ drop: DropScheduleItem; isNew: boolean } | null>(null);
  const [editingLook, setEditingLook] = useState<{ look: AdminLookbookOutfit; isNew: boolean } | null>(null);
  const [previewCol, setPreviewCol] = useState<AdminCollection | null>(null);
  const [previewLook, setPreviewLook] = useState<AdminLookbookOutfit | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const handleSaveCollection = (e: FormEvent) => {
    e.preventDefault();
    if (!editingCol || !canWrite) return;
    if (!editingCol.col.title.trim()) return;
    saveCollection(editingCol.col, editingCol.isNew);
    setFeedback(`Saved collection "${editingCol.col.title}".`);
    setEditingCol(null);
  };

  const handleSaveDrop = (e: FormEvent) => {
    e.preventDefault();
    if (!editingDrop || !canWrite) return;
    if (!editingDrop.drop.title.trim()) return;
    saveDrop(editingDrop.drop, editingDrop.isNew);
    setFeedback(`Scheduled drop "${editingDrop.drop.code} — ${editingDrop.drop.title}".`);
    setEditingDrop(null);
  };

  const handleSaveLook = (e: FormEvent) => {
    e.preventDefault();
    if (!editingLook || !canWrite) return;
    if (!editingLook.look.title.trim() || !editingLook.look.lookCode.trim()) return;
    if (editingLook.look.productIds.length === 0) return;
    saveLookbookOutfit(editingLook.look, editingLook.isNew);
    setFeedback(
      `Saved Lookbook entry "${editingLook.look.lookCode} — ${editingLook.look.title}" to session draft (awaiting backend /api/v1/admin/lookbook sync).`
    );
    setEditingLook(null);
  };

  const moveLookProduct = (index: number, direction: -1 | 1) => {
    if (!editingLook) return;
    const ids = [...editingLook.look.productIds];
    const target = index + direction;
    if (target < 0 || target >= ids.length) return;
    const [moved] = ids.splice(index, 1);
    ids.splice(target, 0, moved);
    setEditingLook({
      ...editingLook,
      look: { ...editingLook.look, productIds: ids },
    });
  };

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="MERCHANDISING & IST SCHEDULER"
        title="Collections & Drop Scheduler"
        description="Manage collection taxonomy, product ordering, IST launch/closing windows, and scheduled capsule drops."
        actions={
          canWrite && (
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() =>
                  setEditingCol({
                    isNew: true,
                    col: {
                      id: `col-${Date.now()}`,
                      slug: `collection-${Date.now()}`,
                      title: '',
                      description: '',
                      coverImageUrl: '/images/cat-tailoring.jpg',
                      productIds: [],
                      sortOrder: collections.length + 1,
                      published: false,
                      launchDateIst: '2026-12-12T11:00',
                      closingDateIst: null,
                    },
                  })
                }
                className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#134371] hover:bg-[#DB0D75] text-white font-mono text-xs uppercase rounded-sharp cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> New Collection
              </button>
              <button
                type="button"
                onClick={() =>
                  setEditingDrop({
                    isNew: true,
                    drop: {
                      id: `drp-${Date.now()}`,
                      code: `RELEASE 0${drops.length + 4}`,
                      title: '',
                      phase: 'upcoming',
                      launchDateIst: '2026-12-20T12:00',
                      endDateIst: '2027-01-10T23:59',
                      campaignBannerUrl: '/images/drop-01.jpg',
                      productIds: [],
                      preOrderEnabled: true,
                      autoPublishBlockedReason:
                        'Manual approval required until backend IST scheduler cron runs.',
                    },
                  })
                }
                className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#DB0D75] hover:bg-[#134371] text-white font-mono text-xs uppercase rounded-sharp cursor-pointer"
              >
                <Calendar className="w-3.5 h-3.5" /> Schedule Drop
              </button>
              <button
                type="button"
                onClick={() => {
                  const nextNum = lookbookOutfits.length + 1;
                  const code = `LOOK ${String(nextNum).padStart(2, '0')}`;
                  setEditingLook({
                    isNew: true,
                    look: {
                      id: `look-${String(nextNum).padStart(2, '0')}-${Date.now()}`,
                      lookCode: code,
                      title: '',
                      subtitle: '',
                      editorialDescription: '',
                      modelImage: '/images/runway/look-01.jpg',
                      modelCutoutImage: '/images/runway/look-01-cutout.png',
                      productIds: products[0] ? [products[0].id] : [],
                      displayOrder: nextNum,
                      published: false,
                      campaignLabel: 'FW26 SHOWROOM · DRAFT',
                    },
                  });
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-[#134371] bg-white hover:bg-[#134371] hover:text-white text-[#134371] font-mono text-xs uppercase rounded-sharp cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" /> New Look
              </button>
            </div>
          )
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

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-[var(--border-subtle)] pb-3">
        <button
          type="button"
          onClick={() => setTab('collections')}
          className={`px-4 py-2 font-mono text-xs uppercase font-semibold rounded-sharp cursor-pointer ${
            tab === 'collections' ? 'bg-[#134371] text-white' : 'bg-white text-[#134371]'
          }`}
        >
          Collections ({collections.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('drops')}
          className={`px-4 py-2 font-mono text-xs uppercase font-semibold rounded-sharp cursor-pointer ${
            tab === 'drops' ? 'bg-[#DB0D75] text-white' : 'bg-white text-[#134371]'
          }`}
        >
          Drop Scheduler IST ({drops.length})
        </button>
        {V1_ADMIN_SCOPE.enableLookbookCms && (
          <button
            type="button"
            onClick={() => setTab('lookbook')}
            className={`px-4 py-2 font-mono text-xs uppercase font-semibold rounded-sharp cursor-pointer ${
              tab === 'lookbook' ? 'bg-[#134371] text-white' : 'bg-white text-[#134371]'
            }`}
          >
            Editorial Looks ({lookbookOutfits.length})
          </button>
        )}
      </div>

      {tab === 'collections' || (!V1_ADMIN_SCOPE.enableLookbookCms && tab === 'lookbook') ? (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {collections
            .slice()
            .sort((a, b) => a.sortOrder - b.sortOrder)
            .map((col) => (
              <article
                key={col.id}
                className="bg-white border border-[var(--border-subtle)] rounded-arch p-5 flex flex-col justify-between gap-4 card-elevation"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-[10px] text-[var(--ink-muted)]">
                      ORDER #{col.sortOrder} · /{col.slug}
                    </span>
                    <StatusBadge
                      label={col.published ? 'PUBLISHED' : 'DRAFT'}
                      tone={col.published ? 'navy' : 'fuchsia'}
                    />
                  </div>
                  <h2 className="text-lg font-bold text-[#134371] uppercase">{col.title}</h2>
                  <p className="text-xs text-[var(--ink-secondary)] leading-relaxed">{col.description}</p>
                  <p className="font-mono text-[10px] text-[var(--ink-muted)]">
                    Launch (IST): {col.launchDateIst.replace('T', ' ')} · {col.productIds.length} products
                  </p>
                </div>

                <div className="pt-3 border-t border-[var(--border-subtle)] flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => setPreviewCol(col)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 border border-[var(--border-subtle)] text-[10px] font-mono uppercase rounded-sharp cursor-pointer"
                  >
                    <Eye className="w-3 h-3" /> Preview
                  </button>
                  {canWrite && (
                    <>
                      <button
                        type="button"
                        onClick={() => setEditingCol({ col: { ...col }, isNew: false })}
                        className="px-2.5 py-1 border border-[var(--border-strong)] text-[10px] font-mono uppercase rounded-sharp cursor-pointer"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleCollectionPublished(col.id, !col.published)}
                        className="px-2.5 py-1 bg-[#134371] text-white text-[10px] font-mono uppercase rounded-sharp cursor-pointer"
                      >
                        {col.published ? 'Unpublish' : 'Publish'}
                      </button>
                    </>
                  )}
                </div>
              </article>
            ))}
        </div>
      ) : tab === 'drops' ? (
        <div className="space-y-4">
          <div className="p-3.5 bg-white border border-[var(--border-subtle)] rounded-arch flex items-start gap-2.5 text-xs">
            <ShieldAlert className="w-4 h-4 text-[#DB0D75] shrink-0 mt-0.5" />
            <span>
              Safeguard Active: Scheduled drops in IST will <strong>not</strong> flip live automatically on the customer storefront until backend scheduler endpoints & database cron triggers are active.
            </span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {drops.map((d) => (
              <div
                key={d.id}
                className="bg-white border border-[var(--border-subtle)] rounded-arch p-5 space-y-3 card-elevation"
              >
                <div className="flex items-center justify-between">
                  <span className="font-mono text-xs font-bold text-[#134371]">{d.code}</span>
                  <StatusBadge
                    label={d.phase}
                    tone={d.phase === 'live' ? 'fuchsia' : d.phase === 'upcoming' ? 'navy' : 'ice'}
                  />
                </div>
                <h3 className="text-lg font-bold text-[#134371] uppercase">{d.title}</h3>
                <div className="font-mono text-[10px] space-y-0.5 text-[var(--ink-secondary)]">
                  <div>Launch: {d.launchDateIst.replace('T', ' ')} IST</div>
                  <div>End: {d.endDateIst.replace('T', ' ')} IST</div>
                  <div>Included Products: {d.productIds.length}</div>
                  <div>Pre-Order: {d.preOrderEnabled ? 'Enabled' : 'Disabled'}</div>
                </div>
                <p className="text-[11px] p-2 bg-[#D8E2EB]/35 rounded-sharp text-[var(--ink-secondary)]">
                  {d.autoPublishBlockedReason}
                </p>
                {canWrite && (
                  <button
                    type="button"
                    onClick={() => setEditingDrop({ drop: { ...d }, isNew: false })}
                    className="px-3 py-1.5 bg-[#134371] hover:bg-[#DB0D75] text-white font-mono text-[10px] uppercase rounded-sharp cursor-pointer"
                  >
                    Edit Schedule
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="p-3.5 bg-white border border-[var(--border-subtle)] rounded-arch flex items-start gap-2.5 text-xs">
            <ShieldAlert className="w-4 h-4 text-[#DB0D75] shrink-0 mt-0.5" />
            <span>
              <strong>{usingDevFixtures ? 'Session Draft Adapter:' : 'Backend Endpoint Pending:'}</strong> Editorial Lookbook curation edits update the local Admin session only until backend endpoints (<code>GET /api/v1/lookbook</code>, <code>POST /api/v1/admin/lookbook</code>, <code>PATCH /api/v1/admin/lookbook/:id</code>) are wired in a future backend release.
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {lookbookOutfits
              .slice()
              .sort((a, b) => a.displayOrder - b.displayOrder)
              .map((look) => {
                const resolvedPieces = look.productIds
                  .map((id) => products.find((p) => p.id === id))
                  .filter((p): p is NonNullable<typeof p> => Boolean(p));
                const previewImg = resolveCustomerAssetUrl(look.modelCutoutImage || look.modelImage);
                return (
                  <article
                    key={look.id}
                    className="bg-white border border-[var(--border-subtle)] rounded-arch p-5 flex flex-col justify-between gap-4 card-elevation"
                  >
                    <div className="space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-[10px] text-[var(--ink-muted)]">
                          ORDER #{look.displayOrder} · {look.lookCode}
                        </span>
                        <StatusBadge
                          label={look.published ? 'PUBLISHED' : 'DRAFT'}
                          tone={look.published ? 'navy' : 'fuchsia'}
                        />
                      </div>

                      <div className="flex gap-3 items-start">
                        <div className="w-16 h-24 shrink-0 bg-[#D8E2EB]/40 border border-[var(--border-subtle)] rounded-sharp overflow-hidden flex items-center justify-center">
                          {previewImg ? (
                            <img
                              src={previewImg}
                              alt={look.title}
                              onError={(e) => {
                                e.currentTarget.style.display = 'none';
                              }}
                              className="w-full h-full object-contain"
                            />
                          ) : (
                            <span className="font-mono text-[9px] text-[var(--ink-muted)] uppercase">Studio</span>
                          )}
                        </div>
                        <div className="min-w-0 space-y-1">
                          <h3 className="text-base font-bold text-[#134371] uppercase leading-tight">
                            {look.title}
                          </h3>
                          <p className="text-xs text-[var(--ink-secondary)] line-clamp-2">{look.subtitle}</p>
                          <p className="font-mono text-[10px] text-[#DB0D75] uppercase">
                            {resolvedPieces.length} pieces attached
                          </p>
                        </div>
                      </div>

                      <div className="flex flex-wrap gap-1.5">
                        {resolvedPieces.map((piece, idx) => (
                          <span
                            key={piece.id}
                            className="font-mono text-[10px] px-2 py-0.5 bg-[#D8E2EB]/45 text-[#134371] rounded-sharp"
                          >
                            {idx + 1}. {piece.name}
                          </span>
                        ))}
                      </div>
                    </div>

                    <div className="pt-3 border-t border-[var(--border-subtle)] flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => setPreviewLook(look)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 border border-[var(--border-subtle)] text-[10px] font-mono uppercase rounded-sharp cursor-pointer"
                      >
                        <Eye className="w-3 h-3" /> Preview
                      </button>
                      {canWrite && (
                        <>
                          <button
                            type="button"
                            onClick={() => setEditingLook({ look: { ...look, productIds: [...look.productIds] }, isNew: false })}
                            className="px-2.5 py-1 border border-[var(--border-strong)] text-[10px] font-mono uppercase rounded-sharp cursor-pointer"
                          >
                            Edit Look
                          </button>
                          <button
                            type="button"
                            onClick={() => toggleLookbookPublished(look.id, !look.published)}
                            className="px-2.5 py-1 bg-[#134371] text-white text-[10px] font-mono uppercase rounded-sharp cursor-pointer"
                          >
                            {look.published ? 'Unpublish' : 'Publish'}
                          </button>
                        </>
                      )}
                    </div>
                  </article>
                );
              })}
          </div>
        </div>
      )}

      {/* Collection Edit Modal */}
      {editingCol && (
        <div className="fixed inset-0 z-50 bg-[#134371]/60 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveCollection}
            className="bg-white border border-[#134371] rounded-arch max-w-xl w-full p-6 space-y-4 shadow-xl"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold uppercase text-[#134371]">
                {editingCol.isNew ? 'Create Collection' : 'Edit Collection'}
              </h2>
              <button type="button" onClick={() => setEditingCol(null)}>
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <label className="space-y-1">
                <span className="font-mono text-[10px] uppercase">Title *</span>
                <input
                  required
                  value={editingCol.col.title}
                  onChange={(e) =>
                    setEditingCol({ ...editingCol, col: { ...editingCol.col, title: e.target.value } })
                  }
                  className="w-full px-3 py-2 border border-[var(--border-strong)] rounded-sharp"
                />
              </label>
              <label className="space-y-1">
                <span className="font-mono text-[10px] uppercase">Sort Order</span>
                <input
                  type="number"
                  min={1}
                  value={editingCol.col.sortOrder}
                  onChange={(e) =>
                    setEditingCol({
                      ...editingCol,
                      col: { ...editingCol.col, sortOrder: Number(e.target.value) || 1 },
                    })
                  }
                  className="w-full px-3 py-2 border border-[var(--border-strong)] rounded-sharp font-mono"
                />
              </label>
              <label className="space-y-1 col-span-2">
                <span className="font-mono text-[10px] uppercase">Cover Image URL</span>
                <input
                  value={editingCol.col.coverImageUrl}
                  onChange={(e) =>
                    setEditingCol({
                      ...editingCol,
                      col: { ...editingCol.col, coverImageUrl: e.target.value },
                    })
                  }
                  className="w-full px-3 py-2 border border-[var(--border-strong)] rounded-sharp font-mono"
                />
              </label>
              <label className="space-y-1 col-span-2">
                <span className="font-mono text-[10px] uppercase">Description</span>
                <textarea
                  rows={2}
                  value={editingCol.col.description}
                  onChange={(e) =>
                    setEditingCol({
                      ...editingCol,
                      col: { ...editingCol.col, description: e.target.value },
                    })
                  }
                  className="w-full px-3 py-2 border border-[var(--border-strong)] rounded-sharp"
                />
              </label>
              <label className="space-y-1">
                <span className="font-mono text-[10px] uppercase">Launch Date (IST)</span>
                <input
                  type="datetime-local"
                  value={editingCol.col.launchDateIst}
                  onChange={(e) =>
                    setEditingCol({
                      ...editingCol,
                      col: { ...editingCol.col, launchDateIst: e.target.value },
                    })
                  }
                  className="w-full px-3 py-2 border border-[var(--border-strong)] rounded-sharp font-mono"
                />
              </label>
              <div className="space-y-1 col-span-2">
                <span className="font-mono text-[10px] uppercase block">Included Products</span>
                <div className="grid grid-cols-2 gap-1.5 max-h-32 overflow-y-auto border border-[var(--border-subtle)] p-2">
                  {products.map((p) => {
                    const checked = editingCol.col.productIds.includes(p.id);
                    return (
                      <label key={p.id} className="flex items-center gap-1.5 text-[11px]">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) => {
                            const nextIds = e.target.checked
                              ? [...editingCol.col.productIds, p.id]
                              : editingCol.col.productIds.filter((id) => id !== p.id);
                            setEditingCol({
                              ...editingCol,
                              col: { ...editingCol.col, productIds: nextIds },
                            });
                          }}
                        />
                        <span className="truncate">{p.name}</span>
                      </label>
                    );
                  })}
                </div>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingCol(null)}
                className="px-4 py-2 border border-[var(--border-strong)] font-mono text-xs uppercase rounded-sharp"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 bg-[#DB0D75] text-white font-mono text-xs uppercase font-semibold rounded-sharp"
              >
                Save Collection
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Drop Schedule Modal */}
      {editingDrop && (
        <div className="fixed inset-0 z-50 bg-[#134371]/60 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveDrop}
            className="bg-white border border-[#134371] rounded-arch max-w-lg w-full p-6 space-y-4 shadow-xl"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold uppercase text-[#134371]">Schedule Drop (IST)</h2>
              <button type="button" onClick={() => setEditingDrop(null)}>
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <label className="space-y-1">
                <span className="font-mono text-[10px] uppercase">Drop Code</span>
                <input
                  required
                  value={editingDrop.drop.code}
                  onChange={(e) =>
                    setEditingDrop({ ...editingDrop, drop: { ...editingDrop.drop, code: e.target.value } })
                  }
                  className="w-full px-3 py-2 border border-[var(--border-strong)] rounded-sharp font-mono"
                />
              </label>
              <label className="space-y-1">
                <span className="font-mono text-[10px] uppercase">Phase</span>
                <select
                  value={editingDrop.drop.phase}
                  onChange={(e) =>
                    setEditingDrop({
                      ...editingDrop,
                      drop: { ...editingDrop.drop, phase: e.target.value as DropPhase },
                    })
                  }
                  className="w-full px-3 py-2 border border-[var(--border-strong)] rounded-sharp uppercase font-mono"
                >
                  <option value="upcoming">Upcoming</option>
                  <option value="live">Live</option>
                  <option value="past">Past</option>
                </select>
              </label>
              <label className="space-y-1 col-span-2">
                <span className="font-mono text-[10px] uppercase">Drop Campaign Title *</span>
                <input
                  required
                  value={editingDrop.drop.title}
                  onChange={(e) =>
                    setEditingDrop({ ...editingDrop, drop: { ...editingDrop.drop, title: e.target.value } })
                  }
                  className="w-full px-3 py-2 border border-[var(--border-strong)] rounded-sharp"
                />
              </label>
              <label className="space-y-1">
                <span className="font-mono text-[10px] uppercase">Launch Date & Time (IST)</span>
                <input
                  type="datetime-local"
                  value={editingDrop.drop.launchDateIst}
                  onChange={(e) =>
                    setEditingDrop({
                      ...editingDrop,
                      drop: { ...editingDrop.drop, launchDateIst: e.target.value },
                    })
                  }
                  className="w-full px-3 py-2 border border-[var(--border-strong)] rounded-sharp font-mono"
                />
              </label>
              <label className="space-y-1">
                <span className="font-mono text-[10px] uppercase">End Date & Time (IST)</span>
                <input
                  type="datetime-local"
                  value={editingDrop.drop.endDateIst}
                  onChange={(e) =>
                    setEditingDrop({
                      ...editingDrop,
                      drop: { ...editingDrop.drop, endDateIst: e.target.value },
                    })
                  }
                  className="w-full px-3 py-2 border border-[var(--border-strong)] rounded-sharp font-mono"
                />
              </label>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingDrop(null)}
                className="px-4 py-2 border border-[var(--border-strong)] font-mono text-xs uppercase rounded-sharp"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 bg-[#DB0D75] text-white font-mono text-xs uppercase font-semibold rounded-sharp"
              >
                Save Drop
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Collection Preview Modal */}
      {previewCol && (
        <div className="fixed inset-0 z-50 bg-[#134371]/60 flex items-center justify-center p-4">
          <div className="bg-white border border-[#134371] rounded-arch max-w-md w-full p-6 space-y-3 shadow-xl">
            <div className="flex justify-between">
              <h3 className="text-lg font-bold text-[#134371] uppercase">{previewCol.title}</h3>
              <button type="button" onClick={() => setPreviewCol(null)}>
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-xs text-[var(--ink-secondary)]">{previewCol.description}</p>
            <p className="font-mono text-[10px] uppercase text-[#DB0D75]">
              Route: /collections/{previewCol.slug} · {previewCol.productIds.length} SKUs
            </p>
          </div>
        </div>
      )}

      {/* Editorial Look Create / Edit Modal */}
      {editingLook && (
        <div className="fixed inset-0 z-50 bg-[#134371]/60 flex items-center justify-center p-4 overflow-y-auto">
          <form
            onSubmit={handleSaveLook}
            className="bg-white border border-[#134371] rounded-arch max-w-2xl w-full p-6 space-y-4 shadow-xl my-8"
          >
            <div className="flex items-center justify-between">
              <div>
                <p className="font-mono text-[10px] uppercase tracking-widest text-[#DB0D75]">
                  Editorial Showroom Look
                </p>
                <h2 className="text-lg font-bold uppercase text-[#134371]">
                  {editingLook.isNew ? 'Create Lookbook Outfit' : `Edit ${editingLook.look.lookCode}`}
                </h2>
              </div>
              <button type="button" onClick={() => setEditingLook(null)}>
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <label className="space-y-1">
                <span className="font-mono text-[10px] uppercase">Look Code *</span>
                <input
                  required
                  value={editingLook.look.lookCode}
                  onChange={(e) =>
                    setEditingLook({ ...editingLook, look: { ...editingLook.look, lookCode: e.target.value } })
                  }
                  className="w-full px-3 py-2 border border-[var(--border-strong)] rounded-sharp font-mono uppercase"
                />
              </label>
              <label className="space-y-1">
                <span className="font-mono text-[10px] uppercase">Display Order</span>
                <input
                  type="number"
                  min={1}
                  value={editingLook.look.displayOrder}
                  onChange={(e) =>
                    setEditingLook({
                      ...editingLook,
                      look: { ...editingLook.look, displayOrder: Math.max(1, Number(e.target.value) || 1) },
                    })
                  }
                  className="w-full px-3 py-2 border border-[var(--border-strong)] rounded-sharp font-mono"
                />
              </label>
              <label className="space-y-1">
                <span className="font-mono text-[10px] uppercase">Campaign Label</span>
                <input
                  value={editingLook.look.campaignLabel || ''}
                  onChange={(e) =>
                    setEditingLook({
                      ...editingLook,
                      look: { ...editingLook.look, campaignLabel: e.target.value },
                    })
                  }
                  className="w-full px-3 py-2 border border-[var(--border-strong)] rounded-sharp font-mono"
                />
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <label className="space-y-1">
                <span className="font-mono text-[10px] uppercase">Look Title *</span>
                <input
                  required
                  value={editingLook.look.title}
                  onChange={(e) =>
                    setEditingLook({ ...editingLook, look: { ...editingLook.look, title: e.target.value } })
                  }
                  className="w-full px-3 py-2 border border-[var(--border-strong)] rounded-sharp"
                />
              </label>
              <label className="space-y-1">
                <span className="font-mono text-[10px] uppercase">Subtitle *</span>
                <input
                  required
                  value={editingLook.look.subtitle}
                  onChange={(e) =>
                    setEditingLook({ ...editingLook, look: { ...editingLook.look, subtitle: e.target.value } })
                  }
                  className="w-full px-3 py-2 border border-[var(--border-strong)] rounded-sharp"
                />
              </label>
              <label className="space-y-1 sm:col-span-2">
                <span className="font-mono text-[10px] uppercase">Editorial Description</span>
                <textarea
                  rows={2}
                  value={editingLook.look.editorialDescription}
                  onChange={(e) =>
                    setEditingLook({
                      ...editingLook,
                      look: { ...editingLook.look, editorialDescription: e.target.value },
                    })
                  }
                  className="w-full px-3 py-2 border border-[var(--border-strong)] rounded-sharp"
                />
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <label className="space-y-1">
                <span className="font-mono text-[10px] uppercase">Approved Model Cutout URL</span>
                <input
                  value={editingLook.look.modelCutoutImage || ''}
                  onChange={(e) =>
                    setEditingLook({
                      ...editingLook,
                      look: { ...editingLook.look, modelCutoutImage: e.target.value },
                    })
                  }
                  className="w-full px-3 py-2 border border-[var(--border-strong)] rounded-sharp font-mono"
                />
              </label>
              <label className="space-y-1">
                <span className="font-mono text-[10px] uppercase">Fallback Portrait Image URL</span>
                <input
                  value={editingLook.look.modelImage}
                  onChange={(e) =>
                    setEditingLook({
                      ...editingLook,
                      look: { ...editingLook.look, modelImage: e.target.value },
                    })
                  }
                  className="w-full px-3 py-2 border border-[var(--border-strong)] rounded-sharp font-mono"
                />
              </label>
              <div className="sm:col-span-2 flex flex-wrap gap-1.5">
                {RUNWAY_MODEL_PRESETS.map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() =>
                      setEditingLook({
                        ...editingLook,
                        look: {
                          ...editingLook.look,
                          modelCutoutImage: preset.cutout,
                          modelImage: preset.portrait,
                        },
                      })
                    }
                    className="px-2 py-1 border border-[var(--border-subtle)] hover:border-[#134371] text-[10px] font-mono uppercase rounded-sharp cursor-pointer"
                  >
                    Use {preset.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div>
                <span className="font-mono text-[10px] uppercase block mb-1.5">
                  Attach Catalog Products *
                </span>
                <div className="space-y-1 max-h-40 overflow-y-auto border border-[var(--border-subtle)] p-2">
                  {products.map((p) => {
                    const checked = editingLook.look.productIds.includes(p.id);
                    return (
                      <label key={p.id} className="flex items-center gap-2 text-[11px]">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) => {
                            const nextIds = e.target.checked
                              ? [...editingLook.look.productIds, p.id]
                              : editingLook.look.productIds.filter((id) => id !== p.id);
                            setEditingLook({
                              ...editingLook,
                              look: { ...editingLook.look, productIds: nextIds },
                            });
                          }}
                        />
                        <span className="truncate">{p.name}</span>
                      </label>
                    );
                  })}
                </div>
              </div>

              <div>
                <span className="font-mono text-[10px] uppercase block mb-1.5">
                  Piece Order in "In This Look" ({editingLook.look.productIds.length})
                </span>
                <div className="space-y-1 max-h-40 overflow-y-auto border border-[var(--border-subtle)] p-2">
                  {editingLook.look.productIds.length === 0 ? (
                    <p className="text-[11px] text-[#DB0D75]">Select at least 1 product for this look.</p>
                  ) : (
                    editingLook.look.productIds.map((pid, idx) => {
                      const prod = products.find((item) => item.id === pid);
                      return (
                        <div
                          key={pid}
                          className="flex items-center justify-between gap-2 px-2 py-1 bg-[#D8E2EB]/30 rounded-sharp"
                        >
                          <span className="text-[11px] truncate">
                            {idx + 1}. {prod?.name ?? pid}
                          </span>
                          <span className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              disabled={idx === 0}
                              onClick={() => moveLookProduct(idx, -1)}
                              aria-label="Move piece up"
                              className="p-0.5 border border-[var(--border-subtle)] disabled:opacity-40 cursor-pointer"
                            >
                              <ArrowUp className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              disabled={idx === editingLook.look.productIds.length - 1}
                              onClick={() => moveLookProduct(idx, 1)}
                              aria-label="Move piece down"
                              className="p-0.5 border border-[var(--border-subtle)] disabled:opacity-40 cursor-pointer"
                            >
                              <ArrowDown className="w-3 h-3" />
                            </button>
                          </span>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-[var(--border-subtle)]">
              <label className="inline-flex items-center gap-2 text-xs">
                <input
                  type="checkbox"
                  checked={editingLook.look.published}
                  onChange={(e) =>
                    setEditingLook({
                      ...editingLook,
                      look: { ...editingLook.look, published: e.target.checked },
                    })
                  }
                />
                <span className="font-mono text-[10px] uppercase">Published on Storefront</span>
              </label>

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setEditingLook(null)}
                  className="px-4 py-2 border border-[var(--border-strong)] font-mono text-xs uppercase rounded-sharp"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={editingLook.look.productIds.length === 0}
                  className="px-4 py-2 bg-[#DB0D75] text-white font-mono text-xs uppercase font-semibold rounded-sharp disabled:opacity-50"
                >
                  Save Look Draft
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Editorial Look Preview Modal */}
      {previewLook && (
        <div className="fixed inset-0 z-50 bg-[#134371]/60 flex items-center justify-center p-4">
          <div className="bg-white border border-[#134371] rounded-arch max-w-lg w-full p-6 space-y-4 shadow-xl">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="font-mono text-[10px] uppercase tracking-widest text-[#DB0D75]">
                  {previewLook.lookCode} · {previewLook.campaignLabel || 'SHOWROOM LOOK'}
                </p>
                <h3 className="text-lg font-bold text-[#134371] uppercase">{previewLook.title}</h3>
              </div>
              <button type="button" onClick={() => setPreviewLook(null)}>
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-xs text-[var(--ink-secondary)]">{previewLook.editorialDescription || previewLook.subtitle}</p>
            <div className="space-y-1.5 border-t border-[var(--border-subtle)] pt-3">
              <p className="font-mono text-[10px] uppercase text-[var(--ink-muted)]">
                Ordered Garments ({previewLook.productIds.length})
              </p>
              {previewLook.productIds.map((pid, idx) => {
                const prod = products.find((p) => p.id === pid);
                return (
                  <div
                    key={pid}
                    className="flex items-center justify-between text-xs px-3 py-1.5 bg-[#D8E2EB]/30 rounded-sharp"
                  >
                    <span>
                      0{idx + 1} · {prod?.name ?? pid}
                    </span>
                    <span className="font-mono text-[11px] font-semibold text-[#134371]">
                      {prod
                        ? `₹${(prod.salePriceInr ?? prod.regularPriceInr).toLocaleString('en-IN')}`
                        : 'Pending SKU'}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
