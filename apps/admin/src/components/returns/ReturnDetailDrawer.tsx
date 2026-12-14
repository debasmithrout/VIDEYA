import { FormEvent, useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ExternalLink,
  Lock,
  PackageCheck,
  RefreshCcw,
  ShieldAlert,
  Truck,
  X,
} from 'lucide-react';
import { StatusBadge } from '@/components/common/AdminPrimitives';
import { useAdminAuth } from '@/context/AdminAuthContext';
import {
  approveAdminReturn,
  canRestockReturn,
  formatAdminReturnError,
  formatPaiseInr,
  getAdminOrderPaymentMethod,
  getAdminReturnDetail,
  initiateAdminReturnPickup,
  inspectAdminReturn,
  processAdminReturnRefund,
  receiveAdminReturn,
  reconcileAdminReturnRefund,
  rejectAdminReturn,
  restockAdminReturn,
  validateAdminInspectionPayload,
  validateAdminReceiveQuantities,
} from '@/services/adminReturnsService';
import {
  ADMIN_CONDITION_GRADES,
  ADMIN_RETURN_REASON_LABELS,
  type AdminOrderPaymentMethod,
  type AdminReturnDetailRecord,
  type AdminReturnedConditionGrade,
  RESTOCK_ELIGIBLE_CONDITION_GRADES,
} from '@/types/returns';

interface ReturnDetailDrawerProps {
  returnId: string;
  onClose: () => void;
  onUpdated: (message: string) => void;
}

export function ReturnDetailDrawer({
  returnId,
  onClose,
  onUpdated,
}: ReturnDetailDrawerProps) {
  const { session, hasPermission } = useAdminAuth();
  const canWriteReturns = hasPermission('returns:write');
  const canWriteShipping = hasPermission('shipping:write');
  const canWriteInventory = hasPermission('inventory:write');
  const canReadOrders = hasPermission('orders:read');
  const isOwner = session.role === 'OWNER';

  const [detail, setDetail] = useState<AdminReturnDetailRecord | null>(null);
  const [paymentMethod, setPaymentMethod] = useState<AdminOrderPaymentMethod | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);

  // Stage form states
  const [approveQtys, setApproveQtys] = useState<Record<string, number>>({});
  const [approveNote, setApproveNote] = useState('');
  const [rejectReason, setRejectReason] = useState('');
  const [preferredCourier, setPreferredCourier] = useState('');

  // Warehouse receipt requires explicitly entered received quantities (empty until admin enters counts)
  const [receiveInputs, setReceiveInputs] = useState<Record<string, string>>({});
  const [receiveNote, setReceiveNote] = useState('');

  // QC inspection outcomes
  const [inspectionNote, setInspectionNote] = useState('');
  const [qcOutcomes, setQcOutcomes] = useState<
    Record<
      string,
      {
        restockablePassedQty: number;
        defectClaimPassedQty: number;
        rejectedDamagedQty: number;
        conditionGrade: AdminReturnedConditionGrade;
      }
    >
  >({});

  const hydrateFormStates = (rec: AdminReturnDetailRecord) => {
    const appInit: Record<string, number> = {};
    const recInit: Record<string, string> = {};
    const qcInit: Record<
      string,
      {
        restockablePassedQty: number;
        defectClaimPassedQty: number;
        rejectedDamagedQty: number;
        conditionGrade: AdminReturnedConditionGrade;
      }
    > = {};

    rec.items.forEach((it) => {
      appInit[it.id] = it.requestedQty;
      recInit[it.id] = '';
      qcInit[it.id] = {
        restockablePassedQty: 0,
        defectClaimPassedQty: 0,
        rejectedDamagedQty: 0,
        conditionGrade: 'seal_intact',
      };
    });

    setApproveQtys(appInit);
    setReceiveInputs(recInit);
    setQcOutcomes(qcInit);
  };

  const loadDetail = async () => {
    setLoading(true);
    setErrorMsg(null);
    setActionError(null);
    try {
      const res = await getAdminReturnDetail(returnId);
      setDetail(res.returnRequest);
      hydrateFormStates(res.returnRequest);
      if (canReadOrders) {
        const pm = await getAdminOrderPaymentMethod(res.returnRequest.orderId);
        setPaymentMethod(pm);
      } else {
        setPaymentMethod(null);
      }
    } catch (err) {
      setErrorMsg(formatAdminReturnError(err, `GET /api/v1/admin/returns/${returnId}`));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadDetail();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [returnId]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busyAction) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [busyAction, onClose]);

  const handleApprove = async (e: FormEvent) => {
    e.preventDefault();
    if (!detail || !canWriteReturns || busyAction) return;
    setActionError(null);
    setBusyAction('approve');
    try {
      const approvedItems = detail.items.map((it) => ({
        returnItemId: it.id,
        approvedQty: approveQtys[it.id] ?? it.requestedQty,
      }));
      const updated = await approveAdminReturn(detail.id, {
        approvedItems,
        note: approveNote,
      });
      setDetail(updated);
      hydrateFormStates(updated);
      onUpdated(`Approved return ${updated.returnNumber}.`);
    } catch (err) {
      setActionError(formatAdminReturnError(err, 'approve return'));
    } finally {
      setBusyAction(null);
    }
  };

  const handleReject = async (e: FormEvent) => {
    e.preventDefault();
    if (!detail || !canWriteReturns || busyAction) return;
    if (rejectReason.trim().length < 3) {
      setActionError('Rejection reason must be at least 3 characters.');
      return;
    }
    setActionError(null);
    setBusyAction('reject');
    try {
      const updated = await rejectAdminReturn(detail.id, rejectReason);
      setDetail(updated);
      onUpdated(`Rejected return ${updated.returnNumber}.`);
    } catch (err) {
      setActionError(formatAdminReturnError(err, 'reject return'));
    } finally {
      setBusyAction(null);
    }
  };

  const handlePickup = async () => {
    if (!detail || !canWriteReturns || !canWriteShipping || busyAction) return;
    setActionError(null);
    setBusyAction('pickup');
    try {
      const res = await initiateAdminReturnPickup(detail.id, {
        preferredCourier: preferredCourier.trim() || undefined,
      });
      setDetail(res.returnRequest);
      onUpdated(
        res.created
          ? `Reverse pickup scheduled for ${res.returnRequest.returnNumber}.`
          : `Existing reverse pickup retained for ${res.returnRequest.returnNumber}.`
      );
    } catch (err) {
      setActionError(formatAdminReturnError(err, 'schedule reverse pickup'));
    } finally {
      setBusyAction(null);
    }
  };

  const handleReceive = async (e: FormEvent) => {
    e.preventDefault();
    if (!detail || !canWriteReturns || busyAction) return;
    setActionError(null);

    const parsedItems: Array<{ returnItemId: string; receivedQty: number }> = [];
    for (const it of detail.items) {
      const raw = receiveInputs[it.id]?.trim() ?? '';
      if (raw === '' || !/^\d+$/.test(raw)) {
        setActionError(`Explicitly enter a whole numeric received quantity for SKU ${it.sku}.`);
        return;
      }
      parsedItems.push({ returnItemId: it.id, receivedQty: Number(raw) });
    }

    const validErr = validateAdminReceiveQuantities(detail, parsedItems);
    if (validErr) {
      setActionError(validErr);
      return;
    }

    setBusyAction('receive');
    try {
      const updated = await receiveAdminReturn(detail.id, detail, {
        receivedItems: parsedItems,
        note: receiveNote,
      });
      setDetail(updated);
      hydrateFormStates(updated);
      onUpdated(`Warehouse receipt recorded for ${updated.returnNumber} (${updated.status}).`);
    } catch (err) {
      setActionError(formatAdminReturnError(err, 'warehouse receipt'));
    } finally {
      setBusyAction(null);
    }
  };

  const handleInspect = async (e: FormEvent) => {
    e.preventDefault();
    if (!detail || !canWriteReturns || busyAction) return;
    setActionError(null);

    const payload = {
      inspectionNote,
      itemOutcomes: detail.items.map((it) => ({
        returnItemId: it.id,
        ...(qcOutcomes[it.id] ?? {
          restockablePassedQty: 0,
          defectClaimPassedQty: 0,
          rejectedDamagedQty: 0,
          conditionGrade: 'seal_intact' as AdminReturnedConditionGrade,
        }),
      })),
    };

    const validErr = validateAdminInspectionPayload(detail, payload);
    if (validErr) {
      setActionError(validErr);
      return;
    }

    setBusyAction('inspect');
    try {
      const updated = await inspectAdminReturn(detail.id, detail, payload);
      setDetail(updated);
      onUpdated(`QC inspection saved: ${updated.returnNumber} is now ${updated.status}.`);
    } catch (err) {
      setActionError(formatAdminReturnError(err, 'QC inspection'));
    } finally {
      setBusyAction(null);
    }
  };

  const handleRestock = async () => {
    if (!detail || !canWriteInventory || busyAction || !canRestockReturn(detail)) return;
    setActionError(null);
    setBusyAction('restock');
    try {
      const res = await restockAdminReturn(detail.id);
      setDetail(res.returnRequest);
      onUpdated(
        res.alreadyRestocked
          ? `Inventory already restocked for ${res.returnRequest.returnNumber}.`
          : `Restocked ${res.restockedUnits} units from ${res.returnRequest.returnNumber}.`
      );
    } catch (err) {
      setActionError(formatAdminReturnError(err, 'inventory restock'));
    } finally {
      setBusyAction(null);
    }
  };

  const handleRefund = async () => {
    if (!detail || !isOwner || busyAction) return;
    if (paymentMethod !== null && paymentMethod !== 'cashfree_online') return;
    setActionError(null);
    setBusyAction('refund');
    try {
      const updated = await processAdminReturnRefund(detail.id);
      setDetail(updated);
      onUpdated(`Cashfree refund triggered for ${updated.returnNumber} (${updated.status}).`);
    } catch (err) {
      setActionError(formatAdminReturnError(err, 'Cashfree refund'));
    } finally {
      setBusyAction(null);
    }
  };

  const handleReconcileRefund = async () => {
    if (!detail || !isOwner || busyAction) return;
    setActionError(null);
    setBusyAction('reconcile');
    try {
      const updated = await reconcileAdminReturnRefund(detail.id);
      setDetail(updated);
      onUpdated(`Refund status reconciled for ${updated.returnNumber}: ${updated.status}.`);
    } catch (err) {
      setActionError(formatAdminReturnError(err, 'refund reconciliation'));
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Return Request Details & Moderation"
      onClick={() => !busyAction && onClose()}
      className="fixed inset-0 z-50 bg-[#134371]/60 flex justify-end"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-white w-full max-w-3xl h-full overflow-y-auto p-6 space-y-5 border-l border-[#134371] shadow-2xl text-xs"
      >
        <div className="flex items-start justify-between border-b border-[var(--border-subtle)] pb-4">
          <div>
            <span className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[#DB0D75]">
              RETURN WORKFLOW RECORD
            </span>
            <h2 className="text-2xl font-bold text-[#134371] uppercase mt-0.5">
              {detail ? detail.returnNumber : 'Loading Return...'}
            </h2>
          </div>
          <button
            type="button"
            disabled={Boolean(busyAction)}
            onClick={onClose}
            aria-label="Close return drawer"
            className="p-1.5 hover:text-[#DB0D75] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {loading && (
          <div className="h-48 bg-[#D8E2EB]/35 rounded-arch animate-pulse" />
        )}

        {!loading && errorMsg && (
          <div
            role="alert"
            className="p-4 bg-white border border-[#DB0D75] rounded-arch space-y-2"
          >
            <p className="text-[#DB0D75] font-semibold">{errorMsg}</p>
            <button
              type="button"
              onClick={() => void loadDetail()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#134371] text-white font-mono text-[10px] uppercase rounded-sharp cursor-pointer"
            >
              <RefreshCcw className="w-3 h-3" /> Retry
            </button>
          </div>
        )}

        {!loading && !errorMsg && detail && (
          <div className="space-y-5">
            {actionError && (
              <div
                role="alert"
                className="p-3 bg-[#DB0D75]/10 border-l-4 border-[#DB0D75] text-[#134371] flex items-start gap-2"
              >
                <AlertCircle className="w-4 h-4 text-[#DB0D75] shrink-0 mt-0.5" />
                <span>{actionError}</span>
              </div>
            )}

            {/* Metadata Summary */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="p-3.5 border border-[var(--border-subtle)] rounded-sharp space-y-1">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[10px] text-[var(--ink-muted)] uppercase">
                    Status &amp; Type
                  </span>
                  <StatusBadge
                    label={detail.status}
                    tone={
                      detail.status === 'Rejected' || detail.status === 'Inspection Failed'
                        ? 'fuchsia'
                        : detail.status === 'Refunded' || detail.status === 'Inspection Passed'
                          ? 'navy'
                          : 'ice'
                    }
                  />
                </div>
                <p className="font-bold text-[#134371] uppercase">
                  {detail.requestType} · {ADMIN_RETURN_REASON_LABELS[detail.reason]}
                </p>
                <p className="text-[var(--ink-secondary)]">Customer: {detail.customerName}</p>
                <p className="font-mono text-[11px] text-[#134371]">Order #{detail.orderNumber}</p>
              </div>

              <div className="p-3.5 border border-[var(--border-subtle)] rounded-sharp space-y-1">
                <span className="font-mono text-[10px] text-[var(--ink-muted)] uppercase block">
                  Customer Note &amp; Payment Method
                </span>
                <p className="text-[#134371]">{detail.customerNote}</p>
                <p className="font-mono text-[10px] text-[var(--ink-muted)] pt-1">
                  Order Payment:{' '}
                  <strong>{paymentMethod ?? 'Unavailable (requires orders:read or backend)'}</strong>
                </p>
                {detail.evidenceUrls.length > 0 && (
                  <div className="pt-1 space-y-0.5">
                    {detail.evidenceUrls.map((url) => (
                      <a
                        key={url}
                        href={url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-mono text-[10px] text-[#DB0D75] underline mr-2"
                      >
                        Evidence <ExternalLink className="w-3 h-3" />
                      </a>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Line Items */}
            <div className="space-y-2">
              <h3 className="font-mono text-[11px] font-bold uppercase text-[#134371]">
                Return Line Items ({detail.items.length})
              </h3>
              <div className="border border-[var(--border-subtle)] divide-y divide-[var(--border-subtle)] rounded-sharp">
                {detail.items.map((item) => (
                  <div key={item.id} className="p-3 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="font-bold text-[#134371]">{item.title}</p>
                      <p className="font-mono text-[10px] text-[var(--ink-muted)]">
                        SKU {item.sku} · Size {item.size} · {item.colorName}
                        {item.requestedExchangeSize ? ` → Exchange ${item.requestedExchangeSize}` : ''}
                      </p>
                      <p className="font-mono text-[10px] text-[#134371] mt-0.5">
                        Purchased: {item.purchasedQty} · Requested: {item.requestedQty} · Approved:{' '}
                        {item.approvedQty} · Received: {item.receivedQty}
                      </p>
                      {(item.restockablePassedQty > 0 ||
                        item.defectClaimPassedQty > 0 ||
                        item.rejectedDamagedQty > 0) && (
                        <p className="font-mono text-[10px] text-[#DB0D75]">
                          QC: Restockable {item.restockablePassedQty} / Defect Pass{' '}
                          {item.defectClaimPassedQty} / Damaged {item.rejectedDamagedQty} (
                          {item.conditionGrade})
                        </p>
                      )}
                    </div>
                    <span className="font-mono font-bold text-[#134371]">
                      {formatPaiseInr(item.lineTotalWithTaxPaise)}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* Pickup & Refund Status Cards */}
            {(detail.pickup || detail.refund) && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {detail.pickup && (
                  <div className="p-3.5 bg-[#D8E2EB]/25 border border-[var(--border-subtle)] rounded-sharp space-y-1">
                    <span className="inline-flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase text-[#134371]">
                      <Truck className="w-3.5 h-3.5 text-[#DB0D75]" /> Reverse Pickup
                    </span>
                    <p className="font-semibold">{detail.pickup.courierName}</p>
                    <p className="font-mono text-[10px]">
                      AWB: {detail.pickup.awbCode} · {detail.pickup.status}
                    </p>
                  </div>
                )}

                {detail.refund && (
                  <div className="p-3.5 bg-[#D8E2EB]/35 border border-[#134371]/40 rounded-sharp space-y-1">
                    <span className="font-mono text-[10px] font-bold uppercase text-[#134371] block">
                      Server Refund Breakdown ({detail.refund.status})
                    </span>
                    <p className="font-mono font-bold text-sm text-[#134371]">
                      Total: {formatPaiseInr(detail.refund.totalRefundPaise)}
                    </p>
                    <p className="font-mono text-[10px] text-[var(--ink-secondary)]">
                      Product: {formatPaiseInr(detail.refund.productRefundPaise)} · GST Reversal:{' '}
                      {formatPaiseInr(detail.refund.gstReversalPaise)} · Shipping:{' '}
                      {formatPaiseInr(detail.refund.shippingRefundPaise)}
                    </p>
                    <p className="font-mono text-[10px] text-[var(--ink-muted)]">
                      {detail.refund.refundId}
                      {detail.refund.cfRefundId ? ` · CF ${detail.refund.cfRefundId}` : ''}
                    </p>
                  </div>
                )}
              </div>
            )}

            {/* Stage 1: Requested -> Approve or Reject (returns:write) */}
            {detail.status === 'Requested' && canWriteReturns && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <form
                  onSubmit={(e) => void handleApprove(e)}
                  className="p-4 border border-[#134371] rounded-arch space-y-3"
                >
                  <h4 className="font-mono text-xs font-bold uppercase text-[#134371]">
                    Approve Return (<code>returns:write</code>)
                  </h4>
                  {detail.items.map((it) => (
                    <label key={it.id} className="flex items-center justify-between gap-2">
                      <span className="truncate">{it.sku}</span>
                      <input
                        type="number"
                        min={1}
                        max={it.requestedQty}
                        value={approveQtys[it.id] ?? it.requestedQty}
                        onChange={(e) =>
                          setApproveQtys((prev) => ({
                            ...prev,
                            [it.id]: Math.max(
                              1,
                              Math.min(it.requestedQty, Number(e.target.value) || 1)
                            ),
                          }))
                        }
                        className="w-20 px-2 py-1 border border-[var(--border-strong)] rounded-sharp font-mono text-center"
                      />
                    </label>
                  ))}
                  <input
                    type="text"
                    maxLength={500}
                    value={approveNote}
                    onChange={(e) => setApproveNote(e.target.value)}
                    placeholder="Optional approval note..."
                    className="w-full px-3 py-2 border border-[var(--border-subtle)] rounded-sharp"
                  />
                  <button
                    type="submit"
                    disabled={Boolean(busyAction)}
                    className="w-full py-2 bg-[#134371] hover:bg-[#DB0D75] text-white font-mono text-[10px] font-semibold uppercase rounded-sharp cursor-pointer disabled:opacity-50"
                  >
                    {busyAction === 'approve' ? 'Approving...' : 'Approve Return'}
                  </button>
                </form>

                <form
                  onSubmit={(e) => void handleReject(e)}
                  className="p-4 border border-[#DB0D75] rounded-arch space-y-3"
                >
                  <h4 className="font-mono text-xs font-bold uppercase text-[#DB0D75]">
                    Reject Return (<code>returns:write</code>)
                  </h4>
                  <textarea
                    required
                    minLength={3}
                    maxLength={500}
                    rows={3}
                    value={rejectReason}
                    onChange={(e) => setRejectReason(e.target.value)}
                    placeholder="Mandatory rejection reason (min 3 chars)..."
                    className="w-full px-3 py-2 border border-[var(--border-strong)] rounded-sharp"
                  />
                  <button
                    type="submit"
                    disabled={Boolean(busyAction)}
                    className="w-full py-2 border border-[#DB0D75] text-[#DB0D75] hover:bg-[#DB0D75] hover:text-white font-mono text-[10px] font-semibold uppercase rounded-sharp cursor-pointer disabled:opacity-50"
                  >
                    {busyAction === 'reject' ? 'Rejecting...' : 'Reject Return'}
                  </button>
                </form>
              </div>
            )}

            {/* Stage 2: Approved -> Reverse Pickup (requires BOTH returns:write AND shipping:write) */}
            {detail.status === 'Approved' && canWriteReturns && (
              <div className="p-4 border border-[var(--border-strong)] rounded-arch space-y-3">
                <h4 className="font-mono text-xs font-bold uppercase text-[#134371]">
                  Reverse Pickup Dispatch (<code>returns:write</code> + <code>shipping:write</code>)
                </h4>
                {!canWriteShipping ? (
                  <p className="text-[var(--ink-secondary)]">
                    Requires both <code>returns:write</code> and <code>shipping:write</code> permissions to trigger Shiprocket reverse pickup.
                  </p>
                ) : detail.pickup && detail.pickup.status !== 'failed' ? (
                  <p className="font-mono text-[11px] text-[#134371]">
                    Reverse pickup already active: {detail.pickup.awbCode} ({detail.pickup.status})
                  </p>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    <input
                      type="text"
                      maxLength={80}
                      value={preferredCourier}
                      onChange={(e) => setPreferredCourier(e.target.value)}
                      placeholder="Optional preferred courier (e.g., BlueDart)..."
                      className="flex-1 min-w-[200px] px-3 py-2 border border-[var(--border-strong)] rounded-sharp"
                    />
                    <button
                      type="button"
                      disabled={Boolean(busyAction)}
                      onClick={() => void handlePickup()}
                      className="px-4 py-2 bg-[#134371] hover:bg-[#DB0D75] text-white font-mono text-[10px] font-semibold uppercase rounded-sharp cursor-pointer disabled:opacity-50"
                    >
                      {busyAction === 'pickup' ? 'Scheduling...' : 'Initiate Reverse Pickup'}
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Stage 3: Approved | Pickup Scheduled | In Transit -> Warehouse Receipt (returns:write) */}
            {(detail.status === 'Approved' ||
              detail.status === 'Pickup Scheduled' ||
              detail.status === 'In Transit') &&
              canWriteReturns && (
                <form
                  onSubmit={(e) => void handleReceive(e)}
                  className="p-4 border border-[#134371] rounded-arch space-y-3"
                >
                  <h4 className="font-mono text-xs font-bold uppercase text-[#134371]">
                    Confirm Warehouse Receipt (<code>returns:write</code>)
                  </h4>
                  <p className="text-[11px] text-[var(--ink-secondary)]">
                    Enter physically counted units received per SKU (must not exceed approved quantity):
                  </p>
                  {detail.items.map((it) => {
                    const cap = it.approvedQty > 0 ? it.approvedQty : it.requestedQty;
                    return (
                      <div key={it.id} className="flex items-center justify-between gap-2">
                        <span>
                          {it.sku} (Approved: {cap})
                        </span>
                        <input
                          type="number"
                          min={0}
                          max={cap}
                          required
                          placeholder="Qty"
                          value={receiveInputs[it.id] ?? ''}
                          onChange={(e) =>
                            setReceiveInputs((prev) => ({ ...prev, [it.id]: e.target.value }))
                          }
                          className="w-24 px-2 py-1 border border-[var(--border-strong)] rounded-sharp font-mono text-center"
                        />
                      </div>
                    );
                  })}
                  <input
                    type="text"
                    maxLength={500}
                    value={receiveNote}
                    onChange={(e) => setReceiveNote(e.target.value)}
                    placeholder="Optional warehouse receipt note..."
                    className="w-full px-3 py-2 border border-[var(--border-subtle)] rounded-sharp"
                  />
                  <button
                    type="submit"
                    disabled={Boolean(busyAction)}
                    className="px-4 py-2 bg-[#DB0D75] hover:bg-[#134371] text-white font-mono text-[10px] font-semibold uppercase rounded-sharp cursor-pointer disabled:opacity-50"
                  >
                    {busyAction === 'receive' ? 'Recording Receipt...' : 'Mark Parcel Received (Queue QC)'}
                  </button>
                </form>
              )}

            {/* Stage 4: Inspection Pending -> QC Inspection Form (returns:write) */}
            {detail.status === 'Inspection Pending' && canWriteReturns && (
              <form
                onSubmit={(e) => void handleInspect(e)}
                className="p-4 border border-[#134371] rounded-arch space-y-4"
              >
                <h4 className="font-mono text-xs font-bold uppercase text-[#134371]">
                  QC Garment Inspection (<code>returns:write</code>)
                </h4>
                <div className="space-y-3">
                  {detail.items.map((it) => {
                    const st = qcOutcomes[it.id] ?? {
                      restockablePassedQty: 0,
                      defectClaimPassedQty: 0,
                      rejectedDamagedQty: 0,
                      conditionGrade: 'seal_intact' as AdminReturnedConditionGrade,
                    };
                    const restockAllowedForGrade = RESTOCK_ELIGIBLE_CONDITION_GRADES.has(
                      st.conditionGrade
                    );
                    const totalEntered =
                      st.restockablePassedQty + st.defectClaimPassedQty + st.rejectedDamagedQty;

                    return (
                      <div
                        key={it.id}
                        className="p-3 bg-[#D8E2EB]/25 border border-[var(--border-subtle)] rounded-sharp space-y-2"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-bold text-[#134371]">
                            {it.sku} — Received Qty: {it.receivedQty}
                          </span>
                          <span
                            className={`font-mono text-[10px] font-bold ${
                              totalEntered === it.receivedQty
                                ? 'text-[#134371]'
                                : 'text-[#DB0D75]'
                            }`}
                          >
                            Assigned: {totalEntered} / {it.receivedQty}
                          </span>
                        </div>

                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                          <label className="space-y-1">
                            <span className="font-mono text-[9px] uppercase block">Condition</span>
                            <select
                              value={st.conditionGrade}
                              onChange={(e) => {
                                const grade = e.target.value as AdminReturnedConditionGrade;
                                setQcOutcomes((prev) => ({
                                  ...prev,
                                  [it.id]: {
                                    ...st,
                                    conditionGrade: grade,
                                    restockablePassedQty: RESTOCK_ELIGIBLE_CONDITION_GRADES.has(
                                      grade
                                    )
                                      ? st.restockablePassedQty
                                      : 0,
                                  },
                                }));
                              }}
                              className="w-full px-2 py-1.5 bg-white border border-[var(--border-strong)] rounded-sharp font-mono text-[10px]"
                            >
                              {ADMIN_CONDITION_GRADES.map((g) => (
                                <option key={g} value={g}>
                                  {g}
                                </option>
                              ))}
                            </select>
                          </label>

                          <label className="space-y-1">
                            <span className="font-mono text-[9px] uppercase block">
                              Restockable Pass
                            </span>
                            <input
                              type="number"
                              min={0}
                              max={it.receivedQty}
                              disabled={!restockAllowedForGrade}
                              value={st.restockablePassedQty}
                              onChange={(e) =>
                                setQcOutcomes((prev) => ({
                                  ...prev,
                                  [it.id]: {
                                    ...st,
                                    restockablePassedQty: Math.max(0, Number(e.target.value) || 0),
                                  },
                                }))
                              }
                              className="w-full px-2 py-1.5 bg-white border border-[var(--border-strong)] rounded-sharp font-mono disabled:opacity-40"
                            />
                          </label>

                          <label className="space-y-1">
                            <span className="font-mono text-[9px] uppercase block">
                              Defect Claim Pass
                            </span>
                            <input
                              type="number"
                              min={0}
                              max={it.receivedQty}
                              value={st.defectClaimPassedQty}
                              onChange={(e) =>
                                setQcOutcomes((prev) => ({
                                  ...prev,
                                  [it.id]: {
                                    ...st,
                                    defectClaimPassedQty: Math.max(0, Number(e.target.value) || 0),
                                  },
                                }))
                              }
                              className="w-full px-2 py-1.5 bg-white border border-[var(--border-strong)] rounded-sharp font-mono"
                            />
                          </label>

                          <label className="space-y-1">
                            <span className="font-mono text-[9px] uppercase block">
                              Rejected Damaged
                            </span>
                            <input
                              type="number"
                              min={0}
                              max={it.receivedQty}
                              value={st.rejectedDamagedQty}
                              onChange={(e) =>
                                setQcOutcomes((prev) => ({
                                  ...prev,
                                  [it.id]: {
                                    ...st,
                                    rejectedDamagedQty: Math.max(0, Number(e.target.value) || 0),
                                  },
                                }))
                              }
                              className="w-full px-2 py-1.5 bg-white border border-[var(--border-strong)] rounded-sharp font-mono"
                            />
                          </label>
                        </div>
                      </div>
                    );
                  })}
                </div>

                <label className="space-y-1 block">
                  <span className="font-mono text-[10px] font-bold uppercase text-[#134371]">
                    Inspection Note * (min 3 chars)
                  </span>
                  <textarea
                    required
                    minLength={3}
                    maxLength={500}
                    rows={2}
                    value={inspectionNote}
                    onChange={(e) => setInspectionNote(e.target.value)}
                    placeholder="Record garment tags, seal state, or defect findings..."
                    className="w-full px-3 py-2 border border-[var(--border-strong)] rounded-sharp"
                  />
                </label>

                <button
                  type="submit"
                  disabled={Boolean(busyAction)}
                  className="px-4 py-2 bg-[#134371] hover:bg-[#DB0D75] text-white font-mono text-[10px] font-semibold uppercase rounded-sharp cursor-pointer disabled:opacity-50"
                >
                  {busyAction === 'inspect' ? 'Saving QC Results...' : 'Submit QC Inspection'}
                </button>
              </form>
            )}

            {/* Stage 5: Restock (inventory:write) */}
            {(detail.status === 'Inspection Passed' ||
              detail.status === 'Refund Pending' ||
              detail.status === 'Refunded') &&
              canWriteInventory && (
                <div className="p-4 border border-[var(--border-subtle)] rounded-arch flex flex-wrap items-center justify-between gap-3">
                  <div className="space-y-0.5">
                    <span className="inline-flex items-center gap-1.5 font-mono text-xs font-bold uppercase text-[#134371]">
                      <PackageCheck className="w-4 h-4 text-[#DB0D75]" /> Inventory Restock (
                      <code>inventory:write</code>)
                    </span>
                    <p className="text-[11px] text-[var(--ink-secondary)]">
                      {detail.restockedAtIst
                        ? `Already restocked at ${detail.restockedAtIst}.`
                        : canRestockReturn(detail)
                          ? 'Eligible restockable units verified cleanly by QC.'
                          : 'No restockable (seal_intact / like_new) units passed QC on this return.'}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={Boolean(busyAction) || !canRestockReturn(detail)}
                    onClick={() => void handleRestock()}
                    className="px-4 py-2 bg-[#134371] hover:bg-[#DB0D75] text-white font-mono text-[10px] font-semibold uppercase rounded-sharp cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                  >
                    {detail.restockedAtIst
                      ? 'Already Restocked'
                      : busyAction === 'restock'
                        ? 'Restocking...'
                        : 'Restock Sellable Units'}
                  </button>
                </div>
              )}

            {/* Stage 6 & 7: OWNER-ONLY Refund & Cashfree Reconciliation */}
            {(detail.status === 'Inspection Passed' || detail.status === 'Refund Pending') && (
              <ReturnRefundPanel
                detail={detail}
                isOwner={isOwner}
                roleLabel={session.role}
                paymentMethod={paymentMethod}
                busyAction={busyAction}
                onRefund={() => void handleRefund()}
                onReconcile={() => void handleReconcileRefund()}
              />
            )}

            {/* Timeline */}
            <div className="space-y-2">
              <h3 className="font-mono text-[11px] font-bold uppercase text-[#134371]">
                Audit &amp; Lifecycle Timeline ({detail.timeline.length})
              </h3>
              <ol className="space-y-2">
                {detail.timeline.map((ev) => (
                  <li
                    key={ev.id}
                    className="p-3 border border-[var(--border-subtle)] rounded-sharp flex items-start justify-between gap-2"
                  >
                    <div>
                      <p className="font-semibold text-[#134371]">
                        {ev.status}{' '}
                        <span className="font-mono text-[10px] font-normal text-[var(--ink-muted)]">
                          · {ev.actorName} ({ev.actorType})
                        </span>
                      </p>
                      <p className="text-[var(--ink-secondary)]">{ev.note}</p>
                    </div>
                    <span className="font-mono text-[10px] text-[var(--ink-muted)] shrink-0">
                      {ev.timestampIst}
                    </span>
                  </li>
                ))}
              </ol>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export interface ReturnRefundPanelProps {
  detail: AdminReturnDetailRecord;
  isOwner: boolean;
  roleLabel: string;
  paymentMethod: AdminOrderPaymentMethod | null;
  busyAction: string | null;
  onRefund: () => void;
  onReconcile: () => void;
}

export function ReturnRefundPanel({
  detail,
  isOwner,
  roleLabel,
  paymentMethod,
  busyAction,
  onRefund,
  onReconcile,
}: ReturnRefundPanelProps) {
  return (
    <div className="p-4 border border-[#134371] rounded-arch space-y-3 bg-[#D8E2EB]/20">
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 font-mono text-xs font-bold uppercase text-[#134371]">
          {isOwner ? (
            <CheckCircle2 className="w-4 h-4 text-[#DB0D75]" />
          ) : (
            <Lock className="w-4 h-4 text-[#DB0D75]" />
          )}
          Cashfree Refund &amp; Reconciliation (OWNER Role Only)
        </span>
      </div>

      {!isOwner ? (
        <p className="text-[11px] text-[var(--ink-secondary)]">
          Restricted: Only <strong>OWNER</strong> role accounts can initiate or reconcile Cashfree refunds (<code>requireAdminRole('OWNER')</code>). Current role: <strong>{roleLabel}</strong>.
        </p>
      ) : (
        <div className="space-y-2.5">
          {paymentMethod !== null && paymentMethod !== 'cashfree_online' && (
            <div className="p-2.5 bg-[#DB0D75]/10 border-l-2 border-[#DB0D75] text-[#134371] flex items-start gap-2">
              <ShieldAlert className="w-4 h-4 text-[#DB0D75] shrink-0 mt-0.5" />
              <span>
                Cashfree refund blocked: Original order payment method is{' '}
                <strong>{paymentMethod}</strong> (only <code>cashfree_online</code> orders support gateway refunds).
              </span>
            </div>
          )}

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={
                Boolean(busyAction) ||
                detail.refund?.status === 'pending' ||
                detail.refund?.status === 'completed' ||
                (paymentMethod !== null && paymentMethod !== 'cashfree_online')
              }
              onClick={onRefund}
              className="px-4 py-2 bg-[#DB0D75] hover:bg-[#134371] text-white font-mono text-[10px] font-semibold uppercase rounded-sharp cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
            >
              {busyAction === 'refund' ? 'Initiating Refund...' : 'Initiate Cashfree Refund'}
            </button>

            {detail.status === 'Refund Pending' && (
              <button
                type="button"
                disabled={Boolean(busyAction)}
                onClick={onReconcile}
                className="px-4 py-2 bg-[#134371] hover:bg-[#DB0D75] text-white font-mono text-[10px] font-semibold uppercase rounded-sharp cursor-pointer disabled:opacity-45"
              >
                {busyAction === 'reconcile' ? 'Reconciling...' : 'Reconcile Pending Refund'}
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
