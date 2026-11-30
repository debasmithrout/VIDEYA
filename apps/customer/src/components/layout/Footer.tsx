import { Link } from 'react-router-dom';
import { VideyaLogo } from '@/components/common/VideyaLogo';

export function Footer() {
  return (
    <footer className="bg-[var(--bg-navy)] text-[var(--ink-ivory)] border-t border-[var(--border-navy)]">
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 py-14 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-10">
        {/* Brand Column */}
        <div className="lg:col-span-4 space-y-4">
          <Link to="/" className="inline-block" aria-label="VIDEYA Home">
            <VideyaLogo variant="footer" surface="dark" />
          </Link>
          <p className="eyebrow-label text-[var(--accent-blue)]">THE STATE OF BEING READY</p>
          <p className="text-xs text-[var(--ink-on-navy-muted)] max-w-sm leading-relaxed">
            Minimalist luxury streetwear and contemporary tailoring engineered across London, Paris, and Mumbai in numbered architectural editions.
          </p>
        </div>

        {/* Collections Column */}
        <div className="lg:col-span-3 space-y-3">
          <p className="eyebrow-label text-white">COLLECTIONS</p>
          <ul className="space-y-2 text-xs text-[var(--ink-on-navy-muted)]">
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
                New Drops // 04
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
          <p className="eyebrow-label text-white">CLIENT POLICIES</p>
          <ul className="space-y-2 text-xs text-[var(--ink-on-navy-muted)]">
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
          <p className="eyebrow-label text-white">DISPATCH &amp; PAY</p>
          <p className="text-xs text-[var(--ink-on-navy-muted)] leading-relaxed">
            Pan-India insured express courier via Shiprocket. Payments secured via Cashfree.
          </p>
          <div className="pt-2 flex flex-wrap gap-2">
            <span className="px-2.5 py-1 border border-[var(--border-navy-strong)] text-[10px] font-mono uppercase tracking-[0.14em] text-[var(--ink-on-navy-muted)]">
              INR PRICING
            </span>
            <span className="px-2.5 py-1 border border-[var(--border-navy-strong)] text-[10px] font-mono uppercase tracking-[0.14em] text-[var(--ink-on-navy-muted)]">
              READY 24H
            </span>
          </div>
        </div>
      </div>

      <div className="bg-[var(--bg-black)] border-t border-[var(--border-navy)]">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 py-4 flex flex-col sm:flex-row items-center justify-between gap-2 text-[11px] font-mono text-[var(--ink-on-navy-muted)]">
          <span>© 2026 VIDEYA ATELIER. LONDON • PARIS • MUMBAI.</span>
          <span>MIDNIGHT NAVY // IVORY // ELECTRIC BLUE</span>
        </div>
      </div>
    </footer>
  );
}
