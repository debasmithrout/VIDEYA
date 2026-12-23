import { createPortal } from 'react-dom';
import { useDialogFocus } from '@/lib/useDialogFocus';
import { useEffect } from 'react';
import { Link, NavLink } from 'react-router-dom';
import {
  ChevronRight,
  Compass,
  Package,
  RefreshCcw,
  Settings,
  ShieldCheck,
  User,
  X,
} from 'lucide-react';
import { VideyaLogo } from '@/components/common/VideyaLogo';
import { useCustomerAuth } from '@/context/CustomerAuthContext';
import { trackStorefrontEvent } from '@/lib/telemetry';

interface SecondaryNavigationMenuProps {
  open: boolean;
  onClose: () => void;
}

const EDITORIAL_COLLECTIONS = [
  { label: 'All Products', to: '/collections/all' },
  { label: 'Men — All Products', to: '/men-all-products' },
  { label: 'New Drops', to: '/collections/new-drops' },
  { label: 'Contemporary Tailoring', to: '/collections/tailoring' },
  { label: 'Minimalist Streetwear', to: '/collections/streetwear' },
  { label: 'Winterwear Archive', to: '/collections/winterwear' },
  { label: 'Deals & Archive Offers', to: '/collections/deals' },
  { label: '3D Lookbook', to: '/lookbook' },
];

const ACCOUNT_DESTINATIONS = [
  { label: 'Account Overview', to: '/account', icon: User },
  { label: 'My Orders & Tracking', to: '/account/orders', icon: Package },
  { label: 'Saved Addresses', to: '/account/addresses', icon: Compass },
  { label: 'Returns & Refunds', to: '/account/returns', icon: RefreshCcw },
  { label: 'Account Settings', to: '/account/settings', icon: Settings },
];

const POLICY_DESTINATIONS = [
  { label: 'Shipping & 24H Express Dispatch', to: '/policies#shipping' },
  { label: '30-Day Tailored Exchanges & Returns', to: '/policies#returns' },
  { label: 'Privacy & Security', to: '/policies#privacy' },
  { label: 'Terms of Service', to: '/policies#terms' },
];

export function SecondaryNavigationMenu({
  open,
  onClose,
}: SecondaryNavigationMenuProps) {
  const dialog = useDialogFocus(open);
  const { user, isAuthenticated } = useCustomerAuth();

  useEffect(() => {
    if (!open) return;
    trackStorefrontEvent({
      name: 'secondary_nav_opened',
      payload: { source: 'header_menu' },
    });
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    const desktop = window.matchMedia('(min-width: 64rem)');
    const closeWide = () => {
      if (desktop.matches) onClose();
    };
    desktop.addEventListener('change', closeWide);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      desktop.removeEventListener('change', closeWide);
    };
  }, [open, onClose]);

  if (!open) return null;

  const trackAndClose = (label: string, to: string) => {
    trackStorefrontEvent({
      name: 'secondary_nav_destination_clicked',
      payload: { label, to },
    });
    onClose();
  };

  const panel = (
    <div
      className="lg:hidden fixed inset-0 z-50 flex justify-start"
      role="dialog"
      ref={dialog}
      aria-modal="true"
      aria-label="Secondary navigation menu"
    >
      <div
        className="fixed inset-0 bg-[var(--color-deep-blue)]/65 backdrop-blur-xs transition-opacity"
        onClick={onClose}
      />

      <aside className="vd-glass-drawer relative z-10 w-[88vw] max-w-sm bg-white text-[var(--color-deep-blue)] h-full flex flex-col border-r border-[var(--border-strong)] deck-elevation animate-drawer-left">
        {/* Header */}
        <div className="px-5 py-4 bg-[var(--color-deep-blue)] text-white flex items-center justify-between border-b border-white/15">
          <div className="flex items-center gap-2.5">
            <VideyaLogo variant="mark" surface="dark" className="w-7 h-7" />
            <div>
              <p className="eyebrow-label text-[var(--color-ice-blue)]">VIDEYA // DIRECTORY</p>
              <p className="font-mono text-[10px] uppercase text-white/80">
                Collections, Orders &amp; Policies
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close secondary navigation"
            className="min-w-[44px] min-h-[44px] -mr-2 flex items-center justify-center rounded-full text-[var(--color-ice-blue)] hover:bg-white/10 hover:text-white active:scale-95 transition-all cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto px-4 sm:px-5 py-5 pb-[calc(2.5rem+env(safe-area-inset-bottom))] space-y-6">
          {/* Account Summary Strip */}
          <div className="p-3.5 bg-[var(--color-ice-blue)]/45 border border-[var(--border-subtle)] rounded-xl flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--color-deep-blue)] font-semibold">
                {isAuthenticated && user ? 'SIGNED IN CLIENT' : 'GUEST SESSION'}
              </p>
              <p className="text-xs font-semibold [overflow-wrap:anywhere] text-[var(--color-deep-blue)]">
                {isAuthenticated && user ? user.fullName : 'Sign in for order tracking & saves'}
              </p>
            </div>
            <Link
              to={isAuthenticated ? '/account' : '/login'}
              onClick={() =>
                trackAndClose(
                  isAuthenticated ? 'Account' : 'Sign In',
                  isAuthenticated ? '/account' : '/login'
                )
              }
              className="min-h-[44px] inline-flex items-center px-4 py-2 bg-[var(--color-deep-blue)] hover:bg-[var(--color-fuchsia)] text-white font-mono text-[10px] font-semibold uppercase tracking-[0.12em] rounded-full shrink-0 active:scale-95 transition-all"
            >
              {isAuthenticated ? 'Account' : 'Sign In'}
            </Link>
          </div>

          {/* Section 1: Collections & Editorial */}
          <section className="space-y-2">
            <p className="eyebrow-label text-[var(--color-deep-blue)] font-semibold px-1">
              CATEGORIES &amp; ARCHIVE
            </p>
            <nav aria-label="Secondary collections navigation" className="divide-y divide-[var(--border-subtle)] border border-[var(--border-subtle)] rounded-xl overflow-hidden">
              {EDITORIAL_COLLECTIONS.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  onClick={() => trackAndClose(item.label, item.to)}
                  className={({ isActive }) =>
                    `group flex items-center justify-between min-h-[44px] px-4 py-2.5 text-xs font-mono uppercase tracking-[0.12em] transition-colors ${
                      isActive
                        ? 'bg-[var(--color-fuchsia)]/10 text-[var(--color-deep-blue)] font-semibold'
                        : 'bg-white text-[var(--color-deep-blue)] hover:bg-[var(--color-ice-blue)]/40'
                    }`
                  }
                >
                  <span>{item.label}</span>
                  <ChevronRight className="w-4 h-4 shrink-0 transition-transform group-hover:translate-x-0.5" />
                </NavLink>
              ))}
            </nav>
          </section>

          {/* Section 2: Orders & Account */}
          <section className="space-y-2">
            <p className="eyebrow-label text-[var(--color-deep-blue)] font-semibold px-1">
              ORDERS &amp; CLIENT SERVICES
            </p>
            <nav aria-label="Account secondary navigation" className="divide-y divide-[var(--border-subtle)] border border-[var(--border-subtle)] rounded-xl overflow-hidden">
              {ACCOUNT_DESTINATIONS.map((item) => {
                const Icon = item.icon;
                return (
                  <Link
                    key={item.to}
                    to={item.to}
                    onClick={() => trackAndClose(item.label, item.to)}
                    className="group flex items-center justify-between min-h-[44px] px-4 py-2.5 text-xs font-mono uppercase tracking-[0.12em] bg-white text-[var(--color-deep-blue)] hover:bg-[var(--color-ice-blue)]/40 transition-colors"
                  >
                    <span className="inline-flex items-center gap-2.5">
                      <Icon className="w-4 h-4 text-[var(--color-fuchsia)] shrink-0" />
                      {item.label}
                    </span>
                    <ChevronRight className="w-4 h-4 shrink-0 transition-transform group-hover:translate-x-0.5" />
                  </Link>
                );
              })}
            </nav>
          </section>

          {/* Section 3: Client Policies & Help */}
          <section className="space-y-2">
            <p className="eyebrow-label text-[var(--color-deep-blue)] font-semibold px-1">
              SHIPPING, EXCHANGES &amp; POLICIES
            </p>
            <nav aria-label="Policies navigation" className="divide-y divide-[var(--border-subtle)] border border-[var(--border-subtle)] rounded-xl overflow-hidden">
              {POLICY_DESTINATIONS.map((item) => (
                <Link
                  key={item.to}
                  to={item.to}
                  onClick={() => trackAndClose(item.label, item.to)}
                  className="group flex items-center justify-between min-h-[44px] px-4 py-2.5 text-xs font-mono uppercase tracking-[0.12em] bg-white text-[var(--color-deep-blue)] hover:bg-[var(--color-ice-blue)]/40 transition-colors"
                >
                  <span className="inline-flex items-center gap-2.5">
                    <ShieldCheck className="w-4 h-4 text-[var(--color-deep-blue)] shrink-0" />
                    {item.label}
                  </span>
                  <ChevronRight className="w-4 h-4 shrink-0 transition-transform group-hover:translate-x-0.5" />
                </Link>
              ))}
            </nav>
          </section>
        </div>
      </aside>
    </div>
  );
  return typeof document === 'undefined' ? panel : createPortal(panel, document.body);
}
