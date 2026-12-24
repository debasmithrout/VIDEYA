import { productImageSource } from '@/types/catalog';
import { Link } from 'react-router-dom';
import { ArrowRight, Eye } from 'lucide-react';
import { CloudinaryImage } from '@/components/common/CloudinaryImage';
import { formatInr } from '@/services/catalogService';
import type { ShowroomDisplayItem } from './types';

interface ShowroomFallbackProps {
  items: ShowroomDisplayItem[];
  reason?: 'unsupported' | 'reduced-motion' | 'user-choice';
  onRetry3D?: () => void;
}

export function ShowroomFallback({
  items,
  reason = 'unsupported',
  onRetry3D,
}: ShowroomFallbackProps) {
  return (
    <div className="relative w-full bg-[var(--bg-navy)] text-[var(--ink-ivory)] border-b border-[var(--border-navy)] py-14 sm:py-20 px-4 sm:px-6 lg:px-10 bg-architectural-grid">
      <div className="max-w-[1440px] mx-auto space-y-8">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 border-b border-[var(--border-navy)]">
          <div>
            <div className="inline-flex items-center gap-2 px-2.5 py-1 bg-[var(--surface-navy)] border border-[var(--border-navy-strong)] rounded-sharp mb-2">
              <span className="w-1.5 h-1.5 bg-[var(--accent-blue)]" />
              <span className="eyebrow-label text-white">
                {reason === 'reduced-motion'
                  ? 'ACCESSIBILITY VIEW // REDUCED MOTION ACTIVE'
                  : 'CURATED ATELIER EDIT // 2D SHOWROOM MODE'}
              </span>
            </div>
            <h2 className="editorial-heading text-3xl sm:text-5xl font-bold text-white uppercase">
              Showroom Featured Display
            </h2>
            <p className="text-xs sm:text-sm text-[var(--ink-on-navy-muted)] mt-1.5 max-w-xl">
              High-definition presentation of current showroom garments engineered in Japanese wool, 700-fill down, and heavy merino knit.
            </p>
          </div>

          <div className="flex items-center gap-3">
            {onRetry3D && (
              <button
                type="button"
                onClick={onRetry3D}
                className="px-4 py-2.5 border border-[var(--border-navy-strong)] hover:border-white text-xs font-mono uppercase tracking-[0.14em] text-white transition-colors rounded-arch flex items-center gap-2"
              >
                <Eye className="w-3.5 h-3.5 text-[var(--accent-blue)]" /> Launch 3D Experience
              </button>
            )}
            <Link
              to="/collections/all"
              className="px-5 py-2.5 bg-[var(--accent-blue)] hover:bg-[var(--accent-blue-hover)] text-xs font-mono uppercase tracking-[0.16em] text-white transition-colors rounded-arch"
            >
              All Garments →
            </Link>
          </div>
        </div>

        {/* 3 Representative Showroom Garments */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {items.map((item, idx) => {
            const product = item.product;
            const primaryImg = product.images.find((img) => img.is_primary) ?? product.images[0];
            return (
              <article
                key={item.id}
                className="bg-[var(--surface-navy)] border border-[var(--border-navy)] rounded-arch overflow-hidden flex flex-col justify-between p-5 space-y-4 hover:border-[var(--accent-blue)] transition-colors"
              >
                <div>
                  <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-[0.16em] text-[var(--ink-on-navy-muted)] mb-2">
                    <span>POSITION 0{idx + 1}</span>
                    <span className="text-[var(--accent-blue)]">{item.zone}</span>
                  </div>
                  <div className="aspect-[4/5] bg-[var(--bg-black)] overflow-hidden rounded-sharp mb-4">
                    <CloudinaryImage
                      publicId={productImageSource(primaryImg)}
                      alt={product.title}
                      transforms={{ width: 640, crop: 'fill', aspectRatio: '4:5' }}
                      className="w-full h-full object-cover"
                      fallbackSpec={{
                        title: product.title,
                        code: product.sku_prefix,
                        tone: primaryImg?.tone ?? 'navy',
                        silhouette: primaryImg?.silhouette ?? 'blazer',
                      }}
                    />
                  </div>
                  <h3 className="font-editorial text-xl font-bold text-white uppercase">
                    {product.title}
                  </h3>
                  <p className="text-xs text-[var(--ink-on-navy-muted)] mt-1">
                    {product.subtitle}
                  </p>
                  <p className="text-[11px] text-[var(--ink-on-navy-muted)]/80 mt-2 line-clamp-2">
                    {product.fabric_spec}
                  </p>
                </div>

                <div className="pt-4 border-t border-[var(--border-navy)] flex items-center justify-between">
                  <span className="font-mono text-sm font-semibold text-white">
                    {formatInr(product.price_inr)}
                  </span>
                  <Link
                    to={`/collections/all?category=${product.category}`}
                    className="inline-flex items-center gap-1.5 font-mono text-xs uppercase tracking-[0.14em] text-[var(--accent-blue)] hover:text-white transition-colors"
                  >
                    Inspect <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                </div>
              </article>
            );
          })}
        </div>
      </div>
    </div>
  );
}
