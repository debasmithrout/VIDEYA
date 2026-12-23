import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ExternalLink, Eye, Truck } from 'lucide-react';
import { EmptyState, StatusBadge } from '@/components/common/AdminPrimitives';
import { PaginationBar } from '@/components/common/CommercePrimitives';
import { SHIPPING_STATUS_META } from '@/components/orders/orderDisplayHelpers';
import { getShipmentExceptionReason } from '@/components/shipping/shippingDisplayHelpers';
import type { ShipmentRecord } from '@/types/admin';

export function ShipmentDirectoryTable({
  shipments,
  canReadOrders,
  canWriteShipping,
  onInspectShipment,
  onRequestManifest,
  onResetFilters,
}: {
  shipments: ShipmentRecord[];
  canReadOrders: boolean;
  canWriteShipping: boolean;
  onInspectShipment: (shipment: ShipmentRecord) => void;
  onRequestManifest: (shipment: ShipmentRecord) => void;
  onResetFilters: () => void;
}) {
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const totalPages = Math.max(1, Math.ceil(shipments.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pagedShipments = shipments.slice(
    (safePage - 1) * pageSize,
    safePage * pageSize
  );

  if (shipments.length === 0) {
    return (
      <EmptyState
        title="No Shipments Match Current Filters"
        message="Adjust search query, courier selection, or dispatch/delivery status filters to inspect shipments."
        action={
          <button
            type="button"
            onClick={onResetFilters}
            className="px-4 py-2 rounded-[8px] border border-[#E2E8F0] bg-white hover:bg-[#F8FAFC] text-xs font-semibold text-[#111827] cursor-pointer"
          >
            Reset Shipping Filters
          </button>
        }
      />
    );
  }

  return (
    <div className="admin-card overflow-hidden">
      {/* Desktop Table */}
      <div className="hidden lg:block overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[11px] font-mono uppercase tracking-wider text-[#64748B]">
              <th className="py-3 px-4">Order #</th>
              <th className="py-3 px-3">Customer / City</th>
              <th className="py-3 px-3">Courier &amp; AWB</th>
              <th className="py-3 px-3">Dispatch Status</th>
              <th className="py-3 px-3">Delivery Status</th>
              <th className="py-3 px-3">Updated (IST)</th>
              <th className="py-3 px-4 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#F1F5F9]">
            {pagedShipments.map((s) => {
              const dispatchMeta = SHIPPING_STATUS_META[s.dispatchStatus];
              const deliveryMeta = SHIPPING_STATUS_META[s.deliveryStatus];
              const exception = getShipmentExceptionReason(s);

              return (
                <tr
                  key={s.id}
                  data-testid={`shipment-row-${s.id}`}
                  className="hover:bg-[#F8FAFC] transition-colors align-top"
                >
                  <td className="py-3.5 px-4 font-mono font-bold whitespace-nowrap">
                    {canReadOrders ? (
                      <Link
                        to={`/orders?q=${encodeURIComponent(s.orderNumber)}`}
                        className="inline-flex items-center gap-1 text-[#0A84FF] hover:underline"
                      >
                        #{s.orderNumber}
                        <ExternalLink className="w-3 h-3" />
                      </Link>
                    ) : (
                      <span className="text-[#111827]">#{s.orderNumber}</span>
                    )}
                  </td>
                  <td className="py-3.5 px-3">
                    <p className="font-semibold text-[#111827]">{s.customerName}</p>
                    <p className="text-[11px] text-[#64748B]">{s.destinationCity}</p>
                  </td>
                  <td className="py-3.5 px-3">
                    <p className="font-medium text-[#111827]">{s.courierName}</p>
                    <p className="font-mono text-[11px] text-[#64748B]">
                      {s.trackingNumber ?? 'Awaiting AWB allocation'}
                    </p>
                  </td>
                  <td className="py-3.5 px-3 whitespace-nowrap">
                    <StatusBadge label={dispatchMeta.label} tone={dispatchMeta.tone} />
                  </td>
                  <td className="py-3.5 px-3 whitespace-nowrap">
                    <div className="flex flex-col items-start gap-1">
                      <StatusBadge label={deliveryMeta.label} tone={deliveryMeta.tone} />
                      {exception && (
                        <span className="text-[10px] font-mono text-[#D97706]">
                          {exception.label}
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="py-3.5 px-3 font-mono text-[11px] text-[#64748B] whitespace-nowrap">
                    {s.updatedAtIst}
                  </td>
                  <td className="py-3.5 px-4 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => onInspectShipment(s)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-[8px] border border-[#E2E8F0] bg-white hover:border-[#0A84FF] hover:text-[#0A84FF] text-[11px] font-semibold text-[#111827] cursor-pointer"
                      >
                        <Eye className="w-3 h-3" />
                        Inspect
                      </button>
                      {canWriteShipping && s.dispatchStatus === 'pending_pickup' && (
                        <button
                          type="button"
                          onClick={() => onRequestManifest(s)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-[8px] bg-[#101820] hover:bg-[#0A84FF] text-white text-[11px] font-semibold cursor-pointer"
                        >
                          <Truck className="w-3 h-3" />
                          Manifest
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Mobile & Tablet Stacked Cards (< lg) */}
      <div className="lg:hidden divide-y divide-[#E2E8F0]">
        {pagedShipments.map((s) => {
          const dispatchMeta = SHIPPING_STATUS_META[s.dispatchStatus];
          const deliveryMeta = SHIPPING_STATUS_META[s.deliveryStatus];
          return (
            <div key={s.id} className="p-4 space-y-2.5 text-xs">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="font-mono font-bold text-[#111827]">
                    #{s.orderNumber}
                  </p>
                  <p className="text-[11px] text-[#64748B]">
                    {s.customerName} · {s.destinationCity}
                  </p>
                </div>
                <StatusBadge label={deliveryMeta.label} tone={deliveryMeta.tone} />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <span className="text-[#111827] font-medium">
                  {s.courierName}
                  <span className="block font-mono text-[10px] text-[#64748B]">
                    {s.trackingNumber ?? 'Awaiting AWB allocation'}
                  </span>
                </span>
                <StatusBadge label={dispatchMeta.label} tone={dispatchMeta.tone} />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <span className="font-mono text-[10px] text-[#64748B]">
                  {s.updatedAtIst}
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => onInspectShipment(s)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-[8px] border border-[#E2E8F0] bg-white text-[11px] font-semibold text-[#111827] cursor-pointer"
                  >
                    <Eye className="w-3 h-3" />
                    Inspect
                  </button>
                  {canWriteShipping && s.dispatchStatus === 'pending_pickup' && (
                    <button
                      type="button"
                      onClick={() => onRequestManifest(s)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-[8px] bg-[#101820] text-white text-[11px] font-semibold cursor-pointer"
                    >
                      <Truck className="w-3 h-3" />
                      Manifest
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <div className="px-4 pb-4">
        <PaginationBar
          totalItems={shipments.length}
          page={safePage}
          pageSize={pageSize}
          onPageChange={setPage}
          onPageSizeChange={(nextSize) => {
            setPageSize(nextSize);
            setPage(1);
          }}
          scopeNote="Loaded shipments view"
        />
      </div>
    </div>
  );
}
