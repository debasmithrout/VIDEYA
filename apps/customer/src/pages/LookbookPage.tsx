import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { CloudinaryImage } from '@/components/common/CloudinaryImage';
import { DealsPedestalStrip } from '@/components/home/DealsPedestalStrip';
import { FlipWindowDeck } from '@/components/home/FlipWindowDeck';
import { PRODUCT_FIXTURES } from '@/data/catalogFixtures';
import {
  fetchDealsPedestal,
  fetchUpcomingDropWindows,
  formatInr,
} from '@/services/catalogService';
import type { DealOffer, DropWindowItem } from '@/types/catalog';

export function LookbookPage() {
  const editorialPieces = PRODUCT_FIXTURES.slice(0, 6);
  const [deals, setDeals] = useState<DealOffer[]>([]);
  const [windows, setWindows] = useState<DropWindowItem[]>([]);
  const [loadingDeals, setLoadingDeals] = useState(true);
  const [loadingWindows, setLoadingWindows] = useState(true);

  useEffect(() => {
    let active = true;
    fetchDealsPedestal().then((res) => {
      if (!active) return;
      setDeals(res.data);
      setLoadingDeals(false);
    });
    fetchUpcomingDropWindows().then((res) => {
      if (!active) return;
      setWindows(res.data);
      setLoadingWindows(false);
    });
    return () => {
      active = false;
    };
  }, []);

  return (
    <main className="bg-[var(--bg-navy)] text-[var(--ink-ivory)] min-h-screen">
      <section className="py-14 sm:py-20 bg-architectural-grid border-b border-[var(--border-navy)]">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10">
          <div className="max-w-2xl mb-12">
            <p className="eyebrow-label text-[var(--accent-blue)]">
              EDITORIAL ARCHIVE // AW26
            </p>
            <h1 className="editorial-heading text-4xl sm:text-5xl lg:text-6xl font-bold text-white uppercase mt-2">
              Drop 04 Lookbook
            </h1>
            <p className="text-sm text-[var(--ink-on-navy-muted)] mt-4 leading-relaxed">
              Architectural silhouettes photographed in Midnight Navy, Deep Black, and Crisp Ivory. Explore fabric weights, drape geometry, and modular layering across tailoring and streetwear.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {editorialPieces.map((item, idx) => {
              const primary = item.images.find((img) => img.is_primary) ?? item.images[0];
              return (
                <article
                  key={item.id}
                  className="bg-[var(--surface-navy)] border border-[var(--border-navy)] rounded-arch overflow-hidden flex flex-col"
                >
                  <div className="aspect-[4/5] bg-[var(--bg-black)] overflow-hidden">
                    <CloudinaryImage
                      publicId={primary?.public_id ?? ''}
                      alt={item.title}
                      transforms={{ width: 720, crop: 'fill', aspectRatio: '4:5' }}
                      className="w-full h-full object-cover"
                      fallbackSpec={{
                        title: item.title,
                        code: `LOOK 0${idx + 1} // ${item.sku_prefix}`,
                        tone: primary?.tone ?? 'navy',
                        silhouette: primary?.silhouette ?? 'blazer',
                      }}
                    />
                  </div>
                  <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                    <div>
                      <span className="eyebrow-label text-[var(--accent-blue)]">
                        LOOK 0{idx + 1} · {item.category}
                      </span>
                      <h2 className="font-editorial text-xl font-semibold text-white mt-1">
                        {item.title}
                      </h2>
                      <p className="text-xs text-[var(--ink-on-navy-muted)] mt-1.5 leading-relaxed">
                        {item.fabric_spec}
                      </p>
                    </div>
                    <div className="pt-3 border-t border-[var(--border-navy)] flex items-center justify-between">
                      <span className="font-mono text-sm font-semibold text-white">
                        {formatInr(item.price_inr)}
                      </span>
                      <Link
                        to={`/collections/all?category=${item.category}`}
                        className="inline-flex items-center gap-1.5 font-mono text-xs uppercase tracking-[0.14em] text-[var(--accent-blue)] hover:text-white transition-colors"
                      >
                        Inspect <ArrowRight className="w-3.5 h-3.5" />
                      </Link>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      </section>

      <DealsPedestalStrip deals={deals} loading={loadingDeals} />
      <FlipWindowDeck windows={windows} loading={loadingWindows} />
    </main>
  );
}
