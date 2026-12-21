import { useState } from 'react';
import { Eye } from 'lucide-react';
import { EmptyState, StatusBadge } from '@/components/common/AdminPrimitives';
import { PaginationBar } from '@/components/common/CommercePrimitives';
import {
  isRecordedFailureEvent,
  redactSensitiveLogText,
} from '@/components/activity/activityDisplayHelpers';
import type { ActivityLogEntry } from '@/types/admin';

export function ActivityLogTable({
  logs,
  onInspectLog,
  onResetFilters,
}: {
  logs: ActivityLogEntry[];
  onInspectLog: (log: ActivityLogEntry) => void;
  onResetFilters: () => void;
}) {
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(15);

  const totalPages = Math.max(1, Math.ceil(logs.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paged = logs.slice((safePage - 1) * pageSize, safePage * pageSize);

  if (logs.length === 0) {
    return (
      <EmptyState
        title="No Matching Activity Logs"
        message="No append-only audit events match the active date range, role, module, or search filter."
        action={
          <button
            type="button"
            onClick={onResetFilters}
            className="px-4 py-2 rounded-[8px] border border-[#E2E8F0] bg-white hover:bg-[#F8FAFC] text-xs font-semibold text-[#111827] cursor-pointer"
          >
            Reset Log Filters
          </button>
        }
      />
    );
  }

  return (
    <div className="admin-card overflow-hidden">
      {/* Desktop Table */}
      <div className="hidden lg:block overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[11px] font-mono uppercase tracking-wider text-[#64748B]">
              <th className="py-3 px-4">Timestamp (IST)</th>
              <th className="py-3 px-3">Actor &amp; Role</th>
              <th className="py-3 px-3">Action</th>
              <th className="py-3 px-3">Module &amp; Resource</th>
              <th className="py-3 px-3">Redacted Change Summary</th>
              <th className="py-3 px-4 text-right">Inspect</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#F1F5F9]">
            {paged.map((log) => {
              const failed = isRecordedFailureEvent(log);
              const beforeSafe = redactSensitiveLogText(log.beforeValue);
              const afterSafe = redactSensitiveLogText(log.afterValue);

              return (
                <tr
                  key={log.id}
                  data-testid={`activity-row-${log.id}`}
                  className="hover:bg-[#F8FAFC] transition-colors align-top"
                >
                  <td className="py-3.5 px-4 font-mono text-[11px] text-[#64748B] whitespace-nowrap">
                    <p>{log.timestampIst}</p>
                    <p className="text-[10px] text-[#94A3B8]">{log.id}</p>
                  </td>

                  <td className="py-3.5 px-3 min-w-[150px]">
                    <p className="font-semibold text-[#111827]">{log.adminName}</p>
                    <div className="mt-1">
                      <StatusBadge
                        label={log.adminRole}
                        tone={log.adminRole === 'OWNER' ? 'navy' : 'accent'}
                      />
                    </div>
                  </td>

                  <td className="py-3.5 px-3 min-w-[170px]">
                    <p className="font-semibold text-[#111827]">{log.action}</p>
                    <div className="mt-1">
                      <StatusBadge
                        label={failed ? 'FAILED / DENIED' : 'RECORDED'}
                        tone={failed ? 'warning' : 'success'}
                      />
                    </div>
                  </td>

                  <td className="py-3.5 px-3 min-w-[170px]">
                    <span className="inline-flex px-1.5 py-0.5 rounded bg-[#F1F5F9] font-mono text-[10px] font-semibold uppercase text-[#475569]">
                      {log.resourceType}
                    </span>
                    <p className="font-mono text-[11px] text-[#111827] mt-1 break-all max-w-[240px]">
                      {log.resourceLabel}
                    </p>
                  </td>

                  <td className="py-3.5 px-3 text-[11px] text-[#475569] max-w-[260px]">
                    {log.beforeValue || log.afterValue ? (
                      <p className="line-clamp-2 break-words">
                        {beforeSafe} → <strong className="text-[#111827]">{afterSafe}</strong>
                      </p>
                    ) : (
                      <span className="text-[#94A3B8]">Snapshot metadata in details</span>
                    )}
                  </td>

                  <td className="py-3.5 px-4 text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => onInspectLog(log)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-[8px] border border-[#E2E8F0] bg-white hover:border-[#0A84FF] hover:text-[#0A84FF] text-[11px] font-semibold text-[#111827] cursor-pointer"
                    >
                      <Eye className="w-3 h-3" />
                      Details
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Mobile / Tablet Stacked Cards (< lg) */}
      <div className="lg:hidden divide-y divide-[#E2E8F0]">
        {paged.map((log) => {
          const failed = isRecordedFailureEvent(log);
          return (
            <div key={log.id} className="p-4 space-y-2 text-xs">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-semibold text-[#111827]">{log.action}</p>
                  <p className="text-[11px] text-[#64748B]">
                    {log.adminName} · {log.adminRole}
                  </p>
                </div>
                <StatusBadge
                  label={failed ? 'FAILED' : 'RECORDED'}
                  tone={failed ? 'warning' : 'success'}
                />
              </div>

              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                <span className="px-1.5 py-0.5 rounded bg-[#F1F5F9] font-mono text-[10px] uppercase text-[#475569]">
                  {log.resourceType}
                </span>
                <span className="font-mono text-[#111827] truncate">{log.resourceLabel}</span>
              </div>

              <div className="flex items-center justify-between gap-2 pt-1">
                <span className="font-mono text-[10px] text-[#64748B]">
                  {log.timestampIst}
                </span>
                <button
                  type="button"
                  onClick={() => onInspectLog(log)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-[8px] border border-[#E2E8F0] bg-white text-[11px] font-semibold text-[#111827] cursor-pointer"
                >
                  <Eye className="w-3 h-3" />
                  Details
                </button>
              </div>
            </div>
          );
        })}
      </div>

      <div className="px-4 pb-4">
        <PaginationBar
          totalItems={logs.length}
          page={safePage}
          pageSize={pageSize}
          onPageChange={setPage}
          onPageSizeChange={(next) => {
            setPageSize(next);
            setPage(1);
          }}
          scopeNote="Loaded audit events (server returns up to 200 latest)"
        />
      </div>
    </div>
  );
}
