import { CalendarClock, CheckCircle2, PauseCircle, Percent, Tag } from 'lucide-react';
import { parseIstOrIsoTimestamp } from '@/components/orders/orderDisplayHelpers';
import type { DiscountOffer } from '@/types/admin';

export type DiscountLifecycleState = 'active' | 'scheduled' | 'expired' | 'paused';

export function classifyDiscountLifecycle(
  offer: DiscountOffer,
  nowMs = Date.now()
): DiscountLifecycleState {
  if (!offer.active) return 'paused';
  const startMs = parseIstOrIsoTimestamp(offer.startDateIst);
  const endMs = parseIstOrIsoTimestamp(offer.endDateIst);
  if (startMs > 0 && startMs > nowMs) return 'scheduled';
  if (endMs > 0 && endMs < nowMs) return 'expired';
  return 'active';
}

export function validateDiscountDraft(offer: DiscountOffer): Record<string, string> {
  const errs: Record<string, string> = {};
  if (offer.code.trim().length < 2) errs.code = 'Promo code must be at least 2 characters.';
  if (offer.title.trim().length < 2) errs.title = 'Offer title is required.';
  if (!Number.isFinite(offer.value) || offer.value <= 0) {
    errs.value = 'Discount value must exceed 0.';
  }
  if (offer.type === 'percentage' && offer.value > 90) {
    errs.value = 'Percentage discount cannot exceed 90%.';
  }
  if (!Number.isFinite(offer.minOrderInr) || offer.minOrderInr < 0) {
    errs.minOrderInr = 'Minimum order threshold cannot be negative.';
  }
  if (
    offer.startDateIst &&
    offer.endDateIst &&
    parseIstOrIsoTimestamp(offer.endDateIst) <= parseIstOrIsoTimestamp(offer.startDateIst)
  ) {
    errs.endDateIst = 'Expiry timestamp (IST) must follow start timestamp (IST).';
  }
  return errs;
}

export function DiscountOverview({ offers }: { offers: DiscountOffer[] }) {
  const nowMs = Date.now();
  const activeCount = offers.filter((o) => classifyDiscountLifecycle(o, nowMs) === 'active').length;
  const scheduledCount = offers.filter(
    (o) => classifyDiscountLifecycle(o, nowMs) === 'scheduled'
  ).length;
  const expiredOrPausedCount = offers.filter((o) => {
    const st = classifyDiscountLifecycle(o, nowMs);
    return st === 'expired' || st === 'paused';
  }).length;
  const totalRedemptions = offers.reduce((s, o) => s + o.usageCount, 0);

  const cards = [
    {
      label: 'Loaded Promotions',
      value: String(offers.length),
      subtext: 'Session / backend pending CRUD',
      icon: Tag,
      accent: 'text-[#0A84FF]',
    },
    {
      label: 'Active Rules',
      value: String(activeCount),
      subtext: 'Within current IST window',
      icon: CheckCircle2,
      accent: 'text-[#16A34A]',
    },
    {
      label: 'Scheduled Rules',
      value: String(scheduledCount),
      subtext: 'Future IST start date',
      icon: CalendarClock,
      accent: 'text-[#0A84FF]',
    },
    {
      label: 'Expired / Paused',
      value: String(expiredOrPausedCount),
      subtext: 'Not eligible for checkout',
      icon: PauseCircle,
      accent: 'text-[#64748B]',
    },
    {
      label: 'Redemptions Count',
      value: String(totalRedemptions),
      subtext: 'Across loaded promotions',
      icon: Percent,
      accent: 'text-[#D97706]',
    },
  ] as const;

  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
      {cards.map((c) => {
        const Icon = c.icon;
        return (
          <div key={c.label} className="admin-card p-4">
            <div className="flex items-center justify-between gap-2 text-xs font-medium text-[#64748B]">
              <span className="truncate">{c.label}</span>
              <Icon className={`h-4 w-4 shrink-0 ${c.accent}`} aria-hidden="true" />
            </div>
            <p className="mt-2 text-xl font-bold tabular-nums text-[#111827]">{c.value}</p>
            <p className="mt-1 text-[11px] text-[#64748B]">{c.subtext}</p>
          </div>
        );
      })}
    </div>
  );
}
