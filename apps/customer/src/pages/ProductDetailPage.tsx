import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Box,
  Check,
  ChevronRight,
  Eye,
  Heart,
  ShieldCheck,
  ShoppingBag,
  Truck,
} from 'lucide-react';
import { ProductCard } from '@/components/catalog/ProductCard';
import { CloudinaryImage } from '@/components/common/CloudinaryImage';
import { ProductReviewsSection } from '@/components/reviews/ProductReviewsSection';
import { Garment360Viewer } from '@/components/showroom/Garment360Viewer';
import { useStorefront } from '@/context/StorefrontContext';
import { PRODUCT_FIXTURES } from '@/data/catalogFixtures';
import { fetchProductBySlug, formatInr } from '@/services/catalogService';
import type { GarmentSize, Product } from '@/types/catalog';

export function ProductDetailPage() {
  const { slug } = useParams<{ slug: string }>();
  const { addToCart, toggleWishlist, isWishlisted } = useStorefront();

  const [product, setProduct] = useState<Product | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectedImageIdx, setSelectedImageIdx] = useState(0);
  const [viewMode, setViewMode] = useState<'gallery' | '3d'>('gallery');
  const [selectedSize, setSelectedSize] = useState<GarmentSize>('M');
  const [selectedColor, setSelectedColor] = useState<string>('');
  const [addedFeedback, setAddedFeedback] = useState(false);
  const feedbackTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (feedbackTimerRef.current !== null) {
        window.clearTimeout(feedbackTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setViewMode('gallery');
    setSelectedImageIdx(0);

    fetchProductBySlug(slug ?? '').then((res) => {
      if (!active) return;
      const loaded = res.data;
      setProduct(loaded);
      if (loaded) {
        setSelectedSize(loaded.available_sizes[0] ?? 'M');
        setSelectedColor(loaded.available_colors[0]?.name ?? 'Default');
      }
      setLoading(false);
    });

    return () => {
      active = false;
    };
  }, [slug]);

  const relatedProducts = useMemo(() => {
    if (!product) return PRODUCT_FIXTURES.slice(0, 4);
    const sameCategory = PRODUCT_FIXTURES.filter(
      (p) => p.id !== product.id && p.category === product.category
    );
    const others = PRODUCT_FIXTURES.filter(
      (p) => p.id !== product.id && p.category !== product.category
    );
    return [...sameCategory, ...others].slice(0, 4);
  }, [product]);

  if (loading) {
    return (
      <main className="min-h-screen bg-[var(--color-ice-blue)] py-12 sm:py-16">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
            <div className="lg:col-span-7 aspect-[4/5] bg-white border border-[var(--border-subtle)] animate-pulse rounded-arch" />
            <div className="lg:col-span-5 h-[520px] bg-white border border-[var(--border-subtle)] animate-pulse rounded-arch" />
          </div>
        </div>
      </main>
    );
  }

  if (!product) {
    return (
      <main className="min-h-screen bg-[var(--color-ice-blue)] py-20">
        <div className="max-w-xl mx-auto px-4 text-center bg-white border border-[var(--border-subtle)] p-10 rounded-arch">
          <p className="eyebrow-label text-[var(--color-fuchsia)] font-semibold">404 // ARCHIVE</p>
          <h1 className="editorial-heading text-3xl font-bold text-[var(--color-deep-blue)] uppercase mt-2">
            Garment Not Found
          </h1>
          <p className="text-sm text-[var(--ink-secondary)] mt-3">
            The requested silhouette could not be located in the active catalog.
          </p>
          <Link
            to="/collections/all"
            className="inline-flex items-center gap-2 mt-6 px-6 py-3 bg-[var(--color-fuchsia)] hover:bg-[var(--color-deep-blue)] text-white font-mono text-xs font-semibold uppercase tracking-[0.16em] rounded-arch transition-colors"
          >
            <ArrowLeft className="w-4 h-4" /> Browse All Garments
          </Link>
        </div>
      </main>
    );
  }

  const wishlisted = isWishlisted(product.id);
  const images = product.images;
  const activeImage = images[selectedImageIdx] ?? images[0];
  const selectedColorHex =
    product.available_colors.find((c) => c.name === selectedColor)?.hex ??
    product.available_colors[0]?.hex ??
    '#134371';

  const hasDiscount =
    product.compare_at_price_inr !== null && product.compare_at_price_inr > product.price_inr;
  const savingsInr = hasDiscount && product.compare_at_price_inr
    ? product.compare_at_price_inr - product.price_inr
    : 0;

  const handleAddToBag = () => {
    addToCart(product, selectedSize, selectedColor);
    setAddedFeedback(true);
    if (feedbackTimerRef.current !== null) {
      window.clearTimeout(feedbackTimerRef.current);
    }
    feedbackTimerRef.current = window.setTimeout(() => setAddedFeedback(false), 1800);
  };

  const totalStock = product.variants.reduce((sum, v) => sum + v.stock_qty, 0);

  return (
    <main className="min-h-screen bg-[var(--color-ice-blue)] text-[var(--color-deep-blue)]">
      {/* Top Breadcrumb Bar */}
      <div className="bg-[var(--color-deep-blue)] text-white border-b border-white/15">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 py-3.5 flex items-center justify-between gap-4">
          <nav
            aria-label="Breadcrumb"
            className="flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-[0.14em] text-[var(--color-ice-blue)] overflow-x-auto whitespace-nowrap"
          >
            <Link to="/" className="hover:text-white transition-colors">
              Home
            </Link>
            <ChevronRight className="w-3 h-3 shrink-0" />
            <Link
              to={`/collections/all?category=${product.category}`}
              className="hover:text-white transition-colors"
            >
              {product.category}
            </Link>
            <ChevronRight className="w-3 h-3 shrink-0" />
            <span className="text-white font-semibold truncate">{product.title}</span>
          </nav>

          <Link
            to="/collections/all"
            className="hidden sm:inline-flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-[0.14em] text-[var(--color-ice-blue)] hover:text-white transition-colors shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Back to Catalog
          </Link>
        </div>
      </div>

      {/* Main Split: Left Image Gallery | Right Specifications & Purchase Panel */}
      <section className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 py-8 sm:py-12">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-start">
          {/* Left: Product Image Gallery + Optional 360 View */}
          <div className="lg:col-span-7 space-y-4">
            {/* Gallery Mode Switcher */}
            <div className="flex items-center justify-between gap-3 bg-white border border-[var(--border-subtle)] p-2 rounded-arch">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setViewMode('gallery')}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 font-mono text-[11px] font-semibold uppercase tracking-[0.14em] rounded-sharp transition-colors ${
                    viewMode === 'gallery'
                      ? 'bg-[var(--color-fuchsia)] text-white'
                      : 'bg-[var(--color-ice-blue)]/50 text-[var(--color-deep-blue)] hover:bg-[var(--color-ice-blue)]'
                  }`}
                >
                  <Eye className="w-3.5 h-3.5" /> Editorial Gallery ({images.length})
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('3d')}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 font-mono text-[11px] font-semibold uppercase tracking-[0.14em] rounded-sharp transition-colors ${
                    viewMode === '3d'
                      ? 'bg-[var(--color-fuchsia)] text-white'
                      : 'bg-[var(--color-ice-blue)]/50 text-[var(--color-deep-blue)] hover:bg-[var(--color-ice-blue)]'
                  }`}
                >
                  <Box className="w-3.5 h-3.5" /> 360° 3D View
                </button>
              </div>
              <span className="hidden sm:inline font-mono text-[10px] uppercase tracking-[0.16em] text-[var(--ink-muted)] px-2">
                {product.sku_prefix}
              </span>
            </div>

            {viewMode === 'gallery' ? (
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-4">
                {/* Thumbnail Rail */}
                <div className="order-2 sm:order-1 sm:col-span-2 flex sm:flex-col gap-3">
                  {images.map((img, idx) => {
                    const active = idx === selectedImageIdx;
                    return (
                      <button
                        key={img.id}
                        type="button"
                        onClick={() => setSelectedImageIdx(idx)}
                        aria-label={`View angle ${idx + 1}: ${img.alt}`}
                        className={`relative aspect-[4/5] w-20 sm:w-full bg-white border overflow-hidden rounded-arch transition-all cursor-pointer ${
                          active
                            ? 'border-[var(--color-fuchsia)] ring-2 ring-[var(--color-fuchsia)]'
                            : 'border-[var(--border-subtle)] opacity-75 hover:opacity-100 hover:border-[var(--color-deep-blue)]'
                        }`}
                      >
                        <CloudinaryImage
                          publicId={img.public_id}
                          alt={img.alt}
                          loading="eager"
                          transforms={{ width: 200, crop: 'fill', aspectRatio: '4:5' }}
                          className="w-full h-full object-cover"
                          fallbackSpec={{
                            title: product.title,
                            code: product.sku_prefix,
                            tone: img.tone ?? 'navy',
                            silhouette: img.silhouette ?? 'blazer',
                            variant: img.variant ?? 'front',
                          }}
                        />
                      </button>
                    );
                  })}
                </div>

                {/* Primary Hero Photograph Frame (Natural untouched image) */}
                <div className="order-1 sm:order-2 sm:col-span-10 bg-white border border-[var(--border-subtle)] p-2 sm:p-3 rounded-arch pedestal-elevation">
                  <div className="relative aspect-[4/5] bg-[var(--color-ice-blue)]/35 overflow-hidden rounded-sharp">
                    <CloudinaryImage
                      publicId={activeImage?.public_id ?? ''}
                      alt={activeImage?.alt ?? product.title}
                      loading="eager"
                      transforms={{ width: 900, crop: 'fill', aspectRatio: '4:5' }}
                      className="w-full h-full object-cover"
                      fallbackSpec={{
                        title: product.title,
                        code: product.sku_prefix,
                        tone: activeImage?.tone ?? 'navy',
                        silhouette: activeImage?.silhouette ?? 'blazer',
                        variant: activeImage?.variant ?? 'front',
                      }}
                    />

                    {product.badge && (
                      <span
                        className={`absolute top-3 left-3 px-2.5 py-1 font-mono text-[10px] font-semibold uppercase tracking-[0.14em] rounded-sharp ${
                          hasDiscount
                            ? 'bg-[var(--color-fuchsia)] text-white'
                            : 'bg-[var(--color-deep-blue)] text-white'
                        }`}
                      >
                        {product.badge}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            ) : (
              <div className="bg-white border border-[var(--border-subtle)] p-2 rounded-arch pedestal-elevation">
                <Garment360Viewer product={product} selectedColorHex={selectedColorHex} />
              </div>
            )}
          </div>

          {/* Right: Specification & Add to Bag Panel */}
          <div className="lg:col-span-5 bg-white border border-[var(--border-subtle)] p-6 sm:p-8 rounded-arch space-y-6 lg:sticky lg:top-24">
            <div className="space-y-2 pb-5 border-b border-[var(--border-subtle)]">
              <div className="flex items-center justify-between gap-2">
                <span className="eyebrow-label text-[var(--color-fuchsia)] font-semibold">
                  {product.category} // {product.sku_prefix}
                </span>
                <span className="font-mono text-[10px] px-2 py-0.5 bg-[var(--color-ice-blue)] text-[var(--color-deep-blue)] font-semibold uppercase rounded-sharp">
                  {totalStock > 0 ? `IN STOCK · ${totalStock} UNITS` : 'READY TO SHIP'}
                </span>
              </div>

              <h1 className="editorial-heading text-2xl sm:text-3xl font-bold text-[var(--color-deep-blue)] uppercase">
                {product.title}
              </h1>

              <p className="text-sm text-[var(--ink-secondary)] leading-relaxed">
                {product.subtitle}
              </p>

              {/* Pricing */}
              <div className="flex flex-wrap items-baseline gap-3 pt-2">
                <span className="font-editorial text-3xl font-bold text-[var(--color-deep-blue)]">
                  {formatInr(product.price_inr)}
                </span>
                {hasDiscount && product.compare_at_price_inr && (
                  <span className="font-mono text-sm text-[var(--ink-muted)] line-through">
                    {formatInr(product.compare_at_price_inr)}
                  </span>
                )}
                {savingsInr > 0 && (
                  <span className="px-2 py-0.5 bg-[var(--color-fuchsia)] text-white font-mono text-[10px] font-semibold uppercase rounded-sharp">
                    SAVE {formatInr(savingsInr)}
                  </span>
                )}
              </div>
            </div>

            {/* Colorway Selection */}
            <div className="space-y-2.5">
              <p className="eyebrow-label text-[var(--color-deep-blue)] font-semibold">
                COLORWAY: <span className="text-[var(--ink-muted)]">{selectedColor}</span>
              </p>
              <div className="flex items-center gap-2.5">
                {product.available_colors.map((color) => {
                  const active = selectedColor === color.name;
                  return (
                    <button
                      key={color.name}
                      type="button"
                      onClick={() => setSelectedColor(color.name)}
                      title={color.name}
                      aria-label={`Select colorway ${color.name}`}
                      className={`w-8 h-8 rounded-sharp border transition-transform cursor-pointer ${
                        active
                          ? 'ring-2 ring-[var(--color-fuchsia)] ring-offset-2 border-[var(--color-deep-blue)] scale-110'
                          : 'border-[var(--border-strong)] opacity-85 hover:opacity-100'
                      }`}
                      style={{ backgroundColor: color.hex }}
                    />
                  );
                })}
              </div>
            </div>

            {/* Size Selection */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <p className="eyebrow-label text-[var(--color-deep-blue)] font-semibold">
                  SELECT SIZE: <span className="text-[var(--color-fuchsia)]">{selectedSize}</span>
                </p>
                <span className="font-mono text-[10px] text-[var(--ink-muted)] uppercase">
                  TAILORED FIT
                </span>
              </div>

              <div className="grid grid-cols-4 gap-2">
                {product.available_sizes.map((size) => {
                  const active = selectedSize === size;
                  return (
                    <button
                      key={size}
                      type="button"
                      onClick={() => setSelectedSize(size)}
                      aria-pressed={active}
                      className={`py-2.5 px-2 border font-mono text-xs uppercase transition-colors rounded-arch cursor-pointer ${
                        active
                          ? 'bg-[var(--color-fuchsia)] border-[var(--color-fuchsia)] text-white font-bold shadow-xs'
                          : 'bg-[var(--color-ice-blue)]/40 border-[var(--border-subtle)] text-[var(--color-deep-blue)] hover:border-[var(--color-fuchsia)]'
                      }`}
                    >
                      {size}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Primary & Wishlist CTAs */}
            <div className="space-y-3 pt-2">
              <button
                type="button"
                onClick={handleAddToBag}
                className={`w-full py-4 px-6 font-mono text-xs font-semibold uppercase tracking-[0.18em] flex items-center justify-center gap-2 transition-colors rounded-arch shadow-sm cursor-pointer ${
                  addedFeedback
                    ? 'bg-[var(--color-deep-blue)] text-white'
                    : 'bg-[var(--color-fuchsia)] hover:bg-[var(--color-deep-blue)] text-white'
                }`}
              >
                {addedFeedback ? (
                  <>
                    <Check className="w-4 h-4" /> ADDED TO BAG
                  </>
                ) : (
                  <>
                    <ShoppingBag className="w-4 h-4" /> ADD TO BAG — {formatInr(product.price_inr)}
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => toggleWishlist(product.id, product)}
                className={`w-full py-3.5 px-6 border font-mono text-xs font-semibold uppercase tracking-[0.16em] flex items-center justify-center gap-2 transition-colors rounded-arch cursor-pointer ${
                  wishlisted
                    ? 'bg-[var(--color-fuchsia)]/10 border-[var(--color-fuchsia)] text-[var(--color-fuchsia)]'
                    : 'bg-transparent border-[var(--color-deep-blue)] text-[var(--color-deep-blue)] hover:bg-[var(--color-deep-blue)] hover:text-white'
                }`}
              >
                <Heart className={`w-4 h-4 ${wishlisted ? 'fill-current' : ''}`} />
                {wishlisted ? 'SAVED IN ARCHIVE WISHLIST' : 'SAVE TO WISHLIST'}
              </button>
            </div>

            {/* Architectural Textile Specs */}
            <div className="p-4 bg-[var(--color-ice-blue)]/65 border border-[var(--border-subtle)] rounded-arch space-y-2">
              <p className="eyebrow-label text-[var(--color-fuchsia)] font-semibold">
                TEXTILE &amp; CONSTRUCTION
              </p>
              <p className="text-xs sm:text-sm text-[var(--color-deep-blue)] leading-relaxed">
                {product.fabric_spec}
              </p>
            </div>

            {/* Delivery & Security Guarantees */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-[var(--border-subtle)]">
              <div className="flex items-start gap-2.5 text-xs text-[var(--ink-secondary)]">
                <Truck className="w-4 h-4 text-[var(--color-fuchsia)] shrink-0 mt-0.5" />
                <span>24H Ready Dispatch via Shiprocket Express</span>
              </div>
              <div className="flex items-start gap-2.5 text-xs text-[var(--ink-secondary)]">
                <ShieldCheck className="w-4 h-4 text-[var(--color-fuchsia)] shrink-0 mt-0.5" />
                <span>30-Day Tailored Size Exchange Guarantee</span>
              </div>
            </div>
          </div>
        </div>

        {/* Customer Product Reviews & Ratings (Phase 5) */}
        <ProductReviewsSection
          productId={product.id}
          productTitle={product.title}
        />

        {/* Related Products Section */}
        <div className="mt-16 pt-12 border-t border-[var(--border-subtle)]">
          <div className="flex items-end justify-between gap-4 mb-8">
            <div>
              <p className="eyebrow-label text-[var(--color-fuchsia)] font-semibold">
                PAIR WITH THIS SILHOUETTE
              </p>
              <h2 className="editorial-heading text-2xl sm:text-3xl font-bold text-[var(--color-deep-blue)] uppercase mt-1">
                Complementary Collection Pieces
              </h2>
            </div>
            <Link
              to="/collections/all"
              className="hidden sm:inline-flex items-center gap-1.5 px-4 py-2 border border-[var(--color-deep-blue)] text-[var(--color-deep-blue)] hover:bg-[var(--color-deep-blue)] hover:text-white font-mono text-xs font-semibold uppercase tracking-[0.14em] rounded-arch transition-colors"
            >
              View All
            </Link>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-5">
            {relatedProducts.map((item) => (
              <ProductCard key={item.id} product={item} />
            ))}
          </div>
        </div>
      </section>
    </main>
  );
}
