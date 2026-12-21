import { Building2, ServerCog, ShieldCheck, UserCheck } from 'lucide-react';
import type { ComponentType } from 'react';

export type SettingsSectionId = 'general' | 'account' | 'security' | 'integrations';

export interface SettingsNavItem {
  id: SettingsSectionId;
  label: string;
  description: string;
  badgeText: string;
  icon: ComponentType<{ className?: string }>;
}

interface SettingsNavigationProps {
  activeSection: SettingsSectionId;
  onSelect: (section: SettingsSectionId) => void;
  readOnlyV1Mode: boolean;
  hasUnsavedChanges?: boolean;
}

export function SettingsNavigation({
  activeSection,
  onSelect,
  readOnlyV1Mode,
  hasUnsavedChanges = false,
}: SettingsNavigationProps) {
  const items: SettingsNavItem[] = [
    {
      id: 'general',
      label: 'General & Tax Policy',
      description: 'Store profile, GST thresholds & alerts',
      badgeText: readOnlyV1Mode ? 'v1.0 Lock' : hasUnsavedChanges ? 'Unsaved' : 'Session',
      icon: Building2,
    },
    {
      id: 'account',
      label: 'Admin Profile',
      description: 'Active operator identity & session sign-out',
      badgeText: 'Identity',
      icon: UserCheck,
    },
    {
      id: 'security',
      label: 'Security & Sessions',
      description: 'Auth posture, password recovery & gaps',
      badgeText: 'RBAC',
      icon: ShieldCheck,
    },
    {
      id: 'integrations',
      label: 'Integrations & Env',
      description: 'Backend-managed providers & telemetry',
      badgeText: 'Backend',
      icon: ServerCog,
    },
  ];

  return (
    <aside aria-label="Settings sections" className="w-full xl:w-[272px] xl:shrink-0">
      <nav className="flex gap-2 overflow-x-auto pb-1 xl:flex-col xl:overflow-visible xl:pb-0">
        {items.map((item) => {
          const Icon = item.icon;
          const active = activeSection === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelect(item.id)}
              aria-current={active ? 'page' : undefined}
              className={`group flex min-h-[44px] shrink-0 items-start gap-3 rounded-xl border px-3.5 py-3 text-left transition-colors xl:w-full ${
                active
                  ? 'border-[#0A84FF] bg-[#EFF6FF] text-[#0F172A] shadow-sm'
                  : 'border-[#E2E8F0] bg-white text-[#334155] hover:border-[#CBD5E1] hover:bg-[#F8FAFC]'
              }`}
            >
              <span
                className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border ${
                  active
                    ? 'border-[#BFDBFE] bg-white text-[#0A84FF]'
                    : 'border-[#E2E8F0] bg-[#F8FAFC] text-[#64748B]'
                }`}
              >
                <Icon className="h-4 w-4" aria-hidden="true" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold">{item.label}</span>
                  <span
                    className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${
                      active
                        ? 'bg-[#0A84FF] text-white'
                        : 'bg-[#F1F5F9] text-[#475569]'
                    }`}
                  >
                    {item.badgeText}
                  </span>
                </span>
                <span className="mt-0.5 hidden text-xs leading-snug text-[#64748B] xl:block">
                  {item.description}
                </span>
              </span>
            </button>
          );
        })}
      </nav>
    </aside>
  );
}
