import { useState } from 'react';
import { Eye, Lock, ShieldCheck, ShieldOff } from 'lucide-react';
import { EmptyState, StatusBadge } from '@/components/common/AdminPrimitives';
import { PaginationBar } from '@/components/common/CommercePrimitives';
import { getStaffInitials } from '@/components/staff/staffDisplayHelpers';
import { V1_ADMIN_SCOPE } from '@/config/v1Scope';
import { ROLE_LABELS } from '@/context/AdminAuthContext';
import type { AdminRole, StaffMember } from '@/types/admin';

export function StaffDirectoryTable({
  staff,
  currentSessionEmail,
  canEdit,
  isOwner,
  activeOwnerCount,
  onSelectMember,
  onRequestStatusToggle,
  onRequestRoleChange,
  onResetFilters,
}: {
  staff: StaffMember[];
  currentSessionEmail: string;
  canEdit: boolean;
  isOwner: boolean;
  activeOwnerCount: number;
  onSelectMember: (member: StaffMember) => void;
  onRequestStatusToggle: (member: StaffMember, nextActive: boolean) => void;
  onRequestRoleChange: (member: StaffMember, nextRole: AdminRole) => void;
  onResetFilters: () => void;
}) {
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const totalPages = Math.max(1, Math.ceil(staff.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paged = staff.slice((safePage - 1) * pageSize, safePage * pageSize);

  if (staff.length === 0) {
    return (
      <EmptyState
        title="No Staff Profiles Match Filters"
        message="Adjust staff search, role, or account status filters, or refresh from /api/v1/admin/staff."
        action={
          <button
            type="button"
            onClick={onResetFilters}
            className="px-4 py-2 rounded-[8px] border border-[#E2E8F0] bg-white hover:bg-[#F8FAFC] text-xs font-semibold text-[#111827] cursor-pointer"
          >
            Reset Staff Filters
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
              <th className="py-3 px-4">Staff Member</th>
              <th className="py-3 px-3">Staff ID</th>
              <th className="py-3 px-3">Assigned Role</th>
              <th className="py-3 px-3">MFA</th>
              <th className="py-3 px-3">Last Active (IST)</th>
              <th className="py-3 px-3">Account Status</th>
              <th className="py-3 px-4 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#F1F5F9]">
            {paged.map((member) => {
              const isSelf =
                Boolean(currentSessionEmail) &&
                member.email.toLowerCase() === currentSessionEmail.toLowerCase();
              const isProtectedLastOwner =
                member.role === 'OWNER' && member.active && activeOwnerCount <= 1;
              const canToggleStatus = canEdit && isOwner && !isSelf && !isProtectedLastOwner;

              return (
                <tr
                  key={member.id}
                  data-testid={`staff-row-${member.id}`}
                  className="hover:bg-[#F8FAFC] transition-colors"
                >
                  <td className="py-3.5 px-4">
                    <div className="flex items-center gap-3">
                      <span
                        aria-hidden="true"
                        className={`w-9 h-9 rounded-full flex items-center justify-center font-mono text-xs font-bold shrink-0 ${
                          member.role === 'OWNER'
                            ? 'bg-[#101820] text-white'
                            : 'bg-[#EFF6FF] text-[#0A84FF] border border-[#BFDBFE]'
                        }`}
                      >
                        {getStaffInitials(member.name)}
                      </span>
                      <div className="min-w-0">
                        <p className="font-semibold text-[#111827] flex items-center gap-1.5">
                          <span className="truncate">{member.name}</span>
                          {isSelf && <StatusBadge label="YOU" tone="accent" />}
                        </p>
                        <p className="font-mono text-[11px] text-[#64748B] truncate">
                          {member.email}
                        </p>
                      </div>
                    </div>
                  </td>

                  <td className="py-3.5 px-3 font-mono text-[11px] text-[#475569] whitespace-nowrap">
                    {member.id}
                  </td>

                  <td className="py-3.5 px-3 whitespace-nowrap">
                    {canEdit && V1_ADMIN_SCOPE.enableStaffRoleReassignment ? (
                      <select
                        aria-label={`Assign role for ${member.name}`}
                        value={member.role}
                        onChange={(e) =>
                          onRequestRoleChange(member, e.target.value as AdminRole)
                        }
                        className="px-2.5 py-1.5 border border-[#CBD5E1] bg-white font-mono text-[11px] rounded-[8px]"
                      >
                        {(Object.keys(ROLE_LABELS) as AdminRole[]).map((rk) => (
                          <option key={rk} value={rk}>
                            {rk}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <StatusBadge
                        label={member.role}
                        tone={member.role === 'OWNER' ? 'navy' : 'accent'}
                      />
                    )}
                  </td>

                  <td className="py-3.5 px-3 whitespace-nowrap">
                    <StatusBadge
                      label={member.mfaEnabled ? 'MFA ON' : 'NOT ENROLLED'}
                      tone={member.mfaEnabled ? 'success' : 'neutral'}
                    />
                  </td>

                  <td className="py-3.5 px-3 font-mono text-[11px] text-[#64748B] whitespace-nowrap">
                    {member.lastActiveIst}
                  </td>

                  <td className="py-3.5 px-3 whitespace-nowrap">
                    <StatusBadge
                      label={member.active ? 'ACTIVE' : 'SUSPENDED'}
                      tone={member.active ? 'success' : 'error'}
                    />
                  </td>

                  <td className="py-3.5 px-4 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => onSelectMember(member)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-[8px] border border-[#E2E8F0] bg-white hover:border-[#0A84FF] hover:text-[#0A84FF] text-[11px] font-semibold text-[#111827] cursor-pointer"
                      >
                        <Eye className="w-3 h-3" />
                        Inspect
                      </button>

                      {canEdit && isOwner && (
                        <button
                          type="button"
                          disabled={!canToggleStatus}
                          title={
                            isSelf
                              ? 'Cannot suspend your own active session'
                              : isProtectedLastOwner
                                ? 'Cannot suspend last active OWNER'
                                : member.active
                                  ? 'Suspend account access'
                                  : 'Activate account access'
                          }
                          onClick={() => onRequestStatusToggle(member, !member.active)}
                          className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-[8px] border text-[11px] font-semibold transition-colors ${
                            !canToggleStatus
                              ? 'border-[#E2E8F0] bg-[#F8FAFC] text-[#94A3B8] cursor-not-allowed'
                              : member.active
                                ? 'border-[#FECACA] bg-white text-[#DC2626] hover:bg-[#DC2626] hover:text-white cursor-pointer'
                                : 'border-[#BBF7D0] bg-white text-[#16A34A] hover:bg-[#16A34A] hover:text-white cursor-pointer'
                          }`}
                        >
                          {!canToggleStatus ? (
                            <Lock className="w-3 h-3" />
                          ) : member.active ? (
                            <ShieldOff className="w-3 h-3" />
                          ) : (
                            <ShieldCheck className="w-3 h-3" />
                          )}
                          {member.active ? 'Suspend' : 'Activate'}
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Mobile / Tablet Stacked Cards (< lg) */}
      <div className="lg:hidden divide-y divide-[#E2E8F0]">
        {paged.map((member) => {
          const isSelf =
            Boolean(currentSessionEmail) &&
            member.email.toLowerCase() === currentSessionEmail.toLowerCase();
          const isProtectedLastOwner =
            member.role === 'OWNER' && member.active && activeOwnerCount <= 1;
          const canToggleStatus = canEdit && isOwner && !isSelf && !isProtectedLastOwner;

          return (
            <div key={member.id} className="p-4 space-y-2.5 text-xs">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    aria-hidden="true"
                    className={`w-9 h-9 rounded-full flex items-center justify-center font-mono text-xs font-bold shrink-0 ${
                      member.role === 'OWNER'
                        ? 'bg-[#101820] text-white'
                        : 'bg-[#EFF6FF] text-[#0A84FF] border border-[#BFDBFE]'
                    }`}
                  >
                    {getStaffInitials(member.name)}
                  </span>
                  <div className="min-w-0">
                    <p className="font-semibold text-[#111827] truncate">
                      {member.name} {isSelf ? '(You)' : ''}
                    </p>
                    <p className="font-mono text-[10px] text-[#64748B] truncate">
                      {member.email} · {member.id}
                    </p>
                  </div>
                </div>
                <StatusBadge
                  label={member.active ? 'ACTIVE' : 'SUSPENDED'}
                  tone={member.active ? 'success' : 'error'}
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <StatusBadge
                  label={member.role}
                  tone={member.role === 'OWNER' ? 'navy' : 'accent'}
                />
                <StatusBadge
                  label={member.mfaEnabled ? 'MFA ON' : 'MFA OFF'}
                  tone={member.mfaEnabled ? 'success' : 'neutral'}
                />
              </div>

              <div className="flex items-center justify-between gap-2 pt-1">
                <span className="font-mono text-[10px] text-[#64748B]">
                  {member.lastActiveIst}
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => onSelectMember(member)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-[8px] border border-[#E2E8F0] bg-white text-[11px] font-semibold text-[#111827] cursor-pointer"
                  >
                    <Eye className="w-3 h-3" />
                    Inspect
                  </button>
                  {canToggleStatus && (
                    <button
                      type="button"
                      onClick={() => onRequestStatusToggle(member, !member.active)}
                      className={`px-2.5 py-1.5 rounded-[8px] text-[11px] font-semibold text-white cursor-pointer ${
                        member.active ? 'bg-[#DC2626]' : 'bg-[#16A34A]'
                      }`}
                    >
                      {member.active ? 'Suspend' : 'Activate'}
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <div className="px-4 pb-4">
        <PaginationBar
          totalItems={staff.length}
          page={safePage}
          pageSize={pageSize}
          onPageChange={setPage}
          onPageSizeChange={(next) => {
            setPageSize(next);
            setPage(1);
          }}
          scopeNote="Loaded staff roster"
        />
      </div>
    </div>
  );
}
