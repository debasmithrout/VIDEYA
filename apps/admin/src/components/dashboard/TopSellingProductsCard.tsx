import { Link } from 'react-router-dom';
import { ArrowUpRight, Package } from 'lucide-react';
import {
  EmptyState,
  SectionCard,
  SkeletonBlock,
  StatusBadge,
} from '@/components/common/AdminPrimitives';
import type { AdminProduct } from '@/types/admin';
import { formatInr } from '@/utils/format';

export interface TopProductItem {
  productId: string;
  name: string;
  sku: string;
  unitsSold: number;
  revenueInr: number;
  availableStock: number | null;
}

export interface TopSellingProductsCardProps {
  items: TopProductItem[];
  products: AdminProduct[];
  loading?: boolean;
  unavailableReason?: string | null;
}

export function TopSellingProductsCard({
  items,
  products,
  loading = false,
  unavailableReason = null,
}: TopSellingProductsCardProps) {
  const productLookup = new Map(products.map((p) => [p.id, p]));

  return (
    <SectionCard
      eyebrow="PRODUCT PERFORMANCE"
      title="Top-Selling Products"
      className="h-full flex flex-col justify-between"
      action={
        <Link
          to="/products"
          className="inline-flex items-center gap-1 text-xs font-semibold text-[#0A84FF] hover:text-[#0066CC]"
        >
          View Products <ArrowUpRight className="w-3.5 h-3.5" />
        </Link>
      }
    >
      {loading ? (
        <div className="space-y-3 py-2" role="status" aria-label="Loading top-selling products">
          {[1, 2, 3, 4].map((row) => (
            <SkeletonBlock key={row} className="h-11 w-full rounded-[8px]" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <EmptyState
          title="Product Sales Rankings Unavailable"
          message={
            unavailableReason ||
            'Best-selling rankings require verified `/api/v1/admin/finance/products` or `/api/v1/admin/dashboard/summary` telemetry.'
          }
        />
      ) : (
        <>
          {/* Compact Mobile Cards (< 640px) */}
          <div className="sm:hidden space-y-2.5">
            {items.map((item) => {
              const matched = productLookup.get(item.productId);
              const computedStock =
                item.availableStock !== null
                  ? item.availableStock
                  : matched
                  ? matched.variants.reduce((sum, v) => sum + v.stockQty, 0)
                  : null;
              const thumbUrl = matched?.media.frontImage;
              const hasRealThumb = Boolean(thumbUrl && !thumbUrl.startsWith('/placeholder'));
              return (
                <Link
                  key={item.productId}
                  to="/products"
                  className="flex items-center justify-between gap-3 p-3 rounded-[10px] border border-[#E2E8F0] bg-[#F8FAFC] hover:border-[#CBD5E1]"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="w-9 h-9 rounded-[8px] bg-white border border-[#E2E8F0] overflow-hidden flex items-center justify-center shrink-0">
                      {hasRealThumb ? (
                        <img src={thumbUrl} alt="" className="w-full h-full object-cover" />
                      ) : (
                        <Package className="w-4 h-4 text-[#64748B]" />
                      )}
                    </span>
                    <div className="min-w-0">
                      <p className="font-semibold text-xs text-[#111827] truncate">{item.name}</p>
                      <p className="font-mono text-[10px] text-[#64748B]">
                        {item.unitsSold} sold ·{' '}
                        {computedStock === null ? 'Stock N/A' : `${computedStock} in stock`}
                      </p>
                    </div>
                  </div>
                  <span className="font-mono text-xs font-bold text-[#111827] tabular-nums shrink-0">
                    {formatInr(item.revenueInr)}
                  </span>
                </Link>
              );
            })}
          </div>

          {/* Desktop/Tablet Clean Table (>= 640px) */}
          <div className="hidden sm:block overflow-x-auto -mx-2 px-2">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-[#E2E8F0] text-[10px] font-mono uppercase tracking-[0.08em] text-[#64748B]">
                  <th className="py-2 pr-3 font-semibold">Product</th>
                  <th className="py-2 px-2 text-right font-semibold">Units</th>
                  <th className="py-2 px-2 text-right font-semibold">Revenue</th>
                  <th className="py-2 pl-2 text-right font-semibold">Stock</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {items.map((item) => {
                  const matched = productLookup.get(item.productId);
                  const computedStock =
                    item.availableStock !== null
                      ? item.availableStock
                      : matched
                      ? matched.variants.reduce((sum, v) => sum + v.stockQty, 0)
                      : null;
                  const thumbUrl = matched?.media.frontImage;
                  const hasRealThumb = Boolean(thumbUrl && !thumbUrl.startsWith('/placeholder'));

                  return (
                    <tr key={item.productId} className="hover:bg-[#F8FAFC] transition-colors">
                      <td className="py-2.5 pr-3">
                        <Link to="/products" className="flex items-center gap-2.5 group min-w-0">
                          <span className="w-9 h-9 rounded-[8px] bg-[#F1F5F9] border border-[#E2E8F0] overflow-hidden flex items-center justify-center shrink-0">
                            {hasRealThumb ? (
                              <img
                                src={thumbUrl}
                                alt=""
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <Package className="w-4 h-4 text-[#64748B]" />
                            )}
                          </span>
                          <span className="min-w-0">
                            <span className="block font-semibold text-[#111827] group-hover:text-[#0A84FF] truncate max-w-[240px]">
                              {item.name}
                            </span>
                            <span className="block font-mono text-[10px] text-[#64748B]">
                              {item.sku}
                            </span>
                          </span>
                        </Link>
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono font-semibold text-[#111827] tabular-nums">
                        {item.unitsSold}
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono font-semibold text-[#111827] tabular-nums whitespace-nowrap">
                        {formatInr(item.revenueInr)}
                      </td>
                      <td className="py-2.5 pl-2 text-right">
                        {computedStock === null ? (
                          <StatusBadge label="N/A" tone="neutral" />
                        ) : (
                          <StatusBadge
                            label={`${computedStock} left`}
                            tone={
                              computedStock === 0
                                ? 'error'
                                : computedStock <= 15
                                ? 'warning'
                                : 'success'
                            }
                          />
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </SectionCard>
  );
}
