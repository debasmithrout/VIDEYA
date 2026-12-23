import { FormEvent, useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  Camera,
  CheckCircle2,
  Loader2,
  ShoppingBag,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import { useCustomerAuth } from '@/context/CustomerAuthContext';
import { useStorefront } from '@/context/StorefrontContext';
import { PRODUCT_FIXTURES } from '@/data/catalogFixtures';
import { isCustomerQaFixtureModeEnabled } from '@/lib/qaFixtureMode';
import { formatInr, getVariantStock } from '@/services/catalogService';
import {
  fetchApprovedStyleGallery,
  type StyleGalleryItem,
  submitStyleGalleryLook,
} from '@/services/galleryService';
import type { GarmentSize, Product } from '@/types/catalog';

interface StyleGallerySectionProps {
  className?: string;
}

export function StyleGallerySection({ className = '' }: StyleGallerySectionProps) {
  const { isAuthenticated, isDevPreview } = useCustomerAuth();
  const { addToCart } = useStorefront();

  const [items, setItems] = useState<StyleGalleryItem[]>([]);
  const [source, setSource] = useState<'backend_api' | 'dev_preview' | 'backend_offline'>('backend_offline');
  const [statusMessage, setStatusMessage] = useState<string | undefined>(undefined);
  const [loading, setLoading] = useState(true);

  // Shop This Style drawer/modal for a chosen gallery photo
  const [activeStyleItem, setActiveStyleItem] = useState<StyleGalleryItem | null>(null);
  const [quickAddSize, setQuickAddSize] = useState<GarmentSize>('M');

  // Authenticated UGC upload modal
  const [submitModalOpen, setSubmitModalOpen] = useState(false);
  const qaFixturesAllowed = isCustomerQaFixtureModeEnabled();
  const availableTagProducts = qaFixturesAllowed ? PRODUCT_FIXTURES : [];
  const [selectedProductId, setSelectedProductId] = useState<string>(availableTagProducts[0]?.id ?? '');
  const [caption, setCaption] = useState('');
  const [wornSize, setWornSize] = useState<GarmentSize>('M');
  const [consentGranted, setConsentGranted] = useState(false);
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitFeedback, setSubmitFeedback] = useState<{ ok: boolean; message: string } | null>(
    null
  );

  const loadGallery = useCallback(async () => {
    setLoading(true);
    const res = await fetchApprovedStyleGallery({ isDevPreview });
    setItems(res.items.filter((i) => i.status === 'approved'));
    setSource(res.source);
    setStatusMessage(res.message);
    setLoading(false);
  }, [isDevPreview]);

  useEffect(() => {
    void loadGallery();
  }, [loadGallery]);

  const handleSubmitLook = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setSubmitFeedback(null);
    const res = await submitStyleGalleryLook({
      productId: selectedProductId,
      caption,
      wornSize,
      consentGranted,
      imageFile,
    });
    setSubmitting(false);
    setSubmitFeedback({ ok: res.submitted, message: res.message });
    if (res.submitted) {
      setCaption('');
      setConsentGranted(false);
      setImageFile(null);
    }
  };

  const matchedProductForModal: Product | undefined =
    activeStyleItem && qaFixturesAllowed
      ? PRODUCT_FIXTURES.find((p) => p.id === activeStyleItem.productId)
      : undefined;

  return (
    <section
      id="style-gallery"
      aria-label="Customer Style Gallery"
      data-testid="style-gallery-section"
      className={`py-14 sm:py-18 bg-white text-[var(--color-deep-blue)] border-b border-[var(--border-subtle)] ${className}`}
    >
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 space-y-8">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <span className="eyebrow-label text-[var(--color-fuchsia)] font-semibold inline-flex items-center gap-1.5">
              <Camera className="w-3.5 h-3.5" />
              #READYINVIDEYA // CUSTOMER STYLE GALLERY
            </span>
            <h2 className="editorial-heading text-3xl sm:text-4xl font-bold text-[var(--color-deep-blue)] uppercase mt-1">
              Worn in the Wild
            </h2>
            <p className="text-xs sm:text-sm text-[var(--ink-secondary)] mt-1.5 max-w-xl">
              Verified client looks curated by our editorial moderation desk. Only approved community photography with explicit publishing consent appears here.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {isAuthenticated || isDevPreview ? (
              <button
                type="button"
                onClick={() => {
                  setSubmitFeedback(null);
                  setSubmitModalOpen(true);
                }}
                className="inline-flex items-center gap-2 px-5 py-2.5 bg-[var(--color-deep-blue)] hover:bg-[var(--color-fuchsia)] text-white font-mono text-xs font-semibold uppercase tracking-[0.14em] rounded-full cursor-pointer transition-colors"
              >
                <Upload className="w-3.5 h-3.5" /> Submit Your Look
              </button>
            ) : (
              <Link
                to="/login"
                state={{ from: '/' }}
                className="inline-flex items-center gap-2 px-5 py-2.5 border border-[var(--color-deep-blue)] text-[var(--color-deep-blue)] hover:bg-[var(--color-deep-blue)] hover:text-white font-mono text-xs font-semibold uppercase tracking-[0.14em] rounded-full transition-colors"
              >
                Sign In to Submit Look <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            )}
          </div>
        </div>

        {source === 'dev_preview' && (import.meta.env.DEV || __VIDEYA_PREVIEW_DEMO__) && (
          <div className="p-3 bg-[var(--color-ice-blue)]/45 border border-[var(--border-strong)] rounded-arch font-mono text-[11px] uppercase tracking-[0.1em] text-[var(--color-deep-blue)] flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-[var(--color-fuchsia)] shrink-0" />
            <span>
              DEMO / MOCK PREVIEW — Curated sample approved gallery items for preview verification.
            </span>
          </div>
        )}

        {loading ? (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
            {[0, 1, 2].map((i) => (
              <div key={i} className="aspect-[4/5] bg-[var(--color-ice-blue)]/40 rounded-arch animate-pulse" />
            ))}
          </div>
        ) : items.length === 0 ? (
          <div
            data-testid="style-gallery-empty-state"
            className="p-8 bg-[var(--color-ice-blue)]/30 border border-dashed border-[var(--border-strong)] rounded-arch text-center space-y-2.5"
          >
            <p className="font-mono text-xs font-bold uppercase tracking-[0.14em] text-[var(--color-deep-blue)]">
              {source === 'backend_offline'
                ? 'Customer Style Gallery Pending Live Backend'
                : 'No Approved Community Looks Yet'}
            </p>
            <p className="text-xs text-[var(--ink-secondary)] max-w-lg mx-auto">
              {statusMessage ||
                'Approved client look submissions appear here once published by Admin Moderation.'}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {items.map((item) => (
              <article
                key={item.id}
                data-gallery-id={item.id}
                className="group bg-white border border-[var(--border-subtle)] rounded-arch overflow-hidden flex flex-col justify-between"
              >
                <div className="aspect-[4/5] bg-[var(--color-ice-blue)]/30 overflow-hidden relative">
                  <img
                    src={item.imageUrl}
                    alt={`${item.productTitle} worn by ${item.customerHandle}`}
                    loading="lazy"
                    className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                  />
                  {item.featured && (
                    <span className="absolute top-3 left-3 px-2.5 py-1 bg-[var(--color-fuchsia)] text-white font-mono text-[10px] font-bold uppercase tracking-[0.12em] rounded-sharp">
                      Featured Look
                    </span>
                  )}
                </div>

                <div className="p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2 font-mono text-[10px] uppercase text-[var(--ink-muted)]">
                    <span className="text-[var(--color-deep-blue)] font-bold">
                      {item.customerHandle}
                    </span>
                    {item.wornSize && <span>Worn: Size {item.wornSize}</span>}
                  </div>
                  <p className="text-xs text-[var(--ink-secondary)] line-clamp-2 leading-relaxed">
                    {item.caption}
                  </p>
                  <div className="pt-2 border-t border-[var(--border-subtle)] flex items-center justify-between gap-2">
                    <Link
                      to={`/products/${item.productSlug}`}
                      className="font-editorial text-sm font-bold text-[var(--color-deep-blue)] hover:text-[var(--color-fuchsia)] truncate"
                    >
                      {item.productTitle}
                    </Link>
                    <button
                      type="button"
                      onClick={() => {
                        setActiveStyleItem(item);
                        setQuickAddSize(item.wornSize ?? 'M');
                      }}
                      className="px-3 py-1.5 bg-[var(--color-deep-blue)] hover:bg-[var(--color-fuchsia)] text-white font-mono text-[10px] font-semibold uppercase tracking-[0.12em] rounded-full shrink-0 cursor-pointer transition-colors"
                    >
                      Shop This Style
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </div>

      {/* Shop This Style Modal */}
      {activeStyleItem && (
        <div
          className="fixed inset-0 z-50 bg-black/65 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label={`Shop ${activeStyleItem.productTitle}`}
          onClick={() => setActiveStyleItem(null)}
        >
          <div
            className="w-full max-w-md bg-white border border-[var(--border-strong)] rounded-arch p-5 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <span className="eyebrow-label text-[var(--color-fuchsia)] font-semibold">
                  SHOP THIS STYLE · {activeStyleItem.customerHandle}
                </span>
                <h3 className="font-editorial text-xl font-bold text-[var(--color-deep-blue)] mt-0.5">
                  {activeStyleItem.productTitle}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setActiveStyleItem(null)}
                aria-label="Close Shop This Style"
                className="p-1 text-[var(--ink-muted)] hover:text-[var(--color-fuchsia)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {matchedProductForModal ? (
              <div className="space-y-4">
                <p className="font-mono text-sm font-bold text-[var(--color-deep-blue)]">
                  {formatInr(matchedProductForModal.price_inr)}
                </p>
                <div className="space-y-1.5">
                  <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--ink-muted)] block">
                    Select Size
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {matchedProductForModal.available_sizes.map((sz) => {
                      const stock = getVariantStock(
                        matchedProductForModal,
                        sz,
                        matchedProductForModal.available_colors[0]?.name
                      );
                      const disabled = stock !== null && stock <= 0;
                      return (
                        <button
                          key={sz}
                          type="button"
                          disabled={disabled}
                          onClick={() => setQuickAddSize(sz)}
                          className={`px-3 py-1.5 font-mono text-xs rounded-sharp border cursor-pointer ${
                            disabled
                              ? 'opacity-40 line-through cursor-not-allowed'
                              : quickAddSize === sz
                              ? 'bg-[var(--color-deep-blue)] text-white border-[var(--color-deep-blue)]'
                              : 'border-[var(--border-strong)] text-[var(--color-deep-blue)] hover:border-[var(--color-fuchsia)]'
                          }`}
                        >
                          {sz}
                        </button>
                      );
                    })}
                  </div>
                </div>
                <div className="flex flex-wrap gap-2.5 pt-2">
                  <button
                    type="button"
                    onClick={() => {
                      addToCart(
                        matchedProductForModal,
                        quickAddSize,
                        matchedProductForModal.available_colors[0]?.name
                      );
                      setActiveStyleItem(null);
                    }}
                    className="flex-1 py-2.5 px-4 bg-[var(--color-fuchsia)] hover:bg-[var(--color-deep-blue)] text-white font-mono text-xs font-semibold uppercase tracking-[0.14em] rounded-full inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
                  >
                    <ShoppingBag className="w-3.5 h-3.5" /> Add Size {quickAddSize}
                  </button>
                  <Link
                    to={`/products/${activeStyleItem.productSlug}`}
                    onClick={() => setActiveStyleItem(null)}
                    className="py-2.5 px-4 border border-[var(--border-strong)] text-[var(--color-deep-blue)] font-mono text-xs uppercase rounded-full hover:border-[var(--color-fuchsia)]"
                  >
                    View PDP
                  </Link>
                </div>
              </div>
            ) : (
              <Link
                to={`/products/${activeStyleItem.productSlug}`}
                onClick={() => setActiveStyleItem(null)}
                className="w-full py-2.5 px-4 bg-[var(--color-deep-blue)] text-white font-mono text-xs uppercase rounded-full inline-flex items-center justify-center gap-2"
              >
                Open Product Page <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            )}
          </div>
        </div>
      )}

      {/* Submit Your Look Modal (Auth + Consent Gated) */}
      {submitModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/65 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Submit Style Gallery Look"
          onClick={() => setSubmitModalOpen(false)}
        >
          <form
            onSubmit={handleSubmitLook}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg bg-white border border-[var(--border-strong)] rounded-arch p-5 sm:p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-3 border-b border-[var(--border-subtle)] pb-3">
              <div>
                <span className="eyebrow-label text-[var(--color-fuchsia)] font-semibold">
                  MODERATION QUEUE SUBMISSION
                </span>
                <h3 className="font-editorial text-xl font-bold text-[var(--color-deep-blue)] mt-0.5">
                  Submit Your VIDEYA Look
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSubmitModalOpen(false)}
                aria-label="Close submission modal"
                className="p-1 text-[var(--ink-muted)] hover:text-[var(--color-fuchsia)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {submitFeedback && (
              <div
                role={submitFeedback.ok ? 'status' : 'alert'}
                className={`p-3 rounded-arch border-l-4 text-xs flex items-start gap-2 ${
                  submitFeedback.ok
                    ? 'bg-[var(--color-ice-blue)]/40 border-[var(--color-deep-blue)] text-[var(--color-deep-blue)]'
                    : 'bg-[var(--color-fuchsia)]/10 border-[var(--color-fuchsia)] text-[var(--color-deep-blue)]'
                }`}
              >
                {submitFeedback.ok ? (
                  <CheckCircle2 className="w-4 h-4 text-[var(--color-deep-blue)] shrink-0 mt-0.5" />
                ) : (
                  <AlertCircle className="w-4 h-4 text-[var(--color-fuchsia)] shrink-0 mt-0.5" />
                )}
                <span>{submitFeedback.message}</span>
              </div>
            )}

            <label className="block text-xs space-y-1">
              <span className="font-mono uppercase text-[var(--ink-muted)]">Tagged Garment</span>
              <select
                value={selectedProductId}
                onChange={(e) => setSelectedProductId(e.target.value)}
                className="w-full px-3 py-2 border border-[var(--border-strong)] rounded-sharp bg-white text-[var(--color-deep-blue)]"
              >
                {availableTagProducts.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title}
                  </option>
                ))}
              </select>
            </label>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block text-xs space-y-1">
                <span className="font-mono uppercase text-[var(--ink-muted)]">Worn Size</span>
                <select
                  value={wornSize}
                  onChange={(e) => setWornSize(e.target.value as GarmentSize)}
                  className="w-full px-3 py-2 border border-[var(--border-strong)] rounded-sharp bg-white text-[var(--color-deep-blue)]"
                >
                  {['XS', 'S', 'M', 'L', 'XL', 'XXL', '30', '32', '34', '36'].map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block text-xs space-y-1">
                <span className="font-mono uppercase text-[var(--ink-muted)]">
                  Photo (JPG/PNG/WebP, max 5MB)
                </span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={(e) => setImageFile(e.target.files?.[0] ?? null)}
                  className="w-full text-xs file:mr-2 file:py-1.5 file:px-2.5 file:border-0 file:bg-[var(--color-ice-blue)] file:text-[var(--color-deep-blue)] file:font-mono file:text-[10px] file:uppercase"
                />
              </label>
            </div>

            <label className="block text-xs space-y-1">
              <span className="font-mono uppercase text-[var(--ink-muted)]">Styling Note</span>
              <textarea
                rows={3}
                value={caption}
                onChange={(e) => setCaption(e.target.value)}
                placeholder="Share height/fit reference or how you styled this silhouette..."
                className="w-full px-3 py-2 border border-[var(--border-strong)] rounded-sharp text-xs"
              />
            </label>

            <label className="flex items-start gap-2 text-xs text-[var(--ink-secondary)] cursor-pointer">
              <input
                type="checkbox"
                checked={consentGranted}
                onChange={(e) => setConsentGranted(e.target.checked)}
                className="mt-0.5 accent-[var(--color-fuchsia)]"
              />
              <span>
                I grant VIDEYA permission to publish this photograph in the Style Gallery once reviewed and approved by moderation.
              </span>
            </label>

            <div className="flex justify-end gap-2 pt-2 border-t border-[var(--border-subtle)]">
              <button
                type="button"
                onClick={() => setSubmitModalOpen(false)}
                className="px-4 py-2 border border-[var(--border-strong)] text-xs font-mono uppercase rounded-sharp cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-5 py-2 bg-[var(--color-fuchsia)] hover:bg-[var(--color-deep-blue)] disabled:opacity-50 text-white text-xs font-mono font-semibold uppercase rounded-sharp inline-flex items-center gap-1.5 cursor-pointer"
              >
                {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                Submit for Review
              </button>
            </div>
          </form>
        </div>
      )}
    </section>
  );
}
