import { useState } from 'react';
import { PageHeader, PermissionRequired, StatusBadge } from '@/components/common/AdminPrimitives';
import { useAdminAuth } from '@/context/AdminAuthContext';
import { useAdminStore } from '@/context/AdminStoreContext';

export function ReturnsPage() {
  return (
    <PermissionRequired permission="returns:read">
      <ReturnsContent />
    </PermissionRequired>
  );
}

function ReturnsContent() {
  const { hasPermission } = useAdminAuth();
  const { returns, updateReturnStatus } = useAdminStore();
  const canManage = hasPermission('returns:write');
  const [feedback, setFeedback] = useState<string | null>(null);

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="30-DAY TAILORED EXCHANGE & RETURNS"
        title="Returns & Size Exchanges"
        description="Review size swap requests and eligible return approvals. Cashfree refund settlement requires backend authorization and reconciliation."
      />

      {feedback && (
        <div className="bg-white border-l-4 border-[#DB0D75] px-4 py-3 text-xs font-medium flex items-center justify-between">
          <span>{feedback}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="font-mono text-[10px] uppercase text-[#DB0D75]"
          >
            DISMISS
          </button>
        </div>
      )}

      <div className="bg-white border border-[var(--border-subtle)] rounded-arch overflow-hidden card-elevation">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#134371] text-white font-mono text-[10px] uppercase tracking-[0.12em]">
              <tr>
                <th className="py-3 px-4">Order #</th>
                <th className="py-3 px-3">Customer</th>
                <th className="py-3 px-3">Garment & Size</th>
                <th className="py-3 px-3">Type</th>
                <th className="py-3 px-3">Reason</th>
                <th className="py-3 px-3">Status</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)]">
              {returns.map((req) => (
                <tr key={req.id} className="hover:bg-[#D8E2EB]/25">
                  <td className="py-3 px-4 font-mono font-bold text-[#134371]">
                    #{req.orderNumber}
                  </td>
                  <td className="py-3 px-3 font-semibold">{req.customerName}</td>
                  <td className="py-3 px-3">
                    <p className="font-semibold">{req.productName}</p>
                    <p className="font-mono text-[10px] text-[var(--ink-muted)]">
                      Original: {req.originalSize}
                      {req.requestedSize ? ` → Swap to: ${req.requestedSize}` : ''}
                    </p>
                  </td>
                  <td className="py-3 px-3">
                    <StatusBadge
                      label={req.requestType}
                      tone={req.requestType === 'exchange' ? 'navy' : 'fuchsia'}
                    />
                  </td>
                  <td className="py-3 px-3 max-w-xs text-[var(--ink-secondary)]">{req.reason}</td>
                  <td className="py-3 px-3">
                    <StatusBadge
                      label={req.status.replace(/_/g, ' ')}
                      tone={req.status === 'pending_review' ? 'fuchsia' : 'ice'}
                    />
                  </td>
                  <td className="py-3 px-4 text-right">
                    {canManage && (
                      <div className="inline-flex items-center gap-1.5">
                        {req.status === 'pending_review' && (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                updateReturnStatus(req.id, 'approved');
                                setFeedback(`Approved request for #${req.orderNumber}.`);
                              }}
                              className="px-2.5 py-1 bg-[#134371] hover:bg-[#DB0D75] text-white font-mono text-[10px] uppercase rounded-sharp cursor-pointer"
                            >
                              Approve
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                updateReturnStatus(req.id, 'rejected');
                                setFeedback(`Rejected request for #${req.orderNumber}.`);
                              }}
                              className="px-2.5 py-1 border border-[#DB0D75] text-[#DB0D75] font-mono text-[10px] uppercase rounded-sharp cursor-pointer"
                            >
                              Reject
                            </button>
                          </>
                        )}
                        {req.status === 'approved' && (
                          <button
                            type="button"
                            onClick={() => {
                              updateReturnStatus(req.id, 'pickup_scheduled');
                              setFeedback(`Queued Shiprocket reverse pickup for #${req.orderNumber}.`);
                            }}
                            className="px-2.5 py-1 bg-[#DB0D75] text-white font-mono text-[10px] uppercase rounded-sharp cursor-pointer"
                          >
                            Schedule Pickup
                          </button>
                        )}
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
