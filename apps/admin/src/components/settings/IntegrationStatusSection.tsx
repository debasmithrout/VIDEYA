import { Cloud, CreditCard, Database, Mail, MapPin, Truck } from 'lucide-react';
import { SectionCard, StatusBadge } from '@/components/common/AdminPrimitives';

const BACKEND_INTEGRATIONS = [
  {
    id: 'supabase',
    name: 'Supabase PostgreSQL & Auth',
    owner: 'Sadar & Backend Env',
    statusLabel: 'Managed in Backend Env',
    detail:
      'Relational catalog, orders, immutable audit ledger, RLS policies, and Admin RBAC tables. Admin UI never embeds database credentials or anon keys.',
    icon: Database,
  },
  {
    id: 'cashfree',
    name: 'Cashfree Payment Gateway',
    owner: 'Backend Env + Webhook',
    statusLabel: 'Provider Check Pending',
    detail:
      'Prepaid checkout authorization, refund orchestration, and webhook verification stay strictly server-side.',
    icon: CreditCard,
  },
  {
    id: 'shiprocket',
    name: 'Shiprocket Courier & Reverse Pickup',
    owner: 'Backend Env + Webhook',
    statusLabel: 'Managed in Backend Env',
    detail:
      'Manifesting, AWB generation, transit tracking, and return pickup dispatch run through backend shipping services.',
    icon: Truck,
  },
  {
    id: 'cloudinary',
    name: 'Cloudinary Media Pipeline',
    owner: 'Backend Env',
    statusLabel: 'Managed in Backend Env',
    detail:
      'Signed upload signatures and product/lookbook CDN URLs are generated server-side without exposing API secrets.',
    icon: Cloud,
  },
  {
    id: 'resend',
    name: 'Resend / SMTP Transactional Mail',
    owner: 'Backend Notifications Service',
    statusLabel: 'Provider Check Pending',
    detail:
      'Powers staff invites and password recovery. Local QA returns 503 NOTIFICATIONS_NOT_CONFIGURED unless mail provider keys are loaded on backend.',
    icon: Mail,
  },
  {
    id: 'maps',
    name: 'Google Maps / Delivery Geolocation',
    owner: 'Customer / Backend Env',
    statusLabel: 'Managed Externally',
    detail:
      'Address autocomplete & pin verification configuration remain outside browser Admin settings.',
    icon: MapPin,
  },
] as const;

export function IntegrationStatusSection() {
  return (
    <div className="space-y-5">
      <div
        role="status"
        className="rounded-xl border border-[#CBD5E1] bg-[#F8FAFC] p-4 text-xs text-[#334155]"
      >
        <p className="font-semibold text-[#111827]">
          No Live Integration Telemetry Endpoint in Backend Contract
        </p>
        <p className="mt-1 leading-relaxed text-[#475569]">
          This view accurately documents infrastructure ownership without inspecting private backend
          secrets or reporting simulated &ldquo;Connected&rdquo; states. Real-time provider health
          requires a backend health telemetry contract.
        </p>
      </div>

      <SectionCard
        title="Backend-Owned Integrations Directory"
        eyebrow="Providers powering VIDEYA commerce, authentication, and fulfillment"
        action={<StatusBadge label="Zero Browser Secrets" tone="accent" />}
      >
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {BACKEND_INTEGRATIONS.map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.id}
                className="flex flex-col justify-between gap-3 rounded-xl border border-[#E2E8F0] bg-white p-4"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] text-[#334155]">
                        <Icon className="h-4 w-4" aria-hidden="true" />
                      </span>
                      <div>
                        <h3 className="text-sm font-semibold text-[#111827]">{item.name}</h3>
                        <p className="text-[11px] text-[#64748B]">Owner: {item.owner}</p>
                      </div>
                    </div>
                    <div className="shrink-0">
                      <StatusBadge label={item.statusLabel} tone="neutral" />
                    </div>
                  </div>
                  <p className="mt-2.5 text-xs leading-relaxed text-[#475569]">{item.detail}</p>
                </div>
              </div>
            );
          })}
        </div>
      </SectionCard>
    </div>
  );
}
