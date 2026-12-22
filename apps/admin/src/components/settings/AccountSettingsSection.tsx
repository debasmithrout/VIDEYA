import { useState } from 'react';
import { LogOut, Monitor, Sparkles } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { SectionCard, StatusBadge } from '@/components/common/AdminPrimitives';
import { ConfirmationDialog, InlineFeedback } from '@/components/common/CommercePrimitives';
import { getStaffInitials } from '@/components/staff/staffDisplayHelpers';
import { ROLE_LABELS, useAdminAuth } from '@/context/AdminAuthContext';
import { useAdminTheme } from '@/context/AdminThemeContext';

export function AccountSettingsSection() {
  const { session, permissions, signOut } = useAdminAuth();
  const { themePreference, resolvedTheme } = useAdminTheme();
  const navigate = useNavigate();
  const [signingOut, setSigningOut] = useState(false);
  const [confirmSignOut, setConfirmSignOut] = useState(false);
  const [signOutError, setSignOutError] = useState('');

  const handleConfirmSignOut = async () => {
    setSigningOut(true);
    setSignOutError('');
    try {
      await signOut();
      setConfirmSignOut(false);
      navigate('/login', { replace: true });
    } catch (error) {
      setSignOutError(error instanceof Error ? error.message : 'Unable to complete sign-out.');
    } finally {
      setSigningOut(false);
    }
  };

  return (
    <div className="space-y-5">
      {signOutError ? <InlineFeedback message={signOutError} tone="error" /> : null}

      <SectionCard
        title="Active Operator Profile"
        eyebrow="Identity details bound to the current Admin authentication session."
        action={
          <StatusBadge
            label={session.isDevSimulatedSession ? 'QA / Dev Session' : 'Verified Backend Cookie'}
            tone={session.isDevSimulatedSession ? 'warning' : 'success'}
          />
        }
      >
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-[#101820] text-lg font-bold tracking-tight text-white">
              {getStaffInitials(session.name)}
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="truncate text-base font-semibold text-[#111827]">{session.name}</h3>
                <StatusBadge label={ROLE_LABELS[session.role]} tone="accent" />
              </div>
              <p className="mt-1 truncate font-mono text-xs text-[#475569]">{session.email}</p>
              <p className="mt-1 text-xs text-[#64748B]">
                Staff ID: <span className="font-mono text-[#111827]">{session.adminId}</span> ·{' '}
                {permissions.length} active RBAC permissions
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={signingOut}
            onClick={() => setConfirmSignOut(true)}
            className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 text-xs font-semibold text-red-700 hover:bg-red-100 disabled:opacity-50"
          >
            <LogOut className="h-4 w-4" aria-hidden="true" />
            {signingOut ? 'Signing Out...' : 'Sign Out'}
          </button>
        </div>
      </SectionCard>

      <SectionCard
        title="Appearance & Liquid Glass Status"
        eyebrow="Live Light / Dark / System theme support (change anytime in General or header toggle)."
        action={
          <span className="inline-flex items-center gap-1 rounded-full border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-1 text-[11px] font-medium text-[#475569]">
            <Monitor className="h-3.5 w-3.5" aria-hidden="true" />
            {resolvedTheme} ({themePreference})
          </span>
        }
      >
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-4">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold text-[#111827]">Light / Dark / System Themes</p>
              <StatusBadge label="Live (Stage D)" tone="success" />
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-[#64748B]">
              Default is Light. Switch instantly using the Sun/Moon toggle in the Admin header or choose Light, Dark, or System inside General Settings.
            </p>
          </div>
          <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-xs font-semibold text-[#111827]">
                <Sparkles className="h-3.5 w-3.5 text-[#0A84FF]" aria-hidden="true" />
                Admin Liquid Glass UI
              </span>
              <StatusBadge label="Awaiting Owner Approval" tone="warning" />
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-[#64748B]">
              Not enabled in Admin yet. Requires explicit owner approval before adding translucent chrome over operational workspaces.
            </p>
          </div>
        </div>
      </SectionCard>

      <ConfirmationDialog
        open={confirmSignOut}
        title="Sign out of VIDEYA Admin?"
        description="Your current Admin HttpOnly cookie session will be terminated cleanly and you will return to the Admin sign-in screen."
        confirmLabel={signingOut ? 'Signing Out...' : 'Sign Out'}
        tone="danger"
        busy={signingOut}
        onCancel={() => setConfirmSignOut(false)}
        onConfirm={handleConfirmSignOut}
      />
    </div>
  );
}
