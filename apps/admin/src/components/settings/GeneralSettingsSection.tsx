import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Bell, Building2, Lock, Monitor, Moon, ReceiptIndianRupee, RotateCcw, Save, Sun } from 'lucide-react';
import { SectionCard, StatusBadge } from '@/components/common/AdminPrimitives';
import { ConfirmationDialog, InlineFeedback } from '@/components/common/CommercePrimitives';
import { useAdminTheme, type AdminThemePreference } from '@/context/AdminThemeContext';
import type { StoreSettings } from '@/types/admin';

interface GeneralSettingsSectionProps {
  settings: StoreSettings;
  readOnlyV1Mode: boolean;
  canWriteSettings: boolean;
  onSave?: (next: StoreSettings) => void;
}

interface ValidationErrors {
  storeName?: string;
  legalEntity?: string;
  supportEmail?: string;
  supportPhone?: string;
  complimentaryShippingThresholdInr?: string;
  defaultGstPercent?: string;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function validateStoreSettingsDraft(draft: StoreSettings): ValidationErrors {
  const errors: ValidationErrors = {};
  if (draft.storeName.trim().length < 2) {
    errors.storeName = 'Store display name must be at least 2 characters.';
  }
  if (draft.legalEntity.trim().length < 2) {
    errors.legalEntity = 'Registered legal entity is required.';
  }
  if (!EMAIL_PATTERN.test(draft.supportEmail.trim())) {
    errors.supportEmail = 'Enter a valid support email address.';
  }
  if (draft.supportPhone.trim().length < 7) {
    errors.supportPhone = 'Enter a valid support phone number.';
  }
  if (
    !Number.isFinite(draft.complimentaryShippingThresholdInr) ||
    draft.complimentaryShippingThresholdInr < 0
  ) {
    errors.complimentaryShippingThresholdInr = 'Threshold must be 0 or greater.';
  }
  if (
    !Number.isFinite(draft.defaultGstPercent) ||
    draft.defaultGstPercent < 0 ||
    draft.defaultGstPercent > 28
  ) {
    errors.defaultGstPercent = 'Default GST rate must stay between 0% and 28%.';
  }
  return errors;
}

function AdminAppearanceSelectorCard() {
  const { themePreference, resolvedTheme, setThemePreference } = useAdminTheme();
  const options: Array<{
    value: AdminThemePreference;
    label: string;
    detail: string;
    icon: typeof Sun;
  }> = [
    { value: 'light', label: 'Light', detail: 'Default workspace', icon: Sun },
    { value: 'dark', label: 'Dark', detail: 'Deep graphite console', icon: Moon },
    { value: 'system', label: 'System', detail: `Matches OS (${resolvedTheme})`, icon: Monitor },
  ];

  return (
    <SectionCard
      title="Appearance (Device Preference)"
      eyebrow="Personal display setting — synced with header toggle; independent from Customer app & server config."
      action={<StatusBadge label={`Active: ${resolvedTheme}`} tone="accent" />}
    >
      <div className="space-y-3">
        <div
          role="radiogroup"
          aria-label="Admin console theme"
          className="grid grid-cols-1 gap-2.5 sm:grid-cols-3"
        >
          {options.map((opt) => {
            const Icon = opt.icon;
            const selected = themePreference === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                role="radio"
                aria-checked={selected}
                data-admin-theme-option={opt.value}
                onClick={() => setThemePreference(opt.value)}
                className={`flex min-h-[52px] items-center gap-3 rounded-xl border px-3.5 py-2.5 text-left transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0A84FF] ${
                  selected
                    ? 'border-[#0A84FF] bg-[#EFF6FF] text-[#0F172A] ring-1 ring-[#0A84FF]'
                    : 'border-[#E2E8F0] bg-[#F8FAFC] text-[#334155] hover:border-[#CBD5E1]'
                }`}
              >
                <span
                  className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border ${
                    selected
                      ? 'border-[#0A84FF] bg-[#0A84FF] text-white'
                      : 'border-[#E2E8F0] bg-white text-[#475569]'
                  }`}
                >
                  <Icon className="h-4 w-4" aria-hidden="true" />
                </span>
                <span className="min-w-0">
                  <span className="block text-xs font-semibold text-[#111827]">
                    {opt.label}
                    {opt.value === 'light' ? ' (Default)' : ''}
                  </span>
                  <span className="block text-[11px] text-[#64748B] truncate">{opt.detail}</span>
                </span>
              </button>
            );
          })}
        </div>
        <p className="text-[11px] text-[#64748B]">
          Stored locally under <code className="font-mono">videya_admin_theme</code>. First-time visits default to Light. Admin Liquid Glass is intentionally deferred pending explicit owner approval.
        </p>
      </div>
    </SectionCard>
  );
}

export function GeneralSettingsSection({
  settings,
  readOnlyV1Mode,
  canWriteSettings,
  onSave,
}: GeneralSettingsSectionProps) {
  const [form, setForm] = useState<StoreSettings>(settings);
  const [savedNotice, setSavedNotice] = useState('');
  const [errorNotice, setErrorNotice] = useState('');
  const [confirmDiscardOpen, setConfirmDiscardOpen] = useState(false);

  useEffect(() => {
    setForm(settings);
  }, [settings]);

  const isDirty = useMemo(
    () => JSON.stringify(form) !== JSON.stringify(settings),
    [form, settings]
  );

  const validationErrors = useMemo(() => validateStoreSettingsDraft(form), [form]);
  const hasValidationErrors = Object.keys(validationErrors).length > 0;

  if (readOnlyV1Mode) {
    return (
      <div className="space-y-5">
        <AdminAppearanceSelectorCard />

        <div
          role="status"
          className="flex flex-col gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-950 sm:flex-row sm:items-start sm:justify-between"
        >
          <div className="flex items-start gap-2.5">
            <Lock className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
            <div>
              <p className="font-semibold text-amber-950">Read-Only in v1.0</p>
              <p className="mt-1 leading-relaxed text-amber-900">
                Store identity, GST slab defaults, shipping thresholds, and alert delivery rules are
                locked in v1.0. No backend browser settings CRUD endpoint exists yet, so values are
                displayed read-only to prevent silent persistence illusions.
              </p>
            </div>
          </div>
          <div className="shrink-0 self-start">
            <StatusBadge label="v1.0 Policy Lock" tone="warning" />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
          <SectionCard
            title="Store Identity & Support Policy"
            eyebrow="Canonical storefront brand & support channels"
            action={
              <span className="inline-flex items-center gap-1 rounded-full border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-1 text-[11px] font-medium text-[#475569]">
                <Building2 className="h-3.5 w-3.5" aria-hidden="true" />
                Locked Policy
              </span>
            }
          >
            <dl className="divide-y divide-[#F1F5F9] text-sm">
              <div className="flex flex-col gap-1 py-2.5 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
                <dt className="shrink-0 text-xs font-medium text-[#64748B]">Store Display Name</dt>
                <dd className="min-w-0 break-words font-semibold text-[#111827] sm:text-right">{settings.storeName}</dd>
              </div>
              <div className="flex flex-col gap-1 py-2.5 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
                <dt className="shrink-0 text-xs font-medium text-[#64748B]">Registered Legal Entity</dt>
                <dd className="min-w-0 break-words font-medium text-[#111827] sm:text-right">{settings.legalEntity}</dd>
              </div>
              <div className="flex flex-col gap-1 py-2.5 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
                <dt className="shrink-0 text-xs font-medium text-[#64748B]">Customer Support Email</dt>
                <dd className="min-w-0 break-all font-mono text-xs text-[#0F172A] sm:text-right">{settings.supportEmail}</dd>
              </div>
              <div className="flex flex-col gap-1 pt-2.5 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
                <dt className="shrink-0 text-xs font-medium text-[#64748B]">Support Phone</dt>
                <dd className="min-w-0 break-words font-mono text-xs text-[#0F172A] sm:text-right">{settings.supportPhone}</dd>
              </div>
            </dl>
          </SectionCard>

          <SectionCard
            title="GST & Logistics Thresholds"
            eyebrow="Authoritative India apparel tax & shipping rule references"
            action={
              <span className="inline-flex items-center gap-1 rounded-full border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-1 text-[11px] font-medium text-[#475569]">
                <ReceiptIndianRupee className="h-3.5 w-3.5" aria-hidden="true" />
                Backend Quote Engine
              </span>
            }
          >
            <dl className="divide-y divide-[#F1F5F9] text-sm">
              <div className="flex flex-col gap-1 py-2.5 sm:flex-row sm:items-center sm:justify-between">
                <dt className="text-xs font-medium text-[#64748B]">
                  Complimentary Shipping Threshold
                </dt>
                <dd className="font-semibold tabular-nums text-[#111827]">
                  Rs. {settings.complimentaryShippingThresholdInr.toLocaleString('en-IN')}
                </dd>
              </div>
              <div className="flex flex-col gap-1 py-2.5 sm:flex-row sm:items-center sm:justify-between">
                <dt className="text-xs font-medium text-[#64748B]">Reference Apparel GST Rate</dt>
                <dd className="font-semibold tabular-nums text-[#111827]">
                  {settings.defaultGstPercent}%
                </dd>
              </div>
              <div className="flex flex-col gap-1 pt-2.5">
                <dt className="text-xs font-medium text-[#64748B]">Statutory Apparel Tax Slabs</dt>
                <dd className="text-xs leading-relaxed text-[#475569]">
                  5% GST up to Rs. 2,500 per unit; 12% GST above Rs. 2,500. Checkout and GST
                  invoices compute authoritative totals strictly on the backend.
                </dd>
              </div>
            </dl>
          </SectionCard>
        </div>

        <SectionCard
          title="Notification Preferences (Pending Backend API)"
          eyebrow="Operational alert rules managed in backend worker configuration"
          action={
            <span className="inline-flex items-center gap-1 rounded-full border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-1 text-[11px] font-medium text-[#475569]">
              <Bell className="h-3.5 w-3.5" aria-hidden="true" />
              Read-Only
            </span>
          }
        >
          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            {[
              {
                label: 'Low Stock Threshold Alerts',
                enabled: settings.notifyLowStockEmail,
                detail: 'SKU stock crossing reorder threshold.',
              },
              {
                label: 'Pre-Order Drop Reservation Alerts',
                enabled: settings.notifyNewPreOrderEmail,
                detail: 'New pre-order reservations when campaigns open.',
              },
              {
                label: 'Return & Exchange Requests',
                enabled: settings.notifyReturnRequestEmail,
                detail: 'New customer return submissions awaiting review.',
              },
            ].map((item) => (
              <div
                key={item.label}
                className="flex items-start justify-between gap-3 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3.5"
              >
                <div>
                  <p className="text-xs font-semibold text-[#111827]">{item.label}</p>
                  <p className="mt-1 text-[11px] leading-relaxed text-[#64748B]">{item.detail}</p>
                </div>
                <div className="shrink-0">
                  <StatusBadge
                    label={item.enabled ? 'Policy On' : 'Policy Off'}
                    tone={item.enabled ? 'accent' : 'neutral'}
                  />
                </div>
              </div>
            ))}
          </div>
        </SectionCard>
      </div>
    );
  }

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    setSavedNotice('');
    setErrorNotice('');
    if (!canWriteSettings) {
      setErrorNotice('Only OWNER role can modify browser settings.');
      return;
    }
    if (hasValidationErrors) {
      setErrorNotice('Fix the highlighted validation errors before saving.');
      return;
    }
    onSave?.({
      ...form,
      storeName: form.storeName.trim(),
      legalEntity: form.legalEntity.trim(),
      supportEmail: form.supportEmail.trim(),
      supportPhone: form.supportPhone.trim(),
    });
    setSavedNotice(
      'Settings updated in local session state. Note: /api/v1/admin/settings persistence is still pending backend implementation.'
    );
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-5" noValidate>
      <AdminAppearanceSelectorCard />

      <div
        role="status"
        className="flex flex-col gap-2 rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-950 sm:flex-row sm:items-center sm:justify-between"
      >
        <div>
          <p className="font-semibold">v1.1 Browser Settings Mode — Pending Backend Endpoint</p>
          <p className="mt-0.5 text-amber-900">
            Changes update active session context and are audited locally until{' '}
            <code className="font-mono">PUT /api/v1/admin/settings</code> is delivered by backend.
          </p>
        </div>
        {isDirty ? (
          <div className="shrink-0">
            <StatusBadge label="Unsaved Changes" tone="warning" />
          </div>
        ) : null}
      </div>

      {savedNotice ? <InlineFeedback message={savedNotice} tone="success" /> : null}
      {errorNotice ? <InlineFeedback message={errorNotice} tone="error" /> : null}

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <SectionCard title="Store Identity & Support" eyebrow="Primary storefront contact configuration">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="settings-store-name" className="mb-1 block text-xs font-medium text-[#475569]">
                Store Display Name
              </label>
              <input
                id="settings-store-name"
                type="text"
                value={form.storeName}
                onChange={(e) => setForm({ ...form, storeName: e.target.value })}
                disabled={!canWriteSettings}
                className="min-h-[42px] w-full rounded-lg border border-[#E2E8F0] bg-white px-3 text-sm text-[#111827] disabled:bg-[#F8FAFC]"
              />
              {validationErrors.storeName ? (
                <p className="mt-1 text-[11px] text-red-600">{validationErrors.storeName}</p>
              ) : null}
            </div>
            <div>
              <label htmlFor="settings-legal-entity" className="mb-1 block text-xs font-medium text-[#475569]">
                Registered Legal Entity
              </label>
              <input
                id="settings-legal-entity"
                type="text"
                value={form.legalEntity}
                onChange={(e) => setForm({ ...form, legalEntity: e.target.value })}
                disabled={!canWriteSettings}
                className="min-h-[42px] w-full rounded-lg border border-[#E2E8F0] bg-white px-3 text-sm text-[#111827] disabled:bg-[#F8FAFC]"
              />
              {validationErrors.legalEntity ? (
                <p className="mt-1 text-[11px] text-red-600">{validationErrors.legalEntity}</p>
              ) : null}
            </div>
            <div>
              <label htmlFor="settings-support-email" className="mb-1 block text-xs font-medium text-[#475569]">
                Support Email
              </label>
              <input
                id="settings-support-email"
                type="email"
                value={form.supportEmail}
                onChange={(e) => setForm({ ...form, supportEmail: e.target.value })}
                disabled={!canWriteSettings}
                className="min-h-[42px] w-full rounded-lg border border-[#E2E8F0] bg-white px-3 text-sm text-[#111827] disabled:bg-[#F8FAFC]"
              />
              {validationErrors.supportEmail ? (
                <p className="mt-1 text-[11px] text-red-600">{validationErrors.supportEmail}</p>
              ) : null}
            </div>
            <div>
              <label htmlFor="settings-support-phone" className="mb-1 block text-xs font-medium text-[#475569]">
                Support Phone
              </label>
              <input
                id="settings-support-phone"
                type="text"
                value={form.supportPhone}
                onChange={(e) => setForm({ ...form, supportPhone: e.target.value })}
                disabled={!canWriteSettings}
                className="min-h-[42px] w-full rounded-lg border border-[#E2E8F0] bg-white px-3 text-sm text-[#111827] disabled:bg-[#F8FAFC]"
              />
              {validationErrors.supportPhone ? (
                <p className="mt-1 text-[11px] text-red-600">{validationErrors.supportPhone}</p>
              ) : null}
            </div>
          </div>
        </SectionCard>

        <SectionCard title="Tax & Logistics Thresholds" eyebrow="Session reference parameters (GST remains backend-authoritative)">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="settings-shipping-threshold"
                className="mb-1 block text-xs font-medium text-[#475569]"
              >
                Complimentary Shipping Threshold (Rs.)
              </label>
              <input
                id="settings-shipping-threshold"
                type="number"
                min={0}
                value={form.complimentaryShippingThresholdInr}
                onChange={(e) =>
                  setForm({ ...form, complimentaryShippingThresholdInr: Number(e.target.value) })
                }
                disabled={!canWriteSettings}
                className="min-h-[42px] w-full rounded-lg border border-[#E2E8F0] bg-white px-3 text-sm text-[#111827] disabled:bg-[#F8FAFC]"
              />
              {validationErrors.complimentaryShippingThresholdInr ? (
                <p className="mt-1 text-[11px] text-red-600">
                  {validationErrors.complimentaryShippingThresholdInr}
                </p>
              ) : null}
            </div>
            <div>
              <label htmlFor="settings-gst-percent" className="mb-1 block text-xs font-medium text-[#475569]">
                Reference GST Rate (%)
              </label>
              <input
                id="settings-gst-percent"
                type="number"
                min={0}
                max={28}
                value={form.defaultGstPercent}
                onChange={(e) => setForm({ ...form, defaultGstPercent: Number(e.target.value) })}
                disabled={!canWriteSettings}
                className="min-h-[42px] w-full rounded-lg border border-[#E2E8F0] bg-white px-3 text-sm text-[#111827] disabled:bg-[#F8FAFC]"
              />
              {validationErrors.defaultGstPercent ? (
                <p className="mt-1 text-[11px] text-red-600">{validationErrors.defaultGstPercent}</p>
              ) : null}
            </div>
          </div>
        </SectionCard>
      </div>

      <SectionCard
        title="Session Alert Preferences (Pending Backend API)"
        eyebrow="Preview flags stored in local session only until backend notification settings exist"
      >
        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          <label className="flex min-h-[44px] cursor-pointer items-center gap-3 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-2.5 text-xs font-medium text-[#111827]">
            <input
              type="checkbox"
              checked={form.notifyLowStockEmail}
              disabled={!canWriteSettings}
              onChange={(e) => setForm({ ...form, notifyLowStockEmail: e.target.checked })}
              className="h-4 w-4 rounded border-[#CBD5E1] text-[#0A84FF]"
            />
            Low Stock Email Alerts
          </label>
          <label className="flex min-h-[44px] cursor-pointer items-center gap-3 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-2.5 text-xs font-medium text-[#111827]">
            <input
              type="checkbox"
              checked={form.notifyNewPreOrderEmail}
              disabled={!canWriteSettings}
              onChange={(e) => setForm({ ...form, notifyNewPreOrderEmail: e.target.checked })}
              className="h-4 w-4 rounded border-[#CBD5E1] text-[#0A84FF]"
            />
            New Pre-Order Reservation Alerts
          </label>
          <label className="flex min-h-[44px] cursor-pointer items-center gap-3 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-2.5 text-xs font-medium text-[#111827]">
            <input
              type="checkbox"
              checked={form.notifyReturnRequestEmail}
              disabled={!canWriteSettings}
              onChange={(e) => setForm({ ...form, notifyReturnRequestEmail: e.target.checked })}
              className="h-4 w-4 rounded border-[#CBD5E1] text-[#0A84FF]"
            />
            Return Request Alerts
          </label>
        </div>
      </SectionCard>

      <div className="flex flex-wrap items-center justify-end gap-3">
        <button
          type="button"
          disabled={!isDirty}
          onClick={() => setConfirmDiscardOpen(true)}
          className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-[#E2E8F0] bg-white px-4 text-xs font-semibold text-[#334155] hover:bg-[#F8FAFC] disabled:cursor-not-allowed disabled:opacity-50"
        >
          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
          Discard Changes
        </button>
        <button
          type="submit"
          disabled={!canWriteSettings || !isDirty || hasValidationErrors}
          className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-[#0A84FF] px-4 text-xs font-semibold text-white hover:bg-[#0070E0] disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Save className="h-3.5 w-3.5" aria-hidden="true" />
          Save Settings (Session Only)
        </button>
      </div>

      <ConfirmationDialog
        open={confirmDiscardOpen}
        title="Discard unsaved settings?"
        description="Your unsubmitted form changes will revert to the current session defaults."
        confirmLabel="Discard"
        tone="primary"
        onCancel={() => setConfirmDiscardOpen(false)}
        onConfirm={() => {
          setForm(settings);
          setSavedNotice('');
          setErrorNotice('');
          setConfirmDiscardOpen(false);
        }}
      />
    </form>
  );
}
