import { KeyRound, ShieldAlert, ShieldCheck, Smartphone } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { SectionCard, StatusBadge } from '@/components/common/AdminPrimitives';
import { ROLE_LABELS, useAdminAuth } from '@/context/AdminAuthContext';

export function SecuritySettingsSection() {
  const { session, authStatus } = useAdminAuth();
  const navigate = useNavigate();

  return (
    <div className="space-y-5">
      <SectionCard
        title="Session & Authentication Posture"
        eyebrow="Real security mechanisms enforced between Admin SPA and Backend API"
        action={
          <StatusBadge
            label={
              authStatus === 'authenticated'
                ? 'Backend Authenticated'
                : session.isDevSimulatedSession
                ? 'Preview Simulation'
                : 'Unauthenticated'
            }
            tone={
              authStatus === 'authenticated'
                ? 'success'
                : session.isDevSimulatedSession
                ? 'warning'
                : 'error'
            }
          />
        }
      >
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-4">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#111827]">
              <ShieldCheck className="h-4 w-4 text-emerald-600" aria-hidden="true" />
              Admin Cookie Isolation
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-[#475569]">
              Admin sessions run on dedicated HttpOnly cookies (<code className="font-mono">credentials: include</code>)
              strictly separated from Customer storefront tokens. Current effective role:{' '}
              <span className="font-semibold text-[#111827]">{ROLE_LABELS[session.role]}</span>.
            </p>
          </div>
          <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#111827]">
                <KeyRound className="h-4 w-4 text-[#0A84FF]" aria-hidden="true" />
                Password Recovery Flow
              </div>
              <button
                type="button"
                onClick={() => navigate('/login')}
                className="min-h-[34px] rounded-lg border border-[#CBD5E1] bg-white px-2.5 text-[11px] font-semibold text-[#0F172A] hover:bg-[#F1F5F9]"
              >
                Open Recovery
              </button>
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-[#475569]">
              Uses supported backend endpoints{' '}
              <code className="font-mono">POST /admin/auth/recover</code> &{' '}
              <code className="font-mono">POST /admin/auth/reset-password</code> when transactional
              email notifications are configured.
            </p>
          </div>
        </div>
      </SectionCard>

      <SectionCard
        title="Security Controls Requiring Backend Contracts"
        eyebrow="Explicit disclosure of controls intentionally NOT faked in the frontend"
        action={<StatusBadge label="Backend Contract Needed" tone="warning" />}
      >
        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          <div className="rounded-xl border border-[#E2E8F0] bg-white p-4">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold text-[#111827]">Change Password</p>
              <StatusBadge label="Missing API" tone="warning" />
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-[#64748B]">
              In-session password change and <code className="font-mono">must_change_password</code>{' '}
              enforcement require <code className="font-mono">POST /api/v1/admin/auth/change-password</code>.
            </p>
          </div>

          <div className="rounded-xl border border-[#E2E8F0] bg-white p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-xs font-semibold text-[#111827]">
                <Smartphone className="h-3.5 w-3.5 text-[#64748B]" aria-hidden="true" />
                MFA / TOTP Enrollment
              </span>
              <StatusBadge label="Telemetry Only" tone="neutral" />
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-[#64748B]">
              <code className="font-mono">mfaEnabled</code> is surfaced read-only in Staff &amp;
              Roles. Enrollment QR and challenge endpoints are pending backend delivery.
            </p>
          </div>

          <div className="rounded-xl border border-[#E2E8F0] bg-white p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-xs font-semibold text-[#111827]">
                <ShieldAlert className="h-3.5 w-3.5 text-amber-600" aria-hidden="true" />
                Session List &amp; Revocation
              </span>
              <StatusBadge label="Missing API" tone="warning" />
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-[#64748B]">
              Active device inventory and single-session kill require dedicated backend routes.
              Suspending a staff account immediately blocks future API calls.
            </p>
          </div>
        </div>
      </SectionCard>
    </div>
  );
}
