import { Link } from 'react-router-dom';
import { ArrowUpRight } from 'lucide-react';
import { CloudinaryImage } from '@/components/common/CloudinaryImage';
import type { GarmentPlaceholderSpec } from '@/lib/cloudinary';
import { useRevealOnScroll } from '@/lib/useRevealOnScroll';

interface CategoryTile {
  id: string;
  code: string;
  title: string;
  subtitle: string;
  to: string;
  publicId: string;
  tone: GarmentPlaceholderSpec['tone'];
  silhouette: GarmentPlaceholderSpec['silhouette'];
  featured?: boolean;
}

const CATEGORY_TILES: CategoryTile[] = [
  {
    id: 'cat-overshirts',
    code: '01 // SHIRTING',
    title: 'Overshirts & Shirts',
    subtitle: '410GSM Brushed Supima Twill & Sea-Island Poplin',
    to: '/collections/all?category=streetwear',
    publicId: 'videya/categories/vdy-overshirts-shirts',
    tone: 'navy',
    silhouette: 'overshirt',
    featured: true,
  },
  {
    id: 'cat-tees-polos',
    code: '02 // KNITS & TEES',
    title: 'Heavyweight Tees & Polos',
    subtitle: '12-Gauge Extra-Fine Merino & 520GSM Interlock',
    to: '/collections/all?category=knitwear',
    publicId: 'videya/categories/vdy-heavyweight-knits',
    tone: 'ivory',
    silhouette: 'knit',
  },
  {
    id: 'cat-trousers',
    code: '03 // LEGWEAR',
    title: 'Cargo & Tailored Trousers',
    subtitle: '290GSM Cavalry Wool Twill & Ripstop Articulation',
    to: '/collections/all?category=trousers',
    publicId: 'videya/categories/vdy-trousers-cargos',
    tone: 'slate',
    silhouette: 'trouser',
  },
  {
    id: 'cat-outerwear',
    code: '04 // OUTERWEAR',
    title: 'Jackets & Outerwear',
    subtitle: 'Bonded Storm Gabardine & Italian Virgin Wool Coats',
    to: '/collections/all?category=outerwear',
    publicId: 'videya/categories/vdy-jackets-outerwear',
    tone: 'obsidian',
    silhouette: 'trench',
    featured: true,
  },
  {
    id: 'cat-accessories',
    code: '05 // HARDWARE',
    title: 'Accessories & Footwear',
    subtitle: 'Goodyear-Welted Calfskin Derbies & Ballistic Folios',
    to: '/collections/all?category=accessories',
    publicId: 'videya/categories/vdy-accessories-footwear',
    tone: 'navy',
    silhouette: 'accessory',
  },
  {
    id: 'cat-archive-drops',
    code: '06 // EDITION 04',
    title: 'Archive & Capsule Drops',
    subtitle: 'Numbered Architectural Suiting & Atelier Releases',
    to: '/collections/new-drops',
    publicId: 'videya/categories/vdy-archive-capsules',
    tone: 'obsidian',
    silhouette: 'blazer',
  },
];

export function CategoryGridBand() {
  const { ref, isVisible } = useRevealOnScroll<HTMLElement>();

  return (
    <section
      ref={ref}
      aria-labelledby="categories-band-heading"
      className={`py-12 sm:py-20 bg-[var(--color-ice-blue)] bg-ivory-grid border-b border-[var(--border-subtle)] reveal-band ${
        isVisible ? 'reveal-band-visible' : 'reveal-band-hidden'
      }`}
    >
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10">
        {/* Section Heading */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-7 sm:mb-12">
          <div>
            <div className="flex items-center gap-2 mb-2">
              <span className="w-2 h-2 rounded-full bg-[var(--color-fuchsia)]" />
              <span className="eyebrow-label text-[var(--color-fuchsia)] font-semibold">
                SHOP BY ARCHITECTURE
              </span>
            </div>
            <h2
              id="categories-band-heading"
              className="editorial-heading text-3xl sm:text-4xl lg:text-5xl font-bold text-[var(--color-deep-blue)] uppercase"
            >
              Shop by Category
            </h2>
          </div>

          <Link
            to="/collections/all"
            className="inline-flex items-center gap-2 self-start sm:self-auto min-h-[44px] px-5 py-2.5 border border-[var(--color-deep-blue)] bg-white/80 hover:bg-[var(--color-deep-blue)] text-xs font-mono font-semibold uppercase tracking-[0.16em] text-[var(--color-deep-blue)] hover:text-white active:scale-95 transition-all rounded-full"
          >
            All Categories <ArrowUpRight className="w-4 h-4" />
          </Link>
        </div>

        {/* Asymmetric Editorial Bento Grid: Mobile keeps compact 2-col layout; Desktop 3-card groups fill left row-span-2 + right 2 stacked rows with zero blank lower-right void */}
        <div
          data-testid="shop-by-category-grid"
          className="grid grid-cols-2 lg:grid-cols-2 lg:auto-rows-[255px] xl:auto-rows-[285px] gap-3.5 sm:gap-5 lg:gap-6"
        >
          {CATEGORY_TILES.map((cat, idx) => {
            const total = CATEGORY_TILES.length;
            const groupPos = idx % 3;
            const remainder = total % 3;
            const isLeftoverPair = remainder === 2 && idx >= total - 2;
            const isLeftoverSingle = remainder === 1 && idx === total - 1;

            const isDesktopFeatured =
              groupPos === 0 && !isLeftoverPair && !isLeftoverSingle;

            const desktopLayoutClass = isLeftoverSingle
              ? 'lg:col-span-2 lg:row-span-1 lg:aspect-auto lg:h-full'
              : isDesktopFeatured
                ? 'lg:col-span-1 lg:row-span-2 lg:aspect-auto lg:h-full'
                : 'lg:col-span-1 lg:row-span-1 lg:aspect-auto lg:h-full';

            const mobileSpan =
              idx === 0 ? 'col-span-2 aspect-[16/10]' : 'col-span-1 aspect-[4/5]';

            return (
              <Link
                key={cat.id}
                to={cat.to}
                data-category-tile={cat.id}
                data-desktop-role={isDesktopFeatured ? 'featured-left' : 'stacked-right'}
                style={{ transitionDelay: `${Math.min(idx * 60, 280)}ms` }}
                className={`group relative ${mobileSpan} ${desktopLayoutClass} bg-[var(--color-deep-blue)] border border-[var(--border-subtle)] hover:border-[var(--color-fuchsia)] rounded-2xl overflow-hidden shadow-sm hover:shadow-[var(--shadow-card-hover)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-fuchsia)] active:scale-[0.99] transition-all duration-300`}
              >
                {idx === 3 ? (
                  <img src="/images/runway/look-05.jpg" alt={cat.title} loading="lazy"
                    className="absolute inset-0 w-full h-full object-cover object-[50%_22%] transition-transform duration-700 group-hover:scale-105" />
                ) : <CloudinaryImage
                  publicId={cat.publicId}
                  alt={cat.title}
                  transforms={{ width: 720, crop: 'fill', aspectRatio: '4:5' }}
                  className="absolute inset-0 w-full h-full object-cover object-[50%_22%] transition-transform duration-700 transition-architectural group-hover:scale-105"
                  fallbackSpec={{
                    title: cat.title.toUpperCase(),
                    code: cat.code,
                    tone: cat.tone,
                    silhouette: cat.silhouette,
                  }}
                />}

                {/* Strengthened Bottom Readability Scrim for both light & dark imagery */}
                <div
                  aria-hidden="true"
                  className="absolute inset-0 bg-gradient-to-t from-[#0D2E4F]/95 via-[#134371]/70 via-45% to-[#134371]/10 pointer-events-none"
                />

                {/* Top Category Index Pill & Arrow */}
                <div className="absolute top-3 left-3 right-3 flex items-center justify-between gap-2 z-10">
                  <span className="px-2.5 py-1 bg-[#134371]/88 backdrop-blur-md text-white font-mono text-[9px] sm:text-[10px] tracking-[0.14em] uppercase rounded-full border border-white/20">
                    {cat.code}
                  </span>
                  <span className="w-9 h-9 rounded-full bg-white text-[var(--color-deep-blue)] group-hover:bg-[var(--color-fuchsia)] group-hover:text-white flex items-center justify-center shadow-sm transition-all duration-300 group-hover:translate-x-0.5 group-hover:-translate-y-0.5">
                    <ArrowUpRight className="w-4 h-4" />
                  </span>
                </div>

                {/* Editorial Overlay Title & High-Contrast Subtitle */}
                <div className="absolute inset-x-0 bottom-0 p-3.5 sm:p-5 lg:p-6 z-10">
                  <h3
                    className={`font-editorial font-bold text-white leading-tight drop-shadow-sm group-hover:text-[var(--color-ice-blue)] transition-colors ${
                      isDesktopFeatured || cat.featured
                        ? 'text-lg sm:text-2xl lg:text-[1.7rem]'
                        : 'text-sm sm:text-lg lg:text-xl'
                    }`}
                  >
                    {cat.title}
                  </h3>
                  <p className="text-[11px] sm:text-xs text-white/90 mt-1 line-clamp-2 drop-shadow-xs">
                    {cat.subtitle}
                  </p>
                </div>
              </Link>
            );
          })}
        </div>
      </div>
    </section>
  );
}
