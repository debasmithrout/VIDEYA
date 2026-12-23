import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowDownUp, ExternalLink, Eye } from 'lucide-react';
import { EmptyState, StatusBadge } from '@/components/common/AdminPrimitives';
import { PaginationBar } from '@/components/common/CommercePrimitives';
import {
  formatReturnTimestampIst,
  RETURN_STATUS_META,
} from '@/components/returns/returnDisplayHelpers';
import { formatRupeesInr } from '@/services/adminReturnsService';
import {
  ADMIN_RETURN_REASON_LABELS,
  type AdminReturnSummaryDto,
  type AdminReturnsPaginationMeta,
} from '@/types/returns';

type SortField = 'updated' | 'estimatedRefundInr' | 'status';

export function ReturnDirectoryTable({
  items,
  pagination,
  canReadOrders,
  onSelectReturn,
  onPageChange,
  onLimitChange,
  onResetFilters,
}: {
  items: AdminReturnSummaryDto[];
  pagination: AdminReturnsPaginationMeta;
  canReadOrders: boolean;
  onSelectReturn: (returnId: string) => void;
  onPageChange: (page: number) => void;
  onLimitChange: (limit: number) => void;
  onResetFilters: () => void;
}) {
  const [sortField, setSortField] = useState<SortField>('updated');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');

  const sortedItems = useMemo(() => {
    const copy = [...items];
    copy.sort((a, b) => {
      let cmp = 0;
      if (sortField === 'estimatedRefundInr') {
        cmp = a.estimatedRefundInr - b.estimatedRefundInr;
      } else if (sortField === 'status') {
        cmp = a.status.localeCompare(b.status);
      } else {
        cmp = Date.parse(a.updatedAt) - Date.parse(b.updatedAt);
      }
      return sortDir === 'asc' ? cmp : -cmp;
    });
    return copy;
  }, [items, sortDir, sortField]);

  const toggleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDir((prev) => (prev === 'desc' ? 'asc' : 'desc'));
    } else {
      setSortField(field);
      setSortDir('desc');
    }
  };

  if (items.length === 0) {
    return (
      <EmptyState
        title="No Return Requests Found"
        message="No return or exchange records match the selected status, search query, or IST date window."
        action={
          <button
            type="button"
            onClick={onResetFilters}
            className="px-4 py-2 rounded-[8px] border border-[#E2E8F0] bg-white hover:bg-[#F8FAFC] text-xs font-semibold text-[#111827] cursor-pointer"
          >
            Reset Return Filters
          </button>
        }
      />
    );
  }

  return (
    <div className="admin-card overflow-hidden">
      {/* Desktop Table */}
      <div className="hidden md:block overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[11px] font-mono uppercase tracking-wider text-[#64748B]">
              <th className="py-3 px-4">Return #</th>
              <th className="py-3 px-3">Order #</th>
              <th className="py-3 px-3">Customer</th>
              <th className="py-3 px-3">Type &amp; Reason</th>
              <th className="py-3 px-3">Units</th>
              <th className="py-3 px-3">
                <button
                  type="button"
                  onClick={() => toggleSort('estimatedRefundInr')}
                  className="inline-flex items-center gap-1 hover:text-[#111827] cursor-pointer uppercase"
                >
                  Est. Refund
                  <ArrowDownUp className="w-3 h-3" />
                </button>
              </th>
              <th className="py-3 px-3">
                <button
                  type="button"
                  onClick={() => toggleSort('status')}
                  className="inline-flex items-center gap-1 hover:text-[#111827] cursor-pointer uppercase"
                >
                  Status
                  <ArrowDownUp className="w-3 h-3" />
                </button>
              </th>
              <th className="py-3 px-3">
                <button
                  type="button"
                  onClick={() => toggleSort('updated')}
                  className="inline-flex items-center gap-1 hover:text-[#111827] cursor-pointer uppercase"
                >
                  Updated (IST)
                  <ArrowDownUp className="w-3 h-3" />
                </button>
              </th>
              <th className="py-3 px-4 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#F1F5F9]">
            {sortedItems.map((ret) => {
              const statusMeta = RETURN_STATUS_META[ret.status];
              return (
                <tr
                  key={ret.id}
                  data-testid={`return-row-${ret.id}`}
                  className="hover:bg-[#F8FAFC] transition-colors"
                >
                  <td className="py-3.5 px-4 font-mono font-bold text-[#111827] whitespace-nowrap">
                    {ret.returnNumber}
                  </td>
                  <td className="py-3.5 px-3 font-mono whitespace-nowrap">
                    {canReadOrders ? (
                      <Link
                        to={`/orders?q=${encodeURIComponent(ret.orderNumber)}`}
                        className="inline-flex items-center gap-1 text-[#0A84FF] hover:underline font-medium"
                      >
                        #{ret.orderNumber}
                        <ExternalLink className="w-3 h-3" />
                      </Link>
                    ) : (
                      <span className="text-[#111827]">#{ret.orderNumber}</span>
                    )}
                  </td>
                  <td className="py-3.5 px-3">
                    <p className="font-semibold text-[#111827]">{ret.customerName}</p>
                    <p className="font-mono text-[10px] text-[#64748B]">{ret.customerId}</p>
                  </td>
                  <td className="py-3.5 px-3">
                    <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-[#F1F5F9] font-mono text-[10px] font-semibold uppercase text-[#475569] mr-1.5">
                      {ret.requestType}
                    </span>
                    <span className="text-[#475569]">
                      {ADMIN_RETURN_REASON_LABELS[ret.reason] ?? ret.reason}
                    </span>
                  </td>
                  <td className="py-3.5 px-3 font-mono tabular-nums text-[#111827]">
                    {ret.totalRequestedQty}
                  </td>
                  <td className="py-3.5 px-3 font-mono font-semibold text-[#111827] tabular-nums whitespace-nowrap">
                    {formatRupeesInr(ret.estimatedRefundInr)}
                  </td>
                  <td className="py-3.5 px-3 whitespace-nowrap">
                    <StatusBadge label={statusMeta.label} tone={statusMeta.tone} />
                  </td>
                  <td className="py-3.5 px-3 font-mono text-[11px] text-[#64748B] whitespace-nowrap">
                    {formatReturnTimestampIst(ret.updatedAt)}
                  </td>
                  <td className="py-3.5 px-4 text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => onSelectReturn(ret.id)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[8px] border border-[#E2E8F0] bg-white hover:border-[#0A84FF] hover:text-[#0A84FF] text-xs font-semibold text-[#111827] transition-colors cursor-pointer"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      Manage
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Mobile Stacked Cards (< md) */}
      <div className="md:hidden divide-y divide-[#E2E8F0]">
        {sortedItems.map((ret) => {
          const statusMeta = RETURN_STATUS_META[ret.status];
          return (
            <div key={ret.id} className="p-4 space-y-2.5 text-xs">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-mono font-bold text-[#111827] truncate">
                    {ret.returnNumber}
                  </p>
                  <p className="text-[11px] text-[#64748B]">
                    Order #{ret.orderNumber} · {ret.customerName}
                  </p>
                </div>
                <StatusBadge label={statusMeta.label} tone={statusMeta.tone} />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <span className="text-[#475569]">
                  <strong className="uppercase font-mono">{ret.requestType}</strong> ·{' '}
                  {ADMIN_RETURN_REASON_LABELS[ret.reason] ?? ret.reason} ({ret.totalRequestedQty} unit{ret.totalRequestedQty > 1 ? 's' : ''})
                </span>
                <span className="font-mono font-bold text-[#111827] tabular-nums">
                  {formatRupeesInr(ret.estimatedRefundInr)}
                </span>
              </div>

              <div className="flex items-center justify-between gap-2 pt-1">
                <span className="font-mono text-[10px] text-[#64748B]">
                  {formatReturnTimestampIst(ret.updatedAt)}
                </span>
                <button
                  type="button"
                  onClick={() => onSelectReturn(ret.id)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-[8px] bg-[#101820] hover:bg-[#0A84FF] text-white text-[11px] font-semibold cursor-pointer"
                >
                  <Eye className="w-3 h-3" />
                  Manage
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Pagination Footer */}
      <div className="px-4 pb-4">
        <PaginationBar
          totalItems={pagination.total}
          page={pagination.page}
          pageSize={pagination.limit}
          onPageChange={onPageChange}
          onPageSizeChange={onLimitChange}
          scopeNote={`Page ${pagination.page} of ${Math.max(1, pagination.total_pages)} · Server scope`}
        />
      </div>
    </div>
  );
}
