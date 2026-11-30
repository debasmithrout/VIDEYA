import { useEffect, useState } from 'react';
import { CategoryGridBand } from '@/components/home/CategoryGridBand';
import { DealsPedestalStrip } from '@/components/home/DealsPedestalStrip';
import { FlipWindowDeck } from '@/components/home/FlipWindowDeck';
import { HeroBannerBand } from '@/components/home/HeroBannerBand';
import { ProductListingBand } from '@/components/home/ProductListingBand';
import { SizeMatrixBand } from '@/components/home/SizeMatrixBand';
import { ValueStripBand } from '@/components/home/ValueStripBand';
import { ShowroomCanvas } from '@/components/showroom/ShowroomCanvas';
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
  const [deals, setDeals] = useState<DealOffer[]>([]);
  const [windows, setWindows] = useState<DropWindowItem[]>([]);
  const [loadingDeals, setLoadingDeals] = useState(true);
  const [loadingWindows, setLoadingWindows] = useState(true);

  const [selectedCategory, setSelectedCategory] = useState<'all' | GarmentCategory>('all');
  const [selectedSize, setSelectedSize] = useState<GarmentSize | undefined>(undefined);
  const [sort, setSort] = useState<CatalogSortOption>('featured');
  const [products, setProducts] = useState<Product[]>([]);
  const [loadingProducts, setLoadingProducts] = useState(true);

  useEffect(() => {
    let active = true;

    fetchDealsPedestal().then((res) => {
      if (!active) return;
      setDeals(res.data);
      setLoadingDeals(false);
    });

    fetchUpcomingDropWindows().then((res) => {
      if (!active) return;
      setWindows(res.data);
      setLoadingWindows(false);
    });

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    setLoadingProducts(true);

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
      setLoadingProducts(false);
    });

    return () => {
      active = false;
    };
  }, [selectedCategory, selectedSize, sort]);

  return (
    <main>
      {/* Band 2: Full-Width Hero / Lookbook Banner */}
      <HeroBannerBand />

      {/* Band 2.5: Interactive 3D Showroom Rotunda */}
      <section aria-label="3D Interactive Digital Showroom" className="relative bg-[#030711]">
        <div className="mx-auto max-w-7xl px-4 py-3 sm:px-6 lg:px-8 flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-white/10">
          <div>
            <p className="font-mono text-[10px] tracking-[0.25em] text-[#0047FF] uppercase">
              Immersive Spatial Experience
            </p>
            <h2 className="font-serif text-lg tracking-wide text-[#F8F7F4]">
              ATELIER ROTUNDA // 3D SHOWROOM
            </h2>
          </div>
          <p className="font-mono text-[11px] text-white/50 tracking-wider">
            LONDON • PARIS • MUMBAI // ARCHITECTURAL SHOWROOM
          </p>
        </div>
        <ShowroomCanvas />
      </section>

      {/* Band 3: Dark Editorial / Craftsmanship Value Strip */}
      <ValueStripBand />

      {/* Band 4: 4-Card 3D Winterwear & Live Deals Showcase (Tilt + 180deg Spec Flip) */}
      <DealsPedestalStrip deals={deals} loading={loadingDeals} />

      {/* Band 5: Interactive 3D Sequential Flip Window Deck */}
      <FlipWindowDeck windows={windows} loading={loadingWindows} />

      {/* Band 6: Multi-Row Category & Sub-Collection Grid */}
      <CategoryGridBand />

      {/* Band 7: Size Selector Matrix (XXS – XXXL) */}
      <SizeMatrixBand
        selectedSize={selectedSize}
        onSelectSize={(size) => setSelectedSize(size)}
      />

      {/* Band 8: Secondary Feature Strip & 4-Column Product Listing Grid */}
      <ProductListingBand
        products={products}
        loading={loadingProducts}
        selectedCategory={selectedCategory}
        onSelectCategory={setSelectedCategory}
        selectedSize={selectedSize}
        onClearSize={() => setSelectedSize(undefined)}
        sort={sort}
        onChangeSort={setSort}
      />
    </main>
  );
}
