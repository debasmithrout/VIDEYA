import { useDialogFocus } from '@/lib/useDialogFocus';
import { FormEvent, useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  ChevronRight,
  Compass,
  Heart,
  Home,
  LayoutGrid,
  Search,
  User,
  X,
} from 'lucide-react';
import { PredictiveSearchDropdown } from '@/components/catalog/PredictiveSearchDropdown';
import { useCustomerAuth } from '@/context/CustomerAuthContext';
import { useStorefront } from '@/context/StorefrontContext';
import { trackStorefrontEvent } from '@/lib/telemetry';
import { saveRecentSearch } from '@/services/catalogService';

const QUICK_SEARCH_SHORTCUTS = [
  { label: 'Blazers', query: 'blazer' },
  { label: 'Storm Trench', query: 'trench' },
  { label: 'Trousers', query: 'trouser' },
  { label: 'Hoodies', query: 'hoodie' },
  { label: 'Derby Footwear', query: 'derby' },
];

export function MobileBottomNav() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { isAuthenticated } = useCustomerAuth();
  const { activeDrawer, openDrawer, closeDrawer, wishlistIds } = useStorefront();

  const [searchOpen, setSearchOpen] = useState(false);
  const searchDialog = useDialogFocus(searchOpen);
  const [searchInput, setSearchInput] = useState('');

  useEffect(() => {
    if (!searchOpen) return;
    const wide = window.matchMedia('(min-width: 64rem)');
    const closeWide = () => { if (wide.matches) setSearchOpen(false); };
    wide.addEventListener('change', closeWide);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSearchOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      wide.removeEventListener('change', closeWide);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [searchOpen]);

  // Close search overlay automatically after route changes
  useEffect(() => {
    setSearchOpen(false);
  }, [pathname]);

  // Hide persistent mobile bottom dock on checkout or while active drawer covers screen so CTAs are never obscured
  const isCheckoutRoute = pathname.startsWith('/checkout');

  const isHomeActive = (pathname === '/' || pathname === '/men') && !searchOpen && !activeDrawer;
  const isShopActive =
    (pathname.startsWith('/collections') ||
      pathname === '/men-all-products' ||
      pathname.startsWith('/products/') ||
      pathname === '/lookbook') &&
    !searchOpen &&
    !activeDrawer;
  const isWishlistActive = activeDrawer === 'wishlist';
  const isAccountActive =
    activeDrawer === 'account' ||
    pathname.startsWith('/account') ||
    pathname === '/login' ||
    pathname === '/register' ||
    pathname === '/forgot-password';

  const handleTabNav = (tab: string, to: string) => {
    closeDrawer();
    setSearchOpen(false);
    trackStorefrontEvent({ name: 'mobile_nav_tab_clicked', payload: { tab, path: to } });
    navigate(to);
  };

  const handleAccountClick = () => {
    setSearchOpen(false);
    if (isAuthenticated) {
      closeDrawer();
      trackStorefrontEvent({
        name: 'mobile_nav_tab_clicked',
        payload: { tab: 'account', path: '/account' },
      });
      navigate('/account');
      return;
    }
    trackStorefrontEvent({
      name: 'mobile_nav_tab_clicked',
      payload: { tab: 'account_drawer', path: pathname },
    });
    openDrawer('account');
  };

  const handleWishlistClick = () => {
    setSearchOpen(false);
    trackStorefrontEvent({
      name: 'mobile_nav_tab_clicked',
      payload: { tab: 'wishlist', path: pathname },
    });
    openDrawer('wishlist');
  };

  const handleSearchClick = () => {
    closeDrawer();
    trackStorefrontEvent({
      name: 'mobile_nav_tab_clicked',
      payload: { tab: 'search', path: pathname },
    });
    setSearchOpen((prev) => !prev);
  };

  const handleSearchSubmit = (e: FormEvent) => {
    e.preventDefault();
    const q = searchInput.trim();
    if (q) saveRecentSearch(q);
    setSearchOpen(false);
    navigate(q ? `/collections/all?q=${encodeURIComponent(q)}` : '/collections/all');
  };

  return (
    <>
      {/* Dedicated Mobile Search Sheet */}
      {searchOpen && (
        <div
          ref={searchDialog}
          className="lg:hidden fixed inset-0 z-[85] flex flex-col justify-end"
          role="dialog"
          aria-modal="true"
          aria-label="Search VIDEYA catalog"
        >
          <div
            className="fixed inset-0 bg-[var(--color-deep-blue)]/60 backdrop-blur-xs"
            onClick={() => setSearchOpen(false)}
          />

          <div className="vd-glass-modal max-h-[100dvh] overflow-y-auto overscroll-contain relative z-10 bg-white border-t-2 border-[var(--color-fuchsia)] rounded-t-2xl p-5 pb-[calc(1.5rem+env(safe-area-inset-bottom))] space-y-4 deck-elevation animate-sheet-up">
            <div className="flex items-center justify-between">
              <p className="eyebrow-label text-[var(--color-fuchsia)] font-semibold">
                SEARCH VIDEYA ARCHIVE
              </p>
              <button
                type="button"
                onClick={() => setSearchOpen(false)}
                aria-label="Close search"
                className="min-w-[44px] min-h-[44px] -mr-2 flex items-center justify-center rounded-full text-[var(--color-deep-blue)] hover:bg-[var(--color-ice-blue)]/50 hover:text-[var(--color-fuchsia)] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSearchSubmit} className="flex items-center gap-2">
              <div className="vd-glass-search min-w-0 flex-1 flex items-center border border-[var(--border-strong)] bg-[var(--color-ice-blue)]/30 rounded-full px-3.5 focus-within:border-[var(--color-fuchsia)] focus-within:bg-white">
                <Search className="w-4 h-4 text-[var(--color-deep-blue)] shrink-0" />
                <input
                  type="search"
                  data-dialog-focus=""
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder="Search blazers, wool, trousers, derbies..."
                  aria-label="Search VIDEYA garments"
                  className="w-full px-2.5 py-2.5 text-sm bg-transparent text-[var(--color-deep-blue)] placeholder:text-[var(--ink-muted)] focus:outline-none"
                />
                {searchInput && (
                  <button
                    type="button"
                    onClick={() => { setSearchInput(''); searchDialog.current?.querySelector('input')?.focus(); }}
                    aria-label="Clear mobile sheet search"
                    className="p-1 text-[var(--ink-muted)] hover:text-[var(--color-fuchsia)] cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>
              <button
                type="submit"
                className="min-h-[44px] px-5 bg-[var(--color-fuchsia)] hover:bg-[var(--color-deep-blue)] text-white font-mono text-xs font-semibold uppercase tracking-[0.14em] rounded-full active:scale-95 cursor-pointer transition-all"
              >
                Search
              </button>
            </form>

            <PredictiveSearchDropdown
              query={searchInput}
              open={true}
              activeIndex={-1}
              onPickQueryText={(picked) => setSearchInput(picked)}
              onSelectDestination={(executed) => {
                if (executed) saveRecentSearch(executed);
                setSearchOpen(false);
              }}
            />

            <div className="space-y-2 hidden">
              <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--ink-muted)]">
                Quick Search
              </p>
              <div className="flex flex-wrap gap-2">
                {QUICK_SEARCH_SHORTCUTS.map((item) => (
                  <button
                    key={item.query}
                    type="button"
                    onClick={() => {
                      setSearchOpen(false);
                      navigate(`/collections/all?q=${encodeURIComponent(item.query)}`);
                    }}
                    className="min-h-[38px] px-3.5 py-1.5 bg-[var(--color-ice-blue)]/55 hover:bg-[var(--color-deep-blue)] hover:text-white text-[var(--color-deep-blue)] font-mono text-[11px] uppercase rounded-full active:scale-95 transition-all cursor-pointer"
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="pt-2 border-t border-[var(--border-subtle)] flex items-center justify-between text-xs font-mono uppercase">
              <Link
                to="/lookbook"
                onClick={() => setSearchOpen(false)}
                className="inline-flex items-center gap-1.5 text-[var(--color-deep-blue)] hover:text-[var(--color-fuchsia)]"
              >
                <Compass className="w-3.5 h-3.5" /> 3D Lookbook <ChevronRight className="w-3.5 h-3.5" />
              </Link>
              <Link
                to="/collections/deals"
                onClick={() => setSearchOpen(false)}
                className="inline-flex items-center gap-1 text-[var(--color-fuchsia)] font-semibold"
              >
                Archive Deals <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          </div>
        </div>
      )}

      {/* Persistent Visible Primary Mobile Bottom Navigation (< lg only; hidden on /checkout) */}
      {!isCheckoutRoute && (
        <nav
          aria-label="Primary mobile navigation"
          data-testid="mobile-bottom-nav"
          className="vd-glass-dock lg:hidden fixed bottom-0 inset-x-0 z-40 bg-white/95 backdrop-blur-md border-t border-[var(--border-strong)] pb-[env(safe-area-inset-bottom)] shadow-[0_-10px_28px_-12px_rgba(19,67,113,0.22)]"
        >
        <div className="grid grid-cols-5 h-16 max-w-lg mx-auto">
          {/* 1. Home */}
          <button
            type="button"
            onClick={() => handleTabNav('home', '/')}
            aria-current={isHomeActive ? 'page' : undefined}
            className={`relative flex flex-col items-center justify-center gap-1 px-1 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--color-fuchsia)] ${
              isHomeActive
                ? 'text-[var(--color-fuchsia)] font-semibold'
                : 'text-[var(--color-deep-blue)] hover:text-[var(--color-fuchsia)]'
            }`}
          >
            {isHomeActive && (
              <span className="absolute top-0 inset-x-3 h-[2.5px] bg-[var(--color-fuchsia)]" />
            )}
            <Home className="w-4 h-4 shrink-0" />
            <span className="font-mono text-[10px] uppercase tracking-[0.08em] leading-none">
              Home
            </span>
          </button>

          {/* 2. Shop / Collections */}
          <button
            type="button"
            onClick={() => handleTabNav('shop', '/collections/all')}
            aria-current={isShopActive ? 'page' : undefined}
            className={`relative flex flex-col items-center justify-center gap-1 px-1 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--color-fuchsia)] ${
              isShopActive
                ? 'text-[var(--color-fuchsia)] font-semibold'
                : 'text-[var(--color-deep-blue)] hover:text-[var(--color-fuchsia)]'
            }`}
          >
            {isShopActive && (
              <span className="absolute top-0 inset-x-3 h-[2.5px] bg-[var(--color-fuchsia)]" />
            )}
            <LayoutGrid className="w-4 h-4 shrink-0" />
            <span className="font-mono text-[10px] uppercase tracking-[0.08em] leading-none">
              Shop
            </span>
          </button>

          {/* 3. Search */}
          <button
            type="button"
            onClick={e => { e.currentTarget.focus({ preventScroll: true }); handleSearchClick(); }}
            aria-expanded={searchOpen}
            className={`relative flex flex-col items-center justify-center gap-1 px-1 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--color-fuchsia)] ${
              searchOpen
                ? 'text-[var(--color-fuchsia)] font-semibold'
                : 'text-[var(--color-deep-blue)] hover:text-[var(--color-fuchsia)]'
            }`}
          >
            {searchOpen && (
              <span className="absolute top-0 inset-x-3 h-[2.5px] bg-[var(--color-fuchsia)]" />
            )}
            <Search className="w-4 h-4 shrink-0" />
            <span className="font-mono text-[10px] uppercase tracking-[0.08em] leading-none">
              Search
            </span>
          </button>

          {/* 4. Wishlist */}
          <button
            type="button"
            onClick={handleWishlistClick}
            aria-label={`Wishlist (${wishlistIds.length} saved items)`}
            aria-expanded={isWishlistActive}
            className={`relative flex flex-col items-center justify-center gap-1 px-1 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--color-fuchsia)] ${
              isWishlistActive
                ? 'text-[var(--color-fuchsia)] font-semibold'
                : 'text-[var(--color-deep-blue)] hover:text-[var(--color-fuchsia)]'
            }`}
          >
            {isWishlistActive && (
              <span className="absolute top-0 inset-x-3 h-[2.5px] bg-[var(--color-fuchsia)]" />
            )}
            <span className="relative inline-flex">
              <Heart className={`w-4 h-4 shrink-0 ${wishlistIds.length > 0 ? 'fill-current text-[var(--color-fuchsia)]' : ''}`} />
              {wishlistIds.length > 0 && (
                <span className="absolute -top-1.5 -right-2 min-w-[14px] h-[14px] px-0.5 bg-[var(--color-fuchsia)] text-white text-[8px] font-mono font-bold flex items-center justify-center">
                  {wishlistIds.length}
                </span>
              )}
            </span>
            <span className="font-mono text-[10px] uppercase tracking-[0.08em] leading-none">
              Wishlist
            </span>
          </button>

          {/* 5. Account */}
          <button
            type="button"
            onClick={handleAccountClick}
            aria-current={isAccountActive && !activeDrawer ? 'page' : undefined}
            className={`relative flex flex-col items-center justify-center gap-1 px-1 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--color-fuchsia)] ${
              isAccountActive
                ? 'text-[var(--color-fuchsia)] font-semibold'
                : 'text-[var(--color-deep-blue)] hover:text-[var(--color-fuchsia)]'
            }`}
          >
            {isAccountActive && (
              <span className="absolute top-0 inset-x-3 h-[2.5px] bg-[var(--color-fuchsia)]" />
            )}
            <User className="w-4 h-4 shrink-0" />
            <span className="font-mono text-[10px] uppercase tracking-[0.08em] leading-none">
              {isAuthenticated ? 'Profile' : 'Account'}
            </span>
          </button>
        </div>
      </nav>
      )}
    </>
  );
}
