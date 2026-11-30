import { Link } from 'react-router-dom';
import { ArrowRight, Ruler } from 'lucide-react';
import type { GarmentSize } from '@/types/catalog';

const FULL_SIZE_MATRIX: GarmentSize[] = [
  'XXS',
  'XS',
  'S',
  'M',
  'L',
  'XL',
  'XXL',
  'XXXL',
];

interface SizeMatrixBandProps {
  selectedSize?: GarmentSize;
  onSelectSize: (size: GarmentSize | undefined) => void;
}

export function SizeMatrixBand({ selectedSize, onSelectSize }: SizeMatrixBandProps) {
  return (
    <section
      aria-labelledby="size-matrix-heading"
      className="py-14 sm:py-16 bg-[var(--bg-navy)] text-[var(--ink-ivory)] bg-architectural-grid border-b border-[var(--border-navy)]"
    >
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-8">
          <div>
            <div className="flex items-center gap-2 mb-2">
              <Ruler className="w-3.5 h-3.5 text-[var(--accent-blue)]" />
              <span className="eyebrow-label text-[var(--accent-blue)]">
                PRECISION FIT MATRIX // XXS – XXXL
              </span>
            </div>
            <h2
              id="size-matrix-heading"
              className="editorial-heading text-2xl sm:text-4xl font-bold text-white uppercase"
            >
              Shop By Size
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {selectedSize && (
              <button
                type="button"
                onClick={() => onSelectSize(undefined)}
                className="px-3.5 py-2 border border-[var(--border-navy-strong)] text-xs font-mono uppercase tracking-[0.14em] text-[var(--ink-ivory)] hover:border-white transition-colors rounded-arch"
              >
                Clear Size ({selectedSize})
              </button>
            )}
            <Link
              to={selectedSize ? `/collections/all?size=${selectedSize}` : '/collections/all'}
              className="inline-flex items-center gap-2 px-4 py-2 bg-[var(--accent-blue)] hover:bg-[var(--accent-blue-hover)] text-white font-mono text-xs uppercase tracking-[0.14em] transition-colors rounded-arch"
            >
              {selectedSize ? `Open Size ${selectedSize} Catalog` : 'Full Size Catalog'}{' '}
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        </div>

        {/* 8-Tile Size Selector Matrix (XXS through XXXL) */}
        <div className="grid grid-cols-4 sm:grid-cols-8 gap-2.5 sm:gap-3">
          {FULL_SIZE_MATRIX.map((size) => {
            const isActive = selectedSize === size;
            return (
              <button
                key={size}
                type="button"
                onClick={() => onSelectSize(isActive ? undefined : size)}
                aria-pressed={isActive}
                className={`group relative py-4 sm:py-5 px-2 border font-editorial text-lg sm:text-xl font-bold tracking-[0.06em] uppercase transition-all duration-200 rounded-arch ${
                  isActive
                    ? 'bg-[var(--accent-blue)] border-[var(--accent-blue)] text-white shadow-[0_0_0_1px_#0047FF]'
                    : 'bg-[var(--bg-black)]/80 border-[var(--border-navy-strong)] text-[var(--ink-ivory)] hover:border-[var(--accent-blue)] hover:bg-[var(--surface-navy)] hover:text-white'
                }`}
              >
                <span className="block">{size}</span>
                <span
                  className={`block font-mono text-[9px] tracking-[0.14em] mt-1 ${
                    isActive
                      ? 'text-white/90'
                      : 'text-[var(--ink-on-navy-muted)] group-hover:text-[var(--accent-blue)]'
                  }`}
                >
                  {isActive ? 'ACTIVE' : 'FILTER'}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
}
