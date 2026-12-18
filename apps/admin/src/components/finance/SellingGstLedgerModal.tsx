import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { ExternalLink, X } from 'lucide-react';
import { StatusBadge } from '@/components/common/AdminPrimitives';
import { ModalPortal } from '@/components/common/CommercePrimitives';
import type { OrderFinanceLedgerRow } from '@/types/sellingGst';
import { formatInr } from '@/utils/format';

export function SellingGstLedgerModal({
  order,
  canSeeFinancialDetails,
  onClose,
}: {
  order: OrderFinanceLedgerRow | null;
  canSeeFinancialDetails: boolean;
  onClose: () => void;
}) {
  useEffect(() => {
    if (!order) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [order, onClose]);

  if (!order) return null;

  const totalTax =
    order.taxableAmountInr !== null
      ? (order.cgstInr ?? 0) + (order.sgstInr ?? 0) + (order.igstInr ?? 0)
      : null;

  return (
    <ModalPortal>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Financial breakdown for #${order.orderNumber}`}
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
        className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#101820]/55 backdrop-blur-[2px]"
      >
        <div className="w-full max-w-lg bg-white border border-[#E2E8F0] rounded-[12px] overflow-hidden shadow-2xl">
          <div className="px-5 py-4 bg-[#101820] text-white flex items-center justify-between gap-3">
            <div>
              <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#0A84FF] block">
                ORDER TAX &amp; SETTLEMENT SNAPSHOT
              </span>
              <h3 className="text-lg font-bold flex items-center gap-2 mt-0.5">
                <span className="font-mono">#{order.orderNumber}</span>
                <StatusBadge
                  label={order.paymentStatus.toUpperCase()}
                  tone={
                    order.paymentStatus === 'paid'
                      ? 'success'
                      : order.paymentStatus === 'failed'
                        ? 'error'
                        : 'warning'
                  }
                />
              </h3>
              <p className="font-mono text-[10px] text-[#94A3B8] mt-0.5">{order.orderDateIst}</p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close order financial modal"
              className="p-1.5 rounded-[8px] text-[#94A3B8] hover:text-white hover:bg-white/10 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="p-5 space-y-2.5 text-xs">
            <div className="flex justify-between">
              <span className="text-[#475569]">Product Amount</span>
              <span className="font-mono font-semibold text-[#111827] tabular-nums">
                {formatInr(order.productAmountInr)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#475569]">Discounts</span>
              <span className="font-mono text-[#D97706] tabular-nums">
                -{formatInr(order.discountsInr)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#475569]">Customer Delivery &amp; Packaging Fees Collected</span>
              <span className="font-mono text-[#111827] tabular-nums">
                {formatInr(order.deliveryFeesInr + order.packagingFeesInr)}
              </span>
            </div>

            <div className="flex justify-between border-t border-[#E2E8F0] pt-2.5">
              <span className="text-[#475569]">Taxable Value</span>
              <span className="font-mono font-semibold text-[#111827] tabular-nums">
                {order.taxableAmountInr !== null
                  ? formatInr(order.taxableAmountInr)
                  : 'Pending Backend'}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#475569]">CGST / SGST / IGST</span>
              <span className="font-mono text-[#111827] tabular-nums">
                {order.taxableAmountInr !== null
                  ? `${formatInr(order.cgstInr ?? 0)} / ${formatInr(order.sgstInr ?? 0)} / ${formatInr(order.igstInr ?? 0)}`
                  : 'Pending'}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#475569]">Total GST Collected</span>
              <span className="font-mono font-semibold text-[#0A84FF] tabular-nums">
                {totalTax !== null ? formatInr(totalTax) : 'Pending'}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#475569]">Refunds Issued</span>
              <span className="font-mono text-[#DC2626] tabular-nums">
                {order.refundsInr > 0 ? `-${formatInr(order.refundsInr)}` : formatInr(0)}
              </span>
            </div>

            {canSeeFinancialDetails && (
              <div className="flex justify-between bg-[#F8FAFC] border border-[#E2E8F0] p-2.5 rounded-[8px]">
                <span className="text-[#475569]">Actual Shiprocket Freight Expense (OWNER)</span>
                <strong className="font-mono text-[#111827] tabular-nums">
                  {order.actualCourierExpenseInr !== null
                    ? formatInr(order.actualCourierExpenseInr)
                    : 'Insufficient Data'}
                </strong>
              </div>
            )}

            <div className="flex justify-between font-bold border-t border-[#E2E8F0] pt-3 text-sm text-[#111827]">
              <span>Final Order Value ({order.paymentMethod})</span>
              <span className="font-mono tabular-nums">{formatInr(order.finalOrderValueInr)}</span>
            </div>

            <div className="pt-3 flex items-center justify-between gap-2">
              <Link
                to={`/orders?q=${encodeURIComponent(order.orderNumber)}`}
                onClick={onClose}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#0A84FF] hover:bg-[#006FE0] text-white rounded-[8px] text-xs font-semibold"
              >
                Open in Orders Module
                <ExternalLink className="w-3.5 h-3.5" />
              </Link>
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 border border-[#E2E8F0] rounded-[8px] text-xs font-medium text-[#111827] hover:bg-[#F8FAFC] cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      </div>
    </ModalPortal>
  );
}
