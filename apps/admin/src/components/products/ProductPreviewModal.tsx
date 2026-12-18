import { useEffect } from 'react';
import { Box, Film, X } from 'lucide-react';
import { StatusBadge } from '@/components/common/AdminPrimitives';
import { MediaThumb, ModalPortal } from '@/components/common/CommercePrimitives';
import type { AdminProduct } from '@/types/admin';
import { formatInr, formatIstShort } from '@/utils/format';
import { getProductStockSummary } from './productDisplayHelpers';

export interface ProductReviewSummary {
  averageRating: number;
  totalReviews: number;
  distribution: Array<{ rating: number; count: number }>;
}

export function ProductPreviewModal({
  product,
  reviewStat,
  canReadReviews,
  onClose,
  onEdit,
}: {
  product: AdminProduct | null;
  reviewStat?: ProductReviewSummary;
  canReadReviews: boolean;
  onClose: () => void;
  onEdit?: () => void;
}) {
  useEffect(() => {
    if (!product) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [product, onClose]);

  if (!product) return null;

  const stock = getProductStockSummary(product);

  return (
    <ModalPortal>
      <div
        className="fixed inset-0 z-50 bg-[#101820]/55 backdrop-blur-[2px] flex items-center justify-center p-4"
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Preview ${product.name}`}
        className="bg-white border border-[#E2E8F0] rounded-[12px] max-w-2xl w-full p-6 space-y-5 shadow-2xl max-h-[90vh] overflow-y-auto"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.08em] text-[#0A84FF]">
                {product.category}
              </span>
              <span className="text-[#CBD5E1]">·</span>
              <span className="font-mono text-[11px] text-[#64748B]">{product.skuPrefix}</span>
              <StatusBadge
                label={product.status.toUpperCase()}
                tone={
                  product.status === 'published'
                    ? 'success'
                    : product.status === 'draft'
                      ? 'warning'
                      : 'neutral'
                }
              />
              {product.preOrderEnabled && <StatusBadge label="Pre-Order" tone="accent" />}
            </div>
            <h2 className="text-xl font-bold text-[#111827]">{product.name}</h2>
            <p className="text-xs text-[#64748B]">
              {product.collection} · Updated {formatIstShort(product.updatedAt)}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close product preview"
            className="p-2 rounded-[8px] border border-[#E2E8F0] text-[#64748B] hover:text-[#111827] hover:bg-[#F8FAFC] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="rounded-[10px] border border-[#E2E8F0] bg-[#F8FAFC] p-3 flex items-center gap-3">
            <MediaThumb
              src={product.media.frontImage}
              alt={`${product.name} front`}
              fallbackCode="FRONT"
              sizeClass="w-16 h-16"
            />
            <div className="min-w-0">
              <div className="text-[11px] font-semibold uppercase text-[#64748B]">Primary Image</div>
              <div className="font-mono text-[11px] text-[#111827] truncate">
                {product.media.frontImage || 'No image assigned'}
              </div>
            </div>
          </div>

          <div className="rounded-[10px] border border-[#E2E8F0] bg-[#F8FAFC] p-3 flex items-center gap-3">
            <MediaThumb
              src={product.media.backImage}
              alt={`${product.name} back`}
              fallbackCode="BACK"
              sizeClass="w-16 h-16"
            />
            <div className="min-w-0">
              <div className="text-[11px] font-semibold uppercase text-[#64748B]">Secondary Image</div>
              <div className="font-mono text-[11px] text-[#111827] truncate">
                {product.media.backImage || 'No secondary image'}
              </div>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          {product.media.videoUrl && (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[6px] bg-[#0A84FF]/8 text-[#0369A1] font-mono text-[11px]">
              <Film className="w-3.5 h-3.5" />
              Campaign Video Linked
            </span>
          )}
          {product.media.model3DUrl && (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[6px] bg-[#101820]/8 text-[#111827] font-mono text-[11px]">
              <Box className="w-3.5 h-3.5" />
              3D GLB Asset Linked
            </span>
          )}
        </div>

        <p className="text-xs text-[#475569] leading-relaxed">
          {product.description || 'No merchandising description provided.'}
        </p>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-[#F8FAFC] border border-[#E2E8F0] rounded-[10px] p-3.5 text-xs">
          <div>
            <span className="text-[10px] uppercase text-[#64748B] block">Price</span>
            <span className="font-mono font-bold text-[#111827] tabular-nums">
              {formatInr(product.salePriceInr ?? product.regularPriceInr)}
            </span>
            {product.salePriceInr !== null && (
              <span className="block font-mono text-[10px] line-through text-[#94A3B8]">
                {formatInr(product.regularPriceInr)}
              </span>
            )}
          </div>
          <div>
            <span className="text-[10px] uppercase text-[#64748B] block">Total Units</span>
            <span className="font-mono font-bold text-[#111827] tabular-nums">
              {stock.totalUnits} ({stock.variantCount} SKUs)
            </span>
          </div>
          <div>
            <span className="text-[10px] uppercase text-[#64748B] block">Fabric</span>
            <span className="font-medium text-[#111827]">{product.specs.fabric || '—'}</span>
          </div>
          <div>
            <span className="text-[10px] uppercase text-[#64748B] block">Fit</span>
            <span className="font-medium text-[#111827]">{product.specs.fit || '—'}</span>
          </div>
        </div>

        <div className="space-y-2">
          <div className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#64748B]">
            Variant Availability
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {product.variants.map((v) => (
              <div
                key={v.id}
                className="flex items-center justify-between gap-2 px-3 py-2 rounded-[8px] border border-[#E2E8F0] bg-white text-xs"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className="w-3 h-3 rounded-full border border-black/15 shrink-0"
                    style={{ backgroundColor: v.colorHex || '#101820' }}
                  />
                  <span className="font-mono font-semibold text-[#111827]">
                    {v.size} · {v.colorName}
                  </span>
                </div>
                <span
                  className={`font-mono font-bold tabular-nums ${
                    v.stockQty === 0
                      ? 'text-[#DC2626]'
                      : v.stockQty <= v.lowStockThreshold
                        ? 'text-[#D97706]'
                        : 'text-[#16A34A]'
                  }`}
                >
                  {v.stockQty}
                </span>
              </div>
            ))}
          </div>
        </div>

        {canReadReviews && reviewStat && (
          <div className="bg-[#0A84FF]/6 border border-[#0A84FF]/25 rounded-[10px] p-3.5 text-xs flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="font-semibold text-[#111827]">Verified Customer Reviews: </span>
              <span className="font-mono font-bold text-[#0369A1]">
                {reviewStat.averageRating.toFixed(1)}★
              </span>{' '}
              <span className="text-[#475569]">
                ({reviewStat.totalReviews} reviews)
              </span>
            </div>
            <span className="text-[11px] font-mono text-[#64748B]">
              {reviewStat.distribution.map((d) => `${d.rating}★: ${d.count}`).join(' · ')}
            </span>
          </div>
        )}

        <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#E2E8F0]">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-2 rounded-[8px] border border-[#E2E8F0] text-xs font-medium text-[#111827] hover:bg-[#F8FAFC] cursor-pointer"
          >
            Close
          </button>
          {onEdit && (
            <button
              type="button"
              onClick={onEdit}
              className="px-4 py-2 rounded-[8px] bg-[#0A84FF] hover:bg-[#006FE0] text-white text-xs font-semibold cursor-pointer"
            >
              Edit Product
            </button>
          )}
        </div>
      </div>
    </div>
    </ModalPortal>
  );
}
