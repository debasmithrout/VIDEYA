import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { CloudinaryImage } from '@/components/common/CloudinaryImage';
import { DealsPedestalStrip } from '@/components/home/DealsPedestalStrip';
import { FlipWindowDeck } from '@/components/home/FlipWindowDeck';
import { StyleGallerySection } from '@/components/gallery/StyleGallerySection';
import { LookbookStudio } from '@/components/lookbook';
import { V1_CUSTOMER_SCOPE } from '@/config/v1Scope';
import {
  fetchCatalogProducts,
  fetchDealsPedestal,
  fetchUpcomingDropWindows,
  formatInr,
} from '@/services/catalogService';
import type { DealOffer, DropWindowItem, Product } from '@/types/catalog';

export function LookbookPage() {
  const [editorialPieces, setEditorialPieces] = useState<Product[]>([]);
  const [loadingEditorial, setLoadingEditorial] = useState(true);
  const [editorialError, setEditorialError] = useState<string | null>(null);
  const [editorialRetry, setEditorialRetry] = useState(0);

  const [deals, setDeals] = useState<DealOffer[]>([]);
  const [windows, setWindows] = useState<DropWindowItem[]>([]);
  const [loadingDeals, setLoadingDeals] = useState(true);
  const [loadingWindows, setLoadingWindows] = useState(true);
  const [dealsError, setDealsError] = useState<string | null>(null);
  const [windowsError, setWindowsError] = useState<string | null>(null);
  const [dealsRetry, setDealsRetry] = useState(0);
  const [windowsRetry, setWindowsRetry] = useState(0);

  useEffect(() => {
    let active = true;
    setLoadingEditorial(true);
    setEditorialError(null);
    fetchCatalogProducts({
      collection: 'all',
      categories: [],
      sizes: [],
      colors: [],
      sort: 'featured',
      page: 1,
      limit: 6,
    }).then((res) => {
      if (!active) return;
      setEditorialPieces(res.products);
      setEditorialError(res.errorMessage ?? null);
      setLoadingEditorial(false);
    });
    return () => {
      active = false;
    };
  }, [editorialRetry]);

  useEffect(() => {
    let active = true;
    setLoadingDeals(true);
    setDealsError(null);
    fetchDealsPedestal().then((res) => {
      if (!active) return;
      setDeals(res.data);
      setDealsError(res.errorMessage ?? null);
      setLoadingDeals(false);
    });
    return () => {
      active = false;
    };
  }, [dealsRetry]);

  useEffect(() => {
    let active = true;
    setLoadingWindows(true);
    setWindowsError(null);
    fetchUpcomingDropWindows().then((res) => {
      if (!active) return;
      setWindows(res.data);
      setWindowsError(res.errorMessage ?? null);
      setLoadingWindows(false);
    });
    return () => {
      active = false;
    };
  }, [windowsRetry]);

  return (
    <main className="bg-[var(--color-ice-blue)] text-[var(--color-deep-blue)] min-h-screen">
      {/* Interactive 3D Lookbook Studio */}
      <LookbookStudio />

      <section className="py-14 sm:py-20 bg-ivory-grid border-b border-[var(--border-subtle)]">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10">
          <div className="max-w-2xl mb-12">
            <p className="eyebrow-label text-[var(--color-fuchsia)] font-semibold">
              EDITORIAL ARCHIVE // AW26
            </p>
            <h1 className="editorial-heading text-4xl sm:text-5xl lg:text-6xl font-bold text-[var(--color-deep-blue)] uppercase mt-2">
              Editorial Lookbook
            </h1>
            <p className="text-sm text-[var(--ink-secondary)] mt-4 leading-relaxed">
              Architectural silhouettes photographed in natural studio lighting. Explore fabric weights, drape geometry, and modular layering across tailoring and streetwear.
            </p>
          </div>

          {loadingEditorial ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
              {Array.from({ length: 6 }).map((_, idx) => (
                <div key={idx} className="aspect-[4/5] bg-white border border-[var(--border-subtle)] animate-pulse rounded-arch" />
              ))}
            </div>
          ) : editorialError ? (
            <div role="alert" className="p-8 bg-white border border-[var(--border-strong)] rounded-arch text-center space-y-3">
              <p className="eyebrow-label text-[var(--color-fuchsia)] font-semibold">EDITORIAL CATALOG UNAVAILABLE</p>
              <p className="text-sm text-[var(--color-deep-blue)] max-w-xl mx-auto">{editorialError}</p>
              <button
                type="button"
                onClick={() => setEditorialRetry((n) => n + 1)}
                className="inline-flex items-center gap-2 min-h-[42px] px-5 py-2.5 bg-[var(--color-deep-blue)] hover:bg-[var(--color-fuchsia)] text-white font-mono text-xs font-semibold uppercase tracking-[0.14em] rounded-full transition-colors cursor-pointer"
              >
                Retry Editorial Archive
              </button>
            </div>
          ) : editorialPieces.length === 0 ? (
            <div className="p-8 bg-white border border-[var(--border-subtle)] rounded-arch text-center space-y-2">
              <p className="eyebrow-label text-[var(--color-fuchsia)] font-semibold">EDITORIAL ARCHIVE</p>
              <p className="text-sm text-[var(--color-deep-blue)]">No editorial pieces are published in the live catalog right now.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
              {editorialPieces.map((item, idx) => {
                const primary = item.images.find((img) => img.is_primary) ?? item.images[0];
                return (
                  <article
                    key={item.id}
                    className="bg-white border border-[var(--border-subtle)] hover:border-[var(--color-fuchsia)] rounded-arch overflow-hidden flex flex-col transition-colors"
                  >
                    <Link to={`/products/${item.slug}`} className="aspect-[4/5] bg-[var(--color-ice-blue)]/40 overflow-hidden block">
                      <CloudinaryImage
                        publicId={`videya/lookbook/look-0${idx + 1}`}
                        alt={item.title}
                        transforms={{ width: 720, crop: 'fill', aspectRatio: '4:5' }}
                        className="w-full h-full object-cover transition-transform duration-700 hover:scale-105"
                        fallbackSpec={{
                          title: item.title,
                          code: `LOOK 0${idx + 1} // ${item.sku_prefix}`,
                          tone: primary?.tone ?? 'navy',
                          silhouette: primary?.silhouette ?? 'blazer',
                        }}
                      />
                    </Link>
                    <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                      <div>
                        <span className="eyebrow-label text-[var(--color-fuchsia)] font-semibold">
                          LOOK 0{idx + 1} · {item.category}
                        </span>
                        <Link to={`/products/${item.slug}`}>
                          <h2 className="font-editorial text-xl font-bold text-[var(--color-deep-blue)] hover:text-[var(--color-fuchsia)] mt-1 transition-colors">
                            {item.title}
                          </h2>
                        </Link>
                        <p className="text-xs text-[var(--ink-muted)] mt-1.5 leading-relaxed">
                          {item.fabric_spec}
                        </p>
                      </div>
                      <div className="pt-3 border-t border-[var(--border-subtle)] flex items-center justify-between">
                        <span className="font-mono text-sm font-bold text-[var(--color-deep-blue)]">
                          {formatInr(item.price_inr)}
                        </span>
                        <Link
                          to={`/products/${item.slug}`}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[var(--color-fuchsia)] hover:bg-[var(--color-deep-blue)] text-white font-mono text-xs font-semibold uppercase tracking-[0.14em] rounded-sharp transition-colors"
                        >
                          Inspect <ArrowRight className="w-3.5 h-3.5" />
                        </Link>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </section>

      <DealsPedestalStrip
        deals={deals}
        loading={loadingDeals}
        errorMessage={dealsError}
        onRetry={() => setDealsRetry((n) => n + 1)}
      />
      <FlipWindowDeck
        windows={windows}
        loading={loadingWindows}
        errorMessage={windowsError}
        onRetry={() => setWindowsRetry((n) => n + 1)}
      />
      {V1_CUSTOMER_SCOPE.enableStyleGallery && <StyleGallerySection />}
    </main>
  );
}
