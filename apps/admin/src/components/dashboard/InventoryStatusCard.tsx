import { Link } from 'react-router-dom';
import { AlertTriangle, ArrowUpRight, Boxes, CheckCircle2, XCircle } from 'lucide-react';
import {
  EmptyState,
  SectionCard,
  SkeletonBlock,
  StatusBadge,
} from '@/components/common/AdminPrimitives';
import type { AdminProduct } from '@/types/admin';

export interface InventoryStatusCardProps {
  products: AdminProduct[];
  loading?: boolean;
  canManageInventory?: boolean;
}

export function InventoryStatusCard({
  products,
  loading = false,
  canManageInventory = true,
}: InventoryStatusCardProps) {
  const variantStats = products.reduce(
    (acc, product) => {
      product.variants.forEach((v) => {
        if (v.stockQty <= 0) {
          acc.outOfStock += 1;
        } else if (v.stockQty <= v.lowStockThreshold) {
          acc.lowStock += 1;
        } else {
          acc.inStock += 1;
        }
        acc.totalUnits += Math.max(0, v.stockQty);
        acc.totalSkus += 1;
      });
      return acc;
    },
    { inStock: 0, lowStock: 0, outOfStock: 0, totalUnits: 0, totalSkus: 0 }
  );

  const alertItems = products
    .flatMap((p) =>
      p.variants
        .filter((v) => v.stockQty <= v.lowStockThreshold)
        .map((v) => ({
          productName: p.name,
          sku: v.sku,
          size: v.size,
          stockQty: v.stockQty,
        }))
    )
    .sort((a, b) => a.stockQty - b.stockQty)
    .slice(0, 3);

  const total = Math.max(1, variantStats.totalSkus);
  const inPct = Math.round((variantStats.inStock / total) * 100);
  const lowPct = Math.round((variantStats.lowStock / total) * 100);
  const outPct = Math.max(0, 100 - inPct - lowPct);

  return (
    <SectionCard
      eyebrow="STOCK HEALTH"
      title="Inventory Status"
      className="h-full flex flex-col justify-between"
      action={
        canManageInventory ? (
          <Link
            to="/inventory"
            className="inline-flex items-center gap-1 text-xs font-semibold text-[#0A84FF] hover:text-[#0066CC]"
          >
            Manage <ArrowUpRight className="w-3.5 h-3.5" />
          </Link>
        ) : undefined
      }
    >
      {loading ? (
        <div className="space-y-4 py-2" role="status" aria-label="Loading inventory status">
          <SkeletonBlock className="h-3 w-full rounded-full" />
          <SkeletonBlock className="h-14 w-full rounded-[10px]" />
          <SkeletonBlock className="h-14 w-full rounded-[10px]" />
          <SkeletonBlock className="h-14 w-full rounded-[10px]" />
        </div>
      ) : variantStats.totalSkus === 0 ? (
        <EmptyState
          title="No Inventory SKUs Loaded"
          message="Connect `/api/v1/admin/products` to inspect real variant-level stock health."
        />
      ) : (
        <div className="space-y-4">
          {/* Proportional Stock Bar */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="text-[#64748B] font-medium">
                {variantStats.totalSkus} Size Variants Tracked
              </span>
              <span className="font-mono font-semibold text-[#111827] tabular-nums">
                {variantStats.totalUnits.toLocaleString('en-IN')} Units
              </span>
            </div>
            <div
              className="h-2.5 w-full rounded-full bg-[#F1F5F9] overflow-hidden flex"
              aria-label={`In stock ${inPct}%, Low stock ${lowPct}%, Out of stock ${outPct}%`}
            >
              {variantStats.inStock > 0 && (
                <div className="bg-[#16A34A] h-full" style={{ width: `${inPct}%` }} />
              )}
              {variantStats.lowStock > 0 && (
                <div className="bg-[#D97706] h-full" style={{ width: `${lowPct}%` }} />
              )}
              {variantStats.outOfStock > 0 && (
                <div className="bg-[#DC2626] h-full" style={{ width: `${outPct}%` }} />
              )}
            </div>
          </div>

          {/* 3 Stock Status Buckets */}
          <div className="grid grid-cols-1 gap-2.5">
            <div className="flex items-center justify-between p-3 rounded-[10px] bg-[#16A34A]/[0.06] border border-[#16A34A]/20">
              <div className="flex items-center gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-[#16A34A] shrink-0" />
                <div>
                  <p className="text-xs font-semibold text-[#111827]">In Stock</p>
                  <p className="text-[11px] text-[#64748B]">Above low-stock threshold</p>
                </div>
              </div>
              <span className="font-editorial text-lg font-bold text-[#15803D] tabular-nums">
                {variantStats.inStock}
              </span>
            </div>

            <div className="flex items-center justify-between p-3 rounded-[10px] bg-[#D97706]/[0.07] border border-[#D97706]/25">
              <div className="flex items-center gap-2.5">
                <AlertTriangle className="w-4 h-4 text-[#D97706] shrink-0" />
                <div>
                  <p className="text-xs font-semibold text-[#111827]">Low Stock</p>
                  <p className="text-[11px] text-[#64748B]">At or below SKU threshold</p>
                </div>
              </div>
              <span className="font-editorial text-lg font-bold text-[#B45309] tabular-nums">
                {variantStats.lowStock}
              </span>
            </div>

            <div className="flex items-center justify-between p-3 rounded-[10px] bg-[#DC2626]/[0.06] border border-[#DC2626]/20">
              <div className="flex items-center gap-2.5">
                <XCircle className="w-4 h-4 text-[#DC2626] shrink-0" />
                <div>
                  <p className="text-xs font-semibold text-[#111827]">Out of Stock</p>
                  <p className="text-[11px] text-[#64748B]">Zero sellable units remaining</p>
                </div>
              </div>
              <span className="font-editorial text-lg font-bold text-[#DC2626] tabular-nums">
                {variantStats.outOfStock}
              </span>
            </div>
          </div>

          {/* Priority Low-Stock SKUs Warning */}
          {alertItems.length > 0 && (
            <div className="pt-2 border-t border-[#E2E8F0] space-y-2">
              <div className="flex items-center justify-between text-[11px] font-semibold text-[#111827]">
                <span className="inline-flex items-center gap-1.5">
                  <Boxes className="w-3.5 h-3.5 text-[#D97706]" /> Attention SKUs
                </span>
                {canManageInventory && (
                  <Link to="/inventory" className="text-[#0A84FF] hover:underline font-medium">
                    Restock →
                  </Link>
                )}
              </div>
              <ul className="space-y-1.5">
                {alertItems.map((item) => (
                  <li
                    key={item.sku}
                    className="flex items-center justify-between gap-2 text-xs bg-[#F8FAFC] px-2.5 py-1.5 rounded-[8px] border border-[#E2E8F0]"
                  >
                    <span className="truncate text-[#111827] font-medium">
                      {item.productName}{' '}
                      <span className="font-mono text-[10px] text-[#64748B]">({item.size})</span>
                    </span>
                    <StatusBadge
                      label={item.stockQty === 0 ? 'OUT' : `${item.stockQty} LEFT`}
                      tone={item.stockQty === 0 ? 'error' : 'warning'}
                    />
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </SectionCard>
  );
}
