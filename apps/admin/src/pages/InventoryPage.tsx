import { FormEvent, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Bell, Boxes, Search, X } from 'lucide-react';
import {
  EmptyState,
  PageHeader,
  PermissionRequired,
  StatCard,
  StatusBadge,
} from '@/components/common/AdminPrimitives';
import { V1_ADMIN_SCOPE } from '@/config/v1Scope';
import { useAdminAuth } from '@/context/AdminAuthContext';
import { useAdminStore } from '@/context/AdminStoreContext';
import {
  fetchAdminRestockDemand,
  type RestockDemandResult,
} from '@/services/inventoryRestockService';
import type { AdminProduct, AdminProductVariant, GarmentSize } from '@/types/admin';

const SIZE_SALES_METRICS: Array<{ size: GarmentSize; unitsSold: number; sharePct: number }> = [
  { size: 'XS', unitsSold: 14, sharePct: 9 },
  { size: 'S', unitsSold: 31, sharePct: 19 },
  { size: 'M', unitsSold: 54, sharePct: 33 },
  { size: 'L', unitsSold: 42, sharePct: 26 },
  { size: 'XL', unitsSold: 15, sharePct: 9 },
  { size: 'XXL', unitsSold: 6, sharePct: 4 },
];

export function InventoryPage() {
  return (
    <PermissionRequired permission="inventory:read">
      <InventoryContent />
    </PermissionRequired>
  );
}

export function InventoryContent() {
  const { session, hasPermission } = useAdminAuth();
  const { usingDevFixtures, products, stockMovements, globalSearch, adjustVariantStock } = useAdminStore();
  const canAdjust = hasPermission('inventory:write');

  const [query, setQuery] = useState('');
  const [stockFilter, setStockFilter] = useState<'all' | 'low' | 'oos'>('all');
  const [sizeFilter, setSizeFilter] = useState<'all' | GarmentSize>('all');
  const [selected, setSelected] = useState<{
    product: AdminProduct;
    variant: AdminProductVariant;
  } | null>(null);

  const [newQty, setNewQty] = useState<number>(0);
  const [lowThreshold, setLowThreshold] = useState<number>(5);
  const [reason, setReason] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [restockDemand, setRestockDemand] = useState<RestockDemandResult | null>(null);

  useEffect(() => {
    if (!V1_ADMIN_SCOPE.enableRestockDemand) return;
    let active = true;
    void fetchAdminRestockDemand().then((res) => {
      if (active) setRestockDemand(res);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!selected) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSelected(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selected]);

  const stats = useMemo(() => {
    const allVariants = products.flatMap((p) => p.variants);
    const totalUnits = allVariants.reduce((sum, v) => sum + v.stockQty, 0);
    const lowCount = allVariants.filter(
      (v) => v.stockQty > 0 && v.stockQty <= v.lowStockThreshold
    ).length;
    const oosCount = allVariants.filter((v) => v.stockQty === 0).length;
    return { totalUnits, lowCount, oosCount, skuCount: allVariants.length };
  }, [products]);

  const filteredProducts = useMemo(() => {
    const q = (query || globalSearch).trim().toLowerCase();
    return products.filter((p) => {
      const matchQuery =
        !q ||
        p.name.toLowerCase().includes(q) ||
        p.skuPrefix.toLowerCase().includes(q) ||
        p.variants.some((v) => v.sku.toLowerCase().includes(q));
      if (!matchQuery) return false;

      const scopedVariants =
        sizeFilter === 'all' ? p.variants : p.variants.filter((v) => v.size === sizeFilter);
      if (scopedVariants.length === 0) return false;

      if (stockFilter === 'low') {
        return scopedVariants.some((v) => v.stockQty > 0 && v.stockQty <= v.lowStockThreshold);
      }
      if (stockFilter === 'oos') {
        return scopedVariants.some((v) => v.stockQty === 0);
      }
      return true;
    });
  }, [globalSearch, products, query, sizeFilter, stockFilter]);

  const openAdjustModal = (product: AdminProduct, variant: AdminProductVariant) => {
    if (!canAdjust) return;
    setSelected({ product, variant });
    setNewQty(variant.stockQty);
    setLowThreshold(variant.lowStockThreshold);
    setReason('');
    setErrorMsg(null);
  };

  const handleConfirmAdjustment = (e: FormEvent) => {
    e.preventDefault();
    if (!selected) return;
    if (!reason.trim()) {
      setErrorMsg('Please enter an attributable adjustment reason before saving.');
      return;
    }

    try {
      adjustVariantStock(
        selected.product.id,
        selected.variant.id,
        newQty,
        lowThreshold,
        reason
      );
      setFeedback(
        `Updated ${selected.variant.sku} (${selected.product.name}) → ${newQty} units · Logged under ${session.name}.`
      );
      setSelected(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Stock adjustment failed');
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="SIZE-WISE INVENTORY LEDGER"
        title="Size-Wise Stock & Movements"
        description="Manage ready warehouse inventory strictly per variant size (`XXS–XXXL`). Every adjustment requires a documented reason attributed to the signed-in admin."
      />

      {feedback && (
        <div className="bg-white border-l-4 border-[#DB0D75] px-4 py-3 text-xs font-medium flex items-center justify-between">
          <span>{feedback}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="font-mono text-[10px] uppercase text-[#DB0D75]"
          >
            DISMISS
          </button>
        </div>
      )}

      {/* Inventory Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          label="Total Ready Units"
          value={stats.totalUnits}
          subtext={`Across ${stats.skuCount} variant SKUs`}
          icon={<Boxes className="w-4 h-4" />}
        />
        <StatCard
          label="Low-Stock Variants"
          value={stats.lowCount}
          subtext="Qty > 0 and ≤ threshold"
          accent={stats.lowCount > 0}
          icon={<AlertTriangle className="w-4 h-4" />}
        />
        <StatCard
          label="Out-of-Stock Variants"
          value={stats.oosCount}
          subtext="Zero warehouse quantity"
          accent={stats.oosCount > 0}
        />
        <StatCard
          label="Best-Selling Size"
          value={usingDevFixtures ? 'M (33%)' : 'AWAITING API'}
          subtext={
            usingDevFixtures
              ? '54 units sold · Followed by L (26%)'
              : 'Size sales telemetry requires /api/v1/admin/finance/products'
          }
          accent
        />
      </div>

      {/* Filters */}
      <div className="bg-white border border-[var(--border-subtle)] rounded-arch p-4 flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-2 flex-1 min-w-[220px] border border-[var(--border-subtle)] px-3 py-2 rounded-sharp">
          <Search className="w-3.5 h-3.5 text-[#134371]" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter by product name or variant SKU..."
            className="w-full text-xs bg-transparent focus:outline-none"
          />
        </div>
        <select
          aria-label="Filter inventory state"
          value={stockFilter}
          onChange={(e) => setStockFilter(e.target.value as 'all' | 'low' | 'oos')}
          className="px-3 py-2 border border-[var(--border-subtle)] bg-white text-xs font-mono uppercase rounded-sharp"
        >
          <option value="all">All Stock States</option>
          <option value="low">Low Stock Only</option>
          <option value="oos">Out of Stock Only</option>
        </select>
        <select
          aria-label="Filter by size"
          value={sizeFilter}
          onChange={(e) => setSizeFilter(e.target.value as 'all' | GarmentSize)}
          className="px-3 py-2 border border-[var(--border-subtle)] bg-white text-xs font-mono uppercase rounded-sharp"
        >
          <option value="all">All Sizes</option>
          {(
            (V1_ADMIN_SCOPE.enableNumericSizes
              ? ['XXS', 'XS', 'S', 'M', 'L', 'XL', 'XXL', 'XXXL', '28', '30', '32', '34', '36', '38', '40', '42', '6', '7', '8', '9', '10', '11', '12']
              : ['XXS', 'XS', 'S', 'M', 'L', 'XL', 'XXL', 'XXXL']) as GarmentSize[]
          ).map((sz) => (
            <option key={sz} value={sz}>
              Size {sz}
            </option>
          ))}
        </select>
      </div>

      {/* Size Matrix per Product */}
      <div className="space-y-4">
        {filteredProducts.length === 0 ? (
          <EmptyState
            title="No Matching Inventory SKUs"
            message="Adjust your size/stock filters or connect /api/v1/admin/inventory."
          />
        ) : (
          filteredProducts.map((product) => (
          <div
            key={product.id}
            className="bg-white border border-[var(--border-subtle)] rounded-arch p-5 space-y-3 card-elevation"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-3">
              <div>
                <h2 className="text-base font-bold text-[#134371] uppercase">{product.name}</h2>
                <p className="font-mono text-[10px] text-[var(--ink-muted)]">
                  {product.skuPrefix} · {product.category.toUpperCase()}
                </p>
              </div>
              <span className="font-mono text-[11px] font-semibold">
                Total Ready: {product.variants.reduce((sum, v) => sum + v.stockQty, 0)} units
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-2.5">
              {product.variants
                .filter((v) => sizeFilter === 'all' || v.size === sizeFilter)
                .map((variant) => {
                  const isOos = variant.stockQty === 0;
                  const isLow = variant.stockQty > 0 && variant.stockQty <= variant.lowStockThreshold;
                  return (
                    <div
                      key={variant.id}
                      className={`p-3 border rounded-sharp flex flex-col justify-between gap-2 ${
                        isOos
                          ? 'border-[#DB0D75] bg-[#DB0D75]/5'
                          : isLow
                            ? 'border-[#134371] bg-[#D8E2EB]/45'
                            : 'border-[var(--border-subtle)] bg-white'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-mono text-xs font-bold text-[#134371]">
                          {variant.size}
                        </span>
                        <StatusBadge
                          label={isOos ? 'OOS' : isLow ? 'LOW' : 'OK'}
                          tone={isOos ? 'fuchsia' : isLow ? 'navy' : 'ice'}
                        />
                      </div>
                      <div>
                        <span className="font-editorial text-xl font-bold block">
                          {variant.stockQty}
                        </span>
                        <span className="font-mono text-[9px] text-[var(--ink-muted)]">
                          Min alert: {variant.lowStockThreshold}
                        </span>
                      </div>
                      {canAdjust && (
                        <button
                          type="button"
                          onClick={() => openAdjustModal(product, variant)}
                          className="w-full py-1.5 bg-[#134371] hover:bg-[#DB0D75] text-white font-mono text-[10px] uppercase tracking-[0.1em] rounded-sharp transition-colors cursor-pointer"
                        >
                          Adjust Stock
                        </button>
                      )}
                    </div>
                  );
                })}
            </div>
          </div>
          ))
        )}
      </div>

      {/* Size-Wise Sales Analysis & Movement History */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {usingDevFixtures ? (
          <div className="bg-white border border-[var(--border-subtle)] rounded-arch p-5 space-y-4 card-elevation">
            <div>
              <span className="eyebrow-label text-[#DB0D75] font-semibold">SIZE DEMAND TELEMETRY</span>
              <h2 className="text-base font-bold text-[#134371] uppercase mt-0.5">
                Sales By Garment Size (Last 30 Days — Dev Preview)
              </h2>
            </div>
            <div className="space-y-2.5 text-xs">
              {SIZE_SALES_METRICS.map((row) => (
                <div key={row.size} className="space-y-1">
                  <div className="flex justify-between font-mono">
                    <span className="font-bold">
                      Size {row.size} {row.size === 'M' && '(BEST SELLER)'}
                    </span>
                    <span>
                      {row.unitsSold} units ({row.sharePct}%)
                    </span>
                  </div>
                  <div className="h-2 bg-[#D8E2EB] rounded-sharp overflow-hidden">
                    <div
                      className={`h-full ${row.size === 'M' ? 'bg-[#DB0D75]' : 'bg-[#134371]'}`}
                      style={{ width: `${Math.min(100, row.sharePct * 2.5)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <div className="bg-white border border-[var(--border-subtle)] rounded-arch p-5 card-elevation">
            <EmptyState
              title="Size Demand Telemetry Awaiting Backend API"
              message="Static size sales breakdown fixtures are disabled in production."
            />
          </div>
        )}

        <div className="bg-white border border-[var(--border-subtle)] rounded-arch p-5 card-elevation">
          <h2 className="text-base font-bold text-[#134371] uppercase mb-3">
            Stock Movement Audit Log
          </h2>
          <div className="space-y-2.5 max-h-80 overflow-y-auto">
            {stockMovements.map((m) => (
              <div
                key={m.id}
                className="p-3 bg-[#D8E2EB]/25 border border-[var(--border-subtle)] rounded-sharp text-xs space-y-1"
              >
                <div className="flex items-center justify-between font-mono">
                  <strong>
                    {m.variantSku} (Size {m.size})
                  </strong>
                  <StatusBadge
                    label={`${m.deltaQty >= 0 ? '+' : ''}${m.deltaQty} (${m.beforeQty} → ${m.afterQty})`}
                    tone={m.deltaQty < 0 ? 'fuchsia' : 'navy'}
                  />
                </div>
                <p className="text-[#134371] font-medium">{m.reason}</p>
                <p className="font-mono text-[10px] text-[var(--ink-muted)]">
                  By {m.adminName} [{m.adminRole}] · {m.timestamp}
                </p>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Size-Wise Back-in-Stock Restock Demand (Deferred to v1.1 behind feature flag) */}
      {V1_ADMIN_SCOPE.enableRestockDemand && (
        <section
          aria-label="Restock Demand Waitlist"
          className="bg-white border border-[var(--border-subtle)] rounded-arch p-5 space-y-4 card-elevation"
        >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-subtle)] pb-3">
          <div>
            <span className="eyebrow-label text-[#DB0D75] font-semibold inline-flex items-center gap-1.5">
              <Bell className="w-3.5 h-3.5" /> BACK-IN-STOCK DEMAND QUEUE
            </span>
            <h2 className="text-base font-bold text-[#134371] uppercase mt-0.5">
              Restock Waitlist by Size &amp; Variant ({restockDemand?.totalWaitingSubscribers ?? 0} Waiting)
            </h2>
          </div>
          {restockDemand?.source === 'dev_fixture' && (
            <StatusBadge label="DEMO / MOCK PREVIEW" tone="fuchsia" />
          )}
        </div>

        {!restockDemand ? (
          <div className="h-20 bg-[#D8E2EB]/30 rounded-arch animate-pulse" />
        ) : restockDemand.items.length === 0 ? (
          <EmptyState
            title={
              restockDemand.source === 'backend_offline'
                ? 'Restock Demand Telemetry Pending Backend'
                : 'No Active Back-in-Stock Waitlist Requests'
            }
            message={
              restockDemand.message ||
              'Aggregated subscriber counts for out-of-stock variants appear here without exposing customer emails or phone numbers.'
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] font-mono text-[10px] uppercase text-[var(--ink-muted)]">
                  <th className="py-2 pr-3">Product</th>
                  <th className="py-2 px-3">Size &amp; Colour</th>
                  <th className="py-2 px-3 text-right">Waiting Subscribers</th>
                  <th className="py-2 px-3 text-right">Stock</th>
                  {canAdjust && <th className="py-2 pl-3 text-right">Action</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {restockDemand.items.map((row) => {
                  const matchedProduct = products.find((p) => p.id === row.productId);
                  const matchedVariant = matchedProduct?.variants.find(
                    (v) => v.size === row.size
                  );
                  return (
                    <tr key={row.variantId}>
                      <td className="py-2.5 pr-3">
                        <strong className="text-[#134371] block">{row.productName}</strong>
                        <span className="font-mono text-[10px] text-[var(--ink-muted)]">
                          {row.skuPrefix}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 font-mono">
                        Size {row.size} · {row.colorName}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono font-bold text-[#DB0D75]">
                        {row.subscriberCount}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono">{row.currentStockQty}</td>
                      {canAdjust && (
                        <td className="py-2.5 pl-3 text-right">
                          {matchedProduct && matchedVariant ? (
                            <button
                              type="button"
                              onClick={() => openAdjustModal(matchedProduct, matchedVariant)}
                              className="px-2.5 py-1 bg-[#134371] hover:bg-[#DB0D75] text-white font-mono text-[10px] uppercase rounded-sharp cursor-pointer"
                            >
                              Restock Variant
                            </button>
                          ) : (
                            <span className="font-mono text-[10px] text-[var(--ink-muted)]">
                              Variant Sync Needed
                            </span>
                          )}
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        </section>
      )}

      {/* Attributable Stock Adjustment Modal */}
      {selected && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Adjust stock for ${selected.product.name} size ${selected.variant.size}`}
          onClick={() => setSelected(null)}
          className="fixed inset-0 z-50 bg-[#134371]/60 flex items-center justify-center p-4"
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleConfirmAdjustment}
            className="bg-white border border-[#134371] rounded-arch max-w-md w-full p-6 space-y-4 shadow-xl"
          >
            <div className="flex items-start justify-between">
              <div>
                <span className="eyebrow-label text-[#DB0D75] font-semibold">
                  ATTRIBUTABLE STOCK ADJUSTMENT
                </span>
                <h2 className="text-lg font-bold text-[#134371] uppercase mt-0.5">
                  {selected.product.name} · Size {selected.variant.size}
                </h2>
                <p className="font-mono text-[10px] text-[var(--ink-muted)]">
                  SKU: {selected.variant.sku} · Actor: {session.name}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelected(null)}
                aria-label="Close stock modal"
                className="p-1 hover:text-[#DB0D75]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {errorMsg && (
              <div className="p-2.5 bg-[#DB0D75]/10 border border-[#DB0D75] text-[#DB0D75] text-xs font-semibold">
                {errorMsg}
              </div>
            )}

            <div className="grid grid-cols-2 gap-3 text-xs">
              <label className="space-y-1">
                <span className="font-mono text-[10px] uppercase">New Stock Quantity *</span>
                <input
                  type="number"
                  min={0}
                  required
                  value={newQty}
                  onChange={(e) => setNewQty(Math.max(0, Number(e.target.value) || 0))}
                  className="w-full px-3 py-2 border border-[var(--border-strong)] rounded-sharp font-mono"
                />
              </label>
              <label className="space-y-1">
                <span className="font-mono text-[10px] uppercase">Low-Stock Threshold *</span>
                <input
                  type="number"
                  min={0}
                  required
                  value={lowThreshold}
                  onChange={(e) => setLowThreshold(Math.max(0, Number(e.target.value) || 0))}
                  className="w-full px-3 py-2 border border-[var(--border-strong)] rounded-sharp font-mono"
                />
              </label>
            </div>

            <label className="block space-y-1 text-xs">
              <span className="font-mono text-[10px] uppercase">
                Adjustment Reason (Mandatory Audit Record) *
              </span>
              <input
                required
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="e.g., Atelier restock batch #04 or cycle count damage"
                className="w-full px-3 py-2 border border-[var(--border-strong)] rounded-sharp"
              />
            </label>

            <div className="pt-2 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setSelected(null)}
                className="px-4 py-2 border border-[var(--border-strong)] font-mono text-xs uppercase rounded-sharp"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 bg-[#DB0D75] hover:bg-[#134371] text-white font-mono text-xs font-semibold uppercase rounded-sharp cursor-pointer"
              >
                Confirm Adjustment
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
