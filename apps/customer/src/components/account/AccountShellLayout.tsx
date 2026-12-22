import { ReactNode, useEffect, useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  Award,
  Heart,
  Loader2,
  LogOut,
  MapPin,
  Menu,
  Package,
  PanelLeftClose,
  PanelLeftOpen,
  RefreshCcw,
  Settings,
  ShieldAlert,
  Star,
  User,
  X,
} from 'lucide-react';
import { VideyaLogo } from '@/components/common/VideyaLogo';
import { useCustomerAuth } from '@/context/CustomerAuthContext';
import { getCustomerInitials, isCustomerQaFixtureModeEnabled } from '@/lib/qaFixtureMode';
import { useDialogFocus } from '@/lib/useDialogFocus';

export interface AccountNavItem {
  label: string;
  to: string;
  icon: typeof User;
  end?: boolean;
}

export const ACCOUNT_NAV_ITEMS: AccountNavItem[] = [
  { label: 'Overview', to: '/account', icon: User, end: true },
  { label: 'Help & Support', to: '/account/support', icon: Package },
  { label: 'My Orders', to: '/account/orders', icon: Package },
  { label: 'My Wishlist', to: '/account/wishlist', icon: Heart },
  { label: 'Saved Addresses', to: '/account/addresses', icon: MapPin },
  { label: 'My Reviews', to: '/account/reviews', icon: Star },
  { label: 'Returns & Refunds', to: '/account/returns', icon: RefreshCcw },
  { label: 'VIDEYA VIP Pass', to: '/account/vip', icon: Award },
  { label: 'Account Settings', to: '/account/settings', icon: Settings },
];

const SIDEBAR_COLLAPSE_KEY = 'videya_account_sidebar_collapsed';

function readInitialCollapsed(): boolean {
  try {
    return typeof window !== 'undefined' && window.localStorage.getItem(SIDEBAR_COLLAPSE_KEY) === 'true';
  } catch {
    return false;
  }
}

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
  const location = useLocation();
  const {
    user,
    isDevPreview,
    isSigningOut,
    signOutError,
    clearSignOutError,
    simulateEmpty,
    toggleSimulateEmpty,
    signOut,
  } = useCustomerAuth();

  const [collapsed, setCollapsed] = useState<boolean>(readInitialCollapsed);
  const [mobileMenuOpen, setMobileMenuOpen] = useState<boolean>(false);
  const mobileDrawerRef = useDialogFocus(mobileMenuOpen);

  useEffect(() => {
    setMobileMenuOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMobileMenuOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    const desktop = window.matchMedia('(min-width: 64rem)');
    const closeWide = () => {
      if (desktop.matches) setMobileMenuOpen(false);
    };
    desktop.addEventListener('change', closeWide);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
      desktop.removeEventListener('change', closeWide);
    };
  }, [mobileMenuOpen]);

  const toggleCollapsed = () => {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(SIDEBAR_COLLAPSE_KEY, String(next));
      } catch {
        // Ignore storage restrictions
      }
      return next;
    });
  };

  const handleLogout = async () => {
    const ok = await signOut();
    if (ok) {
      setMobileMenuOpen(false);
      navigate('/login', { replace: true });
    }
  };

  const initials = getCustomerInitials(user?.fullName);
  const showQaBanner = isDevPreview && isCustomerQaFixtureModeEnabled();

  return (
    <main className="min-h-screen bg-[var(--color-ice-blue)] py-6 sm:py-10">
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 space-y-5">
        {/* Isolated QA Fixture Notice (strictly absent in normal mode & production builds) */}
        {showQaBanner && (
          <div
            role="status"
            className="p-3.5 bg-[var(--color-deep-blue)] text-white border border-white/15 rounded-arch flex flex-wrap items-center justify-between gap-3 text-xs"
          >
            <div className="flex items-start sm:items-center gap-2.5">
              <ShieldAlert className="w-4 h-4 text-[var(--color-fuchsia)] shrink-0 mt-0.5 sm:mt-0" />
              <span>
                <strong className="font-mono uppercase tracking-[0.12em]">
                  ISOLATED QA FIXTURES (NOT LIVE DATA):
                </strong>{' '}
                Active only via explicit local QA flag (`VITE_CUSTOMER_QA_FIXTURES=true`). Disabled in production.
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={toggleSimulateEmpty}
                className="min-h-[36px] px-3 py-1.5 bg-white/10 hover:bg-white/20 border border-white/25 font-mono text-[10px] font-semibold uppercase tracking-[0.12em] rounded-sharp cursor-pointer transition-colors"
              >
                {simulateEmpty ? 'Load QA Fixtures' : 'Preview Empty States'}
              </button>
              <button
                type="button"
                disabled={isSigningOut}
                onClick={() => void handleLogout()}
                className="min-h-[36px] px-3 py-1.5 bg-red-600 hover:bg-red-700 text-white font-mono text-[10px] font-semibold uppercase tracking-[0.12em] rounded-sharp transition-colors cursor-pointer"
              >
                Exit QA Mode
              </button>
            </div>
          </div>
        )}

        {signOutError && (
          <div
            role="alert"
            className="p-3.5 bg-red-50 border border-red-200 border-l-4 border-l-red-600 rounded-arch text-xs text-red-800 flex items-start justify-between gap-3"
          >
            <span className="inline-flex items-start gap-2">
              <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
              <span>{signOutError}</span>
            </span>
            <button
              type="button"
              onClick={clearSignOutError}
              aria-label="Dismiss logout error"
              className="text-red-700 hover:text-red-900 shrink-0 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Mobile / Tablet Compact Account Bar */}
        <div className="lg:hidden flex items-center justify-between gap-3 bg-[var(--color-deep-blue)] text-white border border-white/15 rounded-arch px-3.5 py-2.5">
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            aria-label="Open account navigation menu"
            aria-expanded={mobileMenuOpen}
            className="min-h-[44px] px-3 inline-flex items-center gap-2 bg-white/10 hover:bg-white/20 rounded-sharp font-mono text-[11px] font-semibold uppercase tracking-[0.12em] text-white cursor-pointer transition-colors"
          >
            <Menu className="w-4 h-4 shrink-0" />
            <span>Account Menu</span>
          </button>

          <div className="min-w-0 flex items-center gap-2.5">
            <span className="text-xs font-medium text-[var(--color-ice-blue)] truncate max-w-[140px] sm:max-w-[240px]">
              {title}
            </span>
            <button
              type="button"
              disabled={isSigningOut}
              onClick={() => void handleLogout()}
              aria-label="Logout"
              title="Logout"
              className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-sharp bg-red-600/20 hover:bg-red-600 border border-red-400/50 text-red-200 hover:text-white disabled:opacity-60 cursor-pointer transition-colors shrink-0"
            >
              {isSigningOut ? <Loader2 className="w-4 h-4 animate-spin" /> : <LogOut className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {/* Left-Side Mobile / Tablet Account Navigation Drawer */}
        {mobileMenuOpen && (
          <div
            ref={mobileDrawerRef}
            className="lg:hidden fixed inset-0 z-50 flex justify-start"
            role="dialog"
            aria-modal="true"
            aria-label="Customer account menu"
            data-drawer="account-left"
          >
            <div
              className="fixed inset-0 bg-[var(--color-deep-blue)]/65 backdrop-blur-xs"
              onClick={() => setMobileMenuOpen(false)}
            />
            <aside className="relative z-10 w-[84vw] max-w-xs h-full bg-[var(--color-deep-blue)] text-white border-r border-white/15 flex flex-col deck-elevation animate-drawer-left">
              <div className="px-4 py-4 border-b border-white/15 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <VideyaLogo variant="mark" surface="dark" className="w-7 h-7 shrink-0" />
                  <div className="min-w-0">
                    <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-[var(--color-ice-blue)]">
                      MY ACCOUNT
                    </p>
                    <p className="font-editorial text-sm font-semibold text-white truncate">
                      {user?.fullName ?? 'VIDEYA Member'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  aria-label="Close account navigation menu"
                  className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full text-[var(--color-ice-blue)] hover:bg-white/10 hover:text-white cursor-pointer shrink-0"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-3 space-y-1">
                {ACCOUNT_NAV_ITEMS.map((item) => {
                  const Icon = item.icon;
                  return (
                    <NavLink
                      key={item.to}
                      to={item.to}
                      end={item.end}
                      onClick={() => setMobileMenuOpen(false)}
                      className={({ isActive }) =>
                        `min-h-[44px] flex items-center gap-3 px-3.5 py-2.5 rounded-sharp font-mono text-[11px] uppercase tracking-[0.12em] transition-colors ${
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
              </div>

              <div className="p-3 border-t border-white/15 pb-[calc(1rem+env(safe-area-inset-bottom))]">
                <button
                  type="button"
                  disabled={isSigningOut}
                  onClick={() => void handleLogout()}
                  className="w-full min-h-[44px] flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-sharp bg-red-600/20 hover:bg-red-600 border border-red-400/50 hover:border-red-600 text-red-200 hover:text-white disabled:opacity-60 font-mono text-[11px] font-semibold uppercase tracking-[0.12em] transition-colors cursor-pointer"
                >
                  {isSigningOut ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Logging Out...</span>
                    </>
                  ) : (
                    <>
                      <LogOut className="w-4 h-4 shrink-0" />
                      <span>Logout</span>
                    </>
                  )}
                </button>
              </div>
            </aside>
          </div>
        )}

        {/* Desktop Collapsible Sidebar + Content Area */}
        <div className="flex flex-col lg:flex-row gap-6 items-start">
          <aside
            aria-label="Customer account navigation"
            data-collapsed={collapsed}
            className={`hidden lg:flex flex-col bg-[var(--color-deep-blue)] text-white border border-white/15 rounded-arch overflow-hidden shrink-0 transition-[width] duration-200 ease-out sticky top-24 ${
              collapsed ? 'w-[72px]' : 'w-64'
            }`}
          >
            {/* Sidebar Brand & Collapse Toggle */}
            <div
              className={`border-b border-white/15 flex items-center ${
                collapsed ? 'flex-col gap-2 py-3 px-2' : 'justify-between gap-2 p-4'
              }`}
            >
              {!collapsed ? (
                <div className="flex items-center gap-2.5 min-w-0">
                  {user?.avatarUrl ? (
                    <img
                      src={user.avatarUrl}
                      alt={user.fullName}
                      className="w-9 h-9 rounded-sharp object-cover border border-white/20 shrink-0"
                    />
                  ) : (
                    <div
                      aria-hidden="true"
                      className="w-9 h-9 rounded-sharp bg-[var(--color-fuchsia)] text-white font-editorial text-sm font-bold flex items-center justify-center shrink-0"
                    >
                      {initials || <User className="w-4 h-4" />}
                    </div>
                  )}
                  <div className="min-w-0">
                    <p className="font-editorial text-sm font-semibold text-white truncate">
                      {user?.fullName ?? 'VIDEYA Member'}
                    </p>
                    <p className="text-[11px] text-[var(--color-ice-blue)] truncate">
                      {user?.email ?? ''}
                    </p>
                  </div>
                </div>
              ) : (
                <div
                  title={user?.fullName ?? 'VIDEYA Member'}
                  className="w-9 h-9 rounded-sharp bg-[var(--color-fuchsia)] text-white font-editorial text-xs font-bold flex items-center justify-center shrink-0"
                >
                  {user?.avatarUrl ? (
                    <img
                      src={user.avatarUrl}
                      alt={user.fullName}
                      className="w-9 h-9 rounded-sharp object-cover"
                    />
                  ) : (
                    initials || <User className="w-4 h-4" />
                  )}
                </div>
              )}

              <button
                type="button"
                onClick={toggleCollapsed}
                aria-expanded={!collapsed}
                aria-label={collapsed ? 'Expand account sidebar' : 'Collapse account sidebar'}
                title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
                className="w-9 h-9 rounded-sharp flex items-center justify-center text-[var(--color-ice-blue)] hover:text-white hover:bg-white/10 transition-colors cursor-pointer shrink-0"
              >
                {collapsed ? (
                  <PanelLeftOpen className="w-4 h-4" />
                ) : (
                  <PanelLeftClose className="w-4 h-4" />
                )}
              </button>
            </div>

            <nav data-glass-menu="" className="p-2.5 space-y-1 flex-1">
              {ACCOUNT_NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.end}
                    title={collapsed ? item.label : undefined}
                    aria-label={item.label}
                    className={({ isActive }) =>
                      `group relative min-h-[42px] flex items-center rounded-sharp font-mono text-[11px] uppercase tracking-[0.12em] transition-colors ${
                        collapsed ? 'justify-center px-2' : 'gap-3 px-3.5 py-2.5'
                      } ${
                        isActive
                          ? 'bg-[var(--color-fuchsia)] text-white font-semibold'
                          : 'text-[var(--color-ice-blue)] hover:bg-white/10 hover:text-white'
                      }`
                    }
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    {!collapsed ? (
                      <span className="truncate">{item.label}</span>
                    ) : (
                      <span className="sr-only">{item.label}</span>
                    )}
                  </NavLink>
                );
              })}
            </nav>

            <div className="p-2.5 border-t border-white/15">
              <button
                type="button"
                disabled={isSigningOut}
                onClick={() => void handleLogout()}
                title={collapsed ? 'Logout' : undefined}
                aria-label="Logout"
                className={`w-full min-h-[42px] flex items-center rounded-sharp bg-red-600/20 hover:bg-red-600 border border-red-400/50 hover:border-red-600 text-red-200 hover:text-white disabled:opacity-60 font-mono text-[11px] font-semibold uppercase tracking-[0.12em] transition-colors cursor-pointer ${
                  collapsed ? 'justify-center px-2' : 'gap-3 px-3.5 py-2.5'
                }`}
              >
                {isSigningOut ? (
                  <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                ) : (
                  <LogOut className="w-4 h-4 shrink-0" />
                )}
                {!collapsed ? (
                  <span>{isSigningOut ? 'Logging Out...' : 'Logout'}</span>
                ) : (
                  <span className="sr-only">Logout</span>
                )}
              </button>
            </div>
          </aside>

          {/* Main Account Content */}
          <div className="flex-1 w-full min-w-0 space-y-5">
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
