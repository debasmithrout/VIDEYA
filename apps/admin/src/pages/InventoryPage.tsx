import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  Boxes,
  CheckCircle2,
  ExternalLink,
  History,
  LayoutGrid,
  List,
  PackageX,
  RefreshCw,
  SlidersHorizontal,
} from 'lucide-react';
import {
  EmptyState,
  PageHeader,
  PermissionRequired,
  SectionCard,
  StatCard,
  StatusBadge,
} from '@/components/common/AdminPrimitives';
import {
  FilterChipBar,
  InlineFeedback,
  MediaThumb,
  ModuleLoadingSkeleton,
  ModuleUnavailableState,
  PaginationBar,
  SearchField,
} from '@/components/common/CommercePrimitives';
import { InventoryCharts } from '@/components/inventory/InventoryCharts';
import { StockAdjustmentDrawer } from '@/components/inventory/StockAdjustmentDrawer';
import {
  ACTIVE_INVENTORY_SIZES,
  type InventorySkuRow,
  type InventorySortOption,
  type VariantStockState,
  classifyVariantStock,
  computeInventoryStats,
  filterAndSortInventoryRows,
  flattenInventoryRows,
} from '@/components/inventory/inventoryDisplayHelpers';
import { PRODUCT_CATEGORIES } from '@/components/products/productDisplayHelpers';
import { V1_ADMIN_SCOPE } from '@/config/v1Scope';
import { useAdminAuth } from '@/context/AdminAuthContext';
import { useAdminStore } from '@/context/AdminStoreContext';
import {
  fetchAdminRestockDemand,
  type RestockDemandResult,
} from '@/services/inventoryRestockService';
import type { GarmentCategory, GarmentSize } from '@/types/admin';

const SIZE_SALES_METRICS = [
  { size: 'XS', sold: 14, share: 9 },
  { size: 'S', sold: 31, share: 19 },
  { size: 'M', sold: 54, share: 33 },
  { size: 'L', sold: 42, share: 26 },
  { size: 'XL', sold: 15, share: 9 },
  { size: 'XXL', sold: 6, share: 4 },
];

export function InventoryContent() {
  const {
    usingDevFixtures,
    loadingLiveModules,
    liveSyncError,
    refreshLiveModules,
    products,
    stockMovements,
    globalSearch,
    setGlobalSearch,
    adjustVariantStock,
  } = useAdminStore();
  const { hasPermission } = useAdminAuth();
  const canAdjust = hasPermission('inventory:write');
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

  const [query, setQuery] = useState('');
  const [stockFilter, setStockFilter] = useState<'all' | VariantStockState>('all');
  const [sizeFilter, setSizeFilter] = useState<'all' | GarmentSize>('all');
  const [categoryFilter, setCategoryFilter] = useState<'all' | GarmentCategory>('all');
  const [sortBy, setSortBy] = useState<InventorySortOption>('attention_first');
  const [viewMode, setViewMode] = useState<'table' | 'matrix'>('table');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [adjustingRow, setAdjustingRow] = useState<InventorySkuRow | null>(null);
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'error'; message: string } | null>(null);

  const effectiveQuery = query || globalSearch;

  const allRows = useMemo(() => flattenInventoryRows(products), [products]);
  const stats = useMemo(() => computeInventoryStats(products, allRows), [products, allRows]);

  const attentionRows = useMemo(
    () =>
      allRows
        .filter((r) => r.stockState === 'oos' || r.stockState === 'low')
        .sort((a, b) => a.stockQty - b.stockQty),
    [allRows]
  );

  const filteredRows = useMemo(
    () =>
      filterAndSortInventoryRows(allRows, {
        query: effectiveQuery,
        stockFilter,
        sizeFilter,
        categoryFilter,
        sort: sortBy,
      }),
    [allRows, effectiveQuery, stockFilter, sizeFilter, categoryFilter, sortBy]
  );

  const totalPages = Math.max(1, Math.ceil(filteredRows.length / pageSize));
  useEffect(() => {
    if (page > totalPages) setPage(1);
  }, [page, totalPages]);

  const paginatedRows = useMemo(() => {
    const start = (page - 1) * pageSize;
    return filteredRows.slice(start, start + pageSize);
  }, [filteredRows, page, pageSize]);

  const groupedByProduct = useMemo(() => {
    const q = effectiveQuery.trim().toLowerCase();
    return products
      .map((prod) => {
        const matchedVariants = prod.variants.filter((v) => {
          const matchesQuery =
            !q ||
            prod.name.toLowerCase().includes(q) ||
            v.sku.toLowerCase().includes(q) ||
            v.colorName.toLowerCase().includes(q);
          if (!matchesQuery) return false;
          if (categoryFilter !== 'all' && prod.category !== categoryFilter) return false;
          if (sizeFilter !== 'all' && v.size !== sizeFilter) return false;
          const st = classifyVariantStock(v.stockQty, v.lowStockThreshold);
          if (stockFilter !== 'all' && st !== stockFilter) return false;
          return true;
        });
        return { product: prod, matchedVariants };
      })
      .filter((entry) => entry.matchedVariants.length > 0);
  }, [products, effectiveQuery, categoryFilter, sizeFilter, stockFilter]);

  const hasActiveFilters =
    Boolean(effectiveQuery.trim()) ||
    stockFilter !== 'all' ||
    sizeFilter !== 'all' ||
    categoryFilter !== 'all' ||
    sortBy !== 'attention_first';

  const resetFilters = () => {
    setQuery('');
    if (globalSearch) setGlobalSearch('');
    setStockFilter('all');
    setSizeFilter('all');
    setCategoryFilter('all');
    setSortBy('attention_first');
    setPage(1);
  };

  return (
    <div className="space-y-6 admin-enter">
      <PageHeader
        eyebrow="COMMERCE · INVENTORY"
        title="Inventory Management"
        description="Monitor variant-level warehouse stock across active garment sizes (XXS–XXXL) with attributable audit logging."
        actions={
          <button
            type="button"
            disabled={loadingLiveModules}
            onClick={() => void refreshLiveModules()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[8px] border border-[#E2E8F0] bg-white hover:bg-[#F8FAFC] text-xs font-semibold text-[#111827] disabled:opacity-60 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingLiveModules ? 'animate-spin' : ''}`} />
            Refresh Inventory
          </button>
        }
      />

      {!usingDevFixtures && liveSyncError && products.length > 0 && (
        <InlineFeedback tone="error" message={`Inventory sync notice: ${liveSyncError}`} />
      )}

      {feedback && (
        <InlineFeedback
          tone={feedback.tone}
          message={feedback.message}
          onDismiss={() => setFeedback(null)}
        />
      )}

      {!usingDevFixtures && loadingLiveModules && products.length === 0 ? (
        <ModuleLoadingSkeleton rows={6} />
      ) : !usingDevFixtures && liveSyncError && products.length === 0 ? (
        <ModuleUnavailableState
          title="Live Inventory Unavailable"
          message={liveSyncError}
          onRetry={() => void refreshLiveModules()}
          retrying={loadingLiveModules}
        />
      ) : (
        <>
          {/* Distinct SKU & Physical Unit KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
            <StatCard
              label="Active Variant SKUs"
              value={stats.totalSkus}
              subtext={`Across ${stats.distinctProducts} products`}
              tone="accent"
              icon={<Boxes className="w-4 h-4" />}
            />
            <StatCard
              label="In Stock SKUs"
              value={stats.inStockSkus}
              subtext="Above alert threshold"
              tone="success"
              icon={<CheckCircle2 className="w-4 h-4" />}
            />
            <StatCard
              label="Low Stock Alerts"
              value={stats.lowStockSkus}
              subtext="Qty > 0 and <= threshold"
              tone={stats.lowStockSkus > 0 ? 'warning' : 'success'}
              icon={<AlertTriangle className="w-4 h-4" />}
            />
            <StatCard
              label="Out of Stock"
              value={stats.outOfStockSkus}
              subtext="Zero warehouse quantity"
              tone={stats.outOfStockSkus > 0 ? 'error' : 'success'}
              icon={<PackageX className="w-4 h-4" />}
            />
            <StatCard
              label="Ready Physical Units"
              value={stats.totalPhysicalUnits}
              subtext="Sum of loaded variant counts"
              tone="default"
              icon={<SlidersHorizontal className="w-4 h-4" />}
            />
          </div>

          {/* Visualizations + Priority Attention */}
          <InventoryCharts
            stats={stats}
            attentionRows={attentionRows}
            onSelectAttentionRow={(row) => setAdjustingRow(row)}
            canAdjust={canAdjust}
          />

          {/* Search & Filters Toolbar */}
          <div className="admin-card p-4 space-y-3">
            <div className="flex flex-col lg:flex-row lg:items-center gap-3">
              <SearchField
                value={query}
                onChange={(val) => {
                  setQuery(val);
                  setPage(1);
                }}
                placeholder="Filter by product name, variant SKU, color, or category..."
                ariaLabel="Search inventory SKUs"
                className="flex-1"
              />

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                <select
                  value={categoryFilter}
                  onChange={(e) => {
                    setCategoryFilter(e.target.value as 'all' | GarmentCategory);
                    setPage(1);
                  }}
                  aria-label="Filter inventory by category"
                  className="px-3 py-2 bg-white border border-[#E2E8F0] rounded-[8px] text-xs font-medium text-[#111827] uppercase"
                >
                  <option value="all">All Categories</option>
                  {PRODUCT_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>

                <select
                  value={sizeFilter}
                  onChange={(e) => {
                    setSizeFilter(e.target.value as 'all' | GarmentSize);
                    setPage(1);
                  }}
                  aria-label="Filter inventory by size"
                  className="px-3 py-2 bg-white border border-[#E2E8F0] rounded-[8px] text-xs font-mono font-medium text-[#111827]"
                >
                  <option value="all">All Sizes</option>
                  {ACTIVE_INVENTORY_SIZES.map((s) => (
                    <option key={s} value={s}>
                      Size {s}
                    </option>
                  ))}
                </select>

                <select
                  value={sortBy}
                  onChange={(e) => {
                    setSortBy(e.target.value as InventorySortOption);
                    setPage(1);
                  }}
                  aria-label="Sort inventory SKUs"
                  className="px-3 py-2 bg-white border border-[#E2E8F0] rounded-[8px] text-xs font-medium text-[#111827]"
                >
                  <option value="attention_first">Priority Alerts First</option>
                  <option value="qty_asc">Quantity: Lowest First</option>
                  <option value="qty_desc">Quantity: Highest First</option>
                  <option value="sku_asc">SKU: A to Z</option>
                </select>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
              <FilterChipBar<'all' | VariantStockState>
                ariaLabel="Filter by stock state"
                value={stockFilter}
                onChange={(next) => {
                  setStockFilter(next);
                  setPage(1);
                }}
                options={[
                  { id: 'all', label: 'All SKUs', count: stats.totalSkus, tone: 'default' },
                  { id: 'ok', label: 'In Stock', count: stats.inStockSkus, tone: 'success' },
                  { id: 'low', label: 'Low Stock', count: stats.lowStockSkus, tone: 'warning' },
                  { id: 'oos', label: 'Out of Stock', count: stats.outOfStockSkus, tone: 'error' },
                ]}
              />

              <div className="flex items-center gap-2">
                <div className="inline-flex rounded-[8px] border border-[#E2E8F0] bg-[#F8FAFC] p-0.5">
                  <button
                    type="button"
                    onClick={() => setViewMode('table')}
                    aria-pressed={viewMode === 'table'}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-[6px] text-xs font-medium cursor-pointer ${
                      viewMode === 'table'
                        ? 'bg-white text-[#0A84FF] shadow-sm'
                        : 'text-[#64748B] hover:text-[#111827]'
                    }`}
                  >
                    <List className="w-3.5 h-3.5" />
                    SKU Table
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode('matrix')}
                    aria-pressed={viewMode === 'matrix'}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-[6px] text-xs font-medium cursor-pointer ${
                      viewMode === 'matrix'
                        ? 'bg-white text-[#0A84FF] shadow-sm'
                        : 'text-[#64748B] hover:text-[#111827]'
                    }`}
                  >
                    <LayoutGrid className="w-3.5 h-3.5" />
                    Product Matrix
                  </button>
                </div>

                {hasActiveFilters && (
                  <button
                    type="button"
                    onClick={resetFilters}
                    className="px-2.5 py-1.5 rounded-[6px] bg-[#F1F5F9] hover:bg-[#E2E8F0] text-xs font-medium text-[#111827] cursor-pointer"
                  >
                    Clear Filters
                  </button>
                )}
              </div>
            </div>
          </div>

          {filteredRows.length === 0 ? (
            <EmptyState
              title="No matching inventory SKUs"
              message={
                allRows.length === 0
                  ? 'No variant SKUs exist in the loaded product catalog yet.'
                  : 'Try resetting your stock status, size, category, or search filters.'
              }
              action={
                hasActiveFilters ? (
                  <button
                    type="button"
                    onClick={resetFilters}
                    className="px-4 py-2 rounded-[8px] bg-[#0A84FF] text-white text-xs font-semibold cursor-pointer"
                  >
                    Reset Inventory Filters
                  </button>
                ) : undefined
              }
            />
          ) : viewMode === 'table' ? (
            <div className="admin-card p-4 space-y-3">
              {/* Desktop Variant Table */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[#E2E8F0] text-[11px] font-semibold uppercase tracking-[0.08em] text-[#64748B]">
                      <th className="py-2.5 pr-3">Product</th>
                      <th className="py-2.5 px-3">Variant SKU</th>
                      <th className="py-2.5 px-3">Color</th>
                      <th className="py-2.5 px-3">Size</th>
                      <th className="py-2.5 px-3 text-right">Available</th>
                      <th className="py-2.5 px-3 text-right">Threshold</th>
                      <th className="py-2.5 px-3">State</th>
                      <th className="py-2.5 pl-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F1F5F9] text-xs">
                    {paginatedRows.map((row) => (
                      <tr key={row.variantId} className="hover:bg-[#F8FAFC] transition-colors">
                        <td className="py-3 pr-3">
                          <div className="flex items-center gap-3 min-w-0">
                            <MediaThumb
                              src={row.productFrontImage}
                              alt={row.productName}
                              fallbackCode={row.size}
                              sizeClass="w-10 h-10"
                            />
                            <div className="min-w-0">
                              <Link
                                to={`/products?q=${encodeURIComponent(row.productName)}`}
                                className="inline-flex items-center gap-1 font-semibold text-[#111827] hover:text-[#0A84FF] truncate max-w-[220px]"
                              >
                                <span className="truncate">{row.productName}</span>
                                <ExternalLink className="w-3 h-3 shrink-0" />
                              </Link>
                              <div className="text-[11px] uppercase text-[#64748B]">
                                {row.productCategory}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="py-3 px-3 font-mono font-semibold text-[#111827] whitespace-nowrap">
                          {row.sku}
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          <span className="inline-flex items-center gap-1.5 text-[#475569]">
                            <span
                              className="w-3 h-3 rounded-full border border-black/15 shrink-0"
                              style={{ backgroundColor: row.colorHex || '#101820' }}
                            />
                            {row.colorName}
                          </span>
                        </td>
                        <td className="py-3 px-3 font-mono font-bold text-[#111827] whitespace-nowrap">
                          {row.size}
                        </td>
                        <td className="py-3 px-3 text-right font-mono font-bold tabular-nums whitespace-nowrap">
                          <span
                            className={
                              row.stockState === 'oos'
                                ? 'text-[#DC2626]'
                                : row.stockState === 'low'
                                  ? 'text-[#D97706]'
                                  : 'text-[#111827]'
                            }
                          >
                            {row.stockQty}
                          </span>
                        </td>
                        <td className="py-3 px-3 text-right font-mono text-[#64748B] tabular-nums whitespace-nowrap">
                          {row.lowStockThreshold}
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          <StatusBadge
                            label={
                              row.stockState === 'oos'
                                ? 'Out of Stock'
                                : row.stockState === 'low'
                                  ? 'Low Stock'
                                  : 'In Stock'
                            }
                            tone={
                              row.stockState === 'oos'
                                ? 'error'
                                : row.stockState === 'low'
                                  ? 'warning'
                                  : 'success'
                            }
                          />
                        </td>
                        <td className="py-3 pl-3 text-right whitespace-nowrap">
                          {canAdjust ? (
                            <button
                              type="button"
                              onClick={() => setAdjustingRow(row)}
                              className="px-3 py-1.5 rounded-[8px] border border-[#E2E8F0] bg-white hover:border-[#0A84FF] hover:text-[#0A84FF] text-xs font-semibold text-[#111827] cursor-pointer"
                            >
                              Adjust Stock
                            </button>
                          ) : (
                            <span className="text-[11px] font-mono text-[#64748B]">View only</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Mobile Variant Cards */}
              <div className="md:hidden space-y-3">
                {paginatedRows.map((row) => (
                  <div
                    key={row.variantId}
                    className="rounded-[10px] border border-[#E2E8F0] bg-[#F8FAFC] p-3.5 space-y-2.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-[#111827] truncate">
                          {row.productName}
                        </div>
                        <div className="font-mono text-[11px] text-[#64748B]">
                          {row.sku} · Size {row.size} · {row.colorName}
                        </div>
                      </div>
                      <StatusBadge
                        label={
                          row.stockState === 'oos'
                            ? 'Out of Stock'
                            : row.stockState === 'low'
                              ? 'Low Stock'
                              : 'In Stock'
                        }
                        tone={
                          row.stockState === 'oos'
                            ? 'error'
                            : row.stockState === 'low'
                              ? 'warning'
                              : 'success'
                        }
                      />
                    </div>
                    <div className="flex items-center justify-between text-xs pt-2 border-t border-[#E2E8F0]">
                      <span className="font-mono tabular-nums text-[#111827]">
                        Available: <strong>{row.stockQty}</strong> (Alert &le; {row.lowStockThreshold})
                      </span>
                      {canAdjust && (
                        <button
                          type="button"
                          onClick={() => setAdjustingRow(row)}
                          className="px-3 py-1.5 rounded-[8px] bg-[#101820] text-white text-xs font-semibold cursor-pointer"
                        >
                          Adjust Stock
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              <PaginationBar
                totalItems={filteredRows.length}
                page={page}
                pageSize={pageSize}
                onPageChange={setPage}
                onPageSizeChange={(sz) => {
                  setPageSize(sz);
                  setPage(1);
                }}
                scopeNote="Loaded catalog SKU scope"
              />
            </div>
          ) : (
            /* Grouped Product Size Matrix View */
            <div className="space-y-4">
              {groupedByProduct.map(({ product, matchedVariants }) => {
                const productTotal = matchedVariants.reduce((sum, v) => sum + v.stockQty, 0);
                return (
                  <div key={product.id} className="admin-card p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-[#E2E8F0]">
                      <div className="flex items-center gap-3 min-w-0">
                        <MediaThumb
                          src={product.media.frontImage}
                          alt={product.name}
                          fallbackCode={product.skuPrefix}
                          sizeClass="w-10 h-10"
                        />
                        <div className="min-w-0">
                          <Link
                            to={`/products?q=${encodeURIComponent(product.name)}`}
                            className="inline-flex items-center gap-1 text-sm font-bold text-[#111827] hover:text-[#0A84FF]"
                          >
                            {product.name}
                            <ExternalLink className="w-3 h-3" />
                          </Link>
                          <div className="font-mono text-[11px] text-[#64748B]">
                            {product.skuPrefix} · {product.category.toUpperCase()}
                          </div>
                        </div>
                      </div>
                      <span className="font-mono text-xs font-semibold text-[#111827] tabular-nums">
                        Ready: {productTotal} units
                      </span>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-2.5">
                      {matchedVariants.map((v) => {
                        const state = classifyVariantStock(v.stockQty, v.lowStockThreshold);
                        return (
                          <div
                            key={v.id}
                            className={`rounded-[10px] border p-3 flex flex-col justify-between gap-2 ${
                              state === 'oos'
                                ? 'bg-[#DC2626]/5 border-[#DC2626]/35'
                                : state === 'low'
                                  ? 'bg-[#D97706]/6 border-[#D97706]/35'
                                  : 'bg-[#F8FAFC] border-[#E2E8F0]'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-1">
                              <span className="font-mono text-xs font-bold text-[#111827]">
                                {v.size}
                              </span>
                              <StatusBadge
                                label={state === 'oos' ? 'OOS' : state === 'low' ? 'LOW' : 'OK'}
                                tone={state === 'oos' ? 'error' : state === 'low' ? 'warning' : 'success'}
                              />
                            </div>
                            <div className="flex items-baseline justify-between">
                              <span className="font-editorial text-xl font-bold text-[#111827] tabular-nums">
                                {v.stockQty}
                              </span>
                              <span className="font-mono text-[10px] text-[#64748B]">
                                min {v.lowStockThreshold}
                              </span>
                            </div>
                            {canAdjust && (
                              <button
                                type="button"
                                onClick={() =>
                                  setAdjustingRow({
                                    productId: product.id,
                                    productName: product.name,
                                    productCategory: product.category,
                                    productCollection: product.collection,
                                    productStatus: product.status,
                                    productFrontImage: product.media.frontImage,
                                    variantId: v.id,
                                    sku: v.sku,
                                    size: v.size,
                                    colorName: v.colorName,
                                    colorHex: v.colorHex,
                                    stockQty: v.stockQty,
                                    lowStockThreshold: v.lowStockThreshold,
                                    stockState: state,
                                  })
                                }
                                className="w-full py-1.5 rounded-[6px] bg-white border border-[#E2E8F0] hover:border-[#0A84FF] text-[11px] font-semibold text-[#111827] hover:text-[#0A84FF] cursor-pointer"
                              >
                                Adjust
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Stock Movement Audit Log (+ Optional Dev Size Preview) */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <SectionCard
              eyebrow="Audit Log"
              title="Stock Movement Audit Log"
              action={<History className="w-4 h-4 text-[#0A84FF]" />}
              className={usingDevFixtures ? 'lg:col-span-7' : 'lg:col-span-12'}
            >
              {stockMovements.length === 0 ? (
                <p className="text-xs text-[#64748B] py-4">
                  No stock movement audit records recorded in the current backend response.
                </p>
              ) : (
                <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
                  {stockMovements.map((m) => (
                    <div
                      key={m.id}
                      className="rounded-[8px] border border-[#E2E8F0] bg-[#F8FAFC] p-3 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="font-mono font-bold text-[#111827]">
                          {m.variantSku} <span className="font-sans font-medium text-[#64748B]">({m.size})</span>
                        </div>
                        <p className="text-[11px] text-[#111827] mt-0.5">{m.reason}</p>
                        <p className="font-mono text-[10px] text-[#64748B] mt-0.5">
                          By {m.adminName} [{m.adminRole}] · {m.timestamp}
                        </p>
                      </div>
                      <span
                        className={`px-2.5 py-1 rounded-[6px] font-mono text-[11px] font-bold shrink-0 self-start sm:self-center ${
                          m.deltaQty >= 0
                            ? 'bg-[#16A34A]/12 text-[#15803D]'
                            : 'bg-[#DC2626]/12 text-[#B91C1C]'
                        }`}
                      >
                        {m.deltaQty >= 0 ? `+${m.deltaQty}` : m.deltaQty} ({m.beforeQty} → {m.afterQty})
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </SectionCard>

            {usingDevFixtures && (
              <SectionCard
                eyebrow="DEV PREVIEW ONLY"
                title="Size Demand Telemetry"
                className="lg:col-span-5"
              >
                <div className="space-y-2.5 text-xs">
                  {SIZE_SALES_METRICS.map((row) => (
                    <div key={row.size} className="space-y-1">
                      <div className="flex items-center justify-between font-mono text-[11px]">
                        <span className={row.size === 'M' ? 'font-bold text-[#0A84FF]' : 'text-[#111827]'}>
                          Size {row.size} {row.size === 'M' ? '(Top Sample)' : ''}
                        </span>
                        <span className="text-[#64748B] tabular-nums">
                          {row.sold} units ({row.share}%)
                        </span>
                      </div>
                      <div className="h-2 bg-[#F1F5F9] rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full ${row.size === 'M' ? 'bg-[#0A84FF]' : 'bg-[#101820]'}`}
                          style={{ width: `${row.share * 3}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </SectionCard>
            )}
          </div>

          {V1_ADMIN_SCOPE.enableRestockDemand && (
            <SectionCard
              eyebrow="v1.1 Notification Backlog"
              title="Back-in-Stock Demand Queue"
            >
              <div className="space-y-2 text-xs">
                {(restockDemand?.items ?? []).map((req) => (
                  <div
                    key={req.variantId}
                    className="flex items-center justify-between p-2.5 rounded-[8px] border border-[#E2E8F0]"
                  >
                    <div>
                      <div className="font-semibold text-[#111827]">{req.productName}</div>
                      <div className="font-mono text-[10px] text-[#64748B]">
                        {req.skuPrefix} · Size {req.size}
                      </div>
                    </div>
                    <span className="font-mono font-bold text-[#111827]">
                      {req.subscriberCount} queued
                    </span>
                  </div>
                ))}
              </div>
            </SectionCard>
          )}
        </>
      )}

      <StockAdjustmentDrawer
        row={adjustingRow}
        onClose={() => setAdjustingRow(null)}
        onSubmit={async (productId, variantId, newQty, lowThreshold, reason) => {
          await adjustVariantStock(productId, variantId, newQty, lowThreshold, reason);
          setFeedback({
            tone: 'success',
            message: `Stock updated cleanly for ${adjustingRow?.sku ?? variantId} -> ${newQty} units.`,
          });
        }}
      />
    </div>
  );
}

export function InventoryPage() {
  return (
    <PermissionRequired permission="inventory:read">
      <InventoryContent />
    </PermissionRequired>
  );
}
