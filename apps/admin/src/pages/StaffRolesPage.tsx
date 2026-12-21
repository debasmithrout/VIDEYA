import { useMemo, useState } from 'react';
import { RefreshCcw, ShieldAlert, UserPlus } from 'lucide-react';
import {
  PageHeader,
  PermissionRequired,
} from '@/components/common/AdminPrimitives';
import {
  ConfirmationDialog,
  FilterChipBar,
  InlineFeedback,
  ModuleLoadingSkeleton,
  ModuleUnavailableState,
  SearchField,
} from '@/components/common/CommercePrimitives';
import { PermissionMatrix } from '@/components/staff/PermissionMatrix';
import { RoleOverview } from '@/components/staff/RoleOverview';
import { StaffDetailDrawer } from '@/components/staff/StaffDetailDrawer';
import { StaffDirectoryTable } from '@/components/staff/StaffDirectoryTable';
import { StaffFormDrawer } from '@/components/staff/StaffFormDrawer';
import { StaffKpiCards } from '@/components/staff/StaffKpiCards';
import {
  computeRolePermissionDiff,
  computeStaffOverviewMetrics,
  filterAndSortStaff,
  type StaffSortOption,
} from '@/components/staff/staffDisplayHelpers';
import { V1_ADMIN_SCOPE } from '@/config/v1Scope';
import { useAdminAuth } from '@/context/AdminAuthContext';
import { useAdminStore } from '@/context/AdminStoreContext';
import type { AdminRole, StaffMember } from '@/types/admin';

type PendingStaffAction =
  | { kind: 'status'; member: StaffMember; nextActive: boolean }
  | { kind: 'role'; member: StaffMember; nextRole: AdminRole };

export function StaffRolesPage() {
  return (
    <PermissionRequired permission="staff:read">
      <StaffRolesContent />
    </PermissionRequired>
  );
}

export function StaffRolesContent() {
  const { session, hasPermission } = useAdminAuth();
  const {
    usingDevFixtures,
    loadingLiveModules,
    liveSyncError,
    refreshLiveModules,
    staff,
    activityLogs,
    updateStaffRole,
    inviteStaff,
  } = useAdminStore();

  const canEdit = hasPermission('staff:write');
  const isOwner = session.role === 'OWNER';

  const [query, setQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState<'all' | AdminRole>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [sort, setSort] = useState<StaffSortOption>('role');

  const [selectedMemberId, setSelectedMemberId] = useState<string | null>(null);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviting, setInviting] = useState(false);
  const [inviteError, setInviteError] = useState<string | null>(null);

  const [pendingAction, setPendingAction] = useState<PendingStaffAction | null>(null);
  const [actionBusy, setActionBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    tone: 'success' | 'error' | 'warning' | 'info';
    message: string;
  } | null>(null);

  const metrics = useMemo(() => computeStaffOverviewMetrics(staff), [staff]);

  const filteredStaff = useMemo(
    () =>
      filterAndSortStaff(staff, {
        query,
        role: roleFilter,
        status: statusFilter,
        sort,
      }),
    [query, roleFilter, sort, staff, statusFilter]
  );

  const selectedMember = useMemo(
    () => staff.find((m) => m.id === selectedMemberId) ?? null,
    [selectedMemberId, staff]
  );

  const handleResetFilters = () => {
    setQuery('');
    setRoleFilter('all');
    setStatusFilter('all');
    setSort('role');
  };

  const handleConfirmPendingAction = async () => {
    if (!pendingAction || !canEdit || !isOwner || actionBusy) return;
    const { member } = pendingAction;

    if (pendingAction.kind === 'role') {
      if (!usingDevFixtures || !V1_ADMIN_SCOPE.enableStaffRoleReassignment) {
        setActionError(
          'Live role reassignment is disabled in v1.0 because backend routes expose staff invite and active status toggling only.'
        );
        return;
      }
      setActionBusy(true);
      setActionError(null);
      try {
        await updateStaffRole(member.id, pendingAction.nextRole, member.active);
        setFeedback({
          tone: 'success',
          message: `Updated dev preview role for ${member.name} to ${pendingAction.nextRole}.`,
        });
        setPendingAction(null);
      } catch (err) {
        setActionError(err instanceof Error ? err.message : 'Unable to update role.');
      } finally {
        setActionBusy(false);
      }
      return;
    }

    setActionBusy(true);
    setActionError(null);
    try {
      await updateStaffRole(member.id, member.role, pendingAction.nextActive);
      setFeedback({
        tone: 'success',
        message: `${pendingAction.nextActive ? 'Reactivated' : 'Suspended'} Admin account access for ${member.name}.`,
      });
      setPendingAction(null);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Staff status mutation failed.');
    } finally {
      setActionBusy(false);
    }
  };

  const liveUnavailable =
    !usingDevFixtures && !loadingLiveModules && Boolean(liveSyncError) && staff.length === 0;

  const pendingDiff =
    pendingAction?.kind === 'role'
      ? computeRolePermissionDiff(pendingAction.member.role, pendingAction.nextRole)
      : null;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="ADMIN CONTROL · RBAC & STAFF SECURITY"
        title="Staff & Access Roles"
        description="Inspect authorized Admin accounts, enforce strict OWNER-gated provisioning, monitor active status, and audit the authoritative 5-role permission matrix."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {canEdit && isOwner && (
              <button
                type="button"
                onClick={() => {
                  setInviteError(null);
                  setInviteOpen(true);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[8px] bg-[#0A84FF] hover:bg-[#006FE0] text-white text-xs font-semibold transition-colors cursor-pointer"
              >
                <UserPlus className="w-3.5 h-3.5" />
                Invite Staff
              </button>
            )}
            <button
              type="button"
              onClick={() => void refreshLiveModules()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[8px] bg-[#101820] hover:bg-[#1E293B] text-white text-xs font-semibold transition-colors cursor-pointer"
            >
              <RefreshCcw className="w-3.5 h-3.5" />
              Refresh
            </button>
          </div>
        }
      />

      {usingDevFixtures && (
        <InlineFeedback
          tone="info"
          message="DEVELOPMENT PREVIEW DATA: Showing isolated Dev/Preview staff fixtures. Live staff mutations require authenticated OWNER session."
        />
      )}

      <div className="px-4 py-3 bg-white border border-[#E2E8F0] rounded-[12px] flex items-start gap-2.5 text-xs text-[#64748B]">
        <ShieldAlert className="w-4 h-4 text-[#0A84FF] shrink-0 mt-0.5" />
        <span>
          <strong className="text-[#111827]">Security Notice:</strong> Frontend role checks govern UI visibility only. Real JWT validation, <code>OWNER</code> enforcement, and Supabase Row-Level Security run strictly on backend APIs. Public Admin registration is disabled.
        </span>
      </div>

      {liveSyncError && !liveUnavailable && (
        <InlineFeedback tone="warning" message={liveSyncError} />
      )}

      {feedback && (
        <InlineFeedback
          tone={feedback.tone}
          message={feedback.message}
          onDismiss={() => setFeedback(null)}
        />
      )}

      <StaffKpiCards
        metrics={metrics}
        loading={loadingLiveModules}
        errorMessage={liveUnavailable ? liveSyncError : null}
        scopeLabel={usingDevFixtures ? 'Loaded Preview Roster' : 'Loaded Staff Roster'}
      />

      <RoleOverview
        staff={staff}
        selectedRoleFilter={roleFilter}
        onSelectRoleFilter={setRoleFilter}
      />

      {/* Staff Filters */}
      <div className="admin-card p-4 space-y-3.5 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <FilterChipBar<'all' | 'active' | 'inactive'>
            ariaLabel="Filter staff by account status"
            value={statusFilter}
            onChange={setStatusFilter}
            options={[
              { id: 'all', label: 'All Accounts', count: metrics.totalStaff },
              { id: 'active', label: 'Active', count: metrics.activeStaff, tone: 'success' },
              {
                id: 'inactive',
                label: 'Suspended / Inactive',
                count: metrics.inactiveStaff,
                tone: 'warning',
              },
            ]}
          />
          <button
            type="button"
            onClick={handleResetFilters}
            className="px-3 py-1.5 rounded-[8px] border border-[#E2E8F0] bg-white hover:bg-[#F8FAFC] text-xs font-medium text-[#64748B] cursor-pointer"
          >
            Reset Filters
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          <SearchField
            value={query}
            onChange={setQuery}
            placeholder="Search staff name, email, or ID..."
            ariaLabel="Search staff"
            className="sm:col-span-2"
          />

          <select
            aria-label="Filter by staff role"
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value as 'all' | AdminRole)}
            className="px-3 py-2 border border-[#E2E8F0] bg-white rounded-[8px] text-xs font-medium text-[#111827]"
          >
            <option value="all">All Roles</option>
            <option value="OWNER">OWNER</option>
            <option value="MANAGER">MANAGER</option>
            <option value="ORDER_STAFF">ORDER_STAFF</option>
            <option value="CONTENT_STAFF">CONTENT_STAFF</option>
            <option value="INVENTORY_STAFF">INVENTORY_STAFF</option>
          </select>

          <select
            aria-label="Sort staff directory"
            value={sort}
            onChange={(e) => setSort(e.target.value as StaffSortOption)}
            className="px-3 py-2 border border-[#E2E8F0] bg-white rounded-[8px] text-xs font-medium text-[#111827]"
          >
            <option value="role">Sort: Role Priority</option>
            <option value="name">Sort: Name A-Z</option>
            <option value="lastActive">Sort: Latest Activity</option>
            <option value="status">Sort: Active First</option>
          </select>
        </div>
      </div>

      {loadingLiveModules && staff.length === 0 ? (
        <ModuleLoadingSkeleton rows={5} />
      ) : liveUnavailable ? (
        <ModuleUnavailableState
          title="Staff & RBAC API Unavailable"
          message={liveSyncError ?? 'Unable to load /api/v1/admin/staff.'}
          onRetry={() => void refreshLiveModules()}
          retrying={loadingLiveModules}
        />
      ) : (
        <StaffDirectoryTable
          staff={filteredStaff}
          currentSessionEmail={session.email}
          canEdit={canEdit}
          isOwner={isOwner}
          activeOwnerCount={metrics.activeOwnerCount}
          onSelectMember={(m) => setSelectedMemberId(m.id)}
          onRequestStatusToggle={(member, nextActive) => {
            setActionError(null);
            setPendingAction({ kind: 'status', member, nextActive });
          }}
          onRequestRoleChange={(member, nextRole) => {
            if (nextRole === member.role) return;
            setActionError(null);
            setPendingAction({ kind: 'role', member, nextRole });
          }}
          onResetFilters={handleResetFilters}
        />
      )}

      <PermissionMatrix />

      {selectedMember && (
        <StaffDetailDrawer
          member={selectedMember}
          activityLogs={activityLogs}
          currentSessionEmail={session.email}
          canEdit={canEdit}
          isOwner={isOwner}
          activeOwnerCount={metrics.activeOwnerCount}
          onClose={() => setSelectedMemberId(null)}
          onRequestStatusToggle={(member, nextActive) => {
            setActionError(null);
            setPendingAction({ kind: 'status', member, nextActive });
          }}
        />
      )}

      <StaffFormDrawer
        open={inviteOpen}
        submitting={inviting}
        existingEmails={staff.map((m) => m.email)}
        errorMessage={inviteError}
        onClose={() => setInviteOpen(false)}
        onInvite={async (payload) => {
          setInviting(true);
          setInviteError(null);
          try {
            await inviteStaff(payload);
            setInviteOpen(false);
            setFeedback({
              tone: 'success',
              message: `Invitation processed for ${payload.email} (${payload.role}).`,
            });
          } catch (err) {
            setInviteError(
              err instanceof Error ? err.message : 'Unable to invite staff member.'
            );
          } finally {
            setInviting(false);
          }
        }}
      />

      <ConfirmationDialog
        open={Boolean(pendingAction)}
        title={
          pendingAction?.kind === 'status'
            ? pendingAction.nextActive
              ? `Reactivate ${pendingAction.member.name}?`
              : `Suspend ${pendingAction.member.name}?`
            : `Change role for ${pendingAction?.member.name ?? ''}?`
        }
        description={
          pendingAction?.kind === 'status'
            ? pendingAction.nextActive
              ? `Restores Admin access for ${pendingAction.member.email} as ${pendingAction.member.role}.`
              : `Immediately disables Admin access for ${pendingAction.member.email} via PATCH /api/v1/admin/staff/${pendingAction.member.id}/status and revokes active backend sessions.`
            : pendingDiff
              ? `Role transition: ${pendingAction?.member.role} -> ${pendingAction?.nextRole}. Grants ${pendingDiff.gained.length} permissions, removes ${pendingDiff.lost.length} permissions.`
              : 'Confirm role update.'
        }
        tone={pendingAction?.kind === 'status' && !pendingAction.nextActive ? 'danger' : 'primary'}
        confirmLabel={
          pendingAction?.kind === 'status'
            ? pendingAction.nextActive
              ? 'Confirm Reactivation'
              : 'Confirm Suspension'
            : 'Confirm Role Change'
        }
        busy={actionBusy}
        errorMessage={actionError}
        onCancel={() => !actionBusy && setPendingAction(null)}
        onConfirm={handleConfirmPendingAction}
      />
    </div>
  );
}
