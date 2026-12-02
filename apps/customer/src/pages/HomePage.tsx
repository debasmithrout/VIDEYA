import { useEffect, useState } from 'react';
import { CategoryGridBand } from '@/components/home/CategoryGridBand';
import { DealsPedestalStrip } from '@/components/home/DealsPedestalStrip';
import { FlipWindowDeck } from '@/components/home/FlipWindowDeck';
import { HeroBannerBand } from '@/components/home/HeroBannerBand';
import { ProductListingBand } from '@/components/home/ProductListingBand';
import { SizeMatrixBand } from '@/components/home/SizeMatrixBand';
import { ValueStripBand } from '@/components/home/ValueStripBand';
import { LookbookStudio } from '@/components/lookbook';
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
      {/* Band 1: Full-Width Campaign Hero Banner */}
      <HeroBannerBand />

      {/* Band 2: The Lookbook Studio — Discover The Complete Look (Interactive Editorial Fashion Lookbook) */}
      <LookbookStudio />

      {/* Band 3: 4-Card 3D Winterwear & Live Deals Showcase (Tilt + 180deg Spec Flip - Crisp Ivory) */}
      <DealsPedestalStrip deals={deals} loading={loadingDeals} />

      {/* Band 4: Interactive 3D Sequential Flip Window Deck */}
      <FlipWindowDeck windows={windows} loading={loadingWindows} />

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
        selectedCategory={selectedCategory}
        onSelectCategory={setSelectedCategory}
        selectedSize={selectedSize}
        onClearSize={() => setSelectedSize(undefined)}
        sort={sort}
        onChangeSort={setSort}
      />

      {/* Band 8: Four Craftsmanship & Service Guarantees (Immediately before Footer) */}
      <ValueStripBand />
    </main>
  );
}
