import { createContext, ReactNode, useCallback, useContext, useMemo, useState } from 'react';
import { useAdminAuth } from '@/context/AdminAuthContext';
import {
  INITIAL_ACTIVITY_LOGS,
  INITIAL_ADMIN_PRODUCTS,
  INITIAL_COLLECTIONS,
  INITIAL_CUSTOMERS,
  INITIAL_DISCOUNTS,
  INITIAL_DROPS,
  INITIAL_HOMEPAGE_SCHEMA,
  INITIAL_ORDERS,
  INITIAL_PREORDERS,
  INITIAL_PREORDER_CUSTOMERS,
  INITIAL_RETURNS,
  INITIAL_SHIPMENTS,
  INITIAL_STAFF,
  INITIAL_STOCK_MOVEMENTS,
  INITIAL_STORE_SETTINGS,
} from '@/fixtures/adminFixtures';
import { isDevFixtureModeEnabled } from '@/services/adminApiClient';
import type {
  ActivityLogEntry,
  AdminCollection,
  AdminCustomer,
  AdminOrder,
  AdminPermission,
  AdminProduct,
  AdminRole,
  DiscountOffer,
  DropScheduleItem,
  GarmentSize,
  HomepageContentSchema,
  OrderStatus,
  PreOrderCampaign,
  PreOrderCustomerRecord,
  PreOrderStatus,
  ProductStatus,
  ReturnExchangeRequest,
  ShipmentRecord,
  StaffMember,
  StockMovementRecord,
  StoreSettings,
} from '@/types/admin';

function nowIstLabel(): string {
  return (
    new Date().toLocaleString('en-IN', {
      timeZone: 'Asia/Kolkata',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    }) + ' IST'
  );
}

interface AdminStoreContextValue {
  usingDevFixtures: boolean;
  globalSearch: string;
  setGlobalSearch: (q: string) => void;
  products: AdminProduct[];
  stockMovements: StockMovementRecord[];
  orders: AdminOrder[];
  customers: AdminCustomer[];
  preOrders: PreOrderCampaign[];
  preOrderCustomers: PreOrderCustomerRecord[];
  collections: AdminCollection[];
  drops: DropScheduleItem[];
  homepageSchema: HomepageContentSchema;
  discounts: DiscountOffer[];
  shipments: ShipmentRecord[];
  returns: ReturnExchangeRequest[];
  staff: StaffMember[];
  activityLogs: ActivityLogEntry[];
  settings: StoreSettings;

  // Actions
  saveProduct: (product: AdminProduct, isNew: boolean) => void;
  setProductStatus: (productId: string, status: ProductStatus) => void;
  duplicateProduct: (productId: string) => AdminProduct | null;
  adjustVariantStock: (
    productId: string,
    variantId: string,
    newQty: number,
    lowThreshold: number,
    reason: string
  ) => void;
  updateOrderStatus: (orderId: string, nextStatus: OrderStatus, note?: string) => void;
  savePreOrder: (campaign: PreOrderCampaign, isNew: boolean) => void;
  setPreOrderStatus: (id: string, status: PreOrderStatus) => void;
  togglePreOrderEnabled: (id: string, enabled: boolean) => void;
  saveCollection: (col: AdminCollection, isNew: boolean) => void;
  toggleCollectionPublished: (id: string, published: boolean) => void;
  saveDrop: (drop: DropScheduleItem, isNew: boolean) => void;
  saveHomepageDraft: (schema: HomepageContentSchema) => void;
  publishHomepageSchema: (schema: HomepageContentSchema) => void;
  saveDiscount: (offer: DiscountOffer, isNew: boolean) => void;
  toggleDiscountActive: (id: string, active: boolean) => void;
  updateReturnStatus: (id: string, status: ReturnExchangeRequest['status']) => void;
  updateStaffRole: (staffId: string, role: AdminRole, active: boolean) => void;
  saveSettings: (next: StoreSettings) => void;
  recordReviewAuditLog: (
    action: string,
    reviewId: string,
    beforeValue?: string,
    afterValue?: string
  ) => void;
}

const AdminStoreContext = createContext<AdminStoreContextValue | null>(null);

const EMPTY_HOMEPAGE_SCHEMA: HomepageContentSchema = {
  schemaVersion: '0.0.0',
  status: 'draft',
  lastSavedAtIst: '',
  lastPublishedAtIst: '',
  saleBanner: {
    enabled: false,
    badgeText: '',
    message: '',
    ctaLabel: '',
    ctaDestination: '',
  },
  hero: {
    backgroundImageUrl: '',
    offerBadgeText: '',
    offerHeadline: '',
    heading: '',
    description: '',
    primaryCtaLabel: '',
    primaryCtaHref: '/',
    secondaryCtaLabel: '',
    secondaryCtaHref: '/collections/all',
  },
  featuredProductIds: [],
  featuredCollectionSlugs: [],
  categoryImages: {
    tailoring: '',
    streetwear: '',
    outerwear: '',
    trousers: '',
    knitwear: '',
    dresses: '',
    accessories: '',
  },
  lookbookCampaign: {
    enabled: false,
    eyebrow: '',
    heading: '',
    subtitle: '',
  },
  dealsSectionVisible: false,
  sections: [],
};

const NEUTRAL_STORE_SETTINGS: StoreSettings = {
  storeName: 'VIDEYA',
  legalEntity: '',
  supportEmail: '',
  supportPhone: '',
  currency: 'INR',
  gstNumberPlaceholder: '',
  defaultGstPercent: 12,
  complimentaryShippingThresholdInr: 0,
  standardShippingFeeInr: 0,
  defaultLowStockThreshold: 5,
  notifyLowStockEmail: false,
  notifyNewPreOrderEmail: false,
  notifyReturnRequestEmail: false,
  homepageDraftAutoSaveNote: '',
};

export function AdminStoreProvider({ children }: { children: ReactNode }) {
  const { session, hasPermission } = useAdminAuth();
  const usingDevFixtures = import.meta.env.DEV && isDevFixtureModeEnabled();

  const [globalSearch, setGlobalSearch] = useState('');
  const [products, setProducts] = useState<AdminProduct[]>(() =>
    usingDevFixtures ? INITIAL_ADMIN_PRODUCTS : []
  );
  const [stockMovements, setStockMovements] = useState<StockMovementRecord[]>(() =>
    usingDevFixtures ? INITIAL_STOCK_MOVEMENTS : []
  );
  const [orders, setOrders] = useState<AdminOrder[]>(() =>
    usingDevFixtures ? INITIAL_ORDERS : []
  );
  const [customers] = useState<AdminCustomer[]>(() =>
    usingDevFixtures ? INITIAL_CUSTOMERS : []
  );
  const [preOrders, setPreOrders] = useState<PreOrderCampaign[]>(() =>
    usingDevFixtures ? INITIAL_PREORDERS : []
  );
  const [preOrderCustomers] = useState<PreOrderCustomerRecord[]>(() =>
    usingDevFixtures ? INITIAL_PREORDER_CUSTOMERS : []
  );
  const [collections, setCollections] = useState<AdminCollection[]>(() =>
    usingDevFixtures ? INITIAL_COLLECTIONS : []
  );
  const [drops, setDrops] = useState<DropScheduleItem[]>(() =>
    usingDevFixtures ? INITIAL_DROPS : []
  );
  const [homepageSchema, setHomepageSchema] = useState<HomepageContentSchema>(() =>
    usingDevFixtures ? INITIAL_HOMEPAGE_SCHEMA : EMPTY_HOMEPAGE_SCHEMA
  );
  const [discounts, setDiscounts] = useState<DiscountOffer[]>(() =>
    usingDevFixtures ? INITIAL_DISCOUNTS : []
  );
  const [shipments] = useState<ShipmentRecord[]>(() =>
    usingDevFixtures ? INITIAL_SHIPMENTS : []
  );
  const [returns, setReturns] = useState<ReturnExchangeRequest[]>(() =>
    usingDevFixtures ? INITIAL_RETURNS : []
  );
  const [staff, setStaff] = useState<StaffMember[]>(() =>
    usingDevFixtures ? INITIAL_STAFF : []
  );
  const [activityLogs, setActivityLogs] = useState<ActivityLogEntry[]>(() =>
    usingDevFixtures ? INITIAL_ACTIVITY_LOGS : []
  );
  const [settings, setSettings] = useState<StoreSettings>(() =>
    usingDevFixtures ? INITIAL_STORE_SETTINGS : NEUTRAL_STORE_SETTINGS
  );

  const requirePermission = useCallback(
    (perm: AdminPermission) => {
      if (!hasPermission(perm)) {
        throw new Error(`Role ${session.role} lacks permission: ${perm}`);
      }
    },
    [hasPermission, session.role]
  );

  const appendLog = useCallback(
    (
      action: string,
      resourceType: ActivityLogEntry['resourceType'],
      resourceLabel: string,
      beforeValue?: string,
      afterValue?: string
    ) => {
      const entry: ActivityLogEntry = {
        id: `log-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
        adminId: session.adminId,
        adminName: session.name,
        adminRole: session.role,
        action,
        resourceType,
        resourceLabel,
        beforeValue,
        afterValue,
        timestampIst: nowIstLabel(),
      };
      setActivityLogs((prev) => [entry, ...prev]);
    },
    [session.adminId, session.name, session.role]
  );

  const saveProduct = useCallback(
    (product: AdminProduct, isNew: boolean) => {
      requirePermission('products:write');
      const updated = { ...product, updatedAt: new Date().toISOString() };
      setProducts((prev) => {
        if (isNew) return [updated, ...prev];
        return prev.map((p) => (p.id === product.id ? updated : p));
      });
      appendLog(
        isNew ? 'Product created' : 'Product updated',
        'product',
        `${product.name} (${product.skuPrefix})`,
        isNew ? 'New draft' : undefined,
        `${product.status} · ₹${product.salePriceInr ?? product.regularPriceInr}`
      );
    },
    [appendLog, requirePermission]
  );

  const setProductStatus = useCallback(
    (productId: string, status: ProductStatus) => {
      requirePermission('products:write');
      setProducts((prev) =>
        prev.map((p) => {
          if (p.id !== productId) return p;
          appendLog('Product visibility updated', 'product', p.name, p.status, status);
          return { ...p, status, updatedAt: new Date().toISOString() };
        })
      );
    },
    [appendLog, requirePermission]
  );

  const duplicateProduct = useCallback(
    (productId: string): AdminProduct | null => {
      requirePermission('products:write');
      const source = products.find((p) => p.id === productId);
      if (!source) return null;
      const suffix = Math.floor(100 + Math.random() * 899);
      const copy: AdminProduct = {
        ...source,
        id: `prod-draft-${Date.now()}`,
        slug: `${source.slug}-copy-${suffix}`,
        skuPrefix: `${source.skuPrefix}-CP${suffix}`,
        name: `${source.name} (Copy)`,
        status: 'draft',
        variants: source.variants.map((v) => ({
          ...v,
          id: `${v.id}-cp${suffix}`,
          sku: `${source.skuPrefix}-CP${suffix}-${v.size}`,
          stockQty: 0,
        })),
        updatedAt: new Date().toISOString(),
      };
      setProducts((prev) => [copy, ...prev]);
      appendLog('Product duplicated as draft', 'product', copy.name, source.name, copy.skuPrefix);
      return copy;
    },
    [appendLog, products, requirePermission]
  );

  const adjustVariantStock = useCallback(
    (
      productId: string,
      variantId: string,
      newQty: number,
      lowThreshold: number,
      reason: string
    ) => {
      requirePermission('inventory:write');
      const safeQty = Math.max(0, Math.floor(newQty));
      const cleanReason = reason.trim();
      if (!cleanReason) {
        throw new Error('Adjustment reason is mandatory for audit attribution.');
      }

      let movement: StockMovementRecord | null = null;
      setProducts((prev) =>
        prev.map((prod) => {
          if (prod.id !== productId) return prod;
          const nextVariants = prod.variants.map((v) => {
            if (v.id !== variantId) return v;
            movement = {
              id: `mov-${Date.now()}`,
              productId: prod.id,
              productName: prod.name,
              variantSku: v.sku,
              size: v.size as GarmentSize,
              deltaQty: safeQty - v.stockQty,
              beforeQty: v.stockQty,
              afterQty: safeQty,
              reason: cleanReason,
              adminId: session.adminId,
              adminName: session.name,
              adminRole: session.role,
              timestamp: nowIstLabel(),
            };
            return { ...v, stockQty: safeQty, lowStockThreshold: Math.max(0, lowThreshold) };
          });
          return { ...prod, variants: nextVariants, updatedAt: new Date().toISOString() };
        })
      );

      if (movement) {
        const m = movement as StockMovementRecord;
        setStockMovements((prev) => [m, ...prev]);
        appendLog(
          'Stock quantity updated',
          'inventory',
          `${m.variantSku} (${m.productName})`,
          `${m.beforeQty} units`,
          `${m.afterQty} units (${m.reason})`
        );
      }
    },
    [appendLog, requirePermission, session.adminId, session.name, session.role]
  );

  const updateOrderStatus = useCallback(
    (orderId: string, nextStatus: OrderStatus, note?: string) => {
      requirePermission('orders:write');
      setOrders((prev) =>
        prev.map((ord) => {
          if (ord.id !== orderId) return ord;
          appendLog('Order status queued for API sync', 'order', `#${ord.orderNumber}`, ord.orderStatus, nextStatus);
          return {
            ...ord,
            orderStatus: nextStatus,
            shippingStatus:
              nextStatus === 'delivered'
                ? 'delivered'
                : nextStatus === 'shipped'
                  ? 'in_transit'
                  : nextStatus === 'ready_for_dispatch'
                    ? 'manifested'
                    : nextStatus === 'cancelled'
                      ? 'cancelled'
                      : ord.shippingStatus,
            timeline: [
              ...ord.timeline,
              {
                id: `ev-${Date.now()}`,
                timestampIst: nowIstLabel(),
                statusLabel: `Queued transition → ${nextStatus.replace(/_/g, ' ')}`,
                actor: session.name,
                note: note?.trim() || 'Recorded in dev adapter; awaits backend /api/v1/admin/orders/:id/status.',
              },
            ],
          };
        })
      );
    },
    [appendLog, requirePermission, session.name]
  );

  const savePreOrder = useCallback(
    (campaign: PreOrderCampaign, isNew: boolean) => {
      requirePermission('preorders:write');
      setPreOrders((prev) => (isNew ? [campaign, ...prev] : prev.map((c) => (c.id === campaign.id ? campaign : c))));
      appendLog(
        isNew ? 'Pre-order campaign created' : 'Pre-order campaign updated',
        'preorder',
        campaign.productName,
        undefined,
        `${campaign.status} · Limit ${campaign.maxQuantityLimit}`
      );
    },
    [appendLog, requirePermission]
  );

  const setPreOrderStatus = useCallback(
    (id: string, status: PreOrderStatus) => {
      requirePermission('preorders:write');
      setPreOrders((prev) =>
        prev.map((c) => {
          if (c.id !== id) return c;
          appendLog('Pre-order status changed', 'preorder', c.productName, c.status, status);
          return { ...c, status };
        })
      );
    },
    [appendLog, requirePermission]
  );

  const togglePreOrderEnabled = useCallback(
    (id: string, enabled: boolean) => {
      requirePermission('preorders:write');
      setPreOrders((prev) =>
        prev.map((c) => {
          if (c.id !== id) return c;
          appendLog('Pre-order toggled', 'preorder', c.productName, String(c.enabled), String(enabled));
          return { ...c, enabled };
        })
      );
    },
    [appendLog, requirePermission]
  );

  const saveCollection = useCallback(
    (col: AdminCollection, isNew: boolean) => {
      requirePermission('collections:write');
      setCollections((prev) => (isNew ? [col, ...prev] : prev.map((c) => (c.id === col.id ? col : c))));
      appendLog(isNew ? 'Collection created' : 'Collection updated', 'collection', col.title);
    },
    [appendLog, requirePermission]
  );

  const toggleCollectionPublished = useCallback(
    (id: string, published: boolean) => {
      requirePermission('collections:write');
      setCollections((prev) =>
        prev.map((c) => {
          if (c.id !== id) return c;
          appendLog('Collection visibility updated', 'collection', c.title, String(c.published), String(published));
          return { ...c, published };
        })
      );
    },
    [appendLog, requirePermission]
  );

  const saveDrop = useCallback(
    (drop: DropScheduleItem, isNew: boolean) => {
      requirePermission('collections:write');
      setDrops((prev) => (isNew ? [drop, ...prev] : prev.map((d) => (d.id === drop.id ? drop : d))));
      appendLog(isNew ? 'Drop scheduled' : 'Drop updated', 'collection', `${drop.code}: ${drop.title}`);
    },
    [appendLog, requirePermission]
  );

  const saveHomepageDraft = useCallback(
    (schema: HomepageContentSchema) => {
      requirePermission('homepage:write');
      const next: HomepageContentSchema = {
        ...schema,
        status: 'draft',
        lastSavedAtIst: nowIstLabel(),
      };
      setHomepageSchema(next);
      appendLog('Homepage schema saved as draft', 'homepage', `Schema v${next.schemaVersion}`, schema.status, 'draft');
    },
    [appendLog, requirePermission]
  );

  const publishHomepageSchema = useCallback(
    (schema: HomepageContentSchema) => {
      requirePermission('homepage:write');
      const now = nowIstLabel();
      const next: HomepageContentSchema = {
        ...schema,
        status: 'published',
        lastSavedAtIst: now,
        lastPublishedAtIst: now,
      };
      setHomepageSchema(next);
      appendLog('Homepage schema marked published (contract payload)', 'homepage', `Schema v${next.schemaVersion}`, schema.status, 'published');
    },
    [appendLog, requirePermission]
  );

  const saveDiscount = useCallback(
    (offer: DiscountOffer, isNew: boolean) => {
      requirePermission('discounts:write');
      setDiscounts((prev) => (isNew ? [offer, ...prev] : prev.map((d) => (d.id === offer.id ? offer : d))));
      appendLog(isNew ? 'Discount created' : 'Discount updated', 'discount', `${offer.code} (${offer.title})`);
    },
    [appendLog, requirePermission]
  );

  const toggleDiscountActive = useCallback(
    (id: string, active: boolean) => {
      requirePermission('discounts:write');
      setDiscounts((prev) =>
        prev.map((d) => {
          if (d.id !== id) return d;
          appendLog('Discount status updated', 'discount', d.code, String(d.active), String(active));
          return { ...d, active };
        })
      );
    },
    [appendLog, requirePermission]
  );

  const updateReturnStatus = useCallback(
    (id: string, status: ReturnExchangeRequest['status']) => {
      requirePermission('returns:write');
      setReturns((prev) =>
        prev.map((r) => {
          if (r.id !== id) return r;
          appendLog('Return/Exchange status updated', 'return', `${r.orderNumber} (${r.productName})`, r.status, status);
          return { ...r, status };
        })
      );
    },
    [appendLog, requirePermission]
  );

  const updateStaffRole = useCallback(
    (staffId: string, role: AdminRole, active: boolean) => {
      requirePermission('staff:write');
      setStaff((prev) =>
        prev.map((s) => {
          if (s.id !== staffId) return s;
          appendLog('Staff role/status modified', 'staff', `${s.name} (${s.email})`, `${s.role}/${s.active}`, `${role}/${active}`);
          return { ...s, role, active };
        })
      );
    },
    [appendLog, requirePermission]
  );

  const saveSettings = useCallback(
    (next: StoreSettings) => {
      requirePermission('settings:write');
      setSettings(next);
      appendLog('Store settings updated', 'settings', next.storeName);
    },
    [appendLog, requirePermission]
  );

  const recordReviewAuditLog = useCallback(
    (action: string, reviewId: string, beforeValue?: string, afterValue?: string) => {
      requirePermission('reviews:moderate');
      appendLog(action, 'review', reviewId, beforeValue, afterValue);
    },
    [appendLog, requirePermission]
  );

  const value = useMemo<AdminStoreContextValue>(
    () => ({
      usingDevFixtures,
      globalSearch,
      setGlobalSearch,
      products,
      stockMovements,
      orders,
      customers,
      preOrders,
      preOrderCustomers,
      collections,
      drops,
      homepageSchema,
      discounts,
      shipments,
      returns,
      staff,
      activityLogs,
      settings,
      saveProduct,
      setProductStatus,
      duplicateProduct,
      adjustVariantStock,
      updateOrderStatus,
      savePreOrder,
      setPreOrderStatus,
      togglePreOrderEnabled,
      saveCollection,
      toggleCollectionPublished,
      saveDrop,
      saveHomepageDraft,
      publishHomepageSchema,
      saveDiscount,
      toggleDiscountActive,
      updateReturnStatus,
      updateStaffRole,
      saveSettings,
      recordReviewAuditLog,
    }),
    [
      activityLogs,
      adjustVariantStock,
      collections,
      customers,
      discounts,
      drops,
      duplicateProduct,
      globalSearch,
      homepageSchema,
      orders,
      preOrderCustomers,
      preOrders,
      products,
      publishHomepageSchema,
      returns,
      saveCollection,
      saveDiscount,
      saveDrop,
      saveHomepageDraft,
      savePreOrder,
      saveProduct,
      saveSettings,
      setPreOrderStatus,
      setProductStatus,
      settings,
      shipments,
      staff,
      stockMovements,
      toggleCollectionPublished,
      toggleDiscountActive,
      togglePreOrderEnabled,
      updateOrderStatus,
      updateReturnStatus,
      updateStaffRole,
      recordReviewAuditLog,
      usingDevFixtures,
    ]
  );

  return <AdminStoreContext.Provider value={value}>{children}</AdminStoreContext.Provider>;
}

export function useAdminStore(): AdminStoreContextValue {
  const ctx = useContext(AdminStoreContext);
  if (!ctx) throw new Error('useAdminStore must be used inside AdminStoreProvider');
  return ctx;
}
