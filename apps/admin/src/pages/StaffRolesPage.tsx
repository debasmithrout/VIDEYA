import { useState } from 'react';
import { ShieldAlert, ShieldCheck } from 'lucide-react';
import {
  EmptyState,
  PageHeader,
  PermissionRequired,
  StatusBadge,
} from '@/components/common/AdminPrimitives';
import { ROLE_LABELS, ROLE_PERMISSIONS, useAdminAuth } from '@/context/AdminAuthContext';
import { useAdminStore } from '@/context/AdminStoreContext';
import type { AdminRole } from '@/types/admin';

export function StaffRolesPage() {
  return (
    <PermissionRequired permission="staff:read">
      <StaffRolesContent />
    </PermissionRequired>
  );
}

function StaffRolesContent() {
  const { session, hasPermission } = useAdminAuth();
  const { staff, updateStaffRole } = useAdminStore();
  const canEdit = hasPermission('staff:write');
  const [roleNotice, setRoleNotice] = useState<string | null>(null);

  const activeOwnerCount = staff.filter((m) => m.role === 'OWNER' && m.active).length;

  const handleSafeStaffUpdate = (
    member: (typeof staff)[number],
    nextRole: AdminRole,
    nextActive: boolean
  ) => {
    setRoleNotice(null);
    const isSelf =
      Boolean(session.email) &&
      member.email.toLowerCase() === session.email.toLowerCase();
    if (isSelf && (!nextActive || nextRole !== member.role)) {
      setRoleNotice('You cannot demote or suspend your own active Admin account.');
      return;
    }
    if (
      member.role === 'OWNER' &&
      member.active &&
      (nextRole !== 'OWNER' || !nextActive) &&
      activeOwnerCount <= 1
    ) {
      setRoleNotice('Store must retain at least one active OWNER account.');
      return;
    }
    if (member.active && !nextActive) {
      const confirmed = window.confirm(
        `Suspend Admin access for ${member.name} (${member.email})?`
      );
      if (!confirmed) return;
    }
    updateStaffRole(member.id, nextRole, nextActive);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="ROLE-BASED ACCESS CONTROL"
        title="Staff & Access Roles"
        description="Inspect and adjust admin team assignments across explicit operational roles (`OWNER`, `MANAGER`, `INVENTORY_STAFF`, `ORDER_STAFF`, `CONTENT_STAFF`)."
      />

      <div className="p-3.5 bg-white border border-[#DB0D75]/40 rounded-arch flex items-start gap-2.5 text-xs">
        <ShieldAlert className="w-4 h-4 text-[#DB0D75] shrink-0 mt-0.5" />
        <span>
          Security Notice: Frontend role checks only control UI visibility. Real authorization, JWT validation, and Supabase Row Level Security enforcement must run on backend APIs.
        </span>
      </div>

      {roleNotice && (
        <div
          role="alert"
          className="bg-white border-l-4 border-[#DB0D75] border border-[var(--border-strong)] px-4 py-3 text-xs font-medium text-[#134371] flex items-center justify-between"
        >
          <span>{roleNotice}</span>
          <button
            type="button"
            onClick={() => setRoleNotice(null)}
            className="font-mono text-[10px] uppercase text-[#DB0D75] cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Staff Accounts */}
      <div className="bg-white border border-[var(--border-subtle)] rounded-arch overflow-hidden card-elevation">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#134371] text-white font-mono text-[10px] uppercase tracking-[0.12em]">
              <tr>
                <th className="py-3 px-4">Staff Member</th>
                <th className="py-3 px-3">Role</th>
                <th className="py-3 px-3">MFA</th>
                <th className="py-3 px-3">Last Active (IST)</th>
                <th className="py-3 px-4 text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)]">
              {staff.length === 0 ? (
                <tr>
                  <td colSpan={5} className="p-4">
                    <EmptyState
                      title="No Staff Profiles Loaded"
                      message="Connect /api/v1/admin/staff or enable Dev Fixtures in local development."
                    />
                  </td>
                </tr>
              ) : (
                staff.map((member) => (
                <tr key={member.id} className="hover:bg-[#D8E2EB]/25">
                  <td className="py-3 px-4">
                    <p className="font-semibold text-[#134371]">{member.name}</p>
                    <p className="font-mono text-[10px] text-[var(--ink-muted)]">{member.email}</p>
                  </td>
                  <td className="py-3 px-3">
                    {canEdit ? (
                      <select
                        aria-label={`Assign role for ${member.name}`}
                        value={member.role}
                        onChange={(e) =>
                          handleSafeStaffUpdate(member, e.target.value as AdminRole, member.active)
                        }
                        className="px-2.5 py-1 border border-[var(--border-strong)] bg-white font-mono text-[11px] rounded-sharp"
                      >
                        {(Object.keys(ROLE_LABELS) as AdminRole[]).map((rk) => (
                          <option key={rk} value={rk}>
                            {rk}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <StatusBadge label={member.role} tone="navy" />
                    )}
                  </td>
                  <td className="py-3 px-3">
                    <StatusBadge
                      label={member.mfaEnabled ? 'MFA ON' : 'DISABLED'}
                      tone={member.mfaEnabled ? 'ice' : 'fuchsia'}
                    />
                  </td>
                  <td className="py-3 px-3 font-mono text-[10px]">{member.lastActiveIst}</td>
                  <td className="py-3 px-4 text-right">
                    {canEdit ? (
                      <button
                        type="button"
                        onClick={() => handleSafeStaffUpdate(member, member.role, !member.active)}
                        className={`px-2.5 py-1 font-mono text-[10px] uppercase rounded-sharp border cursor-pointer ${
                          member.active
                            ? 'bg-[#134371] text-white border-[#134371]'
                            : 'bg-white text-[#DB0D75] border-[#DB0D75]'
                        }`}
                      >
                        {member.active ? 'Active' : 'Suspended'}
                      </button>
                    ) : (
                      <StatusBadge label={member.active ? 'ACTIVE' : 'SUSPENDED'} tone="ice" />
                    )}
                  </td>
                </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Explicit Permission Matrix */}
      <div className="bg-white border border-[var(--border-subtle)] rounded-arch p-5 space-y-4 card-elevation">
        <div className="flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-[#DB0D75]" />
          <h2 className="text-base font-bold text-[#134371] uppercase">Explicit Role Permissions</h2>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
          {(Object.keys(ROLE_PERMISSIONS) as AdminRole[]).map((role) => (
            <div key={role} className="p-3.5 border border-[var(--border-subtle)] rounded-sharp space-y-2">
              <div className="flex items-center justify-between">
                <strong className="font-mono text-[#134371]">{role}</strong>
                <StatusBadge label={`${ROLE_PERMISSIONS[role].length} PERMS`} tone="ice" />
              </div>
              <p className="text-[11px] text-[var(--ink-muted)]">{ROLE_LABELS[role]}</p>
              <div className="flex flex-wrap gap-1 pt-1">
                {ROLE_PERMISSIONS[role].slice(0, 10).map((perm) => (
                  <span
                    key={perm}
                    className="px-1.5 py-0.5 bg-[#D8E2EB]/45 font-mono text-[9px] rounded-sharp"
                  >
                    {perm}
                  </span>
                ))}
                {ROLE_PERMISSIONS[role].length > 10 && (
                  <span className="px-1.5 py-0.5 bg-[#134371] text-white font-mono text-[9px] rounded-sharp">
                    +{ROLE_PERMISSIONS[role].length - 10} more
                  </span>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
