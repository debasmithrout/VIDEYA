import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Minus, Plus, ShieldCheck, Trash2, X } from 'lucide-react';
import { CloudinaryImage } from '@/components/common/CloudinaryImage';
import { VideyaLogo } from '@/components/common/VideyaLogo';
import { useCustomerAuth } from '@/context/CustomerAuthContext';
import { getCartItemKey, useStorefront } from '@/context/StorefrontContext';
import { PRODUCT_FIXTURES } from '@/data/catalogFixtures';
import { formatInr } from '@/services/catalogService';

export function StorefrontDrawers() {
  const { user, isAuthenticated, signOut } = useCustomerAuth();
  const {
    activeDrawer,
    closeDrawer,
    cart,
    cartSubtotalInr,
    updateCartQuantity,
    removeFromCart,
    wishlistIds,
    wishlistProducts,
    toggleWishlist,
    addToCart,
  } = useStorefront();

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

  const snapshotMap = new Map(wishlistProducts.map((p) => [p.id, p]));
  const fixtureMap = new Map(PRODUCT_FIXTURES.map((p) => [p.id, p]));
  const wishlistedProducts = wishlistIds
    .map((id) => snapshotMap.get(id) ?? fixtureMap.get(id))
    .filter((p): p is NonNullable<typeof p> => Boolean(p));

  return (
    <div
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

      <aside className="relative z-10 w-full max-w-md bg-[var(--color-ice-blue)] text-[var(--color-deep-blue)] h-full flex flex-col border-l border-[var(--border-strong)] deck-elevation">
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
                {activeDrawer === 'cart' && `Shopping Bag (${cart.length})`}
                {activeDrawer === 'wishlist' && `Saved Archive (${wishlistedProducts.length})`}
                {activeDrawer === 'account' && 'Member Access'}
              </h2>
            </div>
          </div>
          <button
            type="button"
            onClick={closeDrawer}
            className="p-1.5 text-[var(--color-ice-blue)] hover:text-white transition-colors"
            aria-label="Close panel"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Cart Panel */}
        {activeDrawer === 'cart' && (
          <>
            <div className="flex-1 overflow-y-auto px-6 py-5 space-y-4">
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
                            className="font-editorial text-sm font-semibold leading-snug truncate text-[var(--color-deep-blue)] hover:text-[var(--color-fuchsia)] transition-colors"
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
                        <p className="font-mono text-[11px] text-[var(--ink-muted)] uppercase mt-0.5">
                          SIZE {item.size} · {item.colorName}
                        </p>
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
                          <span className="px-2.5 font-mono text-xs text-[var(--color-deep-blue)] font-semibold">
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
                        <span className="font-mono text-xs font-bold text-[var(--color-deep-blue)]">
                          {formatInr(item.priceInr * item.quantity)}
                        </span>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>

            {cart.length > 0 && (
              <div className="p-6 bg-white border-t border-[var(--border-subtle)] space-y-4">
                <div className="flex items-center justify-between text-xs font-mono uppercase">
                  <span className="text-[var(--ink-muted)]">Estimated Subtotal</span>
                  <span className="text-base font-bold text-[var(--color-deep-blue)]">
                    {formatInr(cartSubtotalInr)}
                  </span>
                </div>
                <p className="text-[11px] text-[var(--ink-muted)]">
                  Inclusive of GST. Cashfree secure checkout &amp; Shiprocket express dispatch calculated at next step.
                </p>
                <Link
                  to="/checkout"
                  onClick={closeDrawer}
                  className="w-full py-3.5 px-5 bg-[var(--color-fuchsia)] hover:bg-[var(--color-deep-blue)] text-white font-mono text-xs font-semibold uppercase tracking-[0.16em] flex items-center justify-center gap-2 transition-colors rounded-arch"
                >
                  Proceed to Checkout <ArrowRight className="w-4 h-4" />
                </Link>
              </div>
            )}
          </>
        )}

        {/* Wishlist Panel */}
        {activeDrawer === 'wishlist' && (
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
                        publicId={primaryImg?.public_id ?? ''}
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
        )}

        {/* Account Panel */}
        {activeDrawer === 'account' && (
          <div className="flex-1 overflow-y-auto px-6 py-6 space-y-5">
            <div className="p-5 bg-[var(--color-deep-blue)] text-white border border-white/15 rounded-arch">
              <div className="inline-flex items-center gap-2 px-2 py-0.5 bg-[var(--color-fuchsia)] text-white font-mono text-[10px] font-semibold uppercase tracking-[0.16em] rounded-sharp">
                <ShieldCheck className="w-3.5 h-3.5" />
                VIDEYA ATELIER PORTAL
              </div>
              <h3 className="font-editorial text-xl font-semibold mt-3">
                {isAuthenticated && user ? `Welcome, ${user.fullName}` : 'Customer & Admin Access'}
              </h3>
              <p className="text-xs text-[var(--color-ice-blue)] mt-2 leading-relaxed">
                {isAuthenticated && user
                  ? `Signed in cleanly as ${user.email}. Session state is verified by VIDEYA auth endpoints.`
                  : 'Sign in or create your VIDEYA customer account for early drop access and order tracking, or open the Admin gateway.'}
              </p>
            </div>

            {isAuthenticated && user ? (
              <div className="space-y-3 border border-[var(--border-subtle)] bg-white p-5 rounded-arch">
                <p className="eyebrow-label text-[var(--color-deep-blue)] font-semibold">
                  ACTIVE ACCOUNT
                </p>
                <p className="text-xs text-[var(--ink-secondary)]">
                  {user.email} · {user.mobile}
                </p>
                <div className="grid grid-cols-1 gap-2 pt-2">
                  <Link
                    to="/account"
                    onClick={closeDrawer}
                    className="px-4 py-2.5 bg-[var(--color-deep-blue)] hover:bg-[var(--color-fuchsia)] text-white text-xs font-mono font-semibold uppercase tracking-[0.14em] transition-colors rounded-arch flex items-center justify-between"
                  >
                    <span>My Profile</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                  <Link
                    to="/account/orders"
                    onClick={closeDrawer}
                    className="px-4 py-2.5 border border-[var(--border-strong)] hover:border-[var(--color-fuchsia)] text-[var(--color-deep-blue)] text-xs font-mono font-semibold uppercase tracking-[0.14em] transition-colors rounded-arch flex items-center justify-between"
                  >
                    <span>My Orders</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                  <Link
                    to="/account/addresses"
                    onClick={closeDrawer}
                    className="px-4 py-2.5 border border-[var(--border-strong)] hover:border-[var(--color-fuchsia)] text-[var(--color-deep-blue)] text-xs font-mono font-semibold uppercase tracking-[0.14em] transition-colors rounded-arch flex items-center justify-between"
                  >
                    <span>Saved Addresses</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                  <button
                    type="button"
                    onClick={() => void signOut()}
                    className="px-4 py-2.5 border border-[var(--border-strong)] bg-white hover:border-[var(--color-fuchsia)] text-[var(--color-deep-blue)] text-xs font-mono font-semibold uppercase tracking-[0.14em] transition-colors rounded-arch cursor-pointer text-left"
                  >
                    Sign Out
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-3 border border-[var(--border-subtle)] bg-white p-5 rounded-arch">
                <p className="eyebrow-label text-[var(--color-deep-blue)] font-semibold">
                  CLIENT AUTHENTICATION
                </p>
                <p className="text-xs text-[var(--ink-secondary)] leading-relaxed">
                  Guest session active. Passwords are validated on our backend auth service and never stored in browser storage.
                </p>
                <div className="grid grid-cols-1 gap-2.5 pt-1">
                  <Link
                    to="/login"
                    onClick={closeDrawer}
                    className="w-full py-2.5 px-4 bg-[var(--color-fuchsia)] hover:bg-[var(--color-deep-blue)] text-white text-xs font-mono font-semibold uppercase tracking-[0.14em] transition-colors rounded-arch flex items-center justify-between"
                  >
                    <span>Customer Sign In</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                  <Link
                    to="/register"
                    onClick={closeDrawer}
                    className="w-full py-2.5 px-4 bg-[var(--color-deep-blue)] hover:bg-[var(--color-fuchsia)] text-white text-xs font-mono font-semibold uppercase tracking-[0.14em] transition-colors rounded-arch flex items-center justify-between"
                  >
                    <span>Create Customer Account</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                  <Link
                    to="/forgot-password"
                    onClick={closeDrawer}
                    className="text-xs font-mono uppercase tracking-[0.12em] text-[var(--color-deep-blue)] hover:text-[var(--color-fuchsia)] underline pt-1"
                  >
                    Forgot Password?
                  </Link>
                </div>

                <div className="pt-3 mt-3 border-t border-[var(--border-subtle)]">
                  <Link
                    to="/admin-access"
                    onClick={closeDrawer}
                    className="inline-flex items-center gap-2 text-xs font-mono font-semibold uppercase tracking-[0.12em] text-[var(--ink-muted)] hover:text-[var(--color-deep-blue)] transition-colors"
                  >
                    Admin Access Gateway <ArrowRight className="w-3.5 h-3.5" />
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
