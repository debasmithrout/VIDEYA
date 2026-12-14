import { ReactNode, useEffect, useMemo, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  Activity,
  BarChart3,
  Bell,
  Boxes,
  ChevronLeft,
  ChevronRight,
  Clock,
  IndianRupee,
  Layers,
  LayoutDashboard,
  LayoutTemplate,
  LogOut,
  Menu,
  MessageSquareQuote,
  Package,
  Percent,
  RefreshCcw,
  Search,
  Settings,
  ShieldCheck,
  ShoppingBag,
  Truck,
  Users,
  X,
} from 'lucide-react';
import { V1_ADMIN_SCOPE } from '@/config/v1Scope';
import { ROLE_LABELS, useAdminAuth } from '@/context/AdminAuthContext';
import { useAdminStore } from '@/context/AdminStoreContext';
import type { AdminPermission, AdminRole } from '@/types/admin';

export interface AdminNavItem {
  label: string;
  to: string;
  icon: typeof LayoutDashboard;
  permission: AdminPermission;
}

export const ADMIN_NAV_ITEMS: AdminNavItem[] = [
  { label: 'Dashboard', to: '/', icon: LayoutDashboard, permission: 'dashboard:view' },
  { label: 'Orders', to: '/orders', icon: ShoppingBag, permission: 'orders:read' },
  { label: 'Products', to: '/products', icon: Package, permission: 'products:read' },
  { label: 'Inventory', to: '/inventory', icon: Boxes, permission: 'inventory:read' },
  { label: 'Pre-Orders', to: '/pre-orders', icon: Clock, permission: 'preorders:read' },
  { label: 'Collections & Drops', to: '/collections', icon: Layers, permission: 'collections:read' },
  { label: 'Homepage Editor', to: '/homepage-editor', icon: LayoutTemplate, permission: 'homepage:read' },
  { label: 'Customers', to: '/customers', icon: Users, permission: 'customers:read' },
  { label: 'Discounts & Promos', to: '/discounts', icon: Percent, permission: 'discounts:read' },
  { label: 'Shipping', to: '/shipping', icon: Truck, permission: 'shipping:read' },
  { label: 'Returns & Exchanges', to: '/returns', icon: RefreshCcw, permission: 'returns:read' },
  { label: 'Reviews & Ratings', to: '/reviews', icon: MessageSquareQuote, permission: 'reviews:read' },
  { label: 'Selling & GST Count', to: '/selling-gst', icon: IndianRupee, permission: 'finance:read' },
  { label: 'Analytics & Profit', to: '/analytics', icon: BarChart3, permission: 'analytics:read' },
  { label: 'Staff & Roles', to: '/staff', icon: ShieldCheck, permission: 'staff:read' },
  { label: 'Activity Logs', to: '/activity-logs', icon: Activity, permission: 'logs:read' },
  { label: 'Settings', to: '/settings', icon: Settings, permission: 'settings:read' },
];

const V1_NAV_ENABLED_BY_PATH: Record<string, boolean> = {
  '/homepage-editor': V1_ADMIN_SCOPE.enableHomepageCms,
  '/customers': V1_ADMIN_SCOPE.enableCustomersCrm,
  '/discounts': V1_ADMIN_SCOPE.enableDiscountsCrud,
  '/settings': V1_ADMIN_SCOPE.enableBrowserSettingsCrud,
};

export function getV1VisibleAdminNavItems(
  hasPermission: (permission: AdminPermission) => boolean
): AdminNavItem[] {
  return ADMIN_NAV_ITEMS.filter(
    (item) => (V1_NAV_ENABLED_BY_PATH[item.to] ?? true) && hasPermission(item.permission)
  );
}

export function AdminLayout({ children }: { children: ReactNode }) {
  const location = useLocation();
  const navigate = useNavigate();
  const { session, authStatus, hasPermission, switchDevRole, signOut } = useAdminAuth();
  const { globalSearch, setGlobalSearch, orders, products, returns, usingDevFixtures } =
    useAdminStore();

  const [collapsed, setCollapsed] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);

  const isLiveBackedRoute =
    location.pathname.startsWith('/selling-gst') || location.pathname.startsWith('/reviews');

  useEffect(() => {
    if (!mobileNavOpen && !notifOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMobileNavOpen(false);
        setNotifOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileNavOpen, notifOpen]);

  const visibleNavItems = useMemo(
    () => getV1VisibleAdminNavItems(hasPermission),
    [hasPermission]
  );

  const activeNavItem = useMemo(() => {
    if (location.pathname === '/') return ADMIN_NAV_ITEMS[0];
    return (
      ADMIN_NAV_ITEMS.find((item) => item.to !== '/' && location.pathname.startsWith(item.to)) ??
      ADMIN_NAV_ITEMS[0]
    );
  }, [location.pathname]);

  const notifications = useMemo(() => {
    const lowStock = products
      .flatMap((p) => p.variants.map((v) => ({ product: p.name, v })))
      .filter((x) => x.v.stockQty <= x.v.lowStockThreshold);
    const pendingOrders = orders.filter(
      (o) => o.orderStatus === 'payment_pending' || o.orderStatus === 'confirmed'
    );
    const pendingReturns = returns.filter((r) => r.status === 'pending_review');
    return {
      total: lowStock.length + pendingOrders.length + pendingReturns.length,
      lowStockCount: lowStock.length,
      pendingOrdersCount: pendingOrders.length,
      pendingReturnsCount: pendingReturns.length,
    };
  }, [orders, products, returns]);

  return (
    <div className="min-h-screen flex bg-[#D8E2EB] text-[#134371]">
      {/* Desktop Collapsible Sidebar */}
      <aside
        aria-label="Admin sidebar navigation"
        className={`hidden lg:flex flex-col bg-[#134371] text-white border-r border-white/15 shrink-0 transition-all duration-200 ${
          collapsed ? 'w-[74px]' : 'w-64'
        }`}
      >
        <div className="h-16 px-4 border-b border-white/15 flex items-center justify-between gap-2">
          {!collapsed && (
            <Link to="/" className="min-w-0">
              <span className="font-editorial text-xl font-bold tracking-[0.14em] text-white block leading-none">
                VIDEYA
              </span>
              <span className="font-mono text-[9px] tracking-[0.2em] uppercase text-[#D8E2EB] block mt-1">
                ADMIN OPERATIONS
              </span>
            </Link>
          )}
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="p-1.5 text-[#D8E2EB] hover:text-white hover:bg-white/10 rounded-sharp transition-colors cursor-pointer"
          >
            {collapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto py-3 px-2.5 space-y-1">
          {visibleNavItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === '/'}
                title={collapsed ? item.label : undefined}
                className={({ isActive }) =>
                  `flex items-center gap-3 px-3 py-2.5 rounded-sharp font-mono text-[11px] tracking-[0.1em] uppercase transition-colors ${
                    isActive
                      ? 'bg-[#DB0D75] text-white font-semibold shadow-xs'
                      : 'text-[#D8E2EB] hover:bg-white/10 hover:text-white'
                  }`
                }
              >
                <Icon className="w-4 h-4 shrink-0" />
                {!collapsed && <span className="truncate">{item.label}</span>}
              </NavLink>
            );
          })}
        </nav>

        {!collapsed && (
          <div className="p-3.5 border-t border-white/15 bg-[#134371]">
            <p className="font-mono text-[9px] uppercase tracking-[0.14em] text-[#D8E2EB]">
              SIGNED IN AS
            </p>
            <p className="text-xs font-semibold text-white truncate mt-0.5">{session.name}</p>
            <span className="inline-block mt-1 px-1.5 py-0.5 bg-white/15 text-[9px] font-mono uppercase tracking-[0.12em]">
              {session.role}
            </span>
          </div>
        )}
      </aside>

      {/* Mobile Navigation Drawer */}
      {mobileNavOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden flex"
          role="dialog"
          aria-modal="true"
          aria-label="Admin navigation menu"
        >
          <div
            className="fixed inset-0 bg-[#134371]/60 backdrop-blur-xs"
            onClick={() => setMobileNavOpen(false)}
          />
          <aside className="relative z-10 w-72 max-w-[85vw] bg-[#134371] text-white flex flex-col h-full border-r border-white/15">
            <div className="h-16 px-4 border-b border-white/15 flex items-center justify-between">
              <div>
                <span className="font-editorial text-xl font-bold tracking-[0.14em] block">VIDEYA</span>
                <span className="font-mono text-[9px] uppercase tracking-[0.18em] text-[#D8E2EB]">
                  ADMIN OPERATIONS
                </span>
              </div>
              <button
                type="button"
                onClick={() => setMobileNavOpen(false)}
                aria-label="Close navigation menu"
                className="p-1.5 text-white hover:bg-white/10 rounded-sharp"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 overflow-y-auto p-3 space-y-1">
              {visibleNavItems.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.to === '/'}
                    onClick={() => setMobileNavOpen(false)}
                    className={({ isActive }) =>
                      `flex items-center gap-3 px-3 py-2.5 rounded-sharp font-mono text-xs tracking-[0.1em] uppercase transition-colors ${
                        isActive ? 'bg-[#DB0D75] text-white font-semibold' : 'text-[#D8E2EB] hover:bg-white/10'
                      }`
                    }
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </NavLink>
                );
              })}
            </nav>
          </aside>
        </div>
      )}

      {/* Main Content Shell */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Sticky Header */}
        <header className="sticky top-0 z-30 bg-white border-b border-[var(--border-subtle)]">
          {/* Development / Preview Demo Boundary Status Bar */}
          {usingDevFixtures ? (
            <div className="bg-[#134371] text-[#D8E2EB] px-4 sm:px-6 py-1 flex flex-wrap items-center justify-between gap-2 text-[10px] font-mono uppercase tracking-[0.12em]">
              <span>
                DEMO / MOCK PREVIEW ACTIVE · MOCK FIXTURES (BACKEND / SUPABASE RLS NOT CONNECTED · FRONTEND RBAC SIMULATION)
              </span>
              <span className="text-[#DB0D75] font-bold">IST (UTC+05:30)</span>
            </div>
          ) : (
            !isLiveBackedRoute && (
              <div
                data-testid="awaiting-backend-api-banner"
                className="bg-[#134371] text-[#D8E2EB] px-4 sm:px-6 py-1 flex flex-wrap items-center justify-between gap-2 text-[10px] font-mono uppercase tracking-[0.12em]"
              >
                <span>
                  PRODUCTION BUILD · THIS MODULE AWAITS LIVE ADMIN BACKEND API WIRING (DEV FIXTURES DISABLED)
                </span>
                <span className="text-[#DB0D75] font-bold">IST (UTC+05:30)</span>
              </div>
            )
          )}

          <div className="h-16 px-4 sm:px-6 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileNavOpen(true)}
                aria-label="Open navigation menu"
                className="lg:hidden p-2 -ml-1 text-[#134371] hover:text-[#DB0D75] border border-[var(--border-subtle)] rounded-sharp"
              >
                <Menu className="w-4 h-4" />
              </button>

              {/* Breadcrumbs */}
              <nav aria-label="Breadcrumb" className="hidden sm:flex items-center gap-2 text-xs font-mono uppercase">
                <Link to="/" className="text-[var(--ink-muted)] hover:text-[#DB0D75]">
                  ADMIN
                </Link>
                <span className="text-[var(--ink-muted)]">/</span>
                <span className="font-semibold text-[#134371]">{activeNavItem.label}</span>
              </nav>
            </div>

            {/* Global Search + Role Simulator + Alerts */}
            <div className="flex items-center gap-2 sm:gap-3">
              <div className="hidden md:flex items-center bg-[#D8E2EB]/45 border border-[var(--border-subtle)] focus-within:border-[#DB0D75] focus-within:bg-white rounded-arch px-2.5">
                <Search className="w-3.5 h-3.5 text-[#134371]" />
                <input
                  type="search"
                  value={globalSearch}
                  onChange={(e) => setGlobalSearch(e.target.value)}
                  placeholder="Filter orders, SKUs, customers..."
                  aria-label="Global admin filter"
                  className="w-48 lg:w-64 px-2 py-1.5 text-xs bg-transparent text-[#134371] placeholder:text-[var(--ink-muted)] focus:outline-none"
                />
              </div>

              {authStatus === 'dev_fixture_preview' && (
                <label className="flex items-center gap-1.5 text-[10px] font-mono uppercase">
                  <span className="hidden xl:inline text-[var(--ink-muted)]">DEV ROLE:</span>
                  <select
                    aria-label="Switch Admin Role (Development Simulator)"
                    value={session.role}
                    onChange={(e) => switchDevRole(e.target.value as AdminRole)}
                    className="px-2 py-1.5 bg-white border border-[var(--border-strong)] rounded-sharp text-[11px] font-mono font-semibold text-[#134371] focus:outline-none focus:border-[#DB0D75] cursor-pointer"
                  >
                    {(Object.keys(ROLE_LABELS) as AdminRole[]).map((roleKey) => (
                      <option key={roleKey} value={roleKey}>
                        {roleKey}
                      </option>
                    ))}
                  </select>
                </label>
              )}

              {authStatus !== 'authenticated' && (
                <Link
                  to="/login"
                  className="hidden sm:inline-flex items-center px-2.5 py-1.5 bg-white border border-[var(--border-strong)] hover:border-[#DB0D75] text-[#134371] font-mono text-[10px] font-semibold uppercase tracking-[0.1em] rounded-sharp transition-colors"
                >
                  Admin Login
                </Link>
              )}
              <button
                type="button"
                onClick={() => {
                  void signOut().then(() => navigate('/login'));
                }}
                aria-label="Sign out of Admin session"
                title="Sign out"
                className="p-2 bg-white border border-[var(--border-subtle)] hover:border-[#DB0D75] text-[#134371] hover:text-[#DB0D75] rounded-sharp transition-colors cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
              </button>

              <div className="relative">
                <button
                  type="button"
                  onClick={() => setNotifOpen((o) => !o)}
                  aria-label={`Operations alerts (${notifications.total})`}
                  className="relative p-2 bg-white border border-[var(--border-subtle)] hover:border-[#DB0D75] text-[#134371] rounded-sharp transition-colors cursor-pointer"
                >
                  <Bell className="w-4 h-4" />
                  {notifications.total > 0 && (
                    <span className="absolute -top-1 -right-1 min-w-[16px] h-[16px] px-1 bg-[#DB0D75] text-white font-mono text-[9px] font-bold flex items-center justify-center rounded-none">
                      {notifications.total}
                    </span>
                  )}
                </button>

                {notifOpen && (
                  <div className="absolute right-0 mt-2 w-72 bg-white border border-[var(--border-strong)] rounded-arch p-3.5 shadow-lg z-40 space-y-2.5">
                    <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-2">
                      <span className="eyebrow-label font-bold text-[#134371]">OPERATIONS QUEUE</span>
                      <button
                        type="button"
                        onClick={() => setNotifOpen(false)}
                        className="text-xs font-mono text-[var(--ink-muted)] hover:text-[#DB0D75]"
                      >
                        CLOSE
                      </button>
                    </div>
                    <Link
                      to="/orders"
                      onClick={() => setNotifOpen(false)}
                      className="flex justify-between text-xs hover:text-[#DB0D75]"
                    >
                      <span>Pending Order Confirmations</span>
                      <strong className="font-mono">{notifications.pendingOrdersCount}</strong>
                    </Link>
                    <Link
                      to="/inventory"
                      onClick={() => setNotifOpen(false)}
                      className="flex justify-between text-xs hover:text-[#DB0D75]"
                    >
                      <span>Low / Out-of-Stock Variants</span>
                      <strong className="font-mono">{notifications.lowStockCount}</strong>
                    </Link>
                    <Link
                      to="/returns"
                      onClick={() => setNotifOpen(false)}
                      className="flex justify-between text-xs hover:text-[#DB0D75]"
                    >
                      <span>Pending Returns / Exchanges</span>
                      <strong className="font-mono">{notifications.pendingReturnsCount}</strong>
                    </Link>
                  </div>
                )}
              </div>
            </div>
          </div>
        </header>

        {/* Active Page Canvas */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto">{children}</main>
      </div>
    </div>
  );
}
