import { useEffect } from 'react';
import { History, KeyRound, Lock, ShieldAlert, ShieldCheck, ShieldOff, X } from 'lucide-react';
import { StatusBadge } from '@/components/common/AdminPrimitives';
import { ModalPortal } from '@/components/common/CommercePrimitives';
import { getStaffInitials } from '@/components/staff/staffDisplayHelpers';
import { ROLE_LABELS, ROLE_PERMISSIONS } from '@/context/AdminAuthContext';
import type { ActivityLogEntry, StaffMember } from '@/types/admin';

export function StaffDetailDrawer({
  member,
  activityLogs,
  currentSessionEmail,
  canEdit,
  isOwner,
  activeOwnerCount,
  onClose,
  onRequestStatusToggle,
}: {
  member: StaffMember;
  activityLogs: ActivityLogEntry[];
  currentSessionEmail: string;
  canEdit: boolean;
  isOwner: boolean;
  activeOwnerCount: number;
  onClose: () => void;
  onRequestStatusToggle: (member: StaffMember, nextActive: boolean) => void;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const isSelf =
    Boolean(currentSessionEmail) &&
    member.email.toLowerCase() === currentSessionEmail.toLowerCase();
  const isProtectedLastOwner =
    member.role === 'OWNER' && member.active && activeOwnerCount <= 1;
  const canToggleStatus = canEdit && isOwner && !isSelf && !isProtectedLastOwner;

  const memberLogs = activityLogs
    .filter(
      (log) =>
        log.adminId === member.id ||
        log.adminName.toLowerCase() === member.name.toLowerCase()
    )
    .slice(0, 6);

  const permissions = ROLE_PERMISSIONS[member.role];

  return (
    <ModalPortal>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Staff dossier for ${member.name}`}
        data-testid="staff-detail-drawer"
        onClick={onClose}
        className="fixed inset-0 z-50 bg-[#101820]/55 backdrop-blur-[2px] flex justify-end"
      >
        <aside
          onClick={(e) => e.stopPropagation()}
          className="bg-white w-full max-w-2xl h-full overflow-y-auto border-l border-[#E2E8F0] shadow-2xl flex flex-col"
        >
          {/* Sticky Light Header */}
          <div className="sticky top-0 z-10 bg-white/95 backdrop-blur-xs px-5 py-4 border-b border-[#E2E8F0] flex items-start justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <span
                aria-hidden="true"
                className={`w-11 h-11 rounded-full flex items-center justify-center font-mono text-sm font-bold shrink-0 ${
                  member.role === 'OWNER'
                    ? 'bg-[#101820] text-white'
                    : 'bg-[#EFF6FF] text-[#0A84FF] border border-[#BFDBFE]'
                }`}
              >
                {getStaffInitials(member.name)}
              </span>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[#0A84FF]">
                    Staff Access Dossier
                  </span>
                  <StatusBadge
                    label={member.role}
                    tone={member.role === 'OWNER' ? 'navy' : 'accent'}
                  />
                  <StatusBadge
                    label={member.active ? 'ACTIVE' : 'SUSPENDED'}
                    tone={member.active ? 'success' : 'error'}
                  />
                </div>
                <h2 className="text-lg font-bold text-[#111827] truncate mt-0.5">
                  {member.name} {isSelf ? '(Current Session)' : ''}
                </h2>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close staff detail drawer"
              className="p-2 rounded-[8px] border border-[#E2E8F0] text-[#64748B] hover:text-[#111827] hover:bg-[#F8FAFC] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="p-5 space-y-5 text-xs flex-1">
            {/* Section A & B: Identity & Security Posture */}
            <section className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="p-3.5 rounded-[10px] border border-[#E2E8F0] bg-[#F8FAFC] space-y-1">
                <span className="font-mono text-[10px] uppercase text-[#64748B] block">
                  A. Staff Identity
                </span>
                <p className="font-semibold text-[#111827]">{member.name}</p>
                <p className="font-mono text-[11px] text-[#0A84FF]">{member.email}</p>
                <p className="font-mono text-[10px] text-[#64748B]">
                  ID: {member.id} · {ROLE_LABELS[member.role]}
                </p>
              </div>

              <div className="p-3.5 rounded-[10px] border border-[#E2E8F0] bg-[#F8FAFC] space-y-1">
                <span className="font-mono text-[10px] uppercase text-[#64748B] block">
                  B. Account &amp; Session Posture
                </span>
                <p className="text-[#111827]">
                  Last Active: <strong className="font-mono">{member.lastActiveIst}</strong>
                </p>
                {member.createdAt && (
                  <p className="font-mono text-[10px] text-[#64748B]">
                    Created: {member.createdAt}
                  </p>
                )}
                <p className="text-[#475569] flex items-center gap-1.5 pt-0.5">
                  <KeyRound className="w-3.5 h-3.5 text-[#0A84FF]" />
                  MFA: <strong>{member.mfaEnabled ? 'Enabled' : 'Not Enrolled'}</strong>
                </p>
              </div>
            </section>

            {/* Section C: Role Permissions */}
            <section className="p-4 rounded-[10px] border border-[#E2E8F0] bg-white space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold uppercase tracking-wider text-[#111827] flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-[#0A84FF]" />
                  C. Effective Role Permissions ({permissions.length})
                </span>
                <StatusBadge label="Fixed Role Policy" tone="neutral" />
              </div>

              <div className="flex flex-wrap gap-1.5">
                {permissions.map((perm) => (
                  <span
                    key={perm}
                    className="px-2 py-1 rounded-[6px] bg-[#F8FAFC] border border-[#E2E8F0] font-mono text-[10px] text-[#111827]"
                  >
                    {perm}
                  </span>
                ))}
              </div>
            </section>

            {/* Section D: Recent Activity */}
            <section className="p-4 rounded-[10px] border border-[#E2E8F0] bg-[#F8FAFC] space-y-3">
              <span className="font-bold uppercase tracking-wider text-[#111827] flex items-center gap-1.5">
                <History className="w-4 h-4 text-[#0A84FF]" />
                D. Recorded Staff Activity ({memberLogs.length})
              </span>

              {memberLogs.length === 0 ? (
                <p className="text-[11px] text-[#64748B]">
                  No recent audit log entries loaded for this staff account.
                </p>
              ) : (
                <ol className="space-y-2">
                  {memberLogs.map((log) => (
                    <li
                      key={log.id}
                      className="p-2.5 rounded-[8px] bg-white border border-[#E2E8F0] flex flex-wrap items-start justify-between gap-2"
                    >
                      <div>
                        <p className="font-semibold text-[#111827]">{log.action}</p>
                        <p className="font-mono text-[10px] text-[#64748B]">
                          {log.resourceType} · {log.resourceLabel}
                        </p>
                      </div>
                      <span className="font-mono text-[10px] text-[#64748B] shrink-0">
                        {log.timestampIst}
                      </span>
                    </li>
                  ))}
                </ol>
              )}
            </section>

            {/* Section E: Available Authorized Controls */}
            <section className="p-4 rounded-[10px] border border-[#E2E8F0] bg-white space-y-3">
              <span className="font-bold uppercase tracking-wider text-[#111827] block">
                E. Authorized Account Controls
              </span>

              {!isOwner || !canEdit ? (
                <p className="text-[11px] text-[#64748B] flex items-center gap-1.5">
                  <Lock className="w-3.5 h-3.5 text-[#DC2626] shrink-0" />
                  Read-only inspection. Modifying Admin staff accounts requires verified <code>OWNER</code> role + <code>staff:write</code> permission.
                </p>
              ) : (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={!canToggleStatus}
                      onClick={() => onRequestStatusToggle(member, !member.active)}
                      className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[8px] text-xs font-semibold transition-colors ${
                        !canToggleStatus
                          ? 'bg-[#F1F5F9] text-[#94A3B8] border border-[#E2E8F0] cursor-not-allowed'
                          : member.active
                            ? 'bg-[#DC2626] hover:bg-[#B91C1C] text-white cursor-pointer'
                            : 'bg-[#16A34A] hover:bg-[#15803D] text-white cursor-pointer'
                      }`}
                    >
                      {member.active ? (
                        <ShieldOff className="w-3.5 h-3.5" />
                      ) : (
                        <ShieldCheck className="w-3.5 h-3.5" />
                      )}
                      {member.active ? 'Suspend Account Access' : 'Reactivate Account'}
                    </button>
                  </div>

                  {(isSelf || isProtectedLastOwner) && (
                    <div className="p-2.5 rounded-[8px] bg-[#FFFBEB] border border-[#FDE68A] text-[#92400E] flex items-start gap-2 text-[11px]">
                      <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>
                        {isSelf
                          ? 'Self-protection rule: You cannot suspend your own active Admin account.'
                          : 'OWNER protection rule: At least one active OWNER account must remain enabled.'}
                      </span>
                    </div>
                  )}

                  <p className="text-[11px] text-[#64748B] leading-relaxed">
                    Backend status toggling (<code>PATCH /api/v1/admin/staff/:staffId/status</code>) automatically revokes active Admin sessions when suspended. Manual per-staff session revocation, role reassignment, and OWNER-triggered temporary passwords remain pending backend contracts.
                  </p>
                </div>
              )}
            </section>
          </div>
        </aside>
      </div>
    </ModalPortal>
  );
}
