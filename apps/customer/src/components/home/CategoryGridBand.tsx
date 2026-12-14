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

        {/* Asymmetric Editorial Bento Grid on Mobile & Desktop */}
        <div className="grid grid-cols-2 lg:grid-cols-12 gap-3.5 sm:gap-5 lg:gap-6">
          {CATEGORY_TILES.map((cat, idx) => {
            const isHeroTile = cat.featured;
            const desktopSpan =
              idx === 0 || idx === 3
                ? 'lg:col-span-6'
                : 'lg:col-span-3';
            const mobileSpan = idx === 0 ? 'col-span-2 aspect-[16/10]' : 'col-span-1 aspect-[4/5]';

            return (
              <Link
                key={cat.id}
                to={cat.to}
                style={{ transitionDelay: `${Math.min(idx * 60, 280)}ms` }}
                className={`group relative ${mobileSpan} ${desktopSpan} lg:aspect-[4/4] bg-[var(--color-deep-blue)] border border-[var(--border-subtle)] hover:border-[var(--color-fuchsia)] rounded-2xl overflow-hidden shadow-sm hover:shadow-[var(--shadow-card-hover)] active:scale-[0.99] transition-all duration-300`}
              >
                <CloudinaryImage
                  publicId={cat.publicId}
                  alt={cat.title}
                  transforms={{ width: 720, crop: 'fill', aspectRatio: '4:5' }}
                  className="absolute inset-0 w-full h-full object-cover transition-transform duration-700 transition-architectural group-hover:scale-105"
                  fallbackSpec={{
                    title: cat.title.toUpperCase(),
                    code: cat.code,
                    tone: cat.tone,
                    silhouette: cat.silhouette,
                  }}
                />

                {/* Bottom Readability Scrim */}
                <div
                  aria-hidden="true"
                  className="absolute inset-0 bg-gradient-to-t from-[#134371]/95 via-[#134371]/40 to-transparent pointer-events-none"
                />

                {/* Top Category Index Pill & Arrow */}
                <div className="absolute top-3 left-3 right-3 flex items-center justify-between gap-2 z-10">
                  <span className="px-2.5 py-1 bg-[#134371]/85 backdrop-blur-md text-white font-mono text-[9px] sm:text-[10px] tracking-[0.14em] uppercase rounded-full border border-white/15">
                    {cat.code}
                  </span>
                  <span className="w-9 h-9 rounded-full bg-white/95 text-[var(--color-deep-blue)] group-hover:bg-[var(--color-fuchsia)] group-hover:text-white flex items-center justify-center shadow-xs transition-all duration-300 group-hover:translate-x-0.5 group-hover:-translate-y-0.5">
                    <ArrowUpRight className="w-4 h-4" />
                  </span>
                </div>

                {/* Editorial Overlay Title */}
                <div className="absolute inset-x-0 bottom-0 p-3.5 sm:p-5 z-10">
                  <h3
                    className={`font-editorial font-bold text-white leading-tight group-hover:text-[var(--color-ice-blue)] transition-colors ${
                      isHeroTile ? 'text-lg sm:text-2xl' : 'text-sm sm:text-lg'
                    }`}
                  >
                    {cat.title}
                  </h3>
                  <p className="text-[11px] sm:text-xs text-[var(--color-ice-blue)]/90 mt-1 line-clamp-1 sm:line-clamp-2">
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
