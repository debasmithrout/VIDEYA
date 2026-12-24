import { productImageSource } from '@/types/catalog';
import { useDialogFocus } from '@/lib/useDialogFocus';
import { getCustomerInitials, isCustomerQaFixtureModeEnabled } from '@/lib/qaFixtureMode';
import { useEffect, useRef } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  Award,
  Bookmark,
  Heart,
  Loader2,
  LogOut,
  MapPin,
  Minus,
  Package,
  Plus,
  RefreshCcw,
  Settings,
  Star,
  Trash2,
  Truck,
  User,
  X,
} from 'lucide-react';
import { FreeShippingProgressBar } from '@/components/checkout/FreeShippingProgressBar';
import { CloudinaryImage } from '@/components/common/CloudinaryImage';
import { VideyaLogo } from '@/components/common/VideyaLogo';
import { useCustomerAuth } from '@/context/CustomerAuthContext';
import { getCartItemKey, useStorefront } from '@/context/StorefrontContext';
import { PRODUCT_FIXTURES } from '@/data/catalogFixtures';
import { formatInr } from '@/services/catalogService';
import type { GarmentSize } from '@/types/catalog';

export function StorefrontDrawers() {
  const location = useLocation();
  const navigate = useNavigate();
  const { user, isAuthenticated, isSigningOut, signOutError, clearSignOutError, signOut } =
    useCustomerAuth();
  const safeReturnFrom =
    location.pathname.startsWith('/') &&
    !location.pathname.startsWith('//') &&
    !['/login', '/register', '/forgot-password'].includes(location.pathname)
      ? `${location.pathname}${location.search}`
      : '/';
  const {
    activeDrawer,
    closeDrawer,
    cart,
    cartCount,
    savedForLater,
    cartSubtotalInr,
    updateCartQuantity,
    updateCartItemVariant,
    removeFromCart,
    saveItemForLater,
    moveSavedToCart,
    removeSavedItem,
    wishlistIds,
    wishlistProducts,
    toggleWishlist,
    addToCart,
    cartSyncError,
    cartSyncPending,
    clearCartSyncError,
  } = useStorefront();

  const dialog = useDialogFocus(Boolean(activeDrawer));
  const prevPathRef = useRef(location.pathname);
  useEffect(() => {
    if (prevPathRef.current !== location.pathname) {
      prevPathRef.current = location.pathname;
      if (activeDrawer) {
        closeDrawer();
      }
    }
  }, [activeDrawer, closeDrawer, location.pathname]);
  useEffect(() => {
    if (!activeDrawer) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        closeDrawer();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeDrawer, closeDrawer]);

  if (!activeDrawer) {
    return null;
  }

  const qaFixturesAllowed = isCustomerQaFixtureModeEnabled();
  const snapshotMap = new Map(wishlistProducts.map((p) => [p.id, p]));
  const fixtureMap = qaFixturesAllowed
    ? new Map(PRODUCT_FIXTURES.map((p) => [p.id, p]))
    : new Map<string, (typeof PRODUCT_FIXTURES)[number]>();
  const wishlistedProducts = wishlistIds
    .map((id) => snapshotMap.get(id) ?? fixtureMap.get(id))
    .filter((p): p is NonNullable<typeof p> => Boolean(p));

  return (
    <div
      ref={dialog}
      className="fixed inset-0 z-50 flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-label={
        activeDrawer === 'cart'
          ? 'Shopping Bag'
          : activeDrawer === 'wishlist'
          ? 'Saved Archive'
          : 'Member Access'
      }
      data-drawer="storefront"
    >
      <div
        className="fixed inset-0 bg-[var(--color-deep-blue)]/60 backdrop-blur-xs"
        onClick={closeDrawer}
      />

      <aside className="vd-glass-drawer relative z-10 w-full max-w-md bg-[var(--color-ice-blue)] text-[var(--color-deep-blue)] h-full flex flex-col border-l border-[var(--border-strong)] deck-elevation animate-drawer-right">
        {/* Drawer Header */}
        <div className="px-6 py-5 bg-[var(--color-deep-blue)] text-white flex items-center justify-between border-b border-white/15">
          <div className="flex items-center gap-3">
            <VideyaLogo variant="mark" surface="dark" className="w-8 h-8 shrink-0" />
            <div>
              <div className="flex items-center gap-2">
                <span className="w-1.5 h-1.5 bg-[var(--color-fuchsia)]" />
                <p className="eyebrow-label text-[var(--color-ice-blue)]">VIDEYA // CLIENT</p>
              </div>
              <h2 className="font-editorial text-lg font-semibold tracking-tight uppercase mt-0.5 text-white">
              {activeDrawer === 'cart' && `Shopping Bag (${cartCount})`}
                {activeDrawer === 'wishlist' && `Saved Archive (${wishlistedProducts.length})`}
                {activeDrawer === 'account' && 'Member Access'}
              </h2>
            </div>
          </div>
          <button
            type="button"
            onClick={closeDrawer}
            className="min-w-[44px] min-h-[44px] -mr-2 flex items-center justify-center rounded-full text-[var(--color-ice-blue)] hover:bg-white/10 hover:text-white active:scale-95 transition-all cursor-pointer"
            aria-label="Close panel"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Cart Panel */}
        {activeDrawer === 'cart' && (
          <>
            <div className="flex-1 overflow-y-auto px-3 sm:px-6 py-5 space-y-4">
              {cartSyncError && (
                <div
                  role="alert"
                  className="p-3 bg-[var(--color-fuchsia)]/10 border-l-4 border-[var(--color-fuchsia)] text-xs text-[var(--color-deep-blue)] flex items-start justify-between gap-2 rounded-r-arch"
                >
                  <span>{cartSyncError}</span>
                  {clearCartSyncError && (
                    <button
                      type="button"
                      onClick={clearCartSyncError}
                      aria-label="Dismiss bag sync error"
                      className="text-[var(--color-deep-blue)] hover:text-[var(--color-fuchsia)] shrink-0 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              )}
              {cartSyncPending && (
                <p role="status" className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--ink-muted)]">
                  Syncing bag...
                </p>
              )}
              {cart.length === 0 ? (
                <div className="py-16 text-center bg-white border border-dashed border-[var(--border-strong)] p-6 rounded-arch">
                  <p className="eyebrow-label text-[var(--color-fuchsia)] font-semibold">BAG IS EMPTY</p>
                  <p className="text-sm text-[var(--ink-secondary)] mt-2">
                    Explore tailoring and heavyweight streetwear silhouettes.
                  </p>
                  <Link
                    to="/collections/all"
                    onClick={closeDrawer}
                    className="inline-flex items-center gap-2 mt-5 px-5 py-2.5 bg-[var(--color-fuchsia)] hover:bg-[var(--color-deep-blue)] text-white text-xs font-mono font-semibold uppercase tracking-[0.14em] transition-colors rounded-arch"
                  >
                    Browse Catalog <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                </div>
              ) : (
                cart.map((item) => (
                  <div
                    key={getCartItemKey(item)}
                    className="flex gap-4 p-3 bg-white border border-[var(--border-subtle)] rounded-arch"
                  >
                    <Link
                      to={`/products/${item.slug}`}
                      onClick={closeDrawer}
                      className="w-20 aspect-[4/5] bg-[var(--color-ice-blue)] shrink-0 overflow-hidden block"
                    >
                      <CloudinaryImage
                        publicId={item.publicId}
                        alt={item.title}
                        className="w-full h-full object-cover"
                        fallbackSpec={{
                          title: item.title,
                          code: item.size,
                          tone: item.tone ?? 'navy',
                          silhouette: item.silhouette ?? 'blazer',
                        }}
                      />
                    </Link>
                    <div className="flex-1 min-w-0 flex flex-col justify-between">
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <Link
                            to={`/products/${item.slug}`}
                            onClick={closeDrawer}
                            className="font-editorial text-sm font-semibold leading-snug line-clamp-2 text-[var(--color-deep-blue)] hover:text-[var(--color-fuchsia)] transition-colors"
                          >
                            {item.title}
                          </Link>
                          <button
                            type="button"
                            onClick={() => removeFromCart(item.productId, item.size, item.colorName)}
                            className="text-[var(--ink-muted)] hover:text-[var(--color-fuchsia)] transition-colors"
                            aria-label={`Remove ${item.title} (${item.colorName})`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                        <div className="flex flex-wrap items-center gap-2 mt-1">
                          {(() => {
                            const fixtureProduct = qaFixturesAllowed
                              ? PRODUCT_FIXTURES.find((p) => p.id === item.productId)
                              : undefined;
                            const sizeOptions =
                              item.availableSizes && item.availableSizes.length > 0
                                ? item.availableSizes
                                : fixtureProduct?.available_sizes ?? [item.size];
                            return sizeOptions.length > 1 ? (
                              <label className="inline-flex items-center gap-1 font-mono text-[11px] text-[var(--ink-muted)] uppercase">
                                <span>Size</span>
                                <select
                                  aria-label={`Change size for ${item.title} (${item.colorName})`}
                                  value={item.size}
                                  onChange={(e) =>
                                    updateCartItemVariant(
                                      item.productId,
                                      item.size,
                                      e.target.value as GarmentSize,
                                      item.colorName,
                                      item.colorName
                                    )
                                  }
                                  className="px-1.5 py-0.5 border border-[var(--border-strong)] rounded-sharp bg-white text-[var(--color-deep-blue)] font-semibold cursor-pointer"
                                >
                                  {sizeOptions.map((sz) => (
                                    <option key={sz} value={sz}>
                                      {sz}
                                    </option>
                                  ))}
                                </select>
                              </label>
                            ) : (
                              <p className="font-mono text-[11px] text-[var(--ink-muted)] uppercase">
                                SIZE {item.size}
                              </p>
                            );
                          })()}
                          <span className="font-mono text-[11px] text-[var(--ink-muted)] uppercase">
                            · {item.colorName}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center justify-between mt-3">
                        <div className="inline-flex items-center border border-[var(--border-subtle)] rounded-arch">
                          <button
                            type="button"
                            onClick={() =>
                              updateCartQuantity(item.productId, item.size, -1, item.colorName)
                            }
                            className="p-1.5 hover:bg-[var(--color-ice-blue)] text-[var(--color-deep-blue)] transition-colors"
                            aria-label={`Decrease quantity for ${item.title} (${item.colorName})`}
                          >
                            <Minus className="w-3 h-3" />
                          </button>
                      <span key={item.quantity} role="status" className="px-2.5 font-mono text-xs font-semibold">
                            {item.quantity}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              updateCartQuantity(item.productId, item.size, 1, item.colorName)
                            }
                            className="p-1.5 hover:bg-[var(--color-ice-blue)] text-[var(--color-deep-blue)] transition-colors"
                            aria-label={`Increase quantity for ${item.title} (${item.colorName})`}
                          >
                            <Plus className="w-3 h-3" />
                          </button>
                        </div>
                        <div className="flex items-center gap-2.5">
                          <button
                            type="button"
                            onClick={() => saveItemForLater(item.productId, item.size, item.colorName)}
                            className="inline-flex items-center gap-1 font-mono text-[10px] uppercase tracking-[0.08em] text-[var(--color-deep-blue)] hover:text-[var(--color-fuchsia)] underline cursor-pointer"
                          >
                            <Bookmark className="w-3 h-3" /> Save
                          </button>
                          <span className="font-mono text-xs font-bold text-[var(--color-deep-blue)]">
                            {formatInr(item.priceInr * item.quantity)}
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>
                ))
              )}

              {savedForLater.length > 0 && (
                <div className="pt-4 border-t border-[var(--border-subtle)] space-y-3">
                  <p className="eyebrow-label text-[var(--color-deep-blue)] font-semibold">
                    SAVED FOR LATER ({savedForLater.length})
                  </p>
                  {savedForLater.map((saved) => (
                    <div
                      key={`saved-${getCartItemKey(saved)}`}
                      className="flex gap-3 p-3 bg-white/85 border border-[var(--border-subtle)] rounded-arch"
                    >
                      <Link
                        to={`/products/${saved.slug}`}
                        onClick={closeDrawer}
                        className="w-14 aspect-[4/5] bg-[var(--color-ice-blue)] overflow-hidden shrink-0 block"
                      >
                        <CloudinaryImage
                          publicId={saved.publicId}
                          alt={saved.title}
                          className="w-full h-full object-cover"
                          fallbackSpec={{
                            title: saved.title,
                            code: saved.size,
                            tone: saved.tone ?? 'navy',
                            silhouette: saved.silhouette ?? 'blazer',
                          }}
                        />
                      </Link>
                      <div className="flex-1 min-w-0">
                        <p className="font-editorial text-xs font-semibold text-[var(--color-deep-blue)] truncate">
                          {saved.title}
                        </p>
                        <p className="font-mono text-[10px] text-[var(--ink-muted)] uppercase mt-0.5">
                          SIZE {saved.size} · {saved.colorName} · {formatInr(saved.priceInr)}
                        </p>
                        <div className="flex items-center gap-2 mt-2">
                          <button
                            type="button"
                            onClick={() => moveSavedToCart(saved.productId, saved.size, saved.colorName)}
                            className="px-2.5 py-1 bg-[var(--color-deep-blue)] hover:bg-[var(--color-fuchsia)] text-white font-mono text-[10px] uppercase rounded-sharp cursor-pointer transition-colors"
                          >
                            Move to Bag
                          </button>
                          <button
                            type="button"
                            onClick={() => removeSavedItem(saved.productId, saved.size, saved.colorName)}
                            className="px-2 py-1 border border-[var(--border-subtle)] text-[var(--ink-muted)] hover:text-[var(--color-fuchsia)] font-mono text-[10px] uppercase rounded-sharp cursor-pointer"
                          >
                            Remove
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {cart.length > 0 && (
              <div className="p-6 bg-white border-t border-[var(--border-subtle)] space-y-3.5">
                <FreeShippingProgressBar subtotalInr={cartSubtotalInr} thresholdInr={null} />
                <div className="flex items-center justify-between text-xs font-mono uppercase">
                  <span className="text-[var(--ink-muted)]">Estimated Subtotal</span>
                  <span className="text-base font-bold text-[var(--color-deep-blue)]">
                    {formatInr(cartSubtotalInr)}
                  </span>
                </div>
                <p className="text-[11px] text-[var(--ink-muted)]">
                  Inclusive of GST. Cashfree secure checkout &amp; Shiprocket express dispatch calculated at next step.
                </p>
                <div className="space-y-2">
                  <Link
                    to="/checkout"
                    onClick={closeDrawer}
                    className="w-full py-3.5 px-5 bg-[var(--color-fuchsia)] hover:bg-[var(--color-deep-blue)] text-white font-mono text-xs font-semibold uppercase tracking-[0.16em] flex items-center justify-center gap-2 transition-colors rounded-arch"
                  >
                    Proceed to Checkout <ArrowRight className="w-4 h-4" />
                  </Link>
                  <Link
                    to="/collections/all"
                    onClick={closeDrawer}
                    className="w-full py-2.5 px-4 border border-[var(--border-strong)] text-[var(--color-deep-blue)] hover:border-[var(--color-fuchsia)] font-mono text-[11px] font-semibold uppercase tracking-[0.14em] flex items-center justify-center rounded-arch transition-colors"
                  >
                    Continue Shopping
                  </Link>
                </div>
              </div>
            )}
          </>
        )}

        {/* Wishlist Panel */}
        {activeDrawer === 'wishlist' && (
          <>
          <div className="flex-1 overflow-y-auto px-6 py-5 space-y-4">
            {wishlistedProducts.length === 0 ? (
              <div className="py-16 text-center bg-white border border-dashed border-[var(--border-strong)] p-6 rounded-arch">
                <p className="eyebrow-label text-[var(--color-fuchsia)] font-semibold">NO SAVED PIECES</p>
                <p className="text-sm text-[var(--ink-secondary)] mt-2">
                  Tap the heart icon on any garment to curate your personal ready state archive.
                </p>
              </div>
            ) : (
              wishlistedProducts.map((product) => {
                const primaryImg =
                  product.images.find((img) => img.is_primary) ?? product.images[0];
                return (
                  <div
                    key={product.id}
                    className="flex gap-4 p-3 bg-white border border-[var(--border-subtle)] rounded-arch"
                  >
                    <Link
                      to={`/products/${product.slug}`}
                      onClick={closeDrawer}
                      className="w-20 aspect-[4/5] bg-[var(--color-ice-blue)] shrink-0 block overflow-hidden"
                    >
                      <CloudinaryImage
                        publicId={productImageSource(primaryImg)}
                        alt={product.title}
                        className="w-full h-full object-cover"
                        fallbackSpec={{
                          title: product.title,
                          code: product.sku_prefix,
                          tone: primaryImg?.tone ?? 'navy',
                          silhouette: primaryImg?.silhouette ?? 'blazer',
                        }}
                      />
                    </Link>
                    <div className="flex-1 flex flex-col justify-between">
                      <div>
                        <Link
                          to={`/products/${product.slug}`}
                          onClick={closeDrawer}
                          className="font-editorial text-sm font-semibold text-[var(--color-deep-blue)] hover:text-[var(--color-fuchsia)] transition-colors"
                        >
                          {product.title}
                        </Link>
                        <p className="text-[11px] text-[var(--ink-muted)] mt-0.5">
                          {product.subtitle}
                        </p>
                        <p className="font-mono text-xs font-bold text-[var(--color-deep-blue)] mt-1">
                          {formatInr(product.price_inr)}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 mt-3">
                        <button
                          type="button"
                          onClick={() => addToCart(product)}
                          className="flex-1 py-1.5 px-3 bg-[var(--color-fuchsia)] hover:bg-[var(--color-deep-blue)] text-white text-[11px] font-mono font-semibold uppercase tracking-[0.12em] transition-colors rounded-arch"
                        >
                          Move to Bag
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleWishlist(product.id)}
                          className="py-1.5 px-2.5 border border-[var(--color-deep-blue)] text-[var(--color-deep-blue)] text-[11px] font-mono uppercase hover:bg-[var(--color-deep-blue)] hover:text-white transition-colors rounded-arch"
                        >
                          Remove
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
          <div className="p-5 bg-white border-t border-[var(--border-subtle)]">
            <Link
              to="/account/wishlist"
              onClick={closeDrawer}
              className="w-full py-2.5 px-4 border border-[var(--color-deep-blue)] text-[var(--color-deep-blue)] hover:bg-[var(--color-deep-blue)] hover:text-white font-mono text-xs font-semibold uppercase tracking-[0.14em] flex items-center justify-center gap-2 transition-colors rounded-arch"
            >
              Open Full Saved Wishlist <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
          </>
        )}

        {/* Account Panel — Member Access Drawer */}
        {activeDrawer === 'account' && (
          <div className="flex-1 overflow-y-auto px-5 sm:px-6 py-6 flex flex-col justify-between gap-5">
            {isAuthenticated && user ? (
              <div className="space-y-4">
                {/* Authenticated Identity Card */}
                <div className="p-5 bg-[var(--color-deep-blue)] text-white border border-white/15 rounded-arch space-y-3">
                  <div className="flex items-center gap-3.5">
                    {user.avatarUrl ? (
                      <img
                        src={user.avatarUrl}
                        alt={user.fullName}
                        className="w-12 h-12 rounded-arch object-cover border border-white/20 shrink-0"
                      />
                    ) : (
                      <div
                        aria-hidden="true"
                        className="w-12 h-12 rounded-arch bg-[var(--color-fuchsia)] text-white font-editorial text-base font-bold flex items-center justify-center shrink-0"
                      >
                        {getCustomerInitials(user.fullName) || <User className="w-5 h-5" />}
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="font-editorial text-lg font-semibold leading-tight truncate text-white">
                        {user.fullName}
                      </p>
                      <p className="text-xs text-[var(--color-ice-blue)] truncate mt-0.5">
                        {user.email}
                      </p>
                    </div>
                  </div>
                  {user.vipTier && user.vipTier !== 'Not Enrolled' ? (
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-white/10 border border-white/20 text-white font-mono text-[10px] font-semibold uppercase tracking-[0.14em] rounded-sharp">
                      <Award className="w-3.5 h-3.5 text-[var(--color-fuchsia)]" />
                      {user.vipTier} Member
                    </span>
                  ) : (
                    <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--color-ice-blue)]/80">
                      VIDEYA Member Account
                    </p>
                  )}
                </div>

                {signOutError && (
                  <div
                    role="alert"
                    className="p-3 bg-red-50 border border-red-200 border-l-4 border-l-red-600 text-xs text-red-800 rounded-arch flex items-start justify-between gap-2"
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
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}

                {/* Account Navigation Shortcuts */}
                <nav
                  aria-label="Member account shortcuts"
                  className="bg-white border border-[var(--border-subtle)] rounded-arch divide-y divide-[var(--border-subtle)] overflow-hidden"
                >
                  {[
                    { label: 'My Profile / Overview', to: '/account', icon: User },
                    { label: 'My Orders', to: '/account/orders', icon: Package },
                    { label: 'Track Order', to: '/account/orders?filter=active', icon: Truck },
                    { label: 'My Wishlist', to: '/account/wishlist', icon: Heart },
                    { label: 'Saved Addresses', to: '/account/addresses', icon: MapPin },
                    { label: 'My Reviews', to: '/account/reviews', icon: Star },
                    { label: 'Returns & Refunds', to: '/account/returns', icon: RefreshCcw },
                    { label: 'VIDEYA VIP Pass', to: '/account/vip', icon: Award },
                    { label: 'Account Settings', to: '/account/settings', icon: Settings },
                  ].map((item) => {
                    const Icon = item.icon;
                    return (
                      <Link
                        key={item.to}
                        to={item.to}
                        onClick={closeDrawer}
                        className="group min-h-[44px] px-4 py-2.5 flex items-center justify-between gap-3 text-xs font-mono font-medium uppercase tracking-[0.12em] text-[var(--color-deep-blue)] hover:bg-[var(--color-ice-blue)]/55 transition-colors"
                      >
                        <span className="inline-flex items-center gap-3 min-w-0">
                          <Icon className="w-4 h-4 text-[var(--color-fuchsia)] shrink-0" />
                          <span className="truncate">{item.label}</span>
                        </span>
                        <ArrowRight className="w-3.5 h-3.5 text-[var(--ink-muted)] group-hover:text-[var(--color-deep-blue)] group-hover:translate-x-0.5 transition-all shrink-0" />
                      </Link>
                    );
                  })}
                </nav>

                {/* Refined Red Logout Action */}
                <button
                  type="button"
                  disabled={isSigningOut}
                  onClick={async () => {
                    const loggedOut = await signOut();
                    if (loggedOut) {
                      closeDrawer();
                      navigate('/login', { replace: true });
                    }
                  }}
                  className="w-full min-h-[44px] px-4 py-2.5 bg-red-600/10 hover:bg-red-600 border border-red-300 hover:border-red-600 text-red-700 hover:text-white disabled:opacity-60 font-mono text-xs font-semibold uppercase tracking-[0.14em] rounded-arch transition-colors flex items-center justify-center gap-2 cursor-pointer"
                >
                  {isSigningOut ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Logging Out...</span>
                    </>
                  ) : (
                    <>
                      <LogOut className="w-4 h-4" />
                      <span>Logout</span>
                    </>
                  )}
                </button>
              </div>
            ) : (
              <div className="space-y-5">
                <div className="p-6 bg-[var(--color-deep-blue)] text-white border border-white/15 rounded-arch space-y-2.5">
                  <h3 className="font-editorial text-2xl font-semibold text-white">
                    Welcome to VIDEYA
                  </h3>
                  <p className="text-sm text-[var(--color-ice-blue)] leading-relaxed">
                    Sign in to track orders, manage saved addresses, and access your client profile.
                  </p>
                </div>

                <div className="bg-white border border-[var(--border-subtle)] rounded-arch p-5 space-y-3">
                  <Link
                    to="/login"
                    state={{ from: safeReturnFrom }}
                    onClick={closeDrawer}
                    className="w-full min-h-[48px] py-3 px-4 bg-[var(--color-fuchsia)] hover:bg-[var(--color-deep-blue)] text-white text-xs font-mono font-semibold uppercase tracking-[0.16em] transition-colors rounded-arch flex items-center justify-between"
                  >
                    <span>Sign In</span>
                    <ArrowRight className="w-4 h-4" />
                  </Link>
                  <Link
                    to="/register"
                    state={{ from: safeReturnFrom }}
                    onClick={closeDrawer}
                    className="w-full min-h-[48px] py-3 px-4 bg-[var(--color-deep-blue)] hover:bg-[var(--color-fuchsia)] text-white text-xs font-mono font-semibold uppercase tracking-[0.16em] transition-colors rounded-arch flex items-center justify-between"
                  >
                    <span>Create Account</span>
                    <ArrowRight className="w-4 h-4" />
                  </Link>
                </div>
              </div>
            )}
          </div>
        )}
      </aside>
    </div>
  );
}
