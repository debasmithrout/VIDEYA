import { ReactNode } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import {
  Award,
  Heart,
  LogOut,
  MapPin,
  Package,
  RefreshCcw,
  Settings,
  ShieldAlert,
  Star,
  User,
} from 'lucide-react';
import { useCustomerAuth } from '@/context/CustomerAuthContext';

export interface AccountNavItem {
  label: string;
  to: string;
  icon: typeof User;
  end?: boolean;
}

export const ACCOUNT_NAV_ITEMS: AccountNavItem[] = [
  { label: 'Overview', to: '/account', icon: User, end: true },
  { label: 'My Orders', to: '/account/orders', icon: Package },
  { label: 'My Wishlist', to: '/account/wishlist', icon: Heart },
  { label: 'Saved Addresses', to: '/account/addresses', icon: MapPin },
  { label: 'My Reviews', to: '/account/reviews', icon: Star },
  { label: 'Returns & Refunds', to: '/account/returns', icon: RefreshCcw },
  { label: 'VIDEYA VIP PASS', to: '/account/vip', icon: Award },
  { label: 'Account Settings', to: '/account/settings', icon: Settings },
];

interface AccountShellLayoutProps {
  eyebrow: string;
  title: string;
  description?: string;
  children: ReactNode;
}

export function AccountShellLayout({
  eyebrow,
  title,
  description,
  children,
}: AccountShellLayoutProps) {
  const navigate = useNavigate();
  const { user, isDevPreview, simulateEmpty, toggleSimulateEmpty, signOut } = useCustomerAuth();

  const handleLogout = async () => {
    await signOut();
    navigate('/login', { replace: true });
  };

  return (
    <main className="min-h-screen bg-[var(--color-ice-blue)] py-8 sm:py-12">
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 space-y-6">
        {/* Development / Vercel-Preview Notice (Compiled cleanly only in DEV / Preview Demo) */}
        {isDevPreview && (import.meta.env.DEV || __VIDEYA_PREVIEW_DEMO__) && (
          <div
            role="status"
            className="p-3.5 bg-[var(--color-deep-blue)] text-white border border-white/15 rounded-arch flex flex-wrap items-center justify-between gap-3 text-xs"
          >
            <div className="flex items-start sm:items-center gap-2.5">
              <ShieldAlert className="w-4 h-4 text-[var(--color-fuchsia)] shrink-0 mt-0.5 sm:mt-0" />
              <span>
                <strong className="font-mono uppercase tracking-[0.12em]">
                  {import.meta.env.DEV ? 'DEV PREVIEW' : 'DEMO / MOCK PREVIEW'} ACTIVE (MOCK DATA):
                </strong>{' '}
                Showing sample client fixtures while backend `/api/v1/customer/*` endpoints are offline. Never treated as real customer records.
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={toggleSimulateEmpty}
                className="px-3 py-1.5 bg-white/10 hover:bg-white/20 border border-white/25 font-mono text-[10px] font-semibold uppercase tracking-[0.12em] rounded-sharp cursor-pointer transition-colors"
              >
                {simulateEmpty ? 'Load Dev Fixtures' : 'Preview Empty States'}
              </button>
              <Link
                to="/login"
                onClick={() => void handleLogout()}
                className="px-3 py-1.5 bg-[var(--color-fuchsia)] hover:bg-white hover:text-[var(--color-deep-blue)] text-white font-mono text-[10px] font-semibold uppercase tracking-[0.12em] rounded-sharp transition-colors"
              >
                Exit Preview
              </Link>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Desktop Account Sidebar */}
          <aside
            aria-label="Customer account navigation"
            className="hidden lg:flex lg:col-span-3 flex-col bg-[var(--color-deep-blue)] text-white border border-white/15 rounded-arch overflow-hidden"
          >
            <div className="p-5 border-b border-white/15">
              <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-[var(--color-ice-blue)]">
                CLIENT PORTAL
              </span>
              <p className="font-editorial text-lg font-bold mt-1 truncate">
                {user?.fullName ?? 'VIDEYA Client'}
              </p>
              <p className="text-xs text-[var(--color-ice-blue)] truncate">
                {user?.email ?? ''}
              </p>
            </div>

            <nav className="p-2.5 space-y-1">
              {ACCOUNT_NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.end}
                    className={({ isActive }) =>
                      `flex items-center gap-3 px-3.5 py-2.5 rounded-sharp font-mono text-[11px] uppercase tracking-[0.12em] transition-colors ${
                        isActive
                          ? 'bg-[var(--color-fuchsia)] text-white font-semibold'
                          : 'text-[var(--color-ice-blue)] hover:bg-white/10 hover:text-white'
                      }`
                    }
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </NavLink>
                );
              })}

              <button
                type="button"
                onClick={() => void handleLogout()}
                className="w-full flex items-center gap-3 px-3.5 py-2.5 rounded-sharp font-mono text-[11px] uppercase tracking-[0.12em] text-[var(--color-ice-blue)] hover:bg-white/10 hover:text-white transition-colors cursor-pointer mt-2 border-t border-white/15 pt-3"
              >
                <LogOut className="w-4 h-4 shrink-0" />
                <span>Logout</span>
              </button>
            </nav>
          </aside>

          {/* Main Account Content */}
          <div className="lg:col-span-9 space-y-5 min-w-0">
            {/* Mobile / Tablet Responsive Navigation Strip */}
            <nav
              aria-label="Mobile account navigation"
              className="lg:hidden bg-white border border-[var(--border-subtle)] rounded-arch p-2.5 flex flex-wrap gap-1.5"
            >
              {ACCOUNT_NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.end}
                    className={({ isActive }) =>
                      `inline-flex items-center gap-1.5 px-3 py-2 min-h-[40px] rounded-sharp font-mono text-[10px] uppercase tracking-[0.1em] transition-colors ${
                        isActive
                          ? 'bg-[var(--color-fuchsia)] text-white font-semibold'
                          : 'bg-[var(--color-ice-blue)]/55 text-[var(--color-deep-blue)] hover:bg-[var(--color-deep-blue)] hover:text-white'
                      }`
                    }
                  >
                    <Icon className="w-3.5 h-3.5 shrink-0" />
                    <span>{item.label}</span>
                  </NavLink>
                );
              })}
              <button
                type="button"
                onClick={() => void handleLogout()}
                className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[40px] rounded-sharp font-mono text-[10px] uppercase tracking-[0.1em] border border-[var(--border-strong)] text-[var(--color-deep-blue)] hover:border-[var(--color-fuchsia)] hover:text-[var(--color-fuchsia)] cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5 shrink-0" />
                <span>Logout</span>
              </button>
            </nav>

            {/* Header Block */}
            <header className="bg-white border border-[var(--border-subtle)] rounded-arch p-5 sm:p-6">
              <span className="eyebrow-label text-[var(--color-fuchsia)] font-semibold">
                {eyebrow}
              </span>
              <h1 className="editorial-heading text-2xl sm:text-3xl font-bold text-[var(--color-deep-blue)] uppercase mt-1">
                {title}
              </h1>
              {description && (
                <p className="text-xs sm:text-sm text-[var(--ink-secondary)] mt-1.5 max-w-2xl">
                  {description}
                </p>
              )}
            </header>

            {children}
          </div>
        </div>
      </div>
    </main>
  );
}
