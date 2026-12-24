import { productImageSource } from '@/types/catalog';
import { galleryMedia } from '@/lib/galleryMedia';
import { createPortal } from 'react-dom';
import { confirmedAdd } from './shopping';
import { useDialogFocus } from '@/lib/useDialogFocus';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Check, Heart, ShoppingBag, X } from 'lucide-react';
import { CloudinaryImage } from '@/components/common/CloudinaryImage';
import { BackInStockNotifyCard } from '@/components/catalog/BackInStockNotifyCard';
import { useStorefront } from '@/context/StorefrontContext';
import { formatInr } from '@/services/catalogService';
import type { GarmentSize, Product } from '@/types/catalog';

interface ProductQuickViewModalProps {
  product: Product | null;
  initialSize?: GarmentSize;
  onClose: () => void;
}

export function ProductQuickViewModal({ product, initialSize, onClose }: ProductQuickViewModalProps) {
  const { addToCart, toggleWishlist, isWishlisted, openDrawer } = useStorefront();
  const dialog = useDialogFocus(Boolean(product));
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [selectedSize, setSelectedSize] = useState<GarmentSize | undefined>(initialSize);
  const [selectedColor, setSelectedColor] = useState<string>(
    product?.available_colors[0]?.name ?? 'Default'
  );
  const [activeImageIdx, setActiveImageIdx] = useState(0);
  const [addedConfirm, setAddedConfirm] = useState(false);

  useEffect(() => {
    if (!product) return;
    setSelectedSize(initialSize);
    setError("");
    setSelectedColor(product.available_colors[0]?.name ?? 'Default');
    setActiveImageIdx(0);
    setAddedConfirm(false);

  }, [initialSize, product]);
  useEffect(() => {
    if (!product) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose, product]);

  if (!product) return null;

  const wishlisted = isWishlisted(product.id);
  const images = galleryMedia(product);
  const activeImg = images[activeImageIdx] ?? images[0];
  const hasDiscount =
    product.compare_at_price_inr !== null && product.compare_at_price_inr > product.price_inr;

  const getStockForSize = (size: GarmentSize) => {
    if (!product.variants || product.variants.length === 0) return 1;
    const match = product.variants.find(
      (v) =>
        v.size === size &&
        v.color_name.trim().toLowerCase() === selectedColor.trim().toLowerCase()
    );
    if (match) return match.stock_qty;
    return 0;
  };

  const handleAdd = async () => {
    if (pending || (product.available_sizes.length && !selectedSize)) {
      setError('Choose a size first.');
      return;
    }
    setPending(true);
    setError('');
    const ok = await confirmedAdd(() => addToCart(product, selectedSize, selectedColor));
    setPending(false);
    if (!ok) { setError('Bag update failed. Check your bag before retrying.'); return; }
    setAddedConfirm(true);
    onClose();
  };

  const panel = (
    <div
      className="vd-quick fixed inset-0 z-[70] flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog" ref={dialog}
      aria-modal="true"
      aria-label={`Quick view ${product.title}`}
    >
      <div
        className="fixed inset-0 bg-[var(--color-deep-blue)]/65 backdrop-blur-xs"
        onClick={onClose}
      />

      <div className="vd-quick-panel vd-glass-modal relative z-10 w-full sm:max-w-2xl max-h-[90dvh] overflow-y-auto overscroll-contain pb-[env(safe-area-inset-bottom)] bg-white text-[var(--color-deep-blue)] rounded-t-2xl sm:rounded-2xl border border-[var(--border-strong)] deck-elevation animate-sheet-up">
        <div className="sticky top-0 z-20 px-4 sm:px-6 py-3.5 bg-white/95 backdrop-blur-md border-b border-[var(--border-subtle)] flex items-center justify-between gap-3">
          <div className="min-w-0">
            <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-[var(--color-fuchsia)] block">
              QUICK VIEW // {product.category}
            </span>
            <h3 className="font-editorial text-base sm:text-lg font-bold text-[var(--color-deep-blue)] truncate">
              {product.title}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close quick view"
            className="min-w-[44px] min-h-[44px] -mr-2 flex items-center justify-center rounded-full text-[var(--color-deep-blue)] hover:bg-[var(--color-ice-blue)]/50 hover:text-[var(--color-fuchsia)] active:scale-95 transition-all cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4 sm:p-6 grid grid-cols-1 sm:grid-cols-12 gap-5 sm:gap-6">
          {/* Gallery */}
          <div className="sm:col-span-5 space-y-2.5">
            <div className="relative aspect-[4/5] bg-[var(--color-ice-blue)]/35 rounded-xl overflow-hidden border border-[var(--border-subtle)]">
              <CloudinaryImage
                loading="eager"
                publicId={productImageSource(activeImg)}
                alt={activeImg?.alt ?? product.title}
                sizes="(max-width: 639px) 90vw, 260px"
                transforms={{ width: 640, crop: 'fill', aspectRatio: '4:5' }}
                className="w-full h-full object-cover"
                fallbackSpec={{
                  title: product.title,
                  code: product.sku_prefix,
                  tone: activeImg?.tone ?? 'navy',
                  silhouette: activeImg?.silhouette ?? 'blazer',
                }}
              />
              {product.badge && (
                <span className="absolute top-3 left-3 px-2.5 py-1 bg-[var(--color-fuchsia)] text-white font-mono text-[10px] font-semibold uppercase tracking-[0.12em] rounded-full">
                  {product.badge}
                </span>
              )}
            </div>

            {product.available_colors.length > 1 && <p className="text-xs">Gallery shared across colors.</p>}
            {images.length > 1 && (
              <div className="flex flex-wrap items-center gap-2">
                {images.map((img, idx) => (
                  <button
                    key={img.id}
                    type="button"
                    onClick={() => setActiveImageIdx(idx)}
                    aria-pressed={activeImageIdx === idx}
                    aria-label={`View angle ${idx + 1}: ${img.alt}`}
                    className={`w-14 h-16 rounded-lg overflow-hidden border-2 transition-all cursor-pointer ${
                      activeImageIdx === idx
                        ? 'border-[var(--color-fuchsia)]'
                        : 'border-transparent opacity-75 hover:opacity-100'
                    }`}
                  >
                    <CloudinaryImage
                      publicId={productImageSource(img)}
                      alt={img.alt}
                      transforms={{ width: 150 }}
                      className="w-full h-full object-cover"
                      fallbackSpec={{
                        title: product.title,
                        code: product.sku_prefix,
                        tone: img.tone ?? 'navy',
                        silhouette: img.silhouette ?? 'blazer',
                      }}
                    />
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Spec & Variant Controls */}
          <div className="vd-buy-panel sm:col-span-7 flex flex-col justify-between gap-4">
            <div className="space-y-4">
              <div>
                <p className="text-xs text-[var(--ink-secondary)]">{product.subtitle}</p>
                <div className="flex items-baseline gap-2.5 mt-2">
                  <span className="font-mono text-xl font-bold text-[var(--color-deep-blue)]">
                    {formatInr(product.price_inr)}
                  </span>
                  {hasDiscount && product.compare_at_price_inr && (
                    <span className="font-mono text-xs text-[var(--ink-muted)] line-through">
                      {formatInr(product.compare_at_price_inr)}
                    </span>
                  )}
                </div>
                <p className="text-xs text-[var(--ink-muted)] mt-2 leading-relaxed">
                  {product.fabric_spec}
                </p>
              </div>

              {/* Colors */}
              {product.available_colors.length > 0 && (
                <div className="space-y-1.5">
                  <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--ink-muted)]">
                    COLORWAY: <span className="text-[var(--color-deep-blue)] font-semibold">{selectedColor}</span>
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {product.available_colors.map((c) => {
                      const active = selectedColor === c.name;
                      return (
                        <button
                          key={c.name}
                          type="button"
                          onClick={() => setSelectedColor(c.name)}
                          aria-label={c.name}
                          aria-pressed={active}
                          className={`min-h-[44px] px-3 py-1 rounded-full border inline-flex items-center gap-2 text-xs font-mono cursor-pointer transition-all ${
                            active
                              ? 'border-[var(--color-fuchsia)] bg-[var(--color-ice-blue)]/35 font-semibold'
                              : 'border-[var(--border-subtle)] bg-white hover:border-[var(--color-deep-blue)]'
                          }`}
                        >
                          <span
                            className="w-3 h-3 rounded-full border border-[var(--border-strong)]"
                            style={{ backgroundColor: c.hex }}
                          />
                          {c.name}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {error && <p role="alert">{error}</p>}
              {/* Sizes */}
              {product.available_sizes.length > 0 && (
                <div className="space-y-1.5">
                  <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--ink-muted)]">
                    SELECT SIZE
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {product.available_sizes.map((sz) => {
                      const stock = getStockForSize(sz);
                      const isOos = stock <= 0;
                      const active = selectedSize === sz;
                      return (
                        <button
                          key={sz}
                          type="button"
                          data-available={!isOos} onClick={() => setSelectedSize(sz)}
                          aria-pressed={active}
                          className={`min-w-[44px] min-h-[44px] px-3 font-mono text-xs rounded-full border transition-all cursor-pointer ${
                            isOos
                              ? active
                                ? 'bg-[var(--color-deep-blue)] border-[var(--color-fuchsia)] text-white'
                                : 'bg-gray-100 border-gray-300 text-gray-500 line-through hover:border-[var(--color-fuchsia)]'
                              : active
                                ? 'bg-[var(--color-fuchsia)] border-[var(--color-fuchsia)] text-white font-bold'
                                : 'bg-white border-[var(--border-strong)] text-[var(--color-deep-blue)] hover:border-[var(--color-fuchsia)]'
                          }`}
                        >
                          {sz}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {selectedSize && getStockForSize(selectedSize) <= 0 && (
                <BackInStockNotifyCard
                  product={product}
                  selectedSize={selectedSize}
                  selectedColor={selectedColor}
                />
              )}
            </div>

            <div className="pt-3 border-t border-[var(--border-subtle)] space-y-2.5 pb-[env(safe-area-inset-bottom)]">
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  aria-busy={pending} disabled={pending || Boolean(selectedSize && getStockForSize(selectedSize) <= 0)}
                  data-action="add" onClick={handleAdd}
                  className={`flex-1 min-h-[48px] px-5 py-3 font-mono text-xs font-semibold uppercase tracking-[0.16em] rounded-full flex items-center justify-center gap-2 active:scale-[0.98] transition-all cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                    addedConfirm
                      ? 'bg-[var(--color-deep-blue)] text-white'
                      : 'bg-[var(--color-fuchsia)] hover:bg-[var(--color-deep-blue)] text-white'
                  }`}
                >
                  {pending ? "Adding…" : addedConfirm ? (
                    <>
                      <Check className="w-4 h-4" /> Added to Bag
                    </>
                  ) : (
                    <>
                      <ShoppingBag className="w-4 h-4" /> Add to Bag
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => toggleWishlist(product.id, product)}
                  aria-label={wishlisted ? 'Remove from wishlist' : 'Save to wishlist'}
                  aria-pressed={wishlisted}
                  className={`min-w-[48px] min-h-[48px] rounded-full border flex items-center justify-center active:scale-95 transition-all cursor-pointer ${
                    wishlisted
                      ? 'bg-[var(--color-fuchsia)] border-[var(--color-fuchsia)] text-white animate-heart-pop'
                      : 'bg-white border-[var(--border-strong)] text-[var(--color-deep-blue)] hover:border-[var(--color-fuchsia)]'
                  }`}
                >
                  <Heart className={`w-4 h-4 ${wishlisted ? 'fill-current' : ''}`} />
                </button>
              </div>

              <div className="flex items-center justify-between gap-3 pt-1">
                <Link
                  to={`/products/${product.slug}`}
                  onClick={onClose}
                  className="inline-flex items-center gap-1.5 font-mono text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--color-deep-blue)] hover:text-[var(--color-fuchsia)]"
                >
                  Full Product Details &amp; Fit Assistant <ArrowRight className="w-3.5 h-3.5" />
                </Link>
                {addedConfirm && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      openDrawer('cart');
                    }}
                    className="font-mono text-[11px] font-bold uppercase text-[var(--color-fuchsia)] hover:underline cursor-pointer"
                  >
                    Open Bag
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );

  // A transformed catalog establishes a containing block for fixed descendants.
  return typeof document === 'undefined' ? panel : createPortal(panel, document.body);
}
