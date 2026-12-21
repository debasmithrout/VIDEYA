import { useState } from 'react';
import { Edit3, Power } from 'lucide-react';
import { EmptyState, StatusBadge } from '@/components/common/AdminPrimitives';
import { PaginationBar } from '@/components/common/CommercePrimitives';
import { formatIstWindowLabel } from '@/components/collections/merchandisingHelpers';
import {
  classifyDiscountLifecycle,
  type DiscountLifecycleState,
} from '@/components/discounts/DiscountOverview';
import type { DiscountOffer } from '@/types/admin';
import { formatInr } from '@/utils/format';

function lifecycleBadgeTone(
  state: DiscountLifecycleState
): 'success' | 'accent' | 'warning' | 'neutral' {
  if (state === 'active') return 'success';
  if (state === 'scheduled') return 'accent';
  if (state === 'paused') return 'warning';
  return 'neutral';
}

export function PromotionDirectory({
  offers,
  canWrite,
  onEdit,
  onToggleActive,
  onResetFilters,
}: {
  offers: DiscountOffer[];
  canWrite: boolean;
  onEdit: (offer: DiscountOffer) => void;
  onToggleActive: (offer: DiscountOffer) => void;
  onResetFilters: () => void;
}) {
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const totalPages = Math.max(1, Math.ceil(offers.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paged = offers.slice((safePage - 1) * pageSize, safePage * pageSize);

  if (offers.length === 0) {
    return (
      <EmptyState
        title="No Matching Promotions"
        message="Adjust active search, status, scope, or discount type filters."
        action={
          <button
            type="button"
            onClick={onResetFilters}
            className="min-h-[38px] rounded-lg border border-[#E2E8F0] bg-white px-4 text-xs font-semibold text-[#111827] hover:bg-[#F8FAFC] cursor-pointer"
          >
            Reset Promo Filters
          </button>
        }
      />
    );
  }

  return (
    <div className="admin-card overflow-hidden">
      <div className="hidden lg:block overflow-x-auto">
        <table className="w-full border-collapse text-left text-xs">
          <thead>
            <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] font-mono text-[11px] uppercase tracking-wider text-[#64748B]">
              <th className="py-3 px-4">Code &amp; Promotion</th>
              <th className="py-3 px-3">Discount Rule</th>
              <th className="py-3 px-3">Scope &amp; Min Order</th>
              <th className="py-3 px-3">IST Window</th>
              <th className="py-3 px-3">Usage</th>
              <th className="py-3 px-3">Status</th>
              <th className="py-3 px-4 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#F1F5F9]">
            {paged.map((d) => {
              const lifecycle = classifyDiscountLifecycle(d);
              return (
                <tr key={d.id} className="transition-colors hover:bg-[#F8FAFC]">
                  <td className="py-3.5 px-4">
                    <span className="inline-block rounded-md bg-[#101820] px-2 py-0.5 font-mono text-[11px] font-bold tracking-wider text-white">
                      {d.code}
                    </span>
                    <p className="mt-1 font-semibold text-[#111827]">{d.title}</p>
                  </td>
                  <td className="py-3.5 px-3 font-mono font-semibold text-[#111827]">
                    {d.type === 'percentage' ? `${d.value}% OFF` : `${formatInr(d.value)} OFF`}
                  </td>
                  <td className="py-3.5 px-3 text-[11px] text-[#475569]">
                    <div className="font-mono uppercase text-[#111827]">{d.scope}</div>
                    <div>Min: {formatInr(d.minOrderInr)}</div>
                  </td>
                  <td className="py-3.5 px-3 font-mono text-[11px] text-[#475569] whitespace-nowrap">
                    <div>From: {formatIstWindowLabel(d.startDateIst)}</div>
                    <div className="text-[#64748B]">To: {formatIstWindowLabel(d.endDateIst)}</div>
                  </td>
                  <td className="py-3.5 px-3 font-mono tabular-nums text-[#111827]">
                    {d.usageCount} / {d.usageLimit ?? '∞'}
                  </td>
                  <td className="py-3.5 px-3">
                    <StatusBadge
                      label={lifecycle.toUpperCase()}
                      tone={lifecycleBadgeTone(lifecycle)}
                    />
                  </td>
                  <td className="py-3.5 px-4 text-right whitespace-nowrap">
                    {canWrite && (
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onEdit(d)}
                          className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-[#E2E8F0] bg-white px-2.5 text-[11px] font-semibold text-[#111827] hover:border-[#0A84FF] cursor-pointer"
                        >
                          <Edit3 className="h-3 w-3" aria-hidden="true" />
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => onToggleActive(d)}
                          className="inline-flex min-h-[32px] items-center gap-1 rounded-lg bg-[#101820] px-2.5 text-[11px] font-semibold text-white hover:bg-[#0A84FF] cursor-pointer"
                        >
                          <Power className="h-3 w-3" aria-hidden="true" />
                          {d.active ? 'Pause' : 'Resume'}
                        </button>
                      </div>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="divide-y divide-[#E2E8F0] lg:hidden">
        {paged.map((d) => {
          const lifecycle = classifyDiscountLifecycle(d);
          return (
            <div key={d.id} className="space-y-2.5 p-4 text-xs">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="inline-block rounded bg-[#101820] px-2 py-0.5 font-mono text-[10px] font-bold text-white">
                    {d.code}
                  </span>
                  <h3 className="mt-1 font-semibold text-[#111827]">{d.title}</h3>
                </div>
                <StatusBadge label={lifecycle.toUpperCase()} tone={lifecycleBadgeTone(lifecycle)} />
              </div>
              <p className="font-mono text-[11px] text-[#475569]">
                {d.type === 'percentage' ? `${d.value}% OFF` : `${formatInr(d.value)} OFF`} · Min{' '}
                {formatInr(d.minOrderInr)} · Used {d.usageCount}/{d.usageLimit ?? '∞'}
              </p>
              {canWrite && (
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => onEdit(d)}
                    className="min-h-[36px] rounded-lg border border-[#E2E8F0] bg-white px-3 font-semibold text-[#111827]"
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => onToggleActive(d)}
                    className="min-h-[36px] rounded-lg bg-[#101820] px-3 font-semibold text-white"
                  >
                    {d.active ? 'Pause' : 'Resume'}
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>

      <PaginationBar
        page={safePage}
        pageSize={pageSize}
        totalItems={offers.length}
        onPageChange={setPage}
        onPageSizeChange={(n) => {
          setPageSize(n);
          setPage(1);
        }}
      />
    </div>
  );
}
