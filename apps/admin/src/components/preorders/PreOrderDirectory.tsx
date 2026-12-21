import { useState } from 'react';
import { Edit3, Eye, Power } from 'lucide-react';
import { EmptyState, StatusBadge } from '@/components/common/AdminPrimitives';
import { MediaThumb, PaginationBar } from '@/components/common/CommercePrimitives';
import {
  PREORDER_STATUSES,
  preOrderStatusTone,
} from '@/components/preorders/preOrderHelpers';
import type { PreOrderCampaign, PreOrderStatus } from '@/types/admin';
import { formatInr } from '@/utils/format';

export function PreOrderDirectory({
  preOrders,
  canWrite,
  onInspect,
  onEdit,
  onRequestStatusChange,
  onRequestToggleEnabled,
  onResetFilters,
}: {
  preOrders: PreOrderCampaign[];
  canWrite: boolean;
  onInspect: (campaign: PreOrderCampaign) => void;
  onEdit: (campaign: PreOrderCampaign) => void;
  onRequestStatusChange: (campaign: PreOrderCampaign, nextStatus: PreOrderStatus) => void;
  onRequestToggleEnabled: (campaign: PreOrderCampaign, nextEnabled: boolean) => void;
  onResetFilters: () => void;
}) {
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const totalPages = Math.max(1, Math.ceil(preOrders.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paged = preOrders.slice((safePage - 1) * pageSize, safePage * pageSize);

  if (preOrders.length === 0) {
    return (
      <EmptyState
        title="No Matching Pre-Order Campaigns"
        message="Create a new pre-order allocation or adjust active search/status filters."
        action={
          <button
            type="button"
            onClick={onResetFilters}
            className="min-h-[38px] rounded-lg border border-[#E2E8F0] bg-white px-4 text-xs font-semibold text-[#111827] hover:bg-[#F8FAFC] cursor-pointer"
          >
            Reset Filters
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
              <th className="py-3 px-4">Pre-Order Campaign</th>
              <th className="py-3 px-3">Unit Price</th>
              <th className="py-3 px-3">Window (IST)</th>
              <th className="py-3 px-3">Est. Dispatch</th>
              <th className="py-3 px-3">Reserved / Limit</th>
              <th className="py-3 px-3">Status</th>
              <th className="py-3 px-4 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#F1F5F9]">
            {paged.map((po) => {
              const pct =
                po.maxQuantityLimit > 0
                  ? Math.min(100, Math.round((po.reservedQty / po.maxQuantityLimit) * 100))
                  : 0;
              return (
                <tr
                  key={po.id}
                  data-testid={`preorder-row-${po.id}`}
                  className="transition-colors hover:bg-[#F8FAFC]"
                >
                  <td className="py-3 px-3">
                    <div className="flex items-center gap-2.5">
                      <MediaThumb src={po.imageUrl} alt={po.productName} sizeClass="h-10 w-10" />
                      <div className="min-w-0 max-w-[210px]">
                        <p className="truncate font-semibold text-[#111827]">{po.productName}</p>
                        <p className="truncate font-mono text-[10px] text-[#64748B]">
                          {po.skuPrefix} · {po.isNewDraft ? 'NEW DRAFT' : po.productId}
                        </p>
                      </div>
                    </div>
                  </td>
                  <td className="py-3 px-2.5 font-mono font-semibold text-[#111827] whitespace-nowrap">
                    {formatInr(po.preOrderPriceInr)}
                  </td>
                  <td className="py-3 px-2.5 font-mono text-[10px] text-[#475569]">
                    <div>Open: {po.openDateIst.replace('T', ' ')}</div>
                    <div className="text-[#64748B]">Close: {po.closeDateIst.replace('T', ' ')}</div>
                  </td>
                  <td className="py-3 px-2.5 font-mono text-[11px] text-[#111827] whitespace-nowrap">
                    {po.estimatedDispatchDateIst}
                  </td>
                  <td className="py-3 px-2.5 min-w-[115px]">
                    <div className="flex items-center justify-between font-mono text-[11px]">
                      <strong className="text-[#111827]">{po.reservedQty}</strong>
                      <span className="text-[#64748B]">/ {po.maxQuantityLimit} ({pct}%)</span>
                    </div>
                    <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-[#E2E8F0]">
                      <div
                        className="h-full rounded-full bg-[#0A84FF]"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <p className="mt-1 text-[10px] text-[#64748B]">
                      {po.fulfilledQty} shipped · {po.pendingQty} pending
                    </p>
                  </td>
                  <td className="py-3.5 px-3">
                    {canWrite ? (
                      <select
                        aria-label={`Change status for ${po.productName}`}
                        value={po.status}
                        onChange={(e) => {
                          const next = e.target.value as PreOrderStatus;
                          if (next !== po.status) onRequestStatusChange(po, next);
                        }}
                        className="min-h-[32px] rounded-lg border border-[#E2E8F0] bg-white px-2 text-[11px] font-semibold text-[#111827]"
                      >
                        {PREORDER_STATUSES.map((s) => (
                          <option key={s} value={s}>
                            {s}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <StatusBadge label={po.status} tone={preOrderStatusTone(po.status)} />
                    )}
                  </td>
                  <td className="py-3.5 px-4 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => onInspect(po)}
                        className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-[#E2E8F0] bg-white px-2.5 text-[11px] font-semibold text-[#111827] hover:border-[#0A84FF] hover:text-[#0A84FF] cursor-pointer"
                      >
                        <Eye className="h-3 w-3" aria-hidden="true" />
                        Inspect
                      </button>
                      {canWrite && (
                        <>
                          <button
                            type="button"
                            onClick={() => onRequestToggleEnabled(po, !po.enabled)}
                            title={po.enabled ? 'Deactivate pre-order' : 'Activate pre-order'}
                            className={`inline-flex min-h-[32px] items-center gap-1 rounded-lg px-2.5 text-[11px] font-semibold cursor-pointer ${
                              po.enabled
                                ? 'bg-[#101820] text-white hover:bg-[#1E293B]'
                                : 'border border-[#E2E8F0] bg-[#F8FAFC] text-[#475569] hover:border-[#0A84FF]'
                            }`}
                          >
                            <Power className="h-3 w-3" aria-hidden="true" />
                            {po.enabled ? 'Enabled' : 'Disabled'}
                          </button>
                          <button
                            type="button"
                            aria-label={`Edit pre-order ${po.productName}`}
                            onClick={() => onEdit(po)}
                            className="inline-flex min-h-[32px] items-center rounded-lg border border-[#E2E8F0] bg-white px-2.5 text-[#111827] hover:border-[#0A84FF] cursor-pointer"
                          >
                            <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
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
        {paged.map((po) => (
          <div key={po.id} className="space-y-3 p-4 text-xs">
            <div className="flex items-start justify-between gap-3">
              <div className="flex min-w-0 items-center gap-3">
                <MediaThumb src={po.imageUrl} alt={po.productName} sizeClass="h-12 w-12" />
                <div className="min-w-0">
                  <p className="font-mono text-[10px] text-[#64748B]">{po.skuPrefix}</p>
                  <h3 className="truncate font-semibold text-[#111827]">{po.productName}</h3>
                  <p className="font-mono text-[11px] font-semibold text-[#111827]">
                    {formatInr(po.preOrderPriceInr)} · {po.reservedQty}/{po.maxQuantityLimit} units
                  </p>
                </div>
              </div>
              <StatusBadge label={po.status} tone={preOrderStatusTone(po.status)} />
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => onInspect(po)}
                className="min-h-[36px] rounded-lg border border-[#E2E8F0] bg-white px-3 font-semibold text-[#111827]"
              >
                Inspect
              </button>
              {canWrite && (
                <>
                  <button
                    type="button"
                    onClick={() => onEdit(po)}
                    className="min-h-[36px] rounded-lg border border-[#E2E8F0] bg-white px-3 font-semibold text-[#111827]"
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => onRequestToggleEnabled(po, !po.enabled)}
                    className="min-h-[36px] rounded-lg bg-[#101820] px-3 font-semibold text-white"
                  >
                    {po.enabled ? 'Disable' : 'Enable'}
                  </button>
                </>
              )}
            </div>
          </div>
        ))}
      </div>

      <PaginationBar
        page={safePage}
        pageSize={pageSize}
        totalItems={preOrders.length}
        onPageChange={setPage}
        onPageSizeChange={(n) => {
          setPageSize(n);
          setPage(1);
        }}
      />
    </div>
  );
}
