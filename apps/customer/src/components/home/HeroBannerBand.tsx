import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';

export function HeroBannerBand() {
  return (
    <section
      aria-label="VIDEYA Sale Campaign Hero"
      className="relative w-full min-h-[540px] sm:min-h-[600px] lg:min-h-[640px] bg-[var(--color-deep-blue)] text-white border-b border-[var(--border-subtle)] overflow-hidden flex items-center"
    >
      {/* Full-Bleed Menswear Campaign Photography */}
      <img
        src="/images/hero-sale-campaign.jpg"
        alt="VIDEYA winter outerwear and structured wool tailoring campaign"
        loading="eager"
        decoding="async"
        className="absolute inset-0 w-full h-full object-cover object-[72%_16%] sm:object-[68%_15%] lg:object-[65%_15%] select-none"
      />

      {/* Balanced Deep Navy Gradient Overlays for Text Readability */}
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-gradient-to-t from-[#134371]/92 via-[#134371]/65 to-[#134371]/35 lg:hidden"
      />
      <div
        aria-hidden="true"
        className="hidden lg:block absolute inset-0 bg-gradient-to-r from-[#134371]/95 via-[#134371]/72 via-45% to-[#134371]/15"
      />
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-[radial-gradient(circle_at_12%_88%,rgba(219,13,117,0.18),transparent_48%)] pointer-events-none"
      />

      {/* Foreground Campaign Content */}
      <div className="relative z-10 w-full max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 py-14 sm:py-20 lg:py-24">
        <div className="max-w-2xl space-y-5 sm:space-y-6">
          {/* Sale Campaign Offer Pill */}
          <Link
            to="/collections/deals"
            className="inline-flex flex-wrap items-center gap-2.5 px-3.5 py-1.5 bg-[var(--color-deep-blue)]/90 hover:bg-[var(--color-deep-blue)] border border-[var(--color-ice-blue)]/35 hover:border-[var(--color-fuchsia)] rounded-arch shadow-sm backdrop-blur-sm transition-colors"
          >
            <span className="px-2 py-0.5 bg-[var(--color-fuchsia)] text-white font-mono text-[10px] font-bold tracking-[0.16em] uppercase rounded-sharp">
              WINTER SALE
            </span>
            <span className="font-mono text-[11px] sm:text-xs font-semibold tracking-[0.12em] uppercase text-[var(--color-ice-blue)]">
              LIMITED TIME SALE — UP TO 30% OFF SELECTED STYLES
            </span>
          </Link>

          <h1 className="editorial-heading text-4xl sm:text-6xl lg:text-7xl font-bold text-white uppercase drop-shadow-sm">
            The State of{' '}
            <span className="text-[var(--color-ice-blue)] block sm:inline">Being Ready.</span>
          </h1>

          <p className="text-sm sm:text-base text-[var(--color-ice-blue)]/95 max-w-xl leading-relaxed">
            Minimalist luxury streetwear and contemporary tailoring engineered for continuous transit. Japanese wool-blends, sealed storm gabardine, and 520GSM organic interlock in architectural cuts.
          </p>

          <div className="flex flex-col sm:flex-row gap-3.5 pt-2">
            <Link
              to="/collections/all"
              className="inline-flex items-center justify-center gap-2.5 px-7 py-4 bg-[var(--color-fuchsia)] hover:bg-white text-white hover:text-[var(--color-deep-blue)] font-mono text-xs font-semibold uppercase tracking-[0.18em] transition-colors rounded-arch shadow-md"
            >
              Explore Collection <ArrowRight className="w-4 h-4" />
            </Link>
            <Link
              to="/men-all-products"
              className="inline-flex items-center justify-center gap-2.5 px-7 py-4 bg-[var(--color-deep-blue)]/50 border border-[var(--color-ice-blue)] text-white hover:bg-[var(--color-ice-blue)] hover:text-[var(--color-deep-blue)] font-mono text-xs font-semibold uppercase tracking-[0.18em] transition-colors rounded-arch backdrop-blur-xs"
            >
              Shop Men&apos;s Archive
            </Link>
          </div>

          <div className="pt-2 flex items-center gap-5 text-[11px] font-mono uppercase tracking-[0.16em] text-[var(--color-ice-blue)]/90">
            <span>AW26 CAMPAIGN</span>
            <span className="w-1 h-1 rounded-full bg-[var(--color-fuchsia)]" />
            <Link
              to="/lookbook"
              className="text-white hover:text-[var(--color-fuchsia)] font-semibold underline underline-offset-4 transition-colors"
            >
              VIEW LOOKBOOK →
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
