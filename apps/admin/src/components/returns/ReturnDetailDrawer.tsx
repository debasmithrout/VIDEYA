import { FormEvent, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  CheckCircle2,
  ClipboardList,
  ExternalLink,
  IndianRupee,
  Lock,
  PackageCheck,
  RefreshCcw,
  ShieldAlert,
  Truck,
  X,
} from 'lucide-react';
import { StatusBadge } from '@/components/common/AdminPrimitives';
import {
  ConfirmationDialog,
  InlineFeedback,
  ModalPortal,
  ModuleLoadingSkeleton,
} from '@/components/common/CommercePrimitives';
import { ReturnEvidenceViewer } from '@/components/returns/ReturnEvidenceViewer';
import {
  formatReturnTimestampIst,
  RETURN_STATUS_META,
} from '@/components/returns/returnDisplayHelpers';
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

type PendingReturnConfirm =
  | { kind: 'approve' }
  | { kind: 'reject' }
  | { kind: 'pickup' }
  | { kind: 'receive'; parsedItems: Array<{ returnItemId: string; receivedQty: number }> }
  | { kind: 'inspect'; payload: Parameters<typeof inspectAdminReturn>[2] }
  | { kind: 'restock' }
  | { kind: 'refund' }
  | { kind: 'reconcile' };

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
  const [confirmState, setConfirmState] = useState<PendingReturnConfirm | null>(null);

  // Stage form states
  const [approveQtys, setApproveQtys] = useState<Record<string, number>>({});
  const [approveNote, setApproveNote] = useState('');
  const [rejectReason, setRejectReason] = useState('');
  const [preferredCourier, setPreferredCourier] = useState('');

  // Warehouse receipt requires explicitly entered received quantities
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

    for (const it of rec.items) {
      appInit[it.id] = it.requestedQty;
      recInit[it.id] = '';
      qcInit[it.id] = {
        restockablePassedQty: 0,
        defectClaimPassedQty: 0,
        rejectedDamagedQty: 0,
        conditionGrade: 'seal_intact',
      };
    }

    setApproveQtys(appInit);
    setReceiveInputs(recInit);
    setQcOutcomes(qcInit);
    setApproveNote('');
    setRejectReason('');
    setReceiveNote('');
    setInspectionNote('');
  };

  const loadDetail = async () => {
    setLoading(true);
    setErrorMsg(null);
    setActionError(null);
    try {
      const { returnRequest: rec } = await getAdminReturnDetail(returnId);
      setDetail(rec);
      hydrateFormStates(rec);
      const method = canReadOrders
        ? await getAdminOrderPaymentMethod(rec.orderId)
        : null;
      setPaymentMethod(method);
    } catch (err) {
      setErrorMsg(formatAdminReturnError(err, 'load return detail'));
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
      if (e.key === 'Escape' && !busyAction && !confirmState) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [busyAction, confirmState, onClose]);

  const executeApprove = async () => {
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
      setConfirmState(null);
      onUpdated(`Approved return ${updated.returnNumber}.`);
    } catch (err) {
      setActionError(formatAdminReturnError(err, 'approve return'));
      setConfirmState(null);
    } finally {
      setBusyAction(null);
    }
  };

  const executeReject = async () => {
    if (!detail || !canWriteReturns || busyAction) return;
    setActionError(null);
    setBusyAction('reject');
    try {
      const updated = await rejectAdminReturn(detail.id, rejectReason);
      setDetail(updated);
      setConfirmState(null);
      onUpdated(`Rejected return ${updated.returnNumber}.`);
    } catch (err) {
      setActionError(formatAdminReturnError(err, 'reject return'));
      setConfirmState(null);
    } finally {
      setBusyAction(null);
    }
  };

  const executePickup = async () => {
    if (!detail || !canWriteReturns || !canWriteShipping || busyAction) return;
    setActionError(null);
    setBusyAction('pickup');
    try {
      const res = await initiateAdminReturnPickup(detail.id, {
        preferredCourier: preferredCourier.trim() || undefined,
      });
      setDetail(res.returnRequest);
      setConfirmState(null);
      onUpdated(
        res.created
          ? `Reverse pickup scheduled for ${res.returnRequest.returnNumber}.`
          : `Existing reverse pickup retained for ${res.returnRequest.returnNumber}.`
      );
    } catch (err) {
      setActionError(formatAdminReturnError(err, 'schedule reverse pickup'));
      setConfirmState(null);
    } finally {
      setBusyAction(null);
    }
  };

  const executeReceive = async (
    parsedItems: Array<{ returnItemId: string; receivedQty: number }>
  ) => {
    if (!detail || !canWriteReturns || busyAction) return;
    setActionError(null);
    setBusyAction('receive');
    try {
      const updated = await receiveAdminReturn(detail.id, detail, {
        receivedItems: parsedItems,
        note: receiveNote,
      });
      setDetail(updated);
      hydrateFormStates(updated);
      setConfirmState(null);
      onUpdated(`Warehouse receipt recorded for ${updated.returnNumber} (${updated.status}).`);
    } catch (err) {
      setActionError(formatAdminReturnError(err, 'warehouse receipt'));
      setConfirmState(null);
    } finally {
      setBusyAction(null);
    }
  };

  const executeInspect = async (
    payload: Parameters<typeof inspectAdminReturn>[2]
  ) => {
    if (!detail || !canWriteReturns || busyAction) return;
    setActionError(null);
    setBusyAction('inspect');
    try {
      const updated = await inspectAdminReturn(detail.id, detail, payload);
      setDetail(updated);
      setConfirmState(null);
      onUpdated(`QC inspection saved: ${updated.returnNumber} is now ${updated.status}.`);
    } catch (err) {
      setActionError(formatAdminReturnError(err, 'QC inspection'));
      setConfirmState(null);
    } finally {
      setBusyAction(null);
    }
  };

  const executeRestock = async () => {
    if (!detail || !canWriteInventory || busyAction || !canRestockReturn(detail)) return;
    setActionError(null);
    setBusyAction('restock');
    try {
      const res = await restockAdminReturn(detail.id);
      setDetail(res.returnRequest);
      setConfirmState(null);
      onUpdated(
        res.alreadyRestocked
          ? `Inventory already restocked for ${res.returnRequest.returnNumber}.`
          : `Restocked ${res.restockedUnits} units from ${res.returnRequest.returnNumber}.`
      );
    } catch (err) {
      setActionError(formatAdminReturnError(err, 'inventory restock'));
      setConfirmState(null);
    } finally {
      setBusyAction(null);
    }
  };

  const executeRefund = async () => {
    if (!detail || !isOwner || busyAction) return;
    if (paymentMethod !== null && paymentMethod !== 'cashfree_online') return;
    setActionError(null);
    setBusyAction('refund');
    try {
      const updated = await processAdminReturnRefund(detail.id);
      setDetail(updated);
      setConfirmState(null);
      onUpdated(`Cashfree refund triggered for ${updated.returnNumber} (${updated.status}).`);
    } catch (err) {
      setActionError(formatAdminReturnError(err, 'Cashfree refund'));
      setConfirmState(null);
    } finally {
      setBusyAction(null);
    }
  };

  const executeReconcileRefund = async () => {
    if (!detail || !isOwner || busyAction) return;
    setActionError(null);
    setBusyAction('reconcile');
    try {
      const updated = await reconcileAdminReturnRefund(detail.id);
      setDetail(updated);
      setConfirmState(null);
      onUpdated(`Refund status reconciled for ${updated.returnNumber}: ${updated.status}.`);
    } catch (err) {
      setActionError(formatAdminReturnError(err, 'refund reconciliation'));
      setConfirmState(null);
    } finally {
      setBusyAction(null);
    }
  };

  const requestApprove = (e: FormEvent) => {
    e.preventDefault();
    if (!detail || !canWriteReturns || busyAction) return;
    setActionError(null);
    setConfirmState({ kind: 'approve' });
  };

  const requestReject = (e: FormEvent) => {
    e.preventDefault();
    if (!detail || !canWriteReturns || busyAction) return;
    if (rejectReason.trim().length < 3) {
      setActionError('Rejection reason must be at least 3 characters.');
      return;
    }
    setActionError(null);
    setConfirmState({ kind: 'reject' });
  };

  const requestReceive = (e: FormEvent) => {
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
    setConfirmState({ kind: 'receive', parsedItems });
  };

  const requestInspect = (e: FormEvent) => {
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
    setConfirmState({ kind: 'inspect', payload });
  };

  const totalItemsPaise =
    detail?.items.reduce((acc, it) => acc + it.lineTotalWithTaxPaise, 0) ?? 0;

  return (
    <ModalPortal>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Return Request Details & Verification"
        data-testid="return-detail-drawer"
        onClick={() => !busyAction && onClose()}
        className="fixed inset-0 z-50 bg-[#101820]/55 backdrop-blur-[2px] flex justify-end"
      >
        <div
          onClick={(e) => e.stopPropagation()}
          className="bg-white w-full max-w-3xl h-full overflow-y-auto shadow-2xl border-l border-[#E2E8F0] flex flex-col"
        >
          {/* Sticky Drawer Header */}
          <div className="sticky top-0 z-10 bg-white/95 backdrop-blur-xs px-5 py-4 border-b border-[#E2E8F0] flex items-start justify-between gap-4">
            <div className="space-y-1 min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[#0A84FF]">
                  Return &amp; Verification Dossier
                </span>
                {detail && (
                  <StatusBadge
                    label={RETURN_STATUS_META[detail.status].label}
                    tone={RETURN_STATUS_META[detail.status].tone}
                  />
                )}
              </div>
              <h2 className="text-lg font-bold text-[#111827] truncate font-mono">
                {detail?.returnNumber ?? returnId}
              </h2>
              {detail && (
                <p className="text-xs text-[#64748B] flex flex-wrap items-center gap-2">
                  <span>
                    Order #{detail.orderNumber} · {detail.customerName}
                  </span>
                  {canReadOrders && (
                    <Link
                      to={`/orders?q=${encodeURIComponent(detail.orderNumber)}`}
                      className="inline-flex items-center gap-1 text-[#0A84FF] hover:underline font-medium"
                    >
                      Open Order <ExternalLink className="w-3 h-3" />
                    </Link>
                  )}
                </p>
              )}
            </div>

            <button
              type="button"
              disabled={Boolean(busyAction)}
              onClick={onClose}
              aria-label="Close return drawer"
              className="p-2 rounded-[8px] border border-[#E2E8F0] text-[#64748B] hover:text-[#111827] hover:bg-[#F8FAFC] disabled:opacity-50 cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {loading ? (
            <div className="p-5">
              <ModuleLoadingSkeleton rows={6} />
            </div>
          ) : errorMsg || !detail ? (
            <div className="p-5 space-y-4">
              <InlineFeedback
                tone="error"
                message={errorMsg ?? 'Unable to load return details.'}
              />
              <button
                type="button"
                onClick={() => void loadDetail()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-[8px] bg-[#101820] hover:bg-[#0A84FF] text-white text-xs font-semibold cursor-pointer"
              >
                <RefreshCcw className="w-3.5 h-3.5" /> Retry Live Fetch
              </button>
            </div>
          ) : (
            <div className="p-5 space-y-6 text-xs">
              {actionError && (
                <InlineFeedback
                  tone="error"
                  message={actionError}
                  onDismiss={() => setActionError(null)}
                />
              )}

              {/* Section A: Summary & Request Reason */}
              <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="p-3 rounded-[10px] bg-[#F8FAFC] border border-[#E2E8F0]">
                  <span className="text-[10px] font-mono uppercase text-[#64748B] block">
                    Customer
                  </span>
                  <p className="font-semibold text-[#111827] mt-1">{detail.customerName}</p>
                  <p className="font-mono text-[10px] text-[#64748B] mt-0.5">{detail.customerId}</p>
                </div>

                <div className="p-3 rounded-[10px] bg-[#F8FAFC] border border-[#E2E8F0]">
                  <span className="text-[10px] font-mono uppercase text-[#64748B] block">
                    Type &amp; Reason
                  </span>
                  <p className="font-semibold text-[#111827] mt-1 uppercase">
                    {detail.requestType}
                  </p>
                  <p className="text-[11px] text-[#475569] mt-0.5">
                    {ADMIN_RETURN_REASON_LABELS[detail.reason] ?? detail.reason}
                  </p>
                </div>

                <div className="p-3 rounded-[10px] bg-[#F8FAFC] border border-[#E2E8F0]">
                  <span className="text-[10px] font-mono uppercase text-[#64748B] block">
                    Order Payment
                  </span>
                  <p className="font-mono font-semibold text-[#111827] mt-1">
                    {paymentMethod ?? 'Check Orders'}
                  </p>
                  <p className="text-[10px] text-[#64748B] mt-0.5">
                    Created {formatReturnTimestampIst(detail.createdAt)}
                  </p>
                </div>

                <div className="p-3 rounded-[10px] bg-[#F8FAFC] border border-[#E2E8F0]">
                  <span className="text-[10px] font-mono uppercase text-[#64748B] block">
                    Line Value (Incl. GST)
                  </span>
                  <p className="font-mono font-bold text-[#111827] mt-1 tabular-nums">
                    {formatPaiseInr(totalItemsPaise)}
                  </p>
                  <p className="text-[10px] text-[#64748B] mt-0.5">
                    Updated {formatReturnTimestampIst(detail.updatedAt)}
                  </p>
                </div>
              </section>

              {detail.customerNote && (
                <div className="p-3.5 rounded-[10px] bg-[#EFF6FF] border border-[#BFDBFE] space-y-1">
                  <span className="font-mono text-[10px] font-bold uppercase text-[#1D4ED8] block">
                    Customer Submission Note
                  </span>
                  <p className="text-[#1E293B] leading-relaxed">{detail.customerNote}</p>
                </div>
              )}

              {detail.rejectionReason && (
                <InlineFeedback
                  tone="error"
                  message={`Rejection Reason: ${detail.rejectionReason}`}
                />
              )}

              {/* Section B: Customer Photo & Video Evidence */}
              <section className="space-y-2.5">
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#111827] flex items-center gap-1.5">
                  Customer Submitted Evidence ({detail.evidenceUrls.length})
                </h3>
                <ReturnEvidenceViewer
                  evidenceUrls={detail.evidenceUrls}
                  returnNumber={detail.returnNumber}
                />
              </section>

              {/* Section C: Return Items & GST Breakdown */}
              <section className="space-y-2.5">
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#111827]">
                  Garment Line Items &amp; Verification Funnel ({detail.items.length})
                </h3>
                <div className="space-y-2.5">
                  {detail.items.map((item) => (
                    <div
                      key={item.id}
                      className="p-3.5 rounded-[10px] border border-[#E2E8F0] bg-[#F8FAFC] space-y-2"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <p className="font-semibold text-[#111827]">{item.title}</p>
                          <p className="font-mono text-[11px] text-[#64748B]">
                            SKU: {item.sku} · Size {item.size} · {item.colorName}
                            {item.requestedExchangeSize
                              ? ` → Exchange to Size ${item.requestedExchangeSize}`
                              : ''}
                          </p>
                        </div>
                        <div className="text-right font-mono tabular-nums">
                          <p className="font-bold text-[#111827]">
                            {formatPaiseInr(item.lineTotalWithTaxPaise)}
                          </p>
                          <p className="text-[10px] text-[#64748B]">
                            Taxable {formatPaiseInr(item.taxableAmountPaise)} + GST{' '}
                            {formatPaiseInr(item.totalTaxPaise)}
                          </p>
                        </div>
                      </div>

                      <div className="flex flex-wrap gap-2 font-mono text-[10px]">
                        <span className="px-2 py-1 rounded bg-white border border-[#E2E8F0] text-[#475569]">
                          Req: {item.requestedQty}
                        </span>
                        <span className="px-2 py-1 rounded bg-white border border-[#E2E8F0] text-[#0369A1]">
                          Appr: {item.approvedQty}
                        </span>
                        <span className="px-2 py-1 rounded bg-white border border-[#E2E8F0] text-[#111827]">
                          Recv: {item.receivedQty}
                        </span>
                        <span className="px-2 py-1 rounded bg-[#F0FDF4] border border-[#BBF7D0] text-[#15803D]">
                          Restockable: {item.restockablePassedQty}
                        </span>
                        <span className="px-2 py-1 rounded bg-[#EFF6FF] border border-[#BFDBFE] text-[#1D4ED8]">
                          Defect Pass: {item.defectClaimPassedQty}
                        </span>
                        <span className="px-2 py-1 rounded bg-[#FEF2F2] border border-[#FECACA] text-[#B91C1C]">
                          Damaged: {item.rejectedDamagedQty}
                        </span>
                        {item.conditionGrade && (
                          <StatusBadge
                            label={item.conditionGrade.replace(/_/g, ' ')}
                            tone="neutral"
                          />
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </section>

              {/* Section D: Reverse Pickup Status */}
              {detail.pickup && (
                <section className="p-3.5 rounded-[10px] border border-[#E2E8F0] bg-[#F8FAFC] flex flex-wrap items-center justify-between gap-3">
                  <div className="space-y-0.5">
                    <span className="inline-flex items-center gap-1.5 font-semibold text-[#111827]">
                      <Truck className="w-4 h-4 text-[#0A84FF]" />
                      Reverse Pickup: {detail.pickup.courierName}
                    </span>
                    <p className="font-mono text-[11px] text-[#64748B]">
                      AWB: {detail.pickup.awbCode} · Status: {detail.pickup.status} · Updated{' '}
                      {formatReturnTimestampIst(detail.pickup.updatedAtIst)}
                    </p>
                  </div>
                  {detail.pickup.trackingUrl && (
                    <a
                      href={detail.pickup.trackingUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-[8px] border border-[#E2E8F0] bg-white hover:border-[#0A84FF] text-[#0A84FF] font-semibold text-[11px]"
                    >
                      Track Pickup <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </section>
              )}

              {/* Section E: Workflow Stages 1-5 */}
              {detail.status === 'Requested' && canWriteReturns && (
                <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <form
                    onSubmit={requestApprove}
                    className="p-4 rounded-[10px] border border-[#E2E8F0] bg-[#F8FAFC] space-y-3"
                  >
                    <h4 className="font-bold text-[#111827] flex items-center gap-1.5">
                      <CheckCircle2 className="w-4 h-4 text-[#16A34A]" />
                      Approve Return (<code>returns:write</code>)
                    </h4>
                    {detail.items.map((it) => (
                      <label key={it.id} className="flex items-center justify-between gap-2">
                        <span className="truncate font-mono text-[11px] text-[#475569]">
                          {it.sku}
                        </span>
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
                          className="w-20 px-2 py-1 bg-white border border-[#CBD5E1] rounded-[6px] font-mono text-center"
                        />
                      </label>
                    ))}
                    <input
                      type="text"
                      maxLength={500}
                      value={approveNote}
                      onChange={(e) => setApproveNote(e.target.value)}
                      placeholder="Optional approval note..."
                      className="w-full px-3 py-2 bg-white border border-[#CBD5E1] rounded-[8px]"
                    />
                    <button
                      type="submit"
                      disabled={Boolean(busyAction)}
                      className="w-full py-2 rounded-[8px] bg-[#0A84FF] hover:bg-[#006FE0] text-white font-semibold cursor-pointer disabled:opacity-50"
                    >
                      {busyAction === 'approve' ? 'Approving...' : 'Approve Return'}
                    </button>
                  </form>

                  <form
                    onSubmit={requestReject}
                    className="p-4 rounded-[10px] border border-[#FECACA] bg-[#FEF2F2]/60 space-y-3"
                  >
                    <h4 className="font-bold text-[#991B1B] flex items-center gap-1.5">
                      <ShieldAlert className="w-4 h-4 text-[#DC2626]" />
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
                      className="w-full px-3 py-2 bg-white border border-[#FCA5A5] rounded-[8px]"
                    />
                    <button
                      type="submit"
                      disabled={Boolean(busyAction)}
                      className="w-full py-2 rounded-[8px] bg-[#DC2626] hover:bg-[#B91C1C] text-white font-semibold cursor-pointer disabled:opacity-50"
                    >
                      {busyAction === 'reject' ? 'Rejecting...' : 'Reject Return'}
                    </button>
                  </form>
                </section>
              )}

              {detail.status === 'Approved' && canWriteReturns && (
                <section className="p-4 rounded-[10px] border border-[#E2E8F0] bg-[#F8FAFC] space-y-3">
                  <h4 className="font-bold text-[#111827] flex items-center gap-1.5">
                    <Truck className="w-4 h-4 text-[#0A84FF]" />
                    Reverse Pickup Dispatch (<code>returns:write</code> + <code>shipping:write</code>)
                  </h4>
                  {!canWriteShipping ? (
                    <p className="text-[#64748B]">
                      Requires both <code>returns:write</code> and <code>shipping:write</code> permissions to trigger Shiprocket reverse pickup.
                    </p>
                  ) : detail.pickup && detail.pickup.status !== 'failed' ? (
                    <p className="font-mono text-[11px] text-[#0369A1]">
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
                        className="flex-1 min-w-[200px] px-3 py-2 bg-white border border-[#CBD5E1] rounded-[8px]"
                      />
                      <button
                        type="button"
                        disabled={Boolean(busyAction)}
                        onClick={() => setConfirmState({ kind: 'pickup' })}
                        className="px-4 py-2 rounded-[8px] bg-[#101820] hover:bg-[#0A84FF] text-white font-semibold cursor-pointer disabled:opacity-50"
                      >
                        {busyAction === 'pickup' ? 'Scheduling...' : 'Initiate Reverse Pickup'}
                      </button>
                    </div>
                  )}
                </section>
              )}

              {(detail.status === 'Approved' ||
                detail.status === 'Pickup Scheduled' ||
                detail.status === 'In Transit') &&
                canWriteReturns && (
                  <form
                    onSubmit={requestReceive}
                    className="p-4 rounded-[10px] border border-[#E2E8F0] bg-[#F8FAFC] space-y-3"
                  >
                    <h4 className="font-bold text-[#111827] flex items-center gap-1.5">
                      <ClipboardList className="w-4 h-4 text-[#0A84FF]" />
                      Confirm Warehouse Receipt (<code>returns:write</code>)
                    </h4>
                    <p className="text-[11px] text-[#64748B]">
                      Enter physically counted units received per SKU (must not exceed approved quantity):
                    </p>
                    {detail.items.map((it) => {
                      const cap = it.approvedQty > 0 ? it.approvedQty : it.requestedQty;
                      return (
                        <div key={it.id} className="flex items-center justify-between gap-2">
                          <span className="font-mono text-[11px] text-[#111827]">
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
                            className="w-24 px-2 py-1 bg-white border border-[#CBD5E1] rounded-[6px] font-mono text-center"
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
                      className="w-full px-3 py-2 bg-white border border-[#CBD5E1] rounded-[8px]"
                    />
                    <button
                      type="submit"
                      disabled={Boolean(busyAction)}
                      className="px-4 py-2 rounded-[8px] bg-[#0A84FF] hover:bg-[#006FE0] text-white font-semibold cursor-pointer disabled:opacity-50"
                    >
                      {busyAction === 'receive'
                        ? 'Recording Receipt...'
                        : 'Mark Parcel Received (Queue QC)'}
                    </button>
                  </form>
                )}

              {detail.status === 'Inspection Pending' && canWriteReturns && (
                <form
                  onSubmit={requestInspect}
                  className="p-4 rounded-[10px] border border-[#F59E0B]/40 bg-[#FFFBEB]/60 space-y-4"
                >
                  <h4 className="font-bold text-[#111827] flex items-center gap-1.5">
                    <ClipboardList className="w-4 h-4 text-[#D97706]" />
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
                          className="p-3 bg-white border border-[#E2E8F0] rounded-[8px] space-y-2.5"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-mono font-semibold text-[#111827]">
                              {it.sku} — Received Qty: {it.receivedQty}
                            </span>
                            <span
                              className={`font-mono text-[11px] font-bold ${
                                totalEntered === it.receivedQty
                                  ? 'text-[#16A34A]'
                                  : 'text-[#DC2626]'
                              }`}
                            >
                              Assigned: {totalEntered} / {it.receivedQty}
                            </span>
                          </div>

                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                            <label className="space-y-1">
                              <span className="font-mono text-[10px] uppercase text-[#64748B] block">
                                Condition
                              </span>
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
                                className="w-full px-2 py-1.5 bg-white border border-[#CBD5E1] rounded-[6px] font-mono text-[11px]"
                              >
                                {ADMIN_CONDITION_GRADES.map((g) => (
                                  <option key={g} value={g}>
                                    {g}
                                  </option>
                                ))}
                              </select>
                            </label>

                            <label className="space-y-1">
                              <span className="font-mono text-[10px] uppercase text-[#64748B] block">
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
                                className="w-full px-2 py-1.5 bg-white border border-[#CBD5E1] rounded-[6px] font-mono disabled:opacity-40"
                              />
                            </label>

                            <label className="space-y-1">
                              <span className="font-mono text-[10px] uppercase text-[#64748B] block">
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
                                className="w-full px-2 py-1.5 bg-white border border-[#CBD5E1] rounded-[6px] font-mono"
                              />
                            </label>

                            <label className="space-y-1">
                              <span className="font-mono text-[10px] uppercase text-[#64748B] block">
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
                                className="w-full px-2 py-1.5 bg-white border border-[#CBD5E1] rounded-[6px] font-mono"
                              />
                            </label>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <label className="space-y-1 block">
                    <span className="font-mono text-[10px] font-bold uppercase text-[#111827]">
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
                      className="w-full px-3 py-2 bg-white border border-[#CBD5E1] rounded-[8px]"
                    />
                  </label>

                  <button
                    type="submit"
                    disabled={Boolean(busyAction)}
                    className="px-4 py-2 rounded-[8px] bg-[#101820] hover:bg-[#0A84FF] text-white font-semibold cursor-pointer disabled:opacity-50"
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
                  <section className="p-4 rounded-[10px] border border-[#E2E8F0] bg-[#F8FAFC] flex flex-wrap items-center justify-between gap-3">
                    <div className="space-y-0.5">
                      <span className="inline-flex items-center gap-1.5 font-bold text-[#111827]">
                        <PackageCheck className="w-4 h-4 text-[#16A34A]" /> Inventory Restock (
                        <code>inventory:write</code>)
                      </span>
                      <p className="text-[11px] text-[#64748B]">
                        {detail.restockedAtIst
                          ? `Already restocked at ${formatReturnTimestampIst(detail.restockedAtIst)}.`
                          : canRestockReturn(detail)
                            ? 'Eligible restockable units verified cleanly by QC.'
                            : 'No restockable (seal_intact / like_new) units passed QC on this return.'}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={Boolean(busyAction) || !canRestockReturn(detail)}
                      onClick={() => setConfirmState({ kind: 'restock' })}
                      className="px-4 py-2 rounded-[8px] bg-[#16A34A] hover:bg-[#15803D] text-white font-semibold cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                    >
                      {detail.restockedAtIst
                        ? 'Already Restocked'
                        : busyAction === 'restock'
                          ? 'Restocking...'
                          : 'Restock Sellable Units'}
                    </button>
                  </section>
                )}

              {/* Stage 6 & 7: OWNER-ONLY Refund & Cashfree Reconciliation */}
              {(detail.status === 'Inspection Passed' || detail.status === 'Refund Pending') && (
                <ReturnRefundPanel
                  detail={detail}
                  isOwner={isOwner}
                  roleLabel={session.role}
                  paymentMethod={paymentMethod}
                  busyAction={busyAction}
                  onRefund={() => setConfirmState({ kind: 'refund' })}
                  onReconcile={() => setConfirmState({ kind: 'reconcile' })}
                />
              )}

              {/* Section F: Recorded Refund Snapshot */}
              {detail.refund && (
                <section className="p-4 rounded-[10px] border border-[#BBF7D0] bg-[#F0FDF4] space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 font-bold text-[#166534]">
                      <IndianRupee className="w-4 h-4" />
                      Recorded Refund Transaction ({detail.refund.refundId})
                    </span>
                    <StatusBadge
                      label={detail.refund.status.toUpperCase()}
                      tone={detail.refund.status === 'completed' ? 'success' : 'warning'}
                    />
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 font-mono text-[11px]">
                    <div>
                      <span className="text-[#64748B] block">Product</span>
                      <strong>{formatPaiseInr(detail.refund.productRefundPaise)}</strong>
                    </div>
                    <div>
                      <span className="text-[#64748B] block">GST Reversal</span>
                      <strong>{formatPaiseInr(detail.refund.gstReversalPaise)}</strong>
                    </div>
                    <div>
                      <span className="text-[#64748B] block">Shipping</span>
                      <strong>{formatPaiseInr(detail.refund.shippingRefundPaise)}</strong>
                    </div>
                    <div>
                      <span className="text-[#64748B] block">Total</span>
                      <strong>{formatPaiseInr(detail.refund.totalRefundPaise)}</strong>
                    </div>
                  </div>
                </section>
              )}

              {/* Section G: Audit & Lifecycle Timeline */}
              <section className="space-y-2.5">
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#111827]">
                  Audit &amp; Lifecycle Timeline ({detail.timeline.length})
                </h3>
                <ol className="space-y-2">
                  {detail.timeline.map((ev) => (
                    <li
                      key={ev.id}
                      className="p-3 rounded-[10px] border border-[#E2E8F0] bg-[#F8FAFC] flex flex-wrap items-start justify-between gap-2"
                    >
                      <div className="space-y-0.5">
                        <p className="font-semibold text-[#111827]">
                          {ev.status}{' '}
                          <span className="font-mono text-[10px] font-normal text-[#64748B]">
                            · {ev.actorName} ({ev.actorType})
                          </span>
                        </p>
                        <p className="text-[#475569]">{ev.note}</p>
                      </div>
                      <span className="font-mono text-[10px] text-[#64748B] shrink-0">
                        {formatReturnTimestampIst(ev.timestampIst)}
                      </span>
                    </li>
                  ))}
                </ol>
              </section>
            </div>
          )}
        </div>

        {/* Consequential Action Confirmation Dialog */}
        <ConfirmationDialog
          open={Boolean(confirmState)}
          title={
            confirmState?.kind === 'reject'
              ? `Reject Return ${detail?.returnNumber ?? ''}?`
              : confirmState?.kind === 'refund'
                ? `Initiate Cashfree Refund for ${detail?.returnNumber ?? ''}?`
                : confirmState?.kind === 'reconcile'
                  ? `Reconcile Cashfree Refund Status?`
                  : confirmState?.kind === 'restock'
                    ? `Restock Verified Units to Inventory?`
                    : confirmState?.kind === 'inspect'
                      ? `Save QC Inspection Verdict?`
                      : confirmState?.kind === 'receive'
                        ? `Confirm Physical Warehouse Receipt?`
                        : confirmState?.kind === 'pickup'
                          ? `Schedule Shiprocket Reverse Pickup?`
                          : `Approve Return ${detail?.returnNumber ?? ''}?`
          }
          description={
            confirmState?.kind === 'refund'
              ? 'This executes a live Cashfree gateway refund request with idempotency protection for the verified return amount. Only verified cashfree_online orders are eligible.'
              : confirmState?.kind === 'reject'
                ? 'The return will transition to Rejected with your audit reason and notify the customer flow.'
                : confirmState?.kind === 'restock'
                  ? 'Sellable units graded seal_intact or like_new will increment live SKU inventory immediately.'
                  : 'Confirm this workflow transition to persist the audit trail to the VIDEYA backend.'
          }
          tone={confirmState?.kind === 'reject' || confirmState?.kind === 'refund' ? 'danger' : 'primary'}
          confirmLabel={
            confirmState?.kind === 'refund'
              ? 'Confirm Cashfree Refund'
              : confirmState?.kind === 'reject'
                ? 'Confirm Rejection'
                : 'Confirm Action'
          }
          busy={Boolean(busyAction)}
          onCancel={() => !busyAction && setConfirmState(null)}
          onConfirm={async () => {
            if (!confirmState) return;
            if (confirmState.kind === 'approve') await executeApprove();
            else if (confirmState.kind === 'reject') await executeReject();
            else if (confirmState.kind === 'pickup') await executePickup();
            else if (confirmState.kind === 'receive') await executeReceive(confirmState.parsedItems);
            else if (confirmState.kind === 'inspect') await executeInspect(confirmState.payload);
            else if (confirmState.kind === 'restock') await executeRestock();
            else if (confirmState.kind === 'refund') await executeRefund();
            else if (confirmState.kind === 'reconcile') await executeReconcileRefund();
          }}
        />
      </div>
    </ModalPortal>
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
    <div className="p-4 border border-[#CBD5E1] rounded-[10px] space-y-3 bg-[#F8FAFC]">
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 font-mono text-xs font-bold uppercase text-[#111827]">
          {isOwner ? (
            <CheckCircle2 className="w-4 h-4 text-[#0A84FF]" />
          ) : (
            <Lock className="w-4 h-4 text-[#DC2626]" />
          )}
          Cashfree Refund &amp; Reconciliation (OWNER Role Only)
        </span>
      </div>

      {!isOwner ? (
        <p className="text-[11px] text-[#64748B]">
          Restricted: Only <strong>OWNER</strong> role accounts can initiate or reconcile Cashfree refunds (<code>requireAdminRole('OWNER')</code>). Current role: <strong>{roleLabel}</strong>.
        </p>
      ) : (
        <div className="space-y-2.5">
          {paymentMethod !== null && paymentMethod !== 'cashfree_online' && (
            <div className="p-2.5 rounded-[8px] bg-[#FEF2F2] border border-[#FECACA] text-[#991B1B] flex items-start gap-2">
              <ShieldAlert className="w-4 h-4 text-[#DC2626] shrink-0 mt-0.5" />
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
              className="px-4 py-2 rounded-[8px] bg-[#DC2626] hover:bg-[#B91C1C] text-white font-semibold text-xs cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
            >
              {busyAction === 'refund' ? 'Initiating Refund...' : 'Initiate Cashfree Refund'}
            </button>

            {detail.status === 'Refund Pending' && (
              <button
                type="button"
                disabled={Boolean(busyAction)}
                onClick={onReconcile}
                className="px-4 py-2 rounded-[8px] bg-[#101820] hover:bg-[#0A84FF] text-white font-semibold text-xs cursor-pointer disabled:opacity-45"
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
