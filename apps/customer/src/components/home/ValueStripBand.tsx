import { Layers, ShieldCheck, Sparkles, Truck } from 'lucide-react';
import { useRevealOnScroll } from '@/lib/useRevealOnScroll';

const VALUE_PILLARS = [
  {
    code: '01',
    icon: Layers,
    title: '340–560 GSM TEXTILES',
    detail: 'Japanese virgin wool, 3-layer storm gabardine & 520GSM organic Supima.',
  },
  {
    code: '02',
    icon: Sparkles,
    title: 'ARCHITECTURAL CUT',
    detail: 'Full-canvas shoulders & articulated seams built for zero-crease drape.',
  },
  {
    code: '03',
    icon: Truck,
    title: '24H READY DISPATCH',
    detail: 'Complimentary insured Shiprocket express delivery on orders above ₹9,999.',
  },
  {
    code: '04',
    icon: ShieldCheck,
    title: '30-DAY TAILORED EXCHANGE',
    detail: 'Precision size swaps and Cashfree encrypted INR checkout protection.',
  },
];

export function ValueStripBand() {
  const { ref, isVisible } = useRevealOnScroll<HTMLElement>();

  return (
    <section
      ref={ref}
      aria-label="VIDEYA Craftsmanship and Service Guarantees"
      className={`bg-white text-[var(--color-deep-blue)] border-t border-[var(--border-subtle)] reveal-band ${
        isVisible ? 'reveal-band-visible' : 'reveal-band-hidden'
      }`}
    >
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 py-10 sm:py-14">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-5">
          {VALUE_PILLARS.map((pillar) => {
            const Icon = pillar.icon;
            return (
              <div
                key={pillar.code}
                className="p-4 sm:p-5 bg-[var(--color-ice-blue)]/35 border border-[var(--border-subtle)] rounded-2xl flex items-start gap-3.5"
              >
                <div className="p-2.5 bg-white border border-[var(--border-subtle)] rounded-full shrink-0 shadow-2xs">
                  <Icon className="w-4 h-4 text-[var(--color-fuchsia)]" />
                </div>
                <div className="space-y-1 min-w-0">
                  <h2 className="font-mono text-xs font-semibold tracking-[0.12em] uppercase text-[var(--color-deep-blue)]">
                    <span className="text-[var(--color-fuchsia)] font-bold">{pillar.code}</span>
                    {' — '}
                    {pillar.title}
                  </h2>
                  <p className="text-xs text-[var(--ink-secondary)] leading-relaxed">
                    {pillar.detail}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
