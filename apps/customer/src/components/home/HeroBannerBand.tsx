import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { CloudinaryImage } from '@/components/common/CloudinaryImage';

export function HeroBannerBand() {
  return (
    <section
      aria-label="VIDEYA Drop 04 Campaign Hero"
      className="relative w-full bg-[var(--color-ice-blue)] text-[var(--color-deep-blue)] bg-ivory-grid border-b border-[var(--border-subtle)] overflow-hidden"
    >
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 py-14 sm:py-20 lg:py-24">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
          {/* Left Editorial Campaign Block */}
          <div className="lg:col-span-7 space-y-6">
            <div className="inline-flex items-center gap-2.5 px-3 py-1.5 bg-white border border-[var(--border-subtle)] rounded-arch shadow-2xs">
              <span className="w-2 h-2 bg-[var(--color-fuchsia)]" />
              <span className="eyebrow-label text-[var(--color-deep-blue)] font-semibold">
                LONDON • PARIS • MUMBAI // DROP 04
              </span>
            </div>

            <h1 className="editorial-heading text-4xl sm:text-6xl lg:text-7xl font-bold text-[var(--color-deep-blue)] uppercase">
              The State of{' '}
              <span className="text-[var(--color-deep-blue)] block sm:inline">Being Ready.</span>
            </h1>

            <p className="text-sm sm:text-base text-[var(--ink-secondary)] max-w-xl leading-relaxed">
              Minimalist luxury streetwear and contemporary tailoring engineered for continuous transit. Japanese wool-blends, sealed storm gabardine, and 520GSM organic interlock in architectural cuts.
            </p>

            <div className="flex flex-col sm:flex-row gap-3.5 pt-2">
              <Link
                to="/collections/all"
                className="inline-flex items-center justify-center gap-2.5 px-7 py-4 bg-[var(--color-fuchsia)] hover:bg-[var(--color-deep-blue)] text-white font-mono text-xs font-semibold uppercase tracking-[0.18em] transition-colors rounded-arch shadow-sm"
              >
                Explore Drop 04 <ArrowRight className="w-4 h-4" />
              </Link>
              <Link
                to="/men-all-products"
                className="inline-flex items-center justify-center gap-2.5 px-7 py-4 bg-transparent border border-[var(--color-deep-blue)] text-[var(--color-deep-blue)] hover:bg-[var(--color-deep-blue)] hover:text-white font-mono text-xs font-semibold uppercase tracking-[0.18em] transition-colors rounded-arch"
              >
                Shop Men&apos;s Archive
              </Link>
            </div>
          </div>

          {/* Right Lookbook Visual Split (Clean natural photography, zero color wash) */}
          <div className="lg:col-span-5">
            <div className="relative p-3 sm:p-4 bg-white border border-[var(--border-subtle)] rounded-arch pedestal-elevation">
              <div className="grid grid-cols-2 gap-3">
                <Link
                  to="/collections/tailoring"
                  className="group flex flex-col bg-white border border-[var(--border-subtle)] hover:border-[var(--color-fuchsia)] rounded-arch overflow-hidden transition-colors"
                >
                  <div className="relative aspect-[4/5] bg-[var(--color-ice-blue)]/40 overflow-hidden">
                    <CloudinaryImage
                      publicId="videya/hero/vdy-01-kuro-editorial"
                      alt="VIDEYA Kuro Architectural Blazer"
                      loading="eager"
                      transforms={{ width: 640, crop: 'fill', aspectRatio: '4:5' }}
                      className="w-full h-full object-cover transition-transform duration-700 group-hover:scale-105"
                      fallbackSpec={{
                        title: 'KURO BLAZER',
                        code: 'VDY-TL-01',
                        tone: 'navy',
                        silhouette: 'blazer',
                      }}
                    />
                  </div>
                  <div className="p-2.5 sm:p-3 bg-white border-t border-[var(--border-subtle)]">
                    <span className="font-mono text-[9px] text-[var(--color-fuchsia)] font-semibold tracking-[0.18em] uppercase block">
                      TAILORING // 01
                    </span>
                    <p className="font-editorial text-xs font-bold text-[var(--color-deep-blue)] mt-0.5">
                      Kuro Wool Blazer
                    </p>
                  </div>
                </Link>

                <Link
                  to="/collections/streetwear"
                  className="group flex flex-col bg-white border border-[var(--border-subtle)] hover:border-[var(--color-fuchsia)] rounded-arch translate-y-3 overflow-hidden transition-colors"
                >
                  <div className="relative aspect-[4/5] bg-[var(--color-ice-blue)]/40 overflow-hidden">
                    <CloudinaryImage
                      publicId="videya/hero/vdy-04-cobalt-overshirt"
                      alt="VIDEYA Cobalt Box-Cut Overshirt"
                      loading="eager"
                      transforms={{ width: 640, crop: 'fill', aspectRatio: '4:5' }}
                      className="w-full h-full object-cover transition-transform duration-700 group-hover:scale-105"
                      fallbackSpec={{
                        title: 'COBALT OVERSHIRT',
                        code: 'VDY-SW-04',
                        tone: 'ivory',
                        silhouette: 'overshirt',
                      }}
                    />
                  </div>
                  <div className="p-2.5 sm:p-3 bg-white border-t border-[var(--border-subtle)]">
                    <span className="font-mono text-[9px] text-[var(--color-fuchsia)] font-semibold tracking-[0.18em] uppercase block">
                      STREETWEAR // 04
                    </span>
                    <p className="font-editorial text-xs font-bold text-[var(--color-deep-blue)] mt-0.5">
                      Cobalt Box Overshirt
                    </p>
                  </div>
                </Link>
              </div>

              <div className="mt-6 pt-3 border-t border-[var(--border-subtle)] flex items-center justify-between text-[11px] font-mono text-[var(--ink-muted)] uppercase">
                <span>AW26 // CAMPAIGN EDITION</span>
                <Link
                  to="/lookbook"
                  className="text-[var(--color-fuchsia)] hover:text-[var(--color-deep-blue)] font-semibold transition-colors"
                >
                  VIEW LOOKBOOK →
                </Link>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
