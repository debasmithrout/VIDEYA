import { ReactNode, useEffect, useId, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertCircle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ImageOff,
  Loader2,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';
import { SkeletonBlock } from './AdminPrimitives';

export interface FilterChipOption<T extends string = string> {
  id: T;
  label: string;
  count?: number;
  tone?: 'default' | 'accent' | 'success' | 'warning' | 'error';
}

export function FilterChipBar<T extends string = string>({
  options,
  value,
  onChange,
  ariaLabel,
}: {
  options: FilterChipOption<T>[];
  value: T;
  onChange: (next: T) => void;
  ariaLabel: string;
}) {
  const toneActive: Record<NonNullable<FilterChipOption['tone']>, string> = {
    default: 'bg-[#101820] text-white border-[#101820]',
    accent: 'bg-[#0A84FF] text-white border-[#0A84FF]',
    success: 'bg-[#16A34A] text-white border-[#16A34A]',
    warning: 'bg-[#D97706] text-white border-[#D97706]',
    error: 'bg-[#DC2626] text-white border-[#DC2626]',
  };

  return (
    <div role="group" aria-label={ariaLabel} className="flex flex-wrap items-center gap-1.5">
      {options.map((opt) => {
        const active = value === opt.id;
        return (
          <button
            key={opt.id}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(opt.id)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[8px] border text-xs font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0A84FF] ${
              active
                ? toneActive[opt.tone ?? 'accent']
                : 'bg-white text-[#475569] border-[#E2E8F0] hover:border-[#94A3B8] hover:text-[#111827]'
            }`}
          >
            <span>{opt.label}</span>
            {typeof opt.count === 'number' && (
              <span
                className={`px-1.5 py-0.5 rounded-full text-[10px] font-mono tabular-nums ${
                  active ? 'bg-white/20 text-white' : 'bg-[#F1F5F9] text-[#475569]'
                }`}
              >
                {opt.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

export function SearchField({
  value,
  onChange,
  placeholder,
  ariaLabel,
  className = '',
}: {
  value: string;
  onChange: (next: string) => void;
  placeholder: string;
  ariaLabel: string;
  className?: string;
}) {
  return (
    <div className={`relative ${className}`}>
      <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
      <input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label={ariaLabel}
        className="w-full pl-9 pr-8 py-2 text-xs sm:text-sm bg-white border border-[#E2E8F0] rounded-[8px] text-[#111827] placeholder:text-[#94A3B8] focus:outline-none focus:border-[#0A84FF] focus:ring-2 focus:ring-[#0A84FF]/15"
      />
      {value && (
        <button
          type="button"
          onClick={() => onChange('')}
          aria-label="Clear search"
          className="absolute right-2.5 top-1/2 -translate-y-1/2 p-0.5 rounded text-[#64748B] hover:text-[#111827] cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      )}
    </div>
  );
}

export function InlineFeedback({
  tone,
  message,
  onDismiss,
  action,
}: {
  tone: 'success' | 'error' | 'warning' | 'info';
  message: string;
  onDismiss?: () => void;
  action?: ReactNode;
}) {
  const styles: Record<typeof tone, string> = {
    success: 'bg-[#16A34A]/8 border-[#16A34A]/30 text-[#15803D]',
    error: 'bg-[#DC2626]/8 border-[#DC2626]/30 text-[#B91C1C]',
    warning: 'bg-[#D97706]/10 border-[#D97706]/30 text-[#B45309]',
    info: 'bg-[#0A84FF]/8 border-[#0A84FF]/30 text-[#0369A1]',
  };
  const Icon = tone === 'success' ? CheckCircle2 : AlertCircle;

  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className={`flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-[10px] border text-xs ${styles[tone]}`}
    >
      <div className="flex items-center gap-2 min-w-0">
        <Icon className="w-4 h-4 shrink-0" />
        <span className="font-medium leading-snug">{message}</span>
      </div>
      <div className="flex items-center gap-2 shrink-0">
        {action}
        {onDismiss && (
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Dismiss notification"
            className="p-1 rounded hover:bg-black/5 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
    </div>
  );
}

export function MediaThumb({
  src,
  alt,
  fallbackCode,
  sizeClass = 'w-11 h-11',
}: {
  src?: string | null;
  alt: string;
  fallbackCode?: string;
  sizeClass?: string;
}) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  const normalized = (src ?? '').trim();
  const isUnrenderableUrl =
    !normalized ||
    normalized.startsWith('/placeholder/') ||
    failed;

  if (isUnrenderableUrl) {
    return (
      <div
        className={`${sizeClass} rounded-[8px] bg-[#F1F5F9] border border-[#E2E8F0] flex flex-col items-center justify-center shrink-0 text-[#64748B] select-none overflow-hidden px-1`}
        aria-label={alt}
      >
        <ImageOff className="w-3.5 h-3.5 text-[#94A3B8] shrink-0" />
        {fallbackCode && (
          <span className="text-[8px] font-mono uppercase tracking-tight text-[#64748B] truncate max-w-full mt-0.5">
            {fallbackCode}
          </span>
        )}
      </div>
    );
  }

  return (
    <div
      className={`${sizeClass} rounded-[8px] bg-[#F8FAFC] border border-[#E2E8F0] shrink-0 overflow-hidden`}
    >
      <img
        src={normalized}
        alt={alt}
        loading="lazy"
        onError={() => setFailed(true)}
        className="w-full h-full object-cover"
      />
    </div>
  );
}

export function PaginationBar({
  totalItems,
  page,
  pageSize,
  onPageChange,
  onPageSizeChange,
  scopeNote,
}: {
  totalItems: number;
  page: number;
  pageSize: number;
  onPageChange: (nextPage: number) => void;
  onPageSizeChange?: (nextSize: number) => void;
  scopeNote?: string;
}) {
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const start = totalItems === 0 ? 0 : (safePage - 1) * pageSize + 1;
  const end = Math.min(totalItems, safePage * pageSize);

  return (
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-3 border-t border-[#E2E8F0] text-xs text-[#64748B]">
      <div className="flex flex-wrap items-center gap-2">
        <span className="tabular-nums">
          Showing <strong className="text-[#111827]">{start}</strong>–
          <strong className="text-[#111827]">{end}</strong> of{' '}
          <strong className="text-[#111827]">{totalItems}</strong>
        </span>
        {scopeNote && (
          <span className="text-[11px] text-[#64748B]">({scopeNote})</span>
        )}
      </div>

      <div className="flex items-center gap-2">
        {onPageSizeChange && (
          <label className="inline-flex items-center gap-1.5">
            <span className="text-[11px]">Rows</span>
            <select
              value={pageSize}
              onChange={(e) => onPageSizeChange(Number(e.target.value))}
              aria-label="Rows per page"
              className="px-2 py-1 bg-white border border-[#E2E8F0] rounded-[6px] text-xs font-mono text-[#111827] focus:outline-none focus:border-[#0A84FF]"
            >
              {[10, 20, 50].map((size) => (
                <option key={size} value={size}>
                  {size}
                </option>
              ))}
            </select>
          </label>
        )}

        <div className="inline-flex items-center gap-1">
          <button
            type="button"
            disabled={safePage <= 1}
            onClick={() => onPageChange(safePage - 1)}
            aria-label="Previous page"
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[6px] border border-[#E2E8F0] bg-white text-[#111827] disabled:opacity-40 disabled:cursor-not-allowed hover:bg-[#F8FAFC] cursor-pointer"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
            Prev
          </button>
          <span className="px-2 font-mono text-[11px] text-[#111827] tabular-nums">
            {safePage} / {totalPages}
          </span>
          <button
            type="button"
            disabled={safePage >= totalPages}
            onClick={() => onPageChange(safePage + 1)}
            aria-label="Next page"
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[6px] border border-[#E2E8F0] bg-white text-[#111827] disabled:opacity-40 disabled:cursor-not-allowed hover:bg-[#F8FAFC] cursor-pointer"
          >
            Next
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}

export function ModalPortal({ children }: { children: ReactNode }) {
  if (typeof document === 'undefined' || !document.body) {
    return <>{children}</>;
  }
  return createPortal(children, document.body);
}

export function ConfirmationDialog({
  open,
  title,
  description,
  confirmLabel,
  cancelLabel = 'Cancel',
  tone = 'primary',
  busy = false,
  reasonLabel,
  reasonPlaceholder,
  reasonRequired = false,
  initialReason = '',
  errorMessage,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  cancelLabel?: string;
  tone?: 'primary' | 'danger';
  busy?: boolean;
  reasonLabel?: string;
  reasonPlaceholder?: string;
  reasonRequired?: boolean;
  initialReason?: string;
  errorMessage?: string | null;
  onConfirm: (reason: string) => void | Promise<void>;
  onCancel: () => void;
}) {
  const titleId = useId();
  const [reason, setReason] = useState(initialReason);
  const [localError, setLocalError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setReason(initialReason);
      setLocalError(null);
    }
  }, [open, initialReason]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onCancel();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, busy, onCancel]);

  if (!open) return null;

  const handleSubmit = async () => {
    const clean = reason.trim();
    if (reasonRequired && !clean) {
      setLocalError('Please provide a reason before continuing.');
      return;
    }
    setLocalError(null);
    await onConfirm(clean);
  };

  return (
    <ModalPortal>
      <div className="fixed inset-0 z-[60] bg-[#101820]/55 backdrop-blur-[2px] flex items-center justify-center p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="bg-white border border-[#E2E8F0] rounded-[12px] shadow-2xl w-full max-w-md p-5 space-y-4"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1">
            <h2 id={titleId} className="text-base font-bold text-[#111827]">
              {title}
            </h2>
            <p className="text-xs text-[#64748B] leading-relaxed">{description}</p>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            aria-label="Close confirmation dialog"
            className="p-1.5 rounded-[8px] text-[#64748B] hover:bg-[#F1F5F9] hover:text-[#111827] disabled:opacity-50 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {reasonLabel && (
          <label className="block space-y-1.5 text-xs">
            <span className="font-semibold text-[#111827]">
              {reasonLabel} {reasonRequired && <span className="text-[#DC2626]">*</span>}
            </span>
            <textarea
              rows={2}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder={reasonPlaceholder ?? 'Enter audit note...'}
              disabled={busy}
              className="w-full px-3 py-2 bg-white border border-[#E2E8F0] rounded-[8px] text-xs text-[#111827] focus:outline-none focus:border-[#0A84FF] focus:ring-2 focus:ring-[#0A84FF]/15"
            />
          </label>
        )}

        {(localError || errorMessage) && (
          <InlineFeedback tone="error" message={localError ?? errorMessage ?? ''} />
        )}

        <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#E2E8F0]">
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            className="px-3.5 py-2 rounded-[8px] border border-[#E2E8F0] bg-white text-xs font-medium text-[#111827] hover:bg-[#F8FAFC] disabled:opacity-50 cursor-pointer"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleSubmit()}
            className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-[8px] text-xs font-semibold text-white transition-colors disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer ${
              tone === 'danger'
                ? 'bg-[#DC2626] hover:bg-[#B91C1C]'
                : 'bg-[#0A84FF] hover:bg-[#006FE0]'
            }`}
          >
            {busy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
    </ModalPortal>
  );
}

export function ModuleLoadingSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <div
      role="status"
      aria-label="Loading module records"
      className="admin-card p-4 space-y-3"
    >
      <div className="flex items-center justify-between gap-3">
        <SkeletonBlock className="h-4 w-40 rounded-md" />
        <SkeletonBlock className="h-4 w-24 rounded-md" />
      </div>
      {Array.from({ length: rows }).map((_, i) => (
        <div
          key={i}
          className="grid grid-cols-12 gap-3 items-center py-2 border-t border-[#F1F5F9]"
        >
          <SkeletonBlock className="col-span-4 h-5 rounded-md" />
          <SkeletonBlock className="col-span-3 h-4 rounded-md" />
          <SkeletonBlock className="col-span-3 h-4 rounded-md" />
          <SkeletonBlock className="col-span-2 h-6 rounded-md" />
        </div>
      ))}
    </div>
  );
}

export function ModuleUnavailableState({
  title,
  message,
  onRetry,
  retrying = false,
}: {
  title: string;
  message: string;
  onRetry?: () => void;
  retrying?: boolean;
}) {
  return (
    <div className="admin-card border-[#DC2626]/30 p-6 sm:p-8 text-center space-y-3">
      <AlertCircle className="w-7 h-7 text-[#DC2626] mx-auto" />
      <h2 className="text-base font-bold text-[#111827]">{title}</h2>
      <p className="text-xs text-[#64748B] max-w-lg mx-auto leading-relaxed">{message}</p>
      {onRetry && (
        <button
          type="button"
          disabled={retrying}
          onClick={onRetry}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-[8px] bg-[#101820] hover:bg-[#1E293B] text-white text-xs font-semibold disabled:opacity-60 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${retrying ? 'animate-spin' : ''}`} />
          Retry Live Sync
        </button>
      )}
    </div>
  );
}
