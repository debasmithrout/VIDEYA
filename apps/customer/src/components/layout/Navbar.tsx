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
    <header className="sticky top-0 z-40 w-full bg-ivory/95 backdrop-blur-md border-b border-[var(--border-subtle)]">
      {/* Top Announcement Strip */}
      <div className="bg-[var(--bg-black)] text-[var(--ink-ivory)] border-b border-[var(--border-navy)]">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 h-8 flex items-center justify-between text-[11px] font-mono tracking-[0.18em] uppercase">
          <div className="flex items-center gap-2.5">
            <span className="inline-block w-1.5 h-1.5 bg-[var(--accent-blue)]" />
            <span className="font-medium text-white">THE STATE OF BEING READY</span>
          </div>
          <span className="hidden sm:inline text-[var(--ink-on-navy-muted)]">
            DROP 04 ARCHIVE · COMPLIMENTARY EXPRESS DISPATCH OVER ₹9,999
          </span>
        </div>
      </div>

      {/* Primary Header Bar */}
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 h-16 flex items-center justify-between gap-4">
        {/* Left: Mobile Menu + Brand Emblem & Wordmark */}
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            className="lg:hidden p-1.5 -ml-1.5 text-[var(--ink-primary)] hover:text-[var(--accent-blue)] transition-colors"
            aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileMenuOpen}
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>

          <Link
            to="/"
            className="flex items-center group"
            aria-label="VIDEYA — London • Paris • Mumbai Home"
          >
            <VideyaLogo variant="header" surface="light" />
          </Link>
        </div>

        {/* Center: Primary Navigation Links */}
        <nav className="hidden lg:flex items-center gap-7" aria-label="Main navigation">
          {PRIMARY_NAV_ITEMS.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              className={({ isActive }) =>
                `relative py-1 text-xs font-mono uppercase tracking-[0.16em] transition-colors ${isActive
                  ? 'text-[var(--accent-blue)] font-medium'
                  : 'text-[var(--ink-primary)] hover:text-[var(--accent-blue)]'
                }`
              }
            >
              {({ isActive }) => (
                <>
                  {item.label}
                  {isActive && (
                    <span className="absolute left-0 right-0 -bottom-0.5 h-[1.5px] bg-[var(--accent-blue)]" />
                  )}
                </>
              )}
            </NavLink>
          ))}
        </nav>

        {/* Right: Search + Account, Wishlist, Cart */}
        <div className="flex items-center gap-2 sm:gap-4">
          <form
            onSubmit={handleSearchSubmit}
            className="hidden md:flex items-center border border-[var(--border-subtle)] bg-white rounded-arch focus-within:border-[var(--accent-blue)] transition-colors"
            role="search"
          >
            <Search className="w-3.5 h-3.5 ml-2.5 text-[var(--ink-muted)]" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search silhouettes, wool..."
              aria-label="Search VIDEYA catalog"
              className="w-40 xl:w-56 px-2.5 py-1.5 text-xs bg-transparent text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:outline-none"
            />
          </form>

          <button
            type="button"
            onClick={() => setMobileSearchOpen((prev) => !prev)}
            className="md:hidden p-2 text-[var(--ink-primary)] hover:text-[var(--accent-blue)] transition-colors"
            aria-label="Toggle search"
          >
            <Search className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => openDrawer('account')}
            className="p-2 text-[var(--ink-primary)] hover:text-[var(--accent-blue)] transition-colors"
            aria-label="Account"
            title="Account"
          >
            <User className="w-[18px] h-[18px]" />
          </button>

          <button
            type="button"
            onClick={() => openDrawer('wishlist')}
            className="relative p-2 text-[var(--ink-primary)] hover:text-[var(--accent-blue)] transition-colors"
            aria-label={`Wishlist (${wishlistIds.length} items)`}
            title="Wishlist"
          >
            <Heart className="w-[18px] h-[18px]" />
            {wishlistIds.length > 0 && (
              <span className="absolute top-1 right-0.5 min-w-[15px] h-[15px] px-1 bg-[var(--bg-navy)] text-white text-[9px] font-mono flex items-center justify-center rounded-none">
                {wishlistIds.length}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => openDrawer('cart')}
            className="relative flex items-center gap-1.5 px-2.5 py-1.5 bg-[var(--bg-navy)] text-[var(--ink-ivory)] hover:bg-[var(--accent-blue)] transition-colors rounded-arch"
            aria-label={`Shopping bag (${cartCount} items)`}
          >
            <ShoppingBag className="w-4 h-4" />
            <span className="font-mono text-[11px] tracking-[0.1em]">BAG ({cartCount})</span>
          </button>
        </div>
      </div>

      {/* Mobile Search Expand */}
      {mobileSearchOpen && (
        <div className="md:hidden border-t border-[var(--border-subtle)] bg-white px-4 py-3">
          <form onSubmit={handleSearchSubmit} className="flex items-center gap-2">
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search tailoring, blazers, dresses..."
              className="flex-1 px-3 py-2 text-xs border border-[var(--border-strong)] rounded-arch focus:outline-none focus:border-[var(--accent-blue)]"
            />
            <button
              type="submit"
              className="px-4 py-2 bg-[var(--bg-navy)] text-white text-xs font-mono uppercase tracking-[0.14em] rounded-arch"
            >
              Go
            </button>
          </form>
        </div>
      )}

      {/* Mobile Navigation Drawer */}
      {mobileMenuOpen && (
        <nav
          className="lg:hidden border-t border-[var(--border-subtle)] bg-ivory px-4 py-4 space-y-1"
          aria-label="Mobile navigation"
        >
          <div className="flex items-center justify-between pb-3 mb-2 border-b border-[var(--border-subtle)]">
            <VideyaLogo variant="header" surface="light" />
            <span className="px-2 py-0.5 bg-[var(--bg-navy)] text-white font-mono text-[9px] uppercase tracking-[0.14em] rounded-sharp">
              DROP 04
            </span>
          </div>
          {PRIMARY_NAV_ITEMS.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              onClick={() => setMobileMenuOpen(false)}
              className={({ isActive }) =>
                `block py-2.5 px-2 text-xs font-mono uppercase tracking-[0.16em] border-b border-[var(--border-subtle)] ${isActive ? 'text-[var(--accent-blue)] font-semibold' : 'text-[var(--ink-primary)]'
                }`
              }
            >
              {item.label}
            </NavLink>
          ))}
          <Link
            to="/collections/all"
            onClick={() => setMobileMenuOpen(false)}
            className="block py-2.5 px-2 text-xs font-mono uppercase tracking-[0.16em] text-[var(--accent-blue)] font-semibold"
          >
            All Products →
          </Link>
        </nav>
      )}
    </header>
  );
}
