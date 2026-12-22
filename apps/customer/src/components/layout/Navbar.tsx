import { FormEvent, KeyboardEvent, useEffect, useRef, useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { Heart, Menu, Search, ShoppingBag, User, X } from 'lucide-react';
import { PredictiveSearchDropdown } from '@/components/catalog/PredictiveSearchDropdown';
import { VideyaLogo } from '@/components/common/VideyaLogo';
import { SecondaryNavigationMenu } from '@/components/layout/SecondaryNavigationMenu';
import { useStorefront } from '@/context/StorefrontContext';
import { useTheme } from '@/context/ThemeContext';
import { saveRecentSearch } from '@/services/catalogService';

interface NavItem {
  label: string;
  to: string;
}

const PRIMARY_NAV_ITEMS: NavItem[] = [
  { label: 'New Drops', to: '/collections/new-drops' },
  { label: 'Tailoring', to: '/collections/tailoring' },
  { label: 'Streetwear', to: '/collections/streetwear' },
  { label: 'Deals', to: '/collections/deals' },
  { label: 'Lookbook', to: '/lookbook' },
];

export function Navbar() {
  const [overCover, setOverCover] = useState(() => {
    if (typeof window === 'undefined') return false;
    return window.location.pathname === '/' || window.location.pathname === '/men';
  });
  useEffect(() => {
    const update = () => {
      const cover = document.querySelector('.campaign');
      setOverCover(Boolean(cover && cover.getBoundingClientRect().bottom > 78));
    };
    const observer = new MutationObserver(update);
    const content = document.querySelector('header')?.nextElementSibling;
    if (content) observer.observe(content, {childList:true});
    window.addEventListener('scroll', update, {passive:true});
    window.addEventListener('resize', update);
    update();
    return () => {
      observer.disconnect();
      window.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
    };
  }, []);
  const navigate = useNavigate();
  const { cartCount, wishlistIds, openDrawer } = useStorefront();
  const { resolvedTheme } = useTheme();
  const [searchQuery, setSearchQuery] = useState('');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const isHeaderLight = resolvedTheme === 'light' && !(overCover && !mobileSearchOpen);
  const [desktopSearchFocused, setDesktopSearchFocused] = useState(false);
  const mobileTrigger = useRef<HTMLButtonElement>(null);
  const mobilePanel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!mobileSearchOpen) return;
    const wide = window.matchMedia('(min-width: 64rem)');
    const close = () => setMobileSearchOpen(false);
    const outside = (e: PointerEvent) => {
      if (e.target instanceof Node && !mobilePanel.current?.contains(e.target) &&
          !mobileTrigger.current?.contains(e.target)) close();
    };
    mobilePanel.current?.querySelector('input')?.focus({ preventScroll: true });
    wide.addEventListener('change', close);
    document.addEventListener('pointerdown', outside);
    return () => {
      wide.removeEventListener('change', close);
      document.removeEventListener('pointerdown', outside);
    };
  }, [mobileSearchOpen]);
  const [bagPulse, setBagPulse] = useState(false);
  const prevCartCountRef = useRef(cartCount);
  const desktopSearchContainerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!desktopSearchFocused) return;
    const onDocClick = (e: MouseEvent) => {
      if (
        desktopSearchContainerRef.current &&
        !desktopSearchContainerRef.current.contains(e.target as Node)
      ) {
        setDesktopSearchFocused(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [desktopSearchFocused]);

  useEffect(() => {
    if (cartCount !== prevCartCountRef.current) {
      prevCartCountRef.current = cartCount;
      setBagPulse(true);
      const t = window.setTimeout(() => setBagPulse(false), 450);
      return () => window.clearTimeout(t);
    }
  }, [cartCount]);

  const handleSearchSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = searchQuery.trim();
    if (trimmed) {
      saveRecentSearch(trimmed);
    }
    setMobileMenuOpen(false);
    setMobileSearchOpen(false);
    setDesktopSearchFocused(false);
    if (trimmed) {
      navigate(`/collections/all?q=${encodeURIComponent(trimmed)}`);
    } else {
      navigate('/collections/all');
    }
  };

  const handleSearchKeys = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.nativeEvent.isComposing) return;
    const input = e.currentTarget.querySelector('input');
    if (e.key === 'Escape') {
      e.preventDefault();
      if (e.currentTarget === mobilePanel.current) {
        setMobileSearchOpen(false);
        mobileTrigger.current?.focus();
      } else {
        input?.focus();
        setDesktopSearchFocused(false);
      }
      return;
    }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    const items = Array.from(e.currentTarget.querySelectorAll<HTMLElement>(
      '[role="region"] a[href], [role="region"] button:enabled'
    ));
    if (!items.length) {
      if (e.currentTarget === desktopSearchContainerRef.current) setDesktopSearchFocused(true);
      return;
    }
    e.preventDefault();
    const next = items.indexOf(document.activeElement as HTMLElement) + (e.key === 'ArrowDown' ? 1 : -1);
    (items[next] ?? input)?.focus();
  };

  return (
    <header data-cover={overCover && !mobileSearchOpen} className="vd-header vd-glass-nav sticky top-0 z-40 w-full bg-white/95 backdrop-blur-md border-b border-[var(--border-subtle)] transition-shadow">
      {/* Primary Header Bar */}
      <div className="max-w-[1440px] mx-auto px-3 sm:px-6 xl:px-10 h-14 sm:h-16 flex items-center justify-between gap-2 sm:gap-4">
        {/* Left: Mobile Menu + Brand Emblem & Wordmark */}
        <div className="flex items-center gap-1.5 sm:gap-3 min-w-0">
          <button
            type="button"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            className="lg:hidden min-w-[44px] min-h-[44px] -ml-1.5 flex items-center justify-center rounded-full text-[var(--color-deep-blue)] hover:bg-[var(--color-ice-blue)]/50 hover:text-[var(--color-fuchsia)] active:scale-95 transition-all cursor-pointer"
            aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileMenuOpen}
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>

          <Link
            to="/"
            className="flex items-center group py-1 min-h-[44px] min-w-0"
            aria-label="VIDEYA Home"
          >
            <VideyaLogo variant="header" surface={isHeaderLight ? 'light' : 'dark'} />
          </Link>
        </div>

        {/* Center: Primary Navigation Links (Deep Blue text, Fuchsia active indicator) */}
        <nav className="hidden lg:flex items-center gap-7" aria-label="Main navigation">
          {PRIMARY_NAV_ITEMS.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              className={({ isActive }) =>
                `relative py-1.5 text-xs font-mono uppercase tracking-[0.16em] transition-colors ${
                  isActive
                    ? 'text-[var(--color-fuchsia)] font-semibold'
                    : 'text-[var(--color-deep-blue)] hover:text-[var(--color-fuchsia)]'
                }`
              }
            >
              {({ isActive }) => (
                <>
                  {item.label}
                  {isActive && (
                    <span className="absolute left-0 right-0 -bottom-0.5 h-[2px] rounded-full bg-[var(--color-fuchsia)]" />
                  )}
                </>
              )}
            </NavLink>
          ))}
        </nav>

        {/* Right: Desktop Predictive Search + Account, Wishlist, and Tactile Bag Pill CTA */}
        <div className="flex items-center gap-1 sm:gap-3 shrink-0">
          <div ref={desktopSearchContainerRef}
            onKeyDown={handleSearchKeys}
            onBlur={e => {
              if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) setDesktopSearchFocused(false);
            }} className="hidden lg:block relative">
            <form
              onSubmit={handleSearchSubmit}
              className="vd-glass-search flex items-center border border-[var(--border-subtle)] bg-[var(--color-ice-blue)]/40 rounded-full px-1 focus-within:border-[var(--color-fuchsia)] focus-within:bg-white focus-within:shadow-xs transition-all"
              role="search"
            >
              <Search className="w-3.5 h-3.5 ml-2.5 text-[var(--color-deep-blue)] shrink-0" />
              <input
                type="search"
                value={searchQuery}
                onFocus={() => setDesktopSearchFocused(true)}
                onClick={() => setDesktopSearchFocused(true)}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setDesktopSearchFocused(true);
                }}
                placeholder="Search silhouettes, wool..."
                aria-label="Search VIDEYA catalog"
                aria-expanded={desktopSearchFocused}
                className="w-44 xl:w-60 px-2.5 py-2 text-xs bg-transparent text-[var(--color-deep-blue)] placeholder:text-[var(--ink-muted)] focus:outline-none"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    desktopSearchContainerRef.current?.querySelector('input')?.focus();
                  }}
                  aria-label="Clear search query"
                  className="p-1 mr-1 text-[var(--ink-muted)] hover:text-[var(--color-fuchsia)] cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </form>

            <PredictiveSearchDropdown
              query={searchQuery}
              open={desktopSearchFocused}
              activeIndex={-1}
              onPickQueryText={(picked) => {
                setSearchQuery(picked);
                saveRecentSearch(picked);
                desktopSearchContainerRef.current?.querySelector('input')?.focus();
              }}
              onSelectDestination={(executed) => {
                if (executed) saveRecentSearch(executed);
                setDesktopSearchFocused(false);
              }}
              className="vd-glass-popover absolute right-0 top-full mt-2 w-[380px] z-50"
            />
          </div>

          <button
            type="button"
            onClick={() => setMobileSearchOpen((prev) => !prev)}
            className="lg:hidden min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full text-[var(--color-deep-blue)] hover:bg-[var(--color-ice-blue)]/50 hover:text-[var(--color-fuchsia)] active:scale-95 transition-all cursor-pointer"
            ref={mobileTrigger} aria-label="Toggle search"
            aria-expanded={mobileSearchOpen}
          >
            <Search className="w-[18px] h-[18px]" />
          </button>

          <button
            type="button"
            onClick={() => openDrawer('account')}
            className="hidden lg:inline-flex min-w-[44px] min-h-[44px] items-center justify-center rounded-full text-[var(--color-deep-blue)] hover:bg-[var(--color-ice-blue)]/50 hover:text-[var(--color-fuchsia)] active:scale-95 transition-all cursor-pointer"
            aria-label="Account"
            title="Account"
          >
            <User className="w-[18px] h-[18px]" />
          </button>

          <button
            type="button"
            onClick={() => openDrawer('wishlist')}
            className="hidden lg:inline-flex relative min-w-[44px] min-h-[44px] items-center justify-center rounded-full text-[var(--color-deep-blue)] hover:bg-[var(--color-ice-blue)]/50 hover:text-[var(--color-fuchsia)] active:scale-95 transition-all cursor-pointer"
            aria-label={`Wishlist (${wishlistIds.length} items)`}
            title="Wishlist"
          >
            <Heart
              className={`w-[18px] h-[18px] transition-transform ${
                wishlistIds.length > 0 ? 'text-[var(--color-fuchsia)] fill-current scale-105' : ''
              }`}
            />
            {wishlistIds.length > 0 && (
              <span className="absolute top-1 right-0.5 min-w-[16px] h-[16px] px-1 bg-[var(--color-fuchsia)] text-white text-[9px] font-mono font-bold flex items-center justify-center rounded-full">
                {wishlistIds.length}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => openDrawer('cart')}
            className={`relative flex items-center gap-1.5 min-h-[44px] px-3.5 sm:px-4 py-2 bg-[var(--color-fuchsia)] hover:bg-[var(--color-deep-blue)] text-white rounded-full font-semibold shadow-sm whitespace-nowrap shrink-0 cursor-pointer active:scale-95 transition-all ${
              bagPulse ? 'animate-bag-bounce ring-2 ring-[var(--color-fuchsia)]/35' : ''
            }`}
            aria-label={`Shopping bag (${cartCount} items)`}
          >
            <ShoppingBag className="w-4 h-4 shrink-0" />
            <span className="font-mono text-[11px] tracking-[0.1em]">BAG ({cartCount})</span>
          </button>
        </div>
      </div>

      {/* Smooth Mobile Search Expand + Live Suggestions */}
      {mobileSearchOpen && (
        <div ref={mobilePanel} onKeyDown={handleSearchKeys} className="lg:hidden max-h-[calc(100dvh-9rem)] overflow-y-auto border-t border-[var(--border-subtle)] bg-[var(--color-ice-blue)]/80 backdrop-blur-md px-3.5 py-3 space-y-2.5 animate-sheet-up">
          <form onSubmit={handleSearchSubmit} className="flex items-center gap-2">
            <div className="vd-glass-search flex-1 min-w-0 flex items-center bg-white border border-[var(--border-strong)] rounded-full px-3 focus-within:border-[var(--color-fuchsia)]">
              <Search className="w-4 h-4 text-[var(--color-deep-blue)] shrink-0" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search tailoring, blazers, wool..."
                aria-label="Search garments"
                className="w-full px-2.5 py-2.5 text-sm bg-transparent text-[var(--color-deep-blue)] focus:outline-none"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => { setSearchQuery(''); mobilePanel.current?.querySelector('input')?.focus(); }}
                  aria-label="Clear mobile search"
                  className="p-1 text-[var(--ink-muted)] hover:text-[var(--color-fuchsia)] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
            <button
              type="submit"
              className="min-h-[44px] px-5 bg-[var(--color-fuchsia)] hover:bg-[var(--color-deep-blue)] text-white text-xs font-mono font-semibold uppercase tracking-[0.14em] rounded-full active:scale-95 transition-all cursor-pointer"
            >
              Go
            </button>
          </form>

          {searchQuery.trim().length > 0 && (
            <PredictiveSearchDropdown
              query={searchQuery}
              open={true}
              className="vd-glass-popover"
              activeIndex={-1}
              onPickQueryText={(picked) => setSearchQuery(picked)}
              onSelectDestination={(executed) => {
                if (executed) saveRecentSearch(executed);
                setMobileSearchOpen(false);
              }}
            />
          )}
        </div>
      )}

      {/* Animated Slide-In Secondary Navigation Drawer */}
      <SecondaryNavigationMenu
        open={mobileMenuOpen}
        onClose={() => setMobileMenuOpen(false)}
      />
    </header>
  );
}
