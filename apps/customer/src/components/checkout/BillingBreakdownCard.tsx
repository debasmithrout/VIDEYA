import { useState } from 'react';
import { AlertCircle, ChevronDown, ChevronUp, Info, RefreshCcw } from 'lucide-react';
import { formatInr } from '@/services/catalogService';
import { hasValidMutuallyExclusiveTaxSplit } from '@/services/checkoutService';
import type { CheckoutBillingQuote } from '@/types/checkout';

interface BillingBreakdownCardProps {
  quote: CheckoutBillingQuote;
  quoteSource: 'api' | 'dev_fixture' | 'unavailable';
  onRetryQuote?: () => void;
  title?: string;
}

export function BillingBreakdownCard({
  quote,
  quoteSource,
  onRetryQuote,
  title = 'Price & GST Billing Breakdown',
}: BillingBreakdownCardProps) {
  const [expanded, setExpanded] = useState(true);

  const taxValid = hasValidMutuallyExclusiveTaxSplit(quote);
  const hasAuthoritativePayable =
    quote.taxConfigurationAvailable &&
    quote.shippingConfigurationAvailable &&
    taxValid &&
    quote.finalPayableInr !== null;

  return (
    <section
      aria-label="Detailed GST Billing Breakdown"
      data-testid="billing-breakdown-card"
      className="bg-white border border-[var(--border-subtle)] rounded-arch overflow-hidden"
    >
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        className="w-full px-5 py-4 bg-[var(--color-ice-blue)]/35 border-b border-[var(--border-subtle)] flex items-center justify-between gap-3 text-left cursor-pointer"
      >
        <div>
          <span className="eyebrow-label text-[var(--color-fuchsia)] font-semibold">
            ITEMIZED TAX &amp; CHARGE SUMMARY
          </span>
          <h2 className="font-editorial text-lg font-bold text-[var(--color-deep-blue)] uppercase mt-0.5">
            {title}
          </h2>
        </div>
        {expanded ? (
          <ChevronUp className="w-4 h-4 text-[var(--color-deep-blue)] shrink-0" />
        ) : (
          <ChevronDown className="w-4 h-4 text-[var(--color-deep-blue)] shrink-0" />
        )}
      </button>

      {expanded && (
        <div className="p-5 space-y-3 text-xs">
          {quoteSource === 'dev_fixture' && (
            <div className="p-2.5 bg-[var(--color-deep-blue)] text-white font-mono text-[10px] uppercase tracking-[0.1em] rounded-sharp">
              DEV PREVIEW QUOTE SAMPLE · SERVER TAX DETERMINATION SIMULATION
            </div>
          )}

          {(!quote.taxConfigurationAvailable || !quote.shippingConfigurationAvailable || !taxValid) && (
            <div
              role="status"
              data-testid="billing-unavailable-banner"
              className="p-3.5 bg-[var(--color-fuchsia)]/10 border-l-4 border-[var(--color-fuchsia)] space-y-2 text-[var(--color-deep-blue)]"
            >
              <div className="flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-[var(--color-fuchsia)] shrink-0 mt-0.5" />
                <p className="leading-relaxed">
                  {quote.statusMessage ||
                    'Authoritative shipping charges and GST classification are pending backend calculation. Client never estimates tax rates or final payable totals.'}
                </p>
              </div>
              {onRetryQuote && (
                <button
                  type="button"
                  onClick={onRetryQuote}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[var(--color-deep-blue)] hover:bg-[var(--color-fuchsia)] text-white font-mono text-[10px] uppercase tracking-[0.12em] rounded-sharp cursor-pointer transition-colors"
                >
                  <RefreshCcw className="w-3 h-3" /> Retry Quote
                </button>
              )}
            </div>
          )}

          {/* Product Pricing & Discounts */}
          <div className="space-y-2 pb-3 border-b border-[var(--border-subtle)]">
            <div className="flex justify-between">
              <span className="text-[var(--ink-secondary)]">Total Product MRP</span>
              <span className="font-mono font-medium text-[var(--color-deep-blue)]">
                {formatInr(quote.productMrpTotalInr)}
              </span>
            </div>

            <div className="flex justify-between text-[var(--color-fuchsia)]">
              <span>Product Discount</span>
              <span className="font-mono">-{formatInr(quote.productDiscountInr)}</span>
            </div>

            {quote.couponDiscountInr > 0 && (
              <div className="flex justify-between text-[var(--color-fuchsia)]">
                <span>Coupon Discount ({quote.couponCode})</span>
                <span className="font-mono">-{formatInr(quote.couponDiscountInr)}</span>
              </div>
            )}

            <div className="flex justify-between font-semibold text-[var(--color-deep-blue)] pt-1">
              <span>Subtotal after Discounts</span>
              <span className="font-mono">{formatInr(quote.subtotalAfterDiscountsInr)}</span>
            </div>
          </div>

          {/* Fulfillment & Packaging Charges */}
          <div className="space-y-2 pb-3 border-b border-[var(--border-subtle)]">
            <div className="flex justify-between">
              <span className="text-[var(--ink-secondary)]">Customer Delivery Fee</span>
              <span className="font-mono text-[var(--color-deep-blue)]">
                {!quote.shippingConfigurationAvailable || quote.deliveryFeeInr === null
                  ? 'Pending Server Quote'
                  : quote.deliveryFeeInr === 0
                  ? 'COMPLIMENTARY'
                  : formatInr(quote.deliveryFeeInr)}
              </span>
            </div>

            <div className="flex justify-between">
              <span className="text-[var(--ink-secondary)]">Protective Packaging Fee</span>
              <span className="font-mono text-[var(--color-deep-blue)]">
                {quote.packagingFeeInr === null
                  ? 'Pending Server Quote'
                  : formatInr(quote.packagingFeeInr)}
              </span>
            </div>

            <div className="flex justify-between">
              <span className="text-[var(--ink-secondary)]">Other Applicable Charges</span>
              <span className="font-mono text-[var(--color-deep-blue)]">
                {quote.otherChargesInr === null
                  ? 'Pending Server Quote'
                  : formatInr(quote.otherChargesInr)}
              </span>
            </div>

            <p className="text-[11px] text-[var(--ink-muted)] flex items-start gap-1.5 pt-1">
              <Info className="w-3.5 h-3.5 text-[var(--color-deep-blue)] shrink-0 mt-0.5" />
              <span>
                Customer delivery fee reflects storefront shipping policy and is tracked separately from actual Shiprocket courier settlement cost inside VIDEYA operations.
              </span>
            </p>
          </div>

          {/* Server-Authoritative GST Breakdown */}
          <div className="space-y-2 pb-3 border-b border-[var(--border-strong)]">
            <div className="flex justify-between">
              <span className="text-[var(--ink-secondary)]">Taxable Amount</span>
              <span className="font-mono text-[var(--color-deep-blue)]">
                {hasAuthoritativePayable && quote.taxableAmountInr !== null
                  ? formatInr(quote.taxableAmountInr)
                  : 'Pending GST Engine'}
              </span>
            </div>

            {hasAuthoritativePayable && quote.taxMode === 'intra_state_cgst_sgst' && (
              <>
                <div className="flex justify-between" data-testid="gst-cgst-row">
                  <span className="text-[var(--ink-muted)]">CGST (Server Calculated)</span>
                  <span className="font-mono">{formatInr(quote.cgstInr ?? 0)}</span>
                </div>
                <div className="flex justify-between" data-testid="gst-sgst-row">
                  <span className="text-[var(--ink-muted)]">SGST (Server Calculated)</span>
                  <span className="font-mono">{formatInr(quote.sgstInr ?? 0)}</span>
                </div>
              </>
            )}

            {hasAuthoritativePayable && quote.taxMode === 'inter_state_igst' && (
              <div className="flex justify-between" data-testid="gst-igst-row">
                <span className="text-[var(--ink-muted)]">IGST (Inter-State Server Calculated)</span>
                <span className="font-mono">{formatInr(quote.igstInr ?? 0)}</span>
              </div>
            )}

            {!hasAuthoritativePayable && (
              <div className="flex justify-between text-[var(--color-fuchsia)]">
                <span>CGST / SGST / IGST</span>
                <span className="font-mono">Awaiting Backend Classification</span>
              </div>
            )}
          </div>

          {/* Final Payable Amount */}
          <div className="flex justify-between items-baseline pt-1">
            <div>
              <span className="font-mono text-xs font-bold uppercase text-[var(--color-deep-blue)]">
                Final Payable Amount
              </span>
              {hasAuthoritativePayable && quote.taxInclusive && (
                <span className="block text-[10px] text-[var(--ink-muted)]">
                  Inclusive of server-verified GST
                </span>
              )}
            </div>
            <span
              data-testid="final-payable-amount"
              className="font-editorial text-xl font-bold text-[var(--color-deep-blue)]"
            >
              {hasAuthoritativePayable && quote.finalPayableInr !== null
                ? formatInr(quote.finalPayableInr)
                : 'Quote Pending'}
            </span>
          </div>
        </div>
      )}
    </section>
  );
}
