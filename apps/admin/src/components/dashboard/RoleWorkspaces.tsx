import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  Boxes,
  Clock,
  ImageOff,
  Layers,
  Package,
  RefreshCcw,
  ShoppingBag,
  Truck,
} from 'lucide-react';
import { PageHeader, SectionCard, StatCard, StatusBadge } from '@/components/common/AdminPrimitives';
import { InventoryStatusCard } from '@/components/dashboard/InventoryStatusCard';
import { RecentOrdersCard } from '@/components/dashboard/RecentOrdersCard';
import { ShipmentStatusChart } from '@/components/dashboard/ShipmentStatusChart';
import type {
  ActivityLogEntry,
  AdminCollection,
  AdminOrder,
  AdminProduct,
  DropScheduleItem,
  ReturnExchangeRequest,
  ShipmentRecord,
} from '@/types/admin';

export interface RoleWorkspaceSharedProps {
  loading: boolean;
  usingDevFixtures: boolean;
  hasBackendError: boolean;
  errorMessage?: string | null;
  onRefresh?: () => void;
  orders: AdminOrder[];
  products: AdminProduct[];
  collections: AdminCollection[];
  drops: DropScheduleItem[];
  shipments: ShipmentRecord[];
  returns: ReturnExchangeRequest[];
  activityLogs: ActivityLogEntry[];
  pendingOrdersCount: number;
  lowStockCount: number;
  outOfStockCount: number;
  pendingReturnsCount?: number;
  allowedPaths: ReadonlySet<string>;
  canManageInventory: boolean;
  canReadFinance: boolean;
}

function QuickActionLink({ allowed, to, label, detail }: { allowed: ReadonlySet<string>; to: string; label: string; detail: string }) {
  if (!allowed.has(to)) return null;
  return (
    <Link
      to={to}
      className="group flex items-center justify-between gap-3 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3.5 hover:border-[#0A84FF] transition-colors"
    >
      <div className="min-w-0">
        <p className="text-xs font-semibold text-[#111827] group-hover:text-[#0A84FF] transition-colors">
          {label}
        </p>
        <p className="mt-0.5 text-[11px] text-[#64748B] truncate">{detail}</p>
      </div>
      <ArrowRight className="w-4 h-4 text-[#64748B] group-hover:text-[#0A84FF] shrink-0 transition-transform group-hover:translate-x-0.5" />
    </Link>
  );
}

function OfflineNotice({ errorMessage, onRefresh }: { errorMessage?: string | null; onRefresh?: () => void }) {
  if (!errorMessage) return null;
  return (
    <div
      role="alert"
      className="bg-[#DC2626]/[0.06] border border-[#DC2626]/25 rounded-[12px] p-4 flex flex-wrap items-center justify-between gap-3 text-xs"
    >
      <div className="flex items-start gap-2.5">
        <AlertTriangle className="w-4 h-4 text-[#DC2626] shrink-0 mt-0.5" />
        <div>
          <p className="font-semibold text-[#111827]">Some dashboard data is unavailable</p>
          <p className="text-[#64748B] mt-0.5">Refresh to retry the affected feeds.</p>
        </div>
      </div>
      {onRefresh && (
        <button
          type="button"
          onClick={onRefresh}
          className="px-3 py-1.5 bg-white border border-[#E2E8F0] hover:border-[#DC2626] text-[#111827] rounded-[8px] font-semibold cursor-pointer"
        >
          Retry
        </button>
      )}
    </div>
  );
}

/**
 * Dedicated MANAGER operations workspace — zero owner-only COGS/profit or staff/settings controls.
 */
export function ManagerWorkspace(props: RoleWorkspaceSharedProps) {
  const needsManifest = props.shipments.filter(
    (s) => s.dispatchStatus === 'pending_pickup' || s.deliveryStatus === 'rto'
  ).length;
  const dataReady = !props.loading && !props.hasBackendError;

  return (
    <div className="space-y-6" data-testid="workspace-manager">
      <PageHeader
        eyebrow="OPERATIONS COMMAND · MANAGER"
        title="Operations Overview"
        description="Day-to-day queue across order fulfillment, warehouse stock alerts, shipments, returns, and permitted operational analytics."
        actions={
          !props.usingDevFixtures && props.onRefresh ? (
            <button
              type="button"
              onClick={props.onRefresh}
              className="min-h-[40px] px-3.5 py-2 bg-white border border-[#E2E8F0] hover:border-[#0A84FF] text-[#111827] rounded-[10px] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCcw className="w-3.5 h-3.5" /> Refresh Ops
            </button>
          ) : null
        }
      />

      {!props.usingDevFixtures && (
        <OfflineNotice errorMessage={props.errorMessage} onRefresh={props.onRefresh} />
      )}

      <section aria-label="Manager operational KPIs" className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <StatCard
          label="Pending Orders"
          tone={props.pendingOrdersCount > 0 ? 'warning' : 'accent'}
          loading={props.loading}
          value={dataReady ? props.pendingOrdersCount : 'Awaiting API'}
          subtext="Payment pending or awaiting confirmation"
          icon={<ShoppingBag className="w-4 h-4" />}
        />
        <StatCard
          label="Low / Out-of-Stock SKUs"
          tone={props.lowStockCount + props.outOfStockCount > 0 ? 'warning' : 'success'}
          loading={props.loading}
          value={dataReady ? props.lowStockCount + props.outOfStockCount : 'Awaiting API'}
          subtext={dataReady ? `${props.outOfStockCount} out of stock` : 'Connect /api/v1/admin/products'}
          icon={<AlertTriangle className="w-4 h-4" />}
        />
        <StatCard
          label="Manifest / RTO Alerts"
          tone={needsManifest > 0 ? 'warning' : 'default'}
          loading={props.loading}
          value={dataReady ? needsManifest : 'Awaiting API'}
          subtext="Pending pickup or RTO shipments"
          icon={<Truck className="w-4 h-4" />}
        />
        <StatCard
          label="Returns Queue"
          loading={props.loading}
          value={dataReady && props.pendingReturnsCount != null ? props.pendingReturnsCount : 'Awaiting API'}
          subtext="Active exchange & return requests"
          icon={<RefreshCcw className="w-4 h-4" />}
        />
      </section>

      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        <div className="lg:col-span-8">
          <RecentOrdersCard orders={props.orders} loading={props.loading} errorMessage={props.hasBackendError ? 'Refresh to retry.' : null} />
        </div>
        <div className="lg:col-span-4">
          {props.hasBackendError ? <p role="status">Feed unavailable</p> : <InventoryStatusCard products={props.products} loading={props.loading} canManageInventory={props.canManageInventory} />}
        </div>
      </section>

      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        <div className="lg:col-span-5">
          {props.hasBackendError ? <p role="status">Feed unavailable</p> : <ShipmentStatusChart shipments={props.shipments} loading={props.loading} />}
        </div>
        <div className="lg:col-span-7">
          <SectionCard
            eyebrow="OPERATIONAL CONTROLS"
            title="Manager Shortcuts"
            className="h-full"
            action={<StatusBadge label="MANAGER Scope (No Owner Controls)" tone="accent" />}
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <QuickActionLink allowed={props.allowedPaths} to="/orders" label="Orders Management" detail="Confirm, pack & dispatch queue" />
              <QuickActionLink allowed={props.allowedPaths} to="/inventory" label="Inventory Attention" detail="Manage variant thresholds" />
              <QuickActionLink allowed={props.allowedPaths} to="/returns" label="Returns & Exchanges" detail="Review QC & reverse pickup" />
              <QuickActionLink allowed={props.allowedPaths} to="/analytics" label="Operational Analytics" detail="Permitted non-COGS reports" />
            </div>
            <p className="mt-3 text-[11px] text-[#64748B]">
              Owner-only cost margins, profit ledgers, Staff &amp; Roles, and Settings remain hidden under backend RBAC.
            </p>
          </SectionCard>
        </div>
      </section>
    </div>
  );
}

/**
 * Dedicated ORDER_STAFF fulfillment queue landing workspace.
 */
export function OrderStaffWorkspace(props: RoleWorkspaceSharedProps) {
  const awaitingPacking = props.orders.filter(
    (o) => o.orderStatus === 'confirmed' || o.orderStatus === 'payment_pending'
  ).length;
  const shippedCount = props.orders.filter((o) => o.orderStatus === 'shipped').length;
  const needsManifest = props.shipments.filter(
    (s) => s.dispatchStatus === 'pending_pickup' || s.deliveryStatus === 'rto'
  ).length;
  const dataReady = !props.loading && !props.hasBackendError;

  return (
    <div className="space-y-6" data-testid="workspace-order-staff">
      <PageHeader
        eyebrow="ORDER FULFILLMENT WORKSPACE · ORDER_STAFF"
        title="Orders & Dispatch Queue"
        description="Daily processing queue for confirmations, packing, Shiprocket manifests, tracking exceptions, and authorized return tasks."
        actions={
          !props.usingDevFixtures && props.onRefresh ? (
            <button
              type="button"
              onClick={props.onRefresh}
              className="min-h-[40px] px-3.5 py-2 bg-white border border-[#E2E8F0] hover:border-[#0A84FF] text-[#111827] rounded-[10px] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCcw className="w-3.5 h-3.5" /> Refresh Queue
            </button>
          ) : null
        }
      />

      {!props.usingDevFixtures && (
        <OfflineNotice errorMessage={props.errorMessage} onRefresh={props.onRefresh} />
      )}

      <section aria-label="Order fulfillment queue KPIs" className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <StatCard
          label="Awaiting Confirmation / Pack"
          tone={awaitingPacking > 0 ? 'warning' : 'accent'}
          loading={props.loading}
          value={dataReady ? awaitingPacking : 'Awaiting API'}
          subtext="Loaded orders awaiting payment or confirmed"
          icon={<ShoppingBag className="w-4 h-4" />}
        />
        <StatCard
          label="Active Shipments"
          loading={props.loading}
          value={dataReady ? shippedCount : 'Awaiting API'}
          subtext="Dispatched or currently in transit"
          icon={<Truck className="w-4 h-4" />}
        />
        <StatCard
          label="Manifest / RTO Attention"
          tone={needsManifest > 0 ? 'warning' : 'default'}
          loading={props.loading}
          value={dataReady ? needsManifest : 'Awaiting API'}
          subtext="Pending pickup or RTO follow-up"
          icon={<Clock className="w-4 h-4" />}
        />
        <StatCard
          label="Returns Queue"
          loading={props.loading}
          value={dataReady && props.pendingReturnsCount != null ? props.pendingReturnsCount : 'Awaiting API'}
          subtext="Authorized return & exchange requests"
          icon={<RefreshCcw className="w-4 h-4" />}
        />
      </section>

      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        <div className="lg:col-span-8">
          <RecentOrdersCard orders={props.orders} loading={props.loading} errorMessage={props.hasBackendError ? 'Refresh to retry.' : null} />
        </div>
        <div className="lg:col-span-4">
          {props.hasBackendError ? <p role="status">Feed unavailable</p> : <ShipmentStatusChart shipments={props.shipments} loading={props.loading} />}
        </div>
      </section>

      <SectionCard
        eyebrow="FULFILLMENT SHORTCUTS"
        title="Allowed Daily Operations"
        action={<StatusBadge label="ORDER_STAFF Scope" tone="accent" />}
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <QuickActionLink allowed={props.allowedPaths} to="/orders" label="Orders Queue" detail="Process, pack & confirm orders" />
          <QuickActionLink allowed={props.allowedPaths} to="/shipping" label="Shipping & Manifests" detail="AWB status & delivery tracking" />
          <QuickActionLink allowed={props.allowedPaths} to="/returns" label="Returns & Exchanges" detail="Inspect requests & reverse pickups" />
          <QuickActionLink allowed={props.allowedPaths} to="/pre-orders" label="Pre-Orders" detail="View upcoming fulfillment reservations" />
        </div>
        {props.canReadFinance && (
          <p className="mt-3 text-[11px] text-[#64748B]">
            Note: <code className="font-mono">ORDER_STAFF</code> currently holds <code className="font-mono">finance:read</code> in verified backend RBAC (<code className="font-mono">/selling-gst</code> visible). Pending Dev confirmation on whether to keep or restrict finance ledger access.
          </p>
        )}
      </SectionCard>
    </div>
  );
}

/**
 * Dedicated CONTENT_STAFF catalog, media, collections & review moderation workbench.
 */
export function ContentStaffWorkspace(props: RoleWorkspaceSharedProps) {
  const draftProducts = props.products.filter((p) => p.status === 'draft').length;
  const missingMediaProducts = props.products.filter((p) => !p.media.frontImage).length;
  const activeCollections = props.collections.filter((c) => c.published).length;
  const scheduledDrops = props.drops.filter(
    (d) => d.phase === 'upcoming' || d.phase === 'live'
  ).length;
  const dataReady = !props.loading && !props.hasBackendError;

  return (
    <div className="space-y-6" data-testid="workspace-content-staff">
      <PageHeader
        eyebrow="MERCHANDISING WORKBENCH · CONTENT_STAFF"
        title="Content, Media & Drops"
        description="Manage product copy, approved studio photography, collections, sequential drops, and verified customer review moderation."
        actions={
          !props.usingDevFixtures && props.onRefresh ? (
            <button
              type="button"
              onClick={props.onRefresh}
              className="min-h-[40px] px-3.5 py-2 bg-white border border-[#E2E8F0] hover:border-[#0A84FF] text-[#111827] rounded-[10px] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCcw className="w-3.5 h-3.5" /> Refresh Workbench
            </button>
          ) : null
        }
      />

      {!props.usingDevFixtures && (
        <OfflineNotice errorMessage={props.errorMessage} onRefresh={props.onRefresh} />
      )}

      <section aria-label="Content and merchandising KPIs" className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <StatCard
          label="Draft Products"
          tone={draftProducts > 0 ? 'warning' : 'accent'}
          loading={props.loading}
          value={dataReady ? draftProducts : 'Awaiting API'}
          subtext="Catalog items awaiting review & publish"
          icon={<Package className="w-4 h-4" />}
        />
        <StatCard
          label="Missing Primary Media"
          tone={missingMediaProducts > 0 ? 'warning' : 'success'}
          loading={props.loading}
          value={dataReady ? missingMediaProducts : 'Awaiting API'}
          subtext="Products without primary frontImage"
          icon={<ImageOff className="w-4 h-4" />}
        />
        <StatCard
          label="Published Collections"
          loading={props.loading}
          value={dataReady ? activeCollections : 'Awaiting API'}
          subtext="Editorial & category groups"
          icon={<Layers className="w-4 h-4" />}
        />
        <StatCard
          label="Upcoming / Live Drops"
          loading={props.loading}
          value={dataReady ? scheduledDrops : 'Awaiting API'}
          subtext="IST release windows"
          icon={<Clock className="w-4 h-4" />}
        />
      </section>

      <SectionCard
        eyebrow="CONTENT WORKFLOWS"
        title="Merchandising Shortcuts"
        action={<StatusBadge label="CONTENT_STAFF Scope" tone="accent" />}
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <QuickActionLink allowed={props.allowedPaths} to="/products" label="Products & Copy" detail="Edit titles, specs & media" />
          <QuickActionLink allowed={props.allowedPaths} to="/collections" label="Collections & Drops" detail="Order SKUs & release schedules" />
          <QuickActionLink allowed={props.allowedPaths} to="/reviews" label="Review Moderation" detail="Moderate & publish official replies" />
          <QuickActionLink allowed={props.allowedPaths} to="/pre-orders" label="Pre-Order Campaigns" detail="View launch reservation metadata" />
        </div>
        <p className="mt-3 text-[11px] text-[#64748B]">
          Customization Center &amp; Gemini AI Studio drafts (<code className="font-mono">CUSTOM-001..003</code>, <code className="font-mono">AI-001..009</code>) remain gated behind <code className="font-mono">V1_ADMIN_SCOPE.enableHomepageCms = false</code> until backend CMS/AI contracts ship.
        </p>
      </SectionCard>
    </div>
  );
}

/**
 * Dedicated INVENTORY_STAFF warehouse stock control & movement workspace.
 */
export function InventoryStaffWorkspace(props: RoleWorkspaceSharedProps) {
  const totalVariants = props.products.reduce((sum, p) => sum + p.variants.length, 0);
  const readyUnits = props.products.reduce(
    (sum, p) => sum + p.variants.reduce((vSum, v) => vSum + Math.max(0, v.stockQty), 0),
    0
  );
  const attentionVariants = props.products.flatMap((p) =>
    p.variants
      .filter((v) => v.stockQty <= v.lowStockThreshold)
      .map((v) => ({
        productName: p.name,
        sku: v.sku,
        size: v.size,
        color: v.colorName,
        stockQty: v.stockQty,
        threshold: v.lowStockThreshold,
      }))
  );
  const dataReady = !props.loading && !props.hasBackendError;

  return (
    <div className="space-y-6" data-testid="workspace-inventory-staff">
      <PageHeader
        eyebrow="STOCK CONTROL WORKSPACE · INVENTORY_STAFF"
        title="Warehouse Inventory & SKUs"
        description="Real-time variant availability, low-stock and out-of-stock reorder queues, stock adjustments, and inventory audit logs."
        actions={
          !props.usingDevFixtures && props.onRefresh ? (
            <button
              type="button"
              onClick={props.onRefresh}
              className="min-h-[40px] px-3.5 py-2 bg-white border border-[#E2E8F0] hover:border-[#0A84FF] text-[#111827] rounded-[10px] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCcw className="w-3.5 h-3.5" /> Refresh Stock
            </button>
          ) : null
        }
      />

      {!props.usingDevFixtures && (
        <OfflineNotice errorMessage={props.errorMessage} onRefresh={props.onRefresh} />
      )}

      <section aria-label="Inventory control KPIs" className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <StatCard
          label="Active Variant SKUs"
          tone="accent"
          loading={props.loading}
          value={dataReady ? totalVariants : 'Awaiting API'}
          subtext={dataReady ? `Across ${props.products.length} loaded products` : 'Catalog unavailable'}
          icon={<Boxes className="w-4 h-4" />}
        />
        <StatCard
          label="Low Stock SKUs"
          tone={props.lowStockCount > 0 ? 'warning' : 'success'}
          loading={props.loading}
          value={dataReady ? props.lowStockCount : 'Awaiting API'}
          subtext="Qty > 0 and <= reorder threshold"
          icon={<AlertTriangle className="w-4 h-4" />}
        />
        <StatCard
          label="Out of Stock SKUs"
          tone={props.outOfStockCount > 0 ? 'warning' : 'success'}
          loading={props.loading}
          value={dataReady ? props.outOfStockCount : 'Awaiting API'}
          subtext="Requires immediate replenishment"
          icon={<AlertTriangle className="w-4 h-4" />}
        />
        <StatCard
          label="Ready Physical Units"
          loading={props.loading}
          value={dataReady ? readyUnits.toLocaleString('en-IN') : 'Awaiting API'}
          subtext="Sum of loaded variant warehouse stock"
          icon={<Package className="w-4 h-4" />}
        />
      </section>

      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        <div className="lg:col-span-5">
          {props.hasBackendError ? <p role="status">Feed unavailable</p> : <InventoryStatusCard products={props.products} loading={props.loading} canManageInventory={props.canManageInventory} />}
        </div>
        <div className="lg:col-span-7">
          <SectionCard
            eyebrow="REORDER ATTENTION QUEUE"
            title="Low & Out-of-Stock Variants"
            className="h-full"
            action={
              <Link to="/inventory" className="text-xs font-semibold text-[#0A84FF] hover:underline">
                Manage Inventory →
              </Link>
            }
          >
            {!dataReady || attentionVariants.length === 0 ? (
              <p className="text-xs text-[#64748B]">
                {dataReady
                  ? 'No low-stock or out-of-stock variants exist in the currently loaded catalog.'
                  : 'Connect `/api/v1/admin/products` to inspect live low-stock SKUs.'}
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="border-b border-[#E2E8F0] text-[#64748B] font-mono text-[10px] uppercase">
                    <tr>
                      <th className="py-2 pr-3">Product</th>
                      <th className="py-2 pr-3">SKU</th>
                      <th className="py-2 pr-3">Variant</th>
                      <th className="py-2 text-right">Stock / Threshold</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F1F5F9]">
                    {attentionVariants.slice(0, 6).map((v) => (
                      <tr key={v.sku}>
                        <td className="py-2.5 pr-3 font-medium text-[#111827]">{v.productName}</td>
                        <td className="py-2.5 pr-3 font-mono text-[11px] text-[#64748B]">{v.sku}</td>
                        <td className="py-2.5 pr-3 text-[#475569]">{v.size} · {v.color}</td>
                        <td className="py-2.5 text-right font-mono font-semibold text-[#D97706]">
                          {v.stockQty} / {v.threshold}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </SectionCard>
        </div>
      </section>

      <SectionCard
        eyebrow="STOCK SHORTCUTS"
        title="Allowed Inventory Operations"
        action={<StatusBadge label="INVENTORY_STAFF Scope" tone="accent" />}
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <QuickActionLink allowed={props.allowedPaths} to="/inventory" label="Stock Adjustments" detail="Adjust SKU counts & view thresholds" />
          <QuickActionLink allowed={props.allowedPaths} to="/products" label="Products Catalog" detail="Read SKU specs & variant matrix" />
          <QuickActionLink allowed={props.allowedPaths} to="/pre-orders" label="Pre-Order Quotas" detail="Monitor reservation allocations" />
          <QuickActionLink allowed={props.allowedPaths} to="/activity-logs" label="Movement Logs" detail="Inspect stock audit entries" />
        </div>
        {props.canReadFinance && (
          <p className="mt-3 text-[11px] text-[#64748B]">
            Note: <code className="font-mono">INVENTORY_STAFF</code> currently holds <code className="font-mono">finance:read</code> in verified backend RBAC (<code className="font-mono">/selling-gst</code> visible). Pending Dev confirmation on whether to keep or restrict finance ledger access.
          </p>
        )}
      </SectionCard>
    </div>
  );
}
