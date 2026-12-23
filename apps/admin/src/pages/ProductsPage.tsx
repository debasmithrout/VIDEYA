import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Archive,
  Copy,
  Edit3,
  Eye,
  LayoutGrid,
  Layers,
  List,
  PackageCheck,
  Plus,
  RefreshCw,
  Tag,
} from 'lucide-react';
import {
  EmptyState,
  PageHeader,
  PermissionRequired,
  StatCard,
  StatusBadge,
} from '@/components/common/AdminPrimitives';
import {
  ConfirmationDialog,
  FilterChipBar,
  InlineFeedback,
  MediaThumb,
  ModuleLoadingSkeleton,
  ModuleUnavailableState,
  PaginationBar,
  SearchField,
} from '@/components/common/CommercePrimitives';
import { ProductEditorDrawer } from '@/components/products/ProductEditorDrawer';
import { ProductPreviewModal } from '@/components/products/ProductPreviewModal';
import {
  PRODUCT_CATEGORIES,
  type ProductAvailabilityFilter,
  type ProductSortOption,
  computeProductMetrics,
  createEmptyProduct,
  filterAndSortProducts,
  getProductStockSummary,
} from '@/components/products/productDisplayHelpers';
import { useAdminAuth } from '@/context/AdminAuthContext';
import { useAdminStore } from '@/context/AdminStoreContext';
import { getProductReviewStatsSync } from '@/services/reviewsService';
import type { AdminProduct, GarmentCategory, ProductStatus } from '@/types/admin';
import { formatInr, formatIstShort } from '@/utils/format';

export function ProductsContent() {
  const {
    usingDevFixtures,
    loadingLiveModules,
    liveSyncError,
    refreshLiveModules,
    products,
    globalSearch,
    setGlobalSearch,
    saveProduct,
    setProductStatus,
    duplicateProduct,
  } = useAdminStore();
  const { hasPermission } = useAdminAuth();
  const canEdit = hasPermission('products:write');
  const canReadCost = hasPermission('products:cost_read');
  const canReadReviews = hasPermission('reviews:read');
  const reviewStatsByProduct = useMemo(() => getProductReviewStatsSync(), []);

  const [searchParams] = useSearchParams();
  const urlQuery = searchParams.get('q') ?? '';

  const [query, setQuery] = useState(urlQuery);
  const [categoryFilter, setCategoryFilter] = useState<'all' | GarmentCategory>('all');
  const [collectionFilter, setCollectionFilter] = useState<'all' | string>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | ProductStatus | 'pre_order'>('all');
  const [availabilityFilter, setAvailabilityFilter] = useState<ProductAvailabilityFilter>('all');
  const [minPrice, setMinPrice] = useState('');
  const [maxPrice, setMaxPrice] = useState('');
  const [sortBy, setSortBy] = useState<ProductSortOption>('updated_desc');
  const [viewMode, setViewMode] = useState<'table' | 'grid'>('table');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const [editing, setEditing] = useState<{ product: AdminProduct; isNew: boolean } | null>(null);
  const [previewProd, setPreviewProd] = useState<AdminProduct | null>(null);
  const [archiveTarget, setArchiveTarget] = useState<AdminProduct | null>(null);
  const [busyProductId, setBusyProductId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'error'; message: string } | null>(null);

  useEffect(() => {
    if (urlQuery) setQuery(urlQuery);
  }, [urlQuery]);

  const effectiveQuery = query || globalSearch;

  const collections = useMemo(
    () => Array.from(new Set(products.map((p) => p.collection).filter(Boolean))).sort(),
    [products]
  );

  const metrics = useMemo(() => computeProductMetrics(products), [products]);

  const filtered = useMemo(
    () =>
      filterAndSortProducts(products, {
        query: effectiveQuery,
        category: categoryFilter,
        collection: collectionFilter,
        status: statusFilter,
        availability: availabilityFilter,
        minPriceInr: minPrice ? Number(minPrice) : null,
        maxPriceInr: maxPrice ? Number(maxPrice) : null,
        sort: sortBy,
      }),
    [
      products,
      effectiveQuery,
      categoryFilter,
      collectionFilter,
      statusFilter,
      availabilityFilter,
      minPrice,
      maxPrice,
      sortBy,
    ]
  );

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  useEffect(() => {
    if (page > totalPages) setPage(1);
  }, [page, totalPages]);

  const paginatedProducts = useMemo(() => {
    const start = (page - 1) * pageSize;
    return filtered.slice(start, start + pageSize);
  }, [filtered, page, pageSize]);

  const hasActiveFilters =
    Boolean(effectiveQuery.trim()) ||
    categoryFilter !== 'all' ||
    collectionFilter !== 'all' ||
    statusFilter !== 'all' ||
    availabilityFilter !== 'all' ||
    Boolean(minPrice) ||
    Boolean(maxPrice) ||
    sortBy !== 'updated_desc';

  const resetFilters = () => {
    setQuery('');
    if (globalSearch) setGlobalSearch('');
    setCategoryFilter('all');
    setCollectionFilter('all');
    setStatusFilter('all');
    setAvailabilityFilter('all');
    setMinPrice('');
    setMaxPrice('');
    setSortBy('updated_desc');
    setPage(1);
  };

  const handleDuplicate = async (prod: AdminProduct) => {
    if (busyProductId) return;
    setBusyProductId(prod.id);
    setFeedback(null);
    try {
      const cp = await duplicateProduct(prod.id);
      if (cp) {
        setFeedback({ tone: 'success', message: `Duplicated as draft: ${cp.name}` });
      }
    } catch (err) {
      setFeedback({
        tone: 'error',
        message: err instanceof Error ? err.message : 'Failed to duplicate product.',
      });
    } finally {
      setBusyProductId(null);
    }
  };

  const handleToggleStatus = async (prod: AdminProduct, nextStatus: ProductStatus) => {
    if (busyProductId) return;
    setBusyProductId(prod.id);
    setFeedback(null);
    try {
      await setProductStatus(prod.id, nextStatus);
      setFeedback({
        tone: 'success',
        message: `${prod.name} updated to ${nextStatus}.`,
      });
    } catch (err) {
      setFeedback({
        tone: 'error',
        message: err instanceof Error ? err.message : 'Product status update failed.',
      });
    } finally {
      setBusyProductId(null);
    }
  };

  const handleConfirmArchive = async () => {
    if (!archiveTarget || busyProductId) return;
    setBusyProductId(archiveTarget.id);
    setFeedback(null);
    try {
      await setProductStatus(archiveTarget.id, 'archived');
      setFeedback({
        tone: 'success',
        message: `Archived "${archiveTarget.name}" from public catalog.`,
      });
      setArchiveTarget(null);
    } catch (err) {
      setFeedback({
        tone: 'error',
        message: err instanceof Error ? err.message : 'Failed to archive product.',
      });
    } finally {
      setBusyProductId(null);
    }
  };

  return (
    <div className="space-y-6 admin-enter">
      <PageHeader
        eyebrow="COMMERCE · CATALOG"
        title="Products Management"
        description="Manage product photography, pricing tiers, garment specs, variants, and publishing states."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={loadingLiveModules}
              onClick={() => void refreshLiveModules()}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-[8px] border border-[#E2E8F0] bg-white hover:bg-[#F8FAFC] text-xs font-semibold text-[#111827] disabled:opacity-60 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingLiveModules ? 'animate-spin' : ''}`} />
              Refresh
            </button>
            {canEdit && (
              <button
                type="button"
                onClick={() => setEditing({ product: createEmptyProduct(), isNew: true })}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-[8px] bg-[#0A84FF] hover:bg-[#006FE0] text-white text-xs font-semibold shadow-sm transition-colors cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                Add Product
              </button>
            )}
          </div>
        }
      />

      {!usingDevFixtures && liveSyncError && products.length > 0 && (
        <InlineFeedback
          tone="error"
          message={`Catalog sync notice: ${liveSyncError}`}
        />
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
          title="Live Catalog Unavailable"
          message={liveSyncError}
          onRetry={() => void refreshLiveModules()}
          retrying={loadingLiveModules}
        />
      ) : (
        <>
          {/* Distinct Product vs Variant KPIs */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <StatCard
              label="Catalog Products"
              value={metrics.totalProducts}
              subtext={`${metrics.publishedCount} published · ${metrics.draftCount} draft · ${metrics.archivedCount} archived`}
              tone="accent"
              icon={<PackageCheck className="w-4 h-4" />}
            />
            <StatCard
              label="Variant SKUs"
              value={metrics.totalVariants}
              subtext="Distinct size & color SKUs across catalog"
              tone="default"
              icon={<Layers className="w-4 h-4" />}
            />
            <StatCard
              label="Pre-Order Enabled"
              value={metrics.preOrderCount}
              subtext="Active pre-order catalog items"
              tone="accent"
              icon={<Tag className="w-4 h-4" />}
            />
            <StatCard
              label="Stock Attention"
              value={metrics.attentionProductsCount}
              subtext="Products with low or zero stock variants"
              tone={metrics.attentionProductsCount > 0 ? 'warning' : 'success'}
              icon={<Archive className="w-4 h-4" />}
            />
          </div>

          {/* Search & Filters */}
          <div className="admin-card p-4 space-y-3">
            <div className="flex flex-col lg:flex-row lg:items-center gap-3">
              <SearchField
                value={query}
                onChange={(val) => {
                  setQuery(val);
                  setPage(1);
                }}
                placeholder="Search title, SKU prefix, variant SKU, collection, or style tag..."
                ariaLabel="Search catalog products"
                className="flex-1"
              />

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <select
                  value={categoryFilter}
                  onChange={(e) => {
                    setCategoryFilter(e.target.value as 'all' | GarmentCategory);
                    setPage(1);
                  }}
                  aria-label="Filter by category"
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
                  value={collectionFilter}
                  onChange={(e) => {
                    setCollectionFilter(e.target.value);
                    setPage(1);
                  }}
                  aria-label="Filter by collection"
                  className="px-3 py-2 bg-white border border-[#E2E8F0] rounded-[8px] text-xs font-medium text-[#111827]"
                >
                  <option value="all">All Collections</option>
                  {collections.map((col) => (
                    <option key={col} value={col}>
                      {col}
                    </option>
                  ))}
                </select>

                <select
                  value={availabilityFilter}
                  onChange={(e) => {
                    setAvailabilityFilter(e.target.value as ProductAvailabilityFilter);
                    setPage(1);
                  }}
                  aria-label="Filter by stock availability"
                  className="px-3 py-2 bg-white border border-[#E2E8F0] rounded-[8px] text-xs font-medium text-[#111827]"
                >
                  <option value="all">All Stock States</option>
                  <option value="in_stock">Healthy Stock</option>
                  <option value="low_stock">Has Low / OOS Variant</option>
                  <option value="out_of_stock">Out of Stock (0 Units)</option>
                </select>

                <select
                  value={sortBy}
                  onChange={(e) => {
                    setSortBy(e.target.value as ProductSortOption);
                    setPage(1);
                  }}
                  aria-label="Sort products"
                  className="px-3 py-2 bg-white border border-[#E2E8F0] rounded-[8px] text-xs font-medium text-[#111827]"
                >
                  <option value="updated_desc">Recently Updated</option>
                  <option value="price_desc">Price: High to Low</option>
                  <option value="price_asc">Price: Low to High</option>
                  <option value="stock_asc">Stock: Lowest First</option>
                  <option value="name_asc">Name: A to Z</option>
                </select>
              </div>
            </div>

            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pt-1">
              <FilterChipBar<'all' | ProductStatus | 'pre_order'>
                ariaLabel="Product status filter"
                value={statusFilter}
                onChange={(next) => {
                  setStatusFilter(next);
                  setPage(1);
                }}
                options={[
                  { id: 'all', label: 'All', count: metrics.totalProducts, tone: 'default' },
                  { id: 'published', label: 'Published', count: metrics.publishedCount, tone: 'success' },
                  { id: 'draft', label: 'Draft', count: metrics.draftCount, tone: 'warning' },
                  { id: 'archived', label: 'Archived', count: metrics.archivedCount, tone: 'default' },
                  { id: 'pre_order', label: 'Pre-Order', count: metrics.preOrderCount, tone: 'accent' },
                ]}
              />

              <div className="flex flex-wrap items-center gap-2 text-xs">
                <input
                  type="number"
                  min={0}
                  value={minPrice}
                  onChange={(e) => {
                    setMinPrice(e.target.value);
                    setPage(1);
                  }}
                  placeholder="Min ₹"
                  aria-label="Minimum price INR"
                  className="w-20 px-2.5 py-1.5 bg-white border border-[#E2E8F0] rounded-[6px] font-mono text-[11px]"
                />
                <span className="text-[#94A3B8]">–</span>
                <input
                  type="number"
                  min={0}
                  value={maxPrice}
                  onChange={(e) => {
                    setMaxPrice(e.target.value);
                    setPage(1);
                  }}
                  placeholder="Max ₹"
                  aria-label="Maximum price INR"
                  className="w-20 px-2.5 py-1.5 bg-white border border-[#E2E8F0] rounded-[6px] font-mono text-[11px]"
                />

                <div className="inline-flex rounded-[8px] border border-[#E2E8F0] bg-[#F8FAFC] p-0.5">
                  <button
                    type="button"
                    onClick={() => setViewMode('table')}
                    aria-pressed={viewMode === 'table'}
                    aria-label="Table view"
                    className={`p-1.5 rounded-[6px] cursor-pointer ${
                      viewMode === 'table'
                        ? 'bg-white text-[#0A84FF] shadow-sm'
                        : 'text-[#64748B] hover:text-[#111827]'
                    }`}
                  >
                    <List className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode('grid')}
                    aria-pressed={viewMode === 'grid'}
                    aria-label="Grid view"
                    className={`p-1.5 rounded-[6px] cursor-pointer ${
                      viewMode === 'grid'
                        ? 'bg-white text-[#0A84FF] shadow-sm'
                        : 'text-[#64748B] hover:text-[#111827]'
                    }`}
                  >
                    <LayoutGrid className="w-3.5 h-3.5" />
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

          {filtered.length === 0 ? (
            <EmptyState
              title="No matching catalog products"
              message={
                products.length === 0
                  ? 'No products exist in the loaded catalog yet.'
                  : 'Try adjusting your search query, price range, availability, or status filters.'
              }
              action={
                hasActiveFilters ? (
                  <button
                    type="button"
                    onClick={resetFilters}
                    className="px-4 py-2 rounded-[8px] bg-[#0A84FF] text-white text-xs font-semibold cursor-pointer"
                  >
                    Reset Catalog Filters
                  </button>
                ) : undefined
              }
            />
          ) : (
            <div className="admin-card p-4 space-y-4">
              {/* Desktop Table Mode */}
              {viewMode === 'table' && (
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-[#E2E8F0] text-[10px] font-semibold uppercase tracking-[0.07em] text-[#64748B]">
                        <th className="py-2.5 pr-2">Product</th>
                        <th className="py-2.5 px-2">SKU</th>
                        <th className="py-2.5 px-2">Category</th>
                        <th className="py-2.5 px-2 text-right">Price</th>
                        <th className="py-2.5 px-2">Inventory</th>
                        <th className="py-2.5 px-2">Status</th>
                        <th className="py-2.5 px-2">Updated</th>
                        <th className="py-2.5 pl-2 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#F1F5F9] text-xs">
                      {paginatedProducts.map((p) => {
                        const stock = getProductStockSummary(p);
                        const rowBusy = busyProductId === p.id;
                        return (
                          <tr key={p.id} className="hover:bg-[#F8FAFC] transition-colors">
                            <td className="py-3 pr-2">
                              <div className="flex items-center gap-2.5 min-w-0">
                                <MediaThumb
                                  src={p.media.frontImage}
                                  alt={p.name}
                                  fallbackCode={p.skuPrefix}
                                  sizeClass="w-10 h-10"
                                />
                                <div className="min-w-0">
                                  <div className="font-semibold text-[#111827] truncate max-w-[165px]">
                                    {p.name}
                                  </div>
                                  <div className="text-[10px] text-[#64748B] truncate max-w-[165px]">
                                    {p.collection}
                                    {p.preOrderEnabled ? ' · Pre-Order' : ''}
                                  </div>
                                </div>
                              </div>
                            </td>
                            <td className="py-3 px-2 font-mono text-[11px] text-[#111827] whitespace-nowrap">
                              {p.skuPrefix}
                            </td>
                            <td className="py-3 px-2 uppercase text-[10px] font-medium text-[#475569] whitespace-nowrap">
                              {p.category}
                            </td>
                            <td className="py-3 px-2 text-right whitespace-nowrap">
                              <div className="font-mono font-bold text-[#111827] tabular-nums">
                                {formatInr(p.salePriceInr ?? p.regularPriceInr)}
                              </div>
                              {p.salePriceInr !== null && (
                                <div className="font-mono text-[10px] line-through text-[#94A3B8] tabular-nums">
                                  {formatInr(p.regularPriceInr)}
                                </div>
                              )}
                            </td>
                            <td className="py-3 px-2 whitespace-nowrap">
                              <div className="font-mono font-semibold text-[#111827] tabular-nums">
                                {stock.totalUnits} units
                              </div>
                              <div className="text-[10px] font-mono text-[#64748B]">
                                {stock.variantCount} SKUs
                                {stock.oosCount > 0 && (
                                  <span className="text-[#DC2626] ml-1">· {stock.oosCount} OOS</span>
                                )}
                                {stock.oosCount === 0 && stock.lowCount > 0 && (
                                  <span className="text-[#D97706] ml-1">· {stock.lowCount} Low</span>
                                )}
                              </div>
                            </td>
                            <td className="py-3 px-2 whitespace-nowrap">
                              <StatusBadge
                                label={p.status.toUpperCase()}
                                tone={
                                  p.status === 'published'
                                    ? 'success'
                                    : p.status === 'draft'
                                      ? 'warning'
                                      : 'neutral'
                                }
                              />
                            </td>
                            <td className="py-3 px-2 font-mono text-[10px] text-[#64748B] max-w-[100px] leading-tight">
                              {formatIstShort(p.updatedAt)}
                            </td>
                            <td className="py-3 pl-2 text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => setPreviewProd(p)}
                                  title="Preview Product"
                                  aria-label={`Preview ${p.name}`}
                                  className="p-1.5 rounded-[6px] border border-[#E2E8F0] bg-white hover:border-[#0A84FF] hover:text-[#0A84FF] cursor-pointer"
                                >
                                  <Eye className="w-3.5 h-3.5" />
                                </button>
                                {canEdit && (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => setEditing({ product: p, isNew: false })}
                                      title="Edit Product"
                                      aria-label={`Edit ${p.name}`}
                                      className="p-1.5 rounded-[6px] border border-[#E2E8F0] bg-white hover:border-[#0A84FF] hover:text-[#0A84FF] cursor-pointer"
                                    >
                                      <Edit3 className="w-3.5 h-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      disabled={rowBusy}
                                      onClick={() => void handleDuplicate(p)}
                                      title="Duplicate as Draft"
                                      aria-label={`Duplicate ${p.name}`}
                                      className="p-1.5 rounded-[6px] border border-[#E2E8F0] bg-white hover:border-[#0A84FF] hover:text-[#0A84FF] disabled:opacity-50 cursor-pointer"
                                    >
                                      <Copy className="w-3.5 h-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      disabled={rowBusy}
                                      onClick={() =>
                                        void handleToggleStatus(
                                          p,
                                          p.status === 'published' ? 'draft' : 'published'
                                        )
                                      }
                                      className="px-2 py-1 rounded-[6px] border border-[#E2E8F0] bg-white hover:bg-[#101820] hover:text-white font-mono text-[10px] font-semibold uppercase disabled:opacity-50 cursor-pointer"
                                    >
                                      {p.status === 'published' ? 'Unpublish' : 'Publish'}
                                    </button>
                                    {p.status !== 'archived' && (
                                      <button
                                        type="button"
                                        disabled={rowBusy}
                                        onClick={() => setArchiveTarget(p)}
                                        title="Archive Product"
                                        aria-label={`Archive ${p.name}`}
                                        className="p-1.5 rounded-[6px] border border-[#E2E8F0] bg-white hover:border-[#DC2626] hover:text-[#DC2626] disabled:opacity-50 cursor-pointer"
                                      >
                                        <Archive className="w-3.5 h-3.5" />
                                      </button>
                                    )}
                                  </>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}

              {/* Grid Mode (Desktop Grid or Mobile Always) */}
              <div
                className={
                  viewMode === 'grid'
                    ? 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4'
                    : 'md:hidden grid grid-cols-1 gap-3'
                }
              >
                {paginatedProducts.map((p) => {
                  const stock = getProductStockSummary(p);
                  const rowBusy = busyProductId === p.id;
                  return (
                    <div
                      key={p.id}
                      className="rounded-[10px] border border-[#E2E8F0] bg-[#F8FAFC] p-3.5 flex flex-col justify-between gap-3"
                    >
                      <div className="flex items-start gap-3">
                        <MediaThumb
                          src={p.media.frontImage}
                          alt={p.name}
                          fallbackCode={p.skuPrefix}
                          sizeClass="w-14 h-14"
                        />
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center justify-between gap-1">
                            <span className="font-mono text-[10px] font-semibold text-[#64748B]">
                              {p.skuPrefix}
                            </span>
                            <StatusBadge
                              label={p.status.toUpperCase()}
                              tone={
                                p.status === 'published'
                                  ? 'success'
                                  : p.status === 'draft'
                                    ? 'warning'
                                    : 'neutral'
                              }
                            />
                          </div>
                          <h3 className="text-sm font-bold text-[#111827] truncate">{p.name}</h3>
                          <p className="text-[11px] text-[#64748B] truncate">
                            {p.category.toUpperCase()} · {p.collection}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center justify-between text-xs pt-2 border-t border-[#E2E8F0]">
                        <div>
                          <span className="font-mono font-bold text-[#111827] tabular-nums">
                            {formatInr(p.salePriceInr ?? p.regularPriceInr)}
                          </span>
                          {p.salePriceInr !== null && (
                            <span className="ml-1.5 font-mono text-[10px] line-through text-[#94A3B8]">
                              {formatInr(p.regularPriceInr)}
                            </span>
                          )}
                        </div>
                        <span className="font-mono text-[11px] text-[#475569] tabular-nums">
                          {stock.totalUnits} units · {stock.variantCount} SKUs
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setPreviewProd(p)}
                          className="flex-1 inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-[6px] border border-[#E2E8F0] bg-white text-xs font-medium text-[#111827] cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          Preview
                        </button>
                        {canEdit && (
                          <>
                            <button
                              type="button"
                              onClick={() => setEditing({ product: p, isNew: false })}
                              className="flex-1 inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-[6px] bg-[#101820] text-white text-xs font-semibold cursor-pointer"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                              Edit
                            </button>
                            <button
                              type="button"
                              disabled={rowBusy}
                              onClick={() => void handleDuplicate(p)}
                              aria-label={`Duplicate ${p.name}`}
                              className="p-1.5 rounded-[6px] border border-[#E2E8F0] bg-white text-[#475569] cursor-pointer"
                            >
                              <Copy className="w-3.5 h-3.5" />
                            </button>
                            {p.status !== 'archived' && (
                              <button
                                type="button"
                                disabled={rowBusy}
                                onClick={() => setArchiveTarget(p)}
                                aria-label={`Archive ${p.name}`}
                                className="p-1.5 rounded-[6px] border border-[#E2E8F0] bg-white text-[#DC2626] cursor-pointer"
                              >
                                <Archive className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              <PaginationBar
                totalItems={filtered.length}
                page={page}
                pageSize={pageSize}
                onPageChange={setPage}
                onPageSizeChange={(sz) => {
                  setPageSize(sz);
                  setPage(1);
                }}
                scopeNote="Loaded catalog scope"
              />
            </div>
          )}
        </>
      )}

      <ProductPreviewModal
        product={previewProd}
        reviewStat={previewProd ? reviewStatsByProduct[previewProd.id] : undefined}
        canReadReviews={canReadReviews}
        onClose={() => setPreviewProd(null)}
        onEdit={
          canEdit && previewProd
            ? () => {
                const target = previewProd;
                setPreviewProd(null);
                setEditing({ product: target, isNew: false });
              }
            : undefined
        }
      />

      <ProductEditorDrawer
        editingState={editing}
        usingDevFixtures={usingDevFixtures}
        canReadCost={canReadCost}
        onClose={() => setEditing(null)}
        onSave={async (product, isNew) => {
          await saveProduct(product, isNew);
          setFeedback({
            tone: 'success',
            message: `${product.name} ${isNew ? 'created' : 'updated'} successfully.`,
          });
        }}
      />

      <ConfirmationDialog
        open={archiveTarget !== null}
        tone="danger"
        busy={Boolean(archiveTarget && busyProductId === archiveTarget.id)}
        title={`Archive "${archiveTarget?.name ?? ''}"?`}
        description="Archived products remain preserved in order history and audit logs, but are removed from public storefront catalog discovery."
        confirmLabel="Archive Product"
        onConfirm={handleConfirmArchive}
        onCancel={() => setArchiveTarget(null)}
      />
    </div>
  );
}

export function ProductsPage() {
  return (
    <PermissionRequired permission="products:read">
      <ProductsContent />
    </PermissionRequired>
  );
}
