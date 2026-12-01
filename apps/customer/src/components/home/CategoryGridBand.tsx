import { Link } from 'react-router-dom';
import { ArrowUpRight } from 'lucide-react';
import { CloudinaryImage } from '@/components/common/CloudinaryImage';
import type { GarmentPlaceholderSpec } from '@/lib/cloudinary';

interface CategoryTile {
  id: string;
  code: string;
  title: string;
  subtitle: string;
  to: string;
  publicId: string;
  tone: GarmentPlaceholderSpec['tone'];
  silhouette: GarmentPlaceholderSpec['silhouette'];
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
  return (
    <section
      aria-labelledby="categories-band-heading"
      className="py-14 sm:py-20 bg-[var(--color-ice-blue)] bg-ivory-grid border-b border-[var(--border-subtle)]"
    >
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10">
        {/* Section Heading */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8 sm:mb-12">
          <div>
            <div className="flex items-center gap-2 mb-2">
              <span className="w-2 h-2 bg-[var(--color-fuchsia)]" />
              <span className="eyebrow-label text-[var(--color-fuchsia)] font-semibold">
                SHOP BY ARCHITECTURE
              </span>
            </div>
            <h2
              id="categories-band-heading"
              className="editorial-heading text-3xl sm:text-4xl lg:text-5xl font-bold text-[var(--color-deep-blue)] uppercase"
            >
              Categories &amp; Sub-Collections
            </h2>
          </div>

          <Link
            to="/collections/all"
            className="inline-flex items-center gap-2 self-start sm:self-auto px-4 py-2.5 border border-[var(--color-deep-blue)] text-xs font-mono font-semibold uppercase tracking-[0.16em] text-[var(--color-deep-blue)] hover:bg-[var(--color-deep-blue)] hover:text-white transition-colors rounded-arch"
          >
            All Categories <ArrowUpRight className="w-4 h-4" />
          </Link>
        </div>

        {/* 3-Column Desktop / 2-Column Mobile Responsive Multi-Row Grid */}
        <div className="grid grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-6">
          {CATEGORY_TILES.map((cat) => (
            <Link
              key={cat.id}
              to={cat.to}
              className="group relative flex flex-col bg-white border border-[var(--border-subtle)] hover:border-[var(--color-fuchsia)] transition-all duration-300 rounded-arch overflow-hidden hover:shadow-[var(--shadow-card-hover)]"
            >
              <div className="relative aspect-[4/5] bg-[var(--color-ice-blue)]/40 overflow-hidden">
                <CloudinaryImage
                  publicId={cat.publicId}
                  alt={cat.title}
                  transforms={{ width: 720, crop: 'fill', aspectRatio: '4:5' }}
                  className="w-full h-full object-cover transition-transform duration-700 transition-architectural group-hover:scale-105"
                  fallbackSpec={{
                    title: cat.title.toUpperCase(),
                    code: cat.code,
                    tone: cat.tone,
                    silhouette: cat.silhouette,
                  }}
                />

                {/* Top Category Index Pill */}
                <div className="absolute top-3 left-3 right-3 flex items-center justify-between">
                  <span className="px-2.5 py-1 bg-[var(--color-deep-blue)] text-white font-mono text-[10px] tracking-[0.14em] uppercase rounded-sharp">
                    {cat.code}
                  </span>
                  <span className="p-1.5 bg-white text-[var(--color-deep-blue)] group-hover:bg-[var(--color-fuchsia)] group-hover:text-white transition-colors rounded-sharp shadow-xs">
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </span>
                </div>
              </div>

              <div className="p-3.5 sm:p-5 bg-white border-t border-[var(--border-subtle)] flex-1 flex flex-col justify-between">
                <div>
                  <h3 className="font-editorial text-base sm:text-xl font-bold text-[var(--color-deep-blue)] group-hover:text-[var(--color-fuchsia)] transition-colors">
                    {cat.title}
                  </h3>
                  <p className="text-[11px] sm:text-xs text-[var(--ink-muted)] mt-1 leading-relaxed">
                    {cat.subtitle}
                  </p>
                </div>
              </div>
            </Link>
          ))}
        </div>
      </div>
    </section>
  );
}
