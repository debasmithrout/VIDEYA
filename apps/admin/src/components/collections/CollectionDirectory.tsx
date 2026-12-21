import { useState } from 'react';
import { Edit3, Eye, Globe, LayoutGrid, List } from 'lucide-react';
import { EmptyState, StatusBadge } from '@/components/common/AdminPrimitives';
import { MediaThumb, PaginationBar } from '@/components/common/CommercePrimitives';
import {
  formatIstWindowLabel,
  isCollectionWindowClosed,
  isScheduledFutureIst,
} from '@/components/collections/merchandisingHelpers';
import type { AdminCollection } from '@/types/admin';

export function CollectionDirectory({
  collections,
  canWrite,
  onInspect,
  onEdit,
  onTogglePublish,
  onResetFilters,
}: {
  collections: AdminCollection[];
  canWrite: boolean;
  onInspect: (col: AdminCollection) => void;
  onEdit: (col: AdminCollection) => void;
  onTogglePublish: (col: AdminCollection, nextPublished: boolean) => void;
  onResetFilters: () => void;
}) {
  const [viewMode, setViewMode] = useState<'table' | 'grid'>('table');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(9);

  const totalPages = Math.max(1, Math.ceil(collections.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paged = collections.slice((safePage - 1) * pageSize, safePage * pageSize);

  if (collections.length === 0) {
    return (
      <EmptyState
        title="No Collections Match Filters"
        message="Adjust search, publication state, category, or reset filters to inspect loaded collections."
        action={
          <button
            type="button"
            onClick={onResetFilters}
            className="min-h-[38px] rounded-lg border border-[#E2E8F0] bg-white px-4 text-xs font-semibold text-[#111827] hover:bg-[#F8FAFC] cursor-pointer"
          >
            Clear Filters
          </button>
        }
      />
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <p className="text-xs text-[#64748B]">
          Showing <strong className="text-[#111827]">{paged.length}</strong> of{' '}
          <strong className="text-[#111827]">{collections.length}</strong> filtered collections
        </p>
        <div
          role="group"
          aria-label="Collection view switch"
          className="inline-flex rounded-lg border border-[#E2E8F0] bg-white p-0.5"
        >
          <button
            type="button"
            onClick={() => setViewMode('table')}
            aria-pressed={viewMode === 'table'}
            className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium cursor-pointer ${
              viewMode === 'table' ? 'bg-[#101820] text-white' : 'text-[#64748B] hover:text-[#111827]'
            }`}
          >
            <List className="h-3.5 w-3.5" aria-hidden="true" />
            Table
          </button>
          <button
            type="button"
            onClick={() => setViewMode('grid')}
            aria-pressed={viewMode === 'grid'}
            className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium cursor-pointer ${
              viewMode === 'grid' ? 'bg-[#101820] text-white' : 'text-[#64748B] hover:text-[#111827]'
            }`}
          >
            <LayoutGrid className="h-3.5 w-3.5" aria-hidden="true" />
            Grid
          </button>
        </div>
      </div>

      {viewMode === 'grid' ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {paged.map((col) => {
            const future = isScheduledFutureIst(col.launchDateIst);
            const closed = isCollectionWindowClosed(col.closingDateIst);
            return (
              <article
                key={col.id}
                data-testid={`collection-card-${col.id}`}
                className="admin-card flex flex-col justify-between gap-4 p-4"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-3">
                      <MediaThumb src={col.coverImageUrl} alt={col.title} sizeClass="h-14 w-14" />
                      <div className="min-w-0">
                        <p className="font-mono text-[10px] text-[#64748B]">
                          ORDER #{col.sortOrder} · /{col.slug}
                        </p>
                        <h3 className="truncate text-sm font-bold text-[#111827]">{col.title}</h3>
                        <p className="text-[11px] text-[#64748B]">
                          {col.productIds.length} assigned products
                        </p>
                      </div>
                    </div>
                    <StatusBadge
                      label={col.published ? 'PUBLISHED' : 'DRAFT'}
                      tone={col.published ? 'success' : 'warning'}
                    />
                  </div>
                  <p className="line-clamp-2 text-xs leading-relaxed text-[#475569]">
                    {col.description || 'No editorial summary recorded.'}
                  </p>
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[#64748B]">
                    <span>Launch: {formatIstWindowLabel(col.launchDateIst)}</span>
                    {future && <StatusBadge label="Scheduled IST" tone="accent" />}
                    {closed && <StatusBadge label="Window Ended" tone="neutral" />}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 border-t border-[#F1F5F9] pt-3">
                  <button
                    type="button"
                    onClick={() => onInspect(col)}
                    className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-[#E2E8F0] bg-white px-2.5 text-xs font-semibold text-[#111827] hover:border-[#0A84FF] hover:text-[#0A84FF] cursor-pointer"
                  >
                    <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                    Inspect
                  </button>
                  {canWrite && (
                    <>
                      <button
                        type="button"
                        onClick={() => onEdit(col)}
                        className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-[#E2E8F0] bg-white px-2.5 text-xs font-semibold text-[#111827] hover:bg-[#F8FAFC] cursor-pointer"
                      >
                        <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => onTogglePublish(col, !col.published)}
                        className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-[#101820] px-3 text-xs font-semibold text-white hover:bg-[#0A84FF] cursor-pointer"
                      >
                        <Globe className="h-3.5 w-3.5" aria-hidden="true" />
                        {col.published ? 'Archive / Unpublish' : 'Publish'}
                      </button>
                    </>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <div className="admin-card overflow-hidden">
          <div className="hidden lg:block overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] font-mono text-[11px] uppercase tracking-wider text-[#64748B]">
                  <th className="py-3 px-4">Collection</th>
                  <th className="py-3 px-3">Slug / Order</th>
                  <th className="py-3 px-3">SKUs</th>
                  <th className="py-3 px-3">Release Window (IST)</th>
                  <th className="py-3 px-3">Publication</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9]">
                {paged.map((col) => {
                  const future = isScheduledFutureIst(col.launchDateIst);
                  const closed = isCollectionWindowClosed(col.closingDateIst);
                  return (
                    <tr
                      key={col.id}
                      data-testid={`collection-row-${col.id}`}
                      className="transition-colors hover:bg-[#F8FAFC]"
                    >
                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-3">
                          <MediaThumb src={col.coverImageUrl} alt={col.title} sizeClass="h-11 w-11" />
                          <div className="min-w-0 max-w-xs">
                            <p className="truncate font-semibold text-[#111827]">{col.title}</p>
                            <p className="line-clamp-1 text-[11px] text-[#64748B]">
                              {col.description || '—'}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="py-3.5 px-3 font-mono text-[11px] text-[#475569]">
                        <div>/{col.slug}</div>
                        <div className="text-[10px] text-[#94A3B8]">Order #{col.sortOrder}</div>
                      </td>
                      <td className="py-3.5 px-3 font-semibold tabular-nums text-[#111827]">
                        {col.productIds.length} products
                      </td>
                      <td className="py-3.5 px-3 text-[11px] text-[#475569]">
                        <div>{formatIstWindowLabel(col.launchDateIst)}</div>
                        <div className="mt-1 flex flex-wrap gap-1">
                          {future && <StatusBadge label="Scheduled" tone="accent" />}
                          {closed && <StatusBadge label="Closed" tone="neutral" />}
                        </div>
                      </td>
                      <td className="py-3.5 px-3">
                        <StatusBadge
                          label={col.published ? 'PUBLISHED' : 'DRAFT'}
                          tone={col.published ? 'success' : 'warning'}
                        />
                      </td>
                      <td className="py-3.5 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => onInspect(col)}
                            className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-[#E2E8F0] bg-white px-2.5 text-[11px] font-semibold text-[#111827] hover:border-[#0A84FF] hover:text-[#0A84FF] cursor-pointer"
                          >
                            <Eye className="h-3 w-3" aria-hidden="true" />
                            Inspect
                          </button>
                          {canWrite && (
                            <>
                              <button
                                type="button"
                                onClick={() => onEdit(col)}
                                className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-[#E2E8F0] bg-white px-2.5 text-[11px] font-semibold text-[#111827] hover:bg-[#F8FAFC] cursor-pointer"
                              >
                                Edit
                              </button>
                              <button
                                type="button"
                                onClick={() => onTogglePublish(col, !col.published)}
                                className="inline-flex min-h-[32px] items-center rounded-lg bg-[#101820] px-2.5 text-[11px] font-semibold text-white hover:bg-[#0A84FF] cursor-pointer"
                              >
                                {col.published ? 'Archive' : 'Publish'}
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="divide-y divide-[#E2E8F0] lg:hidden">
            {paged.map((col) => (
              <div key={col.id} className="space-y-3 p-4 text-xs">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <MediaThumb src={col.coverImageUrl} alt={col.title} sizeClass="h-12 w-12" />
                    <div className="min-w-0">
                      <p className="font-mono text-[10px] text-[#64748B]">/{col.slug}</p>
                      <h3 className="truncate font-semibold text-[#111827]">{col.title}</h3>
                      <p className="text-[11px] text-[#64748B]">{col.productIds.length} SKUs</p>
                    </div>
                  </div>
                  <StatusBadge
                    label={col.published ? 'PUBLISHED' : 'DRAFT'}
                    tone={col.published ? 'success' : 'warning'}
                  />
                </div>
                <p className="text-[11px] text-[#64748B]">
                  Launch: {formatIstWindowLabel(col.launchDateIst)}
                </p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => onInspect(col)}
                    className="min-h-[36px] rounded-lg border border-[#E2E8F0] bg-white px-3 font-semibold text-[#111827]"
                  >
                    Inspect
                  </button>
                  {canWrite && (
                    <>
                      <button
                        type="button"
                        onClick={() => onEdit(col)}
                        className="min-h-[36px] rounded-lg border border-[#E2E8F0] bg-white px-3 font-semibold text-[#111827]"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => onTogglePublish(col, !col.published)}
                        className="min-h-[36px] rounded-lg bg-[#101820] px-3 font-semibold text-white"
                      >
                        {col.published ? 'Archive' : 'Publish'}
                      </button>
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <PaginationBar
        page={safePage}
        pageSize={pageSize}
        totalItems={collections.length}
        onPageChange={setPage}
        onPageSizeChange={(n) => {
          setPageSize(n);
          setPage(1);
        }}
      />
    </div>
  );
}
