import { CheckCircle2, Lock, ShieldAlert } from 'lucide-react';
import { SectionCard, StatusBadge } from '@/components/common/AdminPrimitives';
import { ALL_STAFF_ROLES, CAPABILITY_GROUPS } from '@/components/staff/staffDisplayHelpers';
import { ROLE_PERMISSIONS } from '@/context/AdminAuthContext';

export function PermissionMatrix() {
  return (
    <SectionCard
      title="Role-to-Permission Matrix (Read-Only Authoritative)"
      action={<StatusBadge label="36 Permissions · Read-Only" tone="neutral" />}
    >
      <div className="space-y-4">
        <div className="p-3.5 rounded-[10px] border border-[#BFDBFE] bg-[#EFF6FF]/60 flex items-start gap-2.5 text-xs text-[#1E3A8A]">
          <ShieldAlert className="w-4 h-4 text-[#0A84FF] shrink-0 mt-0.5" />
          <div className="space-y-0.5">
            <p className="font-semibold text-[#111827]">
              OWNER &amp; Backend RBAC Safeguards
            </p>
            <p className="text-[11px] text-[#475569] leading-relaxed">
              Backend enforces fixed role definitions—no arbitrary browser permission editing or privilege escalation is permitted. <code>OWNER</code> cannot be invited via <code>/admin/staff/invite</code>, self-demotion/self-suspension is blocked, and Cashfree refunds require <code>requireAdminRole('OWNER')</code>.
            </p>
          </div>
        </div>

        <div className="overflow-x-auto border border-[#E2E8F0] rounded-[10px]">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[11px] font-mono uppercase tracking-wider text-[#64748B]">
                <th className="py-3 px-4 min-w-[230px]">Module &amp; Permission Key</th>
                {ALL_STAFF_ROLES.map((role) => (
                  <th key={role} className="py-3 px-3 text-center whitespace-nowrap">
                    {role}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F1F5F9]">
              {CAPABILITY_GROUPS.map((group) => (
                <FragmentGroup key={group.id} group={group} />
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </SectionCard>
  );
}

function FragmentGroup({
  group,
}: {
  group: (typeof CAPABILITY_GROUPS)[number];
}) {
  return (
    <>
      <tr className="bg-[#F8FAFC]/80">
        <td
          colSpan={ALL_STAFF_ROLES.length + 1}
          className="py-2 px-4 font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-[#0A84FF]"
        >
          {group.moduleLabel}
        </td>
      </tr>
      {group.permissions.map((perm) => (
        <tr key={perm.key} className="hover:bg-[#F8FAFC] transition-colors">
          <td className="py-2.5 px-4">
            <p className="font-medium text-[#111827]">{perm.label}</p>
            <p className="font-mono text-[10px] text-[#64748B]">{perm.key}</p>
          </td>
          {ALL_STAFF_ROLES.map((role) => {
            const allowed = ROLE_PERMISSIONS[role].includes(perm.key);
            return (
              <td key={role} className="py-2.5 px-3 text-center whitespace-nowrap">
                {allowed ? (
                  <span
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#16A34A]/10 text-[#15803D] font-mono text-[10px] font-semibold"
                    aria-label={`${role} allowed ${perm.key}`}
                  >
                    <CheckCircle2 className="w-3 h-3" />
                    Allowed
                  </span>
                ) : (
                  <span
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#F1F5F9] text-[#64748B] font-mono text-[10px]"
                    aria-label={`${role} restricted ${perm.key}`}
                  >
                    <Lock className="w-3 h-3" />
                    Restricted
                  </span>
                )}
              </td>
            );
          })}
        </tr>
      ))}
    </>
  );
}
