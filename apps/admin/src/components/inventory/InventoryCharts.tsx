import { AlertTriangle, BarChart3, PieChart } from 'lucide-react';
import { SectionCard, StatusBadge } from '@/components/common/AdminPrimitives';
import type {
  InventorySkuRow,
  InventorySummaryStats,
} from './inventoryDisplayHelpers';

export function InventoryCharts({
  stats,
  attentionRows,
  onSelectAttentionRow,
  canAdjust,
}: {
  stats: InventorySummaryStats;
  attentionRows: InventorySkuRow[];
  onSelectAttentionRow: (row: InventorySkuRow) => void;
  canAdjust: boolean;
}) {
  const total = Math.max(1, stats.totalSkus);
  const inPct = (stats.inStockSkus / total) * 100;
  const lowPct = (stats.lowStockSkus / total) * 100;
  const oosPct = (stats.outOfStockSkus / total) * 100;

  const radius = 38;
  const circumference = 2 * Math.PI * radius;
  const inLen = (inPct / 100) * circumference;
  const lowLen = (lowPct / 100) * circumference;
  const oosLen = (oosPct / 100) * circumference;

  const maxCategoryUnits = Math.max(1, ...stats.categoryBreakdown.map((c) => c.units));

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
      {/* Stock Status Distribution Donut */}
      <SectionCard
        eyebrow="Threshold Split"
        title="Stock Status Distribution"
        action={<PieChart className="w-4 h-4 text-[#0A84FF]" />}
        className="lg:col-span-4"
      >
        {stats.totalSkus === 0 ? (
          <p className="text-xs text-[#64748B] py-6 text-center">No SKUs loaded yet.</p>
        ) : (
          <div className="flex items-center gap-5">
            <div className="relative w-28 h-28 shrink-0">
              <svg viewBox="0 0 100 100" className="w-full h-full -rotate-90" aria-hidden="true">
                <circle
                  cx="50"
                  cy="50"
                  r={radius}
                  fill="none"
                  stroke="#F1F5F9"
                  strokeWidth="12"
                />
                {inLen > 0 && (
                  <circle
                    cx="50"
                    cy="50"
                    r={radius}
                    fill="none"
                    stroke="#16A34A"
                    strokeWidth="12"
                    strokeDasharray={`${inLen} ${circumference}`}
                    strokeDashoffset={0}
                  />
                )}
                {lowLen > 0 && (
                  <circle
                    cx="50"
                    cy="50"
                    r={radius}
                    fill="none"
                    stroke="#D97706"
                    strokeWidth="12"
                    strokeDasharray={`${lowLen} ${circumference}`}
                    strokeDashoffset={-inLen}
                  />
                )}
                {oosLen > 0 && (
                  <circle
                    cx="50"
                    cy="50"
                    r={radius}
                    fill="none"
                    stroke="#DC2626"
                    strokeWidth="12"
                    strokeDasharray={`${oosLen} ${circumference}`}
                    strokeDashoffset={-(inLen + lowLen)}
                  />
                )}
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center">
                <span className="font-editorial text-lg font-bold text-[#111827] tabular-nums">
                  {stats.totalSkus}
                </span>
                <span className="text-[9px] uppercase tracking-wider text-[#64748B]">SKUs</span>
              </div>
            </div>

            <div className="flex-1 space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-[#475569]">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#16A34A]" />
                  In Stock
                </span>
                <span className="font-mono font-semibold text-[#111827] tabular-nums">
                  {stats.inStockSkus} ({Math.round(inPct)}%)
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-[#475569]">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#D97706]" />
                  Low Stock
                </span>
                <span className="font-mono font-semibold text-[#111827] tabular-nums">
                  {stats.lowStockSkus} ({Math.round(lowPct)}%)
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-[#475569]">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#DC2626]" />
                  Out of Stock
                </span>
                <span className="font-mono font-semibold text-[#111827] tabular-nums">
                  {stats.outOfStockSkus} ({Math.round(oosPct)}%)
                </span>
              </div>
            </div>
          </div>
        )}
      </SectionCard>

      {/* Category Distribution Bar Chart */}
      <SectionCard
        eyebrow="Category Units"
        title="Inventory by Category"
        action={<BarChart3 className="w-4 h-4 text-[#0A84FF]" />}
        className="lg:col-span-4"
      >
        {stats.categoryBreakdown.length === 0 ? (
          <p className="text-xs text-[#64748B] py-6 text-center">No categories loaded.</p>
        ) : (
          <div className="space-y-2.5 text-xs">
            {stats.categoryBreakdown.map((cat) => {
              const barPct = Math.round((cat.units / maxCategoryUnits) * 100);
              return (
                <div key={cat.category} className="space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="font-medium uppercase text-[11px] text-[#111827]">
                      {cat.category}
                    </span>
                    <span className="font-mono text-[11px] text-[#475569] tabular-nums">
                      {cat.units} units · {cat.skus} SKUs
                    </span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-[#F1F5F9] overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[#0A84FF]"
                      style={{ width: `${Math.max(cat.units > 0 ? 4 : 0, barPct)}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </SectionCard>

      {/* Priority Attention Queue */}
      <SectionCard
        eyebrow="Stock Alerts"
        title="Attention Queue"
        action={<AlertTriangle className="w-4 h-4 text-[#D97706]" />}
        className="lg:col-span-4"
      >
        {attentionRows.length === 0 ? (
          <div className="py-6 text-center text-xs text-[#15803D] font-medium">
            All loaded SKUs are above their low-stock thresholds.
          </div>
        ) : (
          <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
            {attentionRows.slice(0, 6).map((row) => (
              <div
                key={row.variantId}
                className="flex items-center justify-between gap-2 p-2 rounded-[8px] border border-[#E2E8F0] bg-[#F8FAFC] text-xs"
              >
                <div className="min-w-0">
                  <div className="font-semibold text-[#111827] truncate">{row.productName}</div>
                  <div className="font-mono text-[10px] text-[#64748B]">
                    {row.sku} · Size {row.size}
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <StatusBadge
                    label={row.stockState === 'oos' ? '0 OOS' : `${row.stockQty} LOW`}
                    tone={row.stockState === 'oos' ? 'error' : 'warning'}
                  />
                  {canAdjust && (
                    <button
                      type="button"
                      onClick={() => onSelectAttentionRow(row)}
                      className="px-2 py-1 rounded-[6px] bg-white border border-[#E2E8F0] hover:border-[#0A84FF] text-[10px] font-semibold text-[#0A84FF] cursor-pointer"
                    >
                      Adjust
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </SectionCard>
    </div>
  );
}
