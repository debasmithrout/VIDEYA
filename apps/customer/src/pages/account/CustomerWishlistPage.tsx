import { productImageSource } from '@/types/catalog';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Heart, ShoppingBag, Trash2 } from 'lucide-react';
import { AccountShellLayout } from '@/components/account/AccountShellLayout';
import { CloudinaryImage } from '@/components/common/CloudinaryImage';
import { V1_CUSTOMER_SCOPE } from '@/config/v1Scope';
import { useCustomerAuth } from '@/context/CustomerAuthContext';
import { useStorefront } from '@/context/StorefrontContext';
import { PRODUCT_FIXTURES } from '@/data/catalogFixtures';
import { isCustomerQaFixtureModeEnabled } from '@/lib/qaFixtureMode';
import { formatInr, getVariantStock } from '@/services/catalogService';
import {
  addCustomerWishlistItem,
  removeCustomerWishlistItem,
} from '@/services/wishlistService';
import type { GarmentSize, Product } from '@/types/catalog';

export function CustomerWishlistPage() {
  const { isAuthenticated, isDevPreview, simulateEmpty } = useCustomerAuth();
  const { wishlistIds, wishlistProducts, toggleWishlist, addToCart } = useStorefront();
  const [selectedSizes, setSelectedSizes] = useState<Record<string, GarmentSize>>({});
  const [feedback, setFeedback] = useState<string | null>(null);

  const qaFixturesAllowed = isCustomerQaFixtureModeEnabled();
  const resolvedProducts: Product[] = simulateEmpty
    ? []
    : wishlistIds
        .map(
          (id) =>
            wishlistProducts.find((p) => p.id === id) ??
            (qaFixturesAllowed ? PRODUCT_FIXTURES.find((p) => p.id === id) : undefined)
        )
        .filter((p): p is Product => Boolean(p));

  const handleRemove = async (product: Product) => {
    toggleWishlist(product.id, product);
    if (V1_CUSTOMER_SCOPE.enableWishlistDbSync && isAuthenticated && !isDevPreview) {
      await removeCustomerWishlistItem(product.id);
    }
    setFeedback(`Removed ${product.title} from saved wishlist.`);
  };

  const handleMoveToBag = async (product: Product) => {
    const color = product.available_colors[0]?.name;
    const picked =
      selectedSizes[product.id] ??
      product.available_sizes.find((sz) => {
        const stock = getVariantStock(product, sz, color);
        return stock === null || stock > 0;
      });
    addToCart(product, picked, color);
    toggleWishlist(product.id, product);
    if (V1_CUSTOMER_SCOPE.enableWishlistDbSync) {
      if (isAuthenticated && !isDevPreview) {
        await removeCustomerWishlistItem(product.id);
      } else if (isDevPreview && !wishlistIds.includes(product.id)) {
        await addCustomerWishlistItem(product.id);
      }
    }
    setFeedback(`Moved ${product.title} to your shopping bag.`);
  };

  return (
    <AccountShellLayout
      eyebrow="SAVED ARCHIVE // WISHLIST"
      title="My Saved Wishlist"
      description="Garments saved on this device in browser localStorage. Cloud account-synced wishlist storage awaits backend/database support (public.wishlists)."
    >
      {feedback && (
        <div
          role="status"
          className="p-3 bg-[var(--color-deep-blue)] text-white font-mono text-xs rounded-arch"
        >
          {feedback}
        </div>
      )}

      {resolvedProducts.length === 0 ? (
        <div className="bg-white border border-dashed border-[var(--border-strong)] rounded-arch p-10 text-center space-y-4">
          <Heart className="w-8 h-8 text-[var(--color-fuchsia)] mx-auto" />
          <h2 className="font-editorial text-xl font-bold text-[var(--color-deep-blue)] uppercase">
            Your Wishlist is Empty
          </h2>
          <p className="text-xs sm:text-sm text-[var(--ink-secondary)] max-w-md mx-auto">
            Save tailoring, knitwear, and streetwear silhouettes while browsing so your preferred pieces stay ready across visits.
          </p>
          <Link
            to="/collections/all"
            className="inline-flex items-center gap-2 px-5 py-2.5 bg-[var(--color-fuchsia)] hover:bg-[var(--color-deep-blue)] text-white font-mono text-xs font-semibold uppercase tracking-[0.14em] rounded-arch transition-colors"
          >
            Explore Catalog <ArrowRight className="w-4 h-4" />
          </Link>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {resolvedProducts.map((product) => {
            const primaryImg = product.images.find((i) => i.is_primary) ?? product.images[0];
            const color = product.available_colors[0]?.name;
            const currentSize =
              selectedSizes[product.id] ??
              product.available_sizes.find((sz) => {
                const s = getVariantStock(product, sz, color);
                return s === null || s > 0;
              }) ??
              product.available_sizes[0];

            return (
              <article
                key={product.id}
                className="bg-white border border-[var(--border-subtle)] rounded-arch p-4 flex gap-4"
              >
                <Link
                  to={`/products/${product.slug}`}
                  className="w-24 aspect-[4/5] bg-[var(--color-ice-blue)] overflow-hidden shrink-0 block rounded-sharp"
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

                <div className="flex-1 min-w-0 flex flex-col justify-between gap-3">
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <Link
                        to={`/products/${product.slug}`}
                        className="font-editorial text-base font-bold text-[var(--color-deep-blue)] hover:text-[var(--color-fuchsia)] truncate"
                      >
                        {product.title}
                      </Link>
                      <button
                        type="button"
                        onClick={() => void handleRemove(product)}
                        aria-label={`Remove ${product.title} from wishlist`}
                        className="p-1 text-[var(--ink-muted)] hover:text-[var(--color-fuchsia)] cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                    <p className="text-xs text-[var(--ink-muted)] mt-0.5 truncate">
                      {product.subtitle}
                    </p>
                    <p className="font-mono text-xs font-bold text-[var(--color-deep-blue)] mt-1">
                      {formatInr(product.price_inr)}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {product.available_sizes.length > 0 && (
                      <select
                        aria-label={`Select size for ${product.title}`}
                        value={currentSize}
                        onChange={(e) =>
                          setSelectedSizes((prev) => ({
                            ...prev,
                            [product.id]: e.target.value as GarmentSize,
                          }))
                        }
                        className="px-2 py-1.5 border border-[var(--border-strong)] rounded-sharp bg-white font-mono text-xs text-[var(--color-deep-blue)]"
                      >
                        {product.available_sizes.map((sz) => {
                          const qty = getVariantStock(product, sz, color);
                          const oos = qty !== null && qty <= 0;
                          return (
                            <option key={sz} value={sz} disabled={oos}>
                              {sz}
                              {oos ? ' (OOS)' : ''}
                            </option>
                          );
                        })}
                      </select>
                    )}

                    <button
                      type="button"
                      onClick={() => void handleMoveToBag(product)}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-3 bg-[var(--color-fuchsia)] hover:bg-[var(--color-deep-blue)] text-white font-mono text-[11px] font-semibold uppercase tracking-[0.12em] rounded-arch cursor-pointer transition-colors"
                    >
                      <ShoppingBag className="w-3.5 h-3.5" /> Move to Bag
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </AccountShellLayout>
  );
}
