import { Link } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';

const POLICY_SECTIONS = [
  {
    id: 'shipping',
    code: '01 // LOGISTICS',
    title: 'Shipping & 24H Express Dispatch',
    body: 'Orders placed before 14:00 IST are dispatched within 24 hours via Shiprocket insured priority courier. Complimentary express shipping applies automatically on orders above ₹9,999.',
  },
  {
    id: 'returns',
    code: '02 // EXCHANGES',
    title: '30-Day Tailored Exchange & Returns',
    body: 'Unworn garments with original atelier seals and tags may be exchanged for another size or returned within 30 days of delivery. Size swaps ship immediately upon pickup scan.',
  },
  {
    id: 'privacy',
    code: '03 // SECURITY',
    title: 'Privacy & Data Protection',
    body: 'VIDEYA enforces Supabase Row Level Security and encrypted Cashfree payment processing. Card and UPI credentials are never stored on client or storefront servers.',
  },
  {
    id: 'terms',
    code: '04 // TERMS',
    title: 'Terms of Service',
    body: 'All collection garments are produced in numbered atelier runs and priced in Indian Rupees (INR), inclusive of applicable GST.',
  },
];

export function PoliciesPage() {
  return (
    <main className="min-h-screen bg-[var(--color-ice-blue)] py-14 sm:py-20">
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-10 space-y-8">
        <div>
          <Link
            to="/"
            className="inline-flex items-center gap-2 font-mono text-xs font-semibold uppercase tracking-[0.14em] text-[var(--color-deep-blue)] hover:text-[var(--color-fuchsia)] transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Back to Storefront
          </Link>
          <h1 className="editorial-heading text-3xl sm:text-5xl font-bold text-[var(--color-deep-blue)] uppercase mt-4">
            VIDEYA Client Policies
          </h1>
        </div>

        <div className="space-y-4">
          {POLICY_SECTIONS.map((sec) => (
            <section
              key={sec.id}
              id={sec.id}
              className="p-6 sm:p-8 bg-white border border-[var(--border-subtle)] rounded-arch space-y-2"
            >
              <span className="eyebrow-label text-[var(--color-fuchsia)] font-semibold">{sec.code}</span>
              <h2 className="font-editorial text-xl font-bold text-[var(--color-deep-blue)]">
                {sec.title}
              </h2>
              <p className="text-sm text-[var(--ink-secondary)] leading-relaxed">
                {sec.body}
              </p>
            </section>
          ))}
        </div>
      </div>
    </main>
  );
}
