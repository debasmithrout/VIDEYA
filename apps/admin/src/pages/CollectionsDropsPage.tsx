import { FormEvent, useState } from 'react';
import { Calendar, Eye, Plus, ShieldAlert, X } from 'lucide-react';
import { PageHeader, PermissionRequired, StatusBadge } from '@/components/common/AdminPrimitives';
import { useAdminAuth } from '@/context/AdminAuthContext';
import { useAdminStore } from '@/context/AdminStoreContext';
import type { AdminCollection, DropPhase, DropScheduleItem } from '@/types/admin';

export function CollectionsDropsPage() {
  return (
    <PermissionRequired permission="collections:read">
      <CollectionsDropsContent />
    </PermissionRequired>
  );
}

function CollectionsDropsContent() {
  const { hasPermission } = useAdminAuth();
  const {
    collections,
    drops,
    products,
    saveCollection,
    toggleCollectionPublished,
    saveDrop,
  } = useAdminStore();

  const canWrite = hasPermission('collections:write');
  const [tab, setTab] = useState<'collections' | 'drops'>('collections');
  const [editingCol, setEditingCol] = useState<{ col: AdminCollection; isNew: boolean } | null>(null);
  const [editingDrop, setEditingDrop] = useState<{ drop: DropScheduleItem; isNew: boolean } | null>(null);
  const [previewCol, setPreviewCol] = useState<AdminCollection | null>(null);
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
      <div className="flex gap-2 border-b border-[var(--border-subtle)] pb-3">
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
      </div>

      {tab === 'collections' ? (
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
      ) : (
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
    </div>
  );
}
