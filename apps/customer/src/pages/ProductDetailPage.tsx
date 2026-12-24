import { productImageSource } from '@/types/catalog';
import { galleryMedia } from '@/lib/galleryMedia';
import { BrandLoad } from '@/components/common/Feedback';
import { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Box,
  Check,
  ChevronLeft,
  ChevronRight,
  Eye,
  Heart,
  MapPin,
  Minus,
  PlayCircle,
  Plus,
  Ruler,

  ShoppingBag,
  SlidersHorizontal,
  Star,

  X,
  ZoomIn,
} from 'lucide-react';
import { ProductCard } from '@/components/catalog/ProductCard';
import { CloudinaryImage } from '@/components/common/CloudinaryImage';
import { ProductReviewsSection } from '@/components/reviews/ProductReviewsSection';
import { CompleteTheFitSection } from '@/components/pdp/CompleteTheFitSection';
import { BackInStockNotifyCard } from '@/components/catalog/BackInStockNotifyCard';

import { useStorefront } from '@/context/StorefrontContext';
import { resolveProductFitProfile } from '@/lib/fitRecommendation';
import {
  fetchCatalogProducts,
  fetchProductBySlug,
  formatInr,
  getProductTotalStock,
  getVariantStock,
} from '@/services/catalogService';
import {
  checkPincodeServiceability,
  type PincodeServiceabilityResult,
} from '@/services/deliveryService';
import { getProductRatingSummary } from '@/services/reviewsService';
import type { GarmentSize, Product } from '@/types/catalog';
import type { ReviewRatingBreakdown } from '@/types/reviews';

const Garment360Viewer = lazy(() =>
  import('@/components/showroom/Garment360Viewer').then(m => ({ default: m.Garment360Viewer }))
);

const FitAssistantModal = lazy(() =>
  import('@/components/fit/FitAssistantModal').then((m) => ({
    default: m.FitAssistantModal,
  }))
);

const ProductSizeChartModal = lazy(() =>
  import('@/components/fit/ProductSizeChartModal').then((m) => ({
    default: m.ProductSizeChartModal,
  }))
);

export function ProductDetailPage() {
  const { slug } = useParams<{ slug: string }>();
  const navigate = useNavigate();
  const { addToCart, toggleWishlist, isWishlisted, cartSyncError } = useStorefront();

  const [product, setProduct] = useState<Product | null>(null);
  const [relatedCatalog, setRelatedCatalog] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [retryNonce, setRetryNonce] = useState(0);
  const [selectedImageIdx, setSelectedImageIdx] = useState(0);
  const [failedVideo, setFailedVideo] = useState<string>();
  const [viewMode, setViewMode] = useState<'gallery' | '3d' | 'video'>('gallery');
  const [zoomOpen, setZoomOpen] = useState(false);

  // Strict explicit customer size selection — NEVER silently auto-selects first size
  const [adding, setAdding] = useState(false);
  const [selectedSize, setSelectedSize] = useState<GarmentSize | undefined>(undefined);
  const [selectedColor, setSelectedColor] = useState<string>('');
  const [quantity, setQuantity] = useState(1);

  const [purchaseError, setPurchaseError] = useState<string | null>(null);
  const [addedFeedback, setAddedFeedback] = useState(false);
  const [buyingNow, setBuyingNow] = useState(false);

  const [fitAssistantOpen, setFitAssistantOpen] = useState(false);
  const [sizeChartOpen, setSizeChartOpen] = useState(false);
  const [sizeChartSource, setSizeChartSource] = useState<'pdp' | 'fit_assistant'>('pdp');
  const [assistantAppliedSize, setAssistantAppliedSize] = useState<GarmentSize | null>(null);

  const [ratingSummary, setRatingSummary] = useState<ReviewRatingBreakdown | null>(null);

  // Delivery & COD checker
  const [pincodeInput, setPincodeInput] = useState('');
  const [checkingPincode, setCheckingPincode] = useState(false);
  const [deliveryResult, setDeliveryResult] = useState<PincodeServiceabilityResult | null>(null);

  const touchStartXRef = useRef<number | null>(null);
  const feedbackTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (cartSyncError) {
      setAddedFeedback(false);
      setPurchaseError(cartSyncError);
    }
  }, [cartSyncError]);

  useEffect(() => {
    return () => {
      if (feedbackTimerRef.current !== null) {
        window.clearTimeout(feedbackTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!zoomOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setZoomOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [zoomOpen]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setViewMode('gallery');
    setSelectedImageIdx(0);
    setZoomOpen(false);
    setFitAssistantOpen(false);
    setSizeChartOpen(false);
    setAssistantAppliedSize(null);
    setSelectedSize(undefined);
    setQuantity(1);
    setPurchaseError(null);
    setErrorMessage(null);
    setRatingSummary(null);
    setDeliveryResult(null);

    fetchProductBySlug(slug ?? '').then((res) => {
      if (!active) return;
      const loaded = res.data;
      setProduct(loaded);
      setErrorMessage(res.errorMessage ?? null);
      if (loaded) {
        setSelectedColor(loaded.available_colors[0]?.name ?? 'Default');
        getProductRatingSummary(loaded.id)
          .then((sumRes) => {
            if (active && sumRes && sumRes.totalReviews > 0) {
              setRatingSummary(sumRes);
            }
          })
          .catch(() => {
            // Leave rating badge absent if review summary fails
          });
        fetchCatalogProducts({
          collection: 'all',
          categories: [],
          sizes: [],
          colors: [],
          sort: 'featured',
          page: 1,
          limit: 12,
        }).then((catRes) => {
          if (active && !catRes.errorMessage) {
            setRelatedCatalog(catRes.products);
          } else if (active) {
            setRelatedCatalog([]);
          }
        });
      } else {
        setRelatedCatalog([]);
      }
      setLoading(false);
    });

    return () => {
      active = false;
    };
  }, [slug, retryNonce]);

  const relatedProducts = useMemo(() => {
    if (!product || relatedCatalog.length === 0) return [];
    const sameCategory = relatedCatalog.filter(
      (p) => p.id !== product.id && p.category === product.category
    );
    const others = relatedCatalog.filter(
      (p) => p.id !== product.id && p.category !== product.category
    );
    return [...sameCategory, ...others].slice(0, 4);
  }, [product, relatedCatalog]);

  if (loading) {
    return (
      <main className="min-h-screen bg-[var(--color-ice-blue)] py-12 sm:py-16">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10">
          <BrandLoad label="Loading garment" />
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
            <div className="lg:col-span-7 aspect-[4/5] bg-white border border-[var(--border-subtle)] animate-pulse rounded-2xl" />
            <div className="lg:col-span-5 h-[520px] bg-white border border-[var(--border-subtle)] animate-pulse rounded-2xl" />
          </div>
        </div>
      </main>
    );
  }

  if (!product && errorMessage) {
    return (
      <main className="min-h-screen bg-[var(--color-ice-blue)] py-20">
        <div role="alert" className="max-w-xl mx-auto px-4 text-center bg-white border border-[var(--border-strong)] p-10 rounded-2xl space-y-4">
          <p className="eyebrow-label text-[var(--color-fuchsia)] font-semibold">CATALOG UNAVAILABLE</p>
          <h1 className="editorial-heading text-3xl font-bold text-[var(--color-deep-blue)] uppercase">
            Unable to Load Garment
          </h1>
          <p className="text-sm text-[var(--ink-secondary)]">
            {errorMessage}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => setRetryNonce((n) => n + 1)}
              className="inline-flex items-center gap-2 min-h-[44px] px-6 py-3 bg-[var(--color-deep-blue)] hover:bg-[var(--color-fuchsia)] text-white font-mono text-xs font-semibold uppercase tracking-[0.16em] rounded-full transition-colors cursor-pointer"
            >
              Retry
            </button>
            <Link
              to="/collections/all"
              className="inline-flex items-center gap-2 min-h-[44px] px-6 py-3 border border-[var(--color-deep-blue)] text-[var(--color-deep-blue)] hover:bg-[var(--color-deep-blue)] hover:text-white font-mono text-xs font-semibold uppercase tracking-[0.16em] rounded-full transition-colors"
            >
              <ArrowLeft className="w-4 h-4" /> Browse All Garments
            </Link>
          </div>
        </div>
      </main>
    );
  }

  if (!product) {
    return (
      <main className="min-h-screen bg-[var(--color-ice-blue)] py-20">
        <div className="max-w-xl mx-auto px-4 text-center bg-white border border-[var(--border-subtle)] p-10 rounded-2xl">
          <p className="eyebrow-label text-[var(--color-fuchsia)] font-semibold">404 // ARCHIVE</p>
          <h1 className="editorial-heading text-3xl font-bold text-[var(--color-deep-blue)] uppercase mt-2">
            Garment Not Found
          </h1>
          <p className="text-sm text-[var(--ink-secondary)] mt-3">
            The requested silhouette could not be located in the active catalog.
          </p>
          <Link
            to="/collections/all"
            className="inline-flex items-center gap-2 mt-6 min-h-[44px] px-6 py-3 bg-[var(--color-fuchsia)] hover:bg-[var(--color-deep-blue)] text-white font-mono text-xs font-semibold uppercase tracking-[0.16em] rounded-full transition-colors"
          >
            <ArrowLeft className="w-4 h-4" /> Browse All Garments
          </Link>
        </div>
      </main>
    );
  }

  const wishlisted = isWishlisted(product.id);
  const resolvedFit = resolveProductFitProfile(product);
  const images = galleryMedia(product);
  const activeImage = images[selectedImageIdx] ?? images[0];
  const productVideoUrl = product.assets3d?.productVideo;
  const selectedColorHex =
    product.available_colors.find((c) => c.name === selectedColor)?.hex ??
    product.available_colors[0]?.hex ??
    '#134371';

  const hasDiscount =
    product.compare_at_price_inr !== null && product.compare_at_price_inr > product.price_inr;
  const savingsInr =
    hasDiscount && product.compare_at_price_inr
      ? product.compare_at_price_inr - product.price_inr
      : 0;
  const discountPercent =
    hasDiscount && product.compare_at_price_inr
      ? Math.round((savingsInr / product.compare_at_price_inr) * 100)
      : 0;

  const totalStock = getProductTotalStock(product);
  const requiresSize = product.available_sizes.length > 0;
  const selectedVariantStock = selectedSize
    ? getVariantStock(product, selectedSize, selectedColor)
    : totalStock;
  const isSelectedSizeOutOfStock =
    selectedSize !== undefined &&
    selectedVariantStock !== null &&
    selectedVariantStock <= 0;
  const maxPurchasableQty =
    selectedVariantStock !== null && selectedVariantStock > 0
      ? Math.min(10, selectedVariantStock)
      : 10;

  const validateAndAdd = async (): Promise<boolean> => {
    setPurchaseError(null);
    if (requiresSize && !selectedSize) {
      setPurchaseError('Please select a garment size before adding to bag.');
      return false;
    }
    if (isSelectedSizeOutOfStock || totalStock === 0) {
      setPurchaseError(
        `Selected option${selectedSize ? ` (Size ${selectedSize})` : ''} is currently out of stock.`
      );
      return false;
    }
    if (adding || quantity > maxPurchasableQty) {
      setPurchaseError('Check the selected quantity and try again.');
      return false;
    }
    setAdding(true);
    try {
      return await addToCart(product, selectedSize, selectedColor, quantity) !== false;
    } finally { setAdding(false); }
  };

  const handleAddToBag = async () => {
    if (!(await validateAndAdd())) return;
    setAddedFeedback(true);
    if (feedbackTimerRef.current !== null) {
      window.clearTimeout(feedbackTimerRef.current);
    }
    feedbackTimerRef.current = window.setTimeout(() => setAddedFeedback(false), 1800);
  };

  const handleBuyNow = async () => {
    if (buyingNow) return;
    if (!(await validateAndAdd())) return;
    setBuyingNow(true);
    navigate('/checkout');
  };

  const handleCheckPincode = async (e: React.FormEvent) => {
    e.preventDefault();
    setCheckingPincode(true);
    const res = await checkPincodeServiceability(pincodeInput, product.price_inr);
    setDeliveryResult(res);
    setCheckingPincode(false);
  };

  const handleNextImage = () => {
    if (images.length <= 1) return;
    setSelectedImageIdx((prev) => (prev + 1) % images.length);
  };

  const handlePrevImage = () => {
    if (images.length <= 1) return;
    setSelectedImageIdx((prev) => (prev - 1 + images.length) % images.length);
  };

  return (
    <main className="vd-detail min-h-screen bg-[var(--color-ice-blue)] text-[var(--color-deep-blue)] pb-24 lg:pb-12">
      {/* Top Breadcrumb Bar */}
      <div className="bg-[var(--color-deep-blue)] text-white border-b border-white/15">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 py-3.5 flex items-center justify-between gap-4">
          <nav
            aria-label="Breadcrumb"
            className="flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-[0.14em] text-[var(--color-ice-blue)] overflow-x-auto no-scrollbar whitespace-nowrap"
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
      <section className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 py-6 sm:py-10 lg:py-12">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-7 lg:gap-10 items-start">
          {/* Left: Product Image Gallery + Video + 360 View */}
          <div className="lg:col-span-7 space-y-4">
            {/* Gallery Mode Switcher */}
            <div className="vd-gallery-tabs flex items-center justify-between gap-2 bg-white border border-[var(--border-subtle)] p-2 rounded-2xl overflow-x-auto no-scrollbar">
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setViewMode('gallery')}
                  className={`inline-flex items-center gap-1.5 min-h-[40px] px-3.5 py-2 font-mono text-[11px] font-semibold uppercase tracking-[0.14em] rounded-full transition-colors cursor-pointer ${
                    viewMode === 'gallery'
                      ? 'bg-[var(--color-fuchsia)] text-white'
                      : 'bg-[var(--color-ice-blue)]/50 text-[var(--color-deep-blue)] hover:bg-[var(--color-ice-blue)]'
                  }`}
                >
                  <Eye className="w-3.5 h-3.5" /> Gallery ({images.length})
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('3d')}
                  className={`inline-flex items-center gap-1.5 min-h-[40px] px-3.5 py-2 font-mono text-[11px] font-semibold uppercase tracking-[0.14em] rounded-full transition-colors cursor-pointer ${
                    viewMode === '3d'
                      ? 'bg-[var(--color-fuchsia)] text-white'
                      : 'bg-[var(--color-ice-blue)]/50 text-[var(--color-deep-blue)] hover:bg-[var(--color-ice-blue)]'
                  }`}
                >
                  <Box className="w-3.5 h-3.5" /> 360° 3D View
                </button>
                {productVideoUrl && productVideoUrl !== failedVideo && (
                  <button
                    type="button"
                    onClick={() => setViewMode('video')}
                    className={`inline-flex items-center gap-1.5 min-h-[40px] px-3.5 py-2 font-mono text-[11px] font-semibold uppercase tracking-[0.14em] rounded-full transition-colors cursor-pointer ${
                      viewMode === 'video'
                        ? 'bg-[var(--color-fuchsia)] text-white'
                        : 'bg-[var(--color-ice-blue)]/50 text-[var(--color-deep-blue)] hover:bg-[var(--color-ice-blue)]'
                    }`}
                  >
                    <PlayCircle className="w-3.5 h-3.5" /> Fit Video
                  </button>
                )}
              </div>
              <span className="hidden sm:inline font-mono text-[10px] uppercase tracking-[0.16em] text-[var(--ink-muted)] px-2">
                {product.sku_prefix}
              </span>
            </div>

            {productVideoUrl && productVideoUrl === failedVideo && (
              <p role="status">Fit video unavailable. Showing product images.</p>
            )}
            {product.available_colors.length > 1 && <p className="text-xs">Gallery shared across colors.</p>}
            {viewMode === 'gallery' ? (
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3.5 sm:gap-4">
                {/* Thumbnail Rail */}
                <div className="order-2 sm:order-1 sm:col-span-2 flex sm:flex-col gap-2.5 overflow-x-auto no-scrollbar">
                  {images.map((img, idx) => {
                    const active = idx === selectedImageIdx;
                    return (
                      <button
                        key={img.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setSelectedImageIdx(idx)}
                        aria-label={`View angle ${idx + 1}: ${img.alt}`}
                        className={`relative aspect-[4/5] w-16 sm:w-full shrink-0 bg-white border overflow-hidden rounded-xl transition-all cursor-pointer ${
                          active
                            ? 'border-[var(--color-fuchsia)] ring-2 ring-[var(--color-fuchsia)]'
                            : 'border-[var(--border-subtle)] opacity-75 hover:opacity-100 hover:border-[var(--color-deep-blue)]'
                        }`}
                      >
                        <CloudinaryImage
                          publicId={productImageSource(img)}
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

                {/* Primary Swipeable & Zoomable Hero Photo Frame */}
                <div className="vd-gallery-picture order-1 sm:order-2 sm:col-span-10 bg-white border border-[var(--border-subtle)] p-2 sm:p-3 rounded-2xl pedestal-elevation">
                  <div
                    onTouchStart={(e) => {
                      touchStartXRef.current = e.touches[0]?.clientX ?? null;
                    }}
                    onTouchEnd={(e) => {
                      if (touchStartXRef.current === null) return;
                      const delta = (e.changedTouches[0]?.clientX ?? 0) - touchStartXRef.current;
                      touchStartXRef.current = null;
                      if (Math.abs(delta) < 40) return;
                      if (delta < 0) handleNextImage();
                      else handlePrevImage();
                    }}
                    className="relative aspect-[4/5] bg-[var(--color-ice-blue)]/35 overflow-hidden rounded-xl"
                  >
                    <CloudinaryImage
                      key={selectedImageIdx}
                      sizes="(max-width: 767px) 95vw, 50vw"
                      publicId={productImageSource(activeImage)}
                      alt={activeImage?.alt ?? product.title}
                      loading="eager"
                      transforms={{ width: 900, crop: 'fill', aspectRatio: '4:5' }}
                      className="w-full h-full object-cover gallery-frame transition-opacity duration-300"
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
                        className={`absolute top-3 left-3 px-3 py-1 font-mono text-[10px] font-semibold uppercase tracking-[0.14em] rounded-full ${
                          hasDiscount
                            ? 'bg-[var(--color-fuchsia)] text-white'
                            : 'bg-[var(--color-deep-blue)] text-white'
                        }`}
                      >
                        {product.badge}
                      </span>
                    )}

                    <button
                      type="button"
                      onClick={() => setZoomOpen(true)}
                      aria-label="Enlarge product image"
                      className="absolute top-3 right-3 w-10 h-10 rounded-full bg-white/95 border border-[var(--border-subtle)] text-[var(--color-deep-blue)] hover:text-[var(--color-fuchsia)] flex items-center justify-center shadow-sm cursor-pointer"
                    >
                      <ZoomIn className="w-4 h-4" />
                    </button>

                    {images.length > 1 && (
                      <>
                        <button
                          type="button"
                          onClick={handlePrevImage}
                          aria-label="Previous image"
                          className="absolute left-2.5 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-white/90 border border-[var(--border-subtle)] text-[var(--color-deep-blue)] flex items-center justify-center shadow-xs cursor-pointer"
                        >
                          <ChevronLeft className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={handleNextImage}
                          aria-label="Next image"
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-white/90 border border-[var(--border-subtle)] text-[var(--color-deep-blue)] flex items-center justify-center shadow-xs cursor-pointer"
                        >
                          <ChevronRight className="w-4 h-4" />
                        </button>
                        <span className="absolute bottom-3 right-3 px-2.5 py-1 bg-[#134371]/85 text-white font-mono text-[10px] rounded-full">
                          {selectedImageIdx + 1} / {images.length}
                        </span>
                      </>
                    )}
                  </div>
                </div>
              </div>
            ) : viewMode === 'video' && productVideoUrl ? (
              <div className="bg-white border border-[var(--border-subtle)] p-2 sm:p-3 rounded-2xl pedestal-elevation">
                <div className="aspect-[4/5] rounded-xl overflow-hidden bg-black">
                  <video
                    src={productVideoUrl}
                    aria-label={product.title + ' fit video'}
                    onError={() => {
                      setFailedVideo(productVideoUrl);
                      setViewMode('gallery');
                    }}
                    controls
                    playsInline
                    muted
                    loop
                    className="w-full h-full object-cover"
                  />
                </div>
              </div>
            ) : (
              <div className="bg-white border border-[var(--border-subtle)] p-2 rounded-2xl pedestal-elevation">
                <Suspense fallback={<BrandLoad label="Loading garment viewer" />}>
                  <Garment360Viewer product={product} selectedColorHex={selectedColorHex} />
                </Suspense>
              </div>
            )}
          </div>

          {/* Right: Specification, Size Guide, Delivery Check & Purchase Panel */}
          <div className="vd-purchase vd-buy-panel lg:col-span-5 bg-white border border-[var(--border-subtle)] p-5 sm:p-8 rounded-2xl space-y-5 lg:sticky lg:top-24">
            <div className="space-y-2 pb-4 border-b border-[var(--border-subtle)]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="eyebrow-label text-[var(--color-fuchsia)] font-semibold">
                  {product.category} // {product.sku_prefix}
                </span>
                <span
                  className={`font-mono text-[10px] px-2.5 py-0.5 font-semibold uppercase rounded-full ${
                    totalStock === 0
                      ? 'bg-[var(--color-fuchsia)] text-white'
                      : 'bg-[var(--color-ice-blue)] text-[var(--color-deep-blue)]'
                  }`}
                >
                  {totalStock === null
                    ? 'CATALOG EDITION'
                    : totalStock > 0
                      ? `IN STOCK · ${totalStock} UNITS`
                      : 'OUT OF STOCK'}
                </span>
              </div>

              <h1 className="editorial-heading text-2xl sm:text-3xl font-bold text-[var(--color-deep-blue)] uppercase">
                {product.title}
              </h1>

              <p className="text-sm text-[var(--ink-secondary)] leading-relaxed">
                {product.subtitle}
              </p>

              {ratingSummary && ratingSummary.averageRating !== null && ratingSummary.totalReviews > 0 && (
                <a
                  href="#pdp-reviews"
                  className="inline-flex items-center gap-1.5 font-mono text-xs text-[var(--color-deep-blue)] hover:text-[var(--color-fuchsia)] pt-1"
                >
                  <Star className="w-3.5 h-3.5 text-[var(--color-fuchsia)] fill-current" />
                  <span className="font-bold">{ratingSummary.averageRating.toFixed(1)}</span>
                  <span className="text-[var(--ink-muted)]">
                    ({ratingSummary.totalReviews} {ratingSummary.totalReviews === 1 ? 'review' : 'reviews'})
                  </span>
                </a>
              )}

              {/* Pricing Hierarchy */}
              <div className="flex flex-wrap items-baseline gap-3 pt-1">
                <span className="vd-price font-editorial text-3xl font-bold text-[var(--color-deep-blue)]">
                  {formatInr(product.price_inr)}
                </span>
                {hasDiscount && product.compare_at_price_inr && (
                  <span className="font-mono text-sm text-[var(--ink-muted)] line-through">
                    {formatInr(product.compare_at_price_inr)}
                  </span>
                )}
                {discountPercent > 0 && (
                  <span className="px-2.5 py-0.5 bg-[var(--color-fuchsia)] text-white font-mono text-[10px] font-semibold uppercase rounded-full">
                    {discountPercent}% OFF · SAVE {formatInr(savingsInr)}
                  </span>
                )}
              </div>
            </div>

            {/* Colorway Selection */}
            <div className="space-y-2">
              <p className="eyebrow-label text-[var(--color-deep-blue)] font-semibold">
                COLORWAY: <span className="text-[var(--ink-muted)]">{selectedColor}</span>
              </p>
              <div className="flex flex-wrap items-center gap-2.5">
                {product.available_colors.map((color) => {
                  const active = selectedColor === color.name;
                  return (
                    <button
                      key={color.name}
                      type="button"
                      onClick={() => {
                        setSelectedColor(color.name);
                        setPurchaseError(null);
                      }}
                      title={color.name}
                      aria-pressed={active}
                      aria-label={`Select colorway ${color.name}`}
                      className={`w-9 h-9 rounded-full border transition-transform cursor-pointer ${
                        active
                          ? 'ring-2 ring-[var(--color-fuchsia)] ring-offset-2 border-[var(--color-deep-blue)] scale-105'
                          : 'border-[var(--border-strong)] opacity-85 hover:opacity-100'
                      }`}
                      style={{ backgroundColor: color.hex }}
                    />
                  );
                })}
              </div>
            </div>

            {/* Size Selection & VIDEYA Smart Fit Assistant */}
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="eyebrow-label text-[var(--color-deep-blue)] font-semibold">
                  SELECT SIZE:{' '}
                  <span className="text-[var(--color-fuchsia)]">
                    {selectedSize ?? (requiresSize ? 'Choose size' : 'One Size')}
                  </span>
                </p>
                {resolvedFit.fitLabel && (
                  <span className="font-mono text-[10px] px-2.5 py-0.5 bg-[var(--color-ice-blue)] text-[var(--color-deep-blue)] font-semibold uppercase rounded-full">
                    {resolvedFit.fitLabel}
                  </span>
                )}
              </div>

              {requiresSize && (
                <div className="vd-size-grid grid grid-cols-4 gap-2">
                  {product.available_sizes.map((size) => {
                    const active = selectedSize === size;
                    const stock = getVariantStock(product, size, selectedColor);
                    const isOos = stock !== null && stock <= 0;
                    return (
                      <button
                        key={size}
                        type="button"
                        disabled={isOos}
                        aria-disabled={isOos}
                        aria-pressed={active}
                        onClick={() => {
                          setSelectedSize(size);
                          setPurchaseError(null);
                          setQuantity(1);
                          if (assistantAppliedSize && assistantAppliedSize !== size) {
                            setAssistantAppliedSize(null);
                          }
                        }}
                        className={`min-h-[44px] py-2 px-2 border font-mono text-xs uppercase transition-all rounded-xl ${
                          isOos
                            ? 'bg-gray-100 border-gray-200 text-gray-400 line-through cursor-not-allowed'
                            : active
                              ? 'bg-[var(--color-fuchsia)] border-[var(--color-fuchsia)] text-white font-bold shadow-xs cursor-pointer'
                              : 'bg-[var(--color-ice-blue)]/40 border-[var(--border-subtle)] text-[var(--color-deep-blue)] hover:border-[var(--color-fuchsia)] cursor-pointer'
                        }`}
                      >
                        {size}
                      </button>
                    );
                  })}
                </div>
              )}

              {selectedSize && selectedVariantStock !== null && (
                <p className="font-mono text-[11px] text-[var(--ink-secondary)]">
                  {selectedVariantStock > 0
                    ? `Size ${selectedSize} (${selectedColor}): ${selectedVariantStock} in stock`
                    : `Size ${selectedSize} (${selectedColor}) is out of stock`}
                </p>
              )}

              {assistantAppliedSize === selectedSize && selectedSize && (
                <p className="font-mono text-[11px] text-[var(--color-deep-blue)] bg-[var(--color-ice-blue)]/55 border-l-2 border-[var(--color-fuchsia)] px-3 py-1.5 rounded-r-lg">
                  Selected via <strong>VIDEYA Fit Assistant</strong> · Size {assistantAppliedSize}
                </p>
              )}

              {resolvedFit.fitGuidance && (
                <p className="text-xs text-[var(--ink-secondary)] leading-relaxed">
                  {resolvedFit.fitGuidance}
                </p>
              )}

              <div className="flex flex-wrap items-center gap-2 pt-0.5">
                {resolvedFit.sizingCategory !== 'non_sized' && (
                  <button
                    type="button"
                    onClick={() => setFitAssistantOpen(true)}
                    className="inline-flex items-center gap-1.5 min-h-[40px] px-4 py-2 border border-[var(--color-deep-blue)] bg-white hover:bg-[var(--color-deep-blue)] hover:text-white text-[var(--color-deep-blue)] font-mono text-[11px] font-semibold uppercase tracking-[0.12em] rounded-full transition-colors cursor-pointer"
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5" />
                    Find My Size
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    setSizeChartSource('pdp');
                    setSizeChartOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 min-h-[40px] px-4 py-2 border border-[var(--border-strong)] bg-[var(--color-ice-blue)]/35 hover:border-[var(--color-fuchsia)] hover:text-[var(--color-fuchsia)] text-[var(--color-deep-blue)] font-mono text-[11px] font-semibold uppercase tracking-[0.12em] rounded-full transition-colors cursor-pointer"
                >
                  <Ruler className="w-3.5 h-3.5" />
                  Size Chart
                </button>
              </div>
            </div>

            {/* Quantity Picker & Primary / Buy Now / Wishlist CTAs */}
            <div className="space-y-3 pt-1">
              <div className="flex items-center justify-between">
                <span className="font-mono text-[11px] uppercase tracking-[0.12em] text-[var(--ink-muted)]">
                  QUANTITY
                </span>
                <div className="inline-flex items-center border border-[var(--border-strong)] rounded-full overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                    aria-label="Decrease quantity"
                    className="w-10 h-10 flex items-center justify-center hover:bg-[var(--color-ice-blue)]/45 cursor-pointer"
                  >
                    <Minus className="w-3.5 h-3.5" />
                  </button>
                  <span className="w-9 text-center font-mono text-xs font-bold">{quantity}</span>
                  <button
                    type="button"
                    onClick={() => setQuantity((q) => Math.min(maxPurchasableQty, q + 1))}
                    aria-label="Increase quantity"
                    className="w-10 h-10 flex items-center justify-center hover:bg-[var(--color-ice-blue)]/45 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {purchaseError && (
                <div
                  role="alert"
                  className="p-3 bg-[var(--color-fuchsia)]/10 border border-[var(--color-fuchsia)] rounded-xl flex items-start gap-2 text-xs text-[var(--color-deep-blue)]"
                >
                  <AlertCircle className="w-4 h-4 text-[var(--color-fuchsia)] shrink-0 mt-0.5" />
                  <span>{purchaseError}</span>
                </div>
              )}

              {(isSelectedSizeOutOfStock || totalStock === 0) && (
                <BackInStockNotifyCard
                  product={product}
                  selectedSize={selectedSize}
                  selectedColor={selectedColor}
                />
              )}

              <div className="vd-actions grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  disabled={adding || isSelectedSizeOutOfStock || totalStock === 0}
                  data-action="add" onClick={handleAddToBag}
                  className={`min-h-[48px] py-3.5 px-5 font-mono text-xs font-semibold uppercase tracking-[0.16em] flex items-center justify-center gap-2 transition-all rounded-full shadow-sm ${
                    isSelectedSizeOutOfStock || totalStock === 0
                      ? 'bg-gray-200 text-gray-500 cursor-not-allowed'
                      : addedFeedback
                        ? 'bg-[var(--color-deep-blue)] text-white cursor-pointer'
                        : 'bg-[var(--color-fuchsia)] hover:bg-[var(--color-deep-blue)] text-white cursor-pointer active:scale-[0.98]'
                  }`}
                >
                  {addedFeedback ? (
                    <>
                      <Check className="w-4 h-4" /> ADDED TO BAG
                    </>
                  ) : (
                    <>
                      <ShoppingBag className="w-4 h-4" /> ADD TO BAG
                    </>
                  )}
                </button>

                <button
                  type="button"
                  disabled={adding || buyingNow || isSelectedSizeOutOfStock || totalStock === 0}
                  data-action="buy" onClick={handleBuyNow}
                  className="min-h-[48px] py-3.5 px-5 bg-[var(--color-deep-blue)] hover:bg-[var(--color-fuchsia)] disabled:opacity-45 text-white font-mono text-xs font-semibold uppercase tracking-[0.16em] flex items-center justify-center gap-2 transition-all rounded-full cursor-pointer active:scale-[0.98]"
                >
                  BUY NOW <ArrowRight className="w-4 h-4" />
                </button>
              </div>

              <button
                type="button"
                onClick={() => toggleWishlist(product.id, product)}
                className={`w-full min-h-[44px] py-3 px-6 border font-mono text-xs font-semibold uppercase tracking-[0.16em] flex items-center justify-center gap-2 transition-colors rounded-full cursor-pointer ${
                  wishlisted
                    ? 'bg-[var(--color-fuchsia)]/10 border-[var(--color-fuchsia)] text-[var(--color-fuchsia)]'
                    : 'bg-transparent border-[var(--color-deep-blue)] text-[var(--color-deep-blue)] hover:bg-[var(--color-deep-blue)] hover:text-white'
                }`}
              >
                <Heart className={`w-4 h-4 ${wishlisted ? 'fill-current' : ''}`} />
                {wishlisted ? 'SAVED IN ARCHIVE WISHLIST' : 'SAVE TO WISHLIST'}
              </button>
            </div>

            {/* Pincode Delivery & COD Verification (Authoritative Checkout Quote in v1.0) */}
            <div className="vd-delivery p-4 bg-[var(--color-ice-blue)]/40 border border-[var(--border-subtle)] rounded-2xl space-y-2.5">
              <div className="flex items-center gap-2">
                <MapPin className="w-4 h-4 text-[var(--color-fuchsia)] shrink-0" />
                <p className="font-mono text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--color-deep-blue)]">
                  CHECK DELIVERY &amp; COD VERIFICATION
                </p>
              </div>
              <form onSubmit={handleCheckPincode} className="flex items-center gap-2">
                <input
                  type="text"
                  maxLength={6}
                  inputMode="numeric"
                  value={pincodeInput}
                  onChange={(e) => setPincodeInput(e.target.value)}
                  placeholder="Enter 6-digit PIN (e.g. 400001)"
                  aria-label="Delivery pincode"
                  className="min-w-0 flex-1 min-h-[40px] px-3 py-2 text-xs font-mono bg-white border border-[var(--border-strong)] rounded-full text-[var(--color-deep-blue)]"
                />
                <button
                  type="submit"
                  disabled={checkingPincode}
                  className="min-h-[40px] px-4 py-2 bg-[var(--color-deep-blue)] hover:bg-[var(--color-fuchsia)] text-white font-mono text-[10px] font-semibold uppercase tracking-[0.14em] rounded-full transition-colors cursor-pointer disabled:opacity-50"
                >
                  {checkingPincode ? 'Checking...' : 'Check'}
                </button>
              </form>

              {deliveryResult && (
                <div
                  role="status"
                  className={`p-3 rounded-xl border text-xs space-y-1 ${
                    deliveryResult.available && deliveryResult.serviceable
                      ? 'bg-white border-[var(--color-deep-blue)]/30 text-[var(--color-deep-blue)]'
                      : 'bg-white border-[var(--color-fuchsia)]/40 text-[var(--color-deep-blue)]'
                  }`}
                >
                  <p className="font-semibold">{deliveryResult.message}</p>
                  {deliveryResult.available && deliveryResult.serviceable && (
                    <div className="font-mono text-[10px] uppercase text-[var(--ink-secondary)] flex flex-wrap gap-3">
                      <span>
                        COD: {deliveryResult.codEligible ? 'AVAILABLE' : 'PREPAID ONLY'}
                      </span>
                      {deliveryResult.deliveryFeeInr !== null && (
                        <span>SHIPPING: {formatInr(deliveryResult.deliveryFeeInr)}</span>
                      )}
                      {deliveryResult.courierName && <span>{deliveryResult.courierName}</span>}
                    </div>
                  )}
                </div>
              )}
            </div>

            {product.fabric_spec && (
              <details className="vd-spec">
                <summary>Garment details &amp; material</summary>
                <div>{product.fabric_spec}</div>
              </details>
            )}
            <details className="vd-spec">
              <summary>Fit &amp; sizing</summary>
              <div>{resolvedFit.fitLabel} Check the size chart or Find My Size above.</div>
            </details>
            <details className="vd-spec">
              <summary>Delivery &amp; returns</summary>
              <div>Use the pincode check above for delivery information. <Link to="/policies#returns" className="underline">Read the return policy</Link></div>
            </details>
          </div>
        </div>

        {/* Complete the Fit (Lookbook & Curated Outfits) */}
        <CompleteTheFitSection product={product} catalogPool={relatedProducts} />

        {/* Customer Product Reviews & Ratings */}
        <div id="pdp-reviews">
          <ProductReviewsSection productId={product.id} productTitle={product.title} />
        </div>

        {/* Related Products Section */}
        {relatedProducts.length > 0 && (
          <div className="vd-related mt-16 pt-12 border-t border-[var(--border-subtle)]">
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
                className="hidden sm:inline-flex items-center gap-1.5 px-4 py-2 border border-[var(--color-deep-blue)] text-[var(--color-deep-blue)] hover:bg-[var(--color-deep-blue)] hover:text-white font-mono text-xs font-semibold uppercase tracking-[0.14em] rounded-full transition-colors"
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
        )}
      </section>

      {/* Enlarged Image Zoom Lightbox */}
      {zoomOpen && (
        <div
          className="fixed inset-0 z-[80] bg-[#134371]/90 backdrop-blur-md flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Zoomed product photograph"
        >
          <button
            type="button"
            onClick={() => setZoomOpen(false)}
            aria-label="Close image zoom"
            className="absolute top-4 right-4 w-11 h-11 rounded-full bg-white text-[var(--color-deep-blue)] flex items-center justify-center shadow-lg cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
          <div className="max-w-2xl w-full max-h-[85vh] overflow-auto rounded-2xl bg-white p-2">
            <CloudinaryImage
              publicId={productImageSource(activeImage)}
              alt={activeImage?.alt ?? product.title}
              className="w-full h-auto object-contain"
              fallbackSpec={{
                title: product.title,
                code: product.sku_prefix,
                tone: activeImage?.tone ?? 'navy',
                silhouette: activeImage?.silhouette ?? 'blazer',
                variant: activeImage?.variant ?? 'front',
              }}
            />
          </div>
        </div>
      )}

      {/* Lazy-Loaded Smart Fit Assistant & Size Chart Modals */}
      <Suspense fallback={null}>
        {fitAssistantOpen && (
          <FitAssistantModal
            open={fitAssistantOpen}
            onClose={() => setFitAssistantOpen(false)}
            product={product}
            currentSelectedSize={selectedSize ?? product.available_sizes[0] ?? 'M'}
            onApplyRecommendedSize={(recommended) => {
              setSelectedSize(recommended);
              setPurchaseError(null);
              setAssistantAppliedSize(recommended);
            }}
            onOpenSizeChart={() => {
              setSizeChartSource('fit_assistant');
              setSizeChartOpen(true);
            }}
          />
        )}
        {sizeChartOpen && (
          <ProductSizeChartModal
            open={sizeChartOpen}
            onClose={() => setSizeChartOpen(false)}
            product={product}
            selectedSize={selectedSize}
            onSelectSize={(chosen) => {
              setSelectedSize(chosen);
              setPurchaseError(null);
              setAssistantAppliedSize(null);
            }}
            source={sizeChartSource}
          />
        )}
      </Suspense>
    </main>
  );
}
