import { Layers, ShieldCheck, Sparkles, Truck } from 'lucide-react';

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
  return (
    <section
      aria-label="VIDEYA Craftsmanship and Service Guarantees"
      className="bg-white text-[var(--color-deep-blue)] border-b border-[var(--border-subtle)]"
    >
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-[var(--border-subtle)]">
          {VALUE_PILLARS.map((pillar) => {
            const Icon = pillar.icon;
            return (
              <div
                key={pillar.code}
                className="py-5 sm:py-6 px-2 sm:px-6 first:sm:pl-0 last:sm:pr-0 flex items-start gap-3.5"
              >
                <div className="p-2 bg-[var(--color-ice-blue)]/55 border border-[var(--border-subtle)] rounded-sharp shrink-0">
                  <Icon className="w-4 h-4 text-[var(--color-fuchsia)]" />
                </div>
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-[10px] text-[var(--color-fuchsia)] font-bold">
                      {pillar.code}
                    </span>
                    <h2 className="font-mono text-xs font-semibold tracking-[0.14em] uppercase text-[var(--color-deep-blue)]">
                      {pillar.title}
                    </h2>
                  </div>
                  <p className="text-xs text-[var(--ink-muted)] leading-relaxed">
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
