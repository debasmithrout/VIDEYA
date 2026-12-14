import { useMemo, useState } from 'react';
import {
  EmptyState,
  PageHeader,
  PermissionRequired,
  StatusBadge,
} from '@/components/common/AdminPrimitives';
import { useAdminStore } from '@/context/AdminStoreContext';
import type { ActivityLogEntry } from '@/types/admin';

export function ActivityLogsPage() {
  return (
    <PermissionRequired permission="logs:read">
      <ActivityLogsContent />
    </PermissionRequired>
  );
}

function ActivityLogsContent() {
  const { activityLogs } = useAdminStore();
  const [resourceFilter, setResourceFilter] = useState<'all' | ActivityLogEntry['resourceType']>('all');

  const filtered = useMemo(
    () =>
      activityLogs.filter((l) =>
        resourceFilter === 'all' ? true : l.resourceType === resourceFilter
      ),
    [activityLogs, resourceFilter]
  );

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="AUDIT & COMPLIANCE TRAIL"
        title="Admin Activity Logs"
        description="Trace attributable admin mutations across pricing, stock quantities, pre-orders, orders, homepage content, and staff permissions. Backend implementation enforces append-only immutability."
      />

      <div className="bg-white border border-[var(--border-subtle)] rounded-arch p-3 flex flex-wrap gap-1.5">
        {(
          [
            'all',
            'product',
            'inventory',
            'order',
            'preorder',
            'collection',
            'homepage',
            'discount',
            'shipping',
            'return',
            'review',
            'staff',
            'settings',
          ] as const
        ).map((type) => (
          <button
            key={type}
            type="button"
            onClick={() => setResourceFilter(type)}
            className={`px-2.5 py-1.5 font-mono text-[10px] uppercase border rounded-sharp cursor-pointer ${
              resourceFilter === type
                ? 'bg-[#134371] border-[#134371] text-white font-bold'
                : 'bg-white border-[var(--border-subtle)] text-[#134371]'
            }`}
          >
            {type}
          </button>
        ))}
      </div>

      <div className="bg-white border border-[var(--border-subtle)] rounded-arch overflow-hidden card-elevation">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#134371] text-white font-mono text-[10px] uppercase tracking-[0.12em]">
              <tr>
                <th className="py-3 px-4">Timestamp (IST)</th>
                <th className="py-3 px-3">Admin</th>
                <th className="py-3 px-3">Action</th>
                <th className="py-3 px-3">Resource</th>
                <th className="py-3 px-4">Before / After Diff</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)]">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={5} className="p-4">
                    <EmptyState
                      title="No Matching Activity Logs"
                      message="No audit log entries match the selected filter or global search."
                    />
                  </td>
                </tr>
              ) : (
                filtered.map((log) => (
                <tr key={log.id} className="hover:bg-[#D8E2EB]/25">
                  <td className="py-3 px-4 font-mono text-[10px] whitespace-nowrap">
                    {log.timestampIst}
                  </td>
                  <td className="py-3 px-3">
                    <p className="font-semibold text-[#134371]">{log.adminName}</p>
                    <StatusBadge label={log.adminRole} tone="ice" />
                  </td>
                  <td className="py-3 px-3 font-semibold">{log.action}</td>
                  <td className="py-3 px-3 font-mono text-[11px]">{log.resourceLabel}</td>
                  <td className="py-3 px-4 text-[11px] text-[var(--ink-secondary)]">
                    {log.beforeValue || log.afterValue ? (
                      <span>
                        {log.beforeValue ?? '—'} → <strong>{log.afterValue ?? '—'}</strong>
                      </span>
                    ) : (
                      '—'
                    )}
                  </td>
                </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
