import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Pause, Play } from 'lucide-react';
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
  webpSrc?: string;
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
    id: 'runway-cover',
    src: '/images/runway/look-05-cutout.png',
    webpSrc: '/images/runway/look-05-cutout-848.webp',
    alt: 'VIDEYA winter campaign, black puffer over a ribbed knit and tailored trousers',
    objectPositionClass: 'object-top',
  },
  {
    id: 'sale-campaign',
    src: '/images/hero-sale-campaign.jpg',
    webpSrc: '/images/hero-sale-campaign.webp',
    alt: 'VIDEYA winter outerwear and structured wool tailoring campaign',
    objectPositionClass: 'object-[70%_14%] sm:object-[68%_15%] lg:object-[65%_15%]',
  },
  {
    id: 'transit-overcoats',
    src: '/images/hero-campaign-transit.jpg',
    webpSrc: '/images/hero-campaign-transit.webp',
    alt: 'VIDEYA navy wool overcoats and storm gabardine in architectural courtyard',
    objectPositionClass: 'object-[70%_16%] sm:object-[70%_18%] lg:object-[72%_18%]',
  },
  {
    id: 'technical-streetwear',
    src: '/images/hero-campaign-streetwear.jpg',
    webpSrc: '/images/hero-campaign-streetwear.webp',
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
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [paused, setPaused] = useState(false);
  const [visible, setVisible] = useState(true);
  const campaign = useRef<HTMLElement>(null);
  const touchY = useRef(0);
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

  const safeIndex = activeSlideIndex % slides.length;
  const activeSlide = slides[safeIndex] ?? slides[0];
  const [loaded, setLoaded] = useState<ReadonlySet<string>>(() => new Set());
  useEffect(() => {
    const root = campaign.current;
    if (!root) return;
    const media = matchMedia('(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)');
    let frame = 0;
    let box: DOMRect | undefined;
    let x = 0, y = 0;
    let magnet: HTMLElement | null = null;
    const reset = () => {
      cancelAnimationFrame(frame);
      frame = 0;
      root.style.removeProperty('--pan-x');
      root.style.removeProperty('--pan-y');
      magnet?.style.removeProperty('--attract');
      magnet = null;
      box = undefined;
    };
    const move = (event: PointerEvent) => {
      if (!media.matches || event.pointerType !== 'mouse' || document.documentElement.hasAttribute('data-lite')) return;
      x = event.clientX;
      y = event.clientY;
      const target = (event.target as Element).closest<HTMLElement>('.campaign-actions a');
      if (target !== magnet) magnet?.style.removeProperty('--attract');
      magnet = target;
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        box ??= root.getBoundingClientRect();
        const action = magnet?.getBoundingClientRect();
        root.style.setProperty('--pan-x', ((x - box.left) / box.width - .5) * 20 + 'px');
        root.style.setProperty('--pan-y', ((y - box.top) / box.height - .5) * 12 + 'px');
        if (action) magnet?.style.setProperty('--attract', ((x - action.left) / action.width - .5) * 10 + 'px');
      });
    };
    root.addEventListener('pointermove', move);
    root.addEventListener('pointerleave', reset);
    window.addEventListener('resize', reset);
    window.addEventListener('scroll', reset, {passive:true});
    media.addEventListener('change', reset);
    return () => {
      reset();
      root.removeEventListener('pointermove', move);
      root.removeEventListener('pointerleave', reset);
      window.removeEventListener('resize', reset);
      window.removeEventListener('scroll', reset);
      media.removeEventListener('change', reset);
    };
  }, []);

  const stopped = paused || hovered || focused || reducedMotion || !visible || !loaded.has(activeSlide.src);
  useEffect(() => {
    let inView = true;
    const sync = () => setVisible(inView && !document.hidden);
    const observer = typeof IntersectionObserver === 'undefined' ? null :
      new IntersectionObserver(([entry]) => { inView = entry.isIntersecting; sync(); });
    if (campaign.current) observer?.observe(campaign.current);
    document.addEventListener('visibilitychange', sync);
    sync();
    return () => {
      observer?.disconnect();
      document.removeEventListener('visibilitychange', sync);
    };
  }, []);

  // Pause the progress rail and the timer at the same point.
  const clock = useRef({ slide: 0, left: HERO_ROTATION_INTERVAL_MS });
  useEffect(() => {
    if (clock.current.slide !== activeSlideIndex) {
      clock.current = { slide: activeSlideIndex, left: HERO_ROTATION_INTERVAL_MS };
    }
    if (stopped || slides.length < 2) return;
    const start = performance.now();
    const id = window.setTimeout(() => {
      setActiveSlideIndex(i => (i + 1) % slides.length);
    }, clock.current.left);
    return () => {
      window.clearTimeout(id);
      clock.current.left = Math.max(0, clock.current.left - (performance.now() - start));
    };
  }, [stopped, slides.length, activeSlideIndex]);

  const winterSaleOffer = deriveVerifiedWinterSaleOffer(verifiedDeals, publishedCampaigns);

  return (
    <section
      aria-label="VIDEYA Winter Campaign Hero"
      ref={campaign}
      data-cover={!publishedCampaigns.length && safeIndex === 0}
      data-stopped={stopped}
      style={{ '--interval': HERO_ROTATION_INTERVAL_MS + 'ms' } as React.CSSProperties}
      onMouseEnter={() => setHovered(window.matchMedia('(hover: hover)').matches)}
      onMouseLeave={() => setHovered(false)}
      onTouchCancel={() => { touchStartXRef.current = null; setHovered(false); }}
      onTouchStart={(e) => {
        touchStartXRef.current = e.touches.length === 1 ? e.touches[0].clientX : null;
        touchY.current = e.touches[0].clientY;
        setHovered(true);
      }}
      onTouchEnd={(e) => {
        setHovered(false);
        if (touchStartXRef.current === null || slides.length <= 1) return;
        const deltaX = (e.changedTouches[0]?.clientX ?? touchStartXRef.current) - touchStartXRef.current;
        touchStartXRef.current = null;
        if (Math.abs(deltaX) >= 40 && Math.abs(deltaX) > Math.abs(e.changedTouches[0].clientY - touchY.current)) {
          setActiveSlideIndex((prev) =>
            deltaX < 0 ? (prev + 1) % slides.length : (prev - 1 + slides.length) % slides.length
          );
        }
      }}
      onFocusCapture={(event) => setFocused(event.target.matches(':focus-visible'))}
      onBlurCapture={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
          setFocused(false);
        }
      }}
      className="campaign relative w-full overflow-hidden flex items-end"
    >
      {/* Full-Bleed Auto-Rotating Menswear Campaign Slides */}
      <div aria-hidden="true" className="campaign-film absolute inset-0 w-full h-full">
        {!publishedCampaigns.length && (
          <div className="cover-studio">
            <img src="/videya-wordmark-ivory.png" alt="" />
            <i className="cover-light" />
          </div>
        )}
        {slides.map((slide, index) => {
          const isActive = index === safeIndex;
          // Stacked slides share a viewport, so native lazy loading starts them all at once.
          const shouldLoad = index === 0 || isActive || loaded.has(slides[0].src);
          const settle = () => setLoaded(prev => prev.has(slide.src) ? prev : new Set(prev).add(slide.src));
          return (
            <picture key={slide.id}>
              {slide === HERO_SLIDES[0] && (
                <source media="(max-width: 639px)" type="image/webp" srcSet="/images/runway/look-05-cutout-512.webp" />
              )}
              {shouldLoad && slide.mobileSrc && slide.mobileSrc !== slide.src && (
                <source media="(max-width: 639px)" srcSet={slide.mobileSrc} />
              )}
              {shouldLoad && slide.webpSrc && <source type="image/webp" srcSet={slide.webpSrc} />}
              <img
                data-src={slide.src}
                src={shouldLoad ? slide.src : undefined}
                onLoad={settle}
                onError={settle}
                alt={isActive ? slide.alt : ''}
                loading={isActive ? 'eager' : 'lazy'}
                {...{ fetchpriority: isActive ? 'high' : 'low' }}
                decoding="async"
                data-hero-slide={slide.id}
                data-active={isActive ? 'true' : 'false'}
                className={`absolute inset-0 w-full h-full object-cover ${slide.objectPositionClass} select-none transition-[opacity,transform] duration-1000 ease-out ${
                  isActive ? 'opacity-100 scale-100' : 'opacity-0 scale-[1.04]'
                }`}
              />
            </picture>
          );
        })}
      </div>

      <div aria-hidden="true" className="campaign-shade" />
      <div className="issue-edge" aria-hidden="true">
        <span key={activeSlide.id}>{String(safeIndex + 1).padStart(2, '0')}</span>
        <i /> VIDEYA · THE NEXT DIMENSION
      </div>

      {/* Foreground Campaign Content */}
      <div className="campaign-copy relative z-10 w-full">
        <div className="campaign-layout">
          <div className="campaign-story">
            <div className="campaign-kicker"><i /> THE NEXT DIMENSION <b>/</b> AW26</div>
            <h1 className="uppercase">
              <span><strong>The State of</strong></span>{' '}
              <span><strong>Being Ready.</strong></span>
              <svg viewBox="0 0 410 124" fill="none" aria-hidden="true">
                <path pathLength="1" d="M375 20C264 -11 9 32 9 85C9 141 391 100 400 46C407 1 262 6 143 29M28 112Q184 89 346 100" />
              </svg>
            </h1>
            <div className="campaign-actions">
              <Link to="/collections/all"><span>Explore Collection</span><ArrowRight size={18} /></Link>
              <Link to="/men-all-products"><span>Shop Men&apos;s Archive</span></Link>
            </div>
          </div>

          <div className="campaign-notes">
            <p>Streetwear in motion. Precision tailoring. <br/>Layers built for the city.</p>
            <Link
              to={winterSaleOffer.destination}
              data-testid="hero-winter-sale-banner"
              aria-label={`${winterSaleOffer.eyebrow}: ${winterSaleOffer.headline}. ${winterSaleOffer.supportingLine}. ${winterSaleOffer.ctaLabel}`}
              className="campaign-offer ice-pane group"
            >
              {/* Campaign Garment Visual Background */}
              <img
                src={winterSaleOffer.bannerImageSrc}
                alt=""
                aria-hidden="true"
                className="absolute inset-0 w-full h-full object-cover object-[76%_24%] transition-transform duration-700 group-hover:scale-105 select-none pointer-events-none"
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
        </div>

        {/* Campaign Meta & Tactile Slide Indicators */}
        <div className="campaign-nav">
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
            className="flex items-center gap-2.5 flex-wrap"
          >
            <span className="font-mono text-[10px] tracking-[0.18em] text-[var(--color-ice-blue)]/85">
              {String(safeIndex + 1).padStart(2, '0')} / {String(slides.length).padStart(2, '0')}
            </span>
            <span className="sr-only" aria-live="polite">
              {activeSlide.alt}
            </span>
            {!reducedMotion && slides.length > 1 && (
              <button type="button" className="rotation-switch grid place-items-center"
                aria-label={paused ? 'Resume campaign rotation' : 'Pause campaign rotation'}
                onClick={() => setPaused(value => !value)}>
                {paused ? <Play size={15} /> : <Pause size={15} />}
              </button>
            )}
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
                    className="campaign-tab min-w-[28px] min-h-[36px] flex items-center justify-center focus:outline-none focus-visible:ring-2 focus-visible:ring-white rounded-full cursor-pointer"
                  >
                  <span className="campaign-track" />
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
