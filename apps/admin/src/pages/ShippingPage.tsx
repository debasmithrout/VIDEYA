import { useMemo, useState } from 'react';
import { RefreshCcw } from 'lucide-react';
import {
  PageHeader,
  PermissionRequired,
} from '@/components/common/AdminPrimitives';
import {
  ConfirmationDialog,
  FilterChipBar,
  InlineFeedback,
  ModuleLoadingSkeleton,
  ModuleUnavailableState,
  SearchField,
} from '@/components/common/CommercePrimitives';
import { ShipmentAttentionQueue } from '@/components/shipping/ShipmentAttentionQueue';
import { ShipmentDetailDrawer } from '@/components/shipping/ShipmentDetailDrawer';
import { ShipmentDirectoryTable } from '@/components/shipping/ShipmentDirectoryTable';
import { ShippingCharts } from '@/components/shipping/ShippingCharts';
import { ShippingKpiCards } from '@/components/shipping/ShippingKpiCards';
import {
  buildShippingChartsData,
  computeShippingOverview,
  filterAndSortShipments,
  type ShipmentQuickChip,
  type ShipmentSortOption,
} from '@/components/shipping/shippingDisplayHelpers';
import { useAdminAuth } from '@/context/AdminAuthContext';
import { useAdminStore } from '@/context/AdminStoreContext';
import type { ShipmentRecord } from '@/types/admin';

export function ShippingPage() {
  return (
    <PermissionRequired permission="shipping:read">
      <ShippingManagementContent />
    </PermissionRequired>
  );
}

export function ShippingManagementContent() {
  const { hasPermission } = useAdminAuth();
  const {
    shipments,
    orders,
    loadingLiveModules,
    liveSyncError,
    usingDevFixtures,
    manifestShipment,
    issueDeliveryOtp,
    refreshLiveModules,
  } = useAdminStore();

  const canReadOrders = hasPermission('orders:read');
  const canReadReturns = hasPermission('returns:read');
  const canWriteShipping = hasPermission('shipping:write');
  const canIssueOtp = hasPermission('orders:write');

  const [query, setQuery] = useState('');
  const [chip, setChip] = useState<ShipmentQuickChip>('all');
  const [dispatchStatus, setDispatchStatus] = useState<
    'all' | ShipmentRecord['dispatchStatus']
  >('all');
  const [deliveryStatus, setDeliveryStatus] = useState<
    'all' | ShipmentRecord['deliveryStatus']
  >('all');
  const [courier, setCourier] = useState('all');
  const [sort, setSort] = useState<ShipmentSortOption>('newest');

  const [selectedShipmentId, setSelectedShipmentId] = useState<string | null>(null);
  const [pendingManifestShipment, setPendingManifestShipment] =
    useState<ShipmentRecord | null>(null);
  const [manifestBusy, setManifestBusy] = useState(false);
  const [feedback, setFeedback] = useState<{
    tone: 'success' | 'error';
    message: string;
  } | null>(null);

  const metrics = useMemo(() => computeShippingOverview(shipments), [shipments]);
  const charts = useMemo(() => buildShippingChartsData(shipments), [shipments]);

  const courierOptions = useMemo(() => {
    const names = Array.from(
      new Set(
        shipments.map((s) => (s.courierName ?? '').trim() || 'Unassigned Courier')
      )
    );
    return names.sort((a, b) => a.localeCompare(b));
  }, [shipments]);

  const filteredShipments = useMemo(
    () =>
      filterAndSortShipments(shipments, {
        query,
        chip,
        dispatchStatus,
        deliveryStatus,
        courier,
        sort,
      }),
    [chip, courier, deliveryStatus, dispatchStatus, query, shipments, sort]
  );

  const selectedShipment = useMemo(
    () => shipments.find((s) => s.id === selectedShipmentId) ?? null,
    [selectedShipmentId, shipments]
  );

  const linkedOrder = useMemo(() => {
    if (!selectedShipment) return undefined;
    return orders.find(
      (o) =>
        o.id === selectedShipment.orderId ||
        o.orderNumber === selectedShipment.orderNumber
    );
  }, [orders, selectedShipment]);

  const handleResetFilters = () => {
    setQuery('');
    setChip('all');
    setDispatchStatus('all');
    setDeliveryStatus('all');
    setCourier('all');
    setSort('newest');
  };

  const liveUnavailable =
    !usingDevFixtures && !loadingLiveModules && Boolean(liveSyncError) && shipments.length === 0;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="COMMERCE OPERATIONS · SHIPROCKET & DELIVERY"
        title="Shipping & Delivery Management"
        description="Track forward fulfillment dispatches, courier AWB manifests, transit statuses, RTO exceptions, and backend Delivery OTP verification posture."
        actions={
          <button
            type="button"
            onClick={() => void refreshLiveModules()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[8px] bg-[#101820] hover:bg-[#0A84FF] text-white text-xs font-semibold transition-colors cursor-pointer"
          >
            <RefreshCcw className="w-3.5 h-3.5" />
            Refresh
          </button>
        }
      />

      {usingDevFixtures && (
        <InlineFeedback
          tone="info"
          message="DEVELOPMENT PREVIEW DATA: Showing isolated shipment fixtures. Live Shiprocket manifest allocation executes via POST /api/v1/admin/shipping/manifest."
        />
      )}

      {liveSyncError && !liveUnavailable && (
        <InlineFeedback tone="warning" message={liveSyncError} />
      )}

      {feedback && (
        <InlineFeedback
          tone={feedback.tone}
          message={feedback.message}
          onDismiss={() => setFeedback(null)}
        />
      )}

      {/* KPI Summary Cards */}
      <ShippingKpiCards
        metrics={metrics}
        loading={loadingLiveModules}
        errorMessage={liveUnavailable ? liveSyncError : null}
      />

      {/* Filter Toolbar */}
      <div className="admin-card p-4 space-y-3.5 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <FilterChipBar<ShipmentQuickChip>
            ariaLabel="Quick shipment status filter"
            value={chip}
            onChange={setChip}
            options={[
              { id: 'all', label: 'All Shipments', count: metrics.totalShipments },
              {
                id: 'pending_pickup',
                label: 'Awaiting Manifest',
                count: metrics.pendingManifestCount,
                tone: 'warning',
              },
              {
                id: 'in_transit',
                label: 'In Transit',
                count: metrics.inTransitCount,
                tone: 'accent',
              },
              {
                id: 'out_for_delivery',
                label: 'Out for Delivery',
                count: metrics.outForDeliveryCount,
                tone: 'accent',
              },
              {
                id: 'delivered',
                label: 'Delivered',
                count: metrics.deliveredCount,
                tone: 'success',
              },
              {
                id: 'exceptions',
                label: 'Attention Queue',
                count: metrics.attentionCount,
                tone: 'error',
              },
            ]}
          />
          <button
            type="button"
            onClick={handleResetFilters}
            className="px-3 py-1.5 rounded-[8px] border border-[#E2E8F0] bg-white hover:bg-[#F8FAFC] text-xs font-medium text-[#64748B] hover:text-[#111827] cursor-pointer shrink-0"
          >
            Reset Filters
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5">
          <SearchField
            value={query}
            onChange={setQuery}
            placeholder="Search order #, customer, city, courier, or AWB..."
            ariaLabel="Search shipments"
            className="sm:col-span-2"
          />

          <select
            aria-label="Filter by dispatch status"
            value={dispatchStatus}
            onChange={(e) =>
              setDispatchStatus(e.target.value as 'all' | ShipmentRecord['dispatchStatus'])
            }
            className="min-w-0 px-3 py-2 border border-[#E2E8F0] bg-white rounded-[8px] text-xs font-medium text-[#111827]"
          >
            <option value="all">All Dispatch States</option>
            <option value="pending_pickup">Pending Pickup</option>
            <option value="manifested">Manifested</option>
            <option value="dispatched">Dispatched</option>
            <option value="cancelled">Cancelled</option>
          </select>

          <select
            aria-label="Filter by delivery status"
            value={deliveryStatus}
            onChange={(e) =>
              setDeliveryStatus(e.target.value as 'all' | ShipmentRecord['deliveryStatus'])
            }
            className="min-w-0 px-3 py-2 border border-[#E2E8F0] bg-white rounded-[8px] text-xs font-medium text-[#111827]"
          >
            <option value="all">All Delivery States</option>
            <option value="not_shipped">Not Shipped</option>
            <option value="in_transit">In Transit</option>
            <option value="out_for_delivery">Out for Delivery</option>
            <option value="delivered">Delivered</option>
            <option value="rto">RTO</option>
          </select>

          <select
            aria-label="Filter by courier"
            value={courier}
            onChange={(e) => setCourier(e.target.value)}
            className="min-w-0 px-3 py-2 border border-[#E2E8F0] bg-white rounded-[8px] text-xs font-medium text-[#111827]"
          >
            <option value="all">All Couriers</option>
            {courierOptions.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>

          <select
            aria-label="Sort shipments"
            value={sort}
            onChange={(e) => setSort(e.target.value as ShipmentSortOption)}
            className="min-w-0 px-3 py-2 border border-[#E2E8F0] bg-white rounded-[8px] text-xs font-medium text-[#111827]"
          >
            <option value="newest">Sort: Latest Update</option>
            <option value="oldest">Sort: Oldest Update</option>
            <option value="courier">Sort: Courier A-Z</option>
            <option value="orderNumber">Sort: Order #</option>
          </select>
        </div>
      </div>

      {/* Main Content */}
      {loadingLiveModules && shipments.length === 0 ? (
        <ModuleLoadingSkeleton rows={5} />
      ) : liveUnavailable ? (
        <ModuleUnavailableState
          title="Shipping & Delivery API Unavailable"
          message={liveSyncError ?? 'Unable to load /api/v1/admin/shipments from backend.'}
          onRetry={() => void refreshLiveModules()}
          retrying={loadingLiveModules}
        />
      ) : (
        <>
          <ShippingCharts
            statusSlices={charts.statusSlices}
            courierRows={charts.courierRows}
            activeChip={chip}
            onSelectChip={setChip}
            totalShipments={shipments.length}
          />

          <ShipmentAttentionQueue
            shipments={shipments}
            canWriteShipping={canWriteShipping}
            onInspectShipment={(s) => setSelectedShipmentId(s.id)}
            onRequestManifest={(s) => setPendingManifestShipment(s)}
          />

          <ShipmentDirectoryTable
            shipments={filteredShipments}
            canReadOrders={canReadOrders}
            canWriteShipping={canWriteShipping}
            onInspectShipment={(s) => setSelectedShipmentId(s.id)}
            onRequestManifest={(s) => setPendingManifestShipment(s)}
            onResetFilters={handleResetFilters}
          />
        </>
      )}

      {/* Detail Drawer */}
      {selectedShipment && (
        <ShipmentDetailDrawer
          shipment={selectedShipment}
          linkedOrder={linkedOrder}
          canReadOrders={canReadOrders}
          canReadReturns={canReadReturns}
          canWriteShipping={canWriteShipping}
          canIssueOtp={canIssueOtp}
          onClose={() => setSelectedShipmentId(null)}
          onManifestShipment={async (orderId, preferredCourier) => {
            await manifestShipment(orderId, { preferredCourier });
          }}
          onIssueDeliveryOtp={issueDeliveryOtp}
        />
      )}

      {/* Manifest Confirmation Dialog (from Queue / Table) */}
      <ConfirmationDialog
        open={Boolean(pendingManifestShipment)}
        title={`Create Shiprocket Manifest for #${pendingManifestShipment?.orderNumber ?? ''}?`}
        description={`Dispatches POST /api/v1/admin/shipping/manifest with courier preference "${pendingManifestShipment?.courierName ?? ''}".`}
        confirmLabel="Confirm Manifest"
        busy={manifestBusy}
        onCancel={() => !manifestBusy && setPendingManifestShipment(null)}
        onConfirm={async () => {
          if (!pendingManifestShipment) return;
          setManifestBusy(true);
          try {
            await manifestShipment(pendingManifestShipment.orderId, {
              preferredCourier: pendingManifestShipment.courierName,
            });
            setFeedback({
              tone: 'success',
              message: `Manifest requested for #${pendingManifestShipment.orderNumber} (${pendingManifestShipment.courierName}).`,
            });
            setPendingManifestShipment(null);
          } catch (err) {
            setFeedback({
              tone: 'error',
              message:
                err instanceof Error ? err.message : 'Failed to create Shiprocket manifest.',
            });
            setPendingManifestShipment(null);
          } finally {
            setManifestBusy(false);
          }
        }}
      />
    </div>
  );
}
