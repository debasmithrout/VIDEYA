import { useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, Plus, Search, Trash2 } from 'lucide-react';
import { StatusBadge } from '@/components/common/AdminPrimitives';
import { MediaThumb } from '@/components/common/CommercePrimitives';
import {
  moveProductIdOrder,
  toggleProductAssociation,
} from '@/components/collections/merchandisingHelpers';
import type { AdminProduct } from '@/types/admin';
import { formatInr } from '@/utils/format';

export function CollectionProductSelector({
  products,
  selectedIds,
  disabled = false,
  onChange,
}: {
  products: AdminProduct[];
  selectedIds: string[];
  disabled?: boolean;
  onChange: (nextIds: string[]) => void;
}) {
  const [query, setQuery] = useState('');
  const productById = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);

  const orderedSelected = useMemo(
    () =>
      selectedIds.map((id) => ({
        id,
        product: productById.get(id) ?? null,
      })),
    [productById, selectedIds]
  );

  const availablePool = useMemo(() => {
    const q = query.trim().toLowerCase();
    const selectedSet = new Set(selectedIds);
    return products
      .filter((p) => !selectedSet.has(p.id))
      .filter((p) => {
        if (!q) return true;
        return `${p.name} ${p.skuPrefix} ${p.category} ${p.id}`.toLowerCase().includes(q);
      });
  }, [products, query, selectedIds]);

  return (
    <div className="space-y-4">
      <div>
        <div className="mb-2 flex items-center justify-between gap-2">
          <span className="text-xs font-semibold text-[#111827]">
            Associated Products Order ({orderedSelected.length})
          </span>
          <span className="text-[11px] text-[#64748B]">
            Syncs via <code className="font-mono">PUT /admin/collections/:id/products</code>
          </span>
        </div>

        {orderedSelected.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[#CBD5E1] bg-[#F8FAFC] p-4 text-center text-xs text-[#64748B]">
            No products associated yet. Add items from the catalog pool below.
          </div>
        ) : (
          <ul className="divide-y divide-[#F1F5F9] rounded-xl border border-[#E2E8F0] bg-white">
            {orderedSelected.map(({ id, product }, index) => (
              <li
                key={id}
                className="flex items-center justify-between gap-3 px-3 py-2.5 text-xs"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <span className="w-5 shrink-0 font-mono text-[11px] font-bold text-[#64748B]">
                    #{index + 1}
                  </span>
                  <MediaThumb
                    src={product?.media.frontImage}
                    alt={product?.name ?? id}
                    sizeClass="h-10 w-10"
                  />
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-[#111827]">
                      {product ? product.name : `Unloaded Product (${id})`}
                    </p>
                    <p className="truncate font-mono text-[11px] text-[#64748B]">
                      {product ? `${product.skuPrefix} · ${formatInr(product.salePriceInr ?? product.regularPriceInr)}` : id}
                    </p>
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-1">
                  {product && (
                    <StatusBadge
                      label={product.status}
                      tone={product.status === 'published' ? 'success' : 'neutral'}
                    />
                  )}
                  <button
                    type="button"
                    disabled={disabled || index === 0}
                    aria-label={`Move ${product?.name ?? id} up`}
                    onClick={() => onChange(moveProductIdOrder(selectedIds, index, -1))}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#E2E8F0] bg-white text-[#475569] hover:border-[#0A84FF] hover:text-[#0A84FF] disabled:opacity-40 cursor-pointer"
                  >
                    <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    disabled={disabled || index === orderedSelected.length - 1}
                    aria-label={`Move ${product?.name ?? id} down`}
                    onClick={() => onChange(moveProductIdOrder(selectedIds, index, 1))}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#E2E8F0] bg-white text-[#475569] hover:border-[#0A84FF] hover:text-[#0A84FF] disabled:opacity-40 cursor-pointer"
                  >
                    <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    disabled={disabled}
                    aria-label={`Remove ${product?.name ?? id} from collection`}
                    onClick={() => onChange(toggleProductAssociation(selectedIds, id))}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-red-200 bg-red-50 text-red-600 hover:bg-red-100 disabled:opacity-40 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="space-y-2">
        <div className="relative">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#94A3B8]"
            aria-hidden="true"
          />
          <input
            type="text"
            value={query}
            disabled={disabled}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search products by name, SKU, or category to attach..."
            className="min-h-[38px] w-full rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] pl-8 pr-3 text-xs text-[#111827] focus:border-[#0A84FF] focus:bg-white focus:outline-none"
          />
        </div>

        <div className="max-h-48 overflow-y-auto divide-y divide-[#F1F5F9] rounded-xl border border-[#E2E8F0] bg-white">
          {availablePool.length === 0 ? (
            <p className="p-3 text-center text-xs text-[#64748B]">
              {products.length === 0
                ? 'No loaded products available to associate.'
                : 'No unassigned products match your search.'}
            </p>
          ) : (
            availablePool.map((p) => (
              <div
                key={p.id}
                className="flex items-center justify-between gap-3 px-3 py-2 text-xs hover:bg-[#F8FAFC]"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <MediaThumb src={p.media.frontImage} alt={p.name} sizeClass="h-8 w-8" />
                  <div className="min-w-0">
                    <p className="truncate font-medium text-[#111827]">{p.name}</p>
                    <p className="font-mono text-[10px] text-[#64748B]">
                      {p.skuPrefix} · {p.category}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => onChange(toggleProductAssociation(selectedIds, p.id))}
                  className="inline-flex min-h-[32px] shrink-0 items-center gap-1 rounded-lg border border-[#0A84FF] bg-[#EFF6FF] px-2.5 text-[11px] font-semibold text-[#0A84FF] hover:bg-[#0A84FF] hover:text-white disabled:opacity-40 cursor-pointer"
                >
                  <Plus className="h-3 w-3" aria-hidden="true" />
                  Attach
                </button>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
