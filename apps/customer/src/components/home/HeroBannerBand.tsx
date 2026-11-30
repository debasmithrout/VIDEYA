import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { CloudinaryImage } from '@/components/common/CloudinaryImage';

export function HeroBannerBand() {
  return (
    <section
      aria-label="VIDEYA Drop 04 Campaign Hero"
      className="relative w-full bg-[var(--bg-navy)] text-[var(--ink-ivory)] bg-architectural-grid border-b border-[var(--border-navy)] overflow-hidden"
    >
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 py-14 sm:py-20 lg:py-28">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
          {/* Left Editorial Campaign Block */}
          <div className="lg:col-span-7 space-y-6">
            <div className="inline-flex items-center gap-2.5 px-3 py-1.5 bg-[var(--surface-navy)] border border-[var(--border-navy-strong)] rounded-arch">
              <span className="w-1.5 h-1.5 bg-[var(--accent-blue)]" />
              <span className="eyebrow-label text-[var(--ink-ivory)]">
                LONDON • PARIS • MUMBAI // DROP 04
              </span>
            </div>

            <h1 className="editorial-heading text-4xl sm:text-6xl lg:text-7xl font-bold text-white uppercase">
              The State of{' '}
              <span className="text-[var(--ink-ivory)] block sm:inline">Being Ready.</span>
            </h1>

            <p className="text-sm sm:text-base text-[var(--ink-on-navy-muted)] max-w-xl leading-relaxed">
              Minimalist luxury streetwear and contemporary tailoring engineered for continuous transit. Japanese wool-blends, sealed storm gabardine, and 520GSM organic interlock in architectural cuts.
            </p>

            <div className="flex flex-col sm:flex-row gap-3.5 pt-2">
              <Link
                to="/collections/all"
                className="inline-flex items-center justify-center gap-2.5 px-7 py-4 bg-[var(--accent-blue)] hover:bg-[var(--accent-blue-hover)] text-white font-mono text-xs uppercase tracking-[0.18em] transition-colors rounded-arch"
              >
                Explore Drop 04 <ArrowRight className="w-4 h-4" />
              </Link>
              <Link
                to="/men-all-products"
                className="inline-flex items-center justify-center gap-2.5 px-7 py-4 border border-[var(--border-navy-strong)] hover:border-white text-[var(--ink-ivory)] font-mono text-xs uppercase tracking-[0.18em] transition-colors rounded-arch"
              >
                Shop Men&apos;s Archive
              </Link>
            </div>
          </div>

          {/* Right Lookbook Visual Split */}
          <div className="lg:col-span-5">
            <div className="relative p-3 sm:p-4 bg-[var(--surface-navy)] border border-[var(--border-navy-strong)] rounded-arch deck-elevation">
              <div className="grid grid-cols-2 gap-3">
                <Link
                  to="/collections/tailoring"
                  className="group aspect-[4/5] bg-[var(--bg-black)] overflow-hidden border border-[var(--border-navy)] block"
                >
                  <CloudinaryImage
                    publicId="videya/hero/vdy-01-kuro-editorial"
                    alt="VIDEYA Kuro Architectural Blazer"
                    loading="eager"
                    transforms={{ width: 640, crop: 'fill', aspectRatio: '4:5' }}
                    className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                    fallbackSpec={{
                      title: 'KURO BLAZER',
                      code: 'VDY-TL-01',
                      tone: 'navy',
                      silhouette: 'blazer',
                    }}
                  />
                </Link>
                <Link
                  to="/collections/streetwear"
                  className="group aspect-[4/5] bg-ivory overflow-hidden border border-[var(--border-navy)] translate-y-4 block"
                >
                  <CloudinaryImage
                    publicId="videya/hero/vdy-04-cobalt-overshirt"
                    alt="VIDEYA Cobalt Box-Cut Overshirt"
                    loading="eager"
                    transforms={{ width: 640, crop: 'fill', aspectRatio: '4:5' }}
                    className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                    fallbackSpec={{
                      title: 'COBALT OVERSHIRT',
                      code: 'VDY-SW-04',
                      tone: 'ivory',
                      silhouette: 'overshirt',
                    }}
                  />
                </Link>
              </div>

              <div className="mt-7 pt-3 border-t border-[var(--border-navy)] flex items-center justify-between text-[11px] font-mono text-[var(--ink-on-navy-muted)] uppercase">
                <span>MIDNIGHT NAVY · IVORY · OBSIDIAN</span>
                <Link
                  to="/lookbook"
                  className="text-white hover:text-[var(--accent-blue)] transition-colors"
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
