import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { ExternalLink, Lock, ShieldCheck, X } from 'lucide-react';
import { StatusBadge } from '@/components/common/AdminPrimitives';
import { ModalPortal } from '@/components/common/CommercePrimitives';
import {
  getRelatedModuleRoute,
  isRecordedFailureEvent,
  redactSensitiveLogText,
} from '@/components/activity/activityDisplayHelpers';
import type { ActivityLogEntry } from '@/types/admin';

export function ActivityDetailDrawer({
  log,
  onClose,
}: {
  log: ActivityLogEntry;
  onClose: () => void;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const failed = isRecordedFailureEvent(log);
  const relatedRoute = getRelatedModuleRoute(log);

  return (
    <ModalPortal>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Audit event ${log.id}`}
        data-testid="activity-detail-drawer"
        onClick={onClose}
        className="fixed inset-0 z-50 bg-[#101820]/55 backdrop-blur-[2px] flex justify-end"
      >
        <aside
          onClick={(e) => e.stopPropagation()}
          className="bg-white w-full max-w-xl h-full overflow-y-auto border-l border-[#E2E8F0] shadow-2xl flex flex-col"
        >
          <div className="sticky top-0 z-10 bg-white/95 backdrop-blur-xs px-5 py-4 border-b border-[#E2E8F0] flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[#0A84FF]">
                  Audit Event {log.id}
                </span>
                <StatusBadge
                  label={failed ? 'FAILED / DENIED' : 'RECORDED'}
                  tone={failed ? 'warning' : 'success'}
                />
                <StatusBadge label={log.adminRole} tone="navy" />
              </div>
              <h2 className="text-base font-bold text-[#111827] mt-1">
                {log.action}
              </h2>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close activity detail drawer"
              className="p-2 rounded-[8px] border border-[#E2E8F0] text-[#64748B] hover:text-[#111827] hover:bg-[#F8FAFC] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="p-5 space-y-5 text-xs flex-1">
            <section className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="p-3.5 rounded-[10px] border border-[#E2E8F0] bg-[#F8FAFC] space-y-1">
                <span className="font-mono text-[10px] uppercase text-[#64748B] block">
                  Responsible Actor
                </span>
                <p className="font-semibold text-[#111827]">{log.adminName}</p>
                <p className="font-mono text-[10px] text-[#64748B]">
                  ID: {log.adminId} · {log.adminRole}
                </p>
              </div>

              <div className="p-3.5 rounded-[10px] border border-[#E2E8F0] bg-[#F8FAFC] space-y-1">
                <span className="font-mono text-[10px] uppercase text-[#64748B] block">
                  Timestamp (IST / UTC)
                </span>
                <p className="font-mono font-semibold text-[#111827]">{log.timestampIst}</p>
                {log.createdAt && (
                  <p className="font-mono text-[10px] text-[#64748B]">{log.createdAt}</p>
                )}
              </div>
            </section>

            <section className="p-4 rounded-[10px] border border-[#E2E8F0] bg-white space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono text-[10px] font-bold uppercase text-[#64748B]">
                  Affected Resource
                </span>
                <span className="px-2 py-0.5 rounded bg-[#F1F5F9] font-mono text-[10px] uppercase text-[#111827]">
                  {log.resourceType}
                </span>
              </div>
              <p className="font-mono font-semibold text-[#111827] break-all">
                {log.resourceLabel}
              </p>
              {relatedRoute && (
                <Link
                  to={relatedRoute}
                  onClick={onClose}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#0A84FF] hover:underline pt-1"
                >
                  Open Related Module <ExternalLink className="w-3 h-3" />
                </Link>
              )}
            </section>

            <section className="p-4 rounded-[10px] border border-[#E2E8F0] bg-[#F8FAFC] space-y-3">
              <span className="font-bold uppercase tracking-wider text-[#111827] flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-[#0A84FF]" />
                Sanitized State Diff (Sensitive Fields Redacted)
              </span>
              <div className="grid grid-cols-1 gap-3">
                <div className="p-3 rounded-[8px] bg-white border border-[#E2E8F0] space-y-1">
                  <span className="font-mono text-[10px] uppercase text-[#64748B] block">
                    Before Snapshot
                  </span>
                  <pre className="font-mono text-[11px] text-[#475569] whitespace-pre-wrap break-words">
                    {redactSensitiveLogText(log.beforeValue)}
                  </pre>
                </div>
                <div className="p-3 rounded-[8px] bg-white border border-[#E2E8F0] space-y-1">
                  <span className="font-mono text-[10px] uppercase text-[#64748B] block">
                    After Snapshot
                  </span>
                  <pre className="font-mono text-[11px] text-[#111827] whitespace-pre-wrap break-words">
                    {redactSensitiveLogText(log.afterValue)}
                  </pre>
                </div>
                {log.metadataJson && Object.keys(log.metadataJson).length > 0 && (
                  <div className="p-3 rounded-[8px] bg-white border border-[#E2E8F0] space-y-1">
                    <span className="font-mono text-[10px] uppercase text-[#64748B] block">
                      Sanitized Metadata
                    </span>
                    <pre className="font-mono text-[11px] text-[#475569] whitespace-pre-wrap break-words">
                      {JSON.stringify(log.metadataJson, null, 2)}
                    </pre>
                  </div>
                )}
              </div>
            </section>

            <div className="p-3.5 rounded-[10px] border border-dashed border-[#CBD5E1] bg-[#F8FAFC] flex items-start gap-2 text-[11px] text-[#64748B]">
              <Lock className="w-4 h-4 text-[#94A3B8] shrink-0 mt-0.5" />
              <span>
                Append-only compliance guarantee: <code>public.admin_activity_logs</code> cannot be altered or deleted from the Admin UI, and backend <code>redactAuditSnapshot</code> strips secrets before serialization.
              </span>
            </div>
          </div>
        </aside>
      </div>
    </ModalPortal>
  );
}
