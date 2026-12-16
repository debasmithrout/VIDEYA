import { SignatureStrip } from '@/components/home/RunwayPrelude';
import { Link } from 'react-router-dom';
import { VideyaLogo } from '@/components/common/VideyaLogo';

export function Footer() {
  return (
    <footer className="colophon bg-[var(--color-deep-blue)] text-white border-t border-white/15 pb-28 lg:pb-0">
      <SignatureStrip />
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 py-14 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-10">
        {/* Brand Column */}
        <div className="lg:col-span-4 space-y-4">
          <Link to="/" className="inline-block" aria-label="VIDEYA Home">
            <VideyaLogo variant="footer" surface="dark" />
          </Link>
          <div>
            <span className="inline-block px-2.5 py-1 bg-[var(--color-fuchsia)] text-white font-mono text-[10px] font-semibold tracking-[0.18em] uppercase rounded-sharp">
              THE STATE OF BEING READY
            </span>
          </div>
          <p className="text-xs text-[var(--color-ice-blue)] max-w-sm leading-relaxed">
            Minimalist luxury streetwear and contemporary tailoring engineered in numbered architectural editions.
          </p>
        </div>

        {/* Collections Column */}
        <div className="lg:col-span-3 space-y-3">
          <p className="eyebrow-label text-white font-semibold">COLLECTIONS</p>
          <ul className="space-y-2 text-xs text-[var(--color-ice-blue)]">
            <li>
              <Link to="/collections/all" className="hover:text-white transition-colors">
                All Products
              </Link>
            </li>
            <li>
              <Link to="/men-all-products" className="hover:text-white transition-colors">
                Men — All Products
              </Link>
            </li>
            <li>
              <Link to="/collections/new-drops" className="hover:text-white transition-colors">
                New Drops
              </Link>
            </li>
            <li>
              <Link to="/collections/tailoring" className="hover:text-white transition-colors">
                Contemporary Tailoring
              </Link>
            </li>
            <li>
              <Link to="/collections/streetwear" className="hover:text-white transition-colors">
                Minimalist Streetwear
              </Link>
            </li>
            <li>
              <Link to="/collections/deals" className="hover:text-white transition-colors">
                Archive Deals &amp; Offers
              </Link>
            </li>
          </ul>
        </div>

        {/* Policies Column */}
        <div className="lg:col-span-3 space-y-3">
          <p className="eyebrow-label text-white font-semibold">CLIENT POLICIES</p>
          <ul className="space-y-2 text-xs text-[var(--color-ice-blue)]">
            <li>
              <Link to="/policies#shipping" className="hover:text-white transition-colors">
                Shipping &amp; 24H Express Dispatch
              </Link>
            </li>
            <li>
              <Link to="/policies#returns" className="hover:text-white transition-colors">
                30-Day Tailored Exchange &amp; Returns
              </Link>
            </li>
            <li>
              <Link to="/policies#privacy" className="hover:text-white transition-colors">
                Privacy &amp; Data Protection
              </Link>
            </li>
            <li>
              <Link to="/policies#terms" className="hover:text-white transition-colors">
                Terms of Service
              </Link>
            </li>
          </ul>
        </div>

        {/* Atelier Dispatch Column */}
        <div className="lg:col-span-2 space-y-3">
          <p className="eyebrow-label text-white font-semibold">DISPATCH &amp; PAY</p>
          <p className="text-xs text-[var(--color-ice-blue)] leading-relaxed">
            Pan-India insured express courier via Shiprocket. Payments secured via Cashfree.
          </p>
          <div className="pt-2 flex flex-wrap gap-2">
            <span className="px-2.5 py-1 border border-[var(--color-ice-blue)]/40 text-[10px] font-mono uppercase tracking-[0.14em] text-[var(--color-ice-blue)]">
              INR PRICING
            </span>
            <span className="px-2.5 py-1 bg-[var(--color-fuchsia)] text-[10px] font-mono font-semibold uppercase tracking-[0.14em] text-white">
              READY 24H
            </span>
          </div>
        </div>
      </div>

      <div className="border-t border-white/15 bg-[var(--color-deep-blue)]">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 py-4 flex flex-col sm:flex-row items-center justify-between gap-2 text-[11px] font-mono text-[var(--color-ice-blue)]">
          <span>© 2026 VIDEYA ATELIER.</span>
          <span className="flex items-center gap-2">
            <span className="inline-block w-2 h-2 bg-[var(--color-ice-blue)]" />
            <span className="inline-block w-2 h-2 bg-white/40 border border-white/40" />
            <span className="inline-block w-2 h-2 bg-[var(--color-fuchsia)]" />
            <span>ICE BLUE // DEEP BLUE // FUCHSIA</span>
          </span>
        </div>
      </div>
    </footer>
  );
}
