import { FormEvent, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  Archive,
  Copy,
  Edit3,
  Eye,
  Plus,
  Search,
  Star,
  X,
} from 'lucide-react';
import {
  EmptyState,
  PageHeader,
  PermissionRequired,
  StatusBadge,
} from '@/components/common/AdminPrimitives';
import { V1_ADMIN_SCOPE } from '@/config/v1Scope';
import { useAdminAuth } from '@/context/AdminAuthContext';
import { useAdminStore } from '@/context/AdminStoreContext';
import { attachAdminProductImage, uploadAdminSignedMedia } from '@/services/adminOperationsService';
import { getProductReviewStatsSync } from '@/services/reviewsService';
import type {
  AdminFitType,
  AdminProduct,
  AdminProductSizeChart,
  AdminProductVariant,
  AdminSizeChartRow,
  AdminSizingCategory,
  GarmentCategory,
  GarmentSize,
  ProductStatus,
} from '@/types/admin';
import { formatInr, formatIstShort } from '@/utils/format';

const CATEGORIES: GarmentCategory[] = [
  'tailoring',
  'streetwear',
  'outerwear',
  'trousers',
  'knitwear',
  'dresses',
  'accessories',
];

const V1_BACKEND_SIZES: GarmentSize[] = [
  'XXS',
  'XS',
  'S',
  'M',
  'L',
  'XL',
  'XXL',
  'XXXL',
];

const SIZES: GarmentSize[] = [
  ...V1_BACKEND_SIZES,
  '28',
  '30',
  '32',
  '34',
  '36',
  '38',
  '40',
  '42',
  '6',
  '7',
  '8',
  '9',
  '10',
  '11',
  '12',
];

const ACTIVE_SIZES: GarmentSize[] = V1_ADMIN_SCOPE.enableNumericSizes ? SIZES : V1_BACKEND_SIZES;

function inferAdminSizingCategory(category: GarmentCategory): AdminSizingCategory {
  if (category === 'trousers') return 'trousers';
  if (category === 'accessories') return 'non_sized';
  return 'tops_outerwear';
}

function ensureFitProfile(product: AdminProduct): AdminProductSizeChart {
  return (
    product.fitProfile ?? {
      sizingCategory: inferAdminSizingCategory(product.category),
      fitType: 'regular',
      fitLabel: '',
      fitGuidance: '',
      defaultUnit: 'cm',
      sizeChart: [],
    }
  );
}

function createEmptyProduct(): AdminProduct {
  const uid = `prod-draft-${Date.now()}`;
  const prefix = `VDY-NEW-${Math.floor(10 + Math.random() * 89)}`;
  return {
    id: uid,
    slug: `new-garment-${Date.now()}`,
    skuPrefix: prefix,
    name: '',
    description: '',
    brand: 'VIDEYA',
    category: 'tailoring',
    collection: 'Contemporary Tailoring',
    regularPriceInr: 12990,
    salePriceInr: null,
    costPriceInr: null,
    discountPercent: 0,
    status: 'draft',
    preOrderEnabled: false,
    media: {
      frontImage: '/images/prod-01-front.jpg',
      backImage: '/images/prod-01-alt.jpg',
      gallery: ['/images/prod-01-front.jpg'],
      videoUrl: '',
      model3DUrl: '',
    },
    specs: {
      fabric: '',
      gsm: '',
      fit: '',
      color: 'Midnight Navy',
      material: '',
      careInstructions: 'Dry clean only.',
    },
    variants: (['XS', 'S', 'M', 'L', 'XL'] as GarmentSize[]).map((sz) => ({
      id: `${prefix}-${sz}`.toLowerCase(),
      sku: `${prefix}-${sz}`,
      size: sz,
      colorName: 'Midnight Navy',
      colorHex: '#134371',
      stockQty: 0,
      lowStockThreshold: 5,
      priceOverrideInr: null,
    })),
    updatedAt: new Date().toISOString(),
  };
}

export function ProductsPage() {
  return (
    <PermissionRequired permission="products:read">
      <ProductsContent />
    </PermissionRequired>
  );
}

function ProductsContent() {
  const { hasPermission } = useAdminAuth();
  const {
    usingDevFixtures,
    products,
    globalSearch,
    saveProduct,
    setProductStatus,
    duplicateProduct,
  } = useAdminStore();
  const [uploadingMediaSlot, setUploadingMediaSlot] = useState<'front' | 'back' | null>(null);

  const canEdit = hasPermission('products:write');
  const canReadCost = hasPermission('products:cost_read');
  const canViewReviews = hasPermission('reviews:read');
  const reviewStatsByProduct = useMemo(() => getProductReviewStatsSync(), []);

  const [searchParams] = useSearchParams();
  const [localSearch, setLocalSearch] = useState(searchParams.get('q') ?? '');
  const [categoryFilter, setCategoryFilter] = useState<'all' | GarmentCategory>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | ProductStatus>('all');
  const [editing, setEditing] = useState<{ product: AdminProduct; isNew: boolean } | null>(null);
  const [previewProd, setPreviewProd] = useState<AdminProduct | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    const q = searchParams.get('q');
    if (q !== null) setLocalSearch(q);
  }, [searchParams]);

  useEffect(() => {
    if (!editing && !previewProd) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setEditing(null);
        setPreviewProd(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [editing, previewProd]);

  const filtered = useMemo(() => {
    const q = (localSearch || globalSearch).trim().toLowerCase();
    return products.filter((p) => {
      if (categoryFilter !== 'all' && p.category !== categoryFilter) return false;
      if (statusFilter !== 'all' && p.status !== statusFilter) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.skuPrefix.toLowerCase().includes(q) ||
        p.id.toLowerCase().includes(q)
      );
    });
  }, [categoryFilter, globalSearch, localSearch, products, statusFilter]);

  const handleOpenNew = () => {
    if (!canEdit) return;
    setFormError(null);
    setEditing({ product: createEmptyProduct(), isNew: true });
  };

  const handleOpenEdit = (prod: AdminProduct) => {
    setFormError(null);
    setEditing({
      product: {
        ...prod,
        media: { ...prod.media, gallery: [...prod.media.gallery] },
        specs: { ...prod.specs },
        variants: prod.variants.map((v) => ({ ...v })),
        fitProfile: prod.fitProfile
          ? {
              ...prod.fitProfile,
              sizeChart: prod.fitProfile.sizeChart.map((row) => ({ ...row })),
            }
          : undefined,
      },
      isNew: false,
    });
  };

  const handleSubmitForm = (e: FormEvent) => {
    e.preventDefault();
    if (!editing || !canEdit) return;
    const p = editing.product;

    if (!p.name.trim()) {
      setFormError('Product name is required.');
      return;
    }
    if (!p.skuPrefix.trim()) {
      setFormError('SKU prefix is required.');
      return;
    }
    if (p.regularPriceInr <= 0) {
      setFormError('Regular price must be greater than ₹0.');
      return;
    }
    if (p.salePriceInr !== null && p.salePriceInr >= p.regularPriceInr) {
      setFormError('Sale price must be strictly lower than regular price.');
      return;
    }
    if (p.variants.length === 0) {
      setFormError('At least one size variant is required.');
      return;
    }

    const computedDiscount =
      p.salePriceInr !== null && p.salePriceInr > 0 && p.regularPriceInr > 0
        ? Math.round(((p.regularPriceInr - p.salePriceInr) / p.regularPriceInr) * 100)
        : 0;

    const cleanSlug =
      p.slug.trim() ||
      p.name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '');

    saveProduct(
      { ...p, slug: cleanSlug, discountPercent: computedDiscount },
      editing.isNew
    );
    setFeedback(
      `${editing.isNew ? 'Created' : 'Updated'} "${p.name}" cleanly in local session state (live backend /api/v1/admin/products persistence pending).`
    );
    setEditing(null);
  };

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow="CATALOG MANAGEMENT"
        title="Products & Variants"
        description="Manage VIDEYA silhouettes (`prod-vdy-*`), pricing tiers, restricted COGS visibility, 3D GLB/media specifications, and size variants without altering canonical customer IDs."
        actions={
          canEdit && (
            <button
              type="button"
              onClick={handleOpenNew}
              className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#DB0D75] hover:bg-[#134371] text-white font-mono text-xs font-semibold uppercase tracking-[0.14em] rounded-sharp transition-colors cursor-pointer"
            >
              <Plus className="w-4 h-4" /> Add Product
            </button>
          )
        }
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

      {/* Search & Filters */}
      <div className="bg-white border border-[var(--border-subtle)] rounded-arch p-4 flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-2 flex-1 min-w-[220px] border border-[var(--border-subtle)] px-3 py-2 rounded-sharp">
          <Search className="w-3.5 h-3.5 text-[#134371]" />
          <input
            type="search"
            value={localSearch}
            onChange={(e) => setLocalSearch(e.target.value)}
            placeholder="Search product name, SKU prefix, or ID..."
            className="w-full text-xs bg-transparent focus:outline-none"
          />
        </div>

        <select
          aria-label="Filter by category"
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value as 'all' | GarmentCategory)}
          className="px-3 py-2 border border-[var(--border-subtle)] bg-white text-xs font-mono uppercase rounded-sharp"
        >
          <option value="all">All Categories</option>
          {CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>

        <select
          aria-label="Filter by status"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as 'all' | ProductStatus)}
          className="px-3 py-2 border border-[var(--border-subtle)] bg-white text-xs font-mono uppercase rounded-sharp"
        >
          <option value="all">All Statuses</option>
          <option value="published">Published</option>
          <option value="draft">Draft</option>
          <option value="archived">Archived</option>
        </select>
      </div>

      {/* Product Listing Table */}
      {filtered.length === 0 ? (
        <EmptyState
          title="No Products Match Filters"
          message="Adjust your search query, category filter, or status filter to inspect VIDEYA catalog items."
        />
      ) : (
        <div className="bg-white border border-[var(--border-subtle)] rounded-arch overflow-hidden card-elevation">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#134371] text-white font-mono text-[10px] uppercase tracking-[0.12em]">
                <tr>
                  <th className="py-3 px-4">Product</th>
                  <th className="py-3 px-3">SKU</th>
                  <th className="py-3 px-3">Category</th>
                  <th className="py-3 px-3">Price / Sale</th>
                  <th className="py-3 px-3">Stock</th>
                  <th className="py-3 px-3">Status</th>
                  <th className="py-3 px-3">Pre-Order</th>
                  <th className="py-3 px-3">Last Updated</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {filtered.map((p) => {
                  const totalStock = p.variants.reduce((acc, v) => acc + v.stockQty, 0);
                  const hasOos = p.variants.some((v) => v.stockQty === 0);
                  const hasLow = p.variants.some((v) => v.stockQty > 0 && v.stockQty <= v.lowStockThreshold);

                  return (
                    <tr key={p.id} className="hover:bg-[#D8E2EB]/25">
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-3 min-w-[220px]">
                          <div className="w-10 h-12 bg-[#D8E2EB]/55 border border-[var(--border-subtle)] flex items-center justify-center font-mono text-[9px] font-bold shrink-0">
                            {p.skuPrefix.split('-')[1] || 'VDY'}
                          </div>
                          <div className="min-w-0">
                            <p className="font-semibold text-[#134371] truncate">{p.name}</p>
                            <p className="font-mono text-[10px] text-[var(--ink-muted)]">{p.id}</p>
                            {canViewReviews && reviewStatsByProduct[p.id] && (
                              <Link
                                to={`/reviews?productId=${encodeURIComponent(p.id)}`}
                                className="inline-flex items-center gap-1 mt-0.5 font-mono text-[10px] text-[#DB0D75] hover:underline"
                              >
                                <Star className="w-3 h-3 fill-current" />
                                {reviewStatsByProduct[p.id].averageRating.toFixed(1)} (
                                {reviewStatsByProduct[p.id].totalReviews})
                              </Link>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-3 font-mono font-semibold">{p.skuPrefix}</td>
                      <td className="py-3 px-3 uppercase font-mono text-[10px]">{p.category}</td>
                      <td className="py-3 px-3 font-mono whitespace-nowrap">
                        {p.salePriceInr ? (
                          <div>
                            <span className="font-bold text-[#DB0D75]">{formatInr(p.salePriceInr)}</span>
                            <span className="block text-[10px] line-through text-[var(--ink-muted)]">
                              {formatInr(p.regularPriceInr)}
                            </span>
                          </div>
                        ) : (
                          <span className="font-semibold">{formatInr(p.regularPriceInr)}</span>
                        )}
                      </td>
                      <td className="py-3 px-3">
                        <div className="space-y-1">
                          <span className="font-mono text-[11px] font-semibold block">
                            {totalStock} units
                          </span>
                          <StatusBadge
                            label={hasOos ? 'HAS OOS' : hasLow ? 'LOW' : 'IN STOCK'}
                            tone={hasOos ? 'fuchsia' : hasLow ? 'navy' : 'ice'}
                          />
                        </div>
                      </td>
                      <td className="py-3 px-3">
                        <StatusBadge
                          label={p.status}
                          tone={
                            p.status === 'published'
                              ? 'navy'
                              : p.status === 'draft'
                                ? 'fuchsia'
                                : 'ice'
                          }
                        />
                      </td>
                      <td className="py-3 px-3 font-mono text-[10px] uppercase">
                        {p.preOrderEnabled ? 'ENABLED' : 'NO'}
                      </td>
                      <td className="py-3 px-3 font-mono text-[10px] text-[var(--ink-muted)] whitespace-nowrap">
                        {formatIstShort(p.updatedAt)}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setPreviewProd(p)}
                            title="Preview Product"
                            aria-label={`Preview ${p.name}`}
                            className="p-1.5 border border-[var(--border-subtle)] hover:border-[#DB0D75] rounded-sharp cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>
                          {canEdit && (
                            <>
                              <button
                                type="button"
                                onClick={() => handleOpenEdit(p)}
                                title="Edit Product"
                                aria-label={`Edit ${p.name}`}
                                className="p-1.5 border border-[var(--border-subtle)] hover:border-[#DB0D75] rounded-sharp cursor-pointer"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  const cp = duplicateProduct(p.id);
                                  if (cp) setFeedback(`Duplicated as draft: ${cp.name}`);
                                }}
                                title="Duplicate as Draft"
                                aria-label={`Duplicate ${p.name}`}
                                className="p-1.5 border border-[var(--border-subtle)] hover:border-[#DB0D75] rounded-sharp cursor-pointer"
                              >
                                <Copy className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setProductStatus(
                                    p.id,
                                    p.status === 'published' ? 'draft' : 'published'
                                  )
                                }
                                className="px-2 py-1 border border-[var(--border-subtle)] hover:bg-[#134371] hover:text-white font-mono text-[10px] uppercase rounded-sharp cursor-pointer"
                              >
                                {p.status === 'published' ? 'Unpublish' : 'Publish'}
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  const confirmed = window.confirm(
                                    `Archive "${p.name}"? Archived products are hidden from public catalog discovery.`
                                  );
                                  if (!confirmed) return;
                                  setProductStatus(p.id, 'archived');
                                }}
                                title="Archive"
                                aria-label={`Archive ${p.name}`}
                                className="p-1.5 border border-[var(--border-subtle)] hover:border-[#DB0D75] rounded-sharp cursor-pointer"
                              >
                                <Archive className="w-3.5 h-3.5" />
                              </button>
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
        </div>
      )}

      {/* Preview Modal */}
      {previewProd && (
        <div className="fixed inset-0 z-50 bg-[#134371]/60 flex items-center justify-center p-4">
          <div className="bg-white border border-[#134371] rounded-arch max-w-xl w-full p-6 space-y-4 shadow-xl">
            <div className="flex items-start justify-between">
              <div>
                <span className="eyebrow-label text-[#DB0D75] font-semibold">
                  {previewProd.category} · {previewProd.skuPrefix}
                </span>
                <h2 className="text-xl font-bold text-[#134371] uppercase mt-0.5">
                  {previewProd.name}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setPreviewProd(null)}
                aria-label="Close preview"
                className="p-1 hover:text-[#DB0D75]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-xs text-[var(--ink-secondary)] leading-relaxed">
              {previewProd.description}
            </p>
            <div className="grid grid-cols-2 gap-3 p-3.5 bg-[#D8E2EB]/40 border border-[var(--border-subtle)] rounded-sharp text-xs">
              <div>
                <span className="eyebrow-label text-[var(--ink-muted)] block">FABRIC & GSM</span>
                <strong>{previewProd.specs.fabric} ({previewProd.specs.gsm})</strong>
              </div>
              <div>
                <span className="eyebrow-label text-[var(--ink-muted)] block">FIT</span>
                <strong>{previewProd.specs.fit}</strong>
              </div>
              <div>
                <span className="eyebrow-label text-[var(--ink-muted)] block">CARE</span>
                <span>{previewProd.specs.careInstructions}</span>
              </div>
              <div>
                <span className="eyebrow-label text-[var(--ink-muted)] block">PRICING</span>
                <strong>
                  {formatInr(previewProd.salePriceInr ?? previewProd.regularPriceInr)}
                </strong>
              </div>
              <div>
                <span className="eyebrow-label text-[var(--ink-muted)] block">FIT PROFILE</span>
                <span>
                  {previewProd.fitProfile
                    ? `${previewProd.fitProfile.fitLabel || previewProd.fitProfile.sizingCategory} (${previewProd.fitProfile.sizeChart.length} size rows)`
                    : 'Not configured'}
                </span>
              </div>
            </div>

            {canViewReviews && (
              <div className="p-3.5 rounded-sharp border border-[var(--border-subtle)] bg-white space-y-2 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="eyebrow-label text-[#134371] font-semibold">
                    CUSTOMER RATINGS &amp; DISTRIBUTION
                  </span>
                  <Link
                    to={`/reviews?productId=${encodeURIComponent(previewProd.id)}`}
                    className="font-mono text-[10px] font-bold uppercase text-[#DB0D75] hover:underline"
                  >
                    Moderate Reviews →
                  </Link>
                </div>
                {reviewStatsByProduct[previewProd.id] ? (
                  <div className="space-y-1.5">
                    <p className="font-mono text-xs text-[#134371]">
                      Average:{' '}
                      <strong>
                        {reviewStatsByProduct[previewProd.id].averageRating.toFixed(1)} / 5
                      </strong>{' '}
                      ({reviewStatsByProduct[previewProd.id].totalReviews} reviews)
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {reviewStatsByProduct[previewProd.id].distribution.map((b) => (
                        <span
                          key={b.rating}
                          className="px-2 py-0.5 rounded-sharp bg-[#D8E2EB]/45 font-mono text-[10px] text-[#134371]"
                        >
                          {b.rating}★: {b.count}
                        </span>
                      ))}
                    </div>
                  </div>
                ) : (
                  <p className="text-[11px] text-[var(--ink-muted)]">
                    No customer reviews recorded for this SKU yet.
                  </p>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Product Creation / Editor Modal */}
      {editing && (
        <div className="fixed inset-0 z-50 bg-[#134371]/65 flex items-center justify-center p-4 overflow-y-auto">
          <form
            onSubmit={handleSubmitForm}
            className="bg-white border border-[#134371] rounded-arch max-w-4xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-6 shadow-2xl my-auto"
          >
            <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-3">
              <div>
                <span className="eyebrow-label text-[#DB0D75] font-semibold">
                  {editing.isNew ? 'NEW SILHOUETTE DRAFT' : `EDIT PRODUCT · ${editing.product.id}`}
                </span>
                <h2 className="text-xl font-bold text-[#134371] uppercase mt-0.5">
                  {editing.product.name || 'Create Product'}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setEditing(null)}
                aria-label="Close editor"
                className="p-1.5 hover:text-[#DB0D75]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {formError && (
              <div className="p-3 bg-[#DB0D75]/10 border border-[#DB0D75] text-[#DB0D75] text-xs font-semibold">
                {formError}
              </div>
            )}

            {/* A. Basic Info */}
            <fieldset className="space-y-3">
              <legend className="font-mono text-xs font-bold uppercase tracking-[0.14em] text-[#134371]">
                A. Basic Information
              </legend>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <label className="space-y-1">
                  <span className="font-mono text-[10px] uppercase">Product Name *</span>
                  <input
                    required
                    value={editing.product.name}
                    onChange={(e) =>
                      setEditing({
                        ...editing,
                        product: { ...editing.product, name: e.target.value },
                      })
                    }
                    className="w-full px-3 py-2 border border-[var(--border-strong)] rounded-sharp"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-mono text-[10px] uppercase">SKU Prefix *</span>
                  <input
                    required
                    value={editing.product.skuPrefix}
                    onChange={(e) =>
                      setEditing({
                        ...editing,
                        product: { ...editing.product, skuPrefix: e.target.value.toUpperCase() },
                      })
                    }
                    className="w-full px-3 py-2 border border-[var(--border-strong)] rounded-sharp font-mono"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-mono text-[10px] uppercase">Category</span>
                  <select
                    value={editing.product.category}
                    onChange={(e) =>
                      setEditing({
                        ...editing,
                        product: {
                          ...editing.product,
                          category: e.target.value as GarmentCategory,
                        },
                      })
                    }
                    className="w-full px-3 py-2 border border-[var(--border-strong)] rounded-sharp uppercase"
                  >
                    {CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="font-mono text-[10px] uppercase">Collection & Brand</span>
                  <input
                    value={editing.product.collection}
                    onChange={(e) =>
                      setEditing({
                        ...editing,
                        product: { ...editing.product, collection: e.target.value },
                      })
                    }
                    className="w-full px-3 py-2 border border-[var(--border-strong)] rounded-sharp"
                  />
                </label>
                <label className="space-y-1 sm:col-span-2">
                  <span className="font-mono text-[10px] uppercase">Style Tag (Discovery Filter)</span>
                  <input
                    placeholder="e.g. tailored, heavyweight, minimalist, transit"
                    value={editing.product.styleTag ?? ''}
                    onChange={(e) =>
                      setEditing({
                        ...editing,
                        product: { ...editing.product, styleTag: e.target.value },
                      })
                    }
                    className="w-full px-3 py-2 border border-[var(--border-strong)] rounded-sharp"
                  />
                </label>
                <label className="space-y-1 sm:col-span-2">
                  <span className="font-mono text-[10px] uppercase">Description</span>
                  <textarea
                    rows={2}
                    value={editing.product.description}
                    onChange={(e) =>
                      setEditing({
                        ...editing,
                        product: { ...editing.product, description: e.target.value },
                      })
                    }
                    className="w-full px-3 py-2 border border-[var(--border-strong)] rounded-sharp"
                  />
                </label>
              </div>
            </fieldset>

            {/* B. Pricing */}
            <fieldset className="space-y-3 pt-3 border-t border-[var(--border-subtle)]">
              <legend className="font-mono text-xs font-bold uppercase tracking-[0.14em] text-[#134371]">
                B. Pricing (INR)
              </legend>
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs">
                <label className="space-y-1">
                  <span className="font-mono text-[10px] uppercase">Regular Price *</span>
                  <input
                    type="number"
                    min={1}
                    required
                    value={editing.product.regularPriceInr}
                    onChange={(e) =>
                      setEditing({
                        ...editing,
                        product: {
                          ...editing.product,
                          regularPriceInr: Number(e.target.value) || 0,
                        },
                      })
                    }
                    className="w-full px-3 py-2 border border-[var(--border-strong)] rounded-sharp font-mono"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-mono text-[10px] uppercase">Sale Price (Optional)</span>
                  <input
                    type="number"
                    min={0}
                    value={editing.product.salePriceInr ?? ''}
                    onChange={(e) =>
                      setEditing({
                        ...editing,
                        product: {
                          ...editing.product,
                          salePriceInr: e.target.value ? Number(e.target.value) : null,
                        },
                      })
                    }
                    className="w-full px-3 py-2 border border-[var(--border-strong)] rounded-sharp font-mono"
                  />
                </label>
                {canReadCost ? (
                  <label className="space-y-1">
                    <span className="font-mono text-[10px] uppercase text-[#DB0D75] font-semibold">
                      Cost Price (COGS · Restricted)
                    </span>
                    <input
                      type="number"
                      min={0}
                      value={editing.product.costPriceInr ?? ''}
                      onChange={(e) =>
                        setEditing({
                          ...editing,
                          product: {
                            ...editing.product,
                            costPriceInr: e.target.value ? Number(e.target.value) : null,
                          },
                        })
                      }
                      className="w-full px-3 py-2 border border-[#DB0D75]/50 rounded-sharp font-mono"
                    />
                  </label>
                ) : (
                  <div className="space-y-1 opacity-75">
                    <span className="font-mono text-[10px] uppercase">Cost Price</span>
                    <div className="px-3 py-2 bg-[#D8E2EB]/40 border border-[var(--border-subtle)] rounded-sharp font-mono text-[10px]">
                      OWNER ROLE ONLY
                    </div>
                  </div>
                )}
                <label className="space-y-1">
                  <span className="font-mono text-[10px] uppercase">Publish Status</span>
                  <select
                    value={editing.product.status}
                    onChange={(e) =>
                      setEditing({
                        ...editing,
                        product: { ...editing.product, status: e.target.value as ProductStatus },
                      })
                    }
                    className="w-full px-3 py-2 border border-[var(--border-strong)] rounded-sharp uppercase font-mono"
                  >
                    <option value="draft">Draft</option>
                    <option value="published">Published</option>
                    <option value="archived">Archived</option>
                  </select>
                </label>
              </div>
            </fieldset>

            {/* C. Media & D. Specs */}
            <fieldset className="space-y-3 pt-3 border-t border-[var(--border-subtle)]">
              <legend className="font-mono text-xs font-bold uppercase tracking-[0.14em] text-[#134371]">
                C. Media & D. Garment Specifications
              </legend>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <label className="space-y-1">
                  <span className="font-mono text-[10px] uppercase flex items-center justify-between gap-2">
                    <span>Front Image URL / Cloudinary ID</span>
                    {!usingDevFixtures && (
                      <label className="underline text-[#DB0D75] cursor-pointer">
                        {uploadingMediaSlot === 'front' ? 'Uploading...' : 'Upload Signed'}
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp"
                          disabled={uploadingMediaSlot !== null}
                          onChange={async (e) => {
                            const file = e.target.files?.[0];
                            e.target.value = '';
                            if (!file || !editing) return;
                            setUploadingMediaSlot('front');
                            setFormError(null);
                            try {
                              const uploaded = await uploadAdminSignedMedia(file, 'products', 'image');
                              if (!editing.isNew) {
                                void attachAdminProductImage(editing.product.id, {
                                  publicId: uploaded.publicId,
                                  url: uploaded.secureUrl,
                                  alt: editing.product.name || file.name,
                                  isPrimary: true,
                                  variantType: 'front',
                                }).catch(() => {});
                              }
                              setEditing({
                                ...editing,
                                product: {
                                  ...editing.product,
                                  media: {
                                    ...editing.product.media,
                                    frontImage: uploaded.secureUrl,
                                  },
                                },
                              });
                            } catch (err) {
                              setFormError(
                                err instanceof Error
                                  ? err.message
                                  : 'Signed Cloudinary media upload failed.'
                              );
                            } finally {
                              setUploadingMediaSlot(null);
                            }
                          }}
                          className="sr-only"
                        />
                      </label>
                    )}
                  </span>
                  <input
                    value={editing.product.media.frontImage}
                    onChange={(e) =>
                      setEditing({
                        ...editing,
                        product: {
                          ...editing.product,
                          media: { ...editing.product.media, frontImage: e.target.value },
                        },
                      })
                    }
                    className="w-full px-3 py-2 border border-[var(--border-strong)] rounded-sharp font-mono"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-mono text-[10px] uppercase flex items-center justify-between gap-2">
                    <span>Back Image URL / Cloudinary ID</span>
                    {!usingDevFixtures && (
                      <label className="underline text-[#DB0D75] cursor-pointer">
                        {uploadingMediaSlot === 'back' ? 'Uploading...' : 'Upload Signed'}
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp"
                          disabled={uploadingMediaSlot !== null}
                          onChange={async (e) => {
                            const file = e.target.files?.[0];
                            e.target.value = '';
                            if (!file || !editing) return;
                            setUploadingMediaSlot('back');
                            setFormError(null);
                            try {
                              const uploaded = await uploadAdminSignedMedia(file, 'products', 'image');
                              if (!editing.isNew) {
                                void attachAdminProductImage(editing.product.id, {
                                  publicId: uploaded.publicId,
                                  url: uploaded.secureUrl,
                                  alt: `${editing.product.name || file.name} back`,
                                  isPrimary: false,
                                  variantType: 'back',
                                }).catch(() => {});
                              }
                              setEditing({
                                ...editing,
                                product: {
                                  ...editing.product,
                                  media: {
                                    ...editing.product.media,
                                    backImage: uploaded.secureUrl,
                                  },
                                },
                              });
                            } catch (err) {
                              setFormError(
                                err instanceof Error
                                  ? err.message
                                  : 'Signed Cloudinary media upload failed.'
                              );
                            } finally {
                              setUploadingMediaSlot(null);
                            }
                          }}
                          className="sr-only"
                        />
                      </label>
                    )}
                  </span>
                  <input
                    value={editing.product.media.backImage}
                    onChange={(e) =>
                      setEditing({
                        ...editing,
                        product: {
                          ...editing.product,
                          media: { ...editing.product.media, backImage: e.target.value },
                        },
                      })
                    }
                    className="w-full px-3 py-2 border border-[var(--border-strong)] rounded-sharp font-mono"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-mono text-[10px] uppercase">Video URL (Optional)</span>
                  <input
                    value={editing.product.media.videoUrl ?? ''}
                    onChange={(e) =>
                      setEditing({
                        ...editing,
                        product: {
                          ...editing.product,
                          media: { ...editing.product.media, videoUrl: e.target.value },
                        },
                      })
                    }
                    placeholder="https://res.cloudinary.com/.../video.mp4"
                    className="w-full px-3 py-2 border border-[var(--border-strong)] rounded-sharp font-mono"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-mono text-[10px] uppercase">3D GLB/GLTF Model URL (Optional)</span>
                  <input
                    value={editing.product.media.model3DUrl ?? ''}
                    onChange={(e) =>
                      setEditing({
                        ...editing,
                        product: {
                          ...editing.product,
                          media: { ...editing.product.media, model3DUrl: e.target.value },
                        },
                      })
                    }
                    placeholder="/models/garment.glb"
                    className="w-full px-3 py-2 border border-[var(--border-strong)] rounded-sharp font-mono"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-mono text-[10px] uppercase">Fabric</span>
                  <input
                    value={editing.product.specs.fabric}
                    onChange={(e) =>
                      setEditing({
                        ...editing,
                        product: {
                          ...editing.product,
                          specs: { ...editing.product.specs, fabric: e.target.value },
                        },
                      })
                    }
                    className="w-full px-3 py-2 border border-[var(--border-strong)] rounded-sharp"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-mono text-[10px] uppercase">GSM Weight</span>
                  <input
                    value={editing.product.specs.gsm}
                    onChange={(e) =>
                      setEditing({
                        ...editing,
                        product: {
                          ...editing.product,
                          specs: { ...editing.product.specs, gsm: e.target.value },
                        },
                      })
                    }
                    className="w-full px-3 py-2 border border-[var(--border-strong)] rounded-sharp"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-mono text-[10px] uppercase">Fit & Cut</span>
                  <input
                    value={editing.product.specs.fit}
                    onChange={(e) =>
                      setEditing({
                        ...editing,
                        product: {
                          ...editing.product,
                          specs: { ...editing.product.specs, fit: e.target.value },
                        },
                      })
                    }
                    className="w-full px-3 py-2 border border-[var(--border-strong)] rounded-sharp"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-mono text-[10px] uppercase">Care Instructions</span>
                  <input
                    value={editing.product.specs.careInstructions}
                    onChange={(e) =>
                      setEditing({
                        ...editing,
                        product: {
                          ...editing.product,
                          specs: { ...editing.product.specs, careInstructions: e.target.value },
                        },
                      })
                    }
                    className="w-full px-3 py-2 border border-[var(--border-strong)] rounded-sharp"
                  />
                </label>
              </div>
            </fieldset>

            {/* E. Size Variants */}
            <fieldset className="space-y-3 pt-3 border-t border-[var(--border-subtle)]">
              <div className="flex items-center justify-between">
                <legend className="font-mono text-xs font-bold uppercase tracking-[0.14em] text-[#134371]">
                  E. Variants (Size × Color × SKU × Stock)
                </legend>
                <button
                  type="button"
                  onClick={() => {
                    const nextSize =
                      ACTIVE_SIZES.find((s) => !editing.product.variants.some((v) => v.size === s)) ?? 'M';
                    const newVariant: AdminProductVariant = {
                      id: `${editing.product.skuPrefix}-${nextSize}-${Date.now()}`.toLowerCase(),
                      sku: `${editing.product.skuPrefix}-${nextSize}`,
                      size: nextSize,
                      colorName: editing.product.specs.color || 'Midnight Navy',
                      colorHex: '#134371',
                      stockQty: 0,
                      lowStockThreshold: 5,
                      priceOverrideInr: null,
                    };
                    setEditing({
                      ...editing,
                      product: {
                        ...editing.product,
                        variants: [...editing.product.variants, newVariant],
                      },
                    });
                  }}
                  className="px-2.5 py-1 bg-[#D8E2EB] hover:bg-[#134371] hover:text-white font-mono text-[10px] font-semibold uppercase rounded-sharp cursor-pointer"
                >
                  + Add Size Row
                </button>
              </div>
              <div className="space-y-2">
                {editing.product.variants.map((v, idx) => (
                  <div
                    key={v.id}
                    className="grid grid-cols-12 gap-2 items-center text-xs bg-[#D8E2EB]/25 p-2 rounded-sharp"
                  >
                    <select
                      value={v.size}
                      onChange={(e) => {
                        const next = [...editing.product.variants];
                        next[idx] = { ...v, size: e.target.value as GarmentSize };
                        setEditing({ ...editing, product: { ...editing.product, variants: next } });
                      }}
                      className="col-span-2 px-2 py-1.5 border border-[var(--border-subtle)] bg-white font-mono"
                    >
                      {!ACTIVE_SIZES.includes(v.size) && (
                        <option value={v.size} disabled>
                          {v.size} (v1.1 numeric)
                        </option>
                      )}
                      {ACTIVE_SIZES.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>
                    <input
                      value={v.colorName}
                      onChange={(e) => {
                        const next = [...editing.product.variants];
                        next[idx] = { ...v, colorName: e.target.value };
                        setEditing({ ...editing, product: { ...editing.product, variants: next } });
                      }}
                      placeholder="Color"
                      className="col-span-3 px-2 py-1.5 border border-[var(--border-subtle)] bg-white"
                    />
                    <input
                      value={v.sku}
                      onChange={(e) => {
                        const next = [...editing.product.variants];
                        next[idx] = { ...v, sku: e.target.value };
                        setEditing({ ...editing, product: { ...editing.product, variants: next } });
                      }}
                      placeholder="Variant SKU"
                      className="col-span-4 px-2 py-1.5 border border-[var(--border-subtle)] bg-white font-mono"
                    />
                    <input
                      type="number"
                      min={0}
                      value={v.stockQty}
                      onChange={(e) => {
                        const next = [...editing.product.variants];
                        next[idx] = { ...v, stockQty: Math.max(0, Number(e.target.value) || 0) };
                        setEditing({ ...editing, product: { ...editing.product, variants: next } });
                      }}
                      className="col-span-2 px-2 py-1.5 border border-[var(--border-subtle)] bg-white font-mono"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const next = editing.product.variants.filter((_, i) => i !== idx);
                        setEditing({ ...editing, product: { ...editing.product, variants: next } });
                      }}
                      aria-label="Remove variant"
                      className="col-span-1 text-[#DB0D75] font-mono font-bold text-center"
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>
            </fieldset>

            {/* F. Size Chart & Fit Guidance (Client Fit Assistant Preparation) */}
            <fieldset className="space-y-3 pt-3 border-t border-[var(--border-subtle)]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <legend className="font-mono text-xs font-bold uppercase tracking-[0.14em] text-[#134371]">
                    F. Size Chart &amp; Fit Guidance (Optional)
                  </legend>
                  <p className="text-[11px] text-[var(--ink-muted)] mt-0.5">
                    Structured fit fields for customer size chart &amp; Fit Assistant (canonical cm values; backend product API persistence pending).
                  </p>
                </div>
                {ensureFitProfile(editing.product).sizingCategory !== 'non_sized' && (
                  <button
                    type="button"
                    onClick={() => {
                      const profile = ensureFitProfile(editing.product);
                      const variantSizes = Array.from(
                        new Set(editing.product.variants.map((v) => v.size))
                      );
                      const existingSet = new Set(profile.sizeChart.map((r) => r.size));
                      const nextSize =
                        variantSizes.find((sz) => !existingSet.has(sz)) ??
                        variantSizes[0] ??
                        'M';
                      const newRow: AdminSizeChartRow = { size: nextSize };
                      setEditing({
                        ...editing,
                        product: {
                          ...editing.product,
                          fitProfile: {
                            ...profile,
                            sizeChart: [...profile.sizeChart, newRow],
                          },
                        },
                      });
                    }}
                    className="px-2.5 py-1 bg-[#D8E2EB] hover:bg-[#134371] hover:text-white font-mono text-[10px] font-semibold uppercase rounded-sharp cursor-pointer"
                  >
                    + Add Measurement Row
                  </button>
                )}
              </div>

              {(() => {
                const profile = ensureFitProfile(editing.product);
                return (
                  <div className="space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                      <label className="space-y-1">
                        <span className="font-mono text-[10px] uppercase">Sizing Category</span>
                        <select
                          value={profile.sizingCategory}
                          onChange={(e) =>
                            setEditing({
                              ...editing,
                              product: {
                                ...editing.product,
                                fitProfile: {
                                  ...profile,
                                  sizingCategory: e.target.value as AdminSizingCategory,
                                },
                              },
                            })
                          }
                          className="w-full px-3 py-2 border border-[var(--border-strong)] rounded-sharp font-mono"
                        >
                          <option value="tops_outerwear">Tops / Tailoring / Outerwear</option>
                          <option value="trousers">Pants &amp; Trousers</option>
                          <option value="footwear">Footwear (6–12)</option>
                          <option value="non_sized">Non-Sized Accessory</option>
                        </select>
                      </label>

                      <label className="space-y-1">
                        <span className="font-mono text-[10px] uppercase">Fit Classification</span>
                        <select
                          value={profile.fitType ?? 'regular'}
                          onChange={(e) =>
                            setEditing({
                              ...editing,
                              product: {
                                ...editing.product,
                                fitProfile: {
                                  ...profile,
                                  fitType: e.target.value as AdminFitType,
                                },
                              },
                            })
                          }
                          className="w-full px-3 py-2 border border-[var(--border-strong)] rounded-sharp"
                        >
                          <option value="tailored">Tailored Fit</option>
                          <option value="regular">Regular Fit</option>
                          <option value="slim">Slim Fit</option>
                          <option value="relaxed">Relaxed Fit</option>
                          <option value="oversized">Oversized Fit</option>
                          <option value="true_to_size">True to Size</option>
                          <option value="runs_small">Runs Small</option>
                          <option value="runs_large">Runs Large</option>
                        </select>
                      </label>

                      <label className="space-y-1">
                        <span className="font-mono text-[10px] uppercase">Default Display Unit</span>
                        <select
                          value={profile.defaultUnit}
                          onChange={(e) =>
                            setEditing({
                              ...editing,
                              product: {
                                ...editing.product,
                                fitProfile: {
                                  ...profile,
                                  defaultUnit: e.target.value as 'cm' | 'in',
                                },
                              },
                            })
                          }
                          className="w-full px-3 py-2 border border-[var(--border-strong)] rounded-sharp font-mono uppercase"
                        >
                          <option value="cm">Centimetres (cm)</option>
                          <option value="in">Inches (in)</option>
                        </select>
                      </label>

                      <label className="space-y-1">
                        <span className="font-mono text-[10px] uppercase">Fit Label (Customer-Facing)</span>
                        <input
                          value={profile.fitLabel ?? ''}
                          onChange={(e) =>
                            setEditing({
                              ...editing,
                              product: {
                                ...editing.product,
                                fitProfile: { ...profile, fitLabel: e.target.value },
                              },
                            })
                          }
                          placeholder="e.g. Architectural Tailored Fit"
                          className="w-full px-3 py-2 border border-[var(--border-strong)] rounded-sharp"
                        />
                      </label>

                      <label className="space-y-1 sm:col-span-2">
                        <span className="font-mono text-[10px] uppercase">Fit Guidance Note</span>
                        <input
                          value={profile.fitGuidance ?? ''}
                          onChange={(e) =>
                            setEditing({
                              ...editing,
                              product: {
                                ...editing.product,
                                fitProfile: { ...profile, fitGuidance: e.target.value },
                              },
                            })
                          }
                          placeholder="e.g. Engineered to layer over midweight knitwear; take usual size."
                          className="w-full px-3 py-2 border border-[var(--border-strong)] rounded-sharp"
                        />
                      </label>
                    </div>

                    {profile.sizeChart.length > 0 && (
                      <div className="space-y-2">
                        {profile.sizeChart.map((row, rIdx) => (
                          <div
                            key={`${row.size}-${rIdx}`}
                            className="grid grid-cols-12 gap-2 items-center text-xs bg-[#D8E2EB]/20 p-2 rounded-sharp"
                          >
                            <select
                              value={row.size}
                              onChange={(e) => {
                                const nextRows = [...profile.sizeChart];
                                nextRows[rIdx] = { ...row, size: e.target.value };
                                setEditing({
                                  ...editing,
                                  product: {
                                    ...editing.product,
                                    fitProfile: { ...profile, sizeChart: nextRows },
                                  },
                                });
                              }}
                              className="col-span-2 px-2 py-1.5 border border-[var(--border-subtle)] bg-white font-mono"
                            >
                              {!ACTIVE_SIZES.includes(row.size as GarmentSize) && (
                                <option value={row.size} disabled>
                                  {row.size} (v1.1)
                                </option>
                              )}
                              {ACTIVE_SIZES.map((s) => (
                                <option key={s} value={s}>
                                  {s}
                                </option>
                              ))}
                            </select>

                            {profile.sizingCategory === 'tops_outerwear' && (
                              <>
                                <input
                                  type="number"
                                  placeholder="Chest Min cm"
                                  value={row.chestMinCm ?? ''}
                                  onChange={(e) => {
                                    const nextRows = [...profile.sizeChart];
                                    nextRows[rIdx] = {
                                      ...row,
                                      chestMinCm: e.target.value ? Number(e.target.value) : undefined,
                                    };
                                    setEditing({
                                      ...editing,
                                      product: {
                                        ...editing.product,
                                        fitProfile: { ...profile, sizeChart: nextRows },
                                      },
                                    });
                                  }}
                                  className="col-span-3 px-2 py-1.5 border border-[var(--border-subtle)] bg-white font-mono"
                                />
                                <input
                                  type="number"
                                  placeholder="Chest Max cm"
                                  value={row.chestMaxCm ?? ''}
                                  onChange={(e) => {
                                    const nextRows = [...profile.sizeChart];
                                    nextRows[rIdx] = {
                                      ...row,
                                      chestMaxCm: e.target.value ? Number(e.target.value) : undefined,
                                    };
                                    setEditing({
                                      ...editing,
                                      product: {
                                        ...editing.product,
                                        fitProfile: { ...profile, sizeChart: nextRows },
                                      },
                                    });
                                  }}
                                  className="col-span-3 px-2 py-1.5 border border-[var(--border-subtle)] bg-white font-mono"
                                />
                                <input
                                  type="number"
                                  placeholder="Length cm"
                                  value={row.lengthCm ?? ''}
                                  onChange={(e) => {
                                    const nextRows = [...profile.sizeChart];
                                    nextRows[rIdx] = {
                                      ...row,
                                      lengthCm: e.target.value ? Number(e.target.value) : undefined,
                                    };
                                    setEditing({
                                      ...editing,
                                      product: {
                                        ...editing.product,
                                        fitProfile: { ...profile, sizeChart: nextRows },
                                      },
                                    });
                                  }}
                                  className="col-span-3 px-2 py-1.5 border border-[var(--border-subtle)] bg-white font-mono"
                                />
                                <input
                                  type="number"
                                  placeholder="Garment Chest cm"
                                  value={row.garmentChestCm ?? ''}
                                  onChange={(e) => {
                                    const nextRows = [...profile.sizeChart];
                                    nextRows[rIdx] = {
                                      ...row,
                                      garmentChestCm: e.target.value
                                        ? Number(e.target.value)
                                        : undefined,
                                    };
                                    setEditing({
                                      ...editing,
                                      product: {
                                        ...editing.product,
                                        fitProfile: { ...profile, sizeChart: nextRows },
                                      },
                                    });
                                  }}
                                  className="col-span-5 px-2 py-1.5 border border-[var(--border-subtle)] bg-white font-mono"
                                />
                                <input
                                  type="number"
                                  placeholder="Shoulder cm"
                                  value={row.shoulderCm ?? ''}
                                  onChange={(e) => {
                                    const nextRows = [...profile.sizeChart];
                                    nextRows[rIdx] = {
                                      ...row,
                                      shoulderCm: e.target.value ? Number(e.target.value) : undefined,
                                    };
                                    setEditing({
                                      ...editing,
                                      product: {
                                        ...editing.product,
                                        fitProfile: { ...profile, sizeChart: nextRows },
                                      },
                                    });
                                  }}
                                  className="col-span-5 px-2 py-1.5 border border-[var(--border-subtle)] bg-white font-mono"
                                />
                              </>
                            )}

                            {profile.sizingCategory === 'trousers' && (
                              <>
                                <input
                                  type="number"
                                  placeholder="Waist Min cm"
                                  value={row.waistMinCm ?? ''}
                                  onChange={(e) => {
                                    const nextRows = [...profile.sizeChart];
                                    nextRows[rIdx] = {
                                      ...row,
                                      waistMinCm: e.target.value ? Number(e.target.value) : undefined,
                                    };
                                    setEditing({
                                      ...editing,
                                      product: {
                                        ...editing.product,
                                        fitProfile: { ...profile, sizeChart: nextRows },
                                      },
                                    });
                                  }}
                                  className="col-span-3 px-2 py-1.5 border border-[var(--border-subtle)] bg-white font-mono"
                                />
                                <input
                                  type="number"
                                  placeholder="Waist Max cm"
                                  value={row.waistMaxCm ?? ''}
                                  onChange={(e) => {
                                    const nextRows = [...profile.sizeChart];
                                    nextRows[rIdx] = {
                                      ...row,
                                      waistMaxCm: e.target.value ? Number(e.target.value) : undefined,
                                    };
                                    setEditing({
                                      ...editing,
                                      product: {
                                        ...editing.product,
                                        fitProfile: { ...profile, sizeChart: nextRows },
                                      },
                                    });
                                  }}
                                  className="col-span-3 px-2 py-1.5 border border-[var(--border-subtle)] bg-white font-mono"
                                />
                                <input
                                  type="number"
                                  placeholder="Inseam cm"
                                  value={row.inseamCm ?? ''}
                                  onChange={(e) => {
                                    const nextRows = [...profile.sizeChart];
                                    nextRows[rIdx] = {
                                      ...row,
                                      inseamCm: e.target.value ? Number(e.target.value) : undefined,
                                    };
                                    setEditing({
                                      ...editing,
                                      product: {
                                        ...editing.product,
                                        fitProfile: { ...profile, sizeChart: nextRows },
                                      },
                                    });
                                  }}
                                  className="col-span-3 px-2 py-1.5 border border-[var(--border-subtle)] bg-white font-mono"
                                />
                              </>
                            )}

                            {profile.sizingCategory === 'footwear' && (
                              <>
                                <input
                                  type="number"
                                  step="0.1"
                                  placeholder="Foot Length cm"
                                  value={row.footLengthCm ?? ''}
                                  onChange={(e) => {
                                    const nextRows = [...profile.sizeChart];
                                    nextRows[rIdx] = {
                                      ...row,
                                      footLengthCm: e.target.value ? Number(e.target.value) : undefined,
                                    };
                                    setEditing({
                                      ...editing,
                                      product: {
                                        ...editing.product,
                                        fitProfile: { ...profile, sizeChart: nextRows },
                                      },
                                    });
                                  }}
                                  className="col-span-5 px-2 py-1.5 border border-[var(--border-subtle)] bg-white font-mono"
                                />
                                <input
                                  type="text"
                                  placeholder="EU Equiv (e.g. 42)"
                                  value={row.euEquivalent ?? ''}
                                  onChange={(e) => {
                                    const nextRows = [...profile.sizeChart];
                                    nextRows[rIdx] = {
                                      ...row,
                                      euEquivalent: e.target.value,
                                    };
                                    setEditing({
                                      ...editing,
                                      product: {
                                        ...editing.product,
                                        fitProfile: { ...profile, sizeChart: nextRows },
                                      },
                                    });
                                  }}
                                  className="col-span-4 px-2 py-1.5 border border-[var(--border-subtle)] bg-white font-mono"
                                />
                              </>
                            )}

                            <button
                              type="button"
                              onClick={() => {
                                const nextRows = profile.sizeChart.filter((_, i) => i !== rIdx);
                                setEditing({
                                  ...editing,
                                  product: {
                                    ...editing.product,
                                    fitProfile: { ...profile, sizeChart: nextRows },
                                  },
                                });
                              }}
                              aria-label="Remove measurement row"
                              className="col-span-1 text-[#DB0D75] font-mono font-bold text-center cursor-pointer"
                            >
                              ×
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })()}
            </fieldset>

            <div className="pt-4 border-t border-[var(--border-subtle)] flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="px-4 py-2 border border-[var(--border-strong)] font-mono text-xs uppercase rounded-sharp cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-5 py-2.5 bg-[#DB0D75] hover:bg-[#134371] text-white font-mono text-xs font-semibold uppercase tracking-[0.14em] rounded-sharp transition-colors cursor-pointer"
              >
                Save Product
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
