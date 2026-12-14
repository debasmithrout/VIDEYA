import { FormEvent, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, CheckCircle2, Plus, Trash2, X } from 'lucide-react';
import {
  createCustomerReturn,
  formatCustomerReturnError,
  generateReturnIdempotencyKey,
  validateCustomerReturnDraft,
  validateReturnEvidenceUrl,
} from '@/services/returnsService';
import {
  type BackendExchangeSize,
  EXCHANGE_ALLOWED_SIZES,
  RETURN_REASON_OPTIONS,
  type OrderReturnEligibilityDto,
  type ReturnReason,
  type ReturnRequestRecord,
  type ReturnRequestType,
  isBackendExchangeSizeSupported,
} from '@/types/returns';

interface ReturnInitiationModalProps {
  eligibility: OrderReturnEligibilityDto;
  isDevPreview: boolean;
  onClose: () => void;
  onSubmitted: (result: { returnRequest: ReturnRequestRecord; replayed: boolean }) => void;
}

export function ReturnInitiationModal({
  eligibility,
  isDevPreview,
  onClose,
  onSubmitted,
}: ReturnInitiationModalProps) {
  const [requestType, setRequestType] = useState<ReturnRequestType>('return');
  const [reason, setReason] = useState<ReturnReason>('size_fit');
  const [customerNote, setCustomerNote] = useState('');

  // Selected items map: orderItemId -> quantity
  const [selectedQtyMap, setSelectedQtyMap] = useState<Record<string, number>>(() => {
    const initial: Record<string, number> = {};
    const firstEligible = eligibility.items.find(
      (it) => it.eligible && it.remainingEligibleQty > 0
    );
    if (firstEligible) {
      initial[firstEligible.orderItemId] = 1;
    }
    return initial;
  });

  const [exchangeSizes, setExchangeSizes] = useState<Record<string, BackendExchangeSize>>({});
  const [evidenceInput, setEvidenceInput] = useState('');
  const [evidenceUrls, setEvidenceUrls] = useState<string[]>([]);
  const [evidenceInputError, setEvidenceInputError] = useState<string | null>(null);

  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [createdResult, setCreatedResult] = useState<{
    returnRequest: ReturnRequestRecord;
    replayed: boolean;
  } | null>(null);

  // One stable Idempotency-Key per submission attempt; preserved on retries of the same draft,
  // refreshed only if user modifies draft fields after an unsuccessful submit or opens a new form.
  const idempotencyKeyRef = useRef<string>(generateReturnIdempotencyKey());
  const submitLockRef = useRef<boolean>(false);

  const rotateKeyForNewDraftChange = () => {
    if (!submitting && !createdResult) {
      idempotencyKeyRef.current = generateReturnIdempotencyKey();
    }
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose, submitting]);

  const handleToggleItem = (orderItemId: string, maxQty: number, checked: boolean) => {
    rotateKeyForNewDraftChange();
    setFormError(null);
    setSelectedQtyMap((prev) => {
      const next = { ...prev };
      if (!checked || maxQty <= 0) {
        delete next[orderItemId];
      } else {
        next[orderItemId] = 1;
      }
      return next;
    });
  };

  const handleChangeQty = (orderItemId: string, qty: number, maxQty: number) => {
    rotateKeyForNewDraftChange();
    setFormError(null);
    const clamped = Math.max(1, Math.min(maxQty, Math.floor(qty)));
    setSelectedQtyMap((prev) => ({ ...prev, [orderItemId]: clamped }));
  };

  const handleAddEvidenceUrl = () => {
    setEvidenceInputError(null);
    const trimmed = evidenceInput.trim();
    if (!trimmed) {
      setEvidenceInputError('Enter an evidence image/video URL first.');
      return;
    }
    if (evidenceUrls.length >= 6) {
      setEvidenceInputError('Maximum 6 evidence URLs allowed per request.');
      return;
    }
    if (evidenceUrls.includes(trimmed)) {
      setEvidenceInputError('This evidence URL is already attached.');
      return;
    }
    const validationErr = validateReturnEvidenceUrl(trimmed);
    if (validationErr) {
      setEvidenceInputError(validationErr);
      return;
    }
    rotateKeyForNewDraftChange();
    setEvidenceUrls((prev) => [...prev, trimmed]);
    setEvidenceInput('');
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (submitLockRef.current || submitting || createdResult) return;

    const selectedItems = Object.entries(selectedQtyMap).map(([orderItemId, quantity]) => ({
      orderItemId,
      quantity,
      requestedExchangeSize:
        requestType === 'exchange' ? exchangeSizes[orderItemId] : undefined,
    }));

    const payload = {
      orderId: eligibility.orderId,
      requestType,
      reason,
      customerNote: customerNote.trim(),
      evidenceUrls: evidenceUrls.length > 0 ? evidenceUrls : undefined,
      items: selectedItems,
      idempotencyKey: idempotencyKeyRef.current,
    };

    const validationError = validateCustomerReturnDraft(payload, eligibility);
    if (validationError) {
      setFormError(validationError);
      return;
    }

    submitLockRef.current = true;
    setSubmitting(true);
    setFormError(null);

    try {
      const res = await createCustomerReturn(payload, { isDevPreview });
      const outcome = {
        returnRequest: res.returnRequest,
        replayed: res.replayed,
      };
      setCreatedResult(outcome);
      onSubmitted(outcome);
    } catch (err) {
      setFormError(formatCustomerReturnError(err, 'POST /api/v1/customer/returns'));
    } finally {
      submitLockRef.current = false;
      setSubmitting(false);
    }
  };

  const noteLen = customerNote.trim().length;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Request Return or Exchange for Order #${eligibility.orderNumber}`}
      onClick={() => !submitting && onClose()}
      className="fixed inset-0 z-50 bg-[var(--color-deep-blue)]/65 flex items-center justify-center p-4 overflow-y-auto"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-white border border-[var(--color-deep-blue)] rounded-arch max-w-2xl w-full p-6 space-y-5 shadow-2xl my-8"
      >
        <div className="flex items-start justify-between gap-3 border-b border-[var(--border-subtle)] pb-3">
          <div>
            <p className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-[var(--color-fuchsia)]">
              RETURN &amp; EXCHANGE INITIATION
            </p>
            <h2 className="font-editorial text-xl font-bold text-[var(--color-deep-blue)] uppercase mt-0.5">
              Order #{eligibility.orderNumber}
            </h2>
            {eligibility.returnWindowExpiresAtIst && (
              <p className="font-mono text-[10px] text-[var(--ink-muted)] mt-0.5">
                Return window valid until {eligibility.returnWindowExpiresAtIst}
              </p>
            )}
          </div>
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            aria-label="Close return request modal"
            className="p-1.5 text-[var(--color-deep-blue)] hover:text-[var(--color-fuchsia)] cursor-pointer disabled:opacity-40"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {createdResult ? (
          <div className="space-y-4 text-xs">
            <div className="p-4 bg-[var(--color-ice-blue)]/45 border border-[var(--color-deep-blue)] rounded-arch flex items-start gap-3">
              <CheckCircle2 className="w-5 h-5 text-[var(--color-deep-blue)] shrink-0 mt-0.5" />
              <div className="space-y-1">
                <p className="font-editorial text-base font-bold text-[var(--color-deep-blue)]">
                  {createdResult.replayed
                    ? `Existing Request Confirmed (${createdResult.returnRequest.returnNumber})`
                    : `Return Request Submitted (${createdResult.returnRequest.returnNumber})`}
                </p>
                <p className="text-[var(--ink-secondary)]">
                  Status: <strong className="text-[var(--color-fuchsia)]">{createdResult.returnRequest.status}</strong>. Follow inspection, reverse pickup AWB, and refund progress under Returns &amp; Refunds.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap justify-end gap-2">
              <Link
                to="/account/returns"
                onClick={onClose}
                className="px-4 py-2.5 bg-[var(--color-fuchsia)] text-white font-mono text-xs font-semibold uppercase rounded-arch"
              >
                View in Returns &amp; Refunds
              </Link>
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2.5 border border-[var(--border-strong)] font-mono text-xs uppercase rounded-arch cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4 text-xs">
            {formError && (
              <div
                role="alert"
                className="p-3 bg-[var(--color-fuchsia)]/10 border-l-4 border-[var(--color-fuchsia)] text-[var(--color-deep-blue)] flex items-start gap-2"
              >
                <AlertCircle className="w-4 h-4 text-[var(--color-fuchsia)] shrink-0 mt-0.5" />
                <span>{formError}</span>
              </div>
            )}

            {/* Request Type & Reason */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="space-y-1 block">
                <span className="font-mono text-[10px] font-bold uppercase text-[var(--color-deep-blue)]">
                  Request Type *
                </span>
                <select
                  value={requestType}
                  onChange={(e) => {
                    rotateKeyForNewDraftChange();
                    setRequestType(e.target.value as ReturnRequestType);
                    setFormError(null);
                  }}
                  className="w-full px-3 py-2 border border-[var(--border-strong)] rounded-sharp bg-white"
                >
                  <option value="return">Return for Refund</option>
                  <option value="exchange">Size / Variant Exchange</option>
                </select>
              </label>

              <label className="space-y-1 block">
                <span className="font-mono text-[10px] font-bold uppercase text-[var(--color-deep-blue)]">
                  Return Reason *
                </span>
                <select
                  value={reason}
                  onChange={(e) => {
                    rotateKeyForNewDraftChange();
                    setReason(e.target.value as ReturnReason);
                    setFormError(null);
                  }}
                  className="w-full px-3 py-2 border border-[var(--border-strong)] rounded-sharp bg-white"
                >
                  {RETURN_REASON_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            {/* Eligible Items Selection */}
            <div className="space-y-2">
              <span className="font-mono text-[10px] font-bold uppercase text-[var(--color-deep-blue)] block">
                Select Eligible Garments *
              </span>
              <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                {eligibility.items.map((item) => {
                  const isEligible = item.eligible && item.remainingEligibleQty > 0;
                  const checked = selectedQtyMap[item.orderItemId] !== undefined;
                  const currentQty = selectedQtyMap[item.orderItemId] ?? 1;
                  const supportsLetterExchange = isBackendExchangeSizeSupported(item.size);

                  return (
                    <div
                      key={item.orderItemId}
                      className={`p-3 border rounded-sharp space-y-2 ${
                        !isEligible
                          ? 'bg-gray-50 border-gray-200 opacity-70'
                          : checked
                            ? 'bg-[var(--color-ice-blue)]/25 border-[var(--color-deep-blue)]'
                            : 'bg-white border-[var(--border-subtle)]'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <label className="flex items-start gap-2.5 cursor-pointer min-w-0">
                          <input
                            type="checkbox"
                            disabled={!isEligible}
                            checked={checked}
                            onChange={(e) =>
                              handleToggleItem(
                                item.orderItemId,
                                item.remainingEligibleQty,
                                e.target.checked
                              )
                            }
                            className="mt-0.5"
                          />
                          <div className="min-w-0">
                            <p className="font-semibold text-[var(--color-deep-blue)]">
                              {item.title}
                            </p>
                            <p className="font-mono text-[10px] text-[var(--ink-muted)] uppercase">
                              Size {item.size} · {item.colorName} · Remaining Eligible:{' '}
                              {item.remainingEligibleQty} of {item.purchasedQty}
                            </p>
                            {!isEligible && item.ineligibleReason && (
                              <p className="text-[11px] text-[var(--color-fuchsia)] mt-0.5">
                                {item.ineligibleReason}
                              </p>
                            )}
                          </div>
                        </label>

                        {checked && isEligible && (
                          <label className="flex items-center gap-1.5 shrink-0">
                            <span className="font-mono text-[10px] uppercase text-[var(--ink-muted)]">
                              Qty
                            </span>
                            <input
                              type="number"
                              min={1}
                              max={item.remainingEligibleQty}
                              value={currentQty}
                              onChange={(e) =>
                                handleChangeQty(
                                  item.orderItemId,
                                  Number(e.target.value) || 1,
                                  item.remainingEligibleQty
                                )
                              }
                              className="w-16 px-2 py-1 border border-[var(--border-strong)] rounded-sharp font-mono text-center bg-white"
                            />
                          </label>
                        )}
                      </div>

                      {checked && requestType === 'exchange' && (
                        <div className="pl-6 pt-1 space-y-1">
                          <label className="flex items-center gap-2">
                            <span className="font-mono text-[10px] uppercase text-[var(--color-deep-blue)]">
                              Exchange Size *
                            </span>
                            <select
                              value={exchangeSizes[item.orderItemId] ?? ''}
                              onChange={(e) => {
                                rotateKeyForNewDraftChange();
                                setExchangeSizes((prev) => ({
                                  ...prev,
                                  [item.orderItemId]: e.target.value as BackendExchangeSize,
                                }));
                              }}
                              className="px-2.5 py-1 border border-[var(--border-strong)] rounded-sharp bg-white font-mono text-[11px]"
                            >
                              <option value="">Pick Size</option>
                              {EXCHANGE_ALLOWED_SIZES.map((sz) => (
                                <option key={sz} value={sz}>
                                  {sz}
                                </option>
                              ))}
                            </select>
                          </label>
                          {!supportsLetterExchange && (
                            <p className="text-[11px] text-[var(--ink-secondary)]">
                              Note: Current backend exchange validation accepts letter sizes (XXS–XXXL). Numeric trouser/footwear exchange sizes require backend SizeEnum expansion.
                            </p>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Customer Note */}
            <label className="space-y-1 block">
              <div className="flex items-center justify-between">
                <span className="font-mono text-[10px] font-bold uppercase text-[var(--color-deep-blue)]">
                  Detailed Note *
                </span>
                <span className="font-mono text-[10px] text-[var(--ink-muted)]">
                  {noteLen} / 1000 (min 3)
                </span>
              </div>
              <textarea
                required
                minLength={3}
                maxLength={1000}
                rows={3}
                value={customerNote}
                onChange={(e) => {
                  rotateKeyForNewDraftChange();
                  setCustomerNote(e.target.value);
                  setFormError(null);
                }}
                placeholder="Describe fit issue, garment defect, or tag/packaging condition..."
                className="w-full px-3 py-2 border border-[var(--border-strong)] rounded-sharp"
              />
            </label>

            {/* Evidence URLs (Safe HTTPS/HTTP/Relative Paths only — Policy enforced by backend) */}
            <div className="space-y-2 p-3.5 bg-[var(--color-ice-blue)]/25 border border-[var(--border-subtle)] rounded-arch">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono text-[10px] font-bold uppercase text-[var(--color-deep-blue)]">
                  Evidence Media URLs (Up to 6)
                </span>
                <span className="font-mono text-[10px] text-[var(--ink-muted)]">
                  Policy determines required reasons on submit
                </span>
              </div>
              <p className="text-[11px] text-[var(--ink-secondary)]">
                Attach hosted <code>https://</code> photo/video evidence URLs if required by store return policy for defective/wrong-item claims. Arbitrary file upload endpoints are not yet exposed for returns.
              </p>
              <div className="flex gap-2">
                <input
                  type="url"
                  value={evidenceInput}
                  onChange={(e) => {
                    setEvidenceInput(e.target.value);
                    setEvidenceInputError(null);
                  }}
                  placeholder="https://res.cloudinary.com/.../evidence.jpg"
                  className="flex-1 px-3 py-2 bg-white border border-[var(--border-strong)] rounded-sharp font-mono text-[11px]"
                />
                <button
                  type="button"
                  onClick={handleAddEvidenceUrl}
                  className="inline-flex items-center gap-1 px-3 py-2 bg-[var(--color-deep-blue)] text-white font-mono text-[10px] uppercase rounded-sharp cursor-pointer shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" /> Add URL
                </button>
              </div>
              {evidenceInputError && (
                <p className="text-[11px] text-[var(--color-fuchsia)]">{evidenceInputError}</p>
              )}
              {evidenceUrls.length > 0 && (
                <ul className="space-y-1 pt-1">
                  {evidenceUrls.map((url) => (
                    <li
                      key={url}
                      className="flex items-center justify-between gap-2 px-2.5 py-1 bg-white border border-[var(--border-subtle)] rounded-sharp"
                    >
                      <span className="font-mono text-[10px] truncate">{url}</span>
                      <button
                        type="button"
                        onClick={() => {
                          rotateKeyForNewDraftChange();
                          setEvidenceUrls((prev) => prev.filter((u) => u !== url));
                        }}
                        aria-label={`Remove ${url}`}
                        className="text-[var(--color-fuchsia)] cursor-pointer shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[var(--border-subtle)]">
              <span className="font-mono text-[10px] text-[var(--ink-muted)]">
                Protected by Idempotency-Key
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={onClose}
                  className="px-4 py-2 border border-[var(--border-strong)] font-mono text-xs uppercase rounded-arch cursor-pointer disabled:opacity-40"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2.5 bg-[var(--color-fuchsia)] hover:bg-[var(--color-deep-blue)] text-white font-mono text-xs font-semibold uppercase rounded-arch cursor-pointer disabled:opacity-50"
                >
                  {submitting ? 'Submitting Request...' : 'Submit Return Request'}
                </button>
              </div>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
