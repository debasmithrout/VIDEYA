import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useRevealOnScroll } from '@/lib/useRevealOnScroll';
import { CategoryGridBand } from '@/components/home/CategoryGridBand';
import { DealsPedestalStrip } from '@/components/home/DealsPedestalStrip';
import { FlipWindowDeck } from '@/components/home/FlipWindowDeck';
import { HeroBannerBand } from '@/components/home/HeroBannerBand';
import { ProductListingBand } from '@/components/home/ProductListingBand';
import { SizeMatrixBand } from '@/components/home/SizeMatrixBand';
import { ValueStripBand } from '@/components/home/ValueStripBand';
import { StyleGallerySection } from '@/components/gallery/StyleGallerySection';
import { LookbookStudio } from '@/components/lookbook';
import { V1_CUSTOMER_SCOPE } from '@/config/v1Scope';
import {
  fetchCatalogProducts,
  fetchDealsPedestal,
  fetchUpcomingDropWindows,
} from '@/services/catalogService';
import type {
  CatalogSortOption,
  DealOffer,
  DropWindowItem,
  GarmentCategory,
  GarmentSize,
  Product,
} from '@/types/catalog';

export function HomePage() {
  const statement = useRevealOnScroll<HTMLElement>();
  const [verified, setVerified] = useState(false);
  const [deals, setDeals] = useState<DealOffer[]>([]);
  const [windows, setWindows] = useState<DropWindowItem[]>([]);
  const [loadingDeals, setLoadingDeals] = useState(true);
  const [loadingWindows, setLoadingWindows] = useState(true);
  const [dealsError, setDealsError] = useState<string | null>(null);
  const [windowsError, setWindowsError] = useState<string | null>(null);
  const [dealsRetry, setDealsRetry] = useState(0);
  const [windowsRetry, setWindowsRetry] = useState(0);

  const [selectedCategory, setSelectedCategory] = useState<'all' | GarmentCategory>('all');
  const [selectedSize, setSelectedSize] = useState<GarmentSize | undefined>(undefined);
  const [sort, setSort] = useState<CatalogSortOption>('featured');
  const [products, setProducts] = useState<Product[]>([]);
  const [loadingProducts, setLoadingProducts] = useState(true);
  const [productsError, setProductsError] = useState<string | null>(null);
  const [productsRetry, setProductsRetry] = useState(0);

  useEffect(() => {
    let active = true;
    setLoadingDeals(true);
    setDealsError(null);

    fetchDealsPedestal().then((res) => {
      if (!active) return;
      setDeals(res.data);
      setVerified(!res.usingFallback && !res.errorMessage && res.data.length > 0);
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

  useEffect(() => {
    let active = true;
    setLoadingProducts(true);
    setProductsError(null);

    fetchCatalogProducts({
      collection: 'all',
      categories: selectedCategory === 'all' ? [] : [selectedCategory],
      sizes: selectedSize ? [selectedSize] : [],
      colors: [],
      sort,
      page: 1,
      limit: 12,
    }).then((res) => {
      if (!active) return;
      setProducts(res.products);
      setProductsError(res.errorMessage ?? null);
      setLoadingProducts(false);
    });

    return () => {
      active = false;
    };
  }, [selectedCategory, selectedSize, sort, productsRetry]);

  return (
    <main className="vd-home">
      {/* Band 1: THE STATE OF BEING READY — Full-Width Campaign Hero Banner */}
      <HeroBannerBand deals={verified ? deals : []} />
      <aside ref={statement.ref} data-reveal={statement.isVisible} className="vd-statement">
        <p>Made for the moment.<br /><em>Ready</em> for what comes next.</p>
      </aside>

      {/* Band 2: TRY THE LOOK — Restored White 3D Runway Lookbook + Drag-and-Drop Shopping Bag */}
      <LookbookStudio />

      {/* Band 3: WINTERWEAR & LIVE DROPS — 4-Card 3D Winterwear & Live Deals Showcase */}
      <DealsPedestalStrip
        deals={deals}
        loading={loadingDeals}
        errorMessage={dealsError}
        onRetry={() => setDealsRetry((n) => n + 1)}
      />

      {/* Band 4: SEQUENTIAL RELEASE WINDOWS — Interactive 3D Sequential Flip Window Deck */}
      <FlipWindowDeck
        windows={windows}
        loading={loadingWindows}
        errorMessage={windowsError}
        onRetry={() => setWindowsRetry((n) => n + 1)}
      />

      {/* Band 5: Multi-Row Category & Sub-Collection Grid */}
      <CategoryGridBand />

      {/* Band 6: Size Selector Matrix (XXS – XXXL) */}
      <SizeMatrixBand
        selectedSize={selectedSize}
        onSelectSize={(size) => setSelectedSize(size)}
      />

      {/* Band 7: Secondary Feature Strip & 4-Column Product Listing Grid */}
      <ProductListingBand
        products={products}
        loading={loadingProducts}
        errorMessage={productsError}
        onRetry={() => setProductsRetry((n) => n + 1)}
        selectedCategory={selectedCategory}
        onSelectCategory={setSelectedCategory}
        selectedSize={selectedSize}
        onClearSize={() => setSelectedSize(undefined)}
        sort={sort}
        onChangeSort={setSort}
      />

      {/* Band 8: Customer Style Gallery (#READYINVIDEYA — Deferred to v1.1 behind feature flag) */}
      {V1_CUSTOMER_SCOPE.enableStyleGallery && <StyleGallerySection />}

      {/* Band 9: Four Craftsmanship & Service Guarantees (Immediately before Footer) */}
      <aside className="vd-story">
        <img src="/images/hero-campaign-main.jpg" width="1200" height="1800" loading="lazy" alt="Portrait in a textured dark shirt" />
        <div><img src="/videya-mark-ivory.png" loading="lazy" alt="" />
          <h2>Ready is a state of mind.</h2>
          <p>From the first train to the last light. Layers for the city, styled your way.</p>
          <Link to="/collections/streetwear">Explore streetwear ↗</Link>
        </div>
      </aside>
      <ValueStripBand />
    </main>
  );
}
