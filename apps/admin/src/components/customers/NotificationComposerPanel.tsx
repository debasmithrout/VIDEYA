import { FormEvent, useState } from 'react';
import { BellRing, Eye, Send, X } from 'lucide-react';
import { ModalPortal } from '@/components/common/CommercePrimitives';
import { adminApiClient, AdminApiError } from '@/services/adminApiClient';

type TargetMode = 'all_active' | 'tier' | 'specific';
type LoyaltyTierOption = 'Regular' | 'Loyal' | 'Elite' | 'VIP';

interface SendResponse {
  dryRun: boolean;
  recipientCount: number;
  sentCount: number;
}

export function NotificationComposerPanel({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const [targetMode, setTargetMode] = useState<TargetMode>('tier');
  const [tier, setTier] = useState<LoyaltyTierOption>('VIP');
  const [customerIdsRaw, setCustomerIdsRaw] = useState('');
  const [eventType, setEventType] = useState('personalized_message');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<SendResponse | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (!open) return null;

  const buildPayload = (dryRun: boolean) => {
    const parsedIds = customerIdsRaw
      .split(/[\s,]+/)
      .map((s) => s.trim())
      .filter(Boolean);

    return {
      ...(targetMode === 'specific'
        ? { customerIds: parsedIds }
        : targetMode === 'tier'
          ? { tier }
          : {}),
      eventType: eventType.trim() || 'personalized_message',
      title: title.trim(),
      body: body.trim(),
      dryRun,
    };
  };

  const dispatch = async (dryRun: boolean) => {
    setErrorMsg(null);
    setResult(null);
    if (title.trim().length < 2 || body.trim().length < 2) {
      setErrorMsg('Enter both a notification title and message body.');
      return;
    }
    if (targetMode === 'specific') {
      const ids = customerIdsRaw
        .split(/[\s,]+/)
        .map((s) => s.trim())
        .filter(Boolean);
      if (ids.length === 0) {
        setErrorMsg('Enter at least one customer ID.');
        return;
      }
    }

    setSubmitting(true);
    try {
      const res = await adminApiClient.post<SendResponse>(
        '/admin/notifications/send',
        buildPayload(dryRun)
      );
      setResult(res.data);
    } catch (err) {
      setErrorMsg(err instanceof AdminApiError ? err.message : 'Failed to send notification.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void dispatch(false);
  };

  return (
    <ModalPortal>
      <div
        onClick={onClose}
        className="fixed inset-0 z-50 bg-[#101820]/55 backdrop-blur-[2px] flex items-center justify-center p-4"
      >
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Send personalized customer notification"
          onClick={(e) => e.stopPropagation()}
          className="w-full max-w-lg bg-white border border-[#E2E8F0] rounded-[12px] shadow-2xl overflow-hidden"
        >
          <header className="px-5 py-4 border-b border-[#E2E8F0] bg-[#F8FAFC] flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <BellRing className="w-4 h-4 text-[#0A84FF]" />
              <h2 className="text-sm font-bold text-[#111827]">
                Personalized Customer Notification
              </h2>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close notification composer"
              className="p-1.5 rounded-[7px] text-[#64748B] hover:text-[#111827] hover:bg-[#E2E8F0]/60 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </header>

          <form onSubmit={handleSubmit} className="p-5 space-y-4 text-xs">
            <div className="space-y-1.5">
              <label className="font-mono text-[10px] font-bold uppercase tracking-[0.08em] text-[#475569]">
                Target Audience
              </label>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    ['tier', 'Loyalty Tier'],
                    ['specific', 'Customer IDs'],
                    ['all_active', 'All Active'],
                  ] as const
                ).map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    onClick={() => setTargetMode(value)}
                    className={`px-3 py-2 rounded-[8px] border font-semibold cursor-pointer ${
                      targetMode === value
                        ? 'bg-[#101820] border-[#101820] text-white'
                        : 'bg-white border-[#E2E8F0] text-[#475569] hover:border-[#0A84FF]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {targetMode === 'tier' && (
              <div className="space-y-1">
                <label htmlFor="notif-tier" className="text-[#475569] font-medium">
                  Select Loyalty Tier
                </label>
                <select
                  id="notif-tier"
                  value={tier}
                  onChange={(e) => setTier(e.target.value as LoyaltyTierOption)}
                  className="w-full px-3 py-2 rounded-[8px] border border-[#E2E8F0] bg-white"
                >
                  <option value="Regular">Regular (1–4 orders)</option>
                  <option value="Loyal">Loyal (5–9 orders)</option>
                  <option value="Elite">Elite (10–19 orders)</option>
                  <option value="VIP">VIP (20+ orders)</option>
                </select>
              </div>
            )}

            {targetMode === 'specific' && (
              <div className="space-y-1">
                <label htmlFor="notif-cids" className="text-[#475569] font-medium">
                  Customer IDs (comma or space separated)
                </label>
                <input
                  id="notif-cids"
                  type="text"
                  value={customerIdsRaw}
                  onChange={(e) => setCustomerIdsRaw(e.target.value)}
                  placeholder="cust-qa-01, cust-qa-02"
                  className="w-full px-3 py-2 rounded-[8px] border border-[#E2E8F0] font-mono"
                />
              </div>
            )}

            <div className="space-y-1">
              <label htmlFor="notif-event-type" className="text-[#475569] font-medium">
                Event Type
              </label>
              <input
                id="notif-event-type"
                type="text"
                value={eventType}
                onChange={(e) => setEventType(e.target.value)}
                maxLength={80}
                className="w-full px-3 py-2 rounded-[8px] border border-[#E2E8F0] font-mono"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="notif-title" className="text-[#475569] font-medium">
                Title
              </label>
              <input
                id="notif-title"
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                maxLength={160}
                placeholder="Private AW26 Early Access"
                className="w-full px-3 py-2 rounded-[8px] border border-[#E2E8F0]"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="notif-body" className="text-[#475569] font-medium">
                Message
              </label>
              <textarea
                id="notif-body"
                required
                rows={4}
                value={body}
                onChange={(e) => setBody(e.target.value)}
                maxLength={1200}
                placeholder="Write a concise in-app notification for your selected audience..."
                className="w-full px-3 py-2 rounded-[8px] border border-[#E2E8F0]"
              />
            </div>

            {errorMsg && (
              <div role="alert" className="p-3 rounded-[8px] bg-[#FEF2F2] border border-[#DC2626]/30 text-[#991B1B]">
                {errorMsg}
              </div>
            )}

            {result && (
              <div role="status" className="p-3 rounded-[8px] bg-[#EFF6FF] border border-[#0A84FF]/30 text-[#1E3A8A]">
                {result.dryRun
                  ? `Dry-run preview: ${result.recipientCount} matching recipient(s). Nothing was sent.`
                  : `Sent ${result.sentCount} of ${result.recipientCount} in-app notification(s).`}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-[#E2E8F0]">
              <button
                type="button"
                disabled={submitting}
                onClick={() => void dispatch(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-[8px] border border-[#E2E8F0] bg-white hover:border-[#0A84FF] font-semibold text-[#111827] disabled:opacity-60 cursor-pointer"
              >
                <Eye className="w-3.5 h-3.5" />
                Dry-Run Preview
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-[8px] bg-[#0A84FF] hover:bg-[#0066CC] text-white font-semibold disabled:opacity-60 cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                {submitting ? 'Sending...' : 'Send Notification'}
              </button>
            </div>
          </form>
        </div>
      </div>
    </ModalPortal>
  );
}
