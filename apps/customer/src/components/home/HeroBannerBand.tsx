import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { V1_CUSTOMER_SCOPE } from '@/config/v1Scope';
import { DEALS_PEDESTAL_FIXTURES } from '@/data/catalogFixtures';
import {
  fetchActiveHomepageCampaigns,
  type HomepageCampaignSlide,
} from '@/services/campaignService';
import { fetchDealsPedestal } from '@/services/catalogService';
import type { DealOffer } from '@/types/catalog';

export interface VerifiedWinterSaleOffer {
  eyebrow: string;
  headline: string;
  supportingLine: string;
  ctaLabel: string;
  destination: string;
  bannerImageSrc: string;
}

export function deriveVerifiedWinterSaleOffer(
  deals: DealOffer[] = DEALS_PEDESTAL_FIXTURES,
  campaigns: HomepageCampaignSlide[] = []
): VerifiedWinterSaleOffer {
  const campaignWithPct = campaigns.find((c) => /(\d{1,2})%\s*off/i.test(`${c.headline} ${c.supportingText}`));
  const campaignPctMatch = campaignWithPct
    ? `${campaignWithPct.headline} ${campaignWithPct.supportingText}`.match(/(\d{1,2})%/i)
    : null;

  const dealPercentages = deals
    .map((d) => {
      const explicitMatch = d.discount_label?.match(/(\d{1,2})%/);
      if (explicitMatch) return Number(explicitMatch[1]);
      if (d.mrp_inr && d.mrp_inr > d.starting_price_inr) {
        return Math.round(((d.mrp_inr - d.starting_price_inr) / d.mrp_inr) * 100);
      }
      return 0;
    })
    .filter((n) => Number.isFinite(n) && n > 0);

  const maxPct = Math.max(
    campaignPctMatch ? Number(campaignPctMatch[1]) : 0,
    ...dealPercentages,
    0
  );

  const headline =
    maxPct > 0
      ? `UP TO ${maxPct}% OFF SELECTED STYLES`
      : 'WINTER ARCHIVE MARKDOWNS — SELECTED STYLES';

  return {
    eyebrow: 'WINTER SALE',
    headline,
    supportingLine: 'Seasonal outerwear, structured wool coats & winter archive markdowns',
    ctaLabel: 'SHOP SALE',
    destination: '/collections/deals',
    bannerImageSrc: '/images/cat-winterwear.jpg',
  };
}

export interface HeroSlide {
  id: string;
  src: string;
  mobileSrc?: string;
  alt: string;
  objectPositionClass: string;
  headline?: string;
  supportingText?: string;
  ctaLabel?: string;
  ctaDestination?: string;
}

export const HERO_ROTATION_INTERVAL_MS = 5000;

export const HERO_SLIDES: HeroSlide[] = [
  {
    id: 'sale-campaign',
    src: '/images/hero-sale-campaign.jpg',
    alt: 'VIDEYA winter outerwear and structured wool tailoring campaign',
    objectPositionClass: 'object-[70%_14%] sm:object-[68%_15%] lg:object-[65%_15%]',
  },
  {
    id: 'transit-overcoats',
    src: '/images/hero-campaign-transit.jpg',
    alt: 'VIDEYA navy wool overcoats and storm gabardine in architectural courtyard',
    objectPositionClass: 'object-[70%_16%] sm:object-[70%_18%] lg:object-[72%_18%]',
  },
  {
    id: 'technical-streetwear',
    src: '/images/hero-campaign-streetwear.jpg',
    alt: 'VIDEYA heavyweight knitwear and technical trench coat transit campaign',
    objectPositionClass: 'object-[76%_14%] sm:object-[76%_15%] lg:object-[78%_15%]',
  },
  {
    id: 'structured-tailoring',
    src: '/images/cat-tailoring.jpg',
    alt: 'VIDEYA contemporary structured wool tailoring lookbook edit',
    objectPositionClass: 'object-[58%_20%] sm:object-[60%_20%] lg:object-[62%_20%]',
  },
];

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function HeroBannerBand() {
  const [activeSlideIndex, setActiveSlideIndex] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [reducedMotion, setReducedMotion] = useState<boolean>(() => prefersReducedMotion());
  const [publishedCampaigns, setPublishedCampaigns] = useState<HomepageCampaignSlide[]>([]);
  const [verifiedDeals, setVerifiedDeals] = useState<DealOffer[]>(DEALS_PEDESTAL_FIXTURES);
  const touchStartXRef = useRef<number | null>(null);

  useEffect(() => {
    let active = true;
    if (V1_CUSTOMER_SCOPE.enableHomepageCms) {
      void fetchActiveHomepageCampaigns().then((slides) => {
        if (active && slides.length > 0) {
          setPublishedCampaigns(slides);
          setActiveSlideIndex(0);
        }
      });
    }
    void fetchDealsPedestal().then((res) => {
      if (active && Array.isArray(res.data) && res.data.length > 0) {
        setVerifiedDeals(res.data);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const slides: HeroSlide[] =
    publishedCampaigns.length > 0
      ? publishedCampaigns.map((c, idx) => ({
          id: c.id || `campaign-${idx}`,
          src: c.desktopBannerUrl,
          mobileSrc: c.mobileBannerUrl || c.desktopBannerUrl,
          alt: c.headline || c.name,
          objectPositionClass: 'object-[68%_15%] lg:object-[66%_16%]',
          headline: c.headline,
          supportingText: c.supportingText,
          ctaLabel: c.ctaLabel,
          ctaDestination: c.ctaDestination,
        }))
      : HERO_SLIDES;

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return;
    }
    const mediaQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    const syncPreference = () => setReducedMotion(mediaQuery.matches);
    syncPreference();
    if (typeof mediaQuery.addEventListener === 'function') {
      mediaQuery.addEventListener('change', syncPreference);
      return () => mediaQuery.removeEventListener('change', syncPreference);
    }
    mediaQuery.addListener(syncPreference);
    return () => mediaQuery.removeListener(syncPreference);
  }, []);

  useEffect(() => {
    if (isPaused || reducedMotion || slides.length <= 1) {
      return;
    }

    const intervalId = window.setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) {
        return;
      }
      setActiveSlideIndex((prev) => (prev + 1) % slides.length);
    }, HERO_ROTATION_INTERVAL_MS);

    return () => {
      window.clearInterval(intervalId);
    };
  }, [isPaused, reducedMotion, slides.length]);

  const safeIndex = activeSlideIndex % slides.length;
  const activeSlide = slides[safeIndex] ?? slides[0];
  const winterSaleOffer = deriveVerifiedWinterSaleOffer(verifiedDeals, publishedCampaigns);

  return (
    <section
      aria-label="VIDEYA Winter Campaign Hero"
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
      onTouchStart={(e) => {
        touchStartXRef.current = e.touches[0]?.clientX ?? null;
      }}
      onTouchEnd={(e) => {
        if (touchStartXRef.current === null || slides.length <= 1) return;
        const deltaX = (e.changedTouches[0]?.clientX ?? touchStartXRef.current) - touchStartXRef.current;
        touchStartXRef.current = null;
        if (Math.abs(deltaX) >= 40) {
          setIsPaused(true);
          setActiveSlideIndex((prev) =>
            deltaX < 0 ? (prev + 1) % slides.length : (prev - 1 + slides.length) % slides.length
          );
        }
      }}
      onFocusCapture={() => setIsPaused(true)}
      onBlurCapture={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
          setIsPaused(false);
        }
      }}
      className="relative w-full min-h-[580px] sm:min-h-[620px] lg:min-h-[680px] bg-[var(--color-deep-blue)] text-white border-b border-[var(--border-subtle)] overflow-hidden flex items-end sm:items-center"
    >
      {/* Full-Bleed Auto-Rotating Menswear Campaign Slides */}
      <div aria-hidden="true" className="absolute inset-0 w-full h-full">
        {slides.map((slide, index) => {
          const isActive = index === safeIndex;
          return (
            <picture key={slide.id}>
              {slide.mobileSrc && slide.mobileSrc !== slide.src && (
                <source media="(max-width: 639px)" srcSet={slide.mobileSrc} />
              )}
              <img
                src={slide.src}
                alt={isActive ? slide.alt : ''}
                loading={index === 0 ? 'eager' : 'lazy'}
                decoding="async"
                data-hero-slide={slide.id}
                data-active={isActive ? 'true' : 'false'}
                className={`absolute inset-0 w-full h-full object-cover ${slide.objectPositionClass} select-none transition-[opacity,transform] duration-1000 ease-out will-change-[opacity,transform] ${
                  isActive ? 'opacity-100 scale-100' : 'opacity-0 scale-[1.04]'
                }`}
              />
            </picture>
          );
        })}
      </div>

      {/* Responsive Editorial Scrims — Strong Bottom Scrim on Mobile, Asymmetric Left Scrim on Desktop */}
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-gradient-to-t from-[#134371] via-[#134371]/80 via-55% to-[#134371]/25 lg:hidden pointer-events-none"
      />
      <div
        aria-hidden="true"
        className="hidden lg:block absolute inset-0 bg-gradient-to-r from-[#134371]/95 via-[#134371]/72 via-48% to-[#134371]/15 pointer-events-none"
      />
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-[radial-gradient(circle_at_12%_88%,rgba(219,13,117,0.2),transparent_48%)] pointer-events-none"
      />

      {/* Foreground Campaign Content */}
      <div className="relative z-10 w-full max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 pt-24 pb-8 sm:py-16 lg:py-20">
        <div className="max-w-2xl space-y-4 sm:space-y-6">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/10 backdrop-blur-md border border-white/20">
            <span className="w-1.5 h-1.5 rounded-full bg-[var(--color-fuchsia)]" />
            <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.18em] text-[var(--color-ice-blue)]">
              AW26 // TRANSIT ARCHIVE
            </span>
          </div>

          <h1 className="editorial-heading text-[2.5rem] leading-[0.95] sm:text-6xl lg:text-7xl font-bold text-white uppercase drop-shadow-sm">
            The State of{' '}
            <span className="text-[var(--color-ice-blue)] block sm:inline">Being Ready.</span>
          </h1>

          <p className="text-xs sm:text-base text-[var(--color-ice-blue)]/95 max-w-xl leading-relaxed">
            Minimalist luxury streetwear and contemporary tailoring engineered for continuous transit. Japanese wool-blends, sealed storm gabardine, and 520GSM organic interlock.
          </p>

          {/* Touch-Friendly Rounded Pill CTAs */}
          <div className="flex flex-col sm:flex-row gap-3 pt-1">
            <Link
              to="/collections/all"
              className="group inline-flex items-center justify-center gap-2.5 min-h-[48px] px-7 py-3.5 bg-[var(--color-fuchsia)] hover:bg-white text-white hover:text-[var(--color-deep-blue)] font-mono text-xs font-semibold uppercase tracking-[0.18em] rounded-full shadow-md active:scale-[0.98] transition-all"
            >
              <span>Explore Collection</span>
              <ArrowRight className="w-4 h-4 transition-transform duration-300 group-hover:translate-x-1" />
            </Link>
            <Link
              to="/men-all-products"
              className="inline-flex items-center justify-center gap-2.5 min-h-[48px] px-7 py-3.5 bg-[#134371]/70 backdrop-blur-md border border-[#D8E2EB]/60 text-white hover:bg-[#D8E2EB] hover:text-[#134371] font-mono text-xs font-semibold uppercase tracking-[0.18em] rounded-full active:scale-[0.98] transition-all"
            >
              Shop Men&apos;s Archive
            </Link>
          </div>

          {/* Visual Editorial Winter Sale Campaign Banner — Entire Card Clickable -> /collections/deals */}
          <Link
            to={winterSaleOffer.destination}
            data-testid="hero-winter-sale-banner"
            aria-label={`${winterSaleOffer.eyebrow}: ${winterSaleOffer.headline}. ${winterSaleOffer.supportingLine}. ${winterSaleOffer.ctaLabel}`}
            className="group relative block w-full overflow-hidden rounded-2xl border border-white/25 border-l-4 border-l-[var(--color-fuchsia)] hover:border-[var(--color-fuchsia)] shadow-lg active:scale-[0.99] focus:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-[#134371] transition-all"
          >
            {/* Campaign Garment Visual Background */}
            <img
              src={winterSaleOffer.bannerImageSrc}
              alt=""
              aria-hidden="true"
              className="absolute inset-0 w-full h-full object-cover object-[76%_24%] transition-transform duration-700 group-hover:scale-105 select-none pointer-events-none"
            />
            {/* Refined Deep Blue + Subtle Fuchsia Campaign Overlay */}
            <div
              aria-hidden="true"
              className="absolute inset-0 bg-gradient-to-r from-[#134371]/96 via-[#134371]/86 to-[#134371]/45 pointer-events-none"
            />
            <div
              aria-hidden="true"
              className="absolute inset-0 bg-[radial-gradient(circle_at_92%_50%,rgba(219,13,117,0.28),transparent_50%)] pointer-events-none"
            />

            <div className="relative z-10 min-h-[72px] sm:min-h-[84px] lg:min-h-[92px] px-4 py-2.5 sm:px-5 sm:py-3 flex items-center justify-between gap-3 sm:gap-5">
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-[var(--color-fuchsia)] text-white font-mono text-[9px] sm:text-[10px] font-bold uppercase tracking-[0.16em]">
                    {winterSaleOffer.eyebrow}
                  </span>
                  <span className="font-editorial text-sm sm:text-base lg:text-lg font-bold uppercase tracking-wide text-white leading-tight">
                    {winterSaleOffer.headline}
                  </span>
                </div>
                <p className="text-[11px] sm:text-xs text-[var(--color-ice-blue)] line-clamp-1 sm:line-clamp-none">
                  {winterSaleOffer.supportingLine}
                </p>
              </div>

              <span className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 sm:px-4 py-1.5 rounded-full bg-white text-[var(--color-deep-blue)] group-hover:bg-[var(--color-fuchsia)] group-hover:text-white font-mono text-[10px] sm:text-[11px] font-bold uppercase tracking-[0.14em] shrink-0 shadow-sm transition-colors">
                <span>{winterSaleOffer.ctaLabel}</span>
                <ArrowRight className="w-3.5 h-3.5 text-[var(--color-fuchsia)] group-hover:text-white transition-transform duration-300 group-hover:translate-x-0.5" />
              </span>
            </div>
          </Link>
        </div>

        {/* Campaign Meta & Tactile Slide Indicators */}
        <div className="mt-6 sm:mt-8 pt-4 border-t border-white/15 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3.5 sm:gap-5 text-[11px] font-mono uppercase tracking-[0.16em] text-[var(--color-ice-blue)]/90">
            <span>AW26 CAMPAIGN</span>
            <span className="w-1.5 h-1.5 rounded-full bg-[var(--color-fuchsia)]" />
            <Link
              to="/lookbook"
              className="inline-flex items-center min-h-[36px] text-white hover:text-[var(--color-fuchsia)] font-semibold underline underline-offset-4 transition-colors"
            >
              VIEW LOOKBOOK →
            </Link>
          </div>

          <div
            role="group"
            aria-label="Hero campaign slides"
            className="flex items-center gap-2.5"
          >
            <span className="font-mono text-[10px] tracking-[0.18em] text-[var(--color-ice-blue)]/85">
              {String(safeIndex + 1).padStart(2, '0')} / {String(slides.length).padStart(2, '0')}
            </span>
            <span className="sr-only" aria-live="polite">
              {activeSlide.alt}
            </span>
            <div className="flex items-center gap-1">
              {slides.map((slide, index) => {
                const isActive = index === safeIndex;
                return (
                  <button
                    key={slide.id}
                    type="button"
                    onClick={() => setActiveSlideIndex(index)}
                    aria-label={`Show slide ${index + 1} of ${slides.length}`}
                    aria-pressed={isActive}
                    className="min-w-[28px] min-h-[36px] flex items-center justify-center focus:outline-none focus-visible:ring-2 focus-visible:ring-white rounded-full cursor-pointer"
                  >
                    <span
                      className={`block h-1.5 rounded-full transition-all duration-300 ${
                        isActive
                          ? 'w-7 bg-[var(--color-fuchsia)]'
                          : 'w-2.5 bg-[#D8E2EB]/45 hover:bg-white/80'
                      }`}
                    />
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
