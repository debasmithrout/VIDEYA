import { ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  Activity,
  BarChart3,
  Bell,
  Boxes,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  Headphones,
  IndianRupee,
  Layers,
  LayoutDashboard,
  LayoutTemplate,
  LogOut,
  Menu,
  MessageSquareQuote,
  Moon,
  Package,
  Percent,
  RefreshCcw,
  Search,
  Settings,
  ShieldCheck,
  ShoppingBag,
  Sun,
  Truck,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { V1_ADMIN_SCOPE } from '@/config/v1Scope';
import { ROLE_LABELS, useAdminAuth } from '@/context/AdminAuthContext';
import { useAdminStore } from '@/context/AdminStoreContext';
import { useAdminTheme } from '@/context/AdminThemeContext';
import type { AdminPermission, AdminRole } from '@/types/admin';
import { formatInr } from '@/utils/format';

export type AdminNavGroupId = 'OVERVIEW' | 'COMMERCE' | 'CUSTOMERS' | 'OPERATIONS' | 'ADMINISTRATION';

function HeaderThemeToggle() {
  const { resolvedTheme, toggleResolvedTheme } = useAdminTheme();
  const isDark = resolvedTheme === 'dark';
  return (
    <button
      type="button"
      onClick={toggleResolvedTheme}
      data-testid="admin-header-theme-toggle"
      aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
      aria-pressed={isDark}
      title={isDark ? 'Switch to Light mode' : 'Switch to Dark mode'}
      className="min-w-[44px] min-h-[44px] lg:min-w-[38px] lg:min-h-[38px] flex items-center justify-center bg-white border border-[#E2E8F0] hover:border-[#0A84FF] text-[#111827] hover:text-[#0A84FF] rounded-[10px] transition-colors cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0A84FF]"
    >
      {isDark ? <Sun className="w-4 h-4" aria-hidden="true" /> : <Moon className="w-4 h-4" aria-hidden="true" />}
    </button>
  );
}

export interface AdminNavItem {
  label: string;
  to: string;
  icon: typeof LayoutDashboard;
  permission: AdminPermission;
  group: AdminNavGroupId;
}

export interface AdminNavGroup {
  id: AdminNavGroupId;
  label: string;
  items: AdminNavItem[];
}

export const ADMIN_NAV_ITEMS: AdminNavItem[] = [
  // OVERVIEW
  { label: 'Dashboard', to: '/', icon: LayoutDashboard, permission: 'dashboard:view', group: 'OVERVIEW' },
  { label: 'Analytics', to: '/analytics', icon: BarChart3, permission: 'analytics:read', group: 'OVERVIEW' },
  { label: 'Selling & GST', to: '/selling-gst', icon: IndianRupee, permission: 'finance:read', group: 'OVERVIEW' },
  // COMMERCE
  { label: 'Orders', to: '/orders', icon: ShoppingBag, permission: 'orders:read', group: 'COMMERCE' },
  { label: 'Products', to: '/products', icon: Package, permission: 'products:read', group: 'COMMERCE' },
  { label: 'Inventory', to: '/inventory', icon: Boxes, permission: 'inventory:read', group: 'COMMERCE' },
  { label: 'Collections & Drops', to: '/collections', icon: Layers, permission: 'collections:read', group: 'COMMERCE' },
  { label: 'Pre-orders', to: '/pre-orders', icon: Clock, permission: 'preorders:read', group: 'COMMERCE' },
  { label: 'Discounts', to: '/discounts', icon: Percent, permission: 'discounts:read', group: 'COMMERCE' },
  // CUSTOMERS
  { label: 'Customers', to: '/customers', icon: Users, permission: 'customers:read', group: 'CUSTOMERS' },
  { label: 'Support Desk', to: '/support', icon: Headphones, permission: 'support:read', group: 'CUSTOMERS' },
  { label: 'Reviews', to: '/reviews', icon: MessageSquareQuote, permission: 'reviews:read', group: 'CUSTOMERS' },
  { label: 'Returns & Exchanges', to: '/returns', icon: RefreshCcw, permission: 'returns:read', group: 'CUSTOMERS' },
  // OPERATIONS
  { label: 'Shipping', to: '/shipping', icon: Truck, permission: 'shipping:read', group: 'OPERATIONS' },
  { label: 'Customization', to: '/customization', icon: LayoutTemplate, permission: 'homepage:read', group: 'OPERATIONS' },
  { label: 'Homepage Editor', to: '/homepage-editor', icon: LayoutTemplate, permission: 'homepage:read', group: 'OPERATIONS' },
  // ADMINISTRATION
  { label: 'Staff & Roles', to: '/staff', icon: ShieldCheck, permission: 'staff:read', group: 'ADMINISTRATION' },
  { label: 'Activity Logs', to: '/activity-logs', icon: Activity, permission: 'logs:read', group: 'ADMINISTRATION' },
  { label: 'Settings', to: '/settings', icon: Settings, permission: 'settings:read', group: 'ADMINISTRATION' },
];

const NAV_GROUP_ORDER: AdminNavGroupId[] = [
  'OVERVIEW',
  'COMMERCE',
  'CUSTOMERS',
  'OPERATIONS',
  'ADMINISTRATION',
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

export function getGroupedVisibleAdminNavItems(
  hasPermission: (permission: AdminPermission) => boolean
): AdminNavGroup[] {
  const visible = getV1VisibleAdminNavItems(hasPermission);
  return NAV_GROUP_ORDER.map((id) => ({
    id,
    label: id,
    items: visible.filter((item) => item.group === id),
  })).filter((g) => g.items.length > 0);
}

function initialsOf(name?: string | null): string {
  const parts = (name ?? '')
    .replace(/\(.*?\)/g, '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'AD';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

export function AdminLayout({ children }: { children: ReactNode }) {
  const location = useLocation();
  const navigate = useNavigate();
  const { session, authStatus, hasPermission, switchDevRole, signOut, isSigningOut, signOutError, clearSignOutError } = useAdminAuth();
  const {
    globalSearch,
    setGlobalSearch,
    orders,
    products,
    returns,
    shipments,
    usingDevFixtures,
    loadingLiveModules,
    liveSyncError,
  } = useAdminStore();

  const [collapsed, setCollapsed] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [searchFocused, setSearchFocused] = useState(false);

  const searchWrapRef = useRef<HTMLDivElement | null>(null);
  const notifWrapRef = useRef<HTMLDivElement | null>(null);
  const profileWrapRef = useRef<HTMLDivElement | null>(null);

  const isLiveBackedRoute =
    location.pathname.startsWith('/selling-gst') ||
    location.pathname.startsWith('/reviews') ||
    location.pathname.startsWith('/returns');

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMobileNavOpen(false);
        setNotifOpen(false);
        setProfileOpen(false);
        setSearchFocused(false);
      }
    };
    const onMouseDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (notifWrapRef.current && !notifWrapRef.current.contains(target)) {
        setNotifOpen(false);
      }
      if (profileWrapRef.current && !profileWrapRef.current.contains(target)) {
        setProfileOpen(false);
      }
      if (searchWrapRef.current && !searchWrapRef.current.contains(target)) {
        setSearchFocused(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    document.addEventListener('mousedown', onMouseDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('mousedown', onMouseDown);
    };
  }, []);

  const navGroups = useMemo(
    () => getGroupedVisibleAdminNavItems(hasPermission),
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
    const shippingAttention = shipments.filter(
      (s) =>
        s.dispatchStatus === 'pending_pickup' ||
        s.deliveryStatus === 'rto' ||
        (s.dispatchStatus !== 'cancelled' && (!s.trackingNumber || !s.trackingNumber.trim()))
    );
    return {
      total:
        lowStock.length +
        pendingOrders.length +
        pendingReturns.length +
        shippingAttention.length,
      lowStockCount: lowStock.length,
      pendingOrdersCount: pendingOrders.length,
      pendingReturnsCount: pendingReturns.length,
      shippingAttentionCount: shippingAttention.length,
    };
  }, [orders, products, returns, shipments]);

  const searchResults = useMemo(() => {
    const q = globalSearch.trim().toLowerCase();
    if (!q) return { orders: [], products: [] };
    const matchedOrders = hasPermission('orders:read')
      ? orders
          .filter(
            (o) =>
              o.orderNumber.toLowerCase().includes(q) ||
              o.customerName.toLowerCase().includes(q)
          )
          .slice(0, 4)
      : [];
    const matchedProducts = hasPermission('products:read')
      ? products
          .filter(
            (p) =>
              p.name.toLowerCase().includes(q) ||
              p.skuPrefix.toLowerCase().includes(q) ||
              p.variants.some((v) => v.sku.toLowerCase().includes(q))
          )
          .slice(0, 4)
      : [];
    return { orders: matchedOrders, products: matchedProducts };
  }, [globalSearch, hasPermission, orders, products]);

  const handleSignOut = () => {
    setProfileOpen(false);
    setMobileNavOpen(false);
    void signOut().then((ok) => {
      if (ok) navigate('/login');
    });
  };

  const renderSidebarNav = (mobile = false) => (
    <nav className="flex-1 overflow-y-auto py-4 px-3 space-y-5">
      {navGroups.map((group) => (
        <div key={group.id} className="space-y-1">
          {(!collapsed || mobile) && (
            <p className="px-3 pb-1 text-[10px] font-mono font-semibold uppercase tracking-[0.14em] text-[#64748B]">
              {group.label}
            </p>
          )}
          <div className="space-y-0.5">
            {group.items.map((item) => {
              const Icon = item.icon;
              return (
                <div key={item.to} className="relative group/nav">
                  <NavLink
                    to={item.to}
                    end={item.to === '/'}
                    onClick={mobile ? () => setMobileNavOpen(false) : undefined}
                    title={collapsed && !mobile ? item.label : undefined}
                    aria-label={item.label}
                    className={({ isActive }) =>
                      `flex items-center ${
                        collapsed && !mobile ? 'justify-center px-2' : 'gap-3 px-3'
                      } min-h-[42px] py-2 rounded-[8px] text-[13px] font-medium transition-colors duration-150 ${
                        isActive
                          ? 'bg-[#0A84FF] text-white font-semibold shadow-sm'
                          : 'text-[#CBD5E1] hover:bg-white/[0.08] hover:text-white'
                      }`
                    }
                  >
                    <Icon className="w-[17px] h-[17px] shrink-0" />
                    {(!collapsed || mobile) && <span className="truncate">{item.label}</span>}
                  </NavLink>
                  {collapsed && !mobile && (
                    <span
                      role="tooltip"
                      className="pointer-events-none opacity-0 group-hover/nav:opacity-100 group-focus-within/nav:opacity-100 transition-opacity duration-150 fixed left-[82px] -translate-y-8 z-50 px-2.5 py-1 rounded-[6px] bg-[#101820] border border-white/15 text-white text-xs font-medium whitespace-nowrap shadow-lg"
                    >
                      {item.label}
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      ))}
    </nav>
  );

  return (
    <div className="min-h-screen flex bg-[#F5F7FA] text-[#111827]">
      {/* Desktop Dark Collapsible Sidebar (#101820) */}
      <aside
        aria-label="Admin sidebar navigation"
        className={`hidden lg:flex flex-col bg-[#101820] text-white border-r border-white/10 shrink-0 transition-[width] duration-200 ease-out sticky top-0 h-screen ${
          collapsed ? 'w-[76px]' : 'w-64'
        }`}
      >
        <div className="h-16 px-4 border-b border-white/10 flex items-center justify-between gap-2 shrink-0">
          {!collapsed ? (
            <Link to="/" className="flex items-center gap-2.5 min-w-0" aria-label="VIDEYA Admin Home">
              <img
                src="/videya-mark-ivory.png"
                alt=""
                aria-hidden="true"
                className="w-7 h-7 object-contain shrink-0"
              />
              <div className="min-w-0">
                <img
                  src="/videya-wordmark-ivory.png"
                  alt="VIDEYA"
                  className="h-4 w-auto object-contain block"
                />
                <span className="font-mono text-[9px] tracking-[0.18em] uppercase text-[#94A3B8] block mt-0.5">
                  COMMAND CENTER
                </span>
              </div>
            </Link>
          ) : (
            <Link
              to="/"
              className="mx-auto flex items-center justify-center"
              aria-label="VIDEYA Admin Home"
            >
              <img
                src="/videya-mark-ivory.png"
                alt="VIDEYA"
                className="w-7 h-7 object-contain shrink-0"
              />
            </Link>
          )}

          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="w-8 h-8 flex items-center justify-center text-[#94A3B8] hover:text-white hover:bg-white/10 rounded-[8px] transition-colors cursor-pointer shrink-0"
          >
            {collapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
          </button>
        </div>

        {renderSidebarNav(false)}

        <div className="p-3 border-t border-white/10 bg-[#0D141B] shrink-0">
          {!collapsed ? (
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-xs font-semibold text-white truncate">{session.name}</p>
                <span className="inline-block mt-0.5 px-1.5 py-0.5 rounded bg-white/10 text-[#94A3B8] text-[9px] font-mono uppercase tracking-[0.1em]">
                  {session.role}
                </span>
              </div>
              <button
                type="button"
                disabled={isSigningOut}
                onClick={handleSignOut}
                aria-label="Sign out of Admin session"
                title="Sign out"
                className="w-9 h-9 rounded-[8px] flex items-center justify-center text-red-300 hover:text-white hover:bg-red-600/80 disabled:opacity-50 transition-colors cursor-pointer shrink-0"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              disabled={isSigningOut}
              onClick={handleSignOut}
              aria-label="Sign out of Admin session"
              title="Sign out"
              className="w-10 h-10 mx-auto rounded-[8px] flex items-center justify-center text-red-300 hover:text-white hover:bg-red-600/80 disabled:opacity-50 transition-colors cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
            </button>
          )}
        </div>
      </aside>

      {/* Mobile Slide-Out Navigation Drawer */}
      {mobileNavOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden flex"
          role="dialog"
          aria-modal="true"
          aria-label="Admin navigation menu"
        >
          <div
            className="fixed inset-0 bg-[#101820]/60 backdrop-blur-sm"
            onClick={() => setMobileNavOpen(false)}
          />
          <aside className="relative z-10 w-72 max-w-[85vw] bg-[#101820] text-white flex flex-col h-full border-r border-white/10 shadow-2xl">
            <div className="h-16 px-4 border-b border-white/10 flex items-center justify-between">
              <Link
                to="/"
                onClick={() => setMobileNavOpen(false)}
                className="flex items-center gap-2.5"
              >
                <img
                  src="/videya-mark-ivory.png"
                  alt=""
                  aria-hidden="true"
                  className="w-7 h-7 object-contain"
                />
                <div>
                  <img
                    src="/videya-wordmark-ivory.png"
                    alt="VIDEYA"
                    className="h-4 w-auto object-contain block"
                  />
                  <span className="font-mono text-[9px] uppercase tracking-[0.16em] text-[#94A3B8] block mt-0.5">
                    COMMAND CENTER
                  </span>
                </div>
              </Link>
              <button
                type="button"
                onClick={() => setMobileNavOpen(false)}
                aria-label="Close navigation menu"
                className="min-w-[44px] min-h-[44px] flex items-center justify-center text-[#CBD5E1] hover:text-white hover:bg-white/10 rounded-[8px] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            {renderSidebarNav(true)}
            <div className="p-3.5 border-t border-white/10 bg-[#0D141B] flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-xs font-semibold text-white truncate">{session.name}</p>
                <p className="font-mono text-[10px] text-[#94A3B8] uppercase">{session.role}</p>
              </div>
              <button
                type="button"
                disabled={isSigningOut}
                onClick={handleSignOut}
                className="min-h-[44px] px-3 rounded-[8px] bg-red-600/20 hover:bg-red-600 border border-red-400/40 text-red-200 hover:text-white disabled:opacity-50 text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5 shrink-0" /> Sign out
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Shell */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Sticky Header */}
        <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-[#E2E8F0]">
          {/* Explicit Environment Boundary Status Strip */}
          {usingDevFixtures ? (
            <div className="bg-[#101820] text-[#CBD5E1] px-4 sm:px-6 py-1 flex flex-wrap items-center justify-between gap-2 text-[10px] font-mono uppercase tracking-[0.1em]">
              <span>
                DEMO / MOCK PREVIEW ACTIVE · DEVELOPMENT FIXTURES (BACKEND / SUPABASE RLS NOT CONNECTED)
              </span>
              <span className="text-[#0A84FF] font-semibold">IST (UTC+05:30)</span>
            </div>
          ) : (
            !isLiveBackedRoute && (
              <div
                data-testid="awaiting-backend-api-banner"
                className="bg-[#101820] text-[#CBD5E1] px-4 sm:px-6 py-1 flex flex-wrap items-center justify-between gap-2 text-[10px] font-mono uppercase tracking-[0.1em]"
              >
                <span>
                  LIVE ADMIN SESSION · REAL `/api/v1/admin/*` ENDPOINTS ACTIVE (DEV FIXTURES DISABLED)
                </span>
                <span className="text-[#0A84FF] font-semibold">IST (UTC+05:30)</span>
              </div>
            )
          )}

          <div className="h-16 px-4 sm:px-6 flex items-center justify-between gap-3">
            {/* Left: Mobile Nav Trigger + Active Page Title / Breadcrumb */}
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileNavOpen(true)}
                aria-label="Open navigation menu"
                className="lg:hidden min-w-[44px] min-h-[44px] -ml-1.5 flex items-center justify-center text-[#111827] hover:text-[#0A84FF] hover:bg-[#F5F7FA] border border-[#E2E8F0] rounded-[10px] transition-colors cursor-pointer shrink-0"
              >
                <Menu className="w-5 h-5" />
              </button>

              <div className="min-w-0">
                <div className="hidden sm:flex items-center gap-1.5 text-[11px] text-[#64748B] font-medium leading-none">
                  <Link to="/" className="hover:text-[#0A84FF] transition-colors">
                    VIDEYA Admin
                  </Link>
                  <span>/</span>
                  <span className="text-[#111827] font-semibold">{activeNavItem.label}</span>
                </div>
                <p className="sm:hidden text-sm font-bold text-[#111827] truncate">
                  {activeNavItem.label}
                </p>
              </div>
            </div>

            {/* Right: Search + Role Simulator (Dev Only) + Alerts + Profile Dropdown */}
            <div className="flex items-center gap-2 sm:gap-2.5">
              {/* Functional Admin Filter Search */}
              <div ref={searchWrapRef} className="hidden md:block relative">
                <div className="flex items-center bg-[#F5F7FA] border border-[#E2E8F0] focus-within:border-[#0A84FF] focus-within:bg-white focus-within:ring-2 focus-within:ring-[#0A84FF]/15 rounded-[10px] px-2.5 transition-all">
                  <Search className="w-4 h-4 text-[#64748B] shrink-0" />
                  <input
                    type="search"
                    value={globalSearch}
                    onFocus={() => setSearchFocused(true)}
                    onChange={(e) => {
                      setGlobalSearch(e.target.value);
                      setSearchFocused(true);
                    }}
                    placeholder="Search orders, SKUs, products..."
                    aria-label="Global admin filter"
                    className="w-44 lg:w-64 px-2 py-2 text-xs bg-transparent text-[#111827] placeholder:text-[#64748B] focus:outline-none"
                  />
                  {globalSearch && (
                    <button
                      type="button"
                      onClick={() => setGlobalSearch('')}
                      aria-label="Clear global search"
                      className="text-[#64748B] hover:text-[#111827] p-0.5 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                {searchFocused && globalSearch.trim().length > 0 && (
                  <div
                    role="region"
                    aria-label="Quick search results"
                    className="absolute right-0 mt-2 w-80 bg-white border border-[#E2E8F0] rounded-[12px] shadow-xl p-3 z-50 space-y-2.5"
                  >
                    {searchResults.orders.length === 0 && searchResults.products.length === 0 ? (
                      <p className="text-xs text-[#64748B] py-2 text-center">
                        No matching orders or products for &ldquo;{globalSearch.trim()}&rdquo;.
                      </p>
                    ) : (
                      <>
                        {searchResults.orders.length > 0 && (
                          <div>
                            <p className="text-[10px] font-mono uppercase tracking-[0.12em] text-[#64748B] pb-1">
                              Matching Orders
                            </p>
                            <div className="space-y-1">
                              {searchResults.orders.map((ord) => (
                                <Link
                                  key={ord.id}
                                  to="/orders"
                                  onClick={() => setSearchFocused(false)}
                                  className="flex items-center justify-between gap-2 px-2 py-1.5 rounded-[8px] hover:bg-[#F5F7FA] text-xs"
                                >
                                  <span className="truncate font-medium text-[#111827]">
                                    <span className="font-mono font-semibold text-[#0A84FF]">
                                      {ord.orderNumber}
                                    </span>{' '}
                                    · {ord.customerName}
                                  </span>
                                  <span className="font-mono text-[11px] text-[#64748B] shrink-0">
                                    {formatInr(ord.totalAmountInr)}
                                  </span>
                                </Link>
                              ))}
                            </div>
                          </div>
                        )}
                        {searchResults.products.length > 0 && (
                          <div>
                            <p className="text-[10px] font-mono uppercase tracking-[0.12em] text-[#64748B] pb-1">
                              Matching Products
                            </p>
                            <div className="space-y-1">
                              {searchResults.products.map((prod) => (
                                <Link
                                  key={prod.id}
                                  to="/products"
                                  onClick={() => setSearchFocused(false)}
                                  className="flex items-center justify-between gap-2 px-2 py-1.5 rounded-[8px] hover:bg-[#F5F7FA] text-xs"
                                >
                                  <span className="truncate font-medium text-[#111827]">
                                    {prod.name}
                                  </span>
                                  <span className="font-mono text-[10px] text-[#64748B] shrink-0">
                                    {prod.skuPrefix}
                                  </span>
                                </Link>
                              ))}
                            </div>
                          </div>
                        )}
                      </>
                    )}
                  </div>
                )}
              </div>

              {/* Dev Role Simulator (Dev / Preview Demo Mode Only) */}
              {authStatus === 'dev_fixture_preview' && (
                <label className="flex items-center gap-1.5 text-[11px] font-medium">
                  <span className="hidden xl:inline text-[#64748B]">Role:</span>
                  <select
                    aria-label="Switch Admin Role (Development Simulator)"
                    value={session.role}
                    onChange={(e) => switchDevRole(e.target.value as AdminRole)}
                    className="min-h-[38px] max-w-[78px] sm:max-w-none px-1.5 sm:px-2.5 py-1.5 bg-white border border-[#E2E8F0] hover:border-[#CBD5E1] rounded-[8px] text-[10px] sm:text-[11px] font-mono font-semibold text-[#111827] focus:outline-none focus:border-[#0A84FF] cursor-pointer"
                  >
                    {(Object.keys(ROLE_LABELS) as AdminRole[]).map((roleKey) => (
                      <option key={roleKey} value={roleKey}>
                        {roleKey}
                      </option>
                    ))}
                  </select>
                </label>
              )}

              {/* Compact Admin Header Theme Toggle (Light / Dark quick switch; System in Settings) */}
              <HeaderThemeToggle />

              {/* Notifications Dropdown (Derived Strictly From Real Loaded Records) */}
              <div ref={notifWrapRef} className="relative">
                <button
                  type="button"
                  onClick={() => {
                    setNotifOpen((o) => !o);
                    setProfileOpen(false);
                  }}
                  aria-label={`Operations alerts (${notifications.total})`}
                  aria-expanded={notifOpen}
                  className="relative min-w-[44px] min-h-[44px] lg:min-w-[38px] lg:min-h-[38px] flex items-center justify-center bg-white border border-[#E2E8F0] hover:border-[#0A84FF] text-[#111827] hover:text-[#0A84FF] rounded-[10px] transition-colors cursor-pointer"
                >
                  <Bell className="w-4 h-4" />
                  {notifications.total > 0 && (usingDevFixtures || (!loadingLiveModules && !liveSyncError)) && (
                    <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 bg-[#DC2626] text-white font-mono text-[10px] font-bold flex items-center justify-center rounded-full ring-2 ring-white">
                      {notifications.total}
                    </span>
                  )}
                </button>

                {notifOpen && (
                  <div
                    role="region"
                    aria-label="Operations queue alerts"
                    className="absolute right-0 mt-2 w-76 bg-white border border-[#E2E8F0] rounded-[12px] p-4 shadow-xl z-50 space-y-3"
                  >
                    <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-2">
                      <span className="text-xs font-bold text-[#111827]">Operations Queue</span>
                      <button
                        type="button"
                        onClick={() => setNotifOpen(false)}
                        className="text-[11px] font-medium text-[#64748B] hover:text-[#111827] cursor-pointer"
                      >
                        Close
                      </button>
                    </div>
                    {!usingDevFixtures &&
                    loadingLiveModules &&
                    notifications.total === 0 ? (
                      <p className="text-xs text-[#64748B]">Loading live operations counters…</p>
                    ) : (
                      <div className="space-y-2">
                        {hasPermission('orders:read') && (
                          <Link
                            to="/orders"
                            onClick={() => setNotifOpen(false)}
                            className="flex items-center justify-between text-xs text-[#111827] hover:text-[#0A84FF] py-1"
                          >
                            <span>Pending Order Confirmations</span>
                            <strong className="font-mono tabular-nums">
                              {notifications.pendingOrdersCount}
                            </strong>
                          </Link>
                        )}
                        {(hasPermission('inventory:read') || hasPermission('products:read')) && (
                          <Link
                            to="/inventory"
                            onClick={() => setNotifOpen(false)}
                            className="flex items-center justify-between text-xs text-[#111827] hover:text-[#0A84FF] py-1"
                          >
                            <span>Low / Out-of-Stock Variants</span>
                            <strong className="font-mono tabular-nums text-[#D97706]">
                              {notifications.lowStockCount}
                            </strong>
                          </Link>
                        )}
                        {hasPermission('returns:read') && (
                          <Link
                            to="/returns"
                            onClick={() => setNotifOpen(false)}
                            className="flex items-center justify-between text-xs text-[#111827] hover:text-[#0A84FF] py-1"
                          >
                            <span>Pending Returns / Exchanges</span>
                            <strong className="font-mono tabular-nums">
                              {notifications.pendingReturnsCount}
                            </strong>
                          </Link>
                        )}
                        {hasPermission('shipping:read') && (
                          <Link
                            to="/shipping"
                            onClick={() => setNotifOpen(false)}
                            className="flex items-center justify-between text-xs text-[#111827] hover:text-[#0A84FF] py-1"
                          >
                            <span>Shipments Awaiting Manifest / RTO</span>
                            <strong className="font-mono tabular-nums text-[#D97706]">
                              {notifications.shippingAttentionCount}
                            </strong>
                          </Link>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Admin Profile & Role Dropdown */}
              <div ref={profileWrapRef} className="relative">
                <button
                  type="button"
                  onClick={() => {
                    setProfileOpen((o) => !o);
                    setNotifOpen(false);
                  }}
                  aria-label="Open admin profile menu"
                  aria-expanded={profileOpen}
                  className="flex items-center gap-2 min-h-[44px] lg:min-h-[38px] pl-1.5 pr-2.5 py-1 bg-white border border-[#E2E8F0] hover:border-[#CBD5E1] rounded-[10px] transition-colors cursor-pointer"
                >
                  <span className="w-7 h-7 rounded-[8px] bg-[#101820] text-white font-mono text-[11px] font-bold flex items-center justify-center shrink-0">
                    {initialsOf(session.name)}
                  </span>
                  <span className="hidden sm:block text-left leading-tight max-w-[140px]">
                    <span className="block text-xs font-semibold text-[#111827] truncate">
                      {session.name.replace(/\s*\(.*?\)/g, '').trim()}
                    </span>
                    <span className="block text-[10px] font-mono text-[#64748B] uppercase">
                      {session.role}
                    </span>
                  </span>
                  <ChevronDown className="w-3.5 h-3.5 text-[#64748B] hidden sm:block" />
                </button>

                {profileOpen && (
                  <div
                    role="menu"
                    aria-label="Admin profile options"
                    className="absolute right-0 mt-2 w-64 bg-white border border-[#E2E8F0] rounded-[12px] p-3 shadow-xl z-50 space-y-2.5"
                  >
                    <div className="pb-2.5 border-b border-[#E2E8F0] space-y-0.5">
                      <p className="text-xs font-bold text-[#111827] truncate">{session.name}</p>
                      <p className="text-[11px] text-[#64748B] truncate">
                        {session.email || 'Unauthenticated session'}
                      </p>
                      <span className="inline-flex items-center gap-1 mt-1 px-2 py-0.5 rounded-full bg-[#0A84FF]/10 text-[#0A84FF] font-mono text-[10px] font-semibold uppercase">
                        <UserCheck className="w-3 h-3" /> {ROLE_LABELS[session.role]}
                      </span>
                    </div>

                    {authStatus !== 'authenticated' && (
                      <Link
                        to="/login"
                        onClick={() => setProfileOpen(false)}
                        className="block w-full text-left px-2.5 py-2 rounded-[8px] text-xs font-medium text-[#111827] hover:bg-[#F5F7FA] hover:text-[#0A84FF]"
                      >
                        Sign in to Live Admin Backend
                      </Link>
                    )}

                    {V1_ADMIN_SCOPE.enableBrowserSettingsCrud && hasPermission('settings:read') && (
                      <Link
                        to="/settings"
                        onClick={() => setProfileOpen(false)}
                        className="block w-full text-left px-2.5 py-2 rounded-[8px] text-xs font-medium text-[#111827] hover:bg-[#F5F7FA] hover:text-[#0A84FF]"
                      >
                        Store Settings
                      </Link>
                    )}

                    <button
                      type="button"
                      disabled={isSigningOut}
                      onClick={handleSignOut}
                      className="w-full flex items-center gap-2 px-2.5 py-2 rounded-[8px] text-xs font-semibold text-[#DC2626] hover:bg-[#DC2626]/10 disabled:opacity-50 cursor-pointer"
                    >
                      <LogOut className="w-3.5 h-3.5" /> {isSigningOut ? 'Signing out...' : 'Sign out'}
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        </header>

        {/* Active Page Canvas */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto">
          {signOutError && (
            <div
              role="alert"
              className="mb-4 rounded-[10px] border border-red-200 border-l-4 border-l-red-600 bg-red-50 px-4 py-3 text-xs text-red-800 flex items-center justify-between gap-3"
            >
              <span>{signOutError}</span>
              <button
                type="button"
                onClick={clearSignOutError}
                className="font-mono text-[10px] uppercase font-semibold text-red-700 hover:text-red-900 cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          )}
          {children}
        </main>
      </div>
    </div>
  );
}
