import { ShieldCheck } from 'lucide-react';
import { SectionCard, StatusBadge } from '@/components/common/AdminPrimitives';
import { ALL_STAFF_ROLES } from '@/components/staff/staffDisplayHelpers';
import { ROLE_LABELS, ROLE_PERMISSIONS } from '@/context/AdminAuthContext';
import type { AdminRole, StaffMember } from '@/types/admin';

export function RoleOverview({
  staff,
  selectedRoleFilter,
  onSelectRoleFilter,
}: {
  staff: StaffMember[];
  selectedRoleFilter: 'all' | AdminRole;
  onSelectRoleFilter: (next: 'all' | AdminRole) => void;
}) {
  return (
    <SectionCard
      title="Authoritative RBAC Roles Overview"
      action={
        <span className="inline-flex items-center gap-1.5 text-xs font-mono text-[#64748B]">
          <ShieldCheck className="w-4 h-4 text-[#0A84FF]" />
          5 Fixed Backend Roles
        </span>
      }
    >
      <p className="text-xs text-[#64748B] mb-4">
        Permissions are defined centrally in backend RBAC middleware (<code>permissions.ts</code>) and verified on every API request from <code>public.admin_staff.role</code>. Click a role card to filter the directory.
      </p>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-5 gap-3">
        {ALL_STAFF_ROLES.map((role) => {
          const perms = ROLE_PERMISSIONS[role];
          const assignedCount = staff.filter((m) => m.role === role).length;
          const activeCount = staff.filter((m) => m.role === role && m.active).length;
          const isSelected = selectedRoleFilter === role;

          return (
            <button
              key={role}
              type="button"
              aria-pressed={isSelected}
              onClick={() => onSelectRoleFilter(isSelected ? 'all' : role)}
              className={`text-left p-3.5 rounded-[10px] border transition-colors cursor-pointer flex flex-col justify-between gap-2.5 ${
                isSelected
                  ? 'border-[#0A84FF] bg-[#EFF6FF]/65'
                  : 'border-[#E2E8F0] bg-[#F8FAFC] hover:border-[#94A3B8]'
              }`}
            >
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <strong className="font-mono text-xs text-[#111827]">{role}</strong>
                  <StatusBadge
                    label={`${perms.length} perms`}
                    tone={role === 'OWNER' ? 'accent' : 'neutral'}
                  />
                </div>
                <p className="text-[11px] text-[#475569] leading-snug">
                  {ROLE_LABELS[role]}
                </p>
              </div>

              <div className="pt-2 border-t border-[#E2E8F0] flex items-center justify-between text-[11px] text-[#64748B]">
                <span>
                  Assigned: <strong className="font-mono text-[#111827]">{assignedCount}</strong>
                </span>
                <span>
                  Active: <strong className="font-mono text-[#16A34A]">{activeCount}</strong>
                </span>
              </div>
            </button>
          );
        })}
      </div>
    </SectionCard>
  );
}
