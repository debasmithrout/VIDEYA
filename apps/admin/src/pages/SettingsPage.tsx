import { FormEvent, useState } from 'react';
import { ShieldAlert } from 'lucide-react';
import { PageHeader, PermissionRequired } from '@/components/common/AdminPrimitives';
import { V1_ADMIN_SCOPE } from '@/config/v1Scope';
import { useAdminAuth } from '@/context/AdminAuthContext';
import { useAdminStore } from '@/context/AdminStoreContext';
import type { StoreSettings } from '@/types/admin';

export function SettingsReadOnlyPolicyView() {
  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="ENVIRONMENT & SEED CONTROLLED POLICIES"
        title="Operational Policies (Read-Only in v1.0)"
        description="Browser-based Settings CRUD is disabled for VIDEYA v1.0. Tax slabs, Cashfree PG secrets, Shiprocket configuration, and return policy rules are enforced strictly through backend environment configuration and seeded database tables."
      />
      <div className="bg-white border border-[var(--border-strong)] rounded-arch p-5 space-y-3 text-xs text-[#134371]">
        <div className="flex items-start gap-2.5">
          <ShieldAlert className="w-4 h-4 text-[#DB0D75] shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p className="font-semibold">Security &amp; Single-Source-of-Truth Guard</p>
            <p className="text-[var(--ink-secondary)]">
              GST computation (apparel slabs 5%/12%/18%, CGST/SGST vs IGST), delivery fees, and refund/return windows are calculated server-side via <code>/api/v1/checkout/quote</code>, <code>/api/v1/admin/finance/*</code>, and <code>/api/v1/admin/returns/*</code>.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

export function SettingsPage() {
  if (!V1_ADMIN_SCOPE.enableBrowserSettingsCrud) {
    return (
      <PermissionRequired permission="settings:read">
        <SettingsReadOnlyPolicyView />
      </PermissionRequired>
    );
  }

  return (
    <PermissionRequired permission="settings:read">
      <SettingsContent />
    </PermissionRequired>
  );
}

function SettingsContent() {
  const { hasPermission } = useAdminAuth();
  const { usingDevFixtures, settings, saveSettings } = useAdminStore();
  const canWrite = hasPermission('settings:write');

  const [form, setForm] = useState<StoreSettings>({ ...settings });
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!canWrite) return;
    saveSettings(form);
    setSavedMsg('Store operational settings saved and logged cleanly.');
  };

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="STOREFRONT & OPERATIONS CONFIG"
        title="Settings & Preferences"
        description="Configure VIDEYA store metadata, support contact details, INR shipping thresholds, GST tax rules, and alert preferences without storing API keys or credentials in client code."
      />

      <div className="p-3.5 bg-white border border-[var(--border-subtle)] rounded-arch flex items-start gap-2.5 text-xs">
        <ShieldAlert className="w-4 h-4 text-[#DB0D75] shrink-0 mt-0.5" />
        <span>
          Secret Safety Policy: Cashfree, Shiprocket, Cloudinary, and Supabase credentials belong strictly inside backend environment vaults (`docs/SECURITY.md`), never frontend settings.
        </span>
      </div>

      {!usingDevFixtures && (
        <div
          role="status"
          className="p-3.5 bg-[#D8E2EB]/45 border-l-4 border-[#134371] text-xs text-[#134371]"
        >
          <strong>Backend Endpoint Pending:</strong> Store settings API (<code>/api/v1/admin/settings</code>) is not implemented in backend release <code>e8e67f65</code>; updates stay local until Dev delivers persistent settings endpoints.
        </div>
      )}

      {savedMsg && (
        <div className="bg-white border-l-4 border-[#DB0D75] px-4 py-3 text-xs font-medium flex justify-between">
          <span>{savedMsg}</span>
          <button type="button" onClick={() => setSavedMsg(null)} className="font-mono text-[10px] text-[#DB0D75]">
            DISMISS
          </button>
        </div>
      )}

      <form
        onSubmit={handleSubmit}
        className="bg-white border border-[var(--border-subtle)] rounded-arch p-6 space-y-5 card-elevation text-xs"
      >
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <label className="space-y-1">
            <span className="font-mono text-[10px] uppercase">Store Name</span>
            <input
              disabled={!canWrite}
              value={form.storeName}
              onChange={(e) => setForm({ ...form, storeName: e.target.value })}
              className="w-full px-3 py-2 border border-[var(--border-strong)] rounded-sharp"
            />
          </label>
          <label className="space-y-1">
            <span className="font-mono text-[10px] uppercase">Legal Entity</span>
            <input
              disabled={!canWrite}
              value={form.legalEntity}
              onChange={(e) => setForm({ ...form, legalEntity: e.target.value })}
              className="w-full px-3 py-2 border border-[var(--border-strong)] rounded-sharp"
            />
          </label>
          <label className="space-y-1">
            <span className="font-mono text-[10px] uppercase">Client Concierge Email</span>
            <input
              type="email"
              disabled={!canWrite}
              value={form.supportEmail}
              onChange={(e) => setForm({ ...form, supportEmail: e.target.value })}
              className="w-full px-3 py-2 border border-[var(--border-strong)] rounded-sharp"
            />
          </label>
          <label className="space-y-1">
            <span className="font-mono text-[10px] uppercase">Support Phone</span>
            <input
              disabled={!canWrite}
              value={form.supportPhone}
              onChange={(e) => setForm({ ...form, supportPhone: e.target.value })}
              className="w-full px-3 py-2 border border-[var(--border-strong)] rounded-sharp font-mono"
            />
          </label>
          <label className="space-y-1">
            <span className="font-mono text-[10px] uppercase">
              Free Express Shipping Threshold (INR)
            </span>
            <input
              type="number"
              min={0}
              disabled={!canWrite}
              value={form.complimentaryShippingThresholdInr}
              onChange={(e) =>
                setForm({
                  ...form,
                  complimentaryShippingThresholdInr: Number(e.target.value) || 0,
                })
              }
              className="w-full px-3 py-2 border border-[var(--border-strong)] rounded-sharp font-mono"
            />
          </label>
          <label className="space-y-1">
            <span className="font-mono text-[10px] uppercase">Default GST Tax Rate (%)</span>
            <input
              type="number"
              min={0}
              max={28}
              disabled={!canWrite}
              value={form.defaultGstPercent}
              onChange={(e) =>
                setForm({ ...form, defaultGstPercent: Number(e.target.value) || 0 })
              }
              className="w-full px-3 py-2 border border-[var(--border-strong)] rounded-sharp font-mono"
            />
          </label>
        </div>

        <div className="pt-3 border-t border-[var(--border-subtle)] space-y-2">
          <span className="font-mono text-[10px] uppercase font-bold block text-[#134371]">
            Operational Notification Preferences
          </span>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              disabled={!canWrite}
              checked={form.notifyLowStockEmail}
              onChange={(e) => setForm({ ...form, notifyLowStockEmail: e.target.checked })}
            />
            <span>Notify Inventory Staff when variant stock drops below threshold</span>
          </label>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              disabled={!canWrite}
              checked={form.notifyNewPreOrderEmail}
              onChange={(e) => setForm({ ...form, notifyNewPreOrderEmail: e.target.checked })}
            />
            <span>Notify Merchandising when Pre-Order batch reaches 90% allocation</span>
          </label>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              disabled={!canWrite}
              checked={form.notifyReturnRequestEmail}
              onChange={(e) => setForm({ ...form, notifyReturnRequestEmail: e.target.checked })}
            />
            <span>Notify Order Operations on new Return/Exchange requests</span>
          </label>
        </div>

        {canWrite && (
          <div className="pt-3 border-t border-[var(--border-subtle)] flex justify-end">
            <button
              type="submit"
              className="px-5 py-2.5 bg-[#DB0D75] hover:bg-[#134371] text-white font-mono text-xs font-semibold uppercase tracking-[0.14em] rounded-sharp transition-colors cursor-pointer"
            >
              Save Settings
            </button>
          </div>
        )}
      </form>
    </div>
  );
}
