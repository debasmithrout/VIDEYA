import { useEffect } from 'react';
import { CalendarClock, Edit3, Globe, X } from 'lucide-react';
import { StatusBadge } from '@/components/common/AdminPrimitives';
import { MediaThumb, ModalPortal } from '@/components/common/CommercePrimitives';
import {
  formatIstWindowLabel,
  isCollectionWindowClosed,
  isScheduledFutureIst,
} from '@/components/collections/merchandisingHelpers';
import type { AdminCollection, AdminProduct } from '@/types/admin';
import { formatInr } from '@/utils/format';

export function CollectionDetailDrawer({
  collection,
  products,
  canWrite,
  onClose,
  onEdit,
  onTogglePublish,
}: {
  collection: AdminCollection;
  products: AdminProduct[];
  canWrite: boolean;
  onClose: () => void;
  onEdit: (col: AdminCollection) => void;
  onTogglePublish: (col: AdminCollection, nextPublished: boolean) => void;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const productById = new Map(products.map((p) => [p.id, p]));
  const future = isScheduledFutureIst(collection.launchDateIst);
  const closed = isCollectionWindowClosed(collection.closingDateIst);

  return (
    <ModalPortal>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Collection dossier ${collection.title}`}
        data-testid="collection-detail-drawer"
        onClick={onClose}
        className="fixed inset-0 z-50 flex justify-end bg-[#101820]/55 backdrop-blur-[2px]"
      >
        <aside
          onClick={(e) => e.stopPropagation()}
          className="flex h-full w-full max-w-2xl flex-col overflow-y-auto border-l border-[#E2E8F0] bg-white shadow-2xl"
        >
          <div className="sticky top-0 z-10 flex items-start justify-between gap-3 border-b border-[#E2E8F0] bg-white/95 px-5 py-4 backdrop-blur-xs">
            <div className="flex min-w-0 items-center gap-3">
              <MediaThumb src={collection.coverImageUrl} alt={collection.title} sizeClass="h-12 w-12" />
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[#0A84FF]">
                    Collection /{collection.slug}
                  </span>
                  <StatusBadge
                    label={collection.published ? 'PUBLISHED' : 'DRAFT'}
                    tone={collection.published ? 'success' : 'warning'}
                  />
                </div>
                <h2 className="mt-0.5 truncate text-lg font-bold text-[#111827]">{collection.title}</h2>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close collection detail drawer"
              className="rounded-lg border border-[#E2E8F0] p-2 text-[#64748B] hover:bg-[#F8FAFC] hover:text-[#111827] cursor-pointer"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <div className="flex-1 space-y-5 p-5 text-xs">
            <section className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-4 space-y-2">
              <h3 className="font-mono text-[10px] font-bold uppercase tracking-wider text-[#64748B]">
                A. Collection Identity
              </h3>
              <p className="text-sm font-semibold text-[#111827]">{collection.title}</p>
              <p className="leading-relaxed text-[#475569]">
                {collection.description || 'No description stored.'}
              </p>
              <p className="font-mono text-[11px] text-[#64748B]">
                Display Order #{collection.sortOrder} · ID: {collection.id}
              </p>
            </section>

            <section className="rounded-xl border border-[#E2E8F0] bg-white p-4 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <h3 className="flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase tracking-wider text-[#64748B]">
                  <CalendarClock className="h-3.5 w-3.5 text-[#0A84FF]" aria-hidden="true" />
                  B. Publication & Release Window (IST)
                </h3>
                {future && <StatusBadge label="Scheduled Future IST" tone="accent" />}
                {closed && <StatusBadge label="Window Closed" tone="neutral" />}
              </div>
              <dl className="grid grid-cols-1 gap-2 pt-1 sm:grid-cols-2">
                <div className="rounded-lg bg-[#F8FAFC] p-3">
                  <dt className="text-[10px] uppercase text-[#64748B]">Launch Timestamp</dt>
                  <dd className="mt-0.5 font-mono font-semibold text-[#111827]">
                    {formatIstWindowLabel(collection.launchDateIst)}
                  </dd>
                </div>
                <div className="rounded-lg bg-[#F8FAFC] p-3">
                  <dt className="text-[10px] uppercase text-[#64748B]">Closing Timestamp</dt>
                  <dd className="mt-0.5 font-mono font-semibold text-[#111827]">
                    {formatIstWindowLabel(collection.closingDateIst, 'Open-ended')}
                  </dd>
                </div>
              </dl>
            </section>

            <section className="rounded-xl border border-[#E2E8F0] bg-white p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-mono text-[10px] font-bold uppercase tracking-wider text-[#64748B]">
                  C. Associated Products ({collection.productIds.length})
                </h3>
                <span className="font-mono text-[10px] text-[#64748B]">
                  Ordered display list
                </span>
              </div>
              {collection.productIds.length === 0 ? (
                <p className="py-4 text-center text-[#64748B]">
                  No products attached to this collection.
                </p>
              ) : (
                <ul className="divide-y divide-[#F1F5F9]">
                  {collection.productIds.map((pid, idx) => {
                    const prod = productById.get(pid);
                    return (
                      <li key={pid} className="flex items-center justify-between gap-3 py-2.5">
                        <div className="flex min-w-0 items-center gap-3">
                          <span className="font-mono text-[11px] text-[#94A3B8]">#{idx + 1}</span>
                          <MediaThumb
                            src={prod?.media.frontImage}
                            alt={prod?.name ?? pid}
                            sizeClass="h-10 w-10"
                          />
                          <div className="min-w-0">
                            <p className="truncate font-semibold text-[#111827]">
                              {prod ? prod.name : `Unloaded SKU (${pid})`}
                            </p>
                            <p className="font-mono text-[10px] text-[#64748B]">
                              {prod
                                ? `${prod.skuPrefix} · ${formatInr(prod.salePriceInr ?? prod.regularPriceInr)}`
                                : pid}
                            </p>
                          </div>
                        </div>
                        {prod && (
                          <StatusBadge
                            label={prod.status}
                            tone={prod.status === 'published' ? 'success' : 'neutral'}
                          />
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          </div>

          {canWrite && (
            <div className="sticky bottom-0 flex items-center justify-end gap-2 border-t border-[#E2E8F0] bg-white px-5 py-3.5">
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onEdit(collection);
                }}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-3.5 text-xs font-semibold text-[#111827] hover:bg-[#F8FAFC] cursor-pointer"
              >
                <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                Edit Collection & Products
              </button>
              <button
                type="button"
                onClick={() => onTogglePublish(collection, !collection.published)}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#0A84FF] px-4 text-xs font-semibold text-white hover:bg-[#006FE0] cursor-pointer"
              >
                <Globe className="h-3.5 w-3.5" aria-hidden="true" />
                {collection.published ? 'Archive / Unpublish' : 'Publish Collection'}
              </button>
            </div>
          )}
        </aside>
      </div>
    </ModalPortal>
  );
}
