import { CampaignFilm, type CampaignFilmSources } from './CampaignFilm';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Pause, Play } from 'lucide-react';
import { V1_CUSTOMER_SCOPE } from '@/config/v1Scope';
import { DEALS_PEDESTAL_FIXTURES } from '@/data/catalogFixtures';
import {
  fetchActiveHomepageCampaigns,
  type HomepageCampaignSlide,
} from '@/services/campaignService';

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
  film?: CampaignFilmSources;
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
    id: 'technical-streetwear',
    src: '/images/hero-campaign-streetwear.jpg',
    webpSrc: '/images/hero-campaign-streetwear.webp',
    alt: 'Model wearing a grey coat over a charcoal hoodie under a glass canopy',
    objectPositionClass: 'object-[76%_14%] sm:object-[76%_15%] lg:object-[78%_15%]',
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
    id: 'runway-cover',
    src: '/images/runway/look-05-cutout.png',
    webpSrc: '/images/runway/look-05-cutout-848.webp',
    alt: 'VIDEYA winter campaign, black puffer over a ribbed knit and tailored trousers',
    objectPositionClass: 'object-top',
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

export function pauseCampaign(paused: boolean, hovered: boolean, focused: boolean, reduced: boolean, visible: boolean, loaded: boolean) {
  return paused || hovered || focused || reduced || !visible || !loaded;
}

export function HeroBannerBand({ deals = DEALS_PEDESTAL_FIXTURES }: { deals?: DealOffer[] } = {}) {
  const [activeSlideIndex, setActiveSlideIndex] = useState(0);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [paused, setPaused] = useState(false);
  const [visible, setVisible] = useState(true);
  const campaign = useRef<HTMLElement>(null);
  const touchY = useRef(0);
  const [reducedMotion, setReducedMotion] = useState<boolean>(() => prefersReducedMotion());
  const [publishedCampaigns, setPublishedCampaigns] = useState<HomepageCampaignSlide[]>([]);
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
    const syncPreference = () => setReducedMotion(mediaQuery.matches || document.documentElement.hasAttribute('data-save-data'));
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

  const stopped = pauseCampaign(paused, hovered, focused, reducedMotion, visible, loaded.has(activeSlide.src));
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

  const winterSaleOffer = deriveVerifiedWinterSaleOffer(deals, publishedCampaigns);

  return (
    <section
      aria-label="VIDEYA Winter Campaign Hero"
      ref={campaign}
      data-cover={activeSlide.id === 'runway-cover'}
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
            <img src="/videya-mark-ivory.png" alt="" />

          </div>
        )}
        {slides.map((slide, index) => {
          const isActive = index === safeIndex;
          // Stacked slides share a viewport, so native lazy loading starts them all at once.
          const shouldLoad = isActive || loaded.has(slide.src) || (!stopped && loaded.has(activeSlide.src) && index === (safeIndex + 1) % slides.length);
          const settle = () => setLoaded(prev => prev.has(slide.src) ? prev : new Set(prev).add(slide.src));
          return (
            <picture key={slide.id}>
              {shouldLoad && slide.id === 'runway-cover' && (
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
                onError={event => {
                  const img = event.currentTarget;
                  const source = img.closest('picture')?.querySelectorAll('source');
                  if (source?.length && img.dataset.fallback !== 'true') {
                    img.dataset.fallback = 'true';
                    source.forEach(node => node.media = 'not all');
                    img.src = slide.src;
                  } else { img.hidden = true; settle(); }
                }}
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
        {activeSlide.film && !reducedMotion && (
          <CampaignFilm key={activeSlide.id} film={activeSlide.film} paused={stopped}
            poster={activeSlide.webpSrc ?? activeSlide.src} />
        )}
      </div>

      <div aria-hidden="true" className="campaign-shade" />

      <div className="campaign-copy relative z-10 w-full">
        <div className="campaign-kicker">After Dark <span /> <small>AW26 CAMPAIGN</small></div>
        <h1>
          <span><b>The State of </b></span>
          <span><b>Being Ready.</b></span>
        </h1>
        <p>{activeSlide.supportingText || 'Clothes that make you feel ready.'}</p>
        <div className="campaign-actions">
          <Link to={activeSlide.ctaDestination || '/collections/all'}><span>{activeSlide.ctaLabel || 'Explore Collection'}</span><ArrowRight size={18}/></Link>
          <Link to="/lookbook" aria-label="Discover the Lookbook">VIEW LOOKBOOK</Link>
        </div>
        <div className="campaign-nav">
          <Link className="vd-archive" to="/men-all-products">Shop Men&apos;s Archive ↗</Link>
          <Link data-testid="hero-winter-sale-banner" className="campaign-offer"
            hidden={activeSlide.id !== 'sale-campaign' || !deals.length || !winterSaleOffer.headline.includes('%')}
            to={winterSaleOffer.destination}>
            <img src={winterSaleOffer.bannerImageSrc} alt="" loading="lazy" />
            <span>{winterSaleOffer.eyebrow} · {winterSaleOffer.headline}</span>
            <strong>{winterSaleOffer.ctaLabel} ↗</strong>
          </Link>
          <div
            role="group" aria-label="Hero campaign slides"
            className="flex items-center gap-2.5 flex-wrap"
          >
            <span className="font-mono text-[10px] tracking-[0.18em] text-[var(--color-ice-blue)]/85">
              {String(safeIndex + 1).padStart(2, '0')} / {String(slides.length).padStart(2, '0')}
            </span>
            <span className="sr-only" aria-live={stopped ? "polite" : "off"}>
              {activeSlide.alt}
            </span>
            {!reducedMotion && slides.length > 1 && (
              <button type="button" className="rotation-switch grid place-items-center"
                aria-label={paused ? 'Resume campaign rotation' : 'Pause campaign rotation'}
                onClick={() => setPaused(value => !value)}>
                {paused ? <Play size={15} /> : <Pause size={15} />}
              </button>
            )}
            <button type="button" aria-label="Previous campaign" onClick={() => setActiveSlideIndex((safeIndex + slides.length - 1) % slides.length)}><ArrowLeft size={17}/></button>
            <button type="button" aria-label="Next campaign" onClick={() => setActiveSlideIndex((safeIndex + 1) % slides.length)}><ArrowRight size={17}/></button>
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
