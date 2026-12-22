import { useState } from 'react';
import { Lock, Settings as SettingsIcon } from 'lucide-react';
import { PageHeader, PermissionRequired, StatusBadge } from '@/components/common/AdminPrimitives';
import { AccountSettingsSection } from '@/components/settings/AccountSettingsSection';
import { GeneralSettingsSection } from '@/components/settings/GeneralSettingsSection';
import { IntegrationStatusSection } from '@/components/settings/IntegrationStatusSection';
import {
  SettingsNavigation,
  type SettingsSectionId,
} from '@/components/settings/SettingsNavigation';
import { SecuritySettingsSection } from '@/components/settings/SecuritySettingsSection';
import { V1_ADMIN_SCOPE } from '@/config/v1Scope';
import { ROLE_LABELS, useAdminAuth } from '@/context/AdminAuthContext';
import { useAdminStore } from '@/context/AdminStoreContext';
import { useAdminTheme } from '@/context/AdminThemeContext';

interface SettingsWorkspaceProps {
  readOnlyV1Mode: boolean;
}

function SettingsWorkspace({ readOnlyV1Mode }: SettingsWorkspaceProps) {
  const { settings, saveSettings } = useAdminStore();
  const { session, hasPermission } = useAdminAuth();
  const { themePreference, resolvedTheme } = useAdminTheme();
  const [activeSection, setActiveSection] = useState<SettingsSectionId>('general');
  const canWriteSettings = hasPermission('settings:write') && !readOnlyV1Mode;

  return (
    <div className="mx-auto max-w-[1440px] space-y-6">
      <PageHeader
        eyebrow="Admin Control & Policy"
        title="Admin Settings & Security"
        description={
          readOnlyV1Mode
            ? 'Read-Only in v1.0 — canonical store policy, operator profile, authentication posture, and backend-owned infrastructure overview.'
            : 'Store policies, active operator identity, security controls, and backend infrastructure status.'
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge
              label={readOnlyV1Mode ? 'Read-Only in v1.0' : 'Session Edit Mode (v1.1)'}
              tone={readOnlyV1Mode ? 'warning' : 'accent'}
            />
            <StatusBadge label={`Role: ${session.role}`} tone="neutral" />
          </div>
        }
      />

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-xl border border-[#E2E8F0] bg-white p-4 shadow-xs">
          <div className="flex items-center justify-between gap-2 text-xs font-medium text-[#64748B]">
            <span>Policy State</span>
            <Lock className="h-3.5 w-3.5 text-amber-600" aria-hidden="true" />
          </div>
          <p className="mt-1.5 text-base font-bold text-[#111827]">
            {readOnlyV1Mode ? 'Read-Only in v1.0' : 'Session Mode'}
          </p>
          <p className="mt-0.5 text-[11px] text-[#64748B]">
            {readOnlyV1Mode ? 'Backend CRUD not enabled' : 'Pending /admin/settings API'}
          </p>
        </div>

        <div className="rounded-xl border border-[#E2E8F0] bg-white p-4 shadow-xs">
          <div className="flex items-center justify-between gap-2 text-xs font-medium text-[#64748B]">
            <span>Operator Access</span>
            <SettingsIcon className="h-3.5 w-3.5 text-[#0A84FF]" aria-hidden="true" />
          </div>
          <p className="mt-1.5 truncate text-base font-bold text-[#111827]">{session.name}</p>
          <p className="mt-0.5 text-[11px] text-[#64748B]">{ROLE_LABELS[session.role]}</p>
        </div>

        <div className="rounded-xl border border-[#E2E8F0] bg-white p-4 shadow-xs">
          <p className="text-xs font-medium text-[#64748B]">GST Reference Engine</p>
          <p className="mt-1.5 text-base font-bold tabular-nums text-[#111827]">
            5% / 12% India Apparel
          </p>
          <p className="mt-0.5 text-[11px] text-[#64748B]">
            Complimentary shipping at Rs.{' '}
            {settings.complimentaryShippingThresholdInr.toLocaleString('en-IN')}
          </p>
        </div>

        <div className="rounded-xl border border-[#E2E8F0] bg-white p-4 shadow-xs">
          <p className="text-xs font-medium text-[#64748B]">Auth &amp; Session Guard</p>
          <p className="mt-1.5 text-base font-bold text-[#111827]">HttpOnly Cookie Isolated</p>
          <p className="mt-0.5 text-[11px] text-[#64748B]">
            Appearance: {resolvedTheme} ({themePreference})
          </p>
        </div>
      </div>

      <div className="flex flex-col gap-6 xl:flex-row xl:items-start">
        <SettingsNavigation
          activeSection={activeSection}
          onSelect={setActiveSection}
          readOnlyV1Mode={readOnlyV1Mode}
        />

        <div className="min-w-0 flex-1">
          {activeSection === 'general' ? (
            <GeneralSettingsSection
              settings={settings}
              readOnlyV1Mode={readOnlyV1Mode}
              canWriteSettings={canWriteSettings}
              onSave={saveSettings}
            />
          ) : null}
          {activeSection === 'account' ? <AccountSettingsSection /> : null}
          {activeSection === 'security' ? <SecuritySettingsSection /> : null}
          {activeSection === 'integrations' ? <IntegrationStatusSection /> : null}
        </div>
      </div>
    </div>
  );
}

/**
 * Preserved export for V1 scope alignment tests and v1.0 Read-Only policy gating.
 * Must always render "Read-Only in v1.0" and ZERO type="submit" elements.
 */
export function SettingsReadOnlyPolicyView() {
  return <SettingsWorkspace readOnlyV1Mode={true} />;
}

export function SettingsContent() {
  if (!V1_ADMIN_SCOPE.enableBrowserSettingsCrud) {
    return <SettingsReadOnlyPolicyView />;
  }
  return <SettingsWorkspace readOnlyV1Mode={false} />;
}

export function SettingsPage() {
  return (
    <PermissionRequired permission="settings:read">
      <SettingsContent />
    </PermissionRequired>
  );
}
