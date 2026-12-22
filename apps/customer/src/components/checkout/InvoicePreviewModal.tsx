import { useEffect } from 'react';
import { FileText, ShieldAlert, X } from 'lucide-react';
import { VideyaLogo } from '@/components/common/VideyaLogo';
import { formatInr } from '@/services/catalogService';
import type { InvoicePreviewData } from '@/types/checkout';

interface InvoicePreviewModalProps {
  invoice: InvoicePreviewData;
  onClose: () => void;
}

export function InvoicePreviewModal({ invoice, onClose }: InvoicePreviewModalProps) {
  const isBackendIssued = invoice.invoiceMode === 'BACKEND_ISSUED';
  const { quote } = invoice;

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Invoice Preview"
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[var(--color-deep-blue)]/65 backdrop-blur-xs"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        data-invoice-paper="true"
        className="w-full max-w-3xl bg-white border border-[var(--border-strong)] rounded-arch overflow-hidden shadow-2xl max-h-[92vh] flex flex-col"
      >
        {/* Top Modal Bar */}
        <div className="px-5 py-4 bg-[var(--color-deep-blue)] text-white flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <FileText className="w-4 h-4 text-[var(--color-fuchsia)]" />
            <div>
              <p className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-[var(--color-ice-blue)]">
                {isBackendIssued ? 'ISSUED INVOICE VIEW' : 'PRE-ISSUANCE ESTIMATE PREVIEW'}
              </p>
              <h2 className="font-editorial text-lg font-bold uppercase">
                VIDEYA Invoice Preview
              </h2>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close invoice preview"
            className="p-1.5 text-[var(--color-ice-blue)] hover:text-white cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 sm:p-7 space-y-5 overflow-y-auto text-xs text-[var(--color-deep-blue)]">
          {/* Distinction Banner: Preview vs Final Issued Legal Invoice */}
          <div className="p-3.5 bg-[var(--color-ice-blue)]/45 border-l-4 border-[var(--color-fuchsia)] flex items-start gap-2.5">
            <ShieldAlert className="w-4 h-4 text-[var(--color-fuchsia)] shrink-0 mt-0.5" />
            <p className="leading-relaxed">
              <strong>
                {isBackendIssued ? 'Issued Record:' : 'Non-Final Preview Notice:'}
              </strong>{' '}
              {invoice.legalNote}
            </p>
          </div>

          {/* Seller Brand & Invoice Metadata */}
          <div className="flex flex-wrap justify-between items-start gap-4 border-b border-[var(--border-subtle)] pb-4">
            <div className="space-y-1.5">
              <VideyaLogo variant="header" surface="light" />
              <p className="text-[11px] text-[var(--ink-secondary)]">
                VIDEYA Atelier Commerce (Tax Registration &amp; GSTIN populated upon backend issuance)
              </p>
            </div>
            <div className="space-y-1 font-mono text-[11px] sm:text-right">
              <p>
                <span className="text-[var(--ink-muted)]">INVOICE NO:</span>{' '}
                <strong>{invoice.invoiceNumber ?? 'PENDING BACKEND ISSUANCE'}</strong>
              </p>
              <p>
                <span className="text-[var(--ink-muted)]">ORDER ID:</span>{' '}
                <strong>{invoice.orderNumber ?? invoice.orderId ?? 'PENDING SUBMISSION'}</strong>
              </p>
              <p>
                <span className="text-[var(--ink-muted)]">DATE:</span>{' '}
                <strong>{invoice.issuedAt ?? 'Pending Confirmation'}</strong>
              </p>
              <p>
                <span className="text-[var(--ink-muted)]">PAYMENT STATUS:</span>{' '}
                <strong className="uppercase">{invoice.paymentStatusLabel}</strong>
              </p>
            </div>
          </div>

          {/* Customer, Billing & Shipping Addresses */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 border-b border-[var(--border-subtle)] pb-4">
            <div className="p-3.5 bg-[var(--color-ice-blue)]/25 border border-[var(--border-subtle)] rounded-arch space-y-1">
              <p className="font-mono text-[10px] font-bold uppercase text-[var(--color-fuchsia)]">
                Customer &amp; Billing Address
              </p>
              <p className="font-semibold">{invoice.customerName}</p>
              <p className="text-[var(--ink-secondary)]">
                {invoice.customerEmail} · {invoice.customerMobile}
              </p>
              {invoice.billingAddress ? (
                <p className="text-[var(--ink-secondary)]">
                  {invoice.billingAddress.houseFlatNumber}, {invoice.billingAddress.streetArea},{' '}
                  {invoice.billingAddress.city}, {invoice.billingAddress.state} —{' '}
                  {invoice.billingAddress.pinCode}
                </p>
              ) : (
                <p className="text-[var(--ink-muted)]">Select an address in Checkout Step 2</p>
              )}
            </div>

            <div className="p-3.5 bg-[var(--color-ice-blue)]/25 border border-[var(--border-subtle)] rounded-arch space-y-1">
              <p className="font-mono text-[10px] font-bold uppercase text-[var(--color-fuchsia)]">
                Shipping Address
              </p>
              {invoice.shippingAddress ? (
                <>
                  <p className="font-semibold">{invoice.shippingAddress.fullName}</p>
                  <p className="text-[var(--ink-secondary)]">
                    {invoice.shippingAddress.houseFlatNumber}, {invoice.shippingAddress.streetArea}
                    {invoice.shippingAddress.landmark ? `, ${invoice.shippingAddress.landmark}` : ''}
                    <br />
                    {invoice.shippingAddress.city}, {invoice.shippingAddress.state} —{' '}
                    {invoice.shippingAddress.pinCode}
                    <br />
                    Mobile: {invoice.shippingAddress.mobileNumber}
                  </p>
                </>
              ) : (
                <p className="text-[var(--ink-muted)]">No delivery address selected</p>
              )}
            </div>
          </div>

          {/* Line Items Table */}
          <div className="overflow-x-auto border border-[var(--border-subtle)] rounded-arch">
            <table className="w-full text-left text-xs">
              <thead className="bg-[var(--color-deep-blue)] text-white font-mono text-[10px] uppercase">
                <tr>
                  <th className="py-2.5 px-3">Item Description</th>
                  <th className="py-2.5 px-3">HSN</th>
                  <th className="py-2.5 px-3">Size</th>
                  <th className="py-2.5 px-3 text-right">Qty</th>
                  <th className="py-2.5 px-3 text-right">Unit MRP</th>
                  <th className="py-2.5 px-3 text-right">Discount</th>
                  <th className="py-2.5 px-3 text-right">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {invoice.lines.map((line, i) => (
                  <tr key={`${line.skuHint}-${i}`}>
                    <td className="py-2.5 px-3 font-medium">{line.title}</td>
                    <td className="py-2.5 px-3 font-mono text-[var(--ink-muted)]">
                      {line.hsnCode ?? 'Server Assigned'}
                    </td>
                    <td className="py-2.5 px-3 font-mono">{line.size}</td>
                    <td className="py-2.5 px-3 text-right font-mono">{line.quantity}</td>
                    <td className="py-2.5 px-3 text-right font-mono">
                      {formatInr(line.unitPriceInr)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-[var(--color-fuchsia)]">
                      -{formatInr(line.discountInr)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono font-bold">
                      {formatInr(line.lineTotalInr)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Tax & Total Summary */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-end">
            <div className="space-y-1 text-[11px] text-[var(--ink-secondary)]">
              <p>
                <span className="font-mono uppercase text-[var(--ink-muted)]">Payment Method:</span>{' '}
                <strong>{invoice.paymentMethodLabel}</strong>
              </p>
              <p>
                <span className="font-mono uppercase text-[var(--ink-muted)]">Delivery SLA:</span>{' '}
                {quote.deliveryMethodLabel}
              </p>
            </div>

            <div className="p-4 bg-[var(--color-ice-blue)]/30 border border-[var(--border-subtle)] rounded-arch space-y-1.5">
              <div className="flex justify-between">
                <span>Taxable Value</span>
                <span className="font-mono">
                  {quote.taxConfigurationAvailable && quote.taxableAmountInr !== null
                    ? formatInr(quote.taxableAmountInr)
                    : 'Pending Server Calculation'}
                </span>
              </div>
              {quote.taxConfigurationAvailable && quote.taxMode === 'intra_state_cgst_sgst' && (
                <>
                  <div className="flex justify-between">
                    <span>CGST</span>
                    <span className="font-mono">{formatInr(quote.cgstInr ?? 0)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>SGST</span>
                    <span className="font-mono">{formatInr(quote.sgstInr ?? 0)}</span>
                  </div>
                </>
              )}
              {quote.taxConfigurationAvailable && quote.taxMode === 'inter_state_igst' && (
                <div className="flex justify-between">
                  <span>IGST</span>
                  <span className="font-mono">{formatInr(quote.igstInr ?? 0)}</span>
                </div>
              )}
              <div className="flex justify-between">
                <span>Delivery + Packaging Charges</span>
                <span className="font-mono">
                  {quote.shippingConfigurationAvailable &&
                  quote.deliveryFeeInr !== null &&
                  quote.packagingFeeInr !== null
                    ? formatInr(quote.deliveryFeeInr + quote.packagingFeeInr + (quote.otherChargesInr ?? 0))
                    : 'Pending'}
                </span>
              </div>
              <div className="flex justify-between pt-2 border-t border-[var(--border-strong)] font-bold text-sm">
                <span>Final Payable Total</span>
                <span className="font-mono">
                  {quote.taxConfigurationAvailable && quote.finalPayableInr !== null
                    ? formatInr(quote.finalPayableInr)
                    : 'Pending Quote'}
                </span>
              </div>
            </div>
          </div>
        </div>

        <div className="px-5 py-3.5 bg-[var(--color-ice-blue)]/40 border-t border-[var(--border-subtle)] flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 bg-[var(--color-deep-blue)] hover:bg-[var(--color-fuchsia)] text-white font-mono text-xs font-semibold uppercase tracking-[0.14em] rounded-arch cursor-pointer transition-colors"
          >
            Close Preview
          </button>
        </div>
      </div>
    </div>
  );
}
