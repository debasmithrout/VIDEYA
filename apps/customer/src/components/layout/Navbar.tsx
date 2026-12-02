import { FormEvent, useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { Heart, Menu, Search, ShoppingBag, User, X } from 'lucide-react';
import { VideyaLogo } from '@/components/common/VideyaLogo';
import { useStorefront } from '@/context/StorefrontContext';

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
  const navigate = useNavigate();
  const { cartCount, wishlistIds, openDrawer } = useStorefront();
  const [searchQuery, setSearchQuery] = useState('');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);

  const handleSearchSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = searchQuery.trim();
    setMobileMenuOpen(false);
    setMobileSearchOpen(false);
    if (trimmed) {
      navigate(`/collections/all?q=${encodeURIComponent(trimmed)}`);
    } else {
      navigate('/collections/all');
    }
  };

  return (
    <header className="sticky top-0 z-40 w-full bg-white/95 backdrop-blur-md border-b border-[var(--border-subtle)]">
      {/* Top Promotional Sale Banner */}
      <div className="bg-gradient-to-r from-[#134371] via-[#1B5EA0] to-[#134371] text-white border-b-2 border-[var(--color-fuchsia)]">
        <div className="max-w-[1440px] mx-auto px-3 sm:px-6 lg:px-10 py-1.5 min-h-[36px] flex flex-wrap items-center justify-center sm:justify-between gap-2 text-[10px] sm:text-[11px] font-mono tracking-[0.14em] uppercase">
          <div className="flex items-center justify-center gap-2 sm:gap-2.5 text-center">
            <span className="px-2 py-0.5 bg-[var(--color-fuchsia)] text-white font-bold tracking-[0.14em] rounded-sharp shrink-0">
              LIMITED TIME OFFER
            </span>
            <span className="font-semibold text-white">
              UP TO 30% OFF SELECTED STYLES
            </span>
          </div>
          <Link
            to="/collections/deals"
            className="inline-flex items-center gap-1 px-2.5 py-0.5 bg-[var(--color-fuchsia)] hover:bg-white text-white hover:text-[var(--color-deep-blue)] font-bold tracking-[0.14em] rounded-sharp transition-colors shrink-0"
          >
            SHOP NOW →
          </Link>
        </div>
      </div>

      {/* Primary Header Bar */}
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 h-16 flex items-center justify-between gap-4">
        {/* Left: Mobile Menu + Brand Emblem & Wordmark */}
        <div className="flex items-center gap-2 sm:gap-3 min-w-0">
          <button
            type="button"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            className="lg:hidden p-1.5 -ml-1.5 text-[var(--color-deep-blue)] hover:text-[var(--color-fuchsia)] transition-colors"
            aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileMenuOpen}
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>

          <Link
            to="/"
            className="flex items-center group"
            aria-label="VIDEYA Home"
          >
            <VideyaLogo variant="header" surface="light" />
          </Link>
        </div>

        {/* Center: Primary Navigation Links (Deep Blue text, Fuchsia active indicator) */}
        <nav className="hidden lg:flex items-center gap-7" aria-label="Main navigation">
          {PRIMARY_NAV_ITEMS.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              className={({ isActive }) =>
                `relative py-1 text-xs font-mono uppercase tracking-[0.16em] transition-colors ${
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
                    <span className="absolute left-0 right-0 -bottom-0.5 h-[2px] bg-[var(--color-fuchsia)]" />
                  )}
                </>
              )}
            </NavLink>
          ))}
        </nav>

        {/* Right: Search + Account, Wishlist, Primary Cart CTA */}
        <div className="flex items-center gap-1 sm:gap-3.5 shrink-0">
          <form
            onSubmit={handleSearchSubmit}
            className="hidden md:flex items-center border border-[var(--border-subtle)] bg-[var(--color-ice-blue)]/45 rounded-arch focus-within:border-[var(--color-fuchsia)] focus-within:bg-white transition-colors"
            role="search"
          >
            <Search className="w-3.5 h-3.5 ml-2.5 text-[var(--color-deep-blue)]" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search silhouettes, wool..."
              aria-label="Search VIDEYA catalog"
              className="w-40 xl:w-56 px-2.5 py-1.5 text-xs bg-transparent text-[var(--color-deep-blue)] placeholder:text-[var(--ink-muted)] focus:outline-none"
            />
          </form>

          <button
            type="button"
            onClick={() => setMobileSearchOpen((prev) => !prev)}
            className="md:hidden p-1.5 sm:p-2 text-[var(--color-deep-blue)] hover:text-[var(--color-fuchsia)] transition-colors"
            aria-label="Toggle search"
          >
            <Search className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => openDrawer('account')}
            className="p-1.5 sm:p-2 text-[var(--color-deep-blue)] hover:text-[var(--color-fuchsia)] transition-colors"
            aria-label="Account"
            title="Account"
          >
            <User className="w-[18px] h-[18px]" />
          </button>

          <button
            type="button"
            onClick={() => openDrawer('wishlist')}
            className="relative p-1.5 sm:p-2 text-[var(--color-deep-blue)] hover:text-[var(--color-fuchsia)] transition-colors"
            aria-label={`Wishlist (${wishlistIds.length} items)`}
            title="Wishlist"
          >
            <Heart
              className={`w-[18px] h-[18px] ${wishlistIds.length > 0 ? 'text-[var(--color-fuchsia)] fill-current' : ''}`}
            />
            {wishlistIds.length > 0 && (
              <span className="absolute top-1 right-0.5 min-w-[15px] h-[15px] px-1 bg-[var(--color-fuchsia)] text-white text-[9px] font-mono font-bold flex items-center justify-center rounded-none">
                {wishlistIds.length}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => openDrawer('cart')}
            className="relative flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 bg-[var(--color-fuchsia)] hover:bg-[var(--color-deep-blue)] text-white transition-colors rounded-arch font-semibold shadow-xs whitespace-nowrap shrink-0"
            aria-label={`Shopping bag (${cartCount} items)`}
          >
            <ShoppingBag className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
            <span className="font-mono text-[10px] sm:text-[11px] tracking-[0.1em]">BAG ({cartCount})</span>
          </button>
        </div>
      </div>

      {/* Mobile Search Expand */}
      {mobileSearchOpen && (
        <div className="md:hidden border-t border-[var(--border-subtle)] bg-[var(--color-ice-blue)] px-4 py-3">
          <form onSubmit={handleSearchSubmit} className="flex items-center gap-2">
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search tailoring, blazers, dresses..."
              className="flex-1 px-3 py-2 text-xs bg-white text-[var(--color-deep-blue)] border border-[var(--border-strong)] rounded-arch focus:outline-none focus:border-[var(--color-fuchsia)]"
            />
            <button
              type="submit"
              className="px-4 py-2 bg-[var(--color-fuchsia)] hover:bg-[var(--color-deep-blue)] text-white text-xs font-mono font-semibold uppercase tracking-[0.14em] rounded-arch transition-colors"
            >
              Go
            </button>
          </form>
        </div>
      )}

      {/* Mobile Navigation Drawer */}
      {mobileMenuOpen && (
        <nav
          className="lg:hidden border-t border-[var(--border-subtle)] bg-[var(--color-ice-blue)] px-4 py-4 space-y-1"
          aria-label="Mobile navigation"
        >
          <div className="flex items-center justify-between pb-3 mb-2 border-b border-[var(--border-subtle)]">
            <VideyaLogo variant="header" surface="light" />
          </div>
          {PRIMARY_NAV_ITEMS.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              onClick={() => setMobileMenuOpen(false)}
              className={({ isActive }) =>
                `block py-2.5 px-2 text-xs font-mono uppercase tracking-[0.16em] border-b border-[var(--border-subtle)] ${
                  isActive
                    ? 'text-[var(--color-fuchsia)] font-semibold'
                    : 'text-[var(--color-deep-blue)]'
                }`
              }
            >
              {item.label}
            </NavLink>
          ))}
          <Link
            to="/collections/all"
            onClick={() => setMobileMenuOpen(false)}
            className="block py-2.5 px-2 text-xs font-mono uppercase tracking-[0.16em] text-[var(--color-fuchsia)] font-semibold"
          >
            All Products →
          </Link>
        </nav>
      )}
    </header>
  );
}
