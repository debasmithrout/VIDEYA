import { FormEvent, useEffect, useMemo, useState } from 'react';
import { ArrowLeftRight, Loader2, Plus, Trash2, Upload, X } from 'lucide-react';
import {
  ConfirmationDialog,
  InlineFeedback,
  MediaThumb,
  ModalPortal,
} from '@/components/common/CommercePrimitives';
import { attachAdminProductImage, uploadAdminSignedMedia } from '@/services/adminOperationsService';
import type {
  AdminFitType,
  AdminProduct,
  AdminProductVariant,
  AdminSizeChartRow,
  AdminSizingCategory,
  GarmentCategory,
  GarmentSize,
  ProductStatus,
} from '@/types/admin';
import { formatInr } from '@/utils/format';
import {
  ACTIVE_SIZES,
  PRODUCT_CATEGORIES,
  ensureFitProfile,
  validateProductForm,
} from './productDisplayHelpers';

export function ProductEditorDrawer({
  editingState,
  usingDevFixtures,
  canReadCost,
  onClose,
  onSave,
}: {
  editingState: { product: AdminProduct; isNew: boolean } | null;
  usingDevFixtures: boolean;
  canReadCost: boolean;
  onClose: () => void;
  onSave: (product: AdminProduct, isNew: boolean) => Promise<void>;
}) {
  const [draft, setDraft] = useState<AdminProduct | null>(null);
  const [initialJson, setInitialJson] = useState('');
  const [saving, setSaving] = useState(false);
  const [uploadingSlot, setUploadingSlot] = useState<'front' | 'back' | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [discardDialogOpen, setDiscardDialogOpen] = useState(false);

  useEffect(() => {
    if (editingState) {
      const cloned = JSON.parse(JSON.stringify(editingState.product)) as AdminProduct;
      setDraft(cloned);
      setInitialJson(JSON.stringify(editingState.product));
      setFormError(null);
      setSaving(false);
      setUploadingSlot(null);
      setDiscardDialogOpen(false);
    } else {
      setDraft(null);
      setInitialJson('');
    }
  }, [editingState]);

  const isDirty = useMemo(() => {
    if (!draft) return false;
    return JSON.stringify(draft) !== initialJson;
  }, [draft, initialJson]);

  const requestClose = () => {
    if (saving || uploadingSlot) return;
    if (isDirty) {
      setDiscardDialogOpen(true);
    } else {
      onClose();
    }
  };

  useEffect(() => {
    if (!editingState) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !discardDialogOpen && !saving && !uploadingSlot) {
        if (isDirty) setDiscardDialogOpen(true);
        else onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [editingState, discardDialogOpen, saving, uploadingSlot, isDirty, onClose]);

  if (!editingState || !draft) return null;

  const isNew = editingState.isNew;
  const profile = ensureFitProfile(draft);
  const effectivePrice = draft.salePriceInr ?? draft.regularPriceInr;
  const grossMarginInr =
    canReadCost && typeof draft.costPriceInr === 'number'
      ? effectivePrice - draft.costPriceInr
      : null;

  const handleUpload = async (slot: 'front' | 'back', file: File) => {
    setUploadingSlot(slot);
    setFormError(null);
    try {
      const uploaded = await uploadAdminSignedMedia(file, 'products', 'image');
      if (!isNew) {
        void attachAdminProductImage(draft.id, {
          publicId: uploaded.publicId,
          url: uploaded.secureUrl,
          alt: slot === 'front' ? draft.name || file.name : `${draft.name || file.name} back`,
          isPrimary: slot === 'front',
          variantType: slot,
        }).catch(() => {});
      }
      setDraft((prev) =>
        prev
          ? {
              ...prev,
              media: {
                ...prev.media,
                ...(slot === 'front'
                  ? { frontImage: uploaded.secureUrl }
                  : { backImage: uploaded.secureUrl }),
              },
            }
          : prev
      );
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : 'Signed Cloudinary upload failed.'
      );
    } finally {
      setUploadingSlot(null);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (saving || uploadingSlot) return;

    const validationError = validateProductForm(draft);
    if (validationError) {
      setFormError(validationError);
      return;
    }

    const cleanSlug =
      draft.slug.trim() ||
      draft.name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '');

    setSaving(true);
    setFormError(null);
    try {
      await onSave(
        {
          ...draft,
          name: draft.name.trim(),
          skuPrefix: draft.skuPrefix.trim(),
          slug: cleanSlug,
        },
        isNew
      );
      onClose();
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : 'Failed to save product changes.'
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalPortal>
      <div
        className="fixed inset-0 z-50 bg-[#101820]/55 backdrop-blur-[2px] flex justify-end"
        onClick={(e) => {
          if (e.target === e.currentTarget) requestClose();
        }}
      >
        <div
          role="dialog"
          aria-modal="true"
          aria-label={isNew ? 'Create Product' : `Edit ${draft.name}`}
          className="w-full max-w-4xl bg-[#F5F7FA] h-full overflow-y-auto shadow-2xl border-l border-[#E2E8F0] flex flex-col"
        >
          {/* Sticky Drawer Header */}
          <div className="sticky top-0 z-10 bg-white border-b border-[#E2E8F0] px-5 py-4 flex items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-[#0A84FF]">
                  {isNew ? 'NEW CATALOG SKU' : `EDIT PRODUCT · ${draft.skuPrefix}`}
                </span>
                {isDirty && (
                  <span className="px-2 py-0.5 rounded-full bg-[#D97706]/12 text-[#B45309] font-mono text-[10px] font-semibold">
                    Unsaved Changes
                  </span>
                )}
              </div>
              <h2 className="text-lg sm:text-xl font-bold text-[#111827]">
                {draft.name || 'Untitled Garment'}
              </h2>
            </div>
            <button
              type="button"
              disabled={saving || Boolean(uploadingSlot)}
              onClick={requestClose}
              aria-label="Close product editor"
              className="p-2 rounded-[8px] border border-[#E2E8F0] bg-white text-[#475569] hover:text-[#111827] hover:bg-[#F8FAFC] disabled:opacity-50 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <form onSubmit={handleSubmit} className="p-5 space-y-5">
            {formError && (
              <InlineFeedback
                tone="error"
                message={formError}
                onDismiss={() => setFormError(null)}
              />
            )}

            {/* A. Basic Info */}
            <fieldset className="admin-card p-4 space-y-3">
              <legend className="text-xs font-bold uppercase tracking-[0.08em] text-[#111827]">
                A. Basic Information
              </legend>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <label className="space-y-1">
                  <span className="text-[11px] font-semibold text-[#475569]">
                    Product Name <span className="text-[#DC2626]">*</span>
                  </span>
                  <input
                    required
                    value={draft.name}
                    onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                    placeholder="e.g. Kuro Architectural Blazer"
                    className="w-full px-3 py-2 bg-white border border-[#E2E8F0] rounded-[8px] focus:outline-none focus:border-[#0A84FF]"
                  />
                </label>

                <label className="space-y-1">
                  <span className="text-[11px] font-semibold text-[#475569]">
                    SKU Prefix <span className="text-[#DC2626]">*</span>
                  </span>
                  <input
                    required
                    value={draft.skuPrefix}
                    onChange={(e) => setDraft({ ...draft, skuPrefix: e.target.value })}
                    placeholder="e.g. VDY-TL-01"
                    className="w-full px-3 py-2 bg-white border border-[#E2E8F0] rounded-[8px] font-mono focus:outline-none focus:border-[#0A84FF]"
                  />
                </label>

                <label className="space-y-1">
                  <span className="text-[11px] font-semibold text-[#475569]">Category</span>
                  <select
                    value={draft.category}
                    onChange={(e) =>
                      setDraft({ ...draft, category: e.target.value as GarmentCategory })
                    }
                    className="w-full px-3 py-2 bg-white border border-[#E2E8F0] rounded-[8px] uppercase text-xs focus:outline-none focus:border-[#0A84FF]"
                  >
                    {PRODUCT_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="space-y-1">
                  <span className="text-[11px] font-semibold text-[#475569]">Collection &amp; Line</span>
                  <input
                    value={draft.collection}
                    onChange={(e) => setDraft({ ...draft, collection: e.target.value })}
                    className="w-full px-3 py-2 bg-white border border-[#E2E8F0] rounded-[8px] focus:outline-none focus:border-[#0A84FF]"
                  />
                </label>

                <label className="space-y-1">
                  <span className="text-[11px] font-semibold text-[#475569]">Style Tag</span>
                  <input
                    placeholder="e.g. tailored, heavyweight, minimalist"
                    value={draft.styleTag ?? ''}
                    onChange={(e) => setDraft({ ...draft, styleTag: e.target.value })}
                    className="w-full px-3 py-2 bg-white border border-[#E2E8F0] rounded-[8px] focus:outline-none focus:border-[#0A84FF]"
                  />
                </label>

                <label className="space-y-1">
                  <span className="text-[11px] font-semibold text-[#475569]">URL Slug</span>
                  <input
                    value={draft.slug}
                    onChange={(e) => setDraft({ ...draft, slug: e.target.value })}
                    placeholder="auto-generated-from-title"
                    className="w-full px-3 py-2 bg-white border border-[#E2E8F0] rounded-[8px] font-mono text-[11px] focus:outline-none focus:border-[#0A84FF]"
                  />
                </label>

                <label className="space-y-1 sm:col-span-2">
                  <span className="text-[11px] font-semibold text-[#475569]">Description</span>
                  <textarea
                    rows={2}
                    value={draft.description}
                    onChange={(e) => setDraft({ ...draft, description: e.target.value })}
                    className="w-full px-3 py-2 bg-white border border-[#E2E8F0] rounded-[8px] focus:outline-none focus:border-[#0A84FF]"
                  />
                </label>
              </div>
            </fieldset>

            {/* B. Pricing & Visibility */}
            <fieldset className="admin-card p-4 space-y-3">
              <legend className="text-xs font-bold uppercase tracking-[0.08em] text-[#111827]">
                B. Pricing &amp; Publishing Status (INR)
              </legend>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                <label className="space-y-1">
                  <span className="text-[11px] font-semibold text-[#475569]">
                    Regular Price <span className="text-[#DC2626]">*</span>
                  </span>
                  <input
                    type="number"
                    min={1}
                    required
                    value={draft.regularPriceInr}
                    onChange={(e) =>
                      setDraft({ ...draft, regularPriceInr: Number(e.target.value) || 0 })
                    }
                    className="w-full px-3 py-2 bg-white border border-[#E2E8F0] rounded-[8px] font-mono focus:outline-none focus:border-[#0A84FF]"
                  />
                </label>

                <label className="space-y-1">
                  <span className="text-[11px] font-semibold text-[#475569]">Sale Price (Optional)</span>
                  <input
                    type="number"
                    min={0}
                    value={draft.salePriceInr ?? ''}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        salePriceInr: e.target.value ? Number(e.target.value) : null,
                      })
                    }
                    className="w-full px-3 py-2 bg-white border border-[#E2E8F0] rounded-[8px] font-mono focus:outline-none focus:border-[#0A84FF]"
                  />
                </label>

                {canReadCost ? (
                  <label className="space-y-1">
                    <span className="text-[11px] font-semibold text-[#B91C1C]">
                      Cost Price (OWNER Only)
                    </span>
                    <input
                      type="number"
                      min={0}
                      value={draft.costPriceInr ?? ''}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          costPriceInr: e.target.value ? Number(e.target.value) : null,
                        })
                      }
                      className="w-full px-3 py-2 bg-white border border-[#DC2626]/35 rounded-[8px] font-mono focus:outline-none focus:border-[#0A84FF]"
                    />
                  </label>
                ) : (
                  <div className="space-y-1">
                    <span className="text-[11px] font-semibold text-[#64748B]">Cost Price</span>
                    <div className="px-3 py-2 bg-[#F1F5F9] border border-[#E2E8F0] rounded-[8px] font-mono text-[10px] text-[#64748B]">
                      OWNER ROLE ONLY
                    </div>
                  </div>
                )}

                <label className="space-y-1">
                  <span className="text-[11px] font-semibold text-[#475569]">Visibility Status</span>
                  <select
                    value={draft.status}
                    onChange={(e) =>
                      setDraft({ ...draft, status: e.target.value as ProductStatus })
                    }
                    className="w-full px-3 py-2 bg-white border border-[#E2E8F0] rounded-[8px] font-mono text-xs uppercase focus:outline-none focus:border-[#0A84FF]"
                  >
                    <option value="draft">Draft</option>
                    <option value="published">Published</option>
                    <option value="archived">Archived</option>
                  </select>
                </label>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#F1F5F9] text-xs">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={draft.preOrderEnabled}
                    onChange={(e) => setDraft({ ...draft, preOrderEnabled: e.target.checked })}
                    className="rounded border-[#CBD5E1] text-[#0A84FF] focus:ring-[#0A84FF]"
                  />
                  <span className="font-medium text-[#111827]">Enable Pre-Order Window</span>
                </label>

                {grossMarginInr !== null && (
                  <span className="font-mono text-[11px] text-[#475569] tabular-nums">
                    Estimated Gross Margin:{' '}
                    <strong className={grossMarginInr >= 0 ? 'text-[#16A34A]' : 'text-[#DC2626]'}>
                      {formatInr(grossMarginInr)}
                    </strong>
                  </span>
                )}
              </div>
            </fieldset>

            {/* C. Media & D. Garment Specifications */}
            <fieldset className="admin-card p-4 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <legend className="text-xs font-bold uppercase tracking-[0.08em] text-[#111827]">
                  C. Media &amp; D. Garment Specifications
                </legend>
                <button
                  type="button"
                  onClick={() =>
                    setDraft({
                      ...draft,
                      media: {
                        ...draft.media,
                        frontImage: draft.media.backImage,
                        backImage: draft.media.frontImage,
                      },
                    })
                  }
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[6px] border border-[#E2E8F0] bg-white hover:bg-[#F8FAFC] text-[11px] font-medium text-[#111827] cursor-pointer"
                >
                  <ArrowLeftRight className="w-3 h-3" />
                  Swap Front / Back
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                {(['front', 'back'] as const).map((slot) => {
                  const isFront = slot === 'front';
                  const urlVal = isFront ? draft.media.frontImage : draft.media.backImage;
                  return (
                    <div
                      key={slot}
                      className="rounded-[10px] border border-[#E2E8F0] bg-[#F8FAFC] p-3 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold text-[#111827]">
                          {isFront ? 'Primary / Front Image' : 'Secondary / Back Image'}
                        </span>
                        {!usingDevFixtures && (
                          <label className="inline-flex items-center gap-1 px-2 py-1 rounded-[6px] bg-white border border-[#E2E8F0] hover:border-[#0A84FF] text-[11px] font-semibold text-[#0A84FF] cursor-pointer">
                            {uploadingSlot === slot ? (
                              <Loader2 className="w-3 h-3 animate-spin" />
                            ) : (
                              <Upload className="w-3 h-3" />
                            )}
                            {uploadingSlot === slot ? 'Uploading...' : 'Upload Signed'}
                            <input
                              type="file"
                              accept="image/jpeg,image/png,image/webp"
                              disabled={uploadingSlot !== null}
                              onChange={(e) => {
                                const file = e.target.files?.[0];
                                e.target.value = '';
                                if (file) void handleUpload(slot, file);
                              }}
                              className="sr-only"
                            />
                          </label>
                        )}
                      </div>

                      <div className="flex items-center gap-3">
                        <MediaThumb
                          src={urlVal}
                          alt={`${draft.name || 'Product'} ${slot}`}
                          fallbackCode={slot.toUpperCase()}
                          sizeClass="w-12 h-12"
                        />
                        <input
                          value={urlVal}
                          onChange={(e) =>
                            setDraft({
                              ...draft,
                              media: {
                                ...draft.media,
                                ...(isFront
                                  ? { frontImage: e.target.value }
                                  : { backImage: e.target.value }),
                              },
                            })
                          }
                          placeholder="https://res.cloudinary.com/..."
                          className="flex-1 min-w-0 px-3 py-2 bg-white border border-[#E2E8F0] rounded-[8px] font-mono text-[11px] focus:outline-none focus:border-[#0A84FF]"
                        />
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
                <label className="space-y-1">
                  <span className="text-[11px] font-semibold text-[#475569]">Video URL (Optional)</span>
                  <input
                    value={draft.media.videoUrl ?? ''}
                    onChange={(e) =>
                      setDraft({ ...draft, media: { ...draft.media, videoUrl: e.target.value } })
                    }
                    placeholder="https://res.cloudinary.com/.../video.mp4"
                    className="w-full px-3 py-2 bg-white border border-[#E2E8F0] rounded-[8px] font-mono text-[11px]"
                  />
                </label>

                <label className="space-y-1">
                  <span className="text-[11px] font-semibold text-[#475569]">3D GLB/GLTF Model URL</span>
                  <input
                    value={draft.media.model3DUrl ?? ''}
                    onChange={(e) =>
                      setDraft({ ...draft, media: { ...draft.media, model3DUrl: e.target.value } })
                    }
                    placeholder="/models/garment.glb"
                    className="w-full px-3 py-2 bg-white border border-[#E2E8F0] rounded-[8px] font-mono text-[11px]"
                  />
                </label>

                <label className="space-y-1">
                  <span className="text-[11px] font-semibold text-[#475569]">Fabric Composition</span>
                  <input
                    value={draft.specs.fabric}
                    onChange={(e) =>
                      setDraft({ ...draft, specs: { ...draft.specs, fabric: e.target.value } })
                    }
                    className="w-full px-3 py-2 bg-white border border-[#E2E8F0] rounded-[8px]"
                  />
                </label>

                <label className="space-y-1">
                  <span className="text-[11px] font-semibold text-[#475569]">GSM Weight</span>
                  <input
                    value={draft.specs.gsm}
                    onChange={(e) =>
                      setDraft({ ...draft, specs: { ...draft.specs, gsm: e.target.value } })
                    }
                    className="w-full px-3 py-2 bg-white border border-[#E2E8F0] rounded-[8px]"
                  />
                </label>

                <label className="space-y-1">
                  <span className="text-[11px] font-semibold text-[#475569]">Fit &amp; Silhouette</span>
                  <input
                    value={draft.specs.fit}
                    onChange={(e) =>
                      setDraft({ ...draft, specs: { ...draft.specs, fit: e.target.value } })
                    }
                    className="w-full px-3 py-2 bg-white border border-[#E2E8F0] rounded-[8px]"
                  />
                </label>

                <label className="space-y-1">
                  <span className="text-[11px] font-semibold text-[#475569]">Care Instructions</span>
                  <input
                    value={draft.specs.careInstructions}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        specs: { ...draft.specs, careInstructions: e.target.value },
                      })
                    }
                    className="w-full px-3 py-2 bg-white border border-[#E2E8F0] rounded-[8px]"
                  />
                </label>
              </div>
            </fieldset>

            {/* E. Size & Color Variants */}
            <fieldset className="admin-card p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <legend className="text-xs font-bold uppercase tracking-[0.08em] text-[#111827]">
                  E. Variants (Size × Color × SKU × Stock)
                </legend>
                <button
                  type="button"
                  onClick={() => {
                    const nextSize =
                      ACTIVE_SIZES.find((s) => !draft.variants.some((v) => v.size === s)) ?? 'M';
                    const newVariant: AdminProductVariant = {
                      id: `${draft.skuPrefix}-${nextSize}-${Date.now()}`.toLowerCase(),
                      sku: `${draft.skuPrefix || 'VDY'}-${nextSize}`,
                      size: nextSize,
                      colorName: draft.specs.color || 'Midnight Navy',
                      colorHex: '#101820',
                      stockQty: 0,
                      lowStockThreshold: 5,
                      priceOverrideInr: null,
                    };
                    setDraft({ ...draft, variants: [...draft.variants, newVariant] });
                  }}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-[8px] bg-[#0A84FF]/10 hover:bg-[#0A84FF] text-[#0369A1] hover:text-white text-xs font-semibold transition-colors cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add Variant Row
                </button>
              </div>

              <div className="space-y-2">
                {draft.variants.map((v, idx) => (
                  <div
                    key={v.id}
                    className="grid grid-cols-12 gap-2 items-center bg-[#F8FAFC] border border-[#E2E8F0] rounded-[8px] p-2.5 text-xs"
                  >
                    <select
                      value={v.size}
                      aria-label={`Variant ${idx + 1} size`}
                      onChange={(e) => {
                        const next = [...draft.variants];
                        next[idx] = { ...v, size: e.target.value as GarmentSize };
                        setDraft({ ...draft, variants: next });
                      }}
                      className="col-span-4 sm:col-span-2 px-2 py-1.5 bg-white border border-[#E2E8F0] rounded-[6px] font-mono"
                    >
                      {!ACTIVE_SIZES.includes(v.size) && (
                        <option value={v.size} disabled>
                          {v.size} (v1.1)
                        </option>
                      )}
                      {ACTIVE_SIZES.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>

                    <div className="col-span-8 sm:col-span-3 flex items-center gap-1.5">
                      <input
                        type="color"
                        value={v.colorHex || '#101820'}
                        aria-label={`Variant ${idx + 1} swatch hex`}
                        onChange={(e) => {
                          const next = [...draft.variants];
                          next[idx] = { ...v, colorHex: e.target.value };
                          setDraft({ ...draft, variants: next });
                        }}
                        className="w-7 h-7 rounded border border-[#E2E8F0] bg-white p-0.5 cursor-pointer shrink-0"
                      />
                      <input
                        value={v.colorName}
                        aria-label={`Variant ${idx + 1} color`}
                        onChange={(e) => {
                          const next = [...draft.variants];
                          next[idx] = { ...v, colorName: e.target.value };
                          setDraft({ ...draft, variants: next });
                        }}
                        placeholder="Color"
                        className="flex-1 min-w-0 px-2 py-1.5 bg-white border border-[#E2E8F0] rounded-[6px]"
                      />
                    </div>

                    <input
                      value={v.sku}
                      aria-label={`Variant ${idx + 1} SKU`}
                      onChange={(e) => {
                        const next = [...draft.variants];
                        next[idx] = { ...v, sku: e.target.value };
                        setDraft({ ...draft, variants: next });
                      }}
                      placeholder="Variant SKU"
                      className="col-span-6 sm:col-span-3 px-2 py-1.5 bg-white border border-[#E2E8F0] rounded-[6px] font-mono text-[11px]"
                    />

                    <input
                      type="number"
                      min={0}
                      value={v.priceOverrideInr ?? ''}
                      aria-label={`Variant ${idx + 1} override INR`}
                      onChange={(e) => {
                        const next = [...draft.variants];
                        next[idx] = {
                          ...v,
                          priceOverrideInr: e.target.value ? Number(e.target.value) : null,
                        };
                        setDraft({ ...draft, variants: next });
                      }}
                      placeholder="Override ₹"
                      className="col-span-3 sm:col-span-2 px-2 py-1.5 bg-white border border-[#E2E8F0] rounded-[6px] font-mono text-[11px]"
                    />

                    <input
                      type="number"
                      min={0}
                      value={v.stockQty}
                      aria-label={`Variant ${idx + 1} stock`}
                      onChange={(e) => {
                        const next = [...draft.variants];
                        next[idx] = { ...v, stockQty: Math.max(0, Number(e.target.value) || 0) };
                        setDraft({ ...draft, variants: next });
                      }}
                      className="col-span-2 sm:col-span-1 px-2 py-1.5 bg-white border border-[#E2E8F0] rounded-[6px] font-mono text-center"
                    />

                    <button
                      type="button"
                      onClick={() => {
                        const next = draft.variants.filter((_, i) => i !== idx);
                        setDraft({ ...draft, variants: next });
                      }}
                      aria-label="Remove variant"
                      className="col-span-1 p-1.5 rounded-[6px] text-[#DC2626] hover:bg-[#DC2626]/10 flex items-center justify-center cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </fieldset>

            {/* F. Fit Profile & Size Chart */}
            <fieldset className="admin-card p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <legend className="text-xs font-bold uppercase tracking-[0.08em] text-[#111827]">
                    F. Size Chart &amp; Fit Guidance (Optional)
                  </legend>
                  <p className="text-[11px] text-[#64748B]">
                    Structured fit metrics for customer size guide.
                  </p>
                </div>
                {profile.sizingCategory !== 'non_sized' && (
                  <button
                    type="button"
                    onClick={() => {
                      const variantSizes = Array.from(new Set(draft.variants.map((v) => v.size)));
                      const existingSet = new Set(profile.sizeChart.map((r: AdminSizeChartRow) => r.size));
                      const nextSize =
                        variantSizes.find((sz) => !existingSet.has(sz)) ??
                        variantSizes[0] ??
                        'M';
                      const newRow: AdminSizeChartRow = { size: nextSize };
                      setDraft({
                        ...draft,
                        fitProfile: { ...profile, sizeChart: [...profile.sizeChart, newRow] },
                      });
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[6px] bg-[#F1F5F9] hover:bg-[#E2E8F0] text-xs font-medium text-[#111827] cursor-pointer"
                  >
                    <Plus className="w-3 h-3" />
                    Add Measurement Row
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <label className="space-y-1">
                  <span className="text-[11px] font-semibold text-[#475569]">Sizing Category</span>
                  <select
                    value={profile.sizingCategory}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        fitProfile: {
                          ...profile,
                          sizingCategory: e.target.value as AdminSizingCategory,
                        },
                      })
                    }
                    className="w-full px-3 py-2 bg-white border border-[#E2E8F0] rounded-[8px] font-mono text-xs"
                  >
                    <option value="tops_outerwear">Tops / Tailoring / Outerwear</option>
                    <option value="trousers">Pants &amp; Trousers</option>
                    <option value="footwear">Footwear (6–12)</option>
                    <option value="non_sized">Non-Sized Accessory</option>
                  </select>
                </label>

                <label className="space-y-1">
                  <span className="text-[11px] font-semibold text-[#475569]">Fit Classification</span>
                  <select
                    value={profile.fitType ?? 'regular'}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        fitProfile: { ...profile, fitType: e.target.value as AdminFitType },
                      })
                    }
                    className="w-full px-3 py-2 bg-white border border-[#E2E8F0] rounded-[8px]"
                  >
                    <option value="tailored">Tailored Fit</option>
                    <option value="regular">Regular Fit</option>
                    <option value="slim">Slim Fit</option>
                    <option value="relaxed">Relaxed Fit</option>
                    <option value="oversized">Oversized Fit</option>
                    <option value="true_to_size">True to Size</option>
                    <option value="runs_small">Runs Small</option>
                    <option value="runs_large">Runs Large</option>
                  </select>
                </label>

                <label className="space-y-1">
                  <span className="text-[11px] font-semibold text-[#475569]">Default Unit</span>
                  <select
                    value={profile.defaultUnit}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        fitProfile: { ...profile, defaultUnit: e.target.value as 'cm' | 'in' },
                      })
                    }
                    className="w-full px-3 py-2 bg-white border border-[#E2E8F0] rounded-[8px] font-mono uppercase"
                  >
                    <option value="cm">Centimetres (cm)</option>
                    <option value="in">Inches (in)</option>
                  </select>
                </label>

                <label className="space-y-1">
                  <span className="text-[11px] font-semibold text-[#475569]">Customer Fit Label</span>
                  <input
                    value={profile.fitLabel ?? ''}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        fitProfile: { ...profile, fitLabel: e.target.value },
                      })
                    }
                    placeholder="e.g. Architectural Tailored Fit"
                    className="w-full px-3 py-2 bg-white border border-[#E2E8F0] rounded-[8px]"
                  />
                </label>

                <label className="space-y-1 sm:col-span-2">
                  <span className="text-[11px] font-semibold text-[#475569]">Fit Guidance Note</span>
                  <input
                    value={profile.fitGuidance ?? ''}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        fitProfile: { ...profile, fitGuidance: e.target.value },
                      })
                    }
                    placeholder="e.g. Engineered to layer over midweight knitwear."
                    className="w-full px-3 py-2 bg-white border border-[#E2E8F0] rounded-[8px]"
                  />
                </label>
              </div>

              {profile.sizeChart.length > 0 && (
                <div className="space-y-2 pt-2">
                  {profile.sizeChart.map((row: AdminSizeChartRow, rIdx: number) => (
                    <div
                      key={`${row.size}-${rIdx}`}
                      className="grid grid-cols-12 gap-2 items-center bg-[#F8FAFC] border border-[#E2E8F0] rounded-[8px] p-2 text-xs"
                    >
                      <select
                        value={row.size}
                        onChange={(e) => {
                          const nextRows = [...profile.sizeChart];
                          nextRows[rIdx] = { ...row, size: e.target.value };
                          setDraft({ ...draft, fitProfile: { ...profile, sizeChart: nextRows } });
                        }}
                        className="col-span-2 px-2 py-1.5 bg-white border border-[#E2E8F0] rounded-[6px] font-mono"
                      >
                        {!ACTIVE_SIZES.includes(row.size as GarmentSize) && (
                          <option value={row.size} disabled>
                            {row.size} (v1.1)
                          </option>
                        )}
                        {ACTIVE_SIZES.map((s) => (
                          <option key={s} value={s}>
                            {s}
                          </option>
                        ))}
                      </select>

                      {profile.sizingCategory === 'tops_outerwear' && (
                        <>
                          <input
                            type="number"
                            placeholder="Chest Min"
                            value={row.chestMinCm ?? ''}
                            onChange={(e) => {
                              const nextRows = [...profile.sizeChart];
                              nextRows[rIdx] = {
                                ...row,
                                chestMinCm: e.target.value ? Number(e.target.value) : undefined,
                              };
                              setDraft({
                                ...draft,
                                fitProfile: { ...profile, sizeChart: nextRows },
                              });
                            }}
                            className="col-span-3 px-2 py-1.5 bg-white border border-[#E2E8F0] rounded-[6px] font-mono"
                          />
                          <input
                            type="number"
                            placeholder="Chest Max"
                            value={row.chestMaxCm ?? ''}
                            onChange={(e) => {
                              const nextRows = [...profile.sizeChart];
                              nextRows[rIdx] = {
                                ...row,
                                chestMaxCm: e.target.value ? Number(e.target.value) : undefined,
                              };
                              setDraft({
                                ...draft,
                                fitProfile: { ...profile, sizeChart: nextRows },
                              });
                            }}
                            className="col-span-3 px-2 py-1.5 bg-white border border-[#E2E8F0] rounded-[6px] font-mono"
                          />
                          <input
                            type="number"
                            placeholder="Length cm"
                            value={row.lengthCm ?? ''}
                            onChange={(e) => {
                              const nextRows = [...profile.sizeChart];
                              nextRows[rIdx] = {
                                ...row,
                                lengthCm: e.target.value ? Number(e.target.value) : undefined,
                              };
                              setDraft({
                                ...draft,
                                fitProfile: { ...profile, sizeChart: nextRows },
                              });
                            }}
                            className="col-span-3 px-2 py-1.5 bg-white border border-[#E2E8F0] rounded-[6px] font-mono"
                          />
                        </>
                      )}

                      {profile.sizingCategory === 'trousers' && (
                        <>
                          <input
                            type="number"
                            placeholder="Waist Min"
                            value={row.waistMinCm ?? ''}
                            onChange={(e) => {
                              const nextRows = [...profile.sizeChart];
                              nextRows[rIdx] = {
                                ...row,
                                waistMinCm: e.target.value ? Number(e.target.value) : undefined,
                              };
                              setDraft({
                                ...draft,
                                fitProfile: { ...profile, sizeChart: nextRows },
                              });
                            }}
                            className="col-span-3 px-2 py-1.5 bg-white border border-[#E2E8F0] rounded-[6px] font-mono"
                          />
                          <input
                            type="number"
                            placeholder="Waist Max"
                            value={row.waistMaxCm ?? ''}
                            onChange={(e) => {
                              const nextRows = [...profile.sizeChart];
                              nextRows[rIdx] = {
                                ...row,
                                waistMaxCm: e.target.value ? Number(e.target.value) : undefined,
                              };
                              setDraft({
                                ...draft,
                                fitProfile: { ...profile, sizeChart: nextRows },
                              });
                            }}
                            className="col-span-3 px-2 py-1.5 bg-white border border-[#E2E8F0] rounded-[6px] font-mono"
                          />
                          <input
                            type="number"
                            placeholder="Inseam cm"
                            value={row.inseamCm ?? ''}
                            onChange={(e) => {
                              const nextRows = [...profile.sizeChart];
                              nextRows[rIdx] = {
                                ...row,
                                inseamCm: e.target.value ? Number(e.target.value) : undefined,
                              };
                              setDraft({
                                ...draft,
                                fitProfile: { ...profile, sizeChart: nextRows },
                              });
                            }}
                            className="col-span-3 px-2 py-1.5 bg-white border border-[#E2E8F0] rounded-[6px] font-mono"
                          />
                        </>
                      )}

                      {profile.sizingCategory === 'footwear' && (
                        <>
                          <input
                            type="number"
                            step="0.1"
                            placeholder="Foot Length cm"
                            value={row.footLengthCm ?? ''}
                            onChange={(e) => {
                              const nextRows = [...profile.sizeChart];
                              nextRows[rIdx] = {
                                ...row,
                                footLengthCm: e.target.value ? Number(e.target.value) : undefined,
                              };
                              setDraft({
                                ...draft,
                                fitProfile: { ...profile, sizeChart: nextRows },
                              });
                            }}
                            className="col-span-5 px-2 py-1.5 bg-white border border-[#E2E8F0] rounded-[6px] font-mono"
                          />
                          <input
                            type="text"
                            placeholder="EU Equiv"
                            value={row.euEquivalent ?? ''}
                            onChange={(e) => {
                              const nextRows = [...profile.sizeChart];
                              nextRows[rIdx] = { ...row, euEquivalent: e.target.value };
                              setDraft({
                                ...draft,
                                fitProfile: { ...profile, sizeChart: nextRows },
                              });
                            }}
                            className="col-span-4 px-2 py-1.5 bg-white border border-[#E2E8F0] rounded-[6px] font-mono"
                          />
                        </>
                      )}

                      <button
                        type="button"
                        onClick={() => {
                          const nextRows = profile.sizeChart.filter(
                            (_: AdminSizeChartRow, i: number) => i !== rIdx
                          );
                          setDraft({
                            ...draft,
                            fitProfile: { ...profile, sizeChart: nextRows },
                          });
                        }}
                        aria-label="Remove measurement row"
                        className="col-span-1 text-[#DC2626] font-bold text-center cursor-pointer"
                      >
                        ×
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </fieldset>

            {/* Sticky Footer Actions */}
            <div className="sticky bottom-0 bg-white border-t border-[#E2E8F0] -mx-5 -mb-5 px-5 py-3.5 flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={saving || Boolean(uploadingSlot)}
                onClick={requestClose}
                className="px-4 py-2 rounded-[8px] border border-[#E2E8F0] bg-white hover:bg-[#F8FAFC] text-xs font-medium text-[#111827] disabled:opacity-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving || Boolean(uploadingSlot)}
                className="inline-flex items-center gap-1.5 px-5 py-2 rounded-[8px] bg-[#0A84FF] hover:bg-[#006FE0] text-white text-xs font-semibold disabled:opacity-60 cursor-pointer"
              >
                {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                {isNew ? 'Create Product' : 'Save Product Changes'}
              </button>
            </div>
          </form>
        </div>
      </div>

      <ConfirmationDialog
        open={discardDialogOpen}
        tone="danger"
        title="Discard Unsaved Changes?"
        description="You have edited product pricing, variants, or specifications. Discarding will lose those edits."
        confirmLabel="Discard Edits"
        cancelLabel="Keep Editing"
        onConfirm={() => {
          setDiscardDialogOpen(false);
          onClose();
        }}
        onCancel={() => setDiscardDialogOpen(false)}
      />
    </ModalPortal>
  );
}
