import { FormEvent, useEffect, useState } from 'react';
import { Loader2, Minus, Plus, X } from 'lucide-react';
import { StatusBadge } from '@/components/common/AdminPrimitives';
import { InlineFeedback, MediaThumb, ModalPortal } from '@/components/common/CommercePrimitives';
import type { InventorySkuRow } from './inventoryDisplayHelpers';
import { validateStockAdjustment } from './inventoryDisplayHelpers';

const QUICK_REASONS = [
  'Batch restock intake received',
  'Cycle count reconciliation',
  'Damaged units written off',
  'Order return inspection restock',
];

export function StockAdjustmentDrawer({
  row,
  onClose,
  onSubmit,
}: {
  row: InventorySkuRow | null;
  onClose: () => void;
  onSubmit: (
    productId: string,
    variantId: string,
    newQty: number,
    lowThreshold: number,
    reason: string
  ) => Promise<void>;
}) {
  const [newQty, setNewQty] = useState(0);
  const [threshold, setThreshold] = useState(5);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (row) {
      setNewQty(row.stockQty);
      setThreshold(row.lowStockThreshold);
      setReason('');
      setBusy(false);
      setError(null);
    }
  }, [row]);

  useEffect(() => {
    if (!row) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [row, busy, onClose]);

  if (!row) return null;

  const delta = newQty - row.stockQty;
  const resultingState =
    newQty <= 0 ? 'Out of Stock' : newQty <= threshold ? 'Low Stock' : 'Healthy Stock';

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const validationErr = validateStockAdjustment(newQty, threshold, reason);
    if (validationErr) {
      setError(validationErr);
      return;
    }

    setBusy(true);
    setError(null);
    try {
      await onSubmit(row.productId, row.variantId, newQty, threshold, reason.trim());
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Stock adjustment failed. Please retry.'
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <ModalPortal>
      <div
        className="fixed inset-0 z-50 bg-[#101820]/55 backdrop-blur-[2px] flex justify-end"
        onClick={(e) => {
          if (e.target === e.currentTarget && !busy) onClose();
        }}
      >
      <aside
        role="dialog"
        aria-modal="true"
        aria-label={`Adjust stock for ${row.sku}`}
        className="w-full max-w-md bg-[#F5F7FA] h-full overflow-y-auto shadow-2xl border-l border-[#E2E8F0] flex flex-col"
      >
        <div className="bg-white border-b border-[#E2E8F0] px-5 py-4 flex items-start justify-between gap-3">
          <div>
            <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-[#0A84FF]">
              ATTRIBUTABLE STOCK ADJUSTMENT
            </span>
            <h2 className="text-base font-bold text-[#111827] mt-0.5">{row.productName}</h2>
            <p className="font-mono text-[11px] text-[#64748B]">
              {row.sku} · Size {row.size} · {row.colorName}
            </p>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            aria-label="Close stock adjustment drawer"
            className="p-2 rounded-[8px] border border-[#E2E8F0] bg-white text-[#64748B] hover:text-[#111827] disabled:opacity-50 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4 flex-1">
          <div className="admin-card p-3.5 flex items-center gap-3">
            <MediaThumb
              src={row.productFrontImage}
              alt={row.productName}
              fallbackCode={row.size}
              sizeClass="w-12 h-12"
            />
            <div className="flex-1 min-w-0">
              <div className="text-xs font-semibold text-[#111827]">
                Previous Stock Level:{' '}
                <span className="font-mono font-bold tabular-nums">{row.stockQty} units</span>
              </div>
              <div className="text-[11px] text-[#64748B]">
                Current Alert Threshold:{' '}
                <span className="font-mono">{row.lowStockThreshold} units</span>
              </div>
            </div>
          </div>

          <div className="admin-card p-4 space-y-4">
            <div className="space-y-2 text-xs">
              <span className="text-[11px] font-semibold text-[#475569] block">
                New Stock Quantity
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={busy || newQty <= 0}
                  onClick={() => setNewQty((q) => Math.max(0, q - 1))}
                  aria-label="Decrease stock quantity by 1"
                  className="p-2 rounded-[8px] border border-[#E2E8F0] bg-white hover:bg-[#F8FAFC] disabled:opacity-40 cursor-pointer"
                >
                  <Minus className="w-4 h-4" />
                </button>
                <input
                  type="number"
                  min={0}
                  required
                  value={newQty}
                  disabled={busy}
                  onChange={(e) => setNewQty(Math.max(0, Math.floor(Number(e.target.value) || 0)))}
                  aria-label="New Stock Quantity"
                  className="flex-1 px-3 py-2 bg-white border border-[#E2E8F0] rounded-[8px] font-mono text-sm font-bold text-center text-[#111827] tabular-nums focus:outline-none focus:border-[#0A84FF]"
                />
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setNewQty((q) => q + 1)}
                  aria-label="Increase stock quantity by 1"
                  className="p-2 rounded-[8px] border border-[#E2E8F0] bg-white hover:bg-[#F8FAFC] disabled:opacity-40 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>
              <div className="flex items-center gap-1.5 pt-1">
                {[5, 10, 25].map((inc) => (
                  <button
                    key={inc}
                    type="button"
                    disabled={busy}
                    onClick={() => setNewQty((q) => q + inc)}
                    className="px-2.5 py-1 rounded-[6px] bg-[#F1F5F9] hover:bg-[#E2E8F0] font-mono text-[11px] font-semibold text-[#111827] cursor-pointer"
                  >
                    +{inc}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 p-3 rounded-[8px] bg-[#F8FAFC] border border-[#E2E8F0] text-xs">
              <div>
                <span className="text-[10px] uppercase text-[#64748B] block">Net Delta</span>
                <span
                  className={`font-mono font-bold tabular-nums ${
                    delta > 0 ? 'text-[#16A34A]' : delta < 0 ? 'text-[#DC2626]' : 'text-[#475569]'
                  }`}
                >
                  {delta >= 0 ? `+${delta}` : delta} units
                </span>
              </div>
              <div>
                <span className="text-[10px] uppercase text-[#64748B] block">Resulting Status</span>
                <StatusBadge
                  label={resultingState}
                  tone={newQty <= 0 ? 'error' : newQty <= threshold ? 'warning' : 'success'}
                />
              </div>
            </div>

            <label className="block space-y-1 text-xs">
              <span className="text-[11px] font-semibold text-[#475569]">Low-Stock Alert Threshold</span>
              <input
                type="number"
                min={0}
                value={threshold}
                disabled={busy}
                onChange={(e) => setThreshold(Math.max(0, Math.floor(Number(e.target.value) || 0)))}
                className="w-full px-3 py-2 bg-white border border-[#E2E8F0] rounded-[8px] font-mono text-xs focus:outline-none focus:border-[#0A84FF]"
              />
            </label>

            <div className="space-y-1.5 text-xs">
              <label className="block space-y-1">
                <span className="text-[11px] font-semibold text-[#475569]">
                  Mandatory Audit Reason <span className="text-[#DC2626]">*</span>
                </span>
                <textarea
                  rows={2}
                  required
                  value={reason}
                  disabled={busy}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="e.g. Batch intake #402 verified or damaged unit write-off"
                  className="w-full px-3 py-2 bg-white border border-[#E2E8F0] rounded-[8px] text-xs focus:outline-none focus:border-[#0A84FF]"
                />
              </label>
              <div className="flex flex-wrap gap-1.5">
                {QUICK_REASONS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    disabled={busy}
                    onClick={() => setReason(preset)}
                    className="px-2 py-1 rounded-[6px] border border-[#E2E8F0] bg-white hover:border-[#0A84FF] text-[10px] text-[#475569] hover:text-[#111827] cursor-pointer"
                  >
                    {preset}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {error && <InlineFeedback tone="error" message={error} />}

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              disabled={busy}
              onClick={onClose}
              className="px-4 py-2 rounded-[8px] border border-[#E2E8F0] bg-white text-xs font-medium text-[#111827] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="inline-flex items-center gap-1.5 px-5 py-2 rounded-[8px] bg-[#0A84FF] hover:bg-[#006FE0] text-white text-xs font-semibold disabled:opacity-60 cursor-pointer"
            >
              {busy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              Commit Stock Adjustment
            </button>
          </div>
        </form>
      </aside>
    </div>
    </ModalPortal>
  );
}
